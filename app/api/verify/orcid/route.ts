import { tooMany } from "@/lib/d2p/rateLimit";
import { NextResponse } from "next/server";
import { verifyOrcidLive } from "../../../../lib/credentials/liveVerify";

export async function GET(request: Request) {
  const limited = await tooMany(request, "lookup", 60, 600);
  if (limited) return limited;
  const id = new URL(request.url).searchParams.get("id")?.trim() || "";
  const result = await verifyOrcidLive(id);
  return NextResponse.json(result, { status: result.status === "invalid" ? 400 : 200 });
}
