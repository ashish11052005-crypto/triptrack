import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Plus, Pencil, Trash2, Truck, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote, Badge } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { Vehicle, Profile } from '@/lib/types';

export default function Vehicles() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [regNumber, setRegNumber] = useState('');
  const [type, setType] = useState('truck');
  const [model, setModel] = useState('');
  const [capacity, setCapacity] = useState('');
  const [assignedDriver, setAssignedDriver] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [vRes, dRes] = await Promise.all([
      supabase.from('vehicles').select('*').order('registration_number'),
      supabase.from('profiles').select('*').eq('role', 'driver').order('full_name'),
    ]);
    if (vRes.error) setError(vRes.error.message);
    setVehicles((vRes.data ?? []) as Vehicle[]);
    setDrivers((dRes.data ?? []) as Profile[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setRegNumber('');
    setType('truck');
    setModel('');
    setCapacity('');
    setAssignedDriver('');
    setPurchaseDate('');
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setRegNumber(v.registration_number);
    setType(v.type);
    setModel(v.model ?? '');
    setCapacity(v.capacity_tons != null ? String(v.capacity_tons) : '');
    setAssignedDriver(v.assigned_driver ?? '');
    setPurchaseDate(v.purchase_date ?? '');
    setNotes(v.notes ?? '');
    setError('');
    setModalOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const payload = {
      registration_number: regNumber.trim().toUpperCase(),
      type,
      model: model || null,
      capacity_tons: capacity ? parseFloat(capacity) : null,
      assigned_driver: assignedDriver || null,
      purchase_date: purchaseDate || null,
      notes: notes || null,
    };
    const { error: err } = editing
      ? await supabase.from('vehicles').update(payload).eq('id', editing.id)
      : await supabase.from('vehicles').insert(payload);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setModalOpen(false);
    await load();
  };

  const remove = async (v: Vehicle) => {
    if (!confirm(`Remove vehicle ${v.registration_number}?`)) return;
    setError('');
    const { error: err } = await supabase.from('vehicles').delete().eq('id', v.id);
    if (err) {
      setError('Could not remove vehicle: ' + err.message);
      return;
    }
    await load();
  };

  const driverName = (id: string | null) => drivers.find((d) => d.id === id)?.full_name;

  return (
    <div>
      <PageHeader
        title="Vehicles"
        subtitle="Your fleet and assignments"
        actions={
          <button onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add vehicle
          </button>
        }
      />
      <ErrorNote message={error} />
      <Card className="mt-4">
        {loading ? (
          <Spinner />
        ) : vehicles.length === 0 ? (
          <EmptyState icon={<Truck className="w-10 h-10" />} message="No vehicles yet. Add your first vehicle." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Registration</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">Type / model</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Capacity</th>
                  <th className="px-5 py-3 font-semibold">Assigned driver</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Purchase date</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{v.registration_number}</td>
                    <td className="px-5 py-3 text-slate-700 hidden md:table-cell">
                      <Badge>{v.type}</Badge> {v.model && <span className="ml-2">{v.model}</span>}
                    </td>
                    <td className="px-5 py-3 text-slate-700 hidden lg:table-cell">
                      {v.capacity_tons != null ? `${v.capacity_tons} t` : '—'}
                    </td>
                    <td className="px-5 py-3 text-slate-700">{driverName(v.assigned_driver) ?? <span className="text-slate-400">Unassigned</span>}</td>
                    <td className="px-5 py-3 text-slate-700 hidden lg:table-cell">{formatDate(v.purchase_date)}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button onClick={() => openEdit(v)} className="p-2 text-slate-400 hover:text-teal-700" aria-label="Edit">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => remove(v)} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Delete">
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

      <Modal open={modalOpen} title={editing ? 'Edit vehicle' : 'Add vehicle'} onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={error} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Registration number">
              <input required className={inputCls} value={regNumber} onChange={(e) => setRegNumber(e.target.value.toUpperCase())} placeholder="MH12AB1234" />
            </Field>
            <Field label="Type">
              <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="truck">Truck</option>
                <option value="lorry">Lorry</option>
                <option value="tempo">Tempo</option>
                <option value="trailer">Trailer</option>
                <option value="container">Container</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Model">
              <input className={inputCls} value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. Tata 407" />
            </Field>
            <Field label="Capacity (tons)">
              <input type="number" min="0" step="0.1" className={inputCls} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
            </Field>
            <Field label="Default driver">
              <select className={inputCls} value={assignedDriver} onChange={(e) => setAssignedDriver(e.target.value)}>
                <option value="">Unassigned</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Purchase date">
              <input type="date" className={inputCls} value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Notes">
            <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Save changes' : 'Add vehicle'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
