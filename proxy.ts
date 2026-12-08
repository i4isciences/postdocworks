import { createServerClient } from "@supabase/ssr";
import { expiredCookieNames, liveCookies, sessionCookieWrites } from "@/lib/d2p/sessionCookie";
import { NextResponse, type NextRequest } from "next/server";

const SESSION_PATHS = /^\/(dashboard|complete-profile|verify-credential|connect|start|signin|signup|accept|endorsements|forgot-password|reset-password|api\/(doc2postdoc|d2p|orcid|eyewee-link|sso))(\/|$)/;

/** Another website must not be able to make a signed-in member's browser change anything. */
function crossSite(request: NextRequest): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return false;
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try { return new URL(origin).host !== host; } catch { return true; }
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/") && crossSite(request)) {
    return NextResponse.json({ error: "This request came from another site." }, { status: 403 });
  }
  let response = NextResponse.next({ request });
  if (!SESSION_PATHS.test(request.nextUrl.pathname)) return response;
  const expired = expiredCookieNames(request.cookies.getAll());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() { return liveCookies(request.cookies.getAll()); },
      setAll(cookiesToSet) {
        const writes = sessionCookieWrites(cookiesToSet, request.cookies.getAll());
        writes.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        writes.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  // On page visits only: an API call such as sign-in writes a new cookie under the same name.
  // A past date, not maxAge 0: Next.js drops a zero maxAge when it passes this cookie on to a page.
  if (request.method === "GET" && !request.nextUrl.pathname.startsWith("/api/")) {
    for (const name of expired) response.cookies.set(name, "", { path: "/", expires: new Date(0), httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/verify-credential", "/complete-profile", "/connect/:path*", "/start", "/signin", "/signup", "/accept", "/endorsements", "/forgot-password", "/reset-password", "/api/:path*"],
};
