import "server-only";
import { Resend } from "resend";

// Every Doc2Postdoc email is sent through Resend from the same sender, with a Reply-To (fix list, item 11).
// RESEND_FROM_EMAIL is deliberately no longer read: older settings still carry the old product name.
export const emailFrom = () => process.env.D2P_EMAIL_FROM || "Doc2Postdoc <hello@doc2postdoc.com>";
export const emailReplyTo = () => process.env.D2P_EMAIL_REPLY_TO || "hello@doc2postdoc.com";
/** Links in emails go to doc2postdoc.org. D2P_APP_URL overrides it for preview and local testing. */
export const appUrl = () => (process.env.D2P_APP_URL || "https://doc2postdoc.org").replace(/\/+$/, "");

export async function sendEmail(message: { to: string; subject: string; text: string; html?: string; replyTo?: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const { error } = await new Resend(key).emails.send({
    from: emailFrom(), to: message.to, replyTo: message.replyTo ?? emailReplyTo(), subject: message.subject, text: message.text,
    ...(message.html ? { html: message.html } : {}),
  });
  if (error) console.error("Email was not sent:", error.name, error.message);
  return !error;
}
