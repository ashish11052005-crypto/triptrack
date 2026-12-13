/*
# TripTrack: expense bill uploads + attendance notifications

1. Plain-English explanation
   - Drivers submit expense bills (photos/PDFs) with their expenses. They need
     upload-only access to the private "expense-bills" storage bucket: they can
     put files in, but only admins can open, list or download them. This keeps
     bill documents admin-private while letting drivers submit them.
   - Adds attendance notifications: when a driver marks their daily attendance,
     admins are notified; when an admin marks attendance for a driver, that
     driver is notified.

2. Security changes
   - storage.objects: INSERT policy for authenticated on bucket 'expense-bills'
     (upload only). No read access granted to drivers.
   - New trigger function notify_attendance_events on public.attendance.

3. Notes
   - Additive only; no existing policies removed except the attendance notify
     trigger creation (none existed).
*/

DROP POLICY IF EXISTS "expense_bills_driver_upload" ON storage.objects;
CREATE POLICY "expense_bills_driver_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'expense-bills');

CREATE OR REPLACE FUNCTION public.notify_attendance_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_marked_by uuid;
BEGIN
  v_marked_by := NEW.marked_by;

  IF v_marked_by IS NULL OR v_marked_by = NEW.driver_id THEN
    -- driver marked their own attendance → inform admins
    INSERT INTO public.notifications (target_role, title, body, link)
    VALUES ('admin', 'Attendance update',
      (SELECT full_name FROM public.profiles WHERE id = NEW.driver_id)
      || ' marked ' || replace(NEW.status, '_', ' ') || ' for ' || NEW.work_date,
      '/attendance');
  ELSE
    -- admin marked attendance → inform the driver
    INSERT INTO public.notifications (user_id, title, body, link)
    VALUES (NEW.driver_id, 'Attendance recorded',
      'You were marked ' || replace(NEW.status, '_', ' ') || ' for ' || NEW.work_date,
      '/driver/attendance');
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_attendance ON public.attendance;
CREATE TRIGGER notify_attendance
  AFTER INSERT OR UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.notify_attendance_events();
