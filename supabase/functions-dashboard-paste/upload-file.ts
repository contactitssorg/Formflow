// Public endpoint: respondents upload a file for a file-type field of an ACTIVE form.
// The file goes to the centralized Drive folder; metadata is stored in file_uploads
// (submission_id stays null until submit-form claims it).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


// Google Drive v3 helpers. Credentials come from Edge Function secrets only.

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret: ${name}`);
  return v;
}

export async function getAccessToken(): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env('GOOGLE_CLIENT_ID'),
      client_secret: env('GOOGLE_CLIENT_SECRET'),
      refresh_token: env('GOOGLE_REFRESH_TOKEN'),
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`Google auth failed (${res.status})`);
  const data = await res.json();
  return data.access_token as string;
}

export const rootFolderId = () => env('GOOGLE_DRIVE_FOLDER_ID');

/** Finds a sub-folder by name under parentId or creates it. */
export async function findOrCreateFolder(token: string, name: string, parentId: string): Promise<string> {
  const safe = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name='${safe}' and '${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const headers = { Authorization: `Bearer ${token}` };
  const search = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    { headers },
  );
  if (!search.ok) throw new Error(`Drive folder lookup failed (${search.status})`);
  const found = (await search.json()).files as { id: string }[];
  if (found.length > 0) return found[0].id;

  const create = await fetch('https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] }),
  });
  if (!create.ok) throw new Error(`Drive folder create failed (${create.status})`);
  return (await create.json()).id as string;
}

export interface DriveFile {
  id: string;
  webViewLink: string;
}

export async function uploadToDrive(
  token: string,
  opts: { name: string; mimeType: string; parentId: string; data: Uint8Array },
): Promise<DriveFile> {
  const boundary = `formflow-${crypto.randomUUID()}`;
  const meta = JSON.stringify({ name: opts.name, parents: [opts.parentId] });
  const enc = new TextEncoder();
  const body = new Blob([
    enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`),
    enc.encode(`--${boundary}\r\nContent-Type: ${opts.mimeType}\r\n\r\n`),
    opts.data,
    enc.encode(`\r\n--${boundary}--`),
  ]);
  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  if (!res.ok) throw new Error(`Drive upload failed (${res.status})`);
  return (await res.json()) as DriveFile;
}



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
