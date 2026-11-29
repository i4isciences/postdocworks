import "server-only";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";

// Browser push for "A peer in your field is free to talk" and "someone accepted". Switched on by setting
// VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (make a pair once with: npx web-push generate-vapid-keys).
// Until then nothing is sent by push and email is used instead.

export const pushPublicKey = () => (process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY || "" : "");

// The same rule as d2p_push_endpoint_ok in the database, checked again before the server calls the address.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+)\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];

export function allowedPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

/** True when at least one of the member's browsers accepted the message. Never includes names or details. */
export async function sendPush(admin: SupabaseClient, memberId: string, message: { title: string; body: string }): Promise<boolean> {
  const publicKey = pushPublicKey();
  if (!publicKey) return false;
  const { data } = await admin.from("d2p_push_subscriptions").select("endpoint, p256dh, auth").eq("member_id", memberId);
  const results = await Promise.all((data ?? []).filter((row) => allowedPushEndpoint(row.endpoint)).map(async (row) => {
    try {
      await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(message), {
        vapidDetails: { subject: process.env.VAPID_SUBJECT || "mailto:hello@doc2postdoc.com", publicKey, privateKey: process.env.VAPID_PRIVATE_KEY as string },
        TTL: 2 * 60 * 60, // a hello is only open for two hours
        timeout: 8000,
      });
      return true;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      // the browser no longer exists
      if (status === 404 || status === 410) await admin.from("d2p_push_subscriptions").delete().eq("endpoint", row.endpoint);
      else console.error("Push was not sent", status ?? "no response");
      return false;
    }
  }));
  return results.some(Boolean);
}
