import { useEffect, useState, useCallback } from 'react';
import { CalendarCheck, FileDown, Sheet, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PageHeader, Card, Spinner, EmptyState, ErrorNote, btnSecondary, btnPrimary } from '@/components/ui';
import { formatDate, todayISO } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { Profile, Attendance, AttendanceStatus } from '@/lib/types';

const STATUSES: AttendanceStatus[] = ['present', 'absent', 'half_day', 'leave'];

export default function AdminAttendance() {
  const [drivers, setDrivers] = useState<Profile[]>([]);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [date, setDate] = useState(todayISO());

  const load = useCallback(async () => {
    setLoading(true);
    const [dRes, aRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('role', 'driver').order('full_name'),
      supabase.from('attendance').select('*').eq('work_date', date),
    ]);
    if (dRes.error) setError(dRes.error.message);
    setDrivers((dRes.data ?? []) as Profile[]);
    setRecords((aRes.data ?? []) as Attendance[]);
    setLoading(false);
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const mark = async (driverId: string, status: AttendanceStatus) => {
    setError('');
    const existing = records.find((r) => r.driver_id === driverId);
    if (existing && existing.status === status) return;
    const { error: err } = existing
      ? await supabase.from('attendance').update({ status }).eq('id', existing.id)
      : await supabase.from('attendance').insert({ driver_id: driverId, status, work_date: date });
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };

  const shiftDay = (delta: number) => {
    const d = new Date(date + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    setDate(d.toISOString().slice(0, 10));
  };

  const exportColumns: ExportColumn<Attendance>[] = [
    { header: 'Driver', value: (a) => drivers.find((d) => d.id === a.driver_id)?.full_name ?? '' },
    { header: 'Date', value: (a) => a.work_date },
    { header: 'Status', value: (a) => a.status },
  ];


  const doExport = (kind: 'csv' | 'excel' | 'pdf') => {
    if (kind === 'csv') exportCsv(`attendance-${date}.csv`, exportColumns, records);
    else if (kind === 'excel') exportExcel(`attendance-${date}.xls`, 'Attendance', exportColumns, records);
    else
      printReport('Attendance', [
        { heading: `Date: ${formatDate(date)}`, tableHtml: tableHtml(exportColumns, records) },
      ]);
  };

  const statusFor = (driverId: string): AttendanceStatus | null =>
    records.find((r) => r.driver_id === driverId)?.status ?? null;

  return (
    <div>
      <PageHeader
        title="Daily attendance"
        subtitle="Mark driver attendance for a day"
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
          </>
        }
      />
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => shiftDay(-1)} className="p-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50" aria-label="Previous day">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        />
        <button onClick={() => shiftDay(1)} className="p-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50" aria-label="Next day">
          <ChevronRight className="w-4 h-4" />
        </button>
        <button onClick={() => setDate(todayISO())} className={btnSecondary}>
          Today
        </button>
      </div>
      <ErrorNote message={error} />
      <Card className="mt-2">
        {loading ? (
          <Spinner />
        ) : drivers.length === 0 ? (
          <EmptyState icon={<CalendarCheck className="w-10 h-10" />} message="No drivers yet. Add drivers first." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {drivers.map((d) => {
              const st = statusFor(d.id);
              return (
                <li key={d.id} className="flex flex-col sm:flex-row sm:items-center gap-3 px-5 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-900 text-sm">{d.full_name}</p>
                    <p className="text-xs text-slate-500">{d.email}</p>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {STATUSES.map((s) => (
                      <button
                        key={s}
                        onClick={() => mark(d.id, s)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          st === s
                            ? s === 'present'
                              ? 'bg-emerald-600 text-white'
                              : s === 'absent'
                                ? 'bg-rose-600 text-white'
                                : s === 'half_day'
                                  ? 'bg-amber-500 text-white'
                                  : 'bg-slate-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {s === 'half_day' ? 'Half day' : s.charAt(0).toUpperCase() + s.slice(1)}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
