import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Plus, Trash2, Wallet, Loader2, FileDown, Sheet, IndianRupee } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote, Badge } from '@/components/ui';
import { formatMoney, formatDate, todayISO, monthStart, num, statusLabel } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { DriverPayment, Profile, PaymentKind, Trip } from '@/lib/types';

const KINDS: PaymentKind[] = ['advance', 'bonus', 'deduction', 'salary'];

interface DriverEarnings {
  driverId: string;
  earnings: number;
  paid: number;
  remaining: number;
}

export default function DriverPayments() {
  const [payments, setPayments] = useState<DriverPayment[]>([]);
  const [drivers, setDrivers] = useState<Profile[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [driverFilter, setDriverFilter] = useState('all');

  const [driverId, setDriverId] = useState('');
  const [kind, setKind] = useState<PaymentKind>('advance');
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayISO());
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [pRes, dRes, tRes] = await Promise.all([
      supabase.from('driver_payments').select('*').order('paid_on', { ascending: false }).limit(500),
      supabase.from('profiles').select('*').eq('role', 'driver').order('full_name'),
      supabase.from('trips').select('*').eq('approval', 'approved').order('scheduled_date', { ascending: false }).limit(1000),
    ]);
    if (pRes.error) setError(pRes.error.message);
    setPayments((pRes.data ?? []) as DriverPayment[]);
    setDrivers((dRes.data ?? []) as Profile[]);
    setTrips((tRes.data ?? []) as Trip[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Driver Earnings = payment rate snapshot on approved completed trips.
  // Remaining Payable = Earnings − Payments Allocated (advances + payouts).
  const earningsByDriver: DriverEarnings[] = drivers.map((d) => {
    const earnings = trips
      .filter((t) => t.driver_id === d.id)
      .reduce((s, t) => s + num(t.driver_rate_snapshot), 0);
    const paid = payments
      .filter((p) => p.driver_id === d.id && p.kind !== 'deduction')
      .reduce((s, p) => s + num(p.amount), 0);
    const deductions = payments
      .filter((p) => p.driver_id === d.id && p.kind === 'deduction')
      .reduce((s, p) => s + num(p.amount), 0);
    return { driverId: d.id, earnings, paid, remaining: earnings - paid + deductions };
  });

  const openCreate = () => {
    setDriverId(driverFilter !== 'all' ? driverFilter : '');
    setKind('advance');
    setAmount('');
    setPaidOn(todayISO());
    setNote('');
    setError('');
    setModalOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const { error: err } = await supabase.from('driver_payments').insert({
      driver_id: driverId,
      kind,
      amount: parseFloat(amount),
      paid_on: paidOn,
      month_of: monthStart(new Date(paidOn)),
      note: note || null,
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setModalOpen(false);
    await load();
  };

  const remove = async (p: DriverPayment) => {
    if (!confirm(`Delete this ${p.kind} payment of ${formatMoney(p.amount)}?`)) return;
    setError('');
    const { error: err } = await supabase.from('driver_payments').delete().eq('id', p.id);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };

  const driverName = (id: string) => drivers.find((d) => d.id === id)?.full_name ?? '—';
  const filtered = payments.filter((p) => driverFilter === 'all' || p.driver_id === driverFilter);
  const totalByKind = (k: PaymentKind) =>
    filtered.filter((p) => p.kind === k).reduce((s, p) => s + num(p.amount), 0);

  const exportColumns: ExportColumn<DriverPayment>[] = [
    { header: 'Driver', value: (p) => driverName(p.driver_id) },
    { header: 'Kind', value: (p) => statusLabel(p.kind) },
    { header: 'Amount', value: (p) => num(p.amount) },
    { header: 'Paid on', value: (p) => p.paid_on },
    { header: 'Note', value: (p) => p.note ?? '' },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`driver-payments-${todayISO()}.csv`, exportColumns, filtered);
    else if (k === 'excel') exportExcel(`driver-payments-${todayISO()}.xls`, 'Payments', exportColumns, filtered);
    else
      printReport('Driver Payments', [
        { heading: `All payments (${filtered.length})`, tableHtml: tableHtml(exportColumns, filtered) },
        {
          heading: 'Earnings summary',
          tableHtml:
            '<table><thead><tr><th>Driver</th><th>Earned</th><th>Paid</th><th>Remaining</th></tr></thead><tbody>' +
            drivers
              .map((d) => {
                const e = earningsByDriver.find((x) => x.driverId === d.id)!;
                return `<tr><td>${d.full_name}</td><td>${e.earnings}</td><td>${e.paid}</td><td>${e.remaining}</td></tr>`;
              })
              .join('') +
            '</tbody></table>',
        },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Driver payments"
        subtitle="Earnings from approved trips, advances and payouts"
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

      <Card className="my-4 p-4">
        <div className="flex items-center gap-2 mb-3">
          <IndianRupee className="w-4 h-4 text-teal-700" />
          <h3 className="text-sm font-semibold text-slate-900">Earnings summary (approved trips only)</h3>
        </div>
        {drivers.length === 0 ? (
          <p className="text-sm text-slate-500">No drivers yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-4 py-2 font-semibold">Driver</th>
                  <th className="px-4 py-2 font-semibold text-right">Total earned</th>
                  <th className="px-4 py-2 font-semibold text-right">Paid out</th>
                  <th className="px-4 py-2 font-semibold text-right">Remaining payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {drivers.map((d) => {
                  const e = earningsByDriver.find((x) => x.driverId === d.id)!;
                  return (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-medium text-slate-900">{d.full_name}</td>
                      <td className="px-4 py-2 text-right text-slate-700">{formatMoney(e.earnings)}</td>
                      <td className="px-4 py-2 text-right text-slate-700">{formatMoney(e.paid)}</td>
                      <td className="px-4 py-2 text-right font-semibold">
                        <span className={e.remaining < 0 ? 'text-rose-600' : 'text-emerald-700'}>
                          {formatMoney(e.remaining)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {KINDS.map((k) => (
          <Card key={k} className="p-3">
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{statusLabel(k)}</div>
            <div className="text-base font-bold text-slate-900">{formatMoney(totalByKind(k))}</div>
          </Card>
        ))}
      </div>

      <div className="mb-4">
        <select
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          value={driverFilter}
          onChange={(e) => setDriverFilter(e.target.value)}
        >
          <option value="all">All drivers</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>{d.full_name}</option>
          ))}
        </select>
      </div>

      <Card>
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Wallet className="w-10 h-10" />} message="No payments recorded for this filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Driver</th>
                  <th className="px-5 py-3 font-semibold">Kind</th>
                  <th className="px-5 py-3 font-semibold text-right">Amount</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">Paid on</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Note</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{driverName(p.driver_id)}</td>
                    <td className="px-5 py-3">
                      <Badge tone={p.kind === 'deduction' ? 'rose' : p.kind === 'bonus' ? 'emerald' : 'slate'}>
                        {statusLabel(p.kind)}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">{formatMoney(p.amount)}</td>
                    <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{formatDate(p.paid_on)}</td>
                    <td className="px-5 py-3 text-slate-500 hidden lg:table-cell max-w-xs truncate">{p.note ?? '—'}</td>
                    <td className="px-5 py-3 text-right">
                      <button onClick={() => remove(p)} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Delete">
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

      <Modal open={modalOpen} title="Record payment" onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={error} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Driver">
              <select required className={inputCls} value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                <option value="">Select driver</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>{d.full_name}</option>
                ))}
              </select>
            </Field>
            <Field label="Kind">
              <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as PaymentKind)}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>{statusLabel(k)}</option>
                ))}
              </select>
            </Field>
            <Field label="Amount">
              <input type="number" min="0.01" step="0.01" required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Paid on">
              <input type="date" required className={inputCls} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </Field>
          </div>
          <Field label="Note">
            <textarea rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Advance for Nagpur trip" />
          </Field>
          <p className="text-xs text-slate-500">
            Advances and payouts both reduce the driver's remaining payable. Deductions increase it back (e.g. correcting an over-payment).
          </p>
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
