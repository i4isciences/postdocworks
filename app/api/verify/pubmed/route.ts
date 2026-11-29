import { tooMany } from "@/lib/d2p/rateLimit";
import { NextResponse } from "next/server";
import { pubmedAuthorCheck, verifyPubmedLive } from "../../../../lib/credentials/liveVerify";

export async function GET(request: Request) {
  const limited = await tooMany(request, "lookup", 60, 600);
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  const pmid = params.get("pmid")?.trim() || "";
  const name = params.get("name")?.trim().slice(0, 160) || "";
  const result = await verifyPubmedLive(pmid);
  const authorMatch = result.status === "valid" && name ? await pubmedAuthorCheck(pmid, name) : undefined;
  return NextResponse.json({ ...result, authorMatch }, { status: result.status === "invalid" ? 400 : 200 });
}
