import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Building2, Edit3, Plus, Search, WalletCards, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { billingLabel, billingTypes } from '@/lib/billing';
import { formatDate, formatMoney, num } from '@/lib/format';
import { Party, PartyBillingSettings, Trip, Invoice, CustomerPayment, BillingType } from '@/lib/types';
import { PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote, Badge } from '@/components/ui';

const emptyForm = { party_name: '', contact_person: '', mobile_number: '', email: '', billing_address: '', gstin: '', state: '', state_code: '', opening_balance: '0', notes: '', billing_type: 'fixed' as BillingType, default_rate: '0' };

type PartyForm = typeof emptyForm;

export default function Parties() {
  const [parties, setParties] = useState<Party[]>([]);
  const [settings, setSettings] = useState<Record<string, PartyBillingSettings>>({});
  const [query, setQuery] = useState('');
  const [activeOnly, setActiveOnly] = useState(true);
  const [selected, setSelected] = useState<Party | null>(null);
  const [detail, setDetail] = useState<{ trips: Trip[]; invoices: Invoice[]; payments: CustomerPayment[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [form, setForm] = useState<PartyForm>(emptyForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [partyRes, settingRes] = await Promise.all([
      supabase.from('parties').select('*').order('party_name'),
      supabase.from('party_billing_settings').select('*'),
    ]);
    if (partyRes.error || settingRes.error) setError('Could not load customer records. Please try again.');
    setParties((partyRes.data ?? []) as Party[]);
    const map: Record<string, PartyBillingSettings> = {};
    ((settingRes.data ?? []) as PartyBillingSettings[]).forEach((item) => { map[item.party_id] = item; });
    setSettings(map);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const loadDetail = async (party: Party) => {
    setSelected(party);
    const [tripRes, invoiceRes, paymentRes] = await Promise.all([
      supabase.from('trips').select('*').eq('party_id', party.id).order('scheduled_date', { ascending: false }).limit(50),
      supabase.from('invoices').select('*').eq('party_id', party.id).order('invoice_date', { ascending: false }).limit(50),
      supabase.from('customer_payments').select('*').eq('party_id', party.id).order('payment_date', { ascending: false }).limit(50),
    ]);
    if (tripRes.error || invoiceRes.error || paymentRes.error) setError('Could not load the customer profile.');
    setDetail({ trips: (tripRes.data ?? []) as Trip[], invoices: (invoiceRes.data ?? []) as Invoice[], payments: (paymentRes.data ?? []) as CustomerPayment[] });
  };

  const openCreate = () => { setEditing(null); setForm({ ...emptyForm }); setError(''); setModalOpen(true); };
  const openEdit = (party: Party) => {
    const setting = settings[party.id];
    setEditing(party);
    setForm({ party_name: party.party_name, contact_person: party.contact_person ?? '', mobile_number: party.mobile_number ?? '', email: party.email ?? '', billing_address: party.billing_address ?? '', gstin: party.gstin ?? '', state: party.state ?? '', state_code: party.state_code ?? '', opening_balance: String(party.opening_balance), notes: party.notes ?? '', billing_type: setting?.billing_type ?? 'fixed', default_rate: String(setting?.default_rate ?? 0) });
    setError(''); setModalOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    const payload = { party_name: form.party_name.trim(), contact_person: form.contact_person || null, mobile_number: form.mobile_number || null, email: form.email || null, billing_address: form.billing_address || null, gstin: form.gstin || null, state: form.state || null, state_code: form.state_code || null, opening_balance: Number(form.opening_balance) || 0, notes: form.notes || null };
    const partyRes = editing ? await supabase.from('parties').update(payload).eq('id', editing.id).select().maybeSingle() : await supabase.from('parties').insert(payload).select().maybeSingle();
    if (partyRes.error || !partyRes.data) { setError('Could not save this customer. Please check the details and try again.'); setBusy(false); return; }
    const party = partyRes.data as Party;
    const settingRes = await supabase.from('party_billing_settings').upsert({ party_id: party.id, billing_type: form.billing_type, default_rate: Number(form.default_rate) || 0 }).select().maybeSingle();
    if (settingRes.error) { setError('Customer saved, but the billing default could not be saved.'); setBusy(false); return; }
    setBusy(false); setModalOpen(false); await load();
    if (selected?.id === party.id) await loadDetail(party);
  };

  const toggleActive = async (party: Party) => {
    const { error: updateError } = await supabase.from('parties').update({ is_active: !party.is_active }).eq('id', party.id);
    if (updateError) { setError('Could not update customer status.'); return; }
    await load();
    if (selected?.id === party.id) setSelected({ ...party, is_active: !party.is_active });
  };

  const filtered = parties.filter((party) => (activeOnly ? party.is_active : true) && `${party.party_name} ${party.party_code} ${party.mobile_number ?? ''}`.toLowerCase().includes(query.toLowerCase()));

  return <div>
    <PageHeader title="Parties" subtitle="Customers, billing defaults and account history" actions={<button onClick={openCreate} className={btnPrimary}><Plus className="w-4 h-4" /> Add party</button>} />
    <ErrorNote message={error} />
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 mt-4">
      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3">
          <label className="relative flex-1"><Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" /><input className={`${inputCls} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search party name, code or mobile" /></label>
          <button onClick={() => setActiveOnly(!activeOnly)} className={activeOnly ? btnSecondary : btnPrimary}>{activeOnly ? 'Active only' : 'Including inactive'}</button>
        </div>
        {loading ? <Spinner /> : filtered.length === 0 ? <EmptyState icon={<Building2 className="w-10 h-10" />} message="No parties match your search." /> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100"><th className="px-4 py-3">Party</th><th className="px-4 py-3 hidden md:table-cell">Contact</th><th className="px-4 py-3">Default billing</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-50">{filtered.map((party) => <tr key={party.id} className="hover:bg-slate-50"><td className="px-4 py-3"><button className="text-left" onClick={() => void loadDetail(party)}><div className="font-semibold text-slate-900">{party.party_name}</div><div className="text-xs text-slate-500">{party.party_code} {party.is_active ? '' : '· inactive'}</div></button></td><td className="px-4 py-3 hidden md:table-cell text-slate-600">{party.contact_person ?? party.mobile_number ?? '—'}</td><td className="px-4 py-3 text-slate-600">{billingLabel(settings[party.id]?.billing_type ?? 'fixed')} · {formatMoney(settings[party.id]?.default_rate ?? 0)}</td><td className="px-4 py-3 text-right whitespace-nowrap"><button onClick={() => openEdit(party)} className="p-2 text-slate-400 hover:text-teal-700" aria-label="Edit"><Edit3 className="w-4 h-4" /></button><button onClick={() => void toggleActive(party)} className="text-xs font-semibold text-slate-500 hover:text-slate-900">{party.is_active ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table></div>}
      </Card>
      <Card className="h-fit">
        {!selected ? <EmptyState icon={<Building2 className="w-10 h-10" />} message="Select a party to view its profile." /> : <div><div className="p-5 border-b border-slate-100 flex items-start justify-between"><div><h2 className="text-lg font-bold text-slate-900">{selected.party_name}</h2><p className="text-xs text-slate-500 mt-1">{selected.party_code} · {selected.email ?? 'No email'}</p></div><button onClick={() => setSelected(null)} className="text-slate-400"><X className="w-4 h-4" /></button></div><div className="p-5 space-y-4"><div className="grid grid-cols-2 gap-3 text-sm"><div><span className="text-slate-500">Contact</span><p className="font-medium">{selected.contact_person ?? '—'}</p></div><div><span className="text-slate-500">Mobile</span><p className="font-medium">{selected.mobile_number ?? '—'}</p></div><div className="col-span-2"><span className="text-slate-500">Billing address</span><p className="font-medium">{selected.billing_address ?? '—'}</p></div><div><span className="text-slate-500">GSTIN</span><p className="font-medium">{selected.gstin ?? 'Not configured'}</p></div><div><span className="text-slate-500">Opening balance</span><p className="font-medium">{formatMoney(selected.opening_balance)}</p></div></div><div className="flex gap-2"><Link to={`/party-khata?party=${selected.id}`} className={btnPrimary}><WalletCards className="w-4 h-4" /> Open khata</Link><button onClick={() => openEdit(selected)} className={btnSecondary}>Edit details</button></div>{detail && <div className="space-y-4 pt-2"><div><h3 className="font-semibold text-slate-900 mb-2">Recent activity</h3><p className="text-sm text-slate-600">{detail.trips.length} trips · {detail.invoices.length} invoices · {detail.payments.length} payments</p></div><div className="space-y-2">{detail.invoices.slice(0, 3).map((invoice) => <div key={invoice.id} className="flex items-center justify-between text-sm"><span>Invoice #{invoice.invoice_number}<span className="block text-xs text-slate-500">{formatDate(invoice.invoice_date)}</span></span><span className="text-right font-medium">{formatMoney(invoice.grand_total)}<span className="block text-xs text-slate-500">{invoice.status}</span></span></div>)}</div></div>}</div></div>}
      </Card>
    </div>
    <Modal open={modalOpen} title={editing ? 'Edit party' : 'Add party'} onClose={() => setModalOpen(false)}><form onSubmit={save} className="space-y-4"><div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><Field label="Party name"><input required className={inputCls} value={form.party_name} onChange={(e) => setForm({ ...form, party_name: e.target.value })} /></Field><Field label="Contact person"><input className={inputCls} value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} /></Field><Field label="Mobile"><input className={inputCls} value={form.mobile_number} onChange={(e) => setForm({ ...form, mobile_number: e.target.value })} /></Field><Field label="Email"><input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field><Field label="GSTIN"><input className={inputCls} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></Field><Field label="State"><input className={inputCls} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></Field><Field label="State code"><input className={inputCls} value={form.state_code} onChange={(e) => setForm({ ...form, state_code: e.target.value })} /></Field><Field label="Opening balance"><input type="number" min="0" step="0.01" className={inputCls} value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: e.target.value })} /></Field></div><Field label="Billing address"><textarea className={inputCls} rows={2} value={form.billing_address} onChange={(e) => setForm({ ...form, billing_address: e.target.value })} /></Field><div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><Field label="Default billing type"><select className={inputCls} value={form.billing_type} onChange={(e) => setForm({ ...form, billing_type: e.target.value as BillingType })}>{billingTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field><Field label="Default rate"><input type="number" min="0" step="0.01" className={inputCls} value={form.default_rate} onChange={(e) => setForm({ ...form, default_rate: e.target.value })} /></Field></div><Field label="Notes"><textarea className={inputCls} rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field><div className="flex justify-end gap-2"><button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>Cancel</button><button disabled={busy} className={btnPrimary}>{busy ? 'Saving…' : 'Save party'}</button></div></form></Modal>
  </div>;
}
