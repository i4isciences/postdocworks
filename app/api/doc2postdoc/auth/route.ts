import { NextResponse } from "next/server";
import { createDoc2PostdocServerClient } from "../../../../lib/doc2postdoc/server";
import { tooMany } from "@/lib/d2p/rateLimit";
import { sendAuthEmail } from "@/lib/d2p/authEmail";
import { rememberMember } from "@/lib/d2p/returning";
import { eyeweeUrl, mintSignOutToken, ssoConfigured } from "@/lib/eyewee/link";

export async function GET() {
  const supabase = await createDoc2PostdocServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ user: null }, { status: 401 });
  return NextResponse.json({ user: { id: user.id, email: user.email } });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { action?: unknown; email?: unknown; password?: unknown; displayName?: unknown };
  const knownActions = new Set(["signin", "setPassword", "magiclink", "forgot"]);
  const action = knownActions.has(body.action as string) ? (body.action as "signin" | "setPassword" | "magiclink" | "forgot") : "signin";
  const password = typeof body.password === "string" ? body.password : "";

  if (action === "setPassword") {
    if (password.length < 8) return NextResponse.json({ error: "Choose a password with at least 8 characters." }, { status: 400 });
    const supabase = await createDoc2PostdocServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Verify your email before setting a password." }, { status: 401 });
    const result = await supabase.auth.updateUser({ password });
    if (result.error) {
      const same = /different from the old/i.test(result.error.message);
      return NextResponse.json({ error: same ? "That is your current password. Choose a different one." : result.error.message }, { status: 400 });
    }
    // A new password ends any session left open on another device.
    await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
    return NextResponse.json({ success: true, user: result.data.user });
  }

  if (action === "forgot") {
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    const limitedReset = await tooMany(request, "reset", 10, 3600, { value: email, max: 5 });
    if (limitedReset) return limitedReset;
    const mail = await sendAuthEmail(email, "reset");
    // The same answer whether or not the address has an account.
    if (!mail.ok && mail.reason !== "no_account") return NextResponse.json({ error: "We could not send the email. Please try again in a few minutes." }, { status: 503 });
    return NextResponse.json({ success: true });
  }

  if (action === "magiclink") {
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    const limitedLink = await tooMany(request, "email-link", 10, 3600, { value: email, max: 5 });
    if (limitedLink) return limitedLink;
    // This never creates an account without a sign-up form: the database refuses it.
    const mail = await sendAuthEmail(email, "signin", displayName.slice(0, 160));
    if (!mail.ok) {
      return mail.reason === "no_account"
        ? NextResponse.json({ error: "We could not send a sign-in link. If you are new to Doc2Postdoc, please sign up first." }, { status: 400 })
        : NextResponse.json({ error: "We could not send the email. Please try again in a few minutes." }, { status: 503 });
    }
    return NextResponse.json({ success: true });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || password.length < 8) return NextResponse.json({ error: "Enter a valid email and a password with at least 8 characters." }, { status: 400 });
  const limited = await tooMany(request, "password", 30, 900, { value: email, max: 10 });
  if (limited) return limited;
  const supabase = await createDoc2PostdocServerClient();
  const result = await supabase.auth.signInWithPassword({ email, password });
  if (result.error) {
    const message = /invalid login/i.test(result.error.message) ? "That email and password do not match. If you never set a password, or forgot it, use “Forgot password?”."
      : /not confirmed/i.test(result.error.message) ? "Your email is not confirmed yet. Use “Email me a sign-in link instead”."
      : result.error.message;
    return NextResponse.json({ error: message }, { status: 401 });
  }
  await rememberMember();
  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const supabase = await createDoc2PostdocServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  // this device only: logging out on a laptop leaves the phone signed in
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return NextResponse.json({ error: "Unable to sign out." }, { status: 500 });
  // one login for both apps, so one log-out: the browser passes by eyewee to end the session there too
  const next = user?.email && ssoConfigured() ? `${eyeweeUrl()}/api/auth/d2p/signout?token=${encodeURIComponent(mintSignOutToken(user.email))}` : undefined;
  return NextResponse.json({ success: true, next });
}