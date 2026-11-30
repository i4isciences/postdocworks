import { NextResponse } from "next/server";
import { requireAcceptedMember } from "@/lib/d2p/member";
import { eyeweeUrl, linkConfigured, mintLinkToken, STATE_PATTERN } from "@/lib/eyewee/link";

// The consent form on /connect/eyewee posts here. Only a same-site POST can create a token.
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) {
    return NextResponse.json({ error: "This request did not come from Doc2Postdoc." }, { status: 403 });
  }
  const form = await request.formData();
  const choice = form.get("choice") === "connect" ? "connect" : "not_now";
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  const { data: profile } = await member.supabase.from("doc2postdoc_profiles").select("role, stage_code").eq("id", member.user.id).single();
  if (!profile) return NextResponse.json({ error: "Please try again in a moment." }, { status: 503 });
  if (profile.role === "faculty" || profile.stage_code === "faculty") return NextResponse.json({ error: "Coming soon: eyewee is not on for faculty accounts yet." }, { status: 403 });

  // Off until Ranjit writes "go" (the database refuses it too).
  if (choice === "connect" && (await member.supabase.rpc("d2p_eyewee_connect_open")).data !== true) {
    return NextResponse.json({ error: "Connecting to eyewee is not on yet." }, { status: 403 });
  }

  // "Store the choice with a date." Nothing is sent to eyewee unless the latest choice is Connect.
  const saved = await member.supabase.rpc("d2p_eyewee_choose", { choice });
  if (saved.error) return NextResponse.json({ error: "Your choice could not be saved. Please try again." }, { status: 503 });
  if (choice === "not_now") return NextResponse.redirect(new URL("/dashboard/eyewee", origin), 303);

  if (!linkConfigured()) return NextResponse.json({ error: "The eyewee connection is not set up yet." }, { status: 503 });
  const state = String(form.get("state") || "");
  if (!STATE_PATTERN.test(state)) return NextResponse.json({ error: "Start the connection again from eyewee." }, { status: 400 });
  const callback = new URL("/api/doc2postdoc/callback", eyeweeUrl());
  callback.searchParams.set("token", mintLinkToken(member.user.id, state));
  const response = NextResponse.redirect(callback, 303);
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
