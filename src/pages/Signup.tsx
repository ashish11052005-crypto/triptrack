import { useState, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Truck, Loader2, ShieldCheck, UserRound, Eye, EyeOff } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Field, inputCls, btnPrimary, ErrorNote } from '@/components/ui';

export default function Signup() {
  const [mode, setMode] = useState<'driver' | 'admin'>('driver');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminKey, setAdminKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'admin' && adminKey.trim() !== 'TRIPTRACK-ADMIN-2026') {
      setError('Invalid admin key. Contact your company owner.');
      return;
    }

    setBusy(true);
    const { data, error: err } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          ...(mode === 'admin' ? { signup_company_key: 'TRIPTRACK-ADMIN-2026' } : {}),
        },
      },
    });

    if (err) {
      setBusy(false);
      setError(
        err.message.includes('already registered')
          ? 'An account with this email already exists. Try signing in.'
          : err.message
      );
      return;
    }

    if (data.session) {
      // Check actual role assigned by DB trigger
      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.session.user.id)
        .maybeSingle();
      navigate(prof?.role === 'admin' ? '/' : '/driver', { replace: true });
    } else {
      setBusy(false);
      setError('Account created! Please check your email to confirm, then sign in.');
    }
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
          <p className="text-sm text-slate-400 mt-1">Create your account</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          {/* Role tab switcher */}
          <div className="grid grid-cols-2">
            <button
              type="button"
              onClick={() => { setMode('driver'); setError(''); setAdminKey(''); }}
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
                Admin registration requires the company admin key
              </div>
            )}
            <ErrorNote message={error} />
            <Field label="Full name">
              <input
                type="text" required className={inputCls}
                value={fullName} onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
              />
            </Field>
            <Field label="Email">
              <input
                type="email" required autoComplete="email" className={inputCls}
                value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </Field>
            <Field label="Password">
              <input
                type="password" required minLength={6} autoComplete="new-password"
                className={inputCls}
                value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
              />
            </Field>
            {mode === 'admin' && (
              <Field label="Admin key">
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    required
                    className={`${inputCls} pr-10`}
                    value={adminKey}
                    onChange={(e) => setAdminKey(e.target.value)}
                    placeholder="Enter company admin key"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </Field>
            )}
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
              {mode === 'admin' ? 'Create Admin Account' : 'Create Driver Account'}
            </button>
            <p className="text-center text-sm text-slate-500">
              Already registered?{' '}
              <Link to="/login" className="font-semibold text-teal-700 hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
