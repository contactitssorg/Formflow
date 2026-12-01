import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileText, Inbox, Lightbulb, Loader2, Plus, TrendingUp, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import type { FormRow } from '../lib/types';
import { formatDate, statusStyles } from '../lib/utils';

interface SubLite { id: string; form_id: string; submitted_at: string }
const DAYS = 14;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function UsageBar({ label, used, max }: { label: string; used: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const color = pct >= 90 ? 'bg-danger' : pct >= 70 ? 'bg-warning' : 'bg-primary';
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-ink-muted">{used} / {max}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-page">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [forms, setForms] = useState<FormRow[]>([]);
  const [subs, setSubs] = useState<SubLite[]>([]);
  const [totalSubs, setTotalSubs] = useState(0);
  const [formCounts, setFormCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    (async () => {
      const since = new Date();
      since.setDate(since.getDate() - (DAYS - 1));
      since.setHours(0, 0, 0, 0);

      const [formsRes, subsRes, countRes] = await Promise.all([
        supabase.from('forms').select('*').order('updated_at', { ascending: false }),
        supabase
          .from('submissions')
          .select('id, form_id, submitted_at')
          .gte('submitted_at', since.toISOString())
          .order('submitted_at', { ascending: false })
          .limit(5000),
        supabase.from('submissions').select('id', { count: 'exact', head: true }),
      ]);
      const f = (formsRes.data as FormRow[]) ?? [];
      setForms(f);
      setSubs((subsRes.data as SubLite[]) ?? []);
      setTotalSubs(countRes.count ?? 0);

      const counts: Record<string, number> = {};
      await Promise.all(
        f.slice(0, 5).map(async (form) => {
          const { count } = await supabase
            .from('submissions').select('id', { count: 'exact', head: true }).eq('form_id', form.id);
          counts[form.id] = count ?? 0;
        }),
      );
      setFormCounts(counts);
      setLoading(false);
    })();
  }, []);

  const chart = useMemo(() => {
    const buckets = new Map<string, { label: string; count: number }>();
    for (let i = DAYS - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      buckets.set(dayKey(d), { label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), count: 0 });
    }
    subs.forEach((s) => {
      const b = buckets.get(dayKey(new Date(s.submitted_at)));
      if (b) b.count++;
    });
    return [...buckets.values()];
  }, [subs]);

  const titleOf = (id: string) => forms.find((f) => f.id === id)?.title ?? 'Unknown form';
  const activeCount = forms.filter((f) => f.status === 'active').length;
  const today = chart[chart.length - 1]?.count ?? 0;
  const avg = (subs.length / DAYS).toFixed(1);

  const topForm = useMemo(() => {
    const tally: Record<string, number> = {};
    subs.forEach((s) => (tally[s.form_id] = (tally[s.form_id] ?? 0) + 1));
    const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    return best ? { title: titleOf(best[0]), n: best[1] } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subs, forms]);

  if (loading) {
    return <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }

  const cards = [
    { label: 'Total forms', value: forms.length, icon: FileText },
    { label: 'Active forms', value: activeCount, icon: Zap },
    { label: 'Total responses', value: totalSubs, icon: Inbox },
    { label: 'Responses today', value: today, icon: TrendingUp },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-ink-muted">Welcome back{profile?.full_name ? `, ${profile.full_name}` : ''}.</p>
        </div>
        <Link to="/forms" className="btn-primary"><Plus className="h-4 w-4" /> New form</Link>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="card p-4 sm:p-5">
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-primary-light text-primary">
              <Icon className="h-4 w-4" />
            </div>
            <p className="text-2xl font-bold">{value}</p>
            <p className="text-sm text-ink-muted">{label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-4 font-semibold">Submission trends <span className="font-normal text-ink-muted">· last {DAYS} days</span></h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ left: -20, right: 8, top: 4 }}>
                <defs>
                  <linearGradient id="tealFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#147B7E" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#147B7E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#E4E7EC" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#667085' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E4E7EC', fontSize: 12 }} />
                <Area type="monotone" dataKey="count" name="Responses" stroke="#147B7E" strokeWidth={2} fill="url(#tealFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card space-y-5 p-5">
          <h2 className="font-semibold">Plan usage</h2>
          <UsageBar label="Forms" used={forms.length} max={profile?.max_forms ?? 15} />
          <UsageBar label="Submissions" used={totalSubs} max={profile?.max_submissions ?? 1000} />
          <div className="rounded-lg bg-primary-light p-3 text-sm text-primary-dark">
            <div className="mb-1 flex items-center gap-1.5 font-semibold"><Lightbulb className="h-4 w-4" /> Insights</div>
            <p>{avg} responses/day on average.</p>
            {topForm && <p className="mt-1">Top form: <b>{topForm.title}</b> ({topForm.n} recent).</p>}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-semibold">Recent forms</h2>
            <Link to="/forms" className="text-sm font-semibold text-primary hover:underline">View all</Link>
          </div>
          {forms.length === 0 ? (
            <p className="p-6 text-sm text-ink-muted">No forms yet. Create your first one!</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-page text-left text-xs uppercase text-ink-muted">
                  <tr><th className="px-5 py-2.5">Form</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Responses</th><th className="px-5 py-2.5">Updated</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {forms.slice(0, 5).map((f) => (
                    <tr key={f.id} className="hover:bg-page/60">
                      <td className="px-5 py-3 font-medium"><Link to={`/forms/${f.id}`} className="hover:text-primary">{f.title}</Link></td>
                      <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${statusStyles[f.status]}`}>{f.status}</span></td>
                      <td className="px-3 py-3">{formCounts[f.id] ?? 0}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-ink-muted">{formatDate(f.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="mb-4 font-semibold">Recent activity</h2>
          {subs.length === 0 ? (
            <p className="text-sm text-ink-muted">No responses yet.</p>
          ) : (
            <ul className="space-y-3">
              {subs.slice(0, 6).map((s) => (
                <li key={s.id} className="flex items-start gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-success" />
                  <div className="min-w-0">
                    <p className="truncate">New response on <b>{titleOf(s.form_id)}</b></p>
                    <p className="text-xs text-ink-muted">{formatDate(s.submitted_at, true)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
