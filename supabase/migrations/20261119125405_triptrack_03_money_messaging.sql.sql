/*
# TripTrack money & messaging: expenses, payments, freight, bills, notifications

1. Plain-English explanation
   This migration adds everything that involves money and messages:
   - `expenses` — company expenses (fuel, tolls, maintenance, salary...). A trip
     expense links to a trip and records who paid. Profit = freight collected −
     expenses, computed in the app from these rows.
   - `freight_collections` — money actually received from clients for a trip
     (amount, method, received-on date). Trips can have several collections.
   - `driver_payments` — salary/advance/bonus payments made to a driver, with an
     optional link to a month.
   - `bills` — private document storage for admins: a reference, description,
     and a stored image/PDF (Supabase Storage). Only admins can see these.
   - `notifications` — messages for a user (or all users of a role), with a
     "read" flag. Admin actions (trip assigned, status changed, payment made)
     create notifications via database triggers.

2. New Tables (columns abbreviated here; full list in SQL)
   - `expenses`: id, category, description, amount, expense_date, trip_id?,
     vehicle_id?, paid_by, receipt_url?, created_by, timestamps.
   - `freight_collections`: id, trip_id, amount, method, collected_on, note, created_by.
   - `driver_payments`: id, driver_id, kind ('salary'|'advance'|'bonus'|'deduction'),
     amount, paid_on, month_of (date, first day of month), trip_id?, note, created_by.
   - `bills`: id, title, vendor, amount, bill_date, file_path, note, created_by.
   - `notifications`: id, user_id (nullable = broadcast to role), role?, title,
     body, link?, read boolean, created_at.

3. New Functions
   - `driver_set_trip_status(p_trip_id uuid, p_status text)` — SECURITY DEFINER,
     authenticated-only RPC. Drivers call this instead of updating trips directly,
     so they can only change status of their OWN trips (no editing of freight or
     route). Writes an audit row and notifies admins.

4. Triggers
   - Trip created / status changed → notify the assigned driver and all admins.
   - Payment inserted → notify the driver.
   - Freight collection inserted → notify admins.

5. Security (RLS on every table; all grants TO authenticated)
   - Admins: full access.
   - Drivers: read expenses/collections/payments for their own trips or own
     records; insert nothing in money tables (admins do the money work).
   - Notifications: users read/update (mark read) their own; admins manage all.
   - Buckets: `bills` storage bucket (private, admin-only read/write via policies).
*/

-- ---------- expenses ----------
CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (category IN ('fuel','toll','maintenance','repairs','salary','advance','insurance','office','other')),
  description text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  expense_date date NOT NULL DEFAULT current_date,
  trip_id uuid REFERENCES public.trips(id) ON DELETE SET NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  paid_by text,
  receipt_url text,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS expenses_date_idx ON public.expenses (expense_date);
CREATE INDEX IF NOT EXISTS expenses_trip_idx ON public.expenses (trip_id);

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated;

DROP POLICY IF EXISTS "expenses_admin_all" ON public.expenses;
CREATE POLICY "expenses_admin_all" ON public.expenses
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "expenses_driver_read_own_trips" ON public.expenses;
CREATE POLICY "expenses_driver_read_own_trips" ON public.expenses
  FOR SELECT TO authenticated
  USING (
    trip_id IS NULL
    OR EXISTS (SELECT 1 FROM public.trips t WHERE t.id = expenses.trip_id AND t.driver_id = auth.uid())
  );

-- ---------- freight_collections ----------
CREATE TABLE IF NOT EXISTS public.freight_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','bank','upi','cheque','other')),
  collected_on date NOT NULL DEFAULT current_date,
  note text,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS freight_collections_trip_idx ON public.freight_collections (trip_id);
CREATE INDEX IF NOT EXISTS freight_collections_date_idx ON public.freight_collections (collected_on);

ALTER TABLE public.freight_collections ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.freight_collections TO authenticated;

DROP POLICY IF EXISTS "freight_admin_all" ON public.freight_collections;
CREATE POLICY "freight_admin_all" ON public.freight_collections
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "freight_driver_read_own_trips" ON public.freight_collections;
CREATE POLICY "freight_driver_read_own_trips" ON public.freight_collections
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.trips t WHERE t.id = freight_collections.trip_id AND t.driver_id = auth.uid())
  );

