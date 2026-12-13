import { useEffect, useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, Loader2, KeyRound, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Field, inputCls, btnPrimary, ErrorNote } from '@/components/ui';

export default function ResetPassword() {
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  // The recovery link signs the user in with a recovery session.
  // Give the client a moment to pick the tokens out of the URL.
  useEffect(() => {
    const timer = setTimeout(async () => {
      const { data } = await supabase.auth.getSession();
      setHasSession(Boolean(data.session));
      setChecking(false);
    }, 500);
    return () => clearTimeout(timer);
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setDone(true);
  };

  const finish = async () => {
    await supabase.auth.signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-teal-500 flex items-center justify-center mb-4">
            <Truck className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">TripTrack</h1>
          <p className="text-sm text-slate-400 mt-1">Set a new password</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-6 space-y-4">
          {checking ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
            </div>
          ) : !hasSession ? (
            <>
              <ErrorNote message="This reset link is invalid or has expired. Please request a new one from the login page." />
              <button onClick={() => navigate('/login', { replace: true })} className={`${btnPrimary} w-full`}>
                Back to login
              </button>
            </>
          ) : done ? (
            <>
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-500" />
                <p className="text-sm text-slate-700">
                  Your password has been changed. You can now sign in with your new password.
                </p>
              </div>
              <button onClick={() => void finish()} className={`${btnPrimary} w-full`}>
                Go to login
              </button>
            </>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <ErrorNote message={error} />
              <Field label="New password">
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className={inputCls}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                />
              </Field>
              <Field label="Confirm new password">
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className={inputCls}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat the password"
                />
              </Field>
              <button type="submit" disabled={busy} className={`${btnPrimary} w-full`}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                Update password
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
