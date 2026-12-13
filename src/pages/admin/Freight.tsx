import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Plus, Trash2, Banknote, Loader2, FileDown, Sheet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote, Badge } from '@/components/ui';
import { formatMoney, formatDate, todayISO, num, statusLabel } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { FreightCollection, TripWithRefs, CollectionMethod } from '@/lib/types';

const METHODS: CollectionMethod[] = ['cash', 'bank', 'upi', 'cheque', 'other'];

interface CollectionRow extends FreightCollection {
  trips: { trip_number: number; origin: string; destination: string; freight_amount: number } | null;
}

export default function Freight() {
  const [rows, setRows] = useState<CollectionRow[]>([]);
  const [trips, setTrips] = useState<TripWithRefs[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [tripId, setTripId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<CollectionMethod>('cash');
  const [collectedOn, setCollectedOn] = useState(todayISO());
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [cRes, tRes] = await Promise.all([
      supabase
        .from('freight_collections')
        .select('*, trips(trip_number, origin, destination, freight_amount)')
        .order('collected_on', { ascending: false })
        .limit(500),
      supabase
        .from('trips')
        .select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)')
        .order('trip_number', { ascending: false })
        .limit(200),
    ]);
    if (cRes.error) setError(cRes.error.message);
    setRows((cRes.data ?? []) as CollectionRow[]);
    setTrips((tRes.data ?? []) as TripWithRefs[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setTripId('');
    setAmount('');
    setMethod('cash');
    setCollectedOn(todayISO());
    setNote('');
    setError('');
    setModalOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const { error: err } = await supabase.from('freight_collections').insert({
      trip_id: tripId,
      amount: parseFloat(amount),
      method,
      collected_on: collectedOn,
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

  const remove = async (c: FreightCollection) => {
    if (!confirm(`Delete this collection of ${formatMoney(c.amount)}?`)) return;
    setError('');
    const { error: err } = await supabase.from('freight_collections').delete().eq('id', c.id);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };

  // collected vs pending per trip
  const byTrip = new Map<string, number>();
  rows.forEach((r) => byTrip.set(r.trip_id, (byTrip.get(r.trip_id) ?? 0) + num(r.amount)));
  const pendingTrips = trips
    .filter((t) => t.status === 'completed' || t.status === 'in_progress')
    .map((t) => ({ trip: t, collected: byTrip.get(t.id) ?? 0 }))
    .filter(({ trip, collected }) => collected < num(trip.freight_amount))
    .slice(0, 10);

  const total = rows.reduce((s, r) => s + num(r.amount), 0);

  const exportColumns: ExportColumn<CollectionRow>[] = [
    { header: 'Date', value: (r) => r.collected_on },
    { header: 'Trip #', value: (r) => r.trips?.trip_number ?? '' },
    { header: 'Route', value: (r) => (r.trips ? `${r.trips.origin} -> ${r.trips.destination}` : '') },
    { header: 'Method', value: (r) => statusLabel(r.method) },
    { header: 'Amount', value: (r) => num(r.amount) },
    { header: 'Note', value: (r) => r.note ?? '' },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`freight-${todayISO()}.csv`, exportColumns, rows);
    else if (k === 'excel') exportExcel(`freight-${todayISO()}.xls`, 'Freight', exportColumns, rows);
    else
      printReport('Freight Collections', [
        { heading: `Total collected: ${formatMoney(total)}`, tableHtml: tableHtml(exportColumns, rows) },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Freight collection"
        subtitle={`Total collected: ${formatMoney(total)}`}
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
            <button onClick={openCreate} className={btnPrimary}><Plus className="w-4 h-4" /> Record collection</button>
          </>
        }
      />
      <ErrorNote message={error} />

      {pendingTrips.length > 0 && (
        <Card className="p-4 mb-4 border-amber-200 bg-amber-50">
          <h3 className="text-sm font-semibold text-amber-800 mb-2">Pending freight</h3>
          <ul className="space-y-1 text-sm text-amber-900">
            {pendingTrips.map(({ trip, collected }) => (
              <li key={trip.id} className="flex justify-between gap-4">
                <span>
                  #{trip.trip_number} {trip.origin} → {trip.destination}
                </span>
                <span className="font-semibold whitespace-nowrap">
                  {formatMoney(num(trip.freight_amount) - collected)} pending
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Banknote className="w-10 h-10" />} message="No freight collections recorded yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">Trip</th>
                  <th className="px-5 py-3 font-semibold">Method</th>
                  <th className="px-5 py-3 font-semibold text-right">Amount</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Note</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-700 whitespace-nowrap">{formatDate(r.collected_on)}</td>
                    <td className="px-5 py-3 text-slate-700">
                      {r.trips ? `#${r.trips.trip_number} ${r.trips.origin}→${r.trips.destination}` : '—'}
                    </td>
                    <td className="px-5 py-3"><Badge>{statusLabel(r.method)}</Badge></td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">{formatMoney(r.amount)}</td>
                    <td className="px-5 py-3 text-slate-500 hidden lg:table-cell max-w-xs truncate">{r.note ?? '—'}</td>
                    <td className="px-5 py-3 text-right">
                      <button onClick={() => remove(r)} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Delete">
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

      <Modal open={modalOpen} title="Record freight collection" onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={error} />
          <Field label="Trip">
            <select required className={inputCls} value={tripId} onChange={(e) => setTripId(e.target.value)}>
              <option value="">Select trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.trip_number} {t.origin}→{t.destination} ({t.scheduled_date})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Amount received">
              <input type="number" min="0.01" step="0.01" required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Method">
              <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as CollectionMethod)}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>{statusLabel(m)}</option>
                ))}
              </select>
            </Field>
            <Field label="Collected on">
              <input type="date" required className={inputCls} value={collectedOn} onChange={(e) => setCollectedOn(e.target.value)} />
            </Field>
          </div>
          <Field label="Note">
            <textarea rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Save collection
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
