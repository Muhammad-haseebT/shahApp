import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseConfig(): { url: string; anonKey: string } {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
  return { url, anonKey };
}

export type BackendMode = 'local' | 'supabase';

export function getBackendMode(): BackendMode {
  const raw = (import.meta.env.VITE_BACKEND_MODE as string | undefined)?.trim().toLowerCase();
  return raw === 'supabase' ? 'supabase' : 'local';
}

export function isSupabaseConfigured(): boolean {
  if (getBackendMode() !== 'supabase') return false;
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    const { url, anonKey } = getSupabaseConfig();
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
