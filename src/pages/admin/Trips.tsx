import { useEffect, useState, useCallback, FormEvent } from 'react';
import {
  Plus, Pencil, Trash2, Route, Loader2, FileDown, Sheet,
  CheckCircle2, XCircle, Gauge,
} from 'lucide-react';
import { getSupabaseErrorMessage, supabase } from '@/lib/supabase';
import {
  PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary,
  Spinner, EmptyState, ErrorNote, Badge,
} from '@/components/ui';
import { formatDate, formatMoney, todayISO, statusLabel, num } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { TripWithRefs, Trip, Profile, Vehicle, TripStatus, TripApproval, Party, BillingType } from '@/lib/types';
import { billingTypes, billingLabel, billingUnit, calculateFreight } from '@/lib/billing';

const approvalTone: Record<TripApproval, 'amber' | 'emerald' | 'rose'> = {
  pending: 'amber',
  approved: 'emerald',
  rejected: 'rose',
};

export default function Trips() {
  const [trips, setTrips] = useState<TripWithRefs[]>([]);
  const [drivers, setDrivers] = useState<Profile[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Trip | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // form fields
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [cargo, setCargo] = useState('');
  const [additionalIncome, setAdditionalIncome] = useState('');
  const [startKm, setStartKm] = useState('');
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [partyId, setPartyId] = useState('');
  const [scheduledDate, setScheduledDate] = useState(todayISO());
  const [notes, setNotes] = useState('');

  // billing fields
  const [billingType, setBillingType] = useState<BillingType>('fixed');
  const [billingQuantity, setBillingQuantity] = useState('');
  const [billingRate, setBillingRate] = useState('');
  const [freightAmount, setFreightAmount] = useState('');

  const isFixed = billingType === 'fixed';

  // auto-calculate freight
  useEffect(() => {
    if (isFixed) return;
    const q = num(billingQuantity);
    const r = num(billingRate);
    if (q > 0 && r > 0) setFreightAmount(String(calculateFreight(billingType, q, r)));
  }, [billingType, billingQuantity, billingRate, isFixed]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [tRes, dRes, vRes, pRes] = await Promise.all([
        supabase.from('trips').select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)').order('scheduled_date', { ascending: false }).order('trip_number', { ascending: false }),
        supabase.from('profiles').select('*').eq('role', 'driver').order('full_name'),
        supabase.from('vehicles').select('*').order('registration_number'),
        supabase.from('parties').select('*').eq('is_active', true).order('party_name'),
      ]);

      // Report each failure individually so the admin knows exactly what failed
      const errors: string[] = [];
      if (tRes.error) errors.push(`Trips: ${tRes.error.message}`);
      if (dRes.error) errors.push(`Drivers: ${dRes.error.message}`);
      if (vRes.error) errors.push(`Vehicles: ${vRes.error.message}`);
      if (pRes.error) errors.push(`Parties: ${pRes.error.message}`);

      if (errors.length > 0) {
        // Still populate whatever succeeded
        if (!tRes.error) setTrips((tRes.data ?? []) as TripWithRefs[]);
        if (!dRes.error) setDrivers((dRes.data ?? []) as Profile[]);
        if (!vRes.error) setVehicles((vRes.data ?? []) as Vehicle[]);
        if (!pRes.error) setParties((pRes.data ?? []) as Party[]);
        setError(errors.join(' | '));
      } else {
        setTrips((tRes.data ?? []) as TripWithRefs[]);
        setDrivers((dRes.data ?? []) as Profile[]);
        setVehicles((vRes.data ?? []) as Vehicle[]);
        setParties((pRes.data ?? []) as Party[]);
      }
    } catch (err) {
      setError(getSupabaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const resetForm = () => {
    setOrigin(''); setDestination(''); setCargo(''); setAdditionalIncome('');
    setStartKm(''); setDriverId(''); setVehicleId(''); setPartyId('');
    setScheduledDate(todayISO()); setNotes('');
    setBillingType('fixed'); setBillingQuantity(''); setBillingRate(''); setFreightAmount('');
    setError('');
  };

  const openCreate = () => {
    setEditing(null);
    resetForm();
    setModalOpen(true);
  };

  // load party defaults when party is selected in create mode
  const handlePartyChange = async (pid: string) => {
    setPartyId(pid);
    if (!pid || editing) return;
    const { data } = await supabase.from('party_billing_settings').select('*').eq('party_id', pid).maybeSingle();
    if (data) {
      setBillingType(data.billing_type as BillingType);
      setBillingRate(String(data.default_rate));
    }
  };

  const openEdit = (t: TripWithRefs) => {
    setEditing(t);
    setOrigin(t.origin);
    setDestination(t.destination);
    setCargo(t.cargo ?? '');
    setAdditionalIncome(t.additional_income ? String(t.additional_income) : '');
    setStartKm(t.start_km != null ? String(t.start_km) : '');
    setDriverId(t.driver_id);
    setVehicleId(t.vehicle_id ?? '');
    setPartyId(t.party_id ?? '');
    setScheduledDate(t.scheduled_date);
    setNotes(t.notes ?? '');
    setBillingType((t.billing_type as BillingType) ?? 'fixed');
    setBillingQuantity(t.billing_quantity != null ? String(t.billing_quantity) : '');
    setBillingRate(t.billing_rate != null ? String(t.billing_rate) : '');
    setFreightAmount(String(t.freight_amount));
    setError('');
    setModalOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    const freight = num(freightAmount);
    const payload = {
      origin: origin.trim(),
      destination: destination.trim(),
      cargo: cargo || null,
      freight_amount: freight,
      additional_income: num(additionalIncome),
      start_km: startKm ? parseFloat(startKm) : null,
      driver_id: driverId,
      vehicle_id: vehicleId || null,
      party_id: partyId || null,
      scheduled_date: scheduledDate,
      notes: notes || null,
      billing_type: billingType,
      billing_quantity: billingQuantity ? parseFloat(billingQuantity) : null,
      billing_rate: billingRate ? parseFloat(billingRate) : null,
    };
    const { error: err } = editing
      ? await supabase.from('trips').update(payload).eq('id', editing.id)
      : await supabase.from('trips').insert(payload);
    setBusy(false);
    if (err) { setError(err.message); return; }
    setModalOpen(false);
    await load();
  };

  const setStatus = async (t: Trip, status: TripStatus) => {
    setError('');
    const { error: err } = await supabase.from('trips').update({ status, completed_at: status === 'completed' ? new Date().toISOString() : null }).eq('id', t.id);
    if (err) setError(err.message);
    else await load();
  };

  const reviewTrip = async (t: Trip, approval: 'approved' | 'rejected') => {
    setError('');
    let reason = '';
    if (approval === 'rejected') {
      reason = prompt(`Reason for rejecting trip #${t.trip_number}:`) ?? '';
      if (!reason.trim()) return;
    }
    const { error: err } = await supabase.rpc(
      approval === 'approved' ? 'admin_approve_trip' : 'admin_reject_trip',
      approval === 'approved' ? { p_trip_id: t.id } : { p_trip_id: t.id, p_reason: reason.trim() }
    );
    if (err) setError(err.message);
    else await load();
  };

  const remove = async (t: TripWithRefs) => {
    if (!confirm(`Delete trip #${t.trip_number}? This also removes its history and collections.`)) return;
    setError('');
    const { error: err } = await supabase.from('trips').delete().eq('id', t.id);
    if (err) setError(err.message);
    else await load();
  };

  const filtered = trips.filter((t) => statusFilter === 'all' || t.status === statusFilter);

  const exportColumns: ExportColumn<TripWithRefs>[] = [
    { header: 'Trip #', value: (t) => t.trip_number },
    { header: 'Date', value: (t) => t.scheduled_date },
    { header: 'Origin', value: (t) => t.origin },
    { header: 'Destination', value: (t) => t.destination },
    { header: 'Cargo', value: (t) => t.cargo ?? '' },
    { header: 'Party', value: (t) => parties.find((p) => p.id === t.party_id)?.party_name ?? '' },
    { header: 'Driver', value: (t) => t.profiles?.full_name ?? '' },
    { header: 'Vehicle', value: (t) => t.vehicles?.registration_number ?? '' },
    { header: 'Billing type', value: (t) => billingLabel(t.billing_type as BillingType) },
    { header: 'Quantity', value: (t) => t.billing_quantity != null ? Number(t.billing_quantity) : '' },
    { header: 'Rate', value: (t) => t.billing_rate != null ? Number(t.billing_rate) : '' },
    { header: 'Freight', value: (t) => Number(t.freight_amount) },
    { header: 'Additional Income', value: (t) => Number(t.additional_income ?? 0) },
    { header: 'Status', value: (t) => statusLabel(t.status) },
    { header: 'Approval', value: (t) => statusLabel(t.approval) },
  ];

  const doExport = (kind: 'csv' | 'excel' | 'pdf') => {
    const name = `trips-${todayISO()}`;
    if (kind === 'csv') exportCsv(`${name}.csv`, exportColumns, filtered);
    else if (kind === 'excel') exportExcel(`${name}.xls`, 'Trips', exportColumns, filtered);
    else
      printReport('Trip Register', [
        { heading: `All trips (${filtered.length})`, tableHtml: tableHtml(exportColumns, filtered) },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="Trips"
        subtitle="Create, assign and track transport jobs"
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
            <button onClick={openCreate} className={btnPrimary}><Plus className="w-4 h-4" /> New trip</button>
          </>
        }
      />
      <ErrorNote message={error} />
      {error && (
        <div className="mb-3">
          <button onClick={() => void load()} className={btnSecondary}>
            <Loader2 className="w-4 h-4" /> Retry
          </button>
        </div>
      )}
      <div className="my-4 flex gap-2 overflow-x-auto pb-1">
        {['all', 'scheduled', 'in_progress', 'completed', 'cancelled'].map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${statusFilter === s ? 'bg-slate-900 text-white' : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'}`}
          >
            {s === 'all' ? 'All' : statusLabel(s)}
          </button>
        ))}
      </div>
      <Card>
        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState icon={<Route className="w-10 h-10" />} message="No trips match this filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Trip</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">Driver</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Party</th>
                  <th className="px-5 py-3 font-semibold hidden xl:table-cell">Billing</th>
                  <th className="px-5 py-3 font-semibold">Freight</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 align-top">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">#{t.trip_number} · {t.origin} → {t.destination}</div>
                      <div className="text-xs text-slate-500">
                        {formatDate(t.scheduled_date)}{t.cargo ? ` · ${t.cargo}` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{t.profiles?.full_name ?? '—'}</td>
                    <td className="px-5 py-3 text-slate-700 hidden lg:table-cell text-xs">
                      {parties.find((p) => p.id === t.party_id)?.party_name ?? '—'}
                    </td>
                    <td className="px-5 py-3 hidden xl:table-cell">
                      {t.billing_type ? (
                        <div className="text-xs text-slate-600">
                          {billingLabel(t.billing_type as BillingType)}
                          {t.billing_quantity != null && t.billing_rate != null && (
                            <span className="text-slate-400 ml-1">
                              {t.billing_quantity} {billingUnit(t.billing_type as BillingType)} × {formatMoney(t.billing_rate)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">
                          {t.total_km != null && (
                            <span className="inline-flex items-center gap-1">
                              <Gauge className="w-3.5 h-3.5" />{t.total_km} km
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {formatMoney(Number(t.freight_amount) + Number(t.additional_income ?? 0))}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <select
                          value={t.status}
                          onChange={(e) => setStatus(t, e.target.value as TripStatus)}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium"
                        >
                          {(['scheduled', 'in_progress', 'completed', 'cancelled'] as TripStatus[]).map((s) => (
                            <option key={s} value={s}>{statusLabel(s)}</option>
                          ))}
                        </select>
                        {t.status === 'completed' && (
                          <Badge tone={approvalTone[t.approval]}>{statusLabel(t.approval)}</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {t.status === 'completed' && t.approval === 'pending' && (
                        <>
                          <button onClick={() => reviewTrip(t, 'approved')} className="p-2 text-emerald-600 hover:text-emerald-800" aria-label="Approve" title="Approve completion"><CheckCircle2 className="w-4 h-4" /></button>
                          <button onClick={() => reviewTrip(t, 'rejected')} className="p-2 text-amber-600 hover:text-amber-800" aria-label="Reject" title="Reject completion"><XCircle className="w-4 h-4" /></button>
                        </>
                      )}
                      <button onClick={() => openEdit(t)} className="p-2 text-slate-400 hover:text-teal-700" aria-label="Edit"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => remove(t)} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Delete"><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} title={editing ? `Edit trip #${editing.trip_number}` : 'New trip'} onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={error} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Party */}
            <Field label="Party / customer">
              <select className={inputCls} value={partyId} onChange={(e) => void handlePartyChange(e.target.value)}>
                <option value="">{parties.length === 0 ? '— No parties found —' : 'No party'}</option>
                {parties.map((p) => <option key={p.id} value={p.id}>{p.party_name}</option>)}
              </select>
              {parties.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">No parties found. <a href="/parties" className="underline font-semibold">Add a party first.</a></p>
              )}
            </Field>
            <Field label="Driver">
              <select required className={inputCls} value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                <option value="">{drivers.length === 0 ? '— No drivers found —' : 'Select driver'}</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </select>
              {drivers.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">No drivers found. <a href="/drivers" className="underline font-semibold">Add a driver first.</a></p>
              )}
            </Field>
            <Field label="From (origin)">
              <input required className={inputCls} value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Loading point" />
            </Field>
            <Field label="To (destination)">
              <input required className={inputCls} value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Drop point" />
            </Field>
            <Field label="Vehicle">
              <select className={inputCls} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                <option value="">{vehicles.length === 0 ? '— No vehicles found —' : 'No vehicle'}</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number}</option>)}
              </select>
              {vehicles.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">No vehicles found. <a href="/vehicles" className="underline font-semibold">Add a vehicle first.</a></p>
              )}
            </Field>
            <Field label="Cargo">
              <input className={inputCls} value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="e.g. Steel coils, 12 t" />
            </Field>

            {/* Billing section */}
            <Field label="Billing type">
              <select className={inputCls} value={billingType} onChange={(e) => { setBillingType(e.target.value as BillingType); setBillingQuantity(''); setBillingRate(''); setFreightAmount(''); }}>
                {billingTypes.map((bt) => <option key={bt.value} value={bt.value}>{bt.label}</option>)}
              </select>
            </Field>

            {!isFixed && (
              <Field label={`Quantity (${billingUnit(billingType)})`}>
                <input
                  type="number" min="0" step="any" className={inputCls}
                  value={billingQuantity} onChange={(e) => setBillingQuantity(e.target.value)}
                  placeholder={`e.g. 10`}
                />
              </Field>
            )}

            <Field label={isFixed ? 'Freight amount' : 'Rate per unit'}>
              <input
                type="number" min="0" step="0.01"
                className={inputCls}
                value={isFixed ? freightAmount : billingRate}
                onChange={(e) => isFixed ? setFreightAmount(e.target.value) : setBillingRate(e.target.value)}
                placeholder="0.00"
              />
            </Field>

            {!isFixed && (
              <Field label="Freight amount (auto-calculated)">
                <input
                  type="number" min="0" step="0.01" className={inputCls}
                  value={freightAmount} onChange={(e) => setFreightAmount(e.target.value)}
                  placeholder="0.00"
                />
              </Field>
            )}

            <Field label="Additional income">
              <input type="number" min="0" step="0.01" className={inputCls} value={additionalIncome} onChange={(e) => setAdditionalIncome(e.target.value)} placeholder="0" />
            </Field>
            <Field label="Starting km reading">
              <input type="number" min="0" step="1" className={inputCls} value={startKm} onChange={(e) => setStartKm(e.target.value)} placeholder="e.g. 45230" />
            </Field>
            <Field label="Trip date">
              <input type="date" required className={inputCls} value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
            </Field>
          </div>

          {!isFixed && billingQuantity && billingRate && (
            <div className="bg-teal-50 rounded-lg px-3 py-2 text-sm text-teal-800">
              <span className="font-medium">{billingLabel(billingType)}:</span>{' '}
              {billingQuantity} {billingUnit(billingType)} × {formatMoney(num(billingRate))} = {formatMoney(num(freightAmount))}
            </div>
          )}

          <Field label="Notes">
            <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Save changes' : 'Create trip'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
