import { NextResponse } from "next/server";
import { runLandraRetention } from "@/lib/d2p/landra";

// Daily (vercel.json). Deletes Landra needs, bag and child counts 30 days after a trip, whether or not anyone is
// using the app, and sends the reminder before that. Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    return NextResponse.json(await runLandraRetention());
  } catch (error) {
    console.error("Landra daily job failed", error);
    return NextResponse.json({ error: "The daily job failed." }, { status: 500 });
  }
}
