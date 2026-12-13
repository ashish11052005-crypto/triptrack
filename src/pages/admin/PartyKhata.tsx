import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { WalletCards, FileDown, Sheet, ArrowLeft } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PageHeader, Card, Field, inputCls, btnSecondary, Spinner, EmptyState, ErrorNote, Badge,
} from '@/components/ui';
import { formatDate, formatMoney, num, todayISO, monthStart } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { Party, LedgerTransaction } from '@/lib/types';

interface LedgerRow extends LedgerTransaction {
  running_balance: number;
}

export default function PartyKhata() {
  const [searchParams] = useSearchParams();
  const preselectedId = searchParams.get('party');

  const [parties, setParties] = useState<Party[]>([]);
  const [selectedId, setSelectedId] = useState(preselectedId ?? '');
  const [party, setParty] = useState<Party | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayISO());

  // Load parties list
  useEffect(() => {
    supabase.from('parties').select('*').order('party_name').then(({ data }) => {
      setParties((data ?? []) as Party[]);
    });
  }, []);

  const loadKhata = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true); setError('');
    const [partyRes, ledgerRes] = await Promise.all([
      supabase.from('parties').select('*').eq('id', id).maybeSingle(),
      supabase
        .from('party_ledger_transactions')
        .select('*')
        .eq('party_id', id)
        .order('transaction_date', { ascending: true })
        .order('created_at', { ascending: true }),
    ]);
    if (partyRes.error || ledgerRes.error) {
      setError('Could not load khata records.');
      setLoading(false);
      return;
    }
    setParty(partyRes.data as Party ?? null);
    // compute running balance
    const rows = (ledgerRes.data ?? []) as LedgerTransaction[];
    let balance = 0;
    const withBalance: LedgerRow[] = rows.map((r) => {
      balance += num(r.debit) - num(r.credit);
      return { ...r, running_balance: balance };
    });
    setLedger(withBalance);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (selectedId) void loadKhata(selectedId);
  }, [selectedId, loadKhata]);

  const filtered = ledger.filter((r) => r.transaction_date >= from && r.transaction_date <= to);

  // summary from full ledger
  const totalDebit = ledger.reduce((s, r) => s + num(r.debit), 0);
  const totalCredit = ledger.reduce((s, r) => s + num(r.credit), 0);
  const outstanding = totalDebit - totalCredit;

  const freightBilled = ledger.filter((r) => r.transaction_type === 'invoice').reduce((s, r) => s + num(r.debit), 0);
  const collected = ledger.filter((r) => r.transaction_type === 'payment').reduce((s, r) => s + num(r.credit), 0);
  const openingBal = num(party?.opening_balance);

  const exportColumns: ExportColumn<LedgerRow>[] = [
    { header: 'Date', value: (r) => r.transaction_date },
    { header: 'Type', value: (r) => r.transaction_type },
    { header: 'Description', value: (r) => r.description },
    { header: 'Debit', value: (r) => num(r.debit) },
    { header: 'Credit', value: (r) => num(r.credit) },
    { header: 'Balance', value: (r) => r.running_balance },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    const name = `${party?.party_name ?? 'khata'}-${from}-to-${to}`;
    if (k === 'csv') exportCsv(`${name}.csv`, exportColumns, filtered);
    else if (k === 'excel') exportExcel(`${name}.xls`, 'Party Khata', exportColumns, filtered);
    else
      printReport(`Party Khata — ${party?.party_name ?? ''}`, [
        {
          heading: 'Summary',
          tableHtml: `<table><tbody>
            <tr><td>Opening balance</td><td>${formatMoney(openingBal)}</td></tr>
            <tr><td>Total freight billed</td><td>${formatMoney(freightBilled)}</td></tr>
            <tr><td>Total collected</td><td>${formatMoney(collected)}</td></tr>
            <tr><td><b>Outstanding</b></td><td><b>${formatMoney(outstanding)}</b></td></tr>
          </tbody></table>`,
        },
        { heading: `Transactions ${from} to ${to}`, tableHtml: tableHtml(exportColumns, filtered) },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Party Khata"
        subtitle="Customer ledger — debit (amount owed) and credit (payments received)"
        actions={
          <>
            {party && <>
              <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
              <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
              <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
            </>}
            <Link to="/parties" className={btnSecondary}><ArrowLeft className="w-4 h-4" /> Parties</Link>
          </>
        }
      />
      <ErrorNote message={error} />

      <div className="mb-4">
        <Field label="Select party">
          <select
            className={`${inputCls} max-w-sm`}
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
          >
            <option value="">— choose a party —</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>{p.party_name}</option>
            ))}
          </select>
        </Field>
      </div>

      {!selectedId ? (
        <Card>
          <EmptyState icon={<WalletCards className="w-10 h-10" />} message="Select a party to view their khata." />
        </Card>
      ) : loading ? <Spinner /> : party ? (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            {[
              { label: 'Opening balance', value: formatMoney(openingBal), color: 'text-slate-900' },
              { label: 'Total freight billed', value: formatMoney(freightBilled), color: 'text-rose-600' },
              { label: 'Total collected', value: formatMoney(collected), color: 'text-emerald-700' },
              { label: 'Outstanding balance', value: formatMoney(outstanding + openingBal), color: outstanding > 0 ? 'text-rose-600' : 'text-emerald-700' },
            ].map((s) => (
              <Card key={s.label} className="p-4">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">{s.label}</div>
                <div className={`text-lg font-bold ${s.color}`}>{s.value}</div>
              </Card>
            ))}
          </div>

          {/* Party info */}
          <Card className="p-4 mb-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div><span className="text-slate-500 text-xs">Party code</span><p className="font-medium">{party.party_code}</p></div>
              <div><span className="text-slate-500 text-xs">Contact</span><p className="font-medium">{party.contact_person ?? '—'}</p></div>
              <div><span className="text-slate-500 text-xs">Mobile</span><p className="font-medium">{party.mobile_number ?? '—'}</p></div>
              <div><span className="text-slate-500 text-xs">GSTIN</span><p className="font-medium">{party.gstin ?? '—'}</p></div>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Convention: Debit = amount the party owes us (invoices). Credit = amount we received from the party (payments). Outstanding = total debits − total credits + opening balance.
            </p>
          </Card>

          {/* Date filter */}
          <div className="flex flex-wrap items-end gap-3 mb-4">
            <Field label="From">
              <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To">
              <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <button className={btnSecondary} onClick={() => { setFrom('2000-01-01'); setTo(todayISO()); }}>All time</button>
          </div>

          <Card>
            {filtered.length === 0 ? (
              <EmptyState icon={<WalletCards className="w-10 h-10" />} message="No transactions in this period." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                      <th className="px-5 py-3 font-semibold">Date</th>
                      <th className="px-5 py-3 font-semibold">Description</th>
                      <th className="px-5 py-3 font-semibold text-right">Debit</th>
                      <th className="px-5 py-3 font-semibold text-right">Credit</th>
                      <th className="px-5 py-3 font-semibold text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filtered.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 text-slate-700 whitespace-nowrap">{formatDate(row.transaction_date)}</td>
                        <td className="px-5 py-3">
                          <span className="text-slate-900">{row.description}</span>
                          <span className="ml-2">
                            <Badge tone={row.transaction_type === 'invoice' ? 'rose' : row.transaction_type === 'payment' ? 'emerald' : 'slate'}>
                              {row.transaction_type}
                            </Badge>
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {num(row.debit) > 0 ? <span className="font-medium text-rose-600">{formatMoney(row.debit)}</span> : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {num(row.credit) > 0 ? <span className="font-medium text-emerald-700">{formatMoney(row.credit)}</span> : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold">
                          <span className={row.running_balance > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                            {formatMoney(Math.abs(row.running_balance))}
                            <span className="text-xs font-normal ml-1">{row.running_balance > 0 ? 'DR' : row.running_balance < 0 ? 'CR' : ''}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 font-bold text-slate-900">
                      <td className="px-5 py-3" colSpan={2}>Period totals</td>
                      <td className="px-5 py-3 text-right text-rose-600">{formatMoney(filtered.reduce((s, r) => s + num(r.debit), 0))}</td>
                      <td className="px-5 py-3 text-right text-emerald-700">{formatMoney(filtered.reduce((s, r) => s + num(r.credit), 0))}</td>
                      <td className="px-5 py-3 text-right">{formatMoney(Math.abs(outstanding))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
