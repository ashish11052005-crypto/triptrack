/*
# TripTrack bootstrap admin

1. Plain-English explanation
   The app needs exactly one easy way to create the first ADMIN. The signup form
   lets a new user type an "admin key". This migration adds a database trigger on
   signup: if the user typed the key TRIPTRACK-ADMIN-2026 AND no admin exists yet,
   their profile is upgraded to role = 'admin'. Any later signup with the key is
   ignored (stays a driver), so this cannot be abused after the company starts.

2. Changes
   - New function `handle_signup_company_key` plus trigger on auth.users.
   - No data changes, no policy changes.

3. Security
   - The key is only honoured while zero admins exist. After the company's first
     admin exists, the trigger does nothing.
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
