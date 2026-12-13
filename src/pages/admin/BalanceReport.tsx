import { useEffect, useState, useCallback } from 'react';
import { BarChart3, FileDown, Sheet, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PageHeader, Card, Field, inputCls, btnSecondary, Spinner, EmptyState, ErrorNote, Badge,
} from '@/components/ui';
import { formatDate, formatMoney, num, todayISO } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { Party, Invoice, CustomerPayment } from '@/lib/types';

type StatusFilter = 'all' | 'paid' | 'unpaid' | 'partially_paid' | 'overdue';

interface PartyBalance {
  party: Party;
  totalInvoiced: number;
  totalCollected: number;
  outstanding: number;
  oldestUnpaidDate: string | null;
  lastPaymentDate: string | null;
  invoiceStatuses: string[];
}

export default function BalanceReport() {
  const [balances, setBalances] = useState<PartyBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [partyFilter, setPartyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [parties, setParties] = useState<Party[]>([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const [partyRes, invRes, payRes] = await Promise.all([
      supabase.from('parties').select('*').order('party_name'),
      supabase.from('invoices').select('*').not('status', 'eq', 'cancelled').order('invoice_date'),
      supabase.from('customer_payments').select('*').order('payment_date', { ascending: false }),
    ]);
    if (partyRes.error) { setError('Could not load party data.'); setLoading(false); return; }
    const pts = (partyRes.data ?? []) as Party[];
    const invs = (invRes.data ?? []) as Invoice[];
    const pays = (payRes.data ?? []) as CustomerPayment[];
    setParties(pts);

    const result: PartyBalance[] = pts.map((p) => {
      const partyInvs = invs.filter((i) => i.party_id === p.id);
      const partyPays = pays.filter((pay) => pay.party_id === p.id);
      const totalInvoiced = partyInvs.reduce((s, i) => s + num(i.grand_total), 0);
      const totalCollected = partyPays.reduce((s, pay) => s + num(pay.amount), 0);
      const outstanding = totalInvoiced - totalCollected;
      const unpaidInvs = partyInvs.filter((i) => i.status !== 'paid' && i.status !== 'cancelled');
      const oldestUnpaid = unpaidInvs.length > 0
        ? unpaidInvs.sort((a, b) => a.invoice_date.localeCompare(b.invoice_date))[0].invoice_date
        : null;
      const lastPay = partyPays.length > 0 ? partyPays[0].payment_date : null;
      const statuses = [...new Set(partyInvs.map((i) => i.status))];
      return { party: p, totalInvoiced, totalCollected, outstanding, oldestUnpaidDate: oldestUnpaid, lastPaymentDate: lastPay, invoiceStatuses: statuses };
    });

    setBalances(result);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const matchStatus = (b: PartyBalance): boolean => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'paid') return b.outstanding <= 0 && b.totalInvoiced > 0;
    if (statusFilter === 'unpaid') return b.outstanding > 0 && !b.invoiceStatuses.includes('partially_paid');
    if (statusFilter === 'partially_paid') return b.invoiceStatuses.includes('partially_paid');
    if (statusFilter === 'overdue') return b.invoiceStatuses.includes('overdue');
    return true;
  };

  const filtered = balances.filter((b) =>
    (partyFilter === 'all' || b.party.id === partyFilter) && matchStatus(b)
  );

  const totalInvoiced = filtered.reduce((s, b) => s + b.totalInvoiced, 0);
  const totalCollected = filtered.reduce((s, b) => s + b.totalCollected, 0);
  const totalOutstanding = filtered.reduce((s, b) => s + b.outstanding, 0);

  const exportColumns: ExportColumn<PartyBalance>[] = [
    { header: 'Party', value: (b) => b.party.party_name },
    { header: 'Total invoiced', value: (b) => b.totalInvoiced },
    { header: 'Total collected', value: (b) => b.totalCollected },
    { header: 'Outstanding', value: (b) => b.outstanding },
    { header: 'Oldest unpaid invoice', value: (b) => b.oldestUnpaidDate ?? '' },
    { header: 'Last payment date', value: (b) => b.lastPaymentDate ?? '' },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`balance-report-${todayISO()}.csv`, exportColumns, filtered);
    else if (k === 'excel') exportExcel(`balance-report-${todayISO()}.xls`, 'Balance Report', exportColumns, filtered);
    else
      printReport('Party Balance Report', [
        {
          heading: 'Summary',
          tableHtml: `<table><tbody>
            <tr><td>Total invoiced</td><td>${formatMoney(totalInvoiced)}</td></tr>
            <tr><td>Total collected</td><td>${formatMoney(totalCollected)}</td></tr>
            <tr><td><b>Outstanding</b></td><td><b>${formatMoney(totalOutstanding)}</b></td></tr>
          </tbody></table>`,
        },
        { heading: 'Party-wise balance', tableHtml: tableHtml(exportColumns, filtered) },
      ]);
  };

  const statuses: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'unpaid', label: 'Unpaid' },
    { value: 'partially_paid', label: 'Partially paid' },
    { value: 'paid', label: 'Fully paid' },
    { value: 'overdue', label: 'Overdue' },
  ];

  return (
    <div>
      <PageHeader
        title="Balance report"
        subtitle="Party-wise invoice and collection summary"
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
          </>
        }
      />
      <ErrorNote message={error} />

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total invoiced</div>
          <div className="text-xl font-bold text-slate-900">{formatMoney(totalInvoiced)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total collected</div>
          <div className="text-xl font-bold text-emerald-700">{formatMoney(totalCollected)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Outstanding</div>
          <div className={`text-xl font-bold ${totalOutstanding > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{formatMoney(totalOutstanding)}</div>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <select
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          value={partyFilter}
          onChange={(e) => setPartyFilter(e.target.value)}
        >
          <option value="all">All parties</option>
          {parties.map((p) => <option key={p.id} value={p.id}>{p.party_name}</option>)}
        </select>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {statuses.map((s) => (
            <button
              key={s.value}
              onClick={() => setStatusFilter(s.value)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === s.value ? 'bg-slate-900 text-white' : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <Card>
        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState icon={<BarChart3 className="w-10 h-10" />} message="No data matches the current filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Party</th>
                  <th className="px-5 py-3 font-semibold text-right">Invoiced</th>
                  <th className="px-5 py-3 font-semibold text-right">Collected</th>
                  <th className="px-5 py-3 font-semibold text-right">Outstanding</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">Oldest unpaid</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Last payment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((b) => (
                  <tr key={b.party.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">{b.party.party_name}</div>
                      <div className="text-xs text-slate-500">{b.party.party_code}</div>
                    </td>
                    <td className="px-5 py-3 text-right text-slate-900 font-medium">{formatMoney(b.totalInvoiced)}</td>
                    <td className="px-5 py-3 text-right text-emerald-700 font-medium">{formatMoney(b.totalCollected)}</td>
                    <td className="px-5 py-3 text-right">
                      <span className={`font-bold ${b.outstanding > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {formatMoney(b.outstanding)}
                      </span>
                      {b.invoiceStatuses.includes('overdue') && (
                        <span className="ml-1 inline-flex items-center gap-1 text-xs text-rose-600">
                          <AlertCircle className="w-3 h-3" /> Overdue
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-slate-600 hidden md:table-cell">
                      {b.oldestUnpaidDate ? formatDate(b.oldestUnpaidDate) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-5 py-3 text-slate-600 hidden lg:table-cell">
                      {b.lastPaymentDate ? formatDate(b.lastPaymentDate) : <span className="text-slate-300">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 font-bold text-slate-900">
                  <td className="px-5 py-3">Total ({filtered.length} parties)</td>
                  <td className="px-5 py-3 text-right">{formatMoney(totalInvoiced)}</td>
                  <td className="px-5 py-3 text-right text-emerald-700">{formatMoney(totalCollected)}</td>
                  <td className={`px-5 py-3 text-right ${totalOutstanding > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {formatMoney(totalOutstanding)}
                  </td>
                  <td colSpan={2} className="hidden md:table-cell" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
