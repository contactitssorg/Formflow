// Public endpoint: respondents upload a file for a file-type field of an ACTIVE form.
// The file goes to the centralized Drive folder; metadata is stored in file_uploads
// (submission_id stays null until submit-form claims it).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { corsHeaders, json, UUID_RE } from '../_shared/cors.ts';
import { findOrCreateFolder, getAccessToken, rootFolderId, uploadToDrive } from '../_shared/google.ts';

const HARD_MAX_MB = 25;
const DEFAULT_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'docx'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const contentLength = Number(req.headers.get('content-length') ?? 0);
    if (contentLength > (HARD_MAX_MB + 1) * 1024 * 1024) return json({ error: 'File too large' }, 413);

    const fd = await req.formData();
    const formId = fd.get('form_id');
    const fieldId = fd.get('field_id');
    const file = fd.get('file');
    if (
      typeof formId !== 'string' || !UUID_RE.test(formId) ||
      typeof fieldId !== 'string' || !UUID_RE.test(fieldId) ||
      !(file instanceof File)
    ) return json({ error: 'Invalid request' }, 400);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });

    const { data: form } = await admin.from('forms').select('id, slug, status').eq('id', formId).maybeSingle();
    if (!form || form.status !== 'active') return json({ error: 'This form is not accepting responses' }, 404);

    const { data: field } = await admin
      .from('form_fields')
      .select('id, field_type, options')
      .eq('id', fieldId)
      .eq('form_id', formId)
      .maybeSingle();
    if (!field || field.field_type !== 'file') return json({ error: 'Invalid upload field' }, 400);

    const opts = (field.options ?? {}) as { maxSizeMB?: number; allowedExtensions?: string[] };
    const maxMB = Math.min(Number(opts.maxSizeMB) || 10, HARD_MAX_MB);
    const allowed = (opts.allowedExtensions?.length ? opts.allowedExtensions : DEFAULT_EXT).map((e) =>
      e.toLowerCase().replace(/^\./, '')
    );

    if (file.size === 0) return json({ error: 'File is empty' }, 400);
    if (file.size > maxMB * 1024 * 1024) return json({ error: `File exceeds ${maxMB} MB` }, 400);
    const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
    if (!allowed.includes(ext)) return json({ error: `Allowed types: ${allowed.join(', ')}` }, 400);

    const token = await getAccessToken();
    const folderId = await findOrCreateFolder(token, `${form.slug}-${form.id.slice(0, 8)}`, rootFolderId());
    const mimeType = file.type || 'application/octet-stream';
    const driveFile = await uploadToDrive(token, {
      name: `${Date.now()}-${file.name.replace(/[\\/]/g, '_')}`,
      mimeType,
      parentId: folderId,
      data: new Uint8Array(await file.arrayBuffer()),
    });

    const { data: row, error } = await admin
      .from('file_uploads')
      .insert({
        form_id: formId,
        field_id: fieldId,
        drive_file_id: driveFile.id,
        drive_folder_id: folderId,
        original_filename: file.name,
        mime_type: mimeType,
        file_size: file.size,
        drive_web_view_link: driveFile.webViewLink ?? `https://drive.google.com/file/d/${driveFile.id}/view`,
      })
      .select('id')
      .single();
    if (error) throw error;

    return json({ upload_id: row.id, filename: file.name });
  } catch (e) {
    console.error('upload-file error', e);
    return json({ error: 'Upload failed. Please try again.' }, 500);
  }
});
