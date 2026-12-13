import { useEffect, useState, useCallback } from 'react';
import { Calculator, FileDown, Sheet, TrendingUp, TrendingDown, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PageHeader, Card, StatCard, Field, inputCls, btnSecondary, Spinner, ErrorNote } from '@/components/ui';
import { formatMoney, monthStart, monthEnd, todayISO, num } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { Expense, FreightCollection } from '@/lib/types';

interface LineRow {
  date: string;
  kind: 'Income' | 'Expense';
  description: string;
  amount: number;
}

export default function Accounting() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<LineRow[]>([]);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(monthEnd());

  const load = useCallback(async () => {
    setLoading(true);
    const [cRes, eRes] = await Promise.all([
      supabase.from('freight_collections').select('*').order('collected_on'),
      supabase.from('expenses').select('*').order('expense_date'),
    ]);
    if (cRes.error) setError(cRes.error.message);
    const collections = (cRes.data ?? []) as FreightCollection[];
    const expenses = (eRes.data ?? []) as Expense[];
    const lines: LineRow[] = [
      ...collections.map((c) => ({
        date: c.collected_on,
        kind: 'Income' as const,
        description: `Freight collection (${c.method})`,
        amount: num(c.amount),
      })),
      ...expenses.map((x) => ({
        date: x.expense_date,
        kind: 'Expense' as const,
        description: `${x.category}: ${x.description}`,
        amount: num(x.amount),
      })),
    ];
    setRows(lines);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = rows.filter((r) => r.date >= from && r.date <= to);
  const income = filtered.filter((r) => r.kind === 'Income').reduce((s, r) => s + r.amount, 0);
  const expense = filtered.filter((r) => r.kind === 'Expense').reduce((s, r) => s + r.amount, 0);
  const profit = income - expense;

  const exportColumns: ExportColumn<LineRow>[] = [
    { header: 'Date', value: (r) => r.date },
    { header: 'Type', value: (r) => r.kind },
    { header: 'Description', value: (r) => r.description },
    { header: 'Amount', value: (r) => r.amount },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`accounting-${from}-to-${to}.csv`, exportColumns, filtered);
    else if (k === 'excel') exportExcel(`accounting-${from}-to-${to}.xls`, 'Accounting', exportColumns, filtered);
    else
      printReport('Income & Expense Statement', [
        { heading: `${from} to ${to}`, tableHtml: tableHtml(exportColumns, filtered) },
        {
          heading: 'Summary',
          tableHtml:
            `<table><tbody>` +
            `<tr><td>Income</td><td>${formatMoney(income)}</td></tr>` +
            `<tr><td>Expenses</td><td>${formatMoney(expense)}</td></tr>` +
            `<tr><td><b>Profit</b></td><td><b>${formatMoney(profit)}</b></td></tr>` +
            `</tbody></table>`,
        },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Income & expense accounting"
        subtitle="Automatic profit calculation from collections and expenses"
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <Field label="From">
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <button
          className={btnSecondary}
          onClick={() => {
            setFrom(monthStart());
            setTo(monthEnd());
          }}
        >
          This month
        </button>
        <button
          className={btnSecondary}
          onClick={() => {
            setFrom('2000-01-01');
            setTo(todayISO());
          }}
        >
          All time
        </button>
      </div>
      <ErrorNote message={error} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <StatCard label="Income" value={formatMoney(income)} icon={<TrendingUp className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Expenses" value={formatMoney(expense)} icon={<TrendingDown className="w-5 h-5" />} tone="rose" />
        <StatCard
          label="Profit"
          value={formatMoney(profit)}
          icon={<Wallet className="w-5 h-5" />}
          tone={profit >= 0 ? 'emerald' : 'rose'}
        />
      </div>
      <Card>
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            <Calculator className="w-10 h-10 mx-auto text-slate-300 mb-3" />
            No transactions in this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">Type</th>
                  <th className="px-5 py-3 font-semibold">Description</th>
                  <th className="px-5 py-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-700 whitespace-nowrap">{r.date}</td>
                    <td className="px-5 py-3">
                      <span className={`font-semibold ${r.kind === 'Income' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {r.kind}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-700">{r.description}</td>
                    <td className={`px-5 py-3 text-right font-medium ${r.kind === 'Income' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {r.kind === 'Income' ? '+' : '−'}
                      {formatMoney(r.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 font-bold text-slate-900">
                  <td className="px-5 py-3" colSpan={3}>
                    Profit
                  </td>
                  <td className={`px-5 py-3 text-right ${profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {formatMoney(profit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
