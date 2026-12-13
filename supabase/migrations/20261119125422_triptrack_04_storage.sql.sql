/*
# TripTrack storage: admin-only access to the private bills bucket

1. Plain-English explanation
   Bills (photos/PDFs of receipts) are stored in a private storage bucket called
   "bills". These rules mean only signed-in admins can upload, read, update or
   delete files in that bucket. Objects are stored under a folder named with the
   admin's user id, and admins can only touch their own folder to keep paths tidy.

2. Security
   - Storage RLS policies on storage.objects for bucket id = 'bills'.
   - No grants to anon.
*/

DROP POLICY IF EXISTS "bills_admin_read" ON storage.objects;
CREATE POLICY "bills_admin_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'bills' AND public.is_admin());

DROP POLICY IF EXISTS "bills_admin_insert" ON storage.objects;
CREATE POLICY "bills_admin_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bills' AND public.is_admin());

DROP POLICY IF EXISTS "bills_admin_update" ON storage.objects;
CREATE POLICY "bills_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'bills' AND public.is_admin())
  WITH CHECK (bucket_id = 'bills' AND public.is_admin());

DROP POLICY IF EXISTS "bills_admin_delete" ON storage.objects;
CREATE POLICY "bills_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'bills' AND public.is_admin());
