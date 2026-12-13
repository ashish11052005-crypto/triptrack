import { useState, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Truck, Loader2, MailCheck, ShieldCheck, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Field, inputCls, btnPrimary, ErrorNote } from '@/components/ui';

export default function Login() {
  const [mode, setMode] = useState<'driver' | 'admin'>('driver');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // forgot password
  const [forgot, setForgot] = useState(false);
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotError, setForgotError] = useState('');

  const navigate = useNavigate();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) {
      setBusy(false);
      setError(
        err.message === 'Invalid login credentials'
          ? 'Wrong email or password. Please try again.'
          : err.message === 'Email not confirmed'
          ? 'Your email is not confirmed yet. Check your inbox or contact your admin.'
          : err.message
      );
      return;
    }
    const { data: userData } = await supabase.auth.getUser();
    const user = userData?.user ?? null;
    let role = 'driver';
    if (user) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      role = prof?.role ?? 'driver';
    }
    // If they chose admin tab but are actually a driver, warn them
    if (mode === 'admin' && role !== 'admin') {
      await supabase.auth.signOut();
      setBusy(false);
      setError('This account does not have admin access.');
      return;
    }
    navigate(role === 'admin' ? '/' : '/driver', { replace: true });
  };

  const onForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setForgotBusy(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setForgotBusy(false);
    if (err) { setForgotError(err.message); return; }
    setForgotSent(true);
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center bg-slate-950 p-4"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="w-full max-w-sm">
        {/* Brand */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-teal-500 flex items-center justify-center mb-4">
            <Truck className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">TripTrack</h1>
          <p className="text-sm text-slate-400 mt-1">Smart Transport Management</p>
        </div>

        {forgot ? (
          /* ── Forgot password panel ── */
          <form onSubmit={onForgotSubmit} className="bg-white rounded-2xl shadow-xl p-6 space-y-4">
            {forgotSent ? (
              <div className="space-y-4 text-center">
                <div className="flex justify-center">
                  <MailCheck className="w-12 h-12 text-emerald-500" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">Check your email</h2>
                <p className="text-sm text-slate-600">
                  If an account exists for <span className="font-semibold">{email}</span>, a reset
                  link has been sent. It may take a minute to arrive.
                </p>
                <button
                  type="button"
                  onClick={() => { setForgot(false); setForgotSent(false); }}
                  className={`${btnPrimary} w-full`}
                >
                  Back to login
                </button>
              </div>
            ) : (
              <>
                <h2 className="text-lg font-bold text-slate-900">Forgot password?</h2>
                <p className="text-sm text-slate-500">Enter your email and we'll send a reset link.</p>
                <ErrorNote message={forgotError} />
                <Field label="Email">
                  <input
                    type="email" required autoComplete="email" className={inputCls}
                    value={email} onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                  />
                </Field>
                <button type="submit" disabled={forgotBusy} className={`${btnPrimary} w-full`}>
                  {forgotBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  Send reset link
                </button>
                <button
                  type="button"
                  onClick={() => { setForgot(false); setForgotError(''); }}
                  className="w-full text-sm font-semibold text-slate-500 hover:text-teal-700 hover:underline"
                >
                  Back to login
                </button>
              </>
            )}
          </form>
        ) : (
          /* ── Login panel ── */
          <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
            {/* Role tab switcher */}
            <div className="grid grid-cols-2">
              <button
                type="button"
                onClick={() => { setMode('driver'); setError(''); }}
                className={`flex items-center justify-center gap-2 py-3.5 text-sm font-semibold transition-colors ${
                  mode === 'driver'
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                <UserRound className="w-4 h-4" /> Driver
              </button>
              <button
                type="button"
                onClick={() => { setMode('admin'); setError(''); }}
                className={`flex items-center justify-center gap-2 py-3.5 text-sm font-semibold transition-colors ${
                  mode === 'admin'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                <ShieldCheck className="w-4 h-4" /> Admin
              </button>
            </div>

            <form onSubmit={onSubmit} className="p-6 space-y-4">
              {mode === 'admin' && (
                <div className="flex items-center gap-2 rounded-lg bg-slate-900 text-teal-300 text-xs font-medium px-3 py-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Admin portal — full fleet management access
                </div>
              )}
              <ErrorNote message={error} />
              <Field label="Email">
                <input
                  type="email" required autoComplete="email" className={inputCls}
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                />
              </Field>
              <Field label="Password">
                <input
                  type="password" required autoComplete="current-password" className={inputCls}
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="Your password"
                />
              </Field>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => { setForgot(true); setForgotSent(false); setForgotError(''); }}
                  className="text-sm font-semibold text-teal-700 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className={`w-full flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white transition-colors ${
                  mode === 'admin'
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-teal-600 hover:bg-teal-700'
                }`}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === 'admin' ? 'Sign in as Admin' : 'Sign in as Driver'}
              </button>
              <p className="text-center text-sm text-slate-500">
                No account?{' '}
                <Link to="/signup" className="font-semibold text-teal-700 hover:underline">
                  Create one
                </Link>
              </p>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
