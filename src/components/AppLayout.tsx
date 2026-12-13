import { useState, ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Truck,
  Route,
  CalendarCheck,
  Receipt,
  FileText,
  Wallet,
  Banknote,
  Calculator,
  BarChart3,
  LogOut,
  Menu,
  X,
  Truck as BrandIcon,
  Building2,
  WalletCards,
  AlertCircle,
  IndianRupee,
  Settings2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { NotificationsPopover } from '@/components/notifications';

const adminNav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/drivers', label: 'Drivers', icon: Users },
  { to: '/vehicles', label: 'Vehicles', icon: Truck },
  { to: '/trips', label: 'Trips', icon: Route },
  { to: '/parties', label: 'Parties', icon: Building2 },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/customer-payments', label: 'Customer Payments', icon: IndianRupee },
  { to: '/party-khata', label: 'Party Khata', icon: WalletCards },
  { to: '/balance-report', label: 'Balance Report', icon: BarChart3 },
  { to: '/unpaid-trips', label: 'Unpaid Trips', icon: AlertCircle },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/expenses', label: 'Expenses', icon: Receipt },
  { to: '/bills', label: 'Bill Storage', icon: FileText },
  { to: '/payments', label: 'Driver Payments', icon: Wallet },
  { to: '/freight', label: 'Freight', icon: Banknote },
  { to: '/accounting', label: 'Accounting', icon: Calculator },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/settings', label: 'Company Settings', icon: Settings2 },
];

const driverNav = [
  { to: '/driver', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/driver/trips', label: 'My Trips', icon: Route },
  { to: '/driver/attendance', label: 'My Attendance', icon: CalendarCheck },
  { to: '/driver/expenses', label: 'Trip Expenses', icon: Receipt },
  { to: '/driver/payments', label: 'My Payments', icon: Wallet },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const isAdmin = profile?.role === 'admin';
  const nav = isAdmin ? adminNav : driverNav;

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  const sidebar = (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-800/60 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-teal-500 flex items-center justify-center">
          <BrandIcon className="w-5 h-5 text-white" />
        </div>
        <div>
          <div className="text-white font-bold leading-tight">TripTrack</div>
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">
            {isAdmin ? 'Admin Console' : 'Driver App'}
          </div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-teal-500/15 text-teal-300'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <Icon className="w-4.5 h-4.5 w-[18px] h-[18px] shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-800/60 p-3">
        <div className="px-3 py-2">
          <p className="text-sm text-white font-medium truncate">{profile?.full_name}</p>
          <p className="text-xs text-slate-400 truncate">{profile?.email}</p>
        </div>
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <LogOut className="w-[18px] h-[18px]" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-slate-900 flex-col z-30" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-900 flex-col flex" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-64 flex flex-col min-h-screen">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 flex items-center gap-3 px-4 sm:px-6" style={{ paddingTop: 'env(safe-area-inset-top)', height: 'calc(4rem + env(safe-area-inset-top))' }}>
          <button
            className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <div className="flex-1" />
          <NotificationsPopover />
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>{children}</main>
      </div>
    </div>
  );
}
