import { NextResponse, type NextRequest } from "next/server";
import { requireAcceptedMember } from "@/lib/d2p/member";
import { adminClient } from "@/lib/d2p/admin";

export async function GET(request: NextRequest) {
  const done = (result: string) => {
    const response = NextResponse.redirect(new URL(`/dashboard/profile?orcid=${result}`, request.url));
    response.cookies.delete({ name: "orcid_state", path: "/api/orcid" });
    return response;
  };
  const { user } = await requireAcceptedMember();
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const admin = adminClient();
  if (!user || !admin || !code || !state || state !== request.cookies.get("orcid_state")?.value) return done("failed");

  const token = await fetch("https://orcid.org/oauth/token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.ORCID_CLIENT_ID || "",
      client_secret: process.env.ORCID_CLIENT_SECRET || "",
      grant_type: "authorization_code",
      code,
      redirect_uri: new URL("/api/orcid/callback", request.url).toString(),
    }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  const body = token?.ok ? ((await token.json()) as { orcid?: string }) : null;
  if (!body?.orcid) return done("failed");

  const { error } = await admin.from("doc2postdoc_profiles").update({ orcid_id: body.orcid, orcid_verified_at: new Date().toISOString() }).eq("id", user.id);
  if (error) return done(error.code === "23505" ? "taken" : "failed");
  return done("verified");
}
