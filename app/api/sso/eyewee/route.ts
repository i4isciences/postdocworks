import { NextResponse, type NextRequest } from "next/server";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { eyeweeUrl, mintSsoToken, ssoConfigured, STATE_PATTERN } from "@/lib/eyewee/link";

// One login for both apps: eyewee asks who this is. The answer only ever goes to eyewee's own address (a server
// setting), and only a confirmed email is vouched for. eyewee still applies its own approved list and acceptance.
export async function GET(request: NextRequest) {
  const state = request.nextUrl.searchParams.get("state") ?? "";
  if (!ssoConfigured() || !STATE_PATTERN.test(state)) return NextResponse.redirect(new URL("/dashboard/eyewee", request.url));
  const answer = new URL("/api/auth/d2p/callback", eyeweeUrl());
  const { user } = await requireDoc2PostdocUser();
  if (user?.email && user.email_confirmed_at) {
    answer.searchParams.set("token", mintSsoToken(user.email, state));
  } else if (!user && request.nextUrl.searchParams.get("signin") === "1") {
    // "Continue with Doc2Postdoc": sign in here first, then come back to this question
    const signin = new URL("/signin", request.url);
    signin.searchParams.set("next", `/api/sso/eyewee?state=${state}`);
    return NextResponse.redirect(signin);
  } else {
    answer.searchParams.set("none", "1");
  }
  const response = NextResponse.redirect(answer);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
