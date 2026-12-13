import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Field, inputCls, ErrorNote } from '@/components/ui';

/**
 * One-time admin promotion page.
 * Available at /admin-setup.
 * Calls the promote_self_to_admin(key) RPC which only works when:
 *   - the caller is signed in
 *   - the key matches 'TRIPTRACK-ADMIN-2026'
 *   - no admin exists yet in the system
 * After promotion the user is navigated to the admin dashboard.
 * This page is harmless to leave in production — the RPC rejects all calls
 * once an admin exists.
 */
export default function AdminSetup() {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const navigate = useNavigate();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);

    // Make sure there's a session first
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      setBusy(false);
      setResult({ ok: false, message: 'You must be signed in first. Go to /login and sign in as Driver, then come back here.' });
      return;
    }

    const { data, error } = await supabase.rpc('promote_self_to_admin', { p_key: key.trim() });

    setBusy(false);

    if (error) {
      setResult({ ok: false, message: error.message });
      return;
    }

    const msg = data as string;
    if (msg.startsWith('ok')) {
      setResult({ ok: true, message: msg === 'ok: already admin' ? 'Your account is already admin!' : 'Success! Your account is now admin.' });
      // Refresh profile then navigate
      setTimeout(async () => {
        await supabase.auth.refreshSession();
        navigate('/', { replace: true });
      }, 1500);
    } else {
      setResult({ ok: false, message: msg.replace('error: ', '') });
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-slate-800 flex items-center justify-center mb-4">
            <ShieldCheck className="w-8 h-8 text-teal-400" />
          </div>
          <h1 className="text-2xl font-bold text-white">Admin Setup</h1>
          <p className="text-sm text-slate-400 mt-1 text-center">
            One-time setup to promote your account to Admin
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-6 space-y-4">
          <p className="text-sm text-slate-600">
            Sign in as Driver first, then enter the company admin key below to promote your account.
            This only works when no admin exists yet.
          </p>

          {result && (
            <div className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
              result.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
            }`}>
              {result.ok
                ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
              {result.message}
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label="Company admin key">
              <input
                type="password"
                required
                className={inputCls}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="Enter admin key"
              />
            </Field>
            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 transition-colors"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Promote my account to Admin
            </button>
          </form>

          <p className="text-xs text-slate-400 text-center">
            After promotion you will be redirected to the Admin Dashboard.
          </p>
        </div>
      </div>
    </div>
  );
}
