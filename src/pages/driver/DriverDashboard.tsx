import { useEffect, useState } from 'react';
import { Route, CalendarCheck, Wallet, Truck, CircleDot, Banknote } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { PageHeader, Card, StatCard, Spinner, Badge, EmptyState } from '@/components/ui';
import { formatMoney, formatDate, monthStart, monthEnd, num, statusLabel } from '@/lib/format';
import { TripWithRefs, Attendance, DriverPayment, Vehicle, FreightCollection } from '@/lib/types';

export default function DriverDashboard() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [trips, setTrips] = useState<TripWithRefs[]>([]);
  const [todayAtt, setTodayAtt] = useState<Attendance | null>(null);
  const [monthPay, setMonthPay] = useState(0);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [collected, setCollected] = useState(0);

  useEffect(() => {
    document.title = 'TripTrack';
  }, []);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      const today = new Date().toISOString().slice(0, 10);
      const [tRes, aRes, pRes, vRes] = await Promise.all([
        supabase
          .from('trips')
          .select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)')
          .eq('driver_id', profile.id)
          .order('scheduled_date', { ascending: false })
          .limit(50),
        supabase.from('attendance').select('*').eq('driver_id', profile.id).eq('work_date', today).maybeSingle(),
        supabase
          .from('driver_payments')
          .select('amount')
          .eq('driver_id', profile.id)
          .gte('paid_on', monthStart())
          .lte('paid_on', monthEnd()),
        supabase.from('vehicles').select('*').eq('assigned_driver', profile.id).maybeSingle(),
      ]);
      const myTrips = (tRes.data ?? []) as TripWithRefs[];
      setTrips(myTrips);
      setTodayAtt((aRes.data ?? null) as Attendance | null);
      setMonthPay((pRes.data ?? []).reduce((s, r) => s + num(r.amount), 0));
      setVehicle((vRes.data ?? null) as Vehicle | null);

      if (myTrips.length > 0) {
        const ids = myTrips.map((t) => t.id);
        const { data: coll } = await supabase.from('freight_collections').select('amount, trip_id').in('trip_id', ids);
        setCollected((coll ?? []).reduce((s, r) => s + num(r.amount), 0));
      }
      setLoading(false);
    })();
  }, [profile]);

  if (loading) return <Spinner />;

  const active = trips.filter((t) => t.status === 'scheduled' || t.status === 'in_progress');
  const completed = trips.filter((t) => t.status === 'completed');
  const assignedFreight = trips.reduce((s, t) => s + num(t.freight_amount), 0);

  return (
    <div>
      <PageHeader
        title={`Hello, ${profile?.full_name?.split(' ')[0] ?? 'Driver'}`}
        subtitle="Your trips and today's status"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Active trips" value={String(active.length)} icon={<Route className="w-5 h-5" />} tone="sky" />
        <StatCard label="Completed trips" value={String(completed.length)} icon={<CircleDot className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Paid this month" value={formatMoney(monthPay)} icon={<Wallet className="w-5 h-5" />} tone="emerald" />
        <StatCard label="My vehicle" value={vehicle?.registration_number ?? '—'} icon={<Truck className="w-5 h-5" />} tone="slate" />
      </div>

      <Card className="mb-6">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Today</h2>
          <Badge tone={todayAtt ? (todayAtt.status === 'present' ? 'emerald' : 'amber') : 'slate'}>
            {todayAtt ? statusLabel(todayAtt.status) : 'Not marked yet'}
          </Badge>
        </div>
        <div className="px-5 py-3 text-sm text-slate-600">
          {todayAtt
            ? `Your attendance today: ${statusLabel(todayAtt.status)}.`
            : 'You have not marked attendance today. Go to My Attendance to mark it.'}
        </div>
      </Card>

      <Card>
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">My current and upcoming trips</h2>
        </div>
        {active.length === 0 ? (
          <EmptyState icon={<Route className="w-10 h-10" />} message="No active trips right now. New assignments will appear here." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {active.map((t) => (
              <li key={t.id} className="px-5 py-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
                  <div>
                    <p className="font-medium text-slate-900 text-sm">
                      #{t.trip_number} · {t.origin} → {t.destination}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDate(t.scheduled_date)}
                      {t.cargo ? ` · ${t.cargo}` : ''}
                      {t.vehicles?.registration_number ? ` · ${t.vehicles.registration_number}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-slate-900 text-sm">{formatMoney(t.freight_amount)}</span>
                    <Badge tone={t.status === 'in_progress' ? 'sky' : 'amber'}>{statusLabel(t.status)}</Badge>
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
