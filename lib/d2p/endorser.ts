import "server-only";
import { adminClient } from "@/lib/d2p/admin";
import { appUrl, sendEmail } from "@/lib/d2p/email";
import { endorserEmailBody, endorserEmailSubject } from "@/lib/d2p/legal";

type Claim = { id: string; email: string; memberName: string };

// The notice text is exactly as supplied. The one added line is the way to answer: without it the endorser
// could not find the endorsement screen.
function endorserMessage(claim: Claim) {
  const answer = `To answer, sign in to Doc2Postdoc with this email address, or sign up as Faculty with it: ${appUrl()}/endorsements`;
  return { to: claim.email, subject: endorserEmailSubject(claim.memberName), text: `${endorserEmailBody(claim.memberName)}\n\n${answer}` };
}

/** The database claims a request before it is sent, so two calls at once can never send it twice. */
async function deliver(admin: NonNullable<ReturnType<typeof adminClient>>, claim: Claim, reminder: boolean) {
  const sent = await sendEmail(endorserMessage(claim)).catch(() => false);
  if (!sent) await admin.rpc("d2p_release_endorser_email", { request: claim.id, reminder });
  return sent;
}

export async function sendPendingEndorserEmail(memberId: string): Promise<boolean> {
  const admin = adminClient();
  if (!admin || !process.env.RESEND_API_KEY) return false;
  const { data, error } = await admin.rpc("d2p_claim_endorser_email", { member: memberId });
  if (error) { console.error("Endorser request could not be read:", error.message); return false; }
  return data ? deliver(admin, data as Claim, false) : false;
}

export const REMIND_AFTER_DAYS = 7;

export async function sendEndorserReminders(): Promise<{ due: number; sent: number }> {
  const admin = adminClient();
  if (!admin || !process.env.RESEND_API_KEY) return { due: 0, sent: 0 };
  const { data, error } = await admin.rpc("d2p_claim_endorser_reminders", { after_days: REMIND_AFTER_DAYS });
  if (error) throw new Error(error.message);
  const claims = (data ?? []) as Claim[];
  let sent = 0;
  for (const claim of claims) if (await deliver(admin, claim, true)) sent++;
  return { due: claims.length, sent };
}
