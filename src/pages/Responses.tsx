import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink, Loader2, Paperclip, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import type { FieldRow, FileUploadRow, FormRow, SubmissionRow } from '../lib/types';
import { formatBytes, formatDate } from '../lib/utils';

type FileRef = { upload_id: string; filename: string };

export default function Responses() {
  const { id } = useParams();
  const [form, setForm] = useState<FormRow | null>(null);
  const [fields, setFields] = useState<FieldRow[]>([]);
  const [subs, setSubs] = useState<SubmissionRow[]>([]);
  const [uploads, setUploads] = useState<Record<string, FileUploadRow>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [f, fl, s, u] = await Promise.all([
        supabase.from('forms').select('*').eq('id', id!).maybeSingle(),
        supabase.from('form_fields').select('*').eq('form_id', id!).order('position'),
        supabase.from('submissions').select('*').eq('form_id', id!).order('submitted_at', { ascending: false }).limit(2000),
        supabase.from('file_uploads').select('*').eq('form_id', id!),
      ]);
      setForm((f.data as FormRow) ?? null);
      setFields((fl.data as FieldRow[]) ?? []);
      setSubs((s.data as SubmissionRow[]) ?? []);
      setUploads(Object.fromEntries(((u.data as FileUploadRow[]) ?? []).map((x) => [x.id, x])));
      setLoading(false);
    })();
  }, [id]);

  const cellText = (f: FieldRow, v: unknown): string => {
    if (v === null || v === undefined) return '';
    if (f.field_type === 'file') return ((v as FileRef[]) ?? []).map((r) => r.filename).join('; ');
    if (Array.isArray(v)) return v.join('; ');
    return String(v);
  };

  const remove = async (sid: string) => {
    if (!window.confirm('Delete this response?')) return;
    const { error } = await supabase.from('submissions').delete().eq('id', sid);
    if (error) return toast.error(error.message);
    setSubs((p) => p.filter((s) => s.id !== sid));
  };

  const exportCsv = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const header = ['Submitted at', ...fields.map((f) => f.label)].map(esc).join(',');
    const lines = subs.map((s) =>
      [
        new Date(s.submitted_at).toISOString(),
        ...fields.map((f) => {
          if (f.field_type === 'file') {
            return ((s.answers[f.id] as FileRef[]) ?? [])
              .map((r) => uploads[r.upload_id]?.drive_web_view_link ?? r.filename).join('; ');
          }
          return cellText(f, s.answers[f.id]);
        }),
      ].map((c) => esc(String(c))).join(','),
    );
    const blob = new Blob(['﻿' + [header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${form?.slug ?? 'responses'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (loading) return <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!form) return <div className="card p-8 text-center">Form not found. <Link to="/forms" className="text-primary underline">Back</Link></div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link to={`/forms/${form.id}`} className="btn-secondary !px-3" aria-label="Back"><ArrowLeft className="h-4 w-4" /></Link>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold">{form.title}</h1>
            <p className="text-sm text-ink-muted">{subs.length} response{subs.length === 1 ? '' : 's'}</p>
          </div>
        </div>
        <button onClick={exportCsv} disabled={subs.length === 0} className="btn-secondary">
          <Download className="h-4 w-4" /> Export CSV
        </button>
      </div>

      {subs.length === 0 ? (
        <div className="card p-10 text-center text-ink-muted">No responses yet.</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-page text-left text-xs uppercase text-ink-muted">
              <tr>
                <th className="whitespace-nowrap px-4 py-3">Submitted</th>
                {fields.map((f) => <th key={f.id} className="whitespace-nowrap px-4 py-3">{f.label}</th>)}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {subs.map((s) => (
                <tr key={s.id} className="align-top hover:bg-page/60">
                  <td className="whitespace-nowrap px-4 py-3 text-ink-muted">{formatDate(s.submitted_at, true)}</td>
                  {fields.map((f) => (
                    <td key={f.id} className="max-w-xs px-4 py-3">
                      {f.field_type === 'file' ? (
                        <div className="space-y-1">
                          {((s.answers[f.id] as FileRef[]) ?? []).map((r) => {
                            const up = uploads[r.upload_id];
                            return up ? (
                              <a key={r.upload_id} href={up.drive_web_view_link} target="_blank" rel="noreferrer"
                                 className="inline-flex items-center gap-1.5 text-primary hover:underline">
                                <Paperclip className="h-3.5 w-3.5" />
                                <span className="truncate">{r.filename}</span>
                                <span className="text-xs text-ink-muted">({formatBytes(up.file_size)})</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : <span key={r.upload_id}>{r.filename}</span>;
                          })}
                        </div>
                      ) : (
                        <span className="break-words">{cellText(f, s.answers[f.id])}</span>
                      )}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => remove(s.id)} className="rounded p-1.5 text-danger hover:bg-danger/10" aria-label="Delete response">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
