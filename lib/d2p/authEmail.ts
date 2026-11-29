import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { adminClient } from "./admin";
import { appUrl, sendEmail } from "./email";

// Sign-up and sign-in emails. Supabase only creates the one-time link and code (generateLink sends nothing);
// this server sends them through Resend. No Supabase email setting, template or hook is involved.
// Callers must apply their own rate limit first: Supabase's email limits do not cover this path.

export type AuthEmailResult = { ok: true } | { ok: false; reason: "no_account" | "not_configured" | "not_sent" };

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * "signin" also covers a first sign-up: a new address gets an account only if the database finds a sign-up form
 * for it; otherwise it refuses. "reset" never creates an account.
 */
export async function sendAuthEmail(email: string, purpose: "signin" | "reset", displayName = ""): Promise<AuthEmailResult> {
  const admin = adminClient();
  if (!admin || !process.env.RESEND_API_KEY) {
    console.error("Sign-in email is not configured: SUPABASE_SECRET_KEY and RESEND_API_KEY are both needed.");
    return { ok: false, reason: "not_configured" };
  }
  const { data, error } = await admin.auth.admin.generateLink(purpose === "reset"
    ? { type: "recovery", email }
    : { type: "magiclink", email, options: { data: displayName ? { display_name: displayName } : undefined } });
  const properties = data?.properties;
  if (error || !properties?.hashed_token || !properties.email_otp) {
    if (error && (error.code === "user_not_found" || /database error|sign-up form|signups? not allowed|user.*not found/i.test(error.message))) return { ok: false, reason: "no_account" };
    console.error("Could not create a sign-in link:", error?.message ?? "empty answer");
    return { ok: false, reason: "not_sent" };
  }

  // A first confirmation (also when it is sent again) goes on to set a password; a member goes to the dashboard.
  const kind = purpose === "reset" ? "reset" : properties.verification_type === "signup" || !data.user?.email_confirmed_at ? "signup" : "signin";
  const page = { reset: "/reset-password", signup: "/verify-credential", signin: "/dashboard" }[kind];
  const wording = {
    reset: { file: "reset_password.html", subject: "Reset your Doc2Postdoc password", line: "Choose a new password for your Doc2Postdoc account" },
    signup: { file: "confirm_signup.html", subject: "Confirm your email for Doc2Postdoc", line: "Confirm your email to finish creating your Doc2Postdoc account" },
    signin: { file: "magic_link.html", subject: "Your Doc2Postdoc sign-in link", line: "Sign in to Doc2Postdoc" },
  }[kind];
  // The link always points at our own configured address, never at whatever host the request named.
  const link = `${appUrl()}/auth/confirm?token_hash=${encodeURIComponent(properties.hashed_token)}&next=${encodeURIComponent(`${appUrl()}${page}?kind=doc2postdoc`)}`;
  const html = readFileSync(path.join(process.cwd(), "supabase", "templates", wording.file), "utf8")
    .replaceAll("{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&next={{ .RedirectTo }}", escapeHtml(link))
    .replaceAll("{{ .Token }}", escapeHtml(properties.email_otp));
  const sent = await sendEmail({
    to: email,
    subject: wording.subject,
    html,
    text: `${wording.line}: ${link}\n\nOr enter this code: ${properties.email_otp}`,
  }).catch((problem) => { console.error("Sign-in email failed", problem); return false; });
  return sent ? { ok: true } : { ok: false, reason: "not_sent" };
}
