import { useEffect, useState, useCallback } from 'react';
import { Receipt, Loader2, FileDown, Sheet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { PageHeader, Card, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote, Badge } from '@/components/ui';
import { formatMoney, formatDate, todayISO, num, statusLabel } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { Expense, ExpenseCategory, TripWithRefs } from '@/lib/types';

const CATEGORIES: ExpenseCategory[] = ['fuel', 'toll', 'maintenance', 'repairs', 'insurance', 'other'];

export default function DriverExpenses() {
  const { profile } = useAuth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [trips, setTrips] = useState<TripWithRefs[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [tripId, setTripId] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('fuel');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    const [tRes, xRes] = await Promise.all([
      supabase
        .from('trips')
        .select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)')
        .eq('driver_id', profile.id)
        .order('trip_number', { ascending: false })
        .limit(100),
      supabase.from('expenses').select('*').order('expense_date', { ascending: false }).limit(300),
    ]);
    setTrips((tRes.data ?? []) as TripWithRefs[]);
    const tripIds = new Set(((tRes.data ?? []) as TripWithRefs[]).map((t) => t.id));
    // drivers only see expenses linked to their own trips (RLS also enforces this)
    setExpenses(((xRes.data ?? []) as Expense[]).filter((x) => x.trip_id && tripIds.has(x.trip_id)));
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripId) {
      setError('Choose which trip this expense belongs to.');
      return;
    }
    setError('');
    setBusy(true);
    const { error: err } = await supabase.from('expenses').insert({
      category,
      description: description.trim(),
      amount: parseFloat(amount),
      expense_date: expenseDate,
      trip_id: tripId,
      paid_by: profile?.full_name ?? null,
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setDescription('');
    setAmount('');
    await load();
  };

  const myTripLabel = (id: string | null) => {
    const t = trips.find((tr) => tr.id === id);
    return t ? `#${t.trip_number} ${t.origin}→${t.destination}` : '—';
  };

  const total = expenses.reduce((s, x) => s + num(x.amount), 0);

  const exportColumns: ExportColumn<Expense>[] = [
    { header: 'Date', value: (x) => x.expense_date },
    { header: 'Trip', value: (x) => myTripLabel(x.trip_id) },
    { header: 'Category', value: (x) => statusLabel(x.category) },
    { header: 'Description', value: (x) => x.description },
    { header: 'Amount', value: (x) => num(x.amount) },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`my-expenses-${todayISO()}.csv`, exportColumns, expenses);
    else if (k === 'excel') exportExcel(`my-expenses-${todayISO()}.xls`, 'My expenses', exportColumns, expenses);
    else
      printReport('My Trip Expenses', [
        { heading: `Total: ${formatMoney(total)}`, tableHtml: tableHtml(exportColumns, expenses) },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Trip expenses"
        subtitle={`Record money you spent on the road — total so far ${formatMoney(total)}`}
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
          </>
        }
      />
      <ErrorNote message={error} />
      <Card className="p-5 mb-6">
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Trip">
            <select required className={inputCls} value={tripId} onChange={(e) => setTripId(e.target.value)}>
              <option value="">Select your trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.trip_number} {t.origin}→{t.destination} ({t.scheduled_date})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Category">
              <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{statusLabel(c)}</option>
                ))}
              </select>
            </Field>
            <Field label="Amount">
              <input type="number" min="0.01" step="0.01" required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Date">
              <input type="date" required className={inputCls} value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </Field>
          </div>
          <Field label="What was it for?">
            <input required className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Diesel 40 litres at HP pump" />
          </Field>
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Submit expense
          </button>
        </form>
      </Card>
      <Card>
        <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900">My submitted expenses</div>
        {loading ? (
          <Spinner />
        ) : expenses.length === 0 ? (
          <EmptyState icon={<Receipt className="w-10 h-10" />} message="No expenses submitted yet." />
        ) : (
          <ul className="divide-y divide-slate-50">
            {expenses.map((x) => (
              <li key={x.id} className="flex items-center justify-between px-5 py-3 gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{x.description}</p>
                  <p className="text-xs text-slate-500">
                    {myTripLabel(x.trip_id)} · {formatDate(x.expense_date)}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Badge>{statusLabel(x.category)}</Badge>
                  <span className="font-semibold text-slate-900 text-sm">{formatMoney(x.amount)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
