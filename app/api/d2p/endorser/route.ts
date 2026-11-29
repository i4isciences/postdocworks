import { NextResponse } from "next/server";
import { sendPendingEndorserEmail } from "@/lib/d2p/endorser";
import { requireAcceptedMember } from "@/lib/d2p/member";

// Sends the one request email for the endorser the member has just named. The database decides whether there
// is anything left to send, so calling this again sends nothing.
export async function POST() {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  const sent = await sendPendingEndorserEmail(member.user.id).catch(() => false);
  return NextResponse.json({ sent });
}
