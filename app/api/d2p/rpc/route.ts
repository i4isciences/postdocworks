import { NextResponse } from "next/server";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { after } from "next/server";
import { adminClient } from "@/lib/d2p/admin";
import { sendPush } from "@/lib/d2p/push";
import { appUrl, sendEmail } from "@/lib/d2p/email";
import { alertTripShareContact, tellTeamFirstTrip, tellTeamInsurance } from "@/lib/d2p/landra";

// Every rule is enforced inside these database functions; this route only forwards the
// signed-in member's call.
const ALLOWED = new Set([
  "d2p_me", "d2p_save_profile", "d2p_link_identity", "d2p_read_notifications", "d2p_claim_referral",
  "d2p_eyewee_settings", "d2p_eyewee_public_badges", "d2p_eyewee_status", "d2p_eyewee_disconnect", "d2p_eyewee_connect_open", "d2p_people", "d2p_connect", "d2p_connection_action", "d2p_endorse", "d2p_block",
  "d2p_report", "d2p_network", "d2p_say_hello", "d2p_widen", "d2p_hello_action", "d2p_answer_hello", "d2p_hello_state",
  "d2p_session_action", "d2p_trip_save", "d2p_trip_request", "d2p_trip_offer", "d2p_trip_choose", "d2p_trip_needs_view",
  "d2p_trip_check", "d2p_trip_day", "d2p_landra_state", "d2p_trip_withdraw", "d2p_trip_bags_tick", "d2p_trip_insurance_request",
  "d2p_accept_terms", "d2p_save_links", "d2p_name_endorser", "d2p_my_endorsement", "d2p_endorsement_inbox", "d2p_answer_endorsement",
]);

export async function POST(request: Request) {
  const { supabase, user } = await requireDoc2PostdocUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { fn?: unknown; args?: unknown };
  const fn = typeof body.fn === "string" ? body.fn : "";
  if (!ALLOWED.has(fn)) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const args = body.args && typeof body.args === "object" ? (body.args as Record<string, unknown>) : {};
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.message.startsWith("D2P: ")) return NextResponse.json({ error: error.message.slice(5) }, { status: 400 });
    console.error(`${fn} failed`, error);
    return NextResponse.json({ error: "Something went wrong. Please check your entries and try again." }, { status: 500 });
  }
  if (fn === "d2p_report") {
    // No names or report text in the email: the team reads the report in the database.
    await sendEmail({
      to: process.env.D2P_REPORT_EMAIL || "hello@doc2postdoc.com",
      subject: "A member report is waiting for review",
      text: `A new report (category: ${String(args.category).slice(0, 20)}) is waiting in the d2p_reports table.`,
    }).catch((mailError) => console.error("Report email failed", mailError));
  }
  // SOS: the answer says whether the trip-share contact was really texted, so the screen never claims more.
  if (fn === "d2p_trip_day" && args.action === "sos") {
    const alert = await alertTripShareContact(String(args.trip), user.id).catch(() => ({ texted: false, contact: "" }));
    return NextResponse.json({ data: alert });
  }
  if (fn === "d2p_trip_insurance_request" && data === true) {
    after(() => tellTeamInsurance(String(args.trip)).catch((problem) => console.error("Insurance email failed", problem)));
  }
  if (fn === "d2p_trip_choose") {
    after(() => tellTeamFirstTrip(String(args.trip)).catch((problem) => console.error("Trip review email failed", problem)));
  }
  // The messages go out after the answer, so nobody waits on a push or mail service.
  if (fn === "d2p_say_hello" || fn === "d2p_widen") {
    const hello = String(fn === "d2p_widen" ? args.hello : data);
    after(() => tellInvitees(hello).catch((problem) => console.error("Hello message failed", problem)));
  }
  if (fn === "d2p_answer_hello" && args.accept === true && (data as { taken?: boolean } | null)?.taken === false) {
    const session = String((data as { sessionId?: string }).sessionId ?? "");
    after(() => tellRequester(session).catch((problem) => console.error("Accept message failed", problem)));
  }
  return NextResponse.json({ data });
}

type Admin = NonNullable<ReturnType<typeof adminClient>>;

/** "Push first, email as backup. No repeated pings": one message per person, with no names in it. */
async function tell(admin: Admin, memberId: string, title: string, body: string) {
  if (await sendPush(admin, memberId, { title, body })) return;
  if (!process.env.RESEND_API_KEY) return;
  const { data } = await admin.auth.admin.getUserById(memberId);
  if (!data.user?.email) return;
  await sendEmail({ to: data.user.email, subject: title, text: `${body} Sign in to Doc2Postdoc to answer: ${appUrl()}/dashboard/peerhello` });
}

/** Sent once for each ring of a hello. */
async function tellInvitees(helloId: string) {
  const admin = adminClient();
  if (!admin) return;
  const { data: hello } = await admin.from("d2p_hellos").select("ring, status").eq("id", helloId).single();
  if (hello?.status !== "open") return;
  const { data: invites } = await admin.from("d2p_hello_invites").select("member_id").eq("hello_id", helloId).eq("ring", hello.ring);
  for (const invite of invites ?? []) {
    await tell(admin, invite.member_id, "A peer in your field is free to talk", 'Want to say hello? "Not now" has no penalty.');
  }
}

async function tellRequester(sessionId: string) {
  const admin = adminClient();
  if (!admin || !sessionId) return;
  const { data: session } = await admin.from("d2p_sessions").select("a").eq("id", sessionId).single();
  if (session?.a) await tell(admin, session.a, "Someone accepted your hello", "A short safety check for both of you comes first.");
}
