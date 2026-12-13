import { useEffect, useState, useCallback } from 'react';
import { Route, Play, CheckCircle2, XCircle, FileDown, Sheet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { PageHeader, Card, Spinner, Badge, EmptyState, ErrorNote, btnSecondary } from '@/components/ui';
import { formatMoney, formatDate, todayISO, num, statusLabel } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { TripWithRefs, TripStatus } from '@/lib/types';

export default function DriverTrips() {
  const { profile } = useAuth();
  const [trips, setTrips] = useState<TripWithRefs[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    const { data, error: err } = await supabase
      .from('trips')
      .select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)')
      .eq('driver_id', profile.id)
      .order('scheduled_date', { ascending: false });
    if (err) setError(err.message);
    setTrips((data ?? []) as TripWithRefs[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (t: TripWithRefs, status: TripStatus) => {
    setError('');
    setBusyId(t.id);
    const { error: err } = await supabase.rpc('driver_set_trip_status', {
      p_trip_id: t.id,
      p_status: status,
    });
    setBusyId(null);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };


  const exportColumns: ExportColumn<TripWithRefs>[] = [
    { header: 'Trip #', value: (t) => t.trip_number },
    { header: 'Date', value: (t) => t.scheduled_date },
    { header: 'Route', value: (t) => `${t.origin} -> ${t.destination}` },
    { header: 'Cargo', value: (t) => t.cargo ?? '' },
    { header: 'Freight', value: (t) => num(t.freight_amount) },
    { header: 'Status', value: (t) => statusLabel(t.status) },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`my-trips-${todayISO()}.csv`, exportColumns, trips);
    else if (k === 'excel') exportExcel(`my-trips-${todayISO()}.xls`, 'My trips', exportColumns, trips);
    else printReport('My Trips', [{ heading: `All my trips (${trips.length})`, tableHtml: tableHtml(exportColumns, trips) }]);
  };

  return (
    <div>
      <PageHeader
        title="My trips"
        subtitle="Start, complete or cancel assigned trips"
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
          </>
        }
      />
      <ErrorNote message={error} />
      <Card className="mt-4">
        {loading ? (
          <Spinner />
        ) : trips.length === 0 ? (
          <EmptyState icon={<Route className="w-10 h-10" />} message="No trips assigned to you yet." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {trips.map((t) => (
              <li key={t.id} className="px-5 py-4">
                <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 text-sm">
                      #{t.trip_number} · {t.origin} → {t.destination}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDate(t.scheduled_date)}
                      {t.cargo ? ` · ${t.cargo}` : ''}
                      {t.vehicles?.registration_number ? ` · ${t.vehicles.registration_number}` : ''}
                    </p>
                    {t.notes && <p className="text-xs text-slate-500 mt-1 italic">{t.notes}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-semibold text-slate-900 text-sm">{formatMoney(t.freight_amount)}</span>
                    <Badge
                      tone={
                        t.status === 'completed'
                          ? 'emerald'
                          : t.status === 'in_progress'
                            ? 'sky'
                            : t.status === 'cancelled'
                              ? 'rose'
                              : 'amber'
                      }
                    >
                      {statusLabel(t.status)}
                    </Badge>
                    {t.status === 'scheduled' && (
                      <button
                        onClick={() => setStatus(t, 'in_progress')}
                        disabled={busyId === t.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" /> Start trip
                      </button>
                    )}
                    {t.status === 'in_progress' && (
                      <>
                        <button
                          onClick={() => setStatus(t, 'completed')}
                          disabled={busyId === t.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                        </button>
                        <button
                          onClick={() => setStatus(t, 'cancelled')}
                          disabled={busyId === t.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
