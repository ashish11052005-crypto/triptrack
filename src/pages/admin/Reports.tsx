import { useEffect, useState, useCallback } from 'react';
import { BarChart3, FileDown, Sheet } from 'lucide-react';
import { getSupabaseErrorMessage, supabase } from '@/lib/supabase';
import { PageHeader, Card, Field, inputCls, btnSecondary, Spinner, EmptyState, ErrorNote } from '@/components/ui';
import { formatMoney, formatDate, monthStart, monthEnd, todayISO, num, statusLabel } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { TripWithRefs, Expense, FreightCollection, Attendance, DriverPayment, Profile } from '@/lib/types';

interface ReportData {
  trips: TripWithRefs[];
  expenses: Expense[];
  collections: FreightCollection[];
  attendance: Attendance[];
  payments: DriverPayment[];
  drivers: Profile[];
}

export default function Reports() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<ReportData | null>(null);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(monthEnd());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, eRes, cRes, aRes, pRes, dRes] = await Promise.all([
        supabase.from('trips').select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)').gte('scheduled_date', from).lte('scheduled_date', to).order('scheduled_date'),
        supabase.from('expenses').select('*').gte('expense_date', from).lte('expense_date', to),
        supabase.from('freight_collections').select('*').gte('collected_on', from).lte('collected_on', to),
        supabase.from('attendance').select('*').gte('work_date', from).lte('work_date', to),
        supabase.from('driver_payments').select('*').gte('paid_on', from).lte('paid_on', to),
        supabase.from('profiles').select('*').eq('role', 'driver'),
      ]);
      const failed = [tRes, eRes, cRes, aRes, pRes, dRes].find((response) => response.error);
      if (failed?.error) throw failed.error;
      setData({
        trips: (tRes.data ?? []) as TripWithRefs[],
        expenses: (eRes.data ?? []) as Expense[],
        collections: (cRes.data ?? []) as FreightCollection[],
        attendance: (aRes.data ?? []) as Attendance[],
        payments: (pRes.data ?? []) as DriverPayment[],
        drivers: (dRes.data ?? []) as Profile[],
      });
    } catch (loadError) {
      setData({ trips: [], expenses: [], collections: [], attendance: [], payments: [], drivers: [] });
      setError(getSupabaseErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <Spinner />;
  if (!data) return <ErrorNote message={error || 'Could not load this report.'} />;

  const income = data.collections.reduce((s, c) => s + num(c.amount), 0);
  const expenseTotal = data.expenses.reduce((s, x) => s + num(x.amount), 0);
  const profit = income - expenseTotal;
  const completedTrips = data.trips.filter((t) => t.status === 'completed');
  const driverName = (id: string) => data.drivers.find((d) => d.id === id)?.full_name ?? '—';

  // per-driver summary
  const perDriver = data.drivers.map((d) => {
    const t = data.trips.filter((tr) => tr.driver_id === d.id);
    const att = data.attendance.filter((a) => a.driver_id === d.id);
    const pay = data.payments.filter((p) => p.driver_id === d.id);
    return {
      name: d.full_name,
      trips: t.length,
      completed: t.filter((x) => x.status === 'completed').length,
      freight: t.reduce((s, x) => s + num(x.freight_amount), 0),
      present: att.filter((a) => a.status === 'present').length,
      absent: att.filter((a) => a.status === 'absent').length,
      halfDay: att.filter((a) => a.status === 'half_day').length,
      paid: pay.reduce((s, p) => s + num(p.amount), 0),
    };
  });

  // expense breakdown by category
  const byCategory = new Map<string, number>();
  data.expenses.forEach((x) => byCategory.set(x.category, (byCategory.get(x.category) ?? 0) + num(x.amount)));

  const tripColumns: ExportColumn<TripWithRefs>[] = [
    { header: 'Trip #', value: (t) => t.trip_number },
    { header: 'Date', value: (t) => t.scheduled_date },
    { header: 'Route', value: (t) => `${t.origin} -> ${t.destination}` },
    { header: 'Driver', value: (t) => t.profiles?.full_name ?? '' },
    { header: 'Freight', value: (t) => num(t.freight_amount) },
    { header: 'Status', value: (t) => statusLabel(t.status) },
  ];
  const driverSummaryCols: ExportColumn<(typeof perDriver)[number]>[] = [
    { header: 'Driver', value: (r) => r.name },
    { header: 'Trips', value: (r) => r.trips },
    { header: 'Completed', value: (r) => r.completed },
    { header: 'Freight assigned', value: (r) => r.freight },
    { header: 'Present days', value: (r) => r.present },
    { header: 'Absent days', value: (r) => r.absent },
    { header: 'Half days', value: (r) => r.halfDay },
    { header: 'Total paid', value: (r) => r.paid },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    const name = `report-${from}-to-${to}`;
    if (k === 'csv') {
      exportCsv(`${name}-trips.csv`, tripColumns, data.trips);
      exportCsv(`${name}-drivers.csv`, driverSummaryCols, perDriver);
      return;
    }
    if (k === 'excel') {
      exportExcel(`${name}-trips.xls`, 'Trips', tripColumns, data.trips);
      exportExcel(`${name}-drivers.xls`, 'Driver summary', driverSummaryCols, perDriver);
      return;
    }
    printReport('TripTrack Report', [
      { heading: `Period: ${formatDate(from)} to ${formatDate(to)}`, tableHtml: '' },
      {
        heading: 'Summary',
        tableHtml:
          `<table><tbody>` +
          `<tr><td>Trips</td><td>${data.trips.length} (${completedTrips.length} completed)</td></tr>` +
          `<tr><td>Income collected</td><td>${formatMoney(income)}</td></tr>` +
          `<tr><td>Expenses</td><td>${formatMoney(expenseTotal)}</td></tr>` +
          `<tr><td><b>Profit</b></td><td><b>${formatMoney(profit)}</b></td></tr>` +
          `</tbody></table>`,
      },
      { heading: 'Trips', tableHtml: tableHtml(tripColumns, data.trips) },
      { heading: 'Driver summary', tableHtml: tableHtml(driverSummaryCols, perDriver) },
    ]);
  };

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Monthly and custom-period summaries"
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-3 mb-6">
        <Field label="From">
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <button className={btnSecondary} onClick={() => { setFrom(monthStart()); setTo(monthEnd()); }}>
          This month
        </button>
        <button className={btnSecondary} onClick={() => { setFrom('2000-01-01'); setTo(todayISO()); }}>
          All time
        </button>
      </div>
      <ErrorNote message={error} />

      {data.trips.length === 0 ? (
        <Card>
          <EmptyState icon={<BarChart3 className="w-10 h-10" />} message="No data for this period. Pick a different date range." />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Trips', value: `${data.trips.length} (${completedTrips.length} done)` },
              { label: 'Income collected', value: formatMoney(income) },
              { label: 'Expenses', value: formatMoney(expenseTotal) },
              { label: 'Profit', value: formatMoney(profit) },
            ].map((s) => (
              <Card key={s.label} className="p-4">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{s.label}</div>
                <div className="text-lg font-bold text-slate-900">{s.value}</div>
              </Card>
            ))}
          </div>

          <Card>
            <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900">Driver summary</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                    <th className="px-5 py-3 font-semibold">Driver</th>
                    <th className="px-5 py-3 font-semibold">Trips</th>
                    <th className="px-5 py-3 font-semibold hidden md:table-cell">Completed</th>
                    <th className="px-5 py-3 font-semibold hidden md:table-cell">Present</th>
                    <th className="px-5 py-3 font-semibold text-right">Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {perDriver.map((r) => (
                    <tr key={r.name} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{r.name}</td>
                      <td className="px-5 py-3 text-slate-700">{r.trips} ({r.completed} done)</td>
                      <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{r.present} present / {r.absent} absent</td>
                      <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{r.halfDay} half days</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{formatMoney(r.paid)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {byCategory.size > 0 && (
            <Card>
              <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900">Expenses by category</div>
              <ul className="px-5 py-3 space-y-2">
                {[...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([cat, amt]) => (
                  <li key={cat} className="flex items-center gap-3">
                    <span className="w-24 text-sm capitalize text-slate-600">{cat}</span>
                    <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-500 rounded-full"
                        style={{ width: `${Math.min(100, (amt / Math.max(...byCategory.values())) * 100)}%` }}
                      />
                    </div>
                    <span className="w-28 text-right text-sm font-medium text-slate-900">{formatMoney(amt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
