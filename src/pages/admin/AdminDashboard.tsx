import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Route, Users, Truck, CalendarCheck, TrendingUp, TrendingDown, Wallet,
  CircleDot, CheckCircle2, ClipboardCheck, IndianRupee, Receipt,
  Building2, FileText, WalletCards, BarChart3, AlertCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { PageHeader, Card, StatCard, Spinner, Badge, EmptyState } from '@/components/ui';
import { formatMoney, formatDate, num, statusLabel } from '@/lib/format';
import { TripWithRefs, Expense, FreightCollection, DriverPayment, Invoice, Party } from '@/lib/types';

export default function AdminDashboard() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [totalTrips, setTotalTrips] = useState(0);
  const [completedTrips, setCompletedTrips] = useState(0);
  const [pendingTrips, setPendingTrips] = useState(0);
  const [pendingTripApprovals, setPendingTripApprovals] = useState(0);
  const [driversCount, setDriversCount] = useState(0);
  const [vehiclesCount, setVehiclesCount] = useState(0);
  const [presentToday, setPresentToday] = useState(0);
  const [tripIncome, setTripIncome] = useState(0);
  const [approvedExpenses, setApprovedExpenses] = useState(0);
  const [pendingExpenses, setPendingExpenses] = useState(0);
  const [driverEarnings, setDriverEarnings] = useState(0);
  const [driverPaid, setDriverPaid] = useState(0);
  const [freightBilled, setFreightBilled] = useState(0);
  const [freightCollected, setFreightCollected] = useState(0);
  const [recentTrips, setRecentTrips] = useState<TripWithRefs[]>([]);
  // new party/billing stats
  const [totalParties, setTotalParties] = useState(0);
  const [billedInvoices, setBilledInvoices] = useState(0);
  const [collectedPayments, setCollectedPayments] = useState(0);
  const [outstandingParty, setOutstandingParty] = useState(0);
  const [unpaidInvoices, setUnpaidInvoices] = useState(0);
  const [overdueInvoices, setOverdueInvoices] = useState(0);

  useEffect(() => {
    document.title = 'TripTrack';
  }, []);

  useEffect(() => {
    (async () => {
      const [
        allTripsRes, driversRes, vehiclesRes, attendanceRes, expensesRes, paymentsRes,
        collectionsRes, freightRes, tripsRes, partyRes, invRes, custPayRes,
      ] = await Promise.all([
        supabase.from('trips').select('*').order('created_at', { ascending: false }).limit(1000),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'driver'),
        supabase.from('vehicles').select('id', { count: 'exact', head: true }),
        supabase.from('attendance').select('driver_id').eq('work_date', new Date().toISOString().slice(0, 10)).in('status', ['present', 'on_trip']),
        supabase.from('expenses').select('amount, approval').limit(1000),
        supabase.from('driver_payments').select('driver_id, kind, amount').limit(1000),
        supabase.from('freight_collections').select('amount').limit(1000),
        supabase.from('trips').select('status, freight_amount, additional_income'),
        supabase.from('trips').select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)').order('created_at', { ascending: false }).limit(6),
        supabase.from('parties').select('id', { count: 'exact', head: true }),
        supabase.from('invoices').select('*').not('status', 'eq', 'cancelled').limit(2000),
        supabase.from('customer_payments').select('amount').limit(2000),
      ]);

      const allTrips = (allTripsRes.data ?? []) as TripWithRefs[];
      setRecentTrips((tripsRes.data ?? []) as TripWithRefs[]);
      setTotalTrips(allTrips.filter((t) => t.status !== 'cancelled').length);
      setCompletedTrips(allTrips.filter((t) => t.status === 'completed').length);
      setPendingTrips(allTrips.filter((t) => t.status === 'scheduled' || t.status === 'in_progress').length);
      setPendingTripApprovals(allTrips.filter((t) => t.status === 'completed' && t.approval === 'pending').length);
      setDriversCount(driversRes.count ?? 0);
      setVehiclesCount(vehiclesRes.count ?? 0);
      setPresentToday((attendanceRes.data ?? []).length);

      setTripIncome(allTrips.filter((t) => t.status !== 'cancelled').reduce((s, t) => s + num(t.freight_amount) + num(t.additional_income), 0));

      const expenses = (expensesRes.data ?? []) as Expense[];
      setApprovedExpenses(expenses.filter((e) => e.approval === 'approved').reduce((s, e) => s + num(e.amount), 0));
      setPendingExpenses(expenses.filter((e) => e.approval === 'pending').length);

      setDriverEarnings(allTrips.filter((t) => t.status === 'completed' && t.approval === 'approved').reduce((s, t) => s + num(t.driver_rate_snapshot), 0));

      const payments = (paymentsRes.data ?? []) as DriverPayment[];
      setDriverPaid(payments.filter((p) => p.kind !== 'deduction').reduce((s, p) => s + num(p.amount), 0));

      const billed = (freightRes.data ?? []).filter((t) => t.status !== 'cancelled').reduce((s, t) => s + num(t.freight_amount) + num(t.additional_income), 0);
      setFreightBilled(billed);
      setFreightCollected((collectionsRes.data ?? []).reduce((s, c) => s + num((c as FreightCollection).amount), 0));

      // New party/invoice stats
      setTotalParties(partyRes.count ?? 0);
      const invoices = (invRes.data ?? []) as Invoice[];
      const today = new Date().toISOString().slice(0, 10);
      const invoiced = invoices.reduce((s, i) => s + num(i.grand_total), 0);
      setBilledInvoices(invoiced);
      setCollectedPayments((custPayRes.data ?? []).reduce((s, p) => s + num((p as { amount: number }).amount), 0));
      const invoiceCollected = invoices.reduce((s, i) => s + num(i.amount_paid), 0);
      setOutstandingParty(invoiced - invoiceCollected);
      setUnpaidInvoices(invoices.filter((i) => num(i.balance_due) > 0 && i.status !== 'draft').length);
      setOverdueInvoices(invoices.filter((i) => i.due_date && i.due_date < today && num(i.balance_due) > 0 && !['paid', 'cancelled', 'draft'].includes(i.status)).length);

      setLoading(false);
    })();
  }, []);

  if (loading) return <Spinner />;

  const profit = tripIncome - approvedExpenses - driverEarnings;
  const outstandingFreight = freightBilled - freightCollected;

  return (
    <div>
      <PageHeader title={`Welcome back, ${profile?.full_name?.split(' ')[0] ?? 'Admin'}`} subtitle="Fleet overview — all time" />

      {/* Party & Billing overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4 mb-4">
        <StatCard label="Total parties" value={String(totalParties)} icon={<Building2 className="w-5 h-5" />} tone="slate" />
        <StatCard label="Total freight billed" value={formatMoney(billedInvoices)} icon={<FileText className="w-5 h-5" />} tone="sky" />
        <StatCard label="Total freight collected" value={formatMoney(collectedPayments)} icon={<IndianRupee className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Outstanding party balance" value={formatMoney(outstandingParty)} icon={<WalletCards className="w-5 h-5" />} tone={outstandingParty > 0 ? 'rose' : 'emerald'} />
        <StatCard label="Unpaid invoices" value={String(unpaidInvoices)} icon={<Receipt className="w-5 h-5" />} tone={unpaidInvoices > 0 ? 'amber' : 'emerald'} />
        <StatCard label="Overdue invoices" value={String(overdueInvoices)} icon={<AlertCircle className="w-5 h-5" />} tone={overdueInvoices > 0 ? 'rose' : 'emerald'} />
      </div>

      {/* Quick navigation */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        {[
          { to: '/parties', label: 'Parties', icon: <Building2 className="w-4 h-4" /> },
          { to: '/trips', label: 'Add Trip', icon: <Route className="w-4 h-4" /> },
          { to: '/invoices', label: 'Invoices', icon: <FileText className="w-4 h-4" /> },
          { to: '/party-khata', label: 'Party Khata', icon: <WalletCards className="w-4 h-4" /> },
          { to: '/balance-report', label: 'Balance Report', icon: <BarChart3 className="w-4 h-4" /> },
          { to: '/unpaid-trips', label: 'Unpaid Trips', icon: <AlertCircle className="w-4 h-4" /> },
        ].map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm hover:border-teal-400 hover:text-teal-700 transition-colors"
          >
            {item.icon} {item.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
        <StatCard label="Total trips" value={String(totalTrips)} icon={<Route className="w-5 h-5" />} tone="sky" />
        <StatCard label="Completed trips" value={String(completedTrips)} icon={<CircleDot className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Pending trips" value={String(pendingTrips)} icon={<ClipboardCheck className="w-5 h-5" />} tone="amber" />
        <StatCard label="Active drivers" value={String(driversCount)} icon={<Users className="w-5 h-5" />} tone="slate" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
        <StatCard label="Available vehicles" value={String(vehiclesCount)} icon={<Truck className="w-5 h-5" />} tone="slate" />
        <StatCard label="Present today" value={`${presentToday} / ${driversCount}`} icon={<CalendarCheck className="w-5 h-5" />} tone="amber" />
        <StatCard label="Pending trip approvals" value={String(pendingTripApprovals)} icon={<CheckCircle2 className="w-5 h-5" />} tone={pendingTripApprovals > 0 ? 'rose' : 'emerald'} />
        <StatCard label="Pending expense approvals" value={String(pendingExpenses)} icon={<Receipt className="w-5 h-5" />} tone={pendingExpenses > 0 ? 'rose' : 'emerald'} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 mb-6">
        <StatCard label="Trip income" value={formatMoney(tripIncome)} icon={<TrendingUp className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Approved expenses" value={formatMoney(approvedExpenses)} icon={<TrendingDown className="w-5 h-5" />} tone="rose" />
        <StatCard label="Driver earnings" value={formatMoney(driverEarnings)} icon={<Wallet className="w-5 h-5" />} tone="amber" />
        <StatCard label="Driver paid" value={formatMoney(driverPaid)} icon={<IndianRupee className="w-5 h-5" />} tone="slate" />
        <StatCard label="Business profit" value={formatMoney(profit)} icon={<TrendingUp className="w-5 h-5" />} tone={profit >= 0 ? 'emerald' : 'rose'} />
      </div>

      <Card className="mb-6 p-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Outstanding freight</div>
            <div className="text-lg font-bold text-slate-900">
              {formatMoney(outstandingFreight)}
              <span className="ml-2 text-xs font-normal text-slate-500">
                billed {formatMoney(freightBilled)} − collected {formatMoney(freightCollected)}
              </span>
            </div>
          </div>
          <Link to="/freight" className="text-sm font-semibold text-teal-700 hover:underline">Open freight</Link>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">Recent trips</h2>
          <Link to="/trips" className="text-sm font-semibold text-teal-700 hover:underline">View all</Link>
        </div>
        {recentTrips.length === 0 ? (
          <EmptyState icon={<Route className="w-10 h-10" />} message="No trips yet. Create your first trip from the Trips page." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-5 py-3 font-semibold">Trip</th>
                  <th className="px-5 py-3 font-semibold">Route</th>
                  <th className="px-5 py-3 font-semibold hidden md:table-cell">Driver</th>
                  <th className="px-5 py-3 font-semibold hidden lg:table-cell">Date</th>
                  <th className="px-5 py-3 font-semibold">Income</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {recentTrips.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">#{t.trip_number}</td>
                    <td className="px-5 py-3 text-slate-700">{t.origin} → {t.destination}</td>
                    <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{t.profiles?.full_name ?? '—'}</td>
                    <td className="px-5 py-3 text-slate-700 hidden lg:table-cell">{formatDate(t.scheduled_date)}</td>
                    <td className="px-5 py-3 text-slate-900 font-medium">{formatMoney(num(t.freight_amount) + num(t.additional_income))}</td>
                    <td className="px-5 py-3">
                      <Badge tone={t.status === 'completed' ? (t.approval === 'approved' ? 'emerald' : t.approval === 'rejected' ? 'rose' : 'amber') : t.status === 'in_progress' ? 'sky' : t.status === 'cancelled' ? 'rose' : 'amber'}>
                        {t.status === 'completed' ? statusLabel(t.approval) : statusLabel(t.status)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
