import "server-only";

import { createHmac } from "node:crypto";

// Account link with eyewee (a separate app). A signed-in member approves on /connect/eyewee and
// is sent back to eyewee with a short-lived signed token. eyewee never sees a Doc2Postdoc
// password or session. The `state` value was created by the member's own eyewee browser, so a
// token made by someone else cannot be used to link their account into this member's eyewee.
const TOKEN_TTL_SECONDS = 300;
export const STATE_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;

/** The older variable name is still read so existing deployments keep working. */
const secret = () => process.env.DOC2POSTDOC_LINK_SECRET || process.env.EYEWEE_POSTDOCWORKS_LINK_SECRET || "";

export function eyeweeUrl(): string {
  return (process.env.EYEWEE_APP_URL || "").replace(/\/+$/, "");
}

export function linkConfigured(): boolean {
  return Boolean(eyeweeUrl() && secret());
}

/** One login for both apps. Off until EYEWEE_SSO=on (turn it on only after both apps with this code are deployed). */
export const ssoConfigured = () => process.env.EYEWEE_SSO === "on" && linkConfigured();

function signed(data: Record<string, unknown>, seconds: number): string {
  if (!secret()) throw new Error("DOC2POSTDOC_LINK_SECRET is not set.");
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })).toString("base64url");
  return `${payload}.${createHmac("sha256", secret()).update(payload).digest("base64url")}`;
}
/** Tells eyewee who is signed in here: one minute, and only for the browser that holds `state`. */
export const mintSsoToken = (email: string, state: string) => signed({ aud: "eyewee-sso", email: email.toLowerCase(), state }, 60);
/** Lets a log-out here end the same person's eyewee session. */
export const mintSignOutToken = (email: string) => signed({ aud: "eyewee-signout", email: email.toLowerCase() }, 60);

export function mintLinkToken(userId: string, state: string): string {
  if (!secret()) throw new Error("DOC2POSTDOC_LINK_SECRET is not set.");
  const payload = Buffer.from(JSON.stringify({ aud: "eyewee-link", userId, state, exp: Date.now() + TOKEN_TTL_SECONDS * 1000 })).toString("base64url");
  return `${payload}.${createHmac("sha256", secret()).update(payload).digest("base64url")}`;
}
