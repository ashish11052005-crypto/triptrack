import { useEffect, useState, FormEvent } from 'react';
import { Settings, Loader2, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PageHeader, Card, Field, inputCls, btnPrimary, Spinner, ErrorNote,
} from '@/components/ui';

interface CompanySettings {
  company_name: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  state: string;
  state_code: string;
  payment_terms: string;
}

const defaults: CompanySettings = {
  company_name: '',
  address: '',
  phone: '',
  email: '',
  gstin: '',
  state: '',
  state_code: '',
  payment_terms: 'Payment due as stated on the invoice.',
};

export default function CompanySettings() {
  const [form, setForm] = useState<CompanySettings>(defaults);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    supabase.from('company_billing_settings').select('*').eq('id', true).maybeSingle().then(({ data }) => {
      if (data) {
        setForm({
          company_name: data.company_name ?? '',
          address: data.address ?? '',
          phone: data.phone ?? '',
          email: data.email ?? '',
          gstin: data.gstin ?? '',
          state: data.state ?? '',
          state_code: data.state_code ?? '',
          payment_terms: data.payment_terms ?? defaults.payment_terms,
        });
      }
      setLoading(false);
    });
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setSaved(false);
    const { error: err } = await supabase.from('company_billing_settings').update({
      company_name: form.company_name.trim(),
      address: form.address.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      gstin: form.gstin.trim() || null,
      state: form.state.trim() || null,
      state_code: form.state_code.trim() || null,
      payment_terms: form.payment_terms.trim() || null,
      updated_at: new Date().toISOString(),
    }).eq('id', true);
    setBusy(false);
    if (err) { setError(err.message); return; }
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  if (loading) return <Spinner />;

  return (
    <div>
      <PageHeader
        title="Company settings"
        subtitle="These details appear on all invoices you generate"
        actions={<Settings className="w-5 h-5 text-slate-500" />}
      />
      <ErrorNote message={error} />
      {saved && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-3 py-2 mb-4">
          Settings saved successfully.
        </div>
      )}
      <Card className="max-w-2xl">
        <form onSubmit={save} className="p-5 space-y-4">
          <Field label="Company name">
            <input required className={inputCls} value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} placeholder="Your transport company name" />
          </Field>
          <Field label="Address">
            <textarea rows={2} className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Full business address" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Phone">
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" />
            </Field>
            <Field label="Email">
              <input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="accounts@company.in" />
            </Field>
            <Field label="GSTIN (optional)">
              <input className={inputCls} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} placeholder="22XXXXX0000X1ZX" />
            </Field>
            <Field label="State">
              <input className={inputCls} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} placeholder="Maharashtra" />
            </Field>
            <Field label="State code">
              <input className={inputCls} value={form.state_code} onChange={(e) => setForm({ ...form, state_code: e.target.value })} placeholder="27" />
            </Field>
          </div>
          <Field label="Default payment terms">
            <textarea rows={2} className={inputCls} value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: e.target.value })} />
          </Field>
          <div className="flex justify-end pt-2">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save settings
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
