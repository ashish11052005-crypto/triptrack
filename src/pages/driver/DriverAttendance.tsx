import { useEffect, useState, useCallback } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { PageHeader, Card, Spinner, Badge, ErrorNote } from '@/components/ui';
import { formatDate, todayISO, statusLabel } from '@/lib/format';
import { Attendance, AttendanceStatus } from '@/lib/types';

const OPTIONS: { value: AttendanceStatus; label: string; active: string }[] = [
  { value: 'present', label: 'Present', active: 'bg-emerald-600 text-white' },
  { value: 'absent', label: 'Absent', active: 'bg-rose-600 text-white' },
  { value: 'half_day', label: 'Half day', active: 'bg-amber-500 text-white' },
  { value: 'leave', label: 'Leave', active: 'bg-slate-600 text-white' },
];

export default function DriverAttendance() {
  const { profile } = useAuth();
  const [records, setRecords] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [date, setDate] = useState(todayISO());

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    const { data, error: err } = await supabase
      .from('attendance')
      .select('*')
      .eq('driver_id', profile.id)
      .gte('work_date', new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10))
      .order('work_date', { ascending: false });
    if (err) setError(err.message);
    setRecords((data ?? []) as Attendance[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const mark = async (status: AttendanceStatus) => {
    if (!profile) return;
    setError('');
    const existing = records.find((r) => r.work_date === date);
    if (existing?.status === status) return;
    const { error: err } = existing
      ? await supabase.from('attendance').update({ status }).eq('id', existing.id)
      : await supabase.from('attendance').insert({ driver_id: profile.id, status, work_date: date });
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };

  const todayRecord = records.find((r) => r.work_date === date);

  const shiftDay = (delta: number) => {
    const d = new Date(date + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    const iso = d.toISOString().slice(0, 10);
    if (iso > todayISO()) return;
    setDate(iso);
  };

  return (
    <div>
      <PageHeader title="My attendance" subtitle="Mark yourself present, absent, half day or on leave" />
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => shiftDay(-1)} className="p-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50" aria-label="Previous day">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <input
          type="date"
          max={todayISO()}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        />
        <button onClick={() => shiftDay(1)} className="p-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50" aria-label="Next day">
          <ChevronRight className="w-4 h-4" />
        </button>
        {date !== todayISO() && (
          <button onClick={() => setDate(todayISO())} className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Today
          </button>
        )}
      </div>
      <ErrorNote message={error} />
      <Card className="p-5 mb-6">
        <p className="text-sm text-slate-600 mb-3">
          {formatDate(date)}: {todayRecord ? statusLabel(todayRecord.status) : 'not marked yet'}
        </p>
        <div className="flex gap-2 flex-wrap">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              onClick={() => mark(o.value)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                todayRecord?.status === o.value ? o.active : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900">Last 60 days</div>
        {loading ? (
          <Spinner />
        ) : records.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-500 text-center">
            <CalendarCheck className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            No attendance records yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-50">
            {records.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-5 py-2.5">
                <span className="text-sm text-slate-700">{formatDate(r.work_date)}</span>
                <Badge
                  tone={
                    r.status === 'present'
                      ? 'emerald'
                      : r.status === 'absent'
                        ? 'rose'
                        : r.status === 'half_day'
                          ? 'amber'
                          : 'slate'
                  }
                >
                  {statusLabel(r.status)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
