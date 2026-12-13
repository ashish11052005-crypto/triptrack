import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/auth';
import { AppLayout } from '@/components/AppLayout';
import { InstallPrompt } from '@/components/InstallPrompt';
import { Spinner } from '@/components/ui';
import Login from '@/pages/Login';
import Signup from '@/pages/Signup';
import ResetPassword from '@/pages/ResetPassword';
import AdminSetup from '@/pages/AdminSetup';
import AdminDashboard from '@/pages/admin/AdminDashboard';
import Drivers from '@/pages/admin/Drivers';
import Vehicles from '@/pages/admin/Vehicles';
import Trips from '@/pages/admin/Trips';
import AdminAttendance from '@/pages/admin/Attendance';
import Expenses from '@/pages/admin/Expenses';
import Bills from '@/pages/admin/Bills';
import AdminPayments from '@/pages/admin/Payments';
import Freight from '@/pages/admin/Freight';
import Accounting from '@/pages/admin/Accounting';
import Reports from '@/pages/admin/Reports';
import Parties from '@/pages/admin/Parties';
import Invoices from '@/pages/admin/Invoices';
import CustomerPayments from '@/pages/admin/CustomerPayments';
import PartyKhata from '@/pages/admin/PartyKhata';
import BalanceReport from '@/pages/admin/BalanceReport';
import UnpaidTrips from '@/pages/admin/UnpaidTrips';
import CompanySettings from '@/pages/admin/CompanySettings';
import DriverDashboard from '@/pages/driver/DriverDashboard';
import DriverTrips from '@/pages/driver/DriverTrips';
import DriverAttendance from '@/pages/driver/DriverAttendance';
import DriverExpenses from '@/pages/driver/DriverExpenses';
import DriverPaymentsPage from '@/pages/driver/DriverPayments';

function Guard({ children }: { children: React.ReactNode }) {
  const { session, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-100"><Spinner /></div>;
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!profile) {
    // Signed in but profile row missing — sign out to avoid a broken state.
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4 text-center">
        <p className="text-sm text-slate-600">
          Your account is not set up yet. Please contact your administrator.
        </p>
      </div>
    );
  }
  return <AppLayout>{children}</AppLayout>;
}

function RoleRoute({ role, children }: { role: 'admin' | 'driver'; children: React.ReactNode }) {
  const { profile } = useAuth();
  if (profile?.role !== role) {
    return <Navigate to={profile?.role === 'admin' ? '/' : '/driver'} replace />;
  }
  return <>{children}</>;
}

function AuthRedirect({ children }: { children: React.ReactNode }) {
  const { session, profile, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-100"><Spinner /></div>;
  if (session && profile) {
    return <Navigate to={profile.role === 'admin' ? '/' : '/driver'} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthRedirect><Login /></AuthRedirect>} />
          <Route path="/signup" element={<AuthRedirect><Signup /></AuthRedirect>} />
          {/* Public: the recovery email link lands here with a recovery session,
              so it must not go through AuthRedirect (which would bounce a
              signed-in user to the dashboard before they set a new password). */}
          <Route path="/reset-password" element={<ResetPassword />} />
          {/* One-time admin bootstrap — safe to leave in; RPC rejects once an admin exists */}
          <Route path="/admin-setup" element={<AdminSetup />} />

          <Route path="/" element={<Guard><RoleRoute role="admin"><AdminDashboard /></RoleRoute></Guard>} />
          <Route path="/drivers" element={<Guard><RoleRoute role="admin"><Drivers /></RoleRoute></Guard>} />
          <Route path="/vehicles" element={<Guard><RoleRoute role="admin"><Vehicles /></RoleRoute></Guard>} />
          <Route path="/trips" element={<Guard><RoleRoute role="admin"><Trips /></RoleRoute></Guard>} />
          <Route path="/attendance" element={<Guard><RoleRoute role="admin"><AdminAttendance /></RoleRoute></Guard>} />
          <Route path="/expenses" element={<Guard><RoleRoute role="admin"><Expenses /></RoleRoute></Guard>} />
          <Route path="/bills" element={<Guard><RoleRoute role="admin"><Bills /></RoleRoute></Guard>} />
          <Route path="/payments" element={<Guard><RoleRoute role="admin"><AdminPayments /></RoleRoute></Guard>} />
          <Route path="/freight" element={<Guard><RoleRoute role="admin"><Freight /></RoleRoute></Guard>} />
          <Route path="/accounting" element={<Guard><RoleRoute role="admin"><Accounting /></RoleRoute></Guard>} />
          <Route path="/reports" element={<Guard><RoleRoute role="admin"><Reports /></RoleRoute></Guard>} />
          <Route path="/parties" element={<Guard><RoleRoute role="admin"><Parties /></RoleRoute></Guard>} />
          <Route path="/invoices" element={<Guard><RoleRoute role="admin"><Invoices /></RoleRoute></Guard>} />
          <Route path="/customer-payments" element={<Guard><RoleRoute role="admin"><CustomerPayments /></RoleRoute></Guard>} />
          <Route path="/party-khata" element={<Guard><RoleRoute role="admin"><PartyKhata /></RoleRoute></Guard>} />
          <Route path="/balance-report" element={<Guard><RoleRoute role="admin"><BalanceReport /></RoleRoute></Guard>} />
          <Route path="/unpaid-trips" element={<Guard><RoleRoute role="admin"><UnpaidTrips /></RoleRoute></Guard>} />
          <Route path="/settings" element={<Guard><RoleRoute role="admin"><CompanySettings /></RoleRoute></Guard>} />

          <Route path="/driver" element={<Guard><RoleRoute role="driver"><DriverDashboard /></RoleRoute></Guard>} />
          <Route path="/driver/trips" element={<Guard><RoleRoute role="driver"><DriverTrips /></RoleRoute></Guard>} />
          <Route path="/driver/attendance" element={<Guard><RoleRoute role="driver"><DriverAttendance /></RoleRoute></Guard>} />
          <Route path="/driver/expenses" element={<Guard><RoleRoute role="driver"><DriverExpenses /></RoleRoute></Guard>} />
          <Route path="/driver/payments" element={<Guard><RoleRoute role="driver"><DriverPaymentsPage /></RoleRoute></Guard>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <InstallPrompt />
    </AuthProvider>
  );
}
