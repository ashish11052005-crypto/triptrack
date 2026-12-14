import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
  || 'https://qqsjjcwywpubukigzuki.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string
  || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFxc2pqY3d5d3B1YnVraWd6dWtpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMjI1MjcsImV4cCI6MjExMTY5ODUyN30.LtFmcz1eOjr0zA4WIxPOjSXdXa-yL8klOgzmkUKtw50';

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
