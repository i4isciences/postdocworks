import { NextResponse } from "next/server";
import { createDoc2PostdocServerClient } from "../../../../lib/doc2postdoc/server";
import { confirmSignup } from "../../../../lib/doc2postdoc/verification";
import { rememberMember } from "@/lib/d2p/returning";
import { tooMany } from "@/lib/d2p/rateLimit";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const codePattern = /^\d{6,8}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { email?: unknown; token?: unknown };
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";

  if (!emailPattern.test(email)) return NextResponse.json({ error: "Enter the email address you registered with." }, { status: 400 });
  if (!codePattern.test(token)) return NextResponse.json({ error: "Enter the code exactly as shown in the email." }, { status: 400 });

  // a short code must not be open to guessing
  const limited = await tooMany(request, "code", 30, 900, { value: email, max: 8 });
  if (limited) return limited;

  const supabase = await createDoc2PostdocServerClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error || !data.user) {
    return NextResponse.json({ error: "That code is invalid or has expired. Request a new email and try again." }, { status: 400 });
  }

  await confirmSignup(data.user.id);
  await rememberMember();

  return NextResponse.json({ success: true });
}
