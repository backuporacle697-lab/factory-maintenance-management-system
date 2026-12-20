import { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from './lib/supabase';

export default function AuthGate({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function signIn(event) {
    event.preventDefault(); setError(''); setBusy(true);
    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (authError) setError(authError.message);
    setBusy(false);
  }

  if (loading) return <div className="min-h-screen grid place-items-center text-slate-600">Checking secure session…</div>;
  if (!supabaseConfigured) return <div className="min-h-screen grid place-items-center bg-slate-100 p-6"><div className="max-w-lg rounded-2xl bg-white p-8 shadow"><h1 className="text-xl font-bold text-slate-900">Supabase setup required</h1><p className="mt-3 text-sm text-slate-600">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your deployment environment, then redeploy.</p></div></div>;
  if (session) return <>{children}<button onClick={() => supabase.auth.signOut()} className="fixed bottom-4 right-4 z-50 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow">Sign out</button></>;
  return <div className="min-h-screen grid place-items-center bg-slate-100 p-6"><form onSubmit={signIn} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl"><div className="mb-6"><div className="text-xs font-bold uppercase tracking-widest text-indigo-600">FMMS</div><h1 className="mt-2 text-2xl font-bold text-slate-900">Factory Maintenance</h1><p className="mt-1 text-sm text-slate-500">Sign in with your authorized account</p></div><label className="mb-1 block text-sm font-medium text-slate-700">Email</label><input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2.5" /><label className="mb-1 block text-sm font-medium text-slate-700">Password</label><input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2.5" />{error && <p role="alert" className="mb-3 text-sm text-rose-600">{error}</p>}<button disabled={busy} className="w-full rounded-lg bg-slate-900 py-3 font-semibold text-white disabled:opacity-60">{busy?'Signing in…':'Sign in'}</button><p className="mt-4 text-xs text-slate-500">Accounts are created and assigned roles by your Super Admin.</p></form></div>;
}
