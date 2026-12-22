import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/auth-config";
import { getSecretKey } from "@/lib/server-secrets";
import type { Database } from "@/lib/database.types";

// Bypasses RLS: callers MUST authenticate and authorise ownership before Storage
// or document operations. The only unauthenticated use is the service-only limiter.
export function createServiceClient() {
  return createClient<Database>(getSupabaseConfig().url, getSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}
