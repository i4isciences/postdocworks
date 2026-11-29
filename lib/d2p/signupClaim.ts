import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

// Ties a sign-up form to the browser that sent it. The browser keeps a random value in an HTTP-only cookie and
// the form stores only its hash, so a form sent by someone else for the same address is not applied.
const NAME = "d2p_signup";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Called when a form is saved: returns the hash to store with it. */
export async function claimForBrowser(): Promise<string> {
  const jar = await cookies();
  const current = jar.get(NAME)?.value;
  const value = current && /^[a-f0-9]{64}$/.test(current) ? current : randomBytes(32).toString("hex");
  jar.set(NAME, value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 24 * 60 * 60 });
  return hash(value);
}

/** The hash for this browser, or "" if it never sent a form. */
export async function browserClaim(): Promise<string> {
  const value = (await cookies()).get(NAME)?.value;
  return value && /^[a-f0-9]{64}$/.test(value) ? hash(value) : "";
}
