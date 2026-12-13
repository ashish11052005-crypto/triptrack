/*
# Restore admin signup via company key

Migration 06 dropped the admin-key trigger for security reasons, but the app
needs at least one way to create the first admin without manual SQL access.
This migration restores the trigger with the same guard: it only promotes to
admin if the correct key is supplied AND no admin exists yet. After the first
admin is created, the trigger is a no-op for every subsequent signup.
*/

CREATE OR REPLACE FUNCTION public.handle_signup_company_key()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  key text;
BEGIN
  key := NEW.raw_user_meta_data->>'signup_company_key';
  IF key = 'TRIPTRACK-ADMIN-2026' THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') THEN
      UPDATE public.profiles SET role = 'admin' WHERE id = NEW.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_company_key ON auth.users;
CREATE TRIGGER on_auth_user_company_key
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_signup_company_key();
