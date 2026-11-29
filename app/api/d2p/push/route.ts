import { NextResponse } from "next/server";
import { requireAcceptedMember } from "@/lib/d2p/member";
import { allowedPushEndpoint, pushPublicKey } from "@/lib/d2p/push";
import { tooMany } from "@/lib/d2p/rateLimit";

// Turning push notifications on and off for this browser. The proxy refuses requests from other sites.
export async function GET() {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  return NextResponse.json({ publicKey: pushPublicKey() });
}

export async function POST(request: Request) {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  const limited = await tooMany(request, "push", 30, 3600, { value: member.user.id, max: 20 });
  if (limited) return limited;
  const body = (await request.json().catch(() => ({}))) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  if (!allowedPushEndpoint(endpoint)) return NextResponse.json({ error: "This browser's notification service is not supported." }, { status: 400 });
  const { error } = await member.supabase.rpc("d2p_push_save", { address: endpoint, key: String(body.keys?.p256dh ?? ""), secret: String(body.keys?.auth ?? "") });
  if (error) return NextResponse.json({ error: error.message.startsWith("D2P: ") ? error.message.slice(5) : "Notifications could not be turned on." }, { status: 400 });
  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  const body = (await request.json().catch(() => ({}))) as { endpoint?: unknown };
  const { error } = await member.supabase.rpc("d2p_push_remove", { address: String(body.endpoint ?? "") });
  if (error) return NextResponse.json({ error: "Notifications could not be turned off." }, { status: 400 });
  return NextResponse.json({ success: true });
}
