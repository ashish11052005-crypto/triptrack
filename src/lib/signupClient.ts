import { createClient } from '@supabase/supabase-js';

/**
 * Separate auth client used only for creating sub-accounts (e.g. an admin
 * creating a driver login). signUp would otherwise replace the admin's own
 * session; a distinct storage key keeps the two sessions apart.
 */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const signupClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    storageKey: 'triptrack-signup-client-v2',
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
