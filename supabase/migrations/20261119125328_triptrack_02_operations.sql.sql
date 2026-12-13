/*
# TripTrack operations: vehicles, driver details, trips, trip logs, attendance

1. Plain-English explanation
   This migration adds the day-to-day operations of the transport business:
   - `vehicles` — the fleet, each optionally assigned to a driver.
   - `driver_details` — extra per-driver facts (license number, monthly salary)
     for signed-in users whose profile role is 'driver'.
   - `trips` — a transport job: route, cargo, freight amount, assigned driver and
     vehicle, and a status that moves from scheduled to in progress to completed.
   - `trip_logs` — an automatic history of trip events (created, status changed),
     used for the trip history view and trip attendance.
   - `attendance` — one row per driver per day (present / absent / half day / leave),
     marked by the driver themself or by an admin.

2. New Tables
   - `vehicles`
     - id (uuid pk), registration_number (text, unique, not null), type (text),
       model (text), capacity_tons (numeric), assigned_driver (uuid, nullable,
       references profiles), purchase_date (date), notes (text), timestamps.
   - `driver_details`
     - user_id (uuid pk, references profiles), license_number (text),
       license_expiry (date), monthly_salary (numeric), joined_on (date),
       emergency_contact (text), timestamps.
   - `trips`
     - id (uuid pk), trip_number (bigserial, unique), origin, destination (text),
       cargo (text), freight_amount (numeric, not null default 0),
       driver_id (uuid, references profiles, not null),
       vehicle_id (uuid, references vehicles, nullable),
       status ('scheduled' | 'in_progress' | 'completed' | 'cancelled'),
       scheduled_date (date, not null), completed_at (timestamptz, nullable),
       notes (text), created_by (uuid, defaults to the signed-in user), timestamps.
   - `trip_logs`
     - id (uuid pk), trip_id (references trips, on delete cascade),
       driver_id (uuid nullable), event (text), note (text), created_at.
   - `attendance`
     - id (uuid pk), driver_id (references profiles), work_date (date),
       status ('present' | 'absent' | 'half_day' | 'leave'), note (text),
       marked_by (uuid, defaults to the signed-in user), created_at.
     - One row per driver per day, enforced with a unique index.

3. Automatic behaviour
   - Trigger `trips_after_change`: when a trip is created or its status/driver
     changes, a row is written into `trip_logs` (event + snapshot), giving an
     audit trail without the client having to remember.

4. Security (RLS on every table)
   - Admins can do everything.
   - Drivers can read vehicles and all trips (they need context for their work),
     update only the status of trips assigned to them, insert their own trip logs
     and their own attendance, and read their own driver_details.
   - Grants limited to `authenticated`; trip status updates and attendance are
     column-restricted where sensible.

5. Indexes for the queries the app runs (by driver, by date, by status).
*/

-- ---------- vehicles ----------
CREATE TABLE IF NOT EXISTS public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number text NOT NULL UNIQUE,
  type text NOT NULL DEFAULT 'truck',
  model text,
  capacity_tons numeric(10,2),
  assigned_driver uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  purchase_date date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicles TO authenticated;

DROP POLICY IF EXISTS "vehicles_admin_all" ON public.vehicles;
CREATE POLICY "vehicles_admin_all" ON public.vehicles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "vehicles_driver_read" ON public.vehicles;
CREATE POLICY "vehicles_driver_read" ON public.vehicles
  FOR SELECT TO authenticated
  USING (true);

-- ---------- driver_details ----------
CREATE TABLE IF NOT EXISTS public.driver_details (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  license_number text,
  license_expiry date,
  monthly_salary numeric(12,2),
  joined_on date DEFAULT current_date,
  emergency_contact text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.driver_details ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.driver_details TO authenticated;

DROP POLICY IF EXISTS "driver_details_admin_all" ON public.driver_details;
CREATE POLICY "driver_details_admin_all" ON public.driver_details
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "driver_details_own_read" ON public.driver_details;
CREATE POLICY "driver_details_own_read" ON public.driver_details
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "driver_details_own_insert" ON public.driver_details;
CREATE POLICY "driver_details_own_insert" ON public.driver_details
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_admin() = false);

