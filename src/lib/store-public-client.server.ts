import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

let cachedPublicClient: { key: string; client: SupabaseClient<Database> } | null = null;

/** Public catalogue reads must not depend on an administrative credential. */
export function getPublicStoreClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Public Store configuration is unavailable.");
  const cacheKey = `${url}|${key}`;
  // Reuse one client per isolate so SSR reads share its connection pool
  // instead of opening a fresh client (and TLS handshake) per call.
  if (!cachedPublicClient || cachedPublicClient.key !== cacheKey) {
    cachedPublicClient = {
      key: cacheKey,
      client: createClient<Database>(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }),
    };
  }
  return cachedPublicClient.client;
}
