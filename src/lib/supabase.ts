import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
  || 'https://kffymxzyqnmsvhdkglnh.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string
  || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtmZnlteHp5cW5tc3ZoZGtnbG5oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTkzMjksImV4cCI6MjExMTM5NTMyOX0._hsa08KwIQbKaRYu5xVehaBQUCCt15AxMnt2Bd9aF4A';

const fetchWithRetry: typeof fetch = async (input, init) => {
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetch(input, { ...init, cache: 'no-store' });
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'triptrack-main',
  },
  global: {
    fetch: fetchWithRetry,
  },
});

export function getSupabaseErrorMessage(error: unknown): string {
  if (error instanceof TypeError && error.message === 'Failed to fetch') {
    return 'TripTrack could not reach the online database. Check your internet connection and try again.';
  }
  if (error instanceof Error) return error.message;
  return 'The online database request failed. Please try again.';
}
