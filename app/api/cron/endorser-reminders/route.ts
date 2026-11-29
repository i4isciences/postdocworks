import { NextResponse } from "next/server";
import { sendEndorserReminders } from "@/lib/d2p/endorser";

// Daily (vercel.json): one reminder, seven days after a request that has had no answer, and never a second one.
// Vercel Cron sends "Authorization: Bearer $CRON_SECRET". Without CRON_SECRET the route refuses to run.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    return NextResponse.json(await sendEndorserReminders());
  } catch (error) {
    console.error("Endorser reminders failed", error);
    return NextResponse.json({ error: "Reminders failed." }, { status: 500 });
  }
}
