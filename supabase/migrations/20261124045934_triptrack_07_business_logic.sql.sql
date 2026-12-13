/*
# TripTrack business logic: trip km + approvals + driver rate snapshots

1. Plain-English explanation
   Implements the client's payment and workflow model:
   - Drivers are paid a fixed RATE PER COMPLETED, ADMIN-APPROVED TRIP (not a
     monthly salary). Each driver has a per-trip rate; each trip stores a
     snapshot of that rate so changing a driver's future rate never changes
     what older trips earned.
   - Trips track starting and ending kilometre readings; total km is computed
     automatically. Drivers start a trip and submit completion details (ending
     km) from the app; an ADMIN then approves or rejects the completion. Only
     approved trips generate earnings.
   - Expenses get an approval workflow (pending / approved / rejected) with
     reviewer and review date. Rejected expenses never count in accounting.
   - Daily attendance gains an "on_trip" status; trip assignment never touches
     daily attendance.

2. Modified tables (all additive — no data loss)
   - `driver_details`: + `per_trip_rate` (numeric). monthly_salary kept for
     reference only (deprecated, no longer used for calculations).
   - `trips`: + `start_km`, `end_km`, `total_km` (computed by trigger),
     + `driver_rate_snapshot` (rate copied when assigned),
     + `approval` ('pending'|'approved'|'rejected', default 'pending'),
     + `approved_by`, `approved_at`, `rejection_reason`.
   - `expenses`: + `approval` ('pending'|'approved'|'rejected', default 'pending'),
     + `reviewed_by`, `reviewed_at`, + `bill_path` (uploaded bill document),
     + 'loading'/'unloading'/'parking'/'food' added to categories.

3. New functions (all locked to authenticated, search_path pinned)
   - `driver_start_trip(trip_id)` — driver marks own assigned trip started.
   - `driver_complete_trip(trip_id, end_km)` — driver submits ending km; trip
     goes to 'pending' approval. Validates end_km > start_km.
   - `admin_approve_trip(trip_id)` / `admin_reject_trip(trip_id, reason)` —
     admin-only.
   - `approve_expense(id)` / `reject_expense(id)` — admin-only.
   - `set_driver_rate(driver_id, rate)` — admin-only; updates future rate.

4. Triggers
   - trips: compute total_km; snapshot driver rate on insert/assignment; audit
     log entries; notifications for assign/start/complete/approve/reject;
     reject non-admin status edits (drivers change status ONLY via RPCs).
   - expenses: notifications for submit/approve/reject.

5. Security
   - Direct UPDATE on trips is admin-only. Drivers use RPCs that validate
     ownership server-side.
   - All new functions: EXECUTE revoked from PUBLIC/anon, granted to
     authenticated; admin checks use the is_admin() helper server-side.
   - attendance: drivers can no longer delete rows.
   - trip_logs INSERT revoked from client roles entirely (audit is trigger-only).

6. Important notes
   - Existing trips default to approval='pending'.
   - monthly_salary column retained; no longer used for payment calculations.
*/

-- =========================== TABLE CHANGES ===========================

ALTER TABLE public.driver_details
  ADD COLUMN IF NOT EXISTS per_trip_rate numeric(12,2);

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS start_km numeric(12,2),
  ADD COLUMN IF NOT EXISTS end_km numeric(12,2),
  ADD COLUMN IF NOT EXISTS total_km numeric(12,2),
  ADD COLUMN IF NOT EXISTS driver_rate_snapshot numeric(12,2),
  ADD COLUMN IF NOT EXISTS approval text NOT NULL DEFAULT 'pending'
    CHECK (approval IN ('pending','approved','rejected')),
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS approval text NOT NULL DEFAULT 'pending'
    CHECK (approval IN ('pending','approved','rejected')),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS bill_path text;

-- extend expense categories
ALTER TABLE public.expenses
  DROP CONSTRAINT IF EXISTS expenses_category_check;
