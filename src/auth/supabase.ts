import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

// SYNC: the one Supabase client. Only the project URL and the publishable key are here: both are
// public by design (row-level security protects the data). Secret keys never go into the app.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null =
  url && publishableKey
    ? createClient(url, publishableKey, {
        auth: {
          // Web beta: the session lives in localStorage. Native will need secure storage first.
          persistSession: Platform.OS === 'web',
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: 'mk.auth',
        },
      })
    : null;

/** Accounts sign in with a username; Supabase wants an e-mail, so each gets this never-mailed address. */
export const AUTH_EMAIL_DOMAIN = 'users.memorykeep.eu';
export const accountEmail = (username: string) => `${username}@${AUTH_EMAIL_DOMAIN}`;
