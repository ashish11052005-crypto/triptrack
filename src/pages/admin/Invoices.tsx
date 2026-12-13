import { useEffect, useState, useCallback, FormEvent } from 'react';
import {
  FileText, Plus, Eye, Download, Printer, Search, Loader2,
  CheckCircle2, XCircle, ChevronDown, ChevronUp,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary,
  Spinner, EmptyState, ErrorNote, Badge,
} from '@/components/ui';
import { formatDate, formatMoney, num, todayISO, statusLabel } from '@/lib/format';
import { Invoice, Party, TripWithRefs, InvoiceLine } from '@/lib/types';
import { billingLabel } from '@/lib/billing';
import { printInvoice } from '@/lib/invoicePdf';

type StatusFilter = 'all' | 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';

const statusTone: Record<string, 'amber' | 'sky' | 'emerald' | 'rose' | 'slate' | 'violet'> = {
  draft: 'slate',
  issued: 'sky',
  partially_paid: 'amber',
  paid: 'emerald',
  overdue: 'rose',
  cancelled: 'rose',
};

interface InvoiceWithParty extends Invoice {
  parties: { party_name: string } | null;
}

interface InvoiceDetail extends Invoice {
  invoice_lines: InvoiceLine[];
}

export default function Invoices() {
  const [invoices, setInvoices] = useState<InvoiceWithParty[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [uninvoicedTrips, setUninvoicedTrips] = useState<TripWithRefs[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');
  const [selectedParty, setSelectedParty] = useState('');
  const [partyTrips, setPartyTrips] = useState<TripWithRefs[]>([]);
  const [selectedTrips, setSelectedTrips] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState('');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [taxMode, setTaxMode] = useState<'none' | 'gst'>('none');
  const [cgstRate, setCgstRate] = useState('9');
  const [sgstRate, setSgstRate] = useState('9');
  const [igstRate, setIgstRate] = useState('0');
  const [invoiceNotes, setInvoiceNotes] = useState('');

  // detail panel
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailInvoice, setDetailInvoice] = useState<InvoiceDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // cancel modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [invRes, partyRes, tripRes] = await Promise.all([
      supabase.from('invoices').select('*, parties(party_name)').order('invoice_number', { ascending: false }).limit(500),
      supabase.from('parties').select('*').eq('is_active', true).order('party_name'),
      supabase
        .from('trips')
        .select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)')
        .eq('status', 'completed')
        .order('scheduled_date', { ascending: false })
        .limit(500),
    ]);
    if (invRes.error) setError(invRes.error.message);
    setInvoices((invRes.data ?? []) as InvoiceWithParty[]);
    setParties((partyRes.data ?? []) as Party[]);
    // Load uninvoiced completed trips (trips not yet in any invoice_line)
    const { data: lineData } = await supabase.from('invoice_lines').select('trip_id');
    const invoicedIds = new Set((lineData ?? []).map((l: { trip_id: string }) => l.trip_id));
    const allCompleted = (tripRes.data ?? []) as TripWithRefs[];
    setUninvoicedTrips(allCompleted.filter((t) => !invoicedIds.has(t.id)));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // when party changes, filter available trips
  useEffect(() => {
    if (!selectedParty) { setPartyTrips([]); setSelectedTrips([]); return; }
    const pt = uninvoicedTrips.filter((t) => t.party_id === selectedParty);
    setPartyTrips(pt);
    setSelectedTrips([]);
  }, [selectedParty, uninvoicedTrips]);

  const toggleTrip = (id: string) =>
    setSelectedTrips((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  const freightSubtotal = partyTrips
    .filter((t) => selectedTrips.includes(t.id))
    .reduce((s, t) => s + num(t.freight_amount), 0);

  const taxableAmount = Math.max(0, freightSubtotal + num(additionalCharges) - num(discount));
  const cgst = taxMode === 'gst' ? Math.round(taxableAmount * num(cgstRate) / 100 * 100) / 100 : 0;
  const sgst = taxMode === 'gst' ? Math.round(taxableAmount * num(sgstRate) / 100 * 100) / 100 : 0;
  const igst = taxMode === 'gst' ? Math.round(taxableAmount * num(igstRate) / 100 * 100) / 100 : 0;
  const grandTotal = taxableAmount + cgst + sgst + igst;

  const openCreate = () => {
    setSelectedParty(''); setPartyTrips([]); setSelectedTrips([]);
    setDueDate(''); setAdditionalCharges('0'); setDiscount('0');
    setTaxMode('none'); setCgstRate('9'); setSgstRate('9'); setIgstRate('0');
    setInvoiceNotes(''); setCreateError('');
    setCreateOpen(true);
  };

  const createInvoice = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedTrips.length === 0) { setCreateError('Select at least one trip.'); return; }
    setCreateBusy(true); setCreateError('');
    const { data, error: err } = await supabase.rpc('admin_create_invoice', {
      p_party_id: selectedParty,
      p_trip_ids: selectedTrips,
      p_due_date: dueDate || null,
      p_additional_charges: num(additionalCharges),
      p_discount: num(discount),
      p_tax_mode: taxMode,
      p_cgst_rate: taxMode === 'gst' ? num(cgstRate) : 0,
      p_sgst_rate: taxMode === 'gst' ? num(sgstRate) : 0,
      p_igst_rate: taxMode === 'gst' ? num(igstRate) : 0,
      p_notes: invoiceNotes || null,
    });
    setCreateBusy(false);
    if (err) { setCreateError(err.message); return; }
    setCreateOpen(false);
    await load();
    if (data) void openDetail(data as string);
  };

  const issueInvoice = async (inv: Invoice) => {
    if (!confirm(`Issue invoice #${inv.invoice_number}? Once issued it cannot be silently edited.`)) return;
    setError('');
    const { error: err } = await supabase.rpc('admin_issue_invoice', { p_invoice_id: inv.id });
    if (err) { setError(err.message); return; }
    await load();
  };

  const cancelInvoice = async () => {
    if (!cancelTarget) return;
    const { error: err } = await supabase.from('invoices').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', cancelTarget.id);
    if (err) { setError(err.message); setCancelOpen(false); return; }
    setCancelOpen(false); setCancelTarget(null);
    await load();
    if (detailInvoice?.id === cancelTarget.id) setDetailInvoice({ ...detailInvoice, status: 'cancelled' });
  };

  const openDetail = async (id: string) => {
    setDetailLoading(true); setDetailOpen(true);
    const { data, error: err } = await supabase.from('invoices').select('*, invoice_lines(*)').eq('id', id).maybeSingle();
    setDetailLoading(false);
    if (err || !data) { setError('Could not load invoice detail.'); return; }
    setDetailInvoice(data as InvoiceDetail);
  };

  const handlePrint = (inv: InvoiceDetail) => printInvoice(inv, inv.invoice_lines);
  const handleDownload = (inv: InvoiceDetail) => printInvoice(inv, inv.invoice_lines, true);

  const filtered = invoices.filter((inv) => {
    const matchStatus = statusFilter === 'all' || inv.status === statusFilter;
    const q = searchQuery.toLowerCase();
    const matchSearch = !q || String(inv.invoice_number).includes(q) || inv.party_name.toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const statuses: StatusFilter[] = ['all', 'draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled'];

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Generate and track customer invoices"
        actions={
          <button onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" /> New invoice
          </button>
        }
      />
      <ErrorNote message={error} />

      {/* filter bar */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Search party or invoice #"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {statuses.map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === s ? 'bg-slate-900 text-white' : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {s === 'all' ? 'All' : statusLabel(s)}
            </button>
          ))}
        </div>
      </div>

      <Card>
        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState icon={<FileText className="w-10 h-10" />} message="No invoices match this filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Invoice</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">Party</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Date / Due</th>
                  <th className="px-5 py-3 font-semibold text-right">Total</th>
                  <th className="px-5 py-3 font-semibold text-right hidden sm:table-cell">Balance</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <button
                        onClick={() => void openDetail(inv.id)}
                        className="font-semibold text-teal-700 hover:underline"
                      >
                        #{inv.invoice_number}
                      </button>
                      <div className="text-xs text-slate-500 md:hidden">{inv.party_name}</div>
                    </td>
                    <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{inv.party_name}</td>
                    <td className="px-5 py-3 text-slate-600 hidden lg:table-cell text-xs">
                      {formatDate(inv.invoice_date)}
                      {inv.due_date && <div className="text-slate-400">Due {formatDate(inv.due_date)}</div>}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900">{formatMoney(inv.grand_total)}</td>
                    <td className="px-5 py-3 text-right hidden sm:table-cell">
                      <span className={num(inv.balance_due) > 0 ? 'text-rose-600 font-medium' : 'text-emerald-600'}>
                        {formatMoney(inv.balance_due)}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={statusTone[inv.status] ?? 'slate'}>{statusLabel(inv.status)}</Badge>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {inv.status === 'draft' && (
                        <button
                          onClick={() => issueInvoice(inv)}
                          className="p-2 text-sky-600 hover:text-sky-800"
                          title="Issue invoice"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      {!['cancelled', 'paid'].includes(inv.status) && (
                        <button
                          onClick={() => { setCancelTarget(inv); setCancelOpen(true); }}
                          className="p-2 text-slate-400 hover:text-rose-600"
                          title="Cancel invoice"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => void openDetail(inv.id)}
                        className="p-2 text-slate-400 hover:text-teal-700"
                        title="View"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Invoice Modal */}
      <Modal open={createOpen} title="New invoice" onClose={() => setCreateOpen(false)}>
        <form onSubmit={createInvoice} className="space-y-4">
          <ErrorNote message={createError} />
          <Field label="Party / customer">
            <select required className={inputCls} value={selectedParty} onChange={(e) => setSelectedParty(e.target.value)}>
              <option value="">Select a party</option>
              {parties.map((p) => <option key={p.id} value={p.id}>{p.party_name}</option>)}
            </select>
          </Field>

          {selectedParty && (
            <div>
              <span className="block text-xs font-semibold text-slate-600 mb-1 uppercase tracking-wide">
                Completed uninvoiced trips
              </span>
              {partyTrips.length === 0 ? (
                <p className="text-sm text-slate-500 py-2">No eligible trips for this party.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {partyTrips.map((t) => (
                    <label key={t.id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedTrips.includes(t.id)}
                        onChange={() => toggleTrip(t.id)}
                        className="rounded"
                      />
                      <span className="flex-1 text-sm">
                        #{t.trip_number} · {t.origin} → {t.destination}
                        <span className="text-slate-500 ml-1">({formatDate(t.scheduled_date)})</span>
                      </span>
                      <span className="text-sm font-medium text-slate-900">{formatMoney(t.freight_amount)}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Due date (optional)">
              <input type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            <Field label="Additional charges">
              <input type="number" min="0" step="0.01" className={inputCls} value={additionalCharges} onChange={(e) => setAdditionalCharges(e.target.value)} />
            </Field>
            <Field label="Discount / deduction">
              <input type="number" min="0" step="0.01" className={inputCls} value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label="Tax mode">
              <select className={inputCls} value={taxMode} onChange={(e) => setTaxMode(e.target.value as 'none' | 'gst')}>
                <option value="none">No GST</option>
                <option value="gst">GST</option>
              </select>
            </Field>
            {taxMode === 'gst' && (
              <>
                <Field label="CGST %">
                  <input type="number" min="0" max="100" step="0.001" className={inputCls} value={cgstRate} onChange={(e) => setCgstRate(e.target.value)} />
                </Field>
                <Field label="SGST %">
                  <input type="number" min="0" max="100" step="0.001" className={inputCls} value={sgstRate} onChange={(e) => setSgstRate(e.target.value)} />
                </Field>
                <Field label="IGST %">
                  <input type="number" min="0" max="100" step="0.001" className={inputCls} value={igstRate} onChange={(e) => setIgstRate(e.target.value)} />
                </Field>
              </>
            )}
          </div>
          <Field label="Notes">
            <textarea rows={2} className={inputCls} value={invoiceNotes} onChange={(e) => setInvoiceNotes(e.target.value)} />
          </Field>

          {selectedTrips.length > 0 && (
            <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-slate-600">Freight subtotal</span><span className="font-medium">{formatMoney(freightSubtotal)}</span></div>
              {num(additionalCharges) > 0 && <div className="flex justify-between"><span className="text-slate-600">Additional charges</span><span>+{formatMoney(num(additionalCharges))}</span></div>}
              {num(discount) > 0 && <div className="flex justify-between"><span className="text-slate-600">Discount</span><span>−{formatMoney(num(discount))}</span></div>}
              <div className="flex justify-between"><span className="text-slate-600">Taxable amount</span><span>{formatMoney(taxableAmount)}</span></div>
              {taxMode === 'gst' && <>
                {cgst > 0 && <div className="flex justify-between"><span className="text-slate-600">CGST ({cgstRate}%)</span><span>{formatMoney(cgst)}</span></div>}
                {sgst > 0 && <div className="flex justify-between"><span className="text-slate-600">SGST ({sgstRate}%)</span><span>{formatMoney(sgst)}</span></div>}
                {igst > 0 && <div className="flex justify-between"><span className="text-slate-600">IGST ({igstRate}%)</span><span>{formatMoney(igst)}</span></div>}
              </>}
              <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1"><span>Grand total</span><span>{formatMoney(grandTotal)}</span></div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" disabled={createBusy} className={btnPrimary}>
              {createBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Create invoice
            </button>
          </div>
        </form>
      </Modal>

      {/* Invoice Detail Modal */}
      <Modal open={detailOpen} title={detailInvoice ? `Invoice #${detailInvoice.invoice_number}` : 'Invoice'} onClose={() => setDetailOpen(false)}>
        {detailLoading ? <Spinner /> : detailInvoice ? (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between">
              <Badge tone={statusTone[detailInvoice.status] ?? 'slate'}>{statusLabel(detailInvoice.status)}</Badge>
              <div className="flex gap-2">
                <button onClick={() => handlePrint(detailInvoice)} className={btnSecondary} title="Print">
                  <Printer className="w-4 h-4" /> Print
                </button>
                <button onClick={() => handleDownload(detailInvoice)} className={btnSecondary} title="Download PDF">
                  <Download className="w-4 h-4" /> PDF
                </button>
                {detailInvoice.status === 'draft' && (
                  <button
                    onClick={async () => { await issueInvoice(detailInvoice); setDetailOpen(false); }}
                    className={btnPrimary}
                  >
                    <CheckCircle2 className="w-4 h-4" /> Issue
                  </button>
                )}
              </div>
            </div>

            {/* Header */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="font-bold text-slate-900">{detailInvoice.company_name}</p>
                {detailInvoice.company_address && <p className="text-slate-500 text-xs">{detailInvoice.company_address}</p>}
                {detailInvoice.company_phone && <p className="text-slate-500 text-xs">{detailInvoice.company_phone}</p>}
                {detailInvoice.company_gstin && <p className="text-slate-500 text-xs">GSTIN: {detailInvoice.company_gstin}</p>}
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-900">Invoice #{detailInvoice.invoice_number}</p>
                <p className="text-slate-500 text-xs">Date: {formatDate(detailInvoice.invoice_date)}</p>
                {detailInvoice.due_date && <p className="text-slate-500 text-xs">Due: {formatDate(detailInvoice.due_date)}</p>}
              </div>
            </div>

            <div className="bg-slate-50 rounded-lg p-3">
              <p className="font-semibold text-slate-900">{detailInvoice.party_name}</p>
              {detailInvoice.party_address && <p className="text-slate-500 text-xs">{detailInvoice.party_address}</p>}
              {detailInvoice.party_gstin && <p className="text-slate-500 text-xs">GSTIN: {detailInvoice.party_gstin}</p>}
            </div>

            {/* Lines table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-2">Trip</th>
                    <th className="py-2 pr-2">Route</th>
                    <th className="py-2 pr-2">Type</th>
                    <th className="py-2 pr-2 text-right">Qty</th>
                    <th className="py-2 pr-2 text-right">Rate</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailInvoice.invoice_lines.map((line) => (
                    <tr key={line.id}>
                      <td className="py-1.5 pr-2 font-medium">#{line.trip_number}</td>
                      <td className="py-1.5 pr-2 text-slate-600">{line.origin} → {line.destination}</td>
                      <td className="py-1.5 pr-2 text-slate-500">{billingLabel(line.billing_type as never)}</td>
                      <td className="py-1.5 pr-2 text-right">{num(line.quantity)}</td>
                      <td className="py-1.5 pr-2 text-right">{formatMoney(line.rate)}</td>
                      <td className="py-1.5 text-right font-medium">{formatMoney(line.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span>{formatMoney(detailInvoice.subtotal)}</span></div>
              {num(detailInvoice.additional_charges) > 0 && <div className="flex justify-between"><span className="text-slate-600">Additional charges</span><span>{formatMoney(detailInvoice.additional_charges)}</span></div>}
              {num(detailInvoice.discount) > 0 && <div className="flex justify-between"><span className="text-slate-600">Discount</span><span>−{formatMoney(detailInvoice.discount)}</span></div>}
              <div className="flex justify-between"><span className="text-slate-600">Taxable</span><span>{formatMoney(detailInvoice.taxable_amount)}</span></div>
              {detailInvoice.tax_mode === 'gst' && <>
                {num(detailInvoice.cgst_amount) > 0 && <div className="flex justify-between"><span className="text-slate-600">CGST ({detailInvoice.cgst_rate}%)</span><span>{formatMoney(detailInvoice.cgst_amount)}</span></div>}
                {num(detailInvoice.sgst_amount) > 0 && <div className="flex justify-between"><span className="text-slate-600">SGST ({detailInvoice.sgst_rate}%)</span><span>{formatMoney(detailInvoice.sgst_amount)}</span></div>}
                {num(detailInvoice.igst_amount) > 0 && <div className="flex justify-between"><span className="text-slate-600">IGST ({detailInvoice.igst_rate}%)</span><span>{formatMoney(detailInvoice.igst_amount)}</span></div>}
              </>}
              <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1"><span>Grand total</span><span>{formatMoney(detailInvoice.grand_total)}</span></div>
              <div className="flex justify-between text-emerald-700"><span>Amount paid</span><span>{formatMoney(detailInvoice.amount_paid)}</span></div>
              <div className="flex justify-between font-bold text-rose-600"><span>Balance due</span><span>{formatMoney(detailInvoice.balance_due)}</span></div>
            </div>

            {detailInvoice.notes && (
              <p className="text-xs text-slate-500 italic">{detailInvoice.notes}</p>
            )}

            {!['cancelled', 'paid'].includes(detailInvoice.status) && (
              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  onClick={() => { setCancelTarget(detailInvoice); setCancelOpen(true); setDetailOpen(false); }}
                  className="text-xs text-rose-600 hover:underline"
                >
                  Cancel this invoice
                </button>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Cancel confirm */}
      <Modal open={cancelOpen} title="Cancel invoice" onClose={() => setCancelOpen(false)}>
        <p className="text-sm text-slate-700 mb-4">
          Cancelling invoice #{cancelTarget?.invoice_number} will mark it as cancelled.
          This cannot be undone. Any trip lines will become eligible for a new invoice.
        </p>
        <div className="flex justify-end gap-2">
          <button className={btnSecondary} onClick={() => setCancelOpen(false)}>Go back</button>
          <button className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700" onClick={() => void cancelInvoice()}>
            Yes, cancel invoice
          </button>
        </div>
      </Modal>
    </div>
  );
}
