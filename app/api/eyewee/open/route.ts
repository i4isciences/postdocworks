import { NextResponse, type NextRequest } from "next/server";
import { eyeweeUrl, ssoConfigured } from "@/lib/eyewee/link";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";

// Every link from the dashboard into eyewee goes through here, so eyewee's address lives in one
// server setting. Only these destinations are possible. eyewee applies its own sign-in, consent
// and usage limits.
const DESTINATIONS: Record<string, string> = {
  chat: "/home",
  leverage: "/leverage",
  documents: "/document-search",
  reminders: "/reminders",
  connect: "/api/doc2postdoc/connect",
};

export async function GET(request: NextRequest) {
  const base = eyeweeUrl();
  if (!base) return NextResponse.redirect(new URL("/dashboard/eyewee", request.url));
  // eyewee AI messages are off for faculty (fix list, item 15). eyewee checks this again itself.
  const { supabase, user } = await requireDoc2PostdocUser();
  if (user) {
    const { data: profile } = await supabase.from("doc2postdoc_profiles").select("role, stage_code").eq("id", user.id).single();
    if (profile?.role === "faculty" || profile?.stage_code === "faculty") return NextResponse.redirect(new URL("/dashboard/eyewee", request.url));
  }
  const to = request.nextUrl.searchParams.get("to") || "chat";
  const target = new URL(Object.hasOwn(DESTINATIONS, to) ? DESTINATIONS[to] : DESTINATIONS.chat, base);
  // eyewee puts the question in its message box; the member presses send there.
  const prompt = request.nextUrl.searchParams.get("prompt")?.trim().slice(0, 500);
  if (prompt && target.pathname === "/home") target.searchParams.set("prompt", prompt);
  // signed in here means signed in there: eyewee collects the sign-in on the way to the page
  if (user && ssoConfigured()) {
    const start = new URL("/api/auth/d2p/start", base);
    start.searchParams.set("next", target.pathname + target.search);
    return NextResponse.redirect(start);
  }
  return NextResponse.redirect(target);
}
