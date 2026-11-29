import "server-only";
import { createHash } from "node:crypto";
import { adminClient } from "@/lib/d2p/admin";
import { appUrl, sendEmail } from "@/lib/d2p/email";
import { internationalNumber, sendSms, smsConfigured } from "@/lib/d2p/sms";

const teamAddress = () => process.env.D2P_REPORT_EMAIL || "hello@doc2postdoc.com";

export type SosAlert = { texted: boolean; contact: string };

/**
 * "SOS calls emergency services and alerts your trip-share contact." The member's phone makes the call; this
 * texts the contact. Limited per member and per number so it cannot be used to pester anyone.
 */
export async function alertTripShareContact(tripId: string, memberId: string): Promise<SosAlert> {
  const admin = adminClient();
  if (!admin) return { texted: false, contact: "" };
  const { data } = await admin.rpc("d2p_trip_sos_contact", { trip: tripId, member: memberId });
  const found = data as { phone: string; name: string; member: string; airport: string; point: string } | null;
  if (!found) return { texted: false, contact: "" };
  const number = internationalNumber(found.phone);
  if (!number || !smsConfigured()) return { texted: false, contact: found.name };
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  for (const bucket of [`sos-member:${hash(memberId)}`, `sos-number:${hash(number)}`]) {
    const { data: allowed, error } = await admin.rpc("d2p_rate_hit", { bucket, max_hits: 3, window_seconds: 3600 });
    // an alert is never lost just because the counter could not be read
    if (!error && allowed === false) return { texted: false, contact: found.name };
  }
  const texted = await sendSms(number, `SOS: ${found.member} pressed SOS during a Doc2Postdoc airport pickup at ${found.airport}, meeting point: ${found.point}. Please call them now. Doc2Postdoc is not an emergency service.`);
  return { texted, contact: found.name };
}

/** Insurance proof is checked by hand. No document is ever sent through or stored by the app. */
export async function tellTeamInsurance(tripId: string) {
  await sendEmail({
    to: teamAddress(),
    subject: "A Landra insurance check is waiting",
    text: `A Strong care trip is waiting for its insurance check (trip ${tripId}). Check the proof by hand, then run d2p_team_verify_insurance with the member's email and the policy's expiry date. Store nothing else.`,
  });
}

/** "Ran reviews the first trips by hand." */
export async function tellTeamFirstTrip(tripId: string) {
  const admin = adminClient();
  if (!admin) return;
  const { data } = await admin.from("d2p_trips").select("needs_team_review, team_reviewed_at").eq("id", tripId).single();
  if (!data?.needs_team_review || data.team_reviewed_at) return;
  await sendEmail({
    to: teamAddress(),
    subject: "An early Landra trip is ready for review",
    text: `A companion was chosen for one of the first Landra trips (trip ${tripId}). Review it by hand, then run d2p_team_review_trip with this trip id.`,
  });
}

export const REMIND_DAYS_BEFORE = 3;

/** The daily job: delete what is 30 days old, then send the one reminder that is due before deletion. */
export async function runLandraRetention(): Promise<{ deleted: number; due: number; sent: number }> {
  const admin = adminClient();
  if (!admin) throw new Error("SUPABASE_SECRET_KEY is missing.");
  const removed = await admin.rpc("d2p_landra_retention");
  if (removed.error) throw new Error(removed.error.message);
  if (!process.env.RESEND_API_KEY) return { deleted: Number(removed.data) || 0, due: 0, sent: 0 };
  const { data, error } = await admin.rpc("d2p_claim_landra_reminders", { days_before: REMIND_DAYS_BEFORE });
  if (error) throw new Error(error.message);
  const claims = (data ?? []) as { id: string; email: string; deleteOn: string }[];
  let sent = 0;
  for (const claim of claims) {
    const day = new Date(`${claim.deleteOn}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    const delivered = await sendEmail({
      to: claim.email,
      subject: "Your Landra trip details will be deleted",
      text: `The needs, bag and child counts from your Landra trip will be deleted on ${day}, 30 days after the trip. You do not need to do anything. To report a problem with the trip, sign in: ${appUrl()}/dashboard/landra`,
    }).catch(() => false);
    if (delivered) sent++;
    else await admin.rpc("d2p_release_landra_reminder", { trip: claim.id });
  }
  return { deleted: Number(removed.data) || 0, due: claims.length, sent };
}
