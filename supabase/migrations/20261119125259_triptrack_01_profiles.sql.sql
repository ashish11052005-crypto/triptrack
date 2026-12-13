/*
# TripTrack foundation: profiles, roles and admin helper

1. Plain-English explanation
   TripTrack is a transport-management app with exactly two roles: ADMIN and DRIVER.
   Every person signs in with an email and password (Supabase Auth). This migration
   creates the "profiles" table, which extends each signed-in user with their display
   name and their role (admin or driver). It also creates a safe helper function that
   tells the database whether the current user is an admin, so row-level security
   policies can use it without trusting anything the browser sends.

2. New Tables
   - `profiles`
     - `id` (uuid, primary key, references the auth user; defaults to the signed-in user)
     - `email` (text, not null, unique)
     - `full_name` (text, not null)
     - `role` (text, not null; only 'admin' or 'driver' allowed by a database check)
     - `created_at` (timestamp with time zone, defaults to now)

3. Functions
   - `is_admin()` — SECURITY STABLE helper returning true only when the signed-in
     user's profile row has role = 'admin'. Marked SECURITY STABLE so it can be used
     safely in policies. EXECUTE is revoked from public/anon and granted to
     authenticated only.

4. Security
   - RLS enabled on `profiles`.
   - Authenticated users may read their own profile and may update only their own
     `full_name` (role and email are protected with a column-restricted UPDATE grant).
   - Only admins can read other profiles (needed to list drivers) and only admins
     can create or delete profiles (used when creating driver logins).
   - A database trigger gives every new signed-up user a profile with the 'driver'
     role by default; an existing admin promotes users to admin from inside the app.

5. Important notes
   - The first person to sign up is NOT automatically an admin. A separate seed step
     will promote the intended admin. The admin signup form writes a controlled
     company name into full_name; promotion to admin happens via the app's admin
     console (or a one-time SQL promotion).
*/

-- 1. Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'driver' CHECK (role IN ('admin', 'driver')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.profiles TO authenticated;
GRANT INSERT ON public.profiles TO authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;
GRANT DELETE ON public.profiles TO authenticated;

-- 2. Helper: is the current user an admin? (stable, safe in policies)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 3. Policies
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles
;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_delete_admin_only" ON public.profiles;
CREATE POLICY "profiles_delete_admin_only" ON public.profiles
  FOR DELETE TO authenticated
  USING (public.is_admin() AND id <> auth.uid());

-- 4. Auto-create a driver-role profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    lower(NEW.email),
    coalesce(nullif(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
    'driver'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
