// The sign-in cookie (Ranjit, November 30, 2026): page scripts cannot read it (HttpOnly), it is sent over https
// only (Secure) and not with other sites' requests (SameSite=Lax), and a sign-in lasts at most 30 days.
//
// @supabase/ssr always asks for 400 days, and rewrites the cookie each time the sign-in is renewed, so the limit is
// applied here, where the cookie is written. The 30 days count from the sign-in itself: the access token carries the
// time of sign-in ("amr"), and Supabase keeps that time through renewals. The server also ignores an older session.
// Used by lib/doc2postdoc/server.ts and proxy.ts, the only two places that read or write this cookie.

export const SESSION_MAX_SECONDS = 30 * 24 * 60 * 60;

type Cookie = { name: string; value: string };
// the session itself, whole or in numbered parts
const SESSION_PART = /^(sb-.+-auth-token)(?:\.(\d+))?$/;

const fromBase64Url = (text: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=")), (c) => c.charCodeAt(0)));

/** When this sign-in happened, in seconds since 1970. Null if the cookies don't say. */
export function signedInAt(cookies: Cookie[]): number | null {
  const parts = cookies
    .map((cookie) => ({ cookie, match: SESSION_PART.exec(cookie.name) }))
    .filter((item) => item.match && item.cookie.value)
    .sort((a, b) => Number(a.match![2] ?? -1) - Number(b.match![2] ?? -1));
  if (!parts.length) return null;
  try {
    const joined = parts.map((item) => item.cookie.value).join("");
    const text = joined.startsWith("base64-") ? fromBase64Url(joined.slice("base64-".length)) : joined;
    const token = (JSON.parse(text) as { access_token?: string }).access_token ?? "";
    const claims = JSON.parse(fromBase64Url(token.split(".")[1] ?? "")) as { amr?: { timestamp?: unknown }[] };
    const times = (claims.amr ?? []).map((entry) => entry.timestamp).filter((time): time is number => typeof time === "number" && time > 0);
    return times.length ? Math.min(...times) : null;
  } catch {
    return null;
  }
}

const secondsLeft = (cookies: Cookie[], now: number) => {
  const start = signedInAt(cookies);
  return start === null ? SESSION_MAX_SECONDS : Math.min(SESSION_MAX_SECONDS, start + SESSION_MAX_SECONDS - Math.floor(now / 1000));
};

/** What the server may read: a session older than 30 days is left out, so every check sees a signed-out visitor. */
export function liveCookies<T extends Cookie>(cookies: T[], now = Date.now()): T[] {
  return secondsLeft(cookies, now) > 0 ? cookies : cookies.filter((cookie) => !SESSION_PART.test(cookie.name));
}

/** The names of session cookies the browser still holds from a sign-in older than 30 days: remove them. */
export function expiredCookieNames(cookies: Cookie[], now = Date.now()): string[] {
  const live = new Set(liveCookies(cookies, now).map((cookie) => cookie.name));
  return cookies.filter((cookie) => !live.has(cookie.name)).map((cookie) => cookie.name);
}

/**
 * Options for writing the cookies Supabase asks to set. `current` is what the browser sent, so a renewal that
 * rewrites only some parts is still dated correctly. A removal (maxAge 0) stays a removal.
 */
export function sessionCookieWrites<O extends { maxAge?: number }>(toSet: (Cookie & { options: O })[], current: Cookie[], now = Date.now()) {
  const after = new Map(current.map((cookie) => [cookie.name, cookie.value]));
  for (const cookie of toSet) after.set(cookie.name, cookie.value);
  const left = Math.max(0, secondsLeft([...after].map(([name, value]) => ({ name, value })), now));
  return toSet.map(({ name, value, options }) => ({
    name,
    value,
    options: {
      ...options,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      maxAge: options.maxAge === 0 ? 0 : left,
    },
  }));
}
