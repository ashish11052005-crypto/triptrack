/*
# Fix admin role + add self-promotion RPC

## Root cause
Migration 05 created trigger on_auth_user_company_key (promotes to admin).
Migration 06 dropped it for security.
Migration 12 restored it — but PostgreSQL fires AFTER INSERT triggers in
name order. At signup two triggers run:

  1. on_auth_user_company_key   ('c' sorts before 'cr')
  2. on_auth_user_created

The key trigger ran FIRST and did:
  UPDATE profiles SET role = 'admin' WHERE id = NEW.id
...but on_auth_user_created had not run yet, so the profile row did not
exist. The UPDATE matched 0 rows. The user was always created as 'driver'.
Migration 13 fixed this for NEW signups by folding the check into
handle_new_user. But existing accounts signed up under the broken trigger
are permanently stuck as 'driver'.

## Fix 1 — promote_self_to_admin() RPC
A SECURITY DEFINER function that the currently signed-in user can call.
It promotes them to admin if:
  a) They supply the correct company key, AND
  b) No admin exists yet in the system.
This is equivalent to the original admin-bootstrap intent but works for
existing accounts and requires no Supabase dashboard access.

## Fix 2 — belt-and-suspenders: also drop the broken separate key trigger
(Migration 13 should have done this; guard with DROP IF EXISTS.)
*/

-- ── 1. Drop the broken separate trigger (safe if already gone) ──────────────
DROP TRIGGER IF EXISTS on_auth_user_company_key ON auth.users;
DROP FUNCTION IF EXISTS public.handle_signup_company_key();

-- ── 2. Self-promotion RPC ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.promote_self_to_admin(p_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_role text;
BEGIN
  -- Must be signed in
  IF v_uid IS NULL THEN
    RETURN 'error: not authenticated';
  END IF;

  -- Key must match
  IF p_key IS DISTINCT FROM 'TRIPTRACK-ADMIN-2026' THEN
    RETURN 'error: invalid key';
  END IF;

  -- Only allowed when no admin exists yet
  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') THEN
    RETURN 'error: an admin already exists — contact them to change your role';
  END IF;

  -- Profile must exist
  SELECT role INTO v_role FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND THEN
    RETURN 'error: profile not found — contact support';
  END IF;

  IF v_role = 'admin' THEN
    RETURN 'ok: already admin';
  END IF;

  UPDATE public.profiles SET role = 'admin' WHERE id = v_uid;
  RETURN 'ok: promoted to admin';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.promote_self_to_admin(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.promote_self_to_admin(text) TO authenticated;
