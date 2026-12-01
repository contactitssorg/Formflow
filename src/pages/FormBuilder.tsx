import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, BarChart3, Copy, ExternalLink, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import FieldRenderer from '../components/FieldRenderer';
import { supabase } from '../lib/supabase';
import type { AnswerValue, FieldRow, FieldType, FileOptions, FormRow, FormStatus, SliderOptions } from '../lib/types';
import {
  FIELD_TYPES, defaultOptions, fieldTypeLabel, getChoices, getFileOptions, getSlider,
  isChoiceType, publicUrl, slugify,
} from '../lib/utils';

type Tab = 'build' | 'settings' | 'preview' | 'embed';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Keeps raw text locally so typing newlines / commas isn't swallowed by normalization. */
function LinesEditor({ value, onChange, rows = 4 }: { value: string[]; onChange: (v: string[]) => void; rows?: number }) {
  const [text, setText] = useState(value.join('\n'));
  return (
    <textarea
      className="input"
      rows={rows}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split('\n').map((s) => s.trim()).filter(Boolean));
      }}
    />
  );
}

function ExtensionsEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(', '));
  return (
    <input
      className="input"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(',').map((s) => s.trim().toLowerCase().replace(/^\./, '')).filter(Boolean));
      }}
    />
  );
}

export default function FormBuilder() {
  const { id } = useParams();
  const [form, setForm] = useState<FormRow | null>(null);
  const [fields, setFields] = useState<FieldRow[]>([]);
  const [originalIds, setOriginalIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<Tab>('build');
  const [openId, setOpenId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Record<string, AnswerValue>>({});

  useEffect(() => {
    (async () => {
      const [f, fl] = await Promise.all([
        supabase.from('forms').select('*').eq('id', id!).maybeSingle(),
        supabase.from('form_fields').select('*').eq('form_id', id!).order('position'),
      ]);
      if (f.error || !f.data) toast.error('Form not found');
      setForm((f.data as FormRow) ?? null);
      const rows = (fl.data as FieldRow[]) ?? [];
      setFields(rows);
      setOriginalIds(rows.map((r) => r.id));
      setLoading(false);
    })();
  }, [id]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const patchForm = (p: Partial<FormRow>) => { setForm((f) => (f ? { ...f, ...p } : f)); setDirty(true); };
  const patchField = (fid: string, p: Partial<FieldRow>) => {
    setFields((fs) => fs.map((f) => (f.id === fid ? { ...f, ...p } : f)));
    setDirty(true);
  };

  const addField = (type: FieldType) => {
    if (!form) return;
    const f: FieldRow = {
      id: crypto.randomUUID(),
      form_id: form.id,
      field_type: type,
      label: fieldTypeLabel(type),
      placeholder: '',
      required: false,
      options: defaultOptions(type),
      position: fields.length,
    };
    setFields((fs) => [...fs, f]);
    setOpenId(f.id);
    setDirty(true);
  };

  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[idx], next[j]] = [next[j], next[idx]];
    setFields(next);
    setDirty(true);
  };

  const removeField = (fid: string) => {
    setFields((fs) => fs.filter((f) => f.id !== fid));
    setDirty(true);
  };

  const validate = (): string | null => {
    if (!form) return 'Form not loaded';
    if (!form.title.trim()) return 'Give your form a title';
    if (!SLUG_RE.test(form.slug)) return 'URL slug may only contain lowercase letters, numbers and hyphens';
    for (const f of fields) {
      if (!f.label.trim()) return 'Every field needs a label';
      if (isChoiceType(f.field_type) && getChoices(f).length === 0) return `"${f.label}" needs at least one option`;
      if (f.field_type === 'slider') {
        const s = getSlider(f);
        if (!(s.min < s.max) || s.step <= 0) return `"${f.label}": slider min must be below max and step above 0`;
      }
      if (f.field_type === 'file') {
        const o = getFileOptions(f);
        if (o.maxSizeMB <= 0 || o.maxSizeMB > 25) return `"${f.label}": max file size must be between 1 and 25 MB`;
      }
    }
    if (form.status === 'active' && fields.length === 0) return 'Add at least one field before publishing';
    return null;
  };

  const save = async () => {
    const problem = validate();
    if (problem || !form) return toast.error(problem ?? 'Nothing to save');
    setSaving(true);
    try {
      const { error: fe } = await supabase
        .from('forms')
        .update({
          title: form.title.trim(),
          description: (form.description ?? '').trim(),
          slug: form.slug,
          status: form.status,
          theme_color: form.theme_color,
          thank_you_message: form.thank_you_message,
        })
        .eq('id', form.id);
      if (fe) throw new Error(fe.code === '23505' ? 'That URL slug is already taken' : fe.message);

      const rows = fields.map((f, i) => ({
        id: f.id, form_id: form.id, field_type: f.field_type, label: f.label.trim(),
        placeholder: f.placeholder ?? '', required: f.required, options: f.options, position: i,
      }));
      if (rows.length) {
        const { error } = await supabase.from('form_fields').upsert(rows, { onConflict: 'id' });
        if (error) throw new Error(error.message);
      }
      const removed = originalIds.filter((oid) => !rows.some((r) => r.id === oid));
      if (removed.length) {
        const { error } = await supabase.from('form_fields').delete().in('id', removed);
        if (error) throw new Error(error.message);
      }
      setOriginalIds(rows.map((r) => r.id));
      setDirty(false);
      toast.success('Saved');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!form) return <div className="card p-8 text-center">Form not found. <Link to="/forms" className="text-primary underline">Back to forms</Link></div>;

  const color = form.theme_color || '#147B7E';
  const tabs: { id: Tab; label: string }[] = [
    { id: 'build', label: 'Fields' },
    { id: 'settings', label: 'Settings' },
    { id: 'preview', label: 'Preview' },
    { id: 'embed', label: 'Share & Embed' },
  ];

  const esc = (s: string) => s.replace(/"/g, '&quot;');
  const frameId = `formflow-${form.slug}`;
  const embedUrl = `${publicUrl(form.slug)}?embed=1`;
  const embedCode =
    `<iframe id="${frameId}" src="${embedUrl}" title="${esc(form.title)}" width="100%" height="700" style="border:0;max-width:640px;" loading="lazy"></iframe>\n` +
    `<script>window.addEventListener("message",function(e){var f=document.getElementById("${frameId}");` +
    `if(f&&e.source===f.contentWindow&&e.data&&e.data.type==="formflow:height"){f.style.height=e.data.height+"px";}});</script>`;
  const simpleCode = `<iframe src="${embedUrl}" title="${esc(form.title)}" width="100%" height="700" style="border:0;" loading="lazy"></iframe>`;
  const copyText = async (t: string) => { await navigator.clipboard.writeText(t); toast.success('Copied'); };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/forms" className="btn-secondary !px-3" aria-label="Back"><ArrowLeft className="h-4 w-4" /></Link>
          <h1 className="truncate text-xl font-bold sm:text-2xl">Edit form</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input !w-auto !py-2"
            value={form.status}
            onChange={(e) => patchForm({ status: e.target.value as FormStatus })}
            aria-label="Status"
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
          <Link to={`/forms/${form.id}/responses`} className="btn-secondary"><BarChart3 className="h-4 w-4" /> Responses</Link>
          <button onClick={save} disabled={saving || !dirty} className="btn-primary">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </button>
        </div>
      </div>

      <div className="card space-y-4 p-5">
        <div>
          <label className="label" htmlFor="form-title">Form title <span className="text-danger">*</span></label>
          <input
            id="form-title"
            className="input !py-3 text-base font-semibold"
            placeholder="e.g. Customer feedback survey"
            value={form.title}
            onChange={(e) => patchForm({ title: e.target.value })}
          />
        </div>
        <div>
          <label className="label" htmlFor="form-desc">Description <span className="font-normal text-ink-muted">(optional)</span></label>
          <textarea
            id="form-desc"
            className="input"
            rows={2}
            placeholder="Tell people what this form is for"
            value={form.description ?? ''}
            onChange={(e) => patchForm({ description: e.target.value })}
          />
        </div>
      </div>

      {form.status === 'active' && !dirty && (
        <div className="card flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="min-w-0 flex-1 truncate text-ink-muted">{publicUrl(form.slug)}</span>
          <button
            className="btn-secondary !py-1.5"
            onClick={async () => { await navigator.clipboard.writeText(publicUrl(form.slug)); toast.success('Link copied'); }}
          ><Copy className="h-4 w-4" /> Copy</button>
          <a className="btn-secondary !py-1.5" href={publicUrl(form.slug)} target="_blank" rel="noreferrer">
            <ExternalLink className="h-4 w-4" /> Open
          </a>
        </div>
      )}

      <div className="flex gap-1 rounded-lg bg-white p-1 shadow-card ring-1 ring-line sm:w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 rounded-md px-4 py-2 text-sm font-semibold transition sm:flex-none ${
              tab === t.id ? 'bg-primary text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >{t.label}</button>
        ))}
      </div>

      {tab === 'build' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {fields.length === 0 && <div className="card p-8 text-center text-sm text-ink-muted">No fields yet. Add one from the panel.</div>}
            {fields.map((f, idx) => {
              const open = openId === f.id;
              return (
                <div key={f.id} className="card">
                  <div className="flex items-center gap-2 p-3">
                    <button className="min-w-0 flex-1 text-left" onClick={() => setOpenId(open ? null : f.id)}>
                      <p className="truncate text-sm font-semibold">{f.label || 'Untitled'}{f.required && <span className="text-danger"> *</span>}</p>
                      <p className="text-xs text-ink-muted">{fieldTypeLabel(f.field_type)}</p>
                    </button>
                    <button className="rounded p-1.5 hover:bg-page disabled:opacity-30" disabled={idx === 0} onClick={() => move(idx, -1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 hover:bg-page disabled:opacity-30" disabled={idx === fields.length - 1} onClick={() => move(idx, 1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-danger hover:bg-danger/10" onClick={() => removeField(f.id)} aria-label="Delete field"><Trash2 className="h-4 w-4" /></button>
                  </div>

                  {open && (
                    <div className="space-y-4 border-t border-line p-4">
                      <div>
                        <label className="label">Label</label>
                        <input className="input" value={f.label} onChange={(e) => patchField(f.id, { label: e.target.value })} />
                      </div>
                      {f.field_type !== 'rating' && f.field_type !== 'slider' && f.field_type !== 'radio' && f.field_type !== 'checkbox' && f.field_type !== 'file' && (
                        <div>
                          <label className="label">Placeholder</label>
                          <input className="input" value={f.placeholder ?? ''} onChange={(e) => patchField(f.id, { placeholder: e.target.value })} />
                        </div>
                      )}
                      {isChoiceType(f.field_type) && (
                        <div>
                          <label className="label">Options (one per line)</label>
                          <LinesEditor value={getChoices(f)} onChange={(v) => patchField(f.id, { options: v })} />
                        </div>
                      )}
                      {f.field_type === 'slider' && (
                        <div className="grid grid-cols-3 gap-3">
                          {(['min', 'max', 'step'] as const).map((k) => (
                            <div key={k}>
                              <label className="label capitalize">{k}</label>
                              <input
                                type="number"
                                className="input"
                                value={getSlider(f)[k]}
                                onChange={(e) => patchField(f.id, { options: { ...getSlider(f), [k]: Number(e.target.value) } satisfies SliderOptions })}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                      {f.field_type === 'file' && (
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="label">Max size (MB)</label>
                            <input
                              type="number" min={1} max={25} className="input"
                              value={getFileOptions(f).maxSizeMB}
                              onChange={(e) => patchField(f.id, { options: { ...getFileOptions(f), maxSizeMB: Number(e.target.value) } satisfies FileOptions })}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="label">Allowed extensions (comma separated)</label>
                            <ExtensionsEditor
                              value={getFileOptions(f).allowedExtensions}
                              onChange={(v) => patchField(f.id, { options: { ...getFileOptions(f), allowedExtensions: v } satisfies FileOptions })}
                            />
                          </div>
                        </div>
                      )}
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox" className="h-4 w-4 rounded accent-primary"
                          checked={f.required} onChange={(e) => patchField(f.id, { required: e.target.checked })}
                        />
                        Required
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="card h-fit p-4 lg:sticky lg:top-6">
            <h2 className="mb-3 font-semibold">Add field</h2>
            <div className="grid grid-cols-2 gap-2">
              {FIELD_TYPES.map((t) => (
                <button key={t.type} onClick={() => addField(t.type)} className="btn-secondary !justify-start !px-3 !py-2 text-xs">
                  <Plus className="h-3.5 w-3.5 text-primary" /> {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="card max-w-2xl space-y-5 p-5">
          <div>
            <label className="label">Public URL slug</label>
            <div className="flex items-center gap-2">
              <span className="hidden text-sm text-ink-muted sm:inline">/f/</span>
              <input className="input" value={form.slug} onChange={(e) => patchForm({ slug: slugify(e.target.value) })} />
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">Lowercase letters, numbers and hyphens only. Changing it breaks existing links.</p>
          </div>
          <div>
            <label className="label">Theme colour</label>
            <div className="flex items-center gap-3">
              <input
                type="color" className="h-10 w-14 cursor-pointer rounded border border-line bg-white p-1"
                value={color} onChange={(e) => patchForm({ theme_color: e.target.value })}
              />
              <input className="input !w-32" value={color} onChange={(e) => patchForm({ theme_color: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Thank-you message</label>
            <textarea
              className="input" rows={3} value={form.thank_you_message ?? ''}
              onChange={(e) => patchForm({ thank_you_message: e.target.value })}
            />
          </div>
        </div>
      )}

      {tab === 'embed' && (
        <div className="max-w-3xl space-y-5">
          {(form.status !== 'active' || dirty) && (
            <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
              Set the status to <b>Active</b> and click Save before sharing. Draft and archived forms are not visible to visitors.
            </div>
          )}

          <div className="card space-y-2 p-5">
            <h2 className="font-semibold">Direct link</h2>
            <p className="text-sm text-ink-muted">Share by email, WhatsApp, social media or a QR code.</p>
            <div className="flex gap-2">
              <input readOnly className="input" value={publicUrl(form.slug)} onFocus={(e) => e.target.select()} />
              <button className="btn-secondary" onClick={() => copyText(publicUrl(form.slug))}><Copy className="h-4 w-4" /> Copy</button>
            </div>
          </div>

          <div className="card space-y-2 p-5">
            <h2 className="font-semibold">Embed on a website</h2>
            <p className="text-sm text-ink-muted">
              Paste this where you want the form to appear (a custom-HTML block in WordPress, Wix, Webflow, Squarespace, Shopify or plain HTML). It resizes itself to fit the form.
            </p>
            <textarea readOnly rows={6} className="input font-mono text-xs" value={embedCode} onFocus={(e) => e.target.select()} />
            <button className="btn-primary" onClick={() => copyText(embedCode)}><Copy className="h-4 w-4" /> Copy embed code</button>
          </div>

          <div className="card space-y-2 p-5">
            <h2 className="font-semibold">Simple embed (fixed height)</h2>
            <p className="text-sm text-ink-muted">Use this if your site doesn't allow scripts. Adjust the height if the form is cut off.</p>
            <textarea readOnly rows={3} className="input font-mono text-xs" value={simpleCode} onFocus={(e) => e.target.select()} />
            <button className="btn-secondary" onClick={() => copyText(simpleCode)}><Copy className="h-4 w-4" /> Copy</button>
          </div>
        </div>
      )}

      {tab === 'preview' && (
        <div className="mx-auto max-w-xl overflow-hidden rounded-xl border border-line bg-white shadow-card">
          <div className="px-6 py-7 text-white" style={{ background: color }}>
            <h2 className="text-xl font-bold">{form.title || 'Untitled form'}</h2>
            {form.description && <p className="mt-2 whitespace-pre-line text-sm text-white/90">{form.description}</p>}
          </div>
          <div className="space-y-5 p-6">
            {fields.length === 0 && <p className="text-sm text-ink-muted">Add fields to see a preview.</p>}
            {fields.map((f) => (
              <FieldRenderer
                key={f.id} field={f} color={color}
                value={preview[f.id]} onChange={(v) => setPreview((p) => ({ ...p, [f.id]: v }))}
              />
            ))}
            {fields.length > 0 && (
              <button className="w-full rounded-lg py-3 text-sm font-semibold text-white" style={{ background: color }} type="button">
                Submit
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
