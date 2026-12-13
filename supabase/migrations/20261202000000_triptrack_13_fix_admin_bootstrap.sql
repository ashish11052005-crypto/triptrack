/*
# Fix first-admin bootstrap (trigger ordering bug)

1. Plain-English explanation
   Two AFTER INSERT triggers run on auth.users when someone signs up:
   - on_auth_user_company_key  (promotes to admin if the key matches)
   - on_auth_user_created      (creates the profile row)
   PostgreSQL fires them in name order, so the company-key trigger ran
   FIRST — before the profile row existed. Its
   `UPDATE profiles SET role = 'admin'` matched zero rows, so signing up
   with the correct admin key still produced a driver. No admin could
   ever be created via signup, and admin login always failed.

2. Fix
   - handle_new_user now computes the role itself: if the signup metadata
     carries signup_company_key = 'TRIPTRACK-ADMIN-2026' AND no admin
     exists yet, the profile is created with role 'admin'; otherwise
     'driver' as before.
   - The separate company-key trigger and function are dropped — the
     single trigger now does both jobs atomically.

3. One-time recovery for an existing failed admin signup
   If someone already signed up with the key while this bug was live,
   their account exists with role 'driver' and no admin exists, so the
   key path above can no longer fire (it only applies at INSERT time).
   Run ONE of these once in the Supabase SQL editor, using the email
   that was used for the intended admin:

     UPDATE public.profiles SET role = 'admin'
     WHERE email = 'the-admin@company.com';

   (Or delete that auth user from the Supabase dashboard and sign up
   again — the fixed trigger will then promote correctly.)
*/

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  signup_role text := 'driver';
BEGIN
  IF NEW.raw_user_meta_data->>'signup_company_key' = 'TRIPTRACK-ADMIN-2026'
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin')
  THEN
    signup_role := 'admin';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    lower(NEW.email),
    coalesce(nullif(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
    signup_role
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- The separate key trigger is now redundant and was the broken path.
DROP TRIGGER IF EXISTS on_auth_user_company_key ON auth.users;
DROP FUNCTION IF EXISTS public.handle_signup_company_key();
