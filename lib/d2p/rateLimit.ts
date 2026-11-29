import "server-only";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { adminClient } from "./admin";

// Limits for the forms anyone can post to. The count lives in the database so every server instance shares it.
// If the database cannot be asked, a count in this instance's memory still applies. Keys are hashed: no email
// or network address is stored.
const memory = new Map<string, number[]>();

function memoryHit(key: string, max: number, seconds: number): boolean {
  const now = Date.now();
  const recent = (memory.get(key) ?? []).filter((at) => now - at < seconds * 1000);
  if (recent.length >= max) { memory.set(key, recent); return false; }
  if (memory.size > 5000) memory.clear();
  memory.set(key, [...recent, now]);
  return true;
}

/** The caller's network address as the hosting platform reports it. */
export const clientAddress = (request: Request) =>
  request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

async function hit(key: string, max: number, seconds: number): Promise<boolean> {
  const hashed = createHash("sha256").update(key).digest("hex");
  const admin = adminClient();
  if (admin) {
    const { data, error } = await admin.rpc("d2p_rate_hit", { bucket: hashed, max_hits: max, window_seconds: seconds });
    if (!error) return data === true;
  }
  return memoryHit(hashed, max, seconds);
}

/** Returns a 429 response when the caller (or the thing being acted on) has had too many tries, else null. */
export async function tooMany(request: Request, scope: string, perAddress: number, seconds: number, subject?: { value: string; max: number }) {
  const allowed = (await hit(`${scope}:ip:${clientAddress(request)}`, perAddress, seconds))
    && (!subject || (await hit(`${scope}:for:${subject.value.toLowerCase()}`, subject.max, seconds)));
  return allowed ? null : NextResponse.json({ error: "Too many attempts. Please wait a while and try again." }, { status: 429, headers: { "Retry-After": String(seconds) } });
}
