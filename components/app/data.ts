"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export type Card = {
  id: string; name: string; stage: string; field: string; institution: string; languages: string;
  verified: boolean; badges: string[]; shared: string[]; trips: number;
};
export type Profile = {
  id: string; display_name: string; stage_code: string; pillar: string; thesis_topic: string; focus_keywords: string[];
  institution: string; department: string; city: string; state_province: string; country: string; continent: string; usa_region: string;
  languages: string; hobbies: string; academic_memberships: string; social_memberships: string; marital_status: string; dietary: string;
  say_hello_opt_in: boolean; broadcast_opt_in: boolean; orcid_id: string; orcid_verified_at: string | null; pubmed_id: string;
  plan: "free" | "member"; eyewee_id: string; eyewee_public: boolean; eyewee_public_badges?: string[]; referral_code: string; platform_proven_until: string | null;
  role: "phd_student" | "postdoc" | "faculty" | "industry"; signup_completed_at: string | null; no_publication: boolean; thesis_link: string; conference_link: string;
  pubmed_verified_at: string | null; linkedin_url: string; scholar_url: string; researchgate_url: string; faculty_endorsed_at: string | null;
};
/** The Verified rule: publication record + professional profile. "pending" is a typed ORCID iD without ORCID sign-in. */
export type MemberStatus = "verified" | "pending" | "unverified";
export const isFaculty = (profile: Pick<Profile, "role" | "stage_code">) => profile.role === "faculty" || profile.stage_code === "faculty";
export { memberLabel } from "@/lib/d2p/labels";
export type Hero =
  | { type: "session"; sessionId: string; iAsked: boolean; partner: Card }
  | { type: "invite" }
  | null;
export type Me = {
  profile: Profile;
  status: MemberStatus;
  contact: { email: string; phone: string; note: string };
  checklist: Record<string, boolean>;
  percent: number;
  badges: string[];
  institutional: boolean;
  points90: number;
  pointsLog: { kind: string; points: number; at: string }[];
  eyeweePoints: number;
  usage: number;
  sessionsMonth: number;
  network: { peers: number; mentors: number; faculty: number; total: number };
  requestsWaiting: number;
  notifications: { id: string; title: string; href: string; read_at: string | null; created_at: string }[];
  hero: Hero;
  trip: { id: string; step: number; status: string; airport: string; arrival: string | null; who: string } | null;
  open: { matching: boolean; landra: boolean };
};

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data as T;
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const result = await parse<{ data: T }>(await fetch("/api/d2p/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fn, args }) }));
  return result.data;
}

export async function post<T>(url: string, body: unknown = {}): Promise<T> {
  return parse<T>(await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

export const MeContext = createContext<{ me: Me; refresh: () => Promise<void>; notice: (text: string) => void } | null>(null);
export function useMe() {
  const value = useContext(MeContext);
  if (!value) throw new Error("useMe must be used inside the dashboard.");
  return value;
}

/** Loads one database view, refreshes it on an interval, and runs actions with error reporting. */
export function useView<T>(fn: string, everyMs = 0) {
  const { refresh, notice } = useMe();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // A slow, older refresh must never overwrite what a newer one already showed (for example, just after an action).
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const result = await rpc<T>(fn);
      if (mine !== asked.current) return;
      setData(result); setError("");
    } catch (loadError) { if (mine === asked.current) setError(loadError instanceof Error ? loadError.message : "Unable to load."); }
  }, [fn]);

  // Live screens: refresh often while the tab is in view, not at all while it is hidden, and at once on return.
  // A tick is skipped while the one before it is still waiting, so a slow connection never piles requests up.
  useEffect(() => {
    const first = setTimeout(() => { void load(); }, 0);
    if (!everyMs) return () => clearTimeout(first);
    let waiting = false;
    const tick = () => {
      if (waiting || document.visibilityState === "hidden") return;
      waiting = true;
      void load().finally(() => { waiting = false; });
    };
    const timer = setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    return () => { clearTimeout(first); clearInterval(timer); document.removeEventListener("visibilitychange", tick); window.removeEventListener("online", tick); };
  }, [load, everyMs]);

  const act = useCallback(async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await action();
      await Promise.all([load(), refresh()]);
      if (success) notice(success);
      return true;
    } catch (actionError) {
      notice(actionError instanceof Error ? actionError.message : "Something went wrong.");
      return false;
    } finally { setBusy(false); }
  }, [load, refresh, notice]);

  return { data, error, busy, act, load };
}
