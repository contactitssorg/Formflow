import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import FieldRenderer from '../components/FieldRenderer';
import { functionError, publicSupabase as supabase } from '../lib/supabase';
import type { AnswerValue, FieldRow, FormRow } from '../lib/types';
import { validateAnswer, validateFile } from '../lib/validate';

export default function PublicForm() {
  const { slug } = useParams();
  const [form, setForm] = useState<FormRow | null>(null);
  const [fields, setFields] = useState<FieldRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  // Remember completed uploads so a retry after a failed submit doesn't re-upload.
  const uploaded = useRef<Record<string, { file: File; uploadId: string }>>({});

  // Embed mode (?embed=1): transparent page that reports its height to the parent site.
  const [search] = useSearchParams();
  const embed = search.get('embed') === '1';
  useEffect(() => {
    if (!embed) return;
    document.body.style.background = 'transparent';
    const send = () =>
      window.parent.postMessage({ type: 'formflow:height', height: document.body.scrollHeight }, '*');
    const ro = new ResizeObserver(send);
    ro.observe(document.body);
    send();
    return () => ro.disconnect();
  }, [embed]);

  useEffect(() => {
    (async () => {
      const { data: f } = await supabase.from('forms').select('*').eq('slug', slug!).eq('status', 'active').maybeSingle();
      if (f) {
        const { data: fl } = await supabase.from('form_fields').select('*').eq('form_id', f.id).order('position');
        const rows = (fl as FieldRow[]) ?? [];
        setForm(f as FormRow);
        setFields(rows);
        const init: Record<string, AnswerValue> = {};
        rows.forEach((r) => { if (r.field_type === 'slider' && r.required) init[r.id] = Number((r.options as { min?: number })?.min ?? 1); });
        setAnswers(init);
      }
      setLoading(false);
    })();
  }, [slug]);

  const setAnswer = (field: FieldRow, v: AnswerValue) => {
    let err: string | null = null;
    if (field.field_type === 'file' && v instanceof File) err = validateFile(field, v);
    setAnswers((a) => ({ ...a, [field.id]: v }));
    setErrors((e) => ({ ...e, [field.id]: err }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;

    const nextErrors: Record<string, string | null> = {};
    fields.forEach((f) => { nextErrors[f.id] = validateAnswer(f, answers[f.id]); });
    setErrors(nextErrors);
    const firstBad = fields.find((f) => nextErrors[f.id]);
    if (firstBad) {
      document.getElementById(`field-${firstBad.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return toast.error('Please fix the highlighted fields');
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {};
      for (const f of fields) {
        const v = answers[f.id];
        if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;

        if (f.field_type === 'file' && v instanceof File) {
          const cached = uploaded.current[f.id];
          if (cached && cached.file === v) {
            payload[f.id] = [cached.uploadId];
            continue;
          }
          const fd = new FormData();
          fd.append('form_id', form.id);
          fd.append('field_id', f.id);
          fd.append('file', v);
          const { data, error } = await supabase.functions.invoke('upload-file', { body: fd });
          if (error) throw new Error(await functionError(error));
          uploaded.current[f.id] = { file: v, uploadId: data.upload_id };
          payload[f.id] = [data.upload_id];
        } else if (f.field_type === 'number' || f.field_type === 'slider' || f.field_type === 'rating') {
          payload[f.id] = Number(v);
        } else {
          payload[f.id] = v;
        }
      }

      const { error } = await supabase.functions.invoke('submit-form', { body: { form_id: form.id, answers: payload } });
      if (error) throw new Error(await functionError(error));
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  if (!form) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-xl font-semibold">Form unavailable</p>
        <p className="text-sm text-ink-muted">This form doesn't exist or isn't accepting responses.</p>
      </div>
    );
  }

  const color = form.theme_color || '#147B7E';

  return (
    <div className={embed ? '' : 'min-h-screen bg-page sm:py-8'}>
      <div
        className={
          embed
            ? 'mx-auto max-w-xl overflow-hidden rounded-xl border border-line bg-white'
            : 'mx-auto max-w-xl overflow-hidden bg-white sm:rounded-2xl sm:border sm:border-line sm:shadow-card'
        }
      >
        <div className="px-6 py-8 text-white" style={{ background: color }}>
          <h1 className="text-2xl font-bold">{form.title}</h1>
          {form.description && (
            <p className="mt-2 whitespace-pre-line text-sm text-white/90">{form.description}</p>
          )}
        </div>

        {done ? (
          <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <CheckCircle2 className="h-14 w-14" style={{ color }} />
            <p className="text-lg font-semibold">{form.thank_you_message || 'Thank you! Your response has been recorded.'}</p>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-6 px-6 py-6">
            {fields.map((f) => (
              <FieldRenderer
                key={f.id}
                field={f}
                color={color}
                value={answers[f.id]}
                error={errors[f.id]}
                disabled={submitting}
                onChange={(v) => setAnswer(f, v)}
              />
            ))}
            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-semibold text-white transition disabled:opacity-60"
              style={{ background: color }}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Submitting…' : 'Submit'}
            </button>
          </form>
        )}

        <div className="flex items-center justify-center gap-1.5 border-t border-line py-4 text-xs text-ink-muted">
          <Workflow className="h-3.5 w-3.5" /> Powered by FormFlow
        </div>
      </div>
    </div>
  );
}
