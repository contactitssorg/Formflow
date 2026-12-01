import { createClient } from '@supabase/supabase-js';

const url =
  (import.meta.env.VITE_SUPABASE_URL as string) || 'https://rxmcsutmvpshotgjzauf.supabase.co';
const anonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
  'sb_publishable_M6OYtR-DfG_gy_LOZuoQ4g__cbW7ixf';

export const configMissing = !url || !anonKey;
if (configMissing) console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY');

// Placeholders keep the app from crashing on load; main.tsx shows a setup message instead.
export const supabase = createClient(url || 'http://localhost', anonKey || 'missing-key');

// Used by the public form page: never carries a logged-in user's session, so visitors
// (including logged-in creators) are always treated as anonymous.
export const publicSupabase = createClient(url || 'http://localhost', anonKey || 'missing-key', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'formflow-public' },
});

/** Extracts a readable message from a supabase.functions.invoke error. */
export async function functionError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) return String(body.error);
    } catch {
      /* fall through */
    }
  }
  return (error as Error)?.message ?? 'Something went wrong';
}
