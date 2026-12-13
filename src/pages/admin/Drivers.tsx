import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Plus, Pencil, Trash2, Users, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { signupClient } from '@/lib/signupClient';
import { PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote, Badge } from '@/components/ui';
import { formatDate, formatMoney } from '@/lib/format';
import { Profile, DriverDetail } from '@/lib/types';

interface DriverRow {
  profile: Profile;
  details: DriverDetail | null;
}

export default function Drivers() {
  const [rows, setRows] = useState<DriverRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DriverRow | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [perTripRate, setPerTripRate] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [joinedOn, setJoinedOn] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data: profiles, error: pErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'driver')
      .order('full_name');
    if (pErr) {
      setError(pErr.message);
      setLoading(false);
      return;
    }
    const { data: details } = await supabase.from('driver_details').select('*');
    const detailMap = new Map<string, DriverDetail>();
    (details ?? []).forEach((d: DriverDetail) => detailMap.set(d.user_id, d));
    setRows(
      ((profiles ?? []) as Profile[]).map((p) => ({
        profile: p,
        details: detailMap.get(p.id) ?? null,
      }))
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setLicenseNumber('');
    setLicenseExpiry('');
    setPerTripRate('');
    setMonthlySalary('');
    setJoinedOn(new Date().toISOString().slice(0, 10));
    setEmergencyContact('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (row: DriverRow) => {
    setEditing(row);
    setFullName(row.profile.full_name);
    setEmail(row.profile.email);
    setPassword('');
    setLicenseNumber(row.details?.license_number ?? '');
    setLicenseExpiry(row.details?.license_expiry ?? '');
    setPerTripRate(row.details?.per_trip_rate != null ? String(row.details.per_trip_rate) : '');
    setMonthlySalary(row.details?.monthly_salary != null ? String(row.details.monthly_salary) : '');
    setJoinedOn(row.details?.joined_on ?? '');
    setEmergencyContact(row.details?.emergency_contact ?? '');
    setError('');
    setModalOpen(true);
  };

  const saveDetails = async (userId: string) => {
    const rate = perTripRate ? parseFloat(perTripRate) : null;
    if (rate != null) {
      const { error: rErr } = await supabase.rpc('set_driver_rate', {
        p_driver: userId,
        p_rate: rate,
      });
      if (rErr) throw rErr;
    }
    const upsert = {
      user_id: userId,
      license_number: licenseNumber || null,
      license_expiry: licenseExpiry || null,
      monthly_salary: monthlySalary ? parseFloat(monthlySalary) : null,
      joined_on: joinedOn || null,
      emergency_contact: emergencyContact || null,
    };
    const { error: dErr } = await supabase.from('driver_details').upsert(upsert);
    if (dErr) throw dErr;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (!editing) {
        const { data, error: sErr } = await signupClient.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });
        if (sErr) throw sErr;
        if (!data.user) throw new Error('Signup failed — the account may already exist.');
        await saveDetails(data.user.id);
      } else {
        const { error: pErr } = await supabase
          .from('profiles')
          .update({ full_name: fullName })
          .eq('id', editing.profile.id);
        if (pErr) throw pErr;
        await saveDetails(editing.profile.id);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: DriverRow) => {
    if (!confirm(`Remove driver ${row.profile.full_name}? Their sign-in will stop working.`)) return;
    setError('');
    const { error: delErr } = await supabase.auth.admin.deleteUser(row.profile.id);
    // admin API not available client-side; fall back to profile delete (cascades details)
    if (delErr) {
      const { error: pErr } = await supabase.from('profiles').delete().eq('id', row.profile.id);
      if (pErr) {
        setError('Could not remove this driver: ' + pErr.message);
        return;
      }
    }
    await load();
  };

  return (
    <div>
      <PageHeader
        title="Drivers"
        subtitle="Manage driver accounts, licenses and per-trip payment rates"
        actions={
          <button onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add driver
          </button>
        }
      />
      <ErrorNote message={error} />
      <Card className="mt-4">
        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Users className="w-10 h-10" />} message="No drivers yet. Add your first driver to assign trips." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Name</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">License</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Per-trip rate</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Joined</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {rows.map(({ profile: p, details }) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{p.full_name}</div>
                      <div className="text-xs text-slate-500">{p.email}</div>
                    </td>
                    <td className="px-5 py-3 hidden md:table-cell">
                      {details?.license_number ? (
                        <div>
                          <span className="text-slate-700">{details.license_number}</span>
                          {details.license_expiry && (
                            <div className="text-xs text-slate-500">exp. {formatDate(details.license_expiry)}</div>
                          )}
                        </div>
                      ) : (
                        <Badge>not set</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3 hidden lg:table-cell text-slate-700">
                      {details?.per_trip_rate != null ? formatMoney(details.per_trip_rate) : '—'}
                    </td>
                    <td className="px-5 py-3 hidden lg:table-cell text-slate-700">{formatDate(details?.joined_on)}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button onClick={() => openEdit({ profile: p, details })} className="p-2 text-slate-400 hover:text-teal-700" aria-label="Edit">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => remove({ profile: p, details })} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Delete">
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

      <Modal open={modalOpen} title={editing ? 'Edit driver' : 'Add driver'} onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={error} />
          <Field label="Full name">
            <input required className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Email">
            <input type="email" required disabled={!!editing} className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="driver@email.com" />
          </Field>
          {!editing && (
            <Field label="Temporary password">
              <input type="text" required minLength={6} className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters — share with the driver" />
            </Field>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="License number">
              <input className={inputCls} value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
            </Field>
            <Field label="License expiry">
              <input type="date" className={inputCls} value={licenseExpiry} onChange={(e) => setLicenseExpiry(e.target.value)} />
            </Field>
            <Field label="Per-trip payment rate">
              <input type="number" min="0" step="0.01" className={inputCls} value={perTripRate} onChange={(e) => setPerTripRate(e.target.value)} placeholder="e.g. 2500" />
            </Field>
            <Field label="Monthly salary (reference only)">
              <input type="number" min="0" step="0.01" className={inputCls} value={monthlySalary} onChange={(e) => setMonthlySalary(e.target.value)} />
            </Field>
            <Field label="Joined on">
              <input type="date" className={inputCls} value={joinedOn} onChange={(e) => setJoinedOn(e.target.value)} />
            </Field>
          </div>
          <Field label="Emergency contact">
            <input className={inputCls} value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} placeholder="Name and phone" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Save changes' : 'Create driver'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

