/*
# TripTrack security tightening

1. Plain-English explanation
   This migration closes several access holes found in the security audit:
   - Removes the public "admin key" signup path completely (trigger + function).
     Admin accounts can now only be created by an existing admin promoting a
     driver, or by a one-time manual database action by the operator.
   - Drivers could previously read EVERY trip, EVERY driver's attendance, all
     vehicles and all trip history. They can now only see:
       * trips assigned to them
       * their own attendance
       * vehicles assigned to them
       * history of their own trips
       * expenses and collections on their own trips
   - Admin broadcast notifications were invisible to admins (policy bug). Fixed.
   - The anonymous (signed-out) role had leftover table permissions from database
     defaults. All revoked — signed-out visitors can touch nothing.

2. Affected tables
   - profiles, trips, vehicles, attendance, trip_logs, expenses,
     freight_collections, driver_payments, bills, notifications, driver_details.
   No columns added or removed. No data changes.

3. Security changes
   - REVOKE all privileges from `anon` on every TripTrack table and the trip
     number sequence.
   - Replaced over-broad SELECT policies (USING true) with owner-scoped ones.
   - Fixed notifications read/update policies for admin broadcasts.
   - Dropped trigger `on_auth_user_company_key` and function
     `handle_signup_company_key` (public admin-key signup).

4. Important notes
   - Additive/fix-only: no data is deleted. Existing rows keep their values.
   - The `driver_set_trip_status` RPC is replaced in the next migration.
*/

-- ---------- 1. Remove public admin-key signup ----------
DROP TRIGGER IF EXISTS on_auth_user_company_key ON auth.users;
DROP FUNCTION IF EXISTS public.handle_signup_company_key();

-- ---------- 2. Revoke anon privileges (least privilege) ----------
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.trips FROM anon;
REVOKE ALL ON public.vehicles FROM anon;
REVOKE ALL ON public.attendance FROM anon;
REVOKE ALL ON public.trip_logs FROM anon;
REVOKE ALL ON public.expenses FROM anon;
REVOKE ALL ON public.freight_collections FROM anon;
REVOKE ALL ON public.driver_payments FROM anon;
REVOKE ALL ON public.bills FROM anon;
REVOKE ALL ON public.notifications FROM anon;
REVOKE ALL ON public.driver_details FROM anon;
REVOKE USAGE ON SEQUENCE public.trips_trip_number_seq FROM anon;

-- ---------- 3. Trips: drivers see only their own ----------
DROP POLICY IF EXISTS "trips_driver_read" ON public.trips;
CREATE POLICY "trips_driver_read_own" ON public.trips
  FOR SELECT TO authenticated
  USING (driver_id = auth.uid());

-- ---------- 4. Vehicles: drivers see only vehicles assigned to them ----------
DROP POLICY IF EXISTS "vehicles_driver_read" ON public.vehicles;
CREATE POLICY "vehicles_driver_read_own" ON public.vehicles
  FOR SELECT TO authenticated
  USING (assigned_driver = auth.uid());

-- ---------- 5. Attendance: drivers see only their own ----------
DROP POLICY IF EXISTS "attendance_driver_read" ON public.attendance;
CREATE POLICY "attendance_driver_read_own" ON public.attendance
  FOR SELECT TO authenticated
  USING (driver_id = auth.uid());

-- ---------- 6. Trip logs: own trips or admin ----------
DROP POLICY IF EXISTS "trip_logs_read" ON public.trip_logs;
CREATE POLICY "trip_logs_read_scoped" ON public.trip_logs
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.trips t
      WHERE t.id = trip_logs.trip_id AND t.driver_id = auth.uid()
    )
  );

-- ---------- 7. Expenses: drivers may submit for their own trips and read them ----------
DROP POLICY IF EXISTS "expenses_driver_read_own_trips" ON public.expenses;
CREATE POLICY "expenses_driver_read_own_trips" ON public.expenses
  FOR SELECT TO authenticated
  USING (
    trip_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.trips t
      WHERE t.id = expenses.trip_id AND t.driver_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "expenses_driver_submit" ON public.expenses;
CREATE POLICY "expenses_driver_submit" ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin() = false
    AND EXISTS (
      SELECT 1 FROM public.trips t
      WHERE t.id = expenses.trip_id AND t.driver_id = auth.uid()
    )
  );

-- ---------- 8. Freight collections: drivers read collections on their trips ----------
DROP POLICY IF EXISTS "freight_driver_read_own_trips" ON public.freight_collections;
CREATE POLICY "freight_driver_read_own_trips" ON public.freight_collections
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.trips t
      WHERE t.id = freight_collections.trip_id AND t.driver_id = auth.uid()
    )
  );

-- ---------- 9. Notifications: fix admin broadcast visibility ----------
DROP POLICY IF EXISTS "notifications_read_own" ON public.notifications;
CREATE POLICY "notifications_read_own" ON public.notifications
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (user_id IS NULL AND target_role = 'admin' AND public.is_admin())
    OR (user_id IS NULL AND target_role = 'driver' AND NOT public.is_admin())
  );

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR (user_id IS NULL AND target_role = 'admin' AND public.is_admin())
    OR (user_id IS NULL AND target_role = 'driver' AND NOT public.is_admin())
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (user_id IS NULL AND target_role = 'admin' AND public.is_admin())
    OR (user_id IS NULL AND target_role = 'driver' AND NOT public.is_admin())
  );
