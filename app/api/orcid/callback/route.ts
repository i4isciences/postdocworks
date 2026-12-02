import { after, NextResponse, type NextRequest } from "next/server";
import { sendEmail } from "@/lib/d2p/email";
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

  const started = new Date(Date.now() - 5000).toISOString();
  const { error } = await admin.from("doc2postdoc_profiles").update({ orcid_id: body.orcid, orcid_verified_at: new Date().toISOString() }).eq("id", user.id);
  if (error) return done(error.code === "23505" ? "taken" : "failed");
  // the database removed any Pending claim of this iD from other accounts: the team is told, with no names or iDs
  after(async () => {
    const { count } = await admin.from("d2p_identity_notes").select("id", { count: "exact", head: true })
      .eq("action", "pending_removed").gte("created_at", started);
    if (!count) return;
    await sendEmail({
      to: process.env.D2P_REPORT_EMAIL || "hello@doc2postdoc.com",
      subject: "A Pending ORCID claim was removed",
      text: `The owner of an ORCID iD signed in with ORCID, so a Pending claim of that iD was removed from ${count} other account(s). See the d2p_identity_notes table.`,
    }).catch((problem) => console.error("ORCID notice email failed", problem));
  });
  return done("verified");
}