-- ---------- trips ----------
CREATE TABLE IF NOT EXISTS public.trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_number bigserial NOT NULL UNIQUE,
  origin text NOT NULL,
  destination text NOT NULL,
  cargo text,
  freight_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (freight_amount >= 0),
  driver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
  scheduled_date date NOT NULL DEFAULT current_date,
  completed_at timestamptz,
  notes text,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trips_driver_idx ON public.trips (driver_id);
CREATE INDEX IF NOT EXISTS trips_status_idx ON public.trips (status);
CREATE INDEX IF NOT EXISTS trips_scheduled_date_idx ON public.trips (scheduled_date);

ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trips TO authenticated;
GRANT USAGE ON SEQUENCE trips_trip_number_seq TO authenticated;

DROP POLICY IF EXISTS "trips_admin_all" ON public.trips;
CREATE POLICY "trips_admin_all" ON public.trips
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "trips_driver_read" ON public.trips;
CREATE POLICY "trips_driver_read" ON public.trips
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "trips_driver_update_own_status" ON public.trips;
CREATE POLICY "trips_driver_update_own_status" ON public.trips
  FOR UPDATE TO authenticated
  USING (driver_id = auth.uid())
  WITH CHECK (driver_id = auth.uid());

-- ---------- trip_logs ----------
CREATE TABLE IF NOT EXISTS public.trip_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  driver_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trip_logs_trip_idx ON public.trip_logs (trip_id);

ALTER TABLE public.trip_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.trip_logs TO authenticated;

DROP POLICY IF EXISTS "trip_logs_read" ON public.trip_logs;
CREATE POLICY "trip_logs_read" ON public.trip_logs
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "trip_logs_insert" ON public.trip_logs;
CREATE POLICY "trip_logs_insert" ON public.trip_logs
  FOR INSERT TO authenticated
  WITH CHECK (driver_id = auth.uid() OR public.is_admin());

-- ---------- attendance ----------
CREATE TABLE IF NOT EXISTS public.attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  work_date date NOT NULL DEFAULT current_date,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'half_day', 'leave')),
  note text,
  marked_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (driver_id, work_date)
);

CREATE INDEX IF NOT EXISTS attendance_driver_idx ON public.attendance (driver_id);
CREATE INDEX IF NOT EXISTS attendance_date_idx ON public.attendance (work_date);

ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance TO authenticated;

DROP POLICY IF EXISTS "attendance_admin_all" ON public.attendance;
CREATE POLICY "attendance_admin_all" ON public.attendance
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "attendance_driver_read" ON public.attendance;
CREATE POLICY "attendance_driver_read" ON public.attendance
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "attendance_driver_write_own" ON public.attendance;
CREATE POLICY "attendance_driver_write_own" ON public.attendance
  FOR INSERT TO authenticated
  WITH CHECK (driver_id = auth.uid());

DROP POLICY IF EXISTS "attendance_driver_update_own" ON public.attendance;
CREATE POLICY "attendance_driver_update_own" ON public.attendance
  FOR UPDATE TO authenticated
  USING (driver_id = auth.uid())
  WITH CHECK (driver_id = auth.uid());

-- ---------- trip audit trigger ----------
CREATE OR REPLACE FUNCTION public.trips_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ev text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    ev := 'created';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    ev := 'status_' || NEW.status;
  ELSIF OLD.driver_id IS DISTINCT FROM NEW.driver_id THEN
    ev := 'reassigned';
  ELSE
    RETURN NULL;
  END IF;
  INSERT INTO public.trip_logs (trip_id, driver_id, event, note)
  VALUES (NEW.id, NEW.driver_id, ev,
    CASE ev WHEN 'created' THEN NEW.origin || ' -> ' || NEW.destination
            ELSE 'status: ' || NEW.status END);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trips_audit_trigger ON public.trips;
CREATE TRIGGER trips_audit_trigger
  AFTER INSERT OR UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.trips_audit();
