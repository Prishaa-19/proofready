import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { getSupabaseConfig } from "@/lib/auth-config";
import type { Database } from "@/lib/database.types";

// One client per request. The elevated secret key is never used by the application.
export function createRequestClient(cookies: CookieMethodsServer) {
  const config = getSupabaseConfig();
  return createServerClient<Database>(config.url, config.publishableKey, {
    cookies,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}
