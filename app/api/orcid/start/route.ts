import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireAcceptedMember } from "@/lib/d2p/member";

// ORCID sign-in is the only automatic proof that an ORCID iD belongs to the member.
// It needs ORCID_CLIENT_ID and ORCID_CLIENT_SECRET (an ORCID public API client).
export async function GET(request: Request) {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.redirect(new URL(member.status === 403 ? "/accept" : "/signin", request.url));
  const clientId = process.env.ORCID_CLIENT_ID;
  if (!clientId || !process.env.ORCID_CLIENT_SECRET) {
    return NextResponse.redirect(new URL("/dashboard/profile?orcid=unavailable", request.url));
  }
  const state = randomUUID();
  const url = new URL("https://orcid.org/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    scope: "/authenticate",
    redirect_uri: new URL("/api/orcid/callback", request.url).toString(),
    state,
  }).toString();
  const response = NextResponse.redirect(url);
  response.cookies.set("orcid_state", state, { httpOnly: true, sameSite: "lax", secure: new URL(request.url).protocol === "https:", maxAge: 600, path: "/api/orcid" });
  return response;
}
