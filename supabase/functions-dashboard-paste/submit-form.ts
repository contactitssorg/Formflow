// Public endpoint: validates answers server-side, then inserts the submission with the service role.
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



interface Field {
  id: string;
  field_type: string;
  label: string;
  required: boolean;
  options: unknown;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_TEXT = 5000;

const choices = (f: Field): string[] => (Array.isArray(f.options) ? f.options.map(String) : []);
const isEmpty = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

type Result = { ok: true; value: unknown } | { ok: false; error: string };
const bad = (f: Field, msg: string): Result => ({ ok: false, error: `${f.label}: ${msg}` });

function validate(f: Field, raw: unknown): Result {
  if (isEmpty(raw)) return f.required ? bad(f, 'is required') : { ok: true, value: null };

  switch (f.field_type) {
    case 'text':
    case 'textarea': {
      if (typeof raw !== 'string') return bad(f, 'must be text');
      if (raw.length > MAX_TEXT) return bad(f, 'is too long');
      return { ok: true, value: raw.trim() };
    }
    case 'email': {
      if (typeof raw !== 'string' || raw.length > 320 || !EMAIL_RE.test(raw.trim())) {
        return bad(f, 'must be a valid email');
      }
      return { ok: true, value: raw.trim() };
    }
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(n)) return bad(f, 'must be a number');
      return { ok: true, value: n };
    }
    case 'select':
    case 'radio': {
      if (typeof raw !== 'string' || !choices(f).includes(raw)) return bad(f, 'has an invalid choice');
      return { ok: true, value: raw };
    }
    case 'checkbox': {
      if (!Array.isArray(raw) || !raw.every((x) => typeof x === 'string' && choices(f).includes(x))) {
        return bad(f, 'has an invalid choice');
      }
      return { ok: true, value: [...new Set(raw as string[])] };
    }
    case 'rating': {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 5) return bad(f, 'must be between 1 and 5');
      return { ok: true, value: n };
    }
    case 'slider': {
      const o = (f.options ?? {}) as { min?: number; max?: number; step?: number };
      const min = Number(o.min ?? 1), max = Number(o.max ?? 10);
      const n = Number(raw);
      if (!Number.isFinite(n) || n < min || n > max) return bad(f, `must be between ${min} and ${max}`);
      return { ok: true, value: n };
    }
    case 'file': {
      if (!Array.isArray(raw) || raw.length !== 1 || typeof raw[0] !== 'string' || !UUID_RE.test(raw[0])) {
        return bad(f, 'has an invalid upload');
      }
      return { ok: true, value: raw }; // resolved to metadata below
    }
    default:
      return bad(f, 'has an unsupported type');
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => null);
    const formId = body?.form_id;
    const answers = body?.answers;
    if (
      typeof formId !== 'string' || !UUID_RE.test(formId) ||
      typeof answers !== 'object' || answers === null || Array.isArray(answers)
    ) return json({ error: 'Invalid request' }, 400);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });

    const { data: form } = await admin.from('forms').select('id, user_id, status').eq('id', formId).maybeSingle();
    if (!form || form.status !== 'active') return json({ error: 'This form is not accepting responses' }, 404);

    // Owner quota: total submissions across all of the owner's forms
    const { data: profile } = await admin
      .from('profiles').select('max_submissions').eq('id', form.user_id).single();
    const { data: ownForms } = await admin.from('forms').select('id').eq('user_id', form.user_id);
    const { count } = await admin
      .from('submissions')
      .select('id', { count: 'exact', head: true })
      .in('form_id', (ownForms ?? []).map((f) => f.id));
    if (profile && (count ?? 0) >= profile.max_submissions) {
      return json({ error: 'This form has reached its response limit.' }, 429);
    }

    const { data: fields, error: fieldsErr } = await admin
      .from('form_fields').select('id, field_type, label, required, options').eq('form_id', formId);
    if (fieldsErr || !fields) throw fieldsErr ?? new Error('fields not found');

    const clean: Record<string, unknown> = {};
    const fileFields: { fieldId: string; uploadId: string }[] = [];
    const errors: string[] = [];

    for (const f of fields as Field[]) {
      const r = validate(f, (answers as Record<string, unknown>)[f.id]);
      if (!r.ok) { errors.push(r.error); continue; }
      if (f.field_type === 'file' && r.value) fileFields.push({ fieldId: f.id, uploadId: (r.value as string[])[0] });
      else clean[f.id] = r.value;
    }
    if (errors.length) return json({ error: errors[0], errors }, 400);

    // Verify uploads belong to this form + field and are unclaimed
    const uploadIds = fileFields.map((f) => f.uploadId);
    if (uploadIds.length) {
      const { data: ups } = await admin
        .from('file_uploads')
        .select('id, field_id, original_filename, submission_id')
        .eq('form_id', formId)
        .in('id', uploadIds);
      for (const ff of fileFields) {
        const up = ups?.find((u) => u.id === ff.uploadId);
        if (!up || up.field_id !== ff.fieldId || up.submission_id) {
          return json({ error: 'An uploaded file is invalid. Please re-upload it.' }, 400);
        }
        clean[ff.fieldId] = [{ upload_id: up.id, filename: up.original_filename }];
      }
    }

    const { data: sub, error: subErr } = await admin
      .from('submissions').insert({ form_id: formId, answers: clean }).select('id').single();
    if (subErr) throw subErr;

    if (uploadIds.length) {
      const { error: linkErr } = await admin
        .from('file_uploads').update({ submission_id: sub.id }).in('id', uploadIds).eq('form_id', formId);
      if (linkErr) throw linkErr;
    }

    return json({ ok: true, submission_id: sub.id });
  } catch (e) {
    console.error('submit-form error', e);
    return json({ error: 'Could not submit the form. Please try again.' }, 500);
  }
});
