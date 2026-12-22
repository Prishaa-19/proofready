import { NextResponse, type NextRequest } from "next/server";
import { getAppOrigin } from "@/lib/auth-config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function finish(origin: string, path: string) {
  const response = NextResponse.redirect(new URL(path, origin));
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  const origin = getAppOrigin();
  const code = request.nextUrl.searchParams.get("code");
  // Always return to our app, ignoring untrusted redirect URLs and provider error descriptions.
  if (!code || code.length > 4096) return finish(origin, "/login?error=invalid-link");
  try {
    const supabase = await createSupabaseServerClient();
    // PKCE binds the email flow to the requesting browser's HttpOnly verifier cookie.
    const result = await supabase.auth.exchangeCodeForSession(code);
    if (result.error || !result.data.user || result.data.user.is_anonymous) {
      return finish(origin, "/login?error=invalid-link");
    }
    return finish(origin, "/app");
  } catch {
    return finish(origin, "/login?error=invalid-link");
  }
}
