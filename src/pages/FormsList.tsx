import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart3, Copy, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import type { FormRow } from '../lib/types';
import { formatDate, publicUrl, randomSuffix, slugify, statusStyles } from '../lib/utils';

export default function FormsList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [forms, setForms] = useState<FormRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    const { data, error } = await supabase.from('forms').select('*').order('updated_at', { ascending: false });
    if (error) toast.error(error.message);
    setForms((data as FormRow[]) ?? []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const create = async () => {
    if (!user) return;
    const title = newTitle.trim();
    if (!title) return toast.error('Please enter a form title');
    setCreating(true);
    const base = slugify(title) || 'form';
    const { data, error } = await supabase
      .from('forms')
      .insert({
        user_id: user.id,
        title,
        description: newDesc.trim(),
        slug: `${base}-${randomSuffix()}${randomSuffix()}`,
      })
      .select('id')
      .single();
    setCreating(false);
    if (error) return toast.error(error.message);
    navigate(`/forms/${data.id}`);
  };

  const remove = async (f: FormRow) => {
    if (!window.confirm(`Delete "${f.title}" and all of its responses? This cannot be undone.`)) return;
    const { error } = await supabase.from('forms').delete().eq('id', f.id);
    if (error) return toast.error(error.message);
    setForms((prev) => prev.filter((x) => x.id !== f.id));
    toast.success('Form deleted');
  };

  const copy = async (f: FormRow) => {
    await navigator.clipboard.writeText(publicUrl(f.slug));
    toast.success('Link copied');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Forms</h1>
          <p className="text-sm text-ink-muted">Create, publish and manage your forms.</p>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary">
          <Plus className="h-4 w-4" /> New form
        </button>
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !creating && setShowNew(false)} />
          <form
            onSubmit={(e) => { e.preventDefault(); create(); }}
            className="card relative w-full max-w-md space-y-4 p-6"
          >
            <h2 className="text-lg font-semibold">Name your form</h2>
            <div>
              <label className="label" htmlFor="new-title">Form title <span className="text-danger">*</span></label>
              <input
                id="new-title"
                autoFocus
                className="input"
                placeholder="e.g. Customer feedback survey"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="new-desc">Description <span className="font-normal text-ink-muted">(optional)</span></label>
              <textarea
                id="new-desc"
                rows={3}
                className="input"
                placeholder="Tell people what this form is for"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" disabled={creating} onClick={() => setShowNew(false)}>Cancel</button>
              <button className="btn-primary" disabled={creating}>
                {creating && <Loader2 className="h-4 w-4 animate-spin" />} Create form
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : forms.length === 0 ? (
        <div className="card p-10 text-center text-ink-muted">No forms yet. Click “New form” to get started.</div>
      ) : (
        <div className="grid gap-3">
          {forms.map((f) => (
            <div key={f.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <Link to={`/forms/${f.id}`} className="block truncate font-semibold hover:text-primary">{f.title}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold capitalize ${statusStyles[f.status]}`}>{f.status}</span>
                  <span>/f/{f.slug}</span>
                  <span>· Updated {formatDate(f.updated_at)}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {f.status === 'active' && (
                  <button onClick={() => copy(f)} className="btn-secondary !px-3" title="Copy link"><Copy className="h-4 w-4" /></button>
                )}
                <Link to={`/forms/${f.id}/responses`} className="btn-secondary !px-3" title="Responses"><BarChart3 className="h-4 w-4" /></Link>
                <Link to={`/forms/${f.id}`} className="btn-secondary !px-3" title="Edit"><Pencil className="h-4 w-4" /></Link>
                <button onClick={() => remove(f)} className="btn-danger !px-3" title="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
