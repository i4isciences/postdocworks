import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const SESSION_PATHS = /^\/(dashboard|complete-profile|verify-credential|connect|start|signin|signup|accept|endorsements|forgot-password|reset-password|api\/(doc2postdoc|d2p|orcid|eyewee-link))(\/|$)/;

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
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/verify-credential", "/complete-profile", "/connect/:path*", "/start", "/signin", "/signup", "/accept", "/endorsements", "/forgot-password", "/reset-password", "/api/:path*"],
};