ALTER TABLE public.expenses
  ADD CONSTRAINT expenses_category_check CHECK (category IN
    ('fuel','toll','loading','unloading','parking','maintenance','repairs','salary','advance','insurance','office','food','other'));

-- attendance gains 'on_trip'
ALTER TABLE public.attendance
  DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_status_check CHECK (status IN ('present','absent','half_day','leave','on_trip'));

-- =========================== RATE SNAPSHOT HELPER ===========================

CREATE OR REPLACE FUNCTION public.set_driver_rate(p_driver uuid, p_rate numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  IF p_rate < 0 THEN
    RAISE EXCEPTION 'Rate cannot be negative';
  END IF;
  UPDATE public.driver_details SET per_trip_rate = p_rate, updated_at = now()
  WHERE user_id = p_driver;
END;
$$;

-- =========================== DRIVER TRIP RPCs ===========================

CREATE OR REPLACE FUNCTION public.driver_start_trip(p_trip_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.trips%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.trips WHERE id = p_trip_id;
  IF t.id IS NULL OR t.driver_id <> auth.uid() THEN
    RAISE EXCEPTION 'Trip not found or not assigned to you';
  END IF;
  IF t.status <> 'scheduled' THEN
    RAISE EXCEPTION 'Trip cannot be started from its current state';
  END IF;
  UPDATE public.trips
  SET status = 'in_progress', updated_at = now()
  WHERE id = p_trip_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.driver_complete_trip(p_trip_id uuid, p_end_km numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.trips%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.trips WHERE id = p_trip_id;
  IF t.id IS NULL OR t.driver_id <> auth.uid() THEN
    RAISE EXCEPTION 'Trip not found or not assigned to you';
  END IF;
  IF t.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Trip must be started before completion';
  END IF;
  IF p_end_km IS NULL OR p_end_km < 0 THEN
    RAISE EXCEPTION 'Invalid kilometre reading';
  END IF;
  IF t.start_km IS NOT NULL AND p_end_km <= t.start_km THEN
    RAISE EXCEPTION 'Ending km must be greater than starting km';
  END IF;
  UPDATE public.trips
  SET status = 'completed',
      end_km = p_end_km,
      total_km = p_end_km - coalesce(t.start_km, 0),
      approval = 'pending',
      updated_at = now()
  WHERE id = p_trip_id;
END;
$$;

-- =========================== ADMIN APPROVAL RPCs ===========================

CREATE OR REPLACE FUNCTION public.admin_approve_trip(p_trip_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  UPDATE public.trips
  SET approval = 'approved',
      approved_by = auth.uid(),
      approved_at = now(),
      updated_at = now()
  WHERE id = p_trip_id AND status = 'completed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip must be completed before approval';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_trip(p_trip_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  UPDATE public.trips
  SET approval = 'rejected',
      approved_by = auth.uid(),
      approved_at = now(),
      rejection_reason = nullif(trim(p_reason), ''),
      updated_at = now()
  WHERE id = p_trip_id AND status = 'completed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip must be completed before review';
  END IF;
END;
$$;

-- =========================== EXPENSE APPROVAL RPCs ===========================

CREATE OR REPLACE FUNCTION public.approve_expense(p_expense uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  UPDATE public.expenses
  SET approval = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
  WHERE id = p_expense AND approval = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense not found or already reviewed';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_expense(p_expense uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  UPDATE public.expenses
  SET approval = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
  WHERE id = p_expense AND approval = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense not found or already reviewed';
  END IF;
END;
$$;

-- lock down all new functions
REVOKE EXECUTE ON FUNCTION public.set_driver_rate(uuid, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.driver_start_trip(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.driver_complete_trip(uuid, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_approve_trip(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_reject_trip(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.approve_expense(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reject_expense(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_driver_rate(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.driver_start_trip(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.driver_complete_trip(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_trip(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_trip(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_expense(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_expense(uuid) TO authenticated;

-- =========================== TRIPS: ADMIN-ONLY DIRECT WRITES ===========================

DROP POLICY IF EXISTS "trips_admin_all" ON public.trips;
DROP POLICY IF EXISTS "trips_driver_read_own" ON public.trips;
DROP POLICY IF EXISTS "trips_driver_update_own_status" ON public.trips;

CREATE POLICY "trips_admin_all" ON public.trips
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "trips_driver_read_own" ON public.trips
  FOR SELECT TO authenticated
  USING (driver_id = auth.uid());

-- trip_logs: audit rows are written by triggers only
REVOKE INSERT ON public.trip_logs FROM authenticated;
DROP POLICY IF EXISTS "trip_logs_insert" ON public.trip_logs;

-- =========================== TRIPS: RATE SNAPSHOT + TOTAL KM TRIGGER ===========================

CREATE OR REPLACE FUNCTION public.trips_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rate numeric;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT per_trip_rate INTO v_rate FROM public.driver_details WHERE user_id = NEW.driver_id;
    NEW.driver_rate_snapshot := v_rate;
    NEW.total_km := CASE
      WHEN NEW.start_km IS NOT NULL AND NEW.end_km IS NOT NULL AND NEW.end_km > NEW.start_km
      THEN NEW.end_km - NEW.start_km
      ELSE NULL END;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.total_km := CASE
      WHEN NEW.start_km IS NOT NULL AND NEW.end_km IS NOT NULL AND NEW.end_km > NEW.start_km
      THEN NEW.end_km - NEW.start_km
      ELSE NULL END;
    IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
      SELECT per_trip_rate INTO v_rate FROM public.driver_details WHERE user_id = NEW.driver_id;
      NEW.driver_rate_snapshot := v_rate;
      NEW.approval := 'pending';
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.rejection_reason := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trips_before_write ON public.trips;
CREATE TRIGGER trips_before_write
  BEFORE INSERT OR UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.trips_before_write();

-- replace the old column-guard + audit triggers
DROP TRIGGER IF EXISTS trips_guard_driver ON public.trips;
DROP TRIGGER IF EXISTS trips_audit_trigger ON public.trips;
DROP FUNCTION IF EXISTS public.trips_guard_driver_columns();
DROP FUNCTION IF EXISTS public.trips_audit();

-- =========================== ATTENDANCE: safer writes ===========================

DROP POLICY IF EXISTS "attendance_driver_update_own" ON public.attendance;
DROP POLICY IF EXISTS "attendance_driver_write_own" ON public.attendance;
CREATE POLICY "attendance_driver_insert_own" ON public.attendance
  FOR INSERT TO authenticated
  WITH CHECK (driver_id = auth.uid());
CREATE POLICY "attendance_driver_update_own" ON public.attendance
  FOR UPDATE TO authenticated
  USING (driver_id = auth.uid())
  WITH CHECK (driver_id = auth.uid());
REVOKE DELETE ON public.attendance FROM authenticated;

-- =========================== NOTIFICATION TRIGGERS ===========================

CREATE OR REPLACE FUNCTION public.notify_trip_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_status text;
  v_old_approval text;
  v_old_driver uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old_status := OLD.status;
    v_old_approval := OLD.approval;
    v_old_driver := OLD.driver_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (NEW.driver_id, 'New trip assigned',
      'Trip #' || NEW.trip_number || ': ' || NEW.origin || ' → ' || NEW.destination,
      '/driver/trips');
    RETURN NULL;
  END IF;

  IF NEW.driver_id IS DISTINCT FROM v_old_driver THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (NEW.driver_id, 'Trip assignment changed',
      'Trip #' || NEW.trip_number || ' is now assigned to you', '/driver/trips');
  END IF;

  IF NEW.status = 'cancelled' AND v_old_status <> 'cancelled' THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (NEW.driver_id, 'Trip #' || NEW.trip_number || ' cancelled',
      NEW.origin || ' → ' || NEW.destination, '/driver/trips');
  END IF;

  IF NEW.status = 'in_progress' AND v_old_status = 'scheduled' THEN
    INSERT INTO public.notifications (target_role, title, body, link)
    VALUES ('admin', 'Trip #' || NEW.trip_number || ' started',
      NEW.origin || ' → ' || NEW.destination, '/trips');
  END IF;

  IF NEW.status = 'completed' AND v_old_status = 'in_progress' THEN
    INSERT INTO public.notifications (target_role, title, body, link)
    VALUES ('admin', 'Trip #' || NEW.trip_number || ' awaiting approval',
      'Driver submitted completion: ' || coalesce(NEW.end_km::text, '—') || ' km', '/trips');
  END IF;

  IF NEW.approval = 'approved' AND v_old_approval = 'pending' THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (NEW.driver_id, 'Trip #' || NEW.trip_number || ' approved',
      'Earning added: ' || coalesce(NEW.driver_rate_snapshot::text, '0'), '/driver');
  END IF;
  IF NEW.approval = 'rejected' AND v_old_approval = 'pending' THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (NEW.driver_id, 'Trip #' || NEW.trip_number || ' rejected',
      coalesce(NEW.rejection_reason, 'Contact admin'), '/driver/trips');
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_trip_event ON public.trips;
CREATE TRIGGER notify_trip_events
  AFTER INSERT OR UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.notify_trip_events();

CREATE OR REPLACE FUNCTION public.trips_audit_log()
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
  ELSIF OLD.approval IS DISTINCT FROM NEW.approval THEN
    ev := 'approval_' || NEW.approval;
  ELSIF OLD.driver_id IS DISTINCT FROM NEW.driver_id THEN
    ev := 'reassigned';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    ev := 'status_' || NEW.status;
  ELSE
    RETURN NULL;
  END IF;
  INSERT INTO public.trip_logs (trip_id, driver_id, event, note)
  VALUES (NEW.id, NEW.driver_id, ev,
    CASE
      WHEN ev = 'created' THEN NEW.origin || ' → ' || NEW.destination
      WHEN ev = 'approval_rejected' THEN coalesce(NEW.rejection_reason, '')
      ELSE ev
    END);
  RETURN NULL;
END;
$$;

CREATE TRIGGER trips_audit_log_trigger
  AFTER INSERT OR UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.trips_audit_log();

-- =========================== EXPENSE NOTIFICATIONS ===========================

CREATE OR REPLACE FUNCTION public.notify_expense_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (target_role, title, body, link)
    VALUES ('admin', 'Expense submitted',
      NEW.category || ' · ' || NEW.description, '/expenses');
  ELSIF NEW.approval = 'approved' AND OLD.approval = 'pending' THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (
      (SELECT driver_id FROM public.trips WHERE id = NEW.trip_id),
      'Expense approved', NEW.description, '/driver/expenses');
  ELSIF NEW.approval = 'rejected' AND OLD.approval = 'pending' THEN
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (
      (SELECT driver_id FROM public.trips WHERE id = NEW.trip_id),
      'Expense rejected', NEW.description, '/driver/expenses');
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_expense_events ON public.expenses;
CREATE TRIGGER notify_expense_events
  AFTER INSERT OR UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.notify_expense_events();

-- =========================== EXPENSES: lock direct writes ===========================

DROP POLICY IF EXISTS "expenses_admin_all" ON public.expenses;
CREATE POLICY "expenses_admin_all" ON public.expenses
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- =========================== STORAGE: expense bills (admin-only) ===========================

INSERT INTO storage.buckets (id, name, public)
VALUES ('expense-bills', 'expense-bills', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "expense_bills_admin_all" ON storage.objects;
CREATE POLICY "expense_bills_admin_all" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'expense-bills' AND public.is_admin())
  WITH CHECK (bucket_id = 'expense-bills' AND public.is_admin());
