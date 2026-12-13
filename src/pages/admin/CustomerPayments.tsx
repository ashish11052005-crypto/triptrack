import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Plus, Trash2, IndianRupee, Loader2, FileDown, Sheet, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary,
  Spinner, EmptyState, ErrorNote, Badge,
} from '@/components/ui';
import { formatDate, formatMoney, num, todayISO, statusLabel } from '@/lib/format';import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { CustomerPayment, Party, Invoice, CustomerPaymentMethod } from '@/lib/types';

const METHODS: CustomerPaymentMethod[] = ['cash', 'bank', 'upi', 'cheque', 'other'];

interface PaymentRow extends CustomerPayment {
  parties: { party_name: string } | null;
}

interface AllocationInput {
  invoice_id: string;
  invoice_number: number;
  balance_due: number;
  amount: string;
}

export default function CustomerPayments() {
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [partyFilter, setPartyFilter] = useState('all');

  // modal
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');
  const [selectedParty, setSelectedParty] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [method, setMethod] = useState<CustomerPaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [openInvoices, setOpenInvoices] = useState<Invoice[]>([]);
  const [allocations, setAllocations] = useState<AllocationInput[]>([]);
  const [showAllocations, setShowAllocations] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [payRes, partyRes] = await Promise.all([
      supabase.from('customer_payments').select('*, parties(party_name)').order('payment_date', { ascending: false }).limit(500),
      supabase.from('parties').select('*').eq('is_active', true).order('party_name'),
    ]);
    if (payRes.error) setError(payRes.error.message);
    setPayments((payRes.data ?? []) as PaymentRow[]);
    setParties((partyRes.data ?? []) as Party[]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // load open invoices for the selected party
  useEffect(() => {
    if (!selectedParty) { setOpenInvoices([]); setAllocations([]); return; }
    supabase.from('invoices')
      .select('*')
      .eq('party_id', selectedParty)
      .in('status', ['issued', 'partially_paid', 'overdue'])
      .order('invoice_date')
      .then(({ data }) => {
        const invs = (data ?? []) as Invoice[];
        setOpenInvoices(invs);
        setAllocations(invs.map((inv) => ({
          invoice_id: inv.id,
          invoice_number: inv.invoice_number,
          balance_due: num(inv.balance_due),
          amount: '',
        })));
      });
  }, [selectedParty]);

  const totalAllocated = allocations.reduce((s, a) => s + num(a.amount), 0);
  const unallocated = num(amount) - totalAllocated;

  const openCreate = () => {
    setSelectedParty(''); setAmount(''); setPaymentDate(todayISO());
    setMethod('cash'); setReference(''); setPayNotes('');
    setOpenInvoices([]); setAllocations([]); setShowAllocations(false);
    setModalError(''); setModalOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (num(amount) <= 0) { setModalError('Amount must be greater than zero.'); return; }
    if (totalAllocated > num(amount)) { setModalError('Total allocated exceeds payment amount.'); return; }
    setBusy(true); setModalError('');

    const allocationPayload = allocations
      .filter((a) => num(a.amount) > 0)
      .map((a) => ({ invoice_id: a.invoice_id, amount: num(a.amount) }));

    const { error: err } = await supabase.rpc('admin_record_customer_payment', {
      p_party_id: selectedParty,
      p_amount: num(amount),
      p_payment_date: paymentDate,
      p_method: method,
      p_reference: reference || null,
      p_notes: payNotes || null,
      p_allocations: allocationPayload,
    });

    setBusy(false);
    if (err) { setModalError(err.message); return; }
    setModalOpen(false);
    await load();
  };

  const partyName = (id: string) => payments.find((p) => p.party_id === id)?.parties?.party_name ?? '—';

  const filtered = payments.filter((p) => partyFilter === 'all' || p.party_id === partyFilter);
  const totalCollected = filtered.reduce((s, p) => s + num(p.amount), 0);

  const exportColumns: ExportColumn<PaymentRow>[] = [
    { header: 'Date', value: (p) => p.payment_date },
    { header: 'Party', value: (p) => p.parties?.party_name ?? '' },
    { header: 'Method', value: (p) => statusLabel(p.method) },
    { header: 'Amount', value: (p) => num(p.amount) },
    { header: 'Reference', value: (p) => p.reference ?? '' },
    { header: 'Notes', value: (p) => p.notes ?? '' },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`customer-payments-${todayISO()}.csv`, exportColumns, filtered);
    else if (k === 'excel') exportExcel(`customer-payments-${todayISO()}.xls`, 'Customer Payments', exportColumns, filtered);
    else
      printReport('Customer Payments', [
        { heading: `Total collected: ${formatMoney(totalCollected)}`, tableHtml: tableHtml(exportColumns, filtered) },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Customer payments"
        subtitle={`Total collected (filtered): ${formatMoney(totalCollected)}`}
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
            <button onClick={openCreate} className={btnPrimary}><Plus className="w-4 h-4" /> Record payment</button>
          </>
        }
      />
      <ErrorNote message={error} />

      <div className="mb-4">
        <select
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          value={partyFilter}
          onChange={(e) => setPartyFilter(e.target.value)}
        >
          <option value="all">All parties</option>
          {parties.map((p) => <option key={p.id} value={p.id}>{p.party_name}</option>)}
        </select>
      </div>

      <Card>
        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState icon={<IndianRupee className="w-10 h-10" />} message="No customer payments recorded." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">Party</th>
                  <th className="px-5 py-3 font-semibold">Method</th>
                  <th className="px-5 py-3 font-semibold text-right">Amount</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Reference</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-700 whitespace-nowrap">{formatDate(p.payment_date)}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{p.parties?.party_name ?? '—'}</td>
                    <td className="px-5 py-3"><Badge>{statusLabel(p.method)}</Badge></td>
                    <td className="px-5 py-3 text-right font-semibold text-emerald-700">{formatMoney(p.amount)}</td>
                    <td className="px-5 py-3 text-slate-500 hidden lg:table-cell">{p.reference ?? '—'}</td>
                    <td className="px-5 py-3 text-slate-500 hidden lg:table-cell max-w-xs truncate">{p.notes ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} title="Record customer payment" onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={modalError} />
          <Field label="Party">
            <select required className={inputCls} value={selectedParty} onChange={(e) => setSelectedParty(e.target.value)}>
              <option value="">Select party</option>
              {parties.map((p) => <option key={p.id} value={p.id}>{p.party_name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Amount received">
              <input type="number" min="0.01" step="0.01" required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Payment date">
              <input type="date" required className={inputCls} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </Field>
            <Field label="Method">
              <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as CustomerPaymentMethod)}>
                {METHODS.map((m) => <option key={m} value={m}>{statusLabel(m)}</option>)}
              </select>
            </Field>
            <Field label="Reference / transaction ID">
              <input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR, cheque #, etc." />
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={2} className={inputCls} value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
          </Field>

          {selectedParty && openInvoices.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowAllocations(!showAllocations)}
                className="flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"
              >
                {showAllocations ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                Allocate to invoices (optional)
              </button>
              {showAllocations && (
                <div className="mt-2 border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {allocations.map((alloc, i) => (
                    <div key={alloc.invoice_id} className="flex items-center gap-3 px-3 py-2">
                      <span className="flex-1 text-sm text-slate-700">
                        Invoice #{alloc.invoice_number}
                        <span className="text-slate-400 ml-1">(balance {formatMoney(alloc.balance_due)})</span>
                      </span>
                      <input
                        type="number"
                        min="0"
                        max={alloc.balance_due}
                        step="0.01"
                        className="w-32 rounded border border-slate-300 px-2 py-1 text-sm"
                        placeholder="0"
                        value={alloc.amount}
                        onChange={(e) => {
                          const next = [...allocations];
                          next[i] = { ...next[i], amount: e.target.value };
                          setAllocations(next);
                        }}
                      />
                    </div>
                  ))}
                  <div className="px-3 py-2 bg-slate-50 text-sm flex justify-between">
                    <span className="text-slate-600">Allocated: {formatMoney(totalAllocated)}</span>
                    <span className={unallocated < 0 ? 'text-rose-600 font-semibold' : 'text-slate-600'}>
                      Unallocated: {formatMoney(unallocated)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Save payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
