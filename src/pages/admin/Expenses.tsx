import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Plus, Pencil, Trash2, Receipt, Loader2, FileDown, Sheet, CheckCircle2, XCircle, Paperclip } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote, Badge } from '@/components/ui';
import { formatMoney, formatDate, todayISO, num, statusLabel } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { Expense, ExpenseCategory, ApprovalStatus, TripWithRefs, Vehicle } from '@/lib/types';

const CATEGORIES: ExpenseCategory[] = ['fuel', 'toll', 'loading', 'unloading', 'parking', 'maintenance', 'repairs', 'salary', 'advance', 'insurance', 'office', 'food', 'other'];
const approvalTone: Record<ApprovalStatus, 'amber' | 'emerald' | 'rose'> = {
  pending: 'amber',
  approved: 'emerald',
  rejected: 'rose',
};

export default function Expenses() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [trips, setTrips] = useState<TripWithRefs[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [category, setCategory] = useState<ExpenseCategory>('fuel');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [tripId, setTripId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);
  const [approvalFilter, setApprovalFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    const [eRes, tRes, vRes] = await Promise.all([
      supabase.from('expenses').select('*').order('expense_date', { ascending: false }).limit(500),
      supabase.from('trips').select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)').order('trip_number', { ascending: false }).limit(200),
      supabase.from('vehicles').select('*').order('registration_number'),
    ]);
    if (eRes.error) setError(eRes.error.message);
    setExpenses((eRes.data ?? []) as Expense[]);
    setTrips((tRes.data ?? []) as TripWithRefs[]);
    setVehicles((vRes.data ?? []) as Vehicle[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setCategory('fuel');
    setDescription('');
    setAmount('');
    setExpenseDate(todayISO());
    setTripId('');
    setVehicleId('');
    setPaidBy('');
    setBillFile(null);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (x: Expense) => {
    setEditing(x);
    setCategory(x.category);
    setDescription(x.description);
    setAmount(String(x.amount));
    setExpenseDate(x.expense_date);
    setTripId(x.trip_id ?? '');
    setVehicleId(x.vehicle_id ?? '');
    setPaidBy(x.paid_by ?? '');
    setError('');
    setModalOpen(true);
  };

  const uploadBill = async (expenseId: string): Promise<string | null> => {
    if (!billFile) return null;
    const path = `admin/${expenseId}/${Date.now()}-${billFile.name.replace(/[^\w.-]/g, '_')}`;
    const { error: upErr } = await supabase.storage
      .from('expense-bills')
      .upload(path, billFile, { upsert: false });
    if (upErr) {
      setError(`Bill upload failed: ${upErr.message}`);
      return null;
    }
    return path;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const payload = {
      category,
      description: description.trim(),
      amount: parseFloat(amount),
      expense_date: expenseDate,
      trip_id: tripId || null,
      vehicle_id: vehicleId || null,
      paid_by: paidBy || null,
    };
    let saved: Expense | null = null;
    if (editing) {
      const { data, error: err } = await supabase
        .from('expenses')
        .update(payload)
        .eq('id', editing.id)
        .select()
        .maybeSingle();
      if (err) {
        setBusy(false);
        setError(err.message);
        return;
      }
      saved = data as Expense;
    } else {
      const { data, error: err } = await supabase
        .from('expenses')
        .insert(payload)
        .select()
        .maybeSingle();
      if (err) {
        setBusy(false);
        setError(err.message);
        return;
      }
      saved = data as Expense;
    }
    if (billFile && saved) {
      const path = await uploadBill(saved.id);
      if (path) {
        await supabase.from('expenses').update({ bill_path: path }).eq('id', saved.id);
      }
    }
    setBusy(false);
    setModalOpen(false);
    await load();
  };

  const remove = async (x: Expense) => {
    if (!confirm(`Delete expense "${x.description}" (${formatMoney(x.amount)})?`)) return;
    setError('');
    const { error: err } = await supabase.from('expenses').delete().eq('id', x.id);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };

  const reviewExpense = async (x: Expense, approval: 'approved' | 'rejected') => {
    setError('');
    const { error: err } = await supabase.rpc(
      approval === 'approved' ? 'approve_expense' : 'reject_expense',
      { p_expense: x.id }
    );
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };

  const tripLabel = (id: string | null) => {
    if (!id) return '—';
    const t = trips.find((tr) => tr.id === id);
    return t ? `#${t.trip_number} ${t.origin}→${t.destination}` : '—';
  };

  const exportColumns: ExportColumn<Expense>[] = [
    { header: 'Date', value: (x) => x.expense_date },
    { header: 'Category', value: (x) => statusLabel(x.category) },
    { header: 'Description', value: (x) => x.description },
    { header: 'Trip', value: (x) => tripLabel(x.trip_id) },
    { header: 'Vehicle', value: (x) => vehicles.find((v) => v.id === x.vehicle_id)?.registration_number ?? '' },
    { header: 'Paid by', value: (x) => x.paid_by ?? '' },
    { header: 'Approval', value: (x) => statusLabel(x.approval) },
    { header: 'Amount', value: (x) => num(x.amount) },
  ];

  const filtered = expenses.filter(
    (x) => approvalFilter === 'all' || x.approval === approvalFilter
  );
  const total = filtered.reduce((s, x) => s + num(x.amount), 0);
  const approvedTotal = filtered
    .filter((x) => x.approval === 'approved')
    .reduce((s, x) => s + num(x.amount), 0);

  const viewBill = async (x: Expense) => {
    if (!x.bill_path) return;
    setError('');
    const { data, error: err } = await supabase.storage
      .from('expense-bills')
      .createSignedUrl(x.bill_path, 300);
    if (err || !data) {
      setError(err?.message ?? 'Could not open the bill document.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const doExport = (kind: 'csv' | 'excel' | 'pdf') => {
    if (kind === 'csv') exportCsv(`expenses-${todayISO()}.csv`, exportColumns, expenses);
    else if (kind === 'excel') exportExcel(`expenses-${todayISO()}.xls`, 'Expenses', exportColumns, expenses);
    else
      printReport('Expense Register', [
        { heading: `All expenses — total ${formatMoney(total)}`, tableHtml: tableHtml(exportColumns, expenses) },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Expenses"
        subtitle={`Approved total: ${formatMoney(approvedTotal)} · All recorded: ${formatMoney(total)}`}
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}>
              <FileDown className="w-4 h-4" /> CSV
            </button>
            <button onClick={() => doExport('excel')} className={btnSecondary}>
              <Sheet className="w-4 h-4" /> Excel
            </button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}>
              <FileDown className="w-4 h-4" /> PDF
            </button>
            <button onClick={openCreate} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Add expense
            </button>
          </>
        }
      />
      <ErrorNote message={error} />
      <div className="my-4 flex gap-2 overflow-x-auto pb-1">
        {[
          ['all', 'All'],
          ['pending', 'Pending'],
          ['approved', 'Approved'],
          ['rejected', 'Rejected'],
        ].map(([v, label]) => (
          <button
            key={v}
            onClick={() => setApprovalFilter(v)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
              approvalFilter === v
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <Card className="mt-4">
        {loading ? (
          <Spinner />
        ) : expenses.length === 0 ? (
          <EmptyState icon={<Receipt className="w-10 h-10" />} message="No expenses recorded yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">Category</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">Description</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Trip</th>
                  <th className="px-5 py-3 font-semibold">Approval</th>
                  <th className="px-5 py-3 font-semibold text-right">Amount</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {expenses.map((x) => (
                  <tr key={x.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-700 whitespace-nowrap">{formatDate(x.expense_date)}</td>
                    <td className="px-5 py-3"><span className="capitalize text-slate-700">{x.category}</span></td>
                    <td className="px-5 py-3 text-slate-700 hidden md:table-cell max-w-xs truncate">{x.description}</td>
                    <td className="px-5 py-3 text-slate-500 hidden lg:table-cell">{tripLabel(x.trip_id)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={approvalTone[x.approval]}>{statusLabel(x.approval)}</Badge>
                        {x.bill_path && (
                          <button
                            onClick={() => viewBill(x)}
                            className="p-1 text-slate-400 hover:text-teal-700"
                            aria-label="View bill document"
                            title="View bill document"
                          >
                            <Paperclip className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">{formatMoney(x.amount)}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {x.approval === 'pending' && (
                        <>
                          <button
                            onClick={() => reviewExpense(x, 'approved')}
                            className="p-2 text-emerald-600 hover:text-emerald-800"
                            aria-label="Approve expense"
                            title="Approve expense"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => reviewExpense(x, 'rejected')}
                            className="p-2 text-amber-600 hover:text-amber-800"
                            aria-label="Reject expense"
                            title="Reject expense"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      <button onClick={() => openEdit(x)} className="p-2 text-slate-400 hover:text-teal-700" aria-label="Edit">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => remove(x)} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Delete">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} title={editing ? 'Edit expense' : 'Add expense'} onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={error} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Category">
              <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {statusLabel(c)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount">
              <input type="number" min="0.01" step="0.01" required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Date">
              <input type="date" required className={inputCls} value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </Field>
            <Field label="Paid by">
              <input className={inputCls} value={paidBy} onChange={(e) => setPaidBy(e.target.value)} placeholder="e.g. Office cash / driver" />
            </Field>
            <Field label="Link to trip (optional)">
              <select className={inputCls} value={tripId} onChange={(e) => setTripId(e.target.value)}>
                <option value="">No trip</option>
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.trip_number} {t.origin}→{t.destination} ({t.scheduled_date})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vehicle (optional)">
              <select className={inputCls} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                <option value="">No vehicle</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Description">
            <textarea required rows={2} className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Save changes' : 'Add expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
