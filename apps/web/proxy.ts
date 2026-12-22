import { NextResponse, type NextRequest } from "next/server";
import { createRequestClient } from "@/lib/supabase/request";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  let authenticated = false;
  try {
    const supabase = createRequestClient({
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    });
    const { data, error } = await supabase.auth.getClaims();
    authenticated = !error && Boolean(data?.claims) && data?.claims?.is_anonymous !== true;
  } catch {
    // Fail closed. Preserve any expired-cookie cleanup even when refresh throws.
  }
  if (!authenticated && request.nextUrl.pathname.startsWith("/app")) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/login";
    destination.search = "";
    const redirect = NextResponse.redirect(destination);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    response = redirect;
  }
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  return response;
}

export const config = { matcher: ["/app/:path*", "/login"] };