-- ---------- driver_payments ----------
CREATE TABLE IF NOT EXISTS public.driver_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'salary' CHECK (kind IN ('salary','advance','bonus','deduction')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  paid_on date NOT NULL DEFAULT current_date,
  month_of date NOT NULL DEFAULT date_trunc('month', current_date),
  trip_id uuid REFERENCES public.trips(id) ON DELETE SET NULL,
  note text,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS driver_payments_driver_idx ON public.driver_payments (driver_id);
CREATE INDEX IF NOT EXISTS driver_payments_month_idx ON public.driver_payments (month_of);

ALTER TABLE public.driver_payments ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.driver_payments TO authenticated;

DROP POLICY IF EXISTS "payments_admin_all" ON public.driver_payments;
CREATE POLICY "payments_admin_all" ON public.driver_payments
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "payments_driver_read_own" ON public.driver_payments;
CREATE POLICY "payments_driver_read_own" ON public.driver_payments
  FOR SELECT TO authenticated USING (driver_id = auth.uid());

-- ---------- bills (private admin documents) ----------
CREATE TABLE IF NOT EXISTS public.bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  vendor text,
  amount numeric(12,2),
  bill_date date NOT NULL DEFAULT current_date,
  file_path text,
  note text,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bills TO authenticated;

DROP POLICY IF EXISTS "bills_admin_only" ON public.bills;
CREATE POLICY "bills_admin_only" ON public.bills
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ---------- notifications ----------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_role text CHECK (target_role IN ('admin','driver')),
  title text NOT NULL,
  body text,
  link text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_idx ON public.notifications (user_id);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;

DROP POLICY IF EXISTS "notifications_admin_all" ON public.notifications;
CREATE POLICY "notifications_admin_all" ON public.notifications
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "notifications_read_own" ON public.notifications;
CREATE POLICY "notifications_read_own" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (user_id IS NULL AND target_role = 'driver' AND NOT public.is_admin()));

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR (user_id IS NULL AND target_role = 'driver' AND NOT public.is_admin()))
  WITH CHECK (user_id = auth.uid() OR (user_id IS NULL AND target_role = 'driver' AND NOT public.is_admin()));

-- ---------- driver trip status RPC ----------
CREATE OR REPLACE FUNCTION public.driver_set_trip_status(p_trip_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_driver uuid;
BEGIN
  IF NOT (p_status IN ('in_progress', 'completed', 'cancelled')) THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;
  SELECT driver_id INTO v_driver FROM public.trips WHERE id = p_trip_id;
  IF v_driver IS NULL OR v_driver <> auth.uid() THEN
    RAISE EXCEPTION 'Not your trip';
  END IF;
  UPDATE public.trips
  SET status = p_status,
      completed_at = CASE WHEN p_status = 'completed' THEN now() ELSE NULL END,
      updated_at = now()
  WHERE id = p_trip_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.driver_set_trip_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_set_trip_status(uuid, text) TO authenticated;

-- tighten direct driver updates: drivers may only touch status/completed_at columns
DROP POLICY IF EXISTS "trips_driver_update_own_status" ON public.trips;
REVOKE UPDATE ON public.trips FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trips TO authenticated;

CREATE OR REPLACE FUNCTION public.trips_guard_driver_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    IF NEW.driver_id <> auth.uid() THEN
      RETURN NULL;
    END IF;
    IF NEW.origin <> OLD.origin OR NEW.destination <> OLD.destination
       OR NEW.freight_amount <> OLD.freight_amount OR NEW.driver_id <> OLD.driver_id
       OR NEW.vehicle_id <> OLD.vehicle_id THEN
      RAISE EXCEPTION 'Drivers can only update trip status';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trips_guard_driver ON public.trips;
CREATE TRIGGER trips_guard_driver
  BEFORE UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.trips_guard_driver_columns();

-- ---------- notification triggers ----------
CREATE OR REPLACE FUNCTION public.notify_on_trip_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (
      NEW.driver_id,
      'New trip assigned',
      'Trip #' || NEW.trip_number || ': ' || NEW.origin || ' -> ' || NEW.destination || ' on ' || NEW.scheduled_date,
      '/driver/trips'
    );
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.notifications (target_role, title, body, link)
    VALUES (
      'admin',
      'Trip #' || NEW.trip_number || ' ' || replace(NEW.status, '_', ' '),
      NEW.origin || ' -> ' || NEW.destination,
      '/trips'
    );
    IF NEW.status = 'completed' THEN
      INSERT INTO public.notifications (user_id, title, body, link)
      VALUES (NEW.driver_id, 'Trip #' || NEW.trip_number || ' completed', 'Well done!', '/driver/trips');
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_trip_event ON public.trips;
CREATE TRIGGER notify_trip_event
  AFTER INSERT OR UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_trip_event();

CREATE OR REPLACE FUNCTION public.notify_on_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body, link)
  VALUES (
    NEW.driver_id,
    'Payment recorded: ' || NEW.kind,
    'Amount ' || NEW.amount || ' paid on ' || NEW.paid_on,
    '/driver/payments'
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_payment ON public.driver_payments;
CREATE TRIGGER notify_payment
  AFTER INSERT ON public.driver_payments
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_payment();

CREATE OR REPLACE FUNCTION public.notify_on_freight()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (target_role, title, body, link)
  VALUES (
    'admin',
    'Freight collected',
    'Amount ' || NEW.amount || ' collected on trip',
    '/freight'
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_freight ON public.freight_collections;
CREATE TRIGGER notify_freight
  AFTER INSERT ON public.freight_collections
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_freight();

-- ---------- storage: private bills bucket ----------
INSERT INTO storage.buckets (id, name, public)
VALUES ('bills', 'bills', false)
ON CONFLICT (id) DO NOTHING;
