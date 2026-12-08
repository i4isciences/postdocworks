"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { HELP_LINES, SERVICES } from "@/lib/d2p/config";
import { memberLink } from "@/lib/d2p/memberLink";
import { isFaculty, Me, MeContext, rpc } from "./data";
import { Eye, initials, Logo, timeAgo } from "./ui";
import { useSpeech } from "./speech";
import { askEyeweeHref } from "./eyeweeLinks";

const JUMPS = [
  ["Today", "/dashboard"], [SERVICES.matching.name, SERVICES.matching.href], [SERVICES.travel.name, SERVICES.travel.href],
  ["eyewee", SERVICES.eyewee.href], ["Gap check and Deck Studio", SERVICES.eyewee.href],
  ["My network", "/dashboard/network"], ["My profile and badges", "/dashboard/profile"], ["Plan and billing", "/dashboard/plan"], ["Settings", "/dashboard/settings"],
];

// Line icons for the phone's tab bar and search button, in the order of the tabs.
const TABS = ["today", "people", "travel", "eye", "me"] as const;
const ICONS = {
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM20 20l-4-4",
  today: "M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5",
  people: "M9 5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7zM3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.5a3 3 0 0 1 0 6M17.5 15c2.2.6 3.5 2.4 3.5 5",
  travel: "M21 3L10 14M21 3l-7 18l-4-7l-7-4z",
  eye: "M2.5 12S6 5.5 12 5.5S21.500 12 21.500 12S18 18.500 12 18.500S2.500 12 2.500 12zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z",
  me: "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM4.500 20c.8-3.8 3.800-5.500 7.500-5.500s6.700 1.700 7.500 5.500",
};
function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg className="ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}

export function Shell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState<"" | "bell" | "user">("");
  const router = useRouter();
  const pathname = usePathname();

  // a pop-up message closes by itself, so an old one never sits over the next screen
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  // only the newest answer is shown (an older refresh can arrive late)
  const asked = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const result = await rpc<Me>("d2p_me");
      if (mine !== asked.current) return;
      setMe(result); setLoadError("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load your dashboard.";
      if (message === "Sign in first.") router.replace("/signin");
      else if (message.startsWith("Accept the current")) router.replace("/accept");
      else setLoadError(message);
    }
  }, [router]);

  useEffect(() => {
    async function start() {
      const code = window.localStorage.getItem("d2p-ref");
      if (code) {
        await rpc("d2p_claim_referral", { code }).then(() => window.localStorage.removeItem("d2p-ref")).catch(() => undefined);
      }
      await refresh();
    }
    void start();
    const timer = setInterval(() => { void refresh(); }, 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPalette((open) => !open); }
      if (event.key === "Escape") { setPalette(false); setMenu(""); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!me) {
    return (
      <div className="app-loading">
        <Image src="/doc2postdoc.png" alt="Doc2Postdoc" width={96} height={80} priority />
        <p>{loadError || "Loading your dashboard…"}</p>
        {loadError && <button type="button" className="btn" onClick={() => void refresh()}>Try again</button>}
      </div>
    );
  }

  const unread = me.notifications.filter((item) => !item.read_at).length;
  const nav = (href: string, label: string, extra?: ReactNode) => (
    <Link href={href} className={pathname === href ? "nav-link on" : "nav-link"}><span>{label}</span>{extra !== undefined && <em>{extra}</em>}</Link>
  );

  function toggleTheme() {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    window.localStorage.setItem("d2p-theme", root.dataset.theme);
  }
  async function signOut() {
    const result = await fetch("/api/doc2postdoc/auth", { method: "DELETE" }).then((response) => response.json()).catch(() => ({})) as { next?: string };
    window.location.assign(result.next || "/signin");
  }

  return (
    <MeContext.Provider value={{ me, refresh, notice: setToast }}>
      <div className={`app${pathname === "/dashboard" ? " on-today" : ""}${pathname === SERVICES.eyewee.href ? " on-eyewee" : ""}`}>
        <aside className="sidebar">
          <Link href="/dashboard" className="logo"><Logo width={155} /></Link>
          <div className="eyewee-mark"><Image src="/eyewee-wordmark.svg" alt="eyewee" width={114} height={21} /></div>
          <nav aria-label="Dashboard">
            {nav("/dashboard", "Today")}
            <p className="nav-group">Services</p>
            {nav(SERVICES.matching.href, SERVICES.matching.name)}
            {nav(SERVICES.travel.href, SERVICES.travel.name)}
            {nav(SERVICES.eyewee.href, SERVICES.eyewee.name, isFaculty(me.profile) ? "Coming soon" : undefined)}
            <p className="nav-soon">More services coming soon</p>
            <p className="nav-group">You</p>
            {nav("/dashboard/network", "My network", me.network.total)}
            {nav("/dashboard/profile", "My profile and badges", `${me.percent}%`)}
            {isFaculty(me.profile) && nav("/dashboard/endorsements", "Endorsements")}
            <p className="nav-group">Account</p>
            {nav("/dashboard/plan", "Plan and billing")}
            {nav("/dashboard/settings", "Settings")}
          </nav>
          <p className="tagline">Where the next step has already been taken</p>
        </aside>

        <div className="main">
          <div className="topbar">
            {/* phone: the sidebar with the logo is hidden, so the top bar carries it */}
            <Link href="/dashboard" className="bar-logo"><Logo width={118} /></Link>
            <button type="button" className="search" aria-label="Search or jump to" onClick={() => setPalette(true)}><Icon name="search" /><span>Search or jump to…</span><kbd>Ctrl K</kbd></button>
            <div className="id-chip">
              <span className="id-chip-link" title={memberLink(me.profile.eyewee_id)}>{memberLink(me.profile.eyewee_id)}</span>
              <button type="button" onClick={() => navigator.clipboard.writeText(memberLink(me.profile.eyewee_id)).then(() => setToast("Link copied."))}>Copy</button>
              <Link href="/dashboard/profile#member-id">Public page: {me.profile.eyewee_public ? "On" : "Off"}</Link>
            </div>
            <button type="button" className="icon-btn" aria-label={`Notifications, ${unread} unread`} onClick={() => { setMenu(menu === "bell" ? "" : "bell"); if (unread) void rpc("d2p_read_notifications").then(refresh); }}><span aria-hidden="true">🔔</span>{unread > 0 && <i />}</button>
            <button type="button" className="icon-btn" aria-label="Switch light or dark mode" onClick={toggleTheme}><span aria-hidden="true">◐</span></button>
            <button type="button" className="user-btn" aria-label="Account menu" onClick={() => setMenu(menu === "user" ? "" : "user")}>{initials(me.profile.display_name)}</button>
            {menu === "bell" && (
              <div className="popover">
                {me.notifications.length === 0 && <p className="muted">Nothing yet.</p>}
                {me.notifications.map((item) => <Link key={item.id} href={item.href} onClick={() => setMenu("")}>{item.title}<span className="muted small">{timeAgo(item.created_at)}</span></Link>)}
              </div>
            )}
            {menu === "user" && (
              <div className="popover narrow">
                <p><strong>{me.profile.display_name || "Member"}</strong></p>
                <Link href="/dashboard/profile" onClick={() => setMenu("")}>My profile and badges</Link>
                <button type="button" onClick={signOut}>Log out</button>
              </div>
            )}
          </div>

          {/* phone: the member ID sits under the search box */}
          <button type="button" className="id-card" onClick={() => navigator.clipboard.writeText(memberLink(me.profile.eyewee_id)).then(() => setToast("Link copied."))}>
            <span>Your eyewee ID</span>{memberLink(me.profile.eyewee_id)}
          </button>

          <div className="columns">
            <main className="content">{children}</main>
            <RightRail me={me} />
          </div>
        </div>

        <nav className="bottombar" aria-label="Phone navigation">
          {[["Today", "/dashboard"], [SERVICES.matching.name, SERVICES.matching.href], [SERVICES.travel.name, SERVICES.travel.href], ["eyewee", SERVICES.eyewee.href], ["Me", "/dashboard/profile"]]
            .map(([label, href], index) => <Link key={href} href={href} className={pathname === href ? "on" : ""} aria-current={pathname === href ? "page" : undefined}><Icon name={TABS[index]} /><span>{label}</span></Link>)}
        </nav>

        {palette && <Palette onClose={() => setPalette(false)} />}
        {toast && <div className="toast" role="status">{toast}<button type="button" onClick={() => setToast("")} aria-label="Dismiss">×</button></div>}
      </div>
    </MeContext.Provider>
  );
}

function RightRail({ me }: { me: Me }) {
  const speech = useSpeech((text) => window.location.assign(askEyeweeHref(text)));
  const first = me.profile.display_name.split(" ")[0] || "there";
  const line = me.hero?.type === "session"
    ? `${me.hero.partner.name} replied. Want me to open the safety check and draft a thank-you?`
    : me.hero?.type === "invite" ? "A peer in your field is free to talk. Want to say hello?"
    : !me.profile.orcid_verified_at ? `Welcome, ${first}. Want me to help you link ORCID and set up your profile?`
    : "Ask me to find gaps or prepare a talk.";
  const waiting = me.requestsWaiting;
  const activity = [
    ...me.notifications.map((item) => ({ key: item.id, href: item.href, title: item.title, when: timeAgo(item.created_at) })),
  ];
  if (waiting) activity.splice(1, 0, { key: "requests", href: "/dashboard/network", title: `${waiting} connection request${waiting === 1 ? "" : "s"}`, when: "waiting" });
  return (
    <aside className="rail">
      <section className="panel rail-activity">
        <p className="eyebrow">Recent activity</p>
        {activity.length === 0 ? <p className="muted">Nothing yet. Your first steps will show here.</p>
          : <ul className="activity">{activity.slice(0, 3).map((item) => <li key={item.key}><Link href={item.href}>{item.title} <span className="muted">{item.when}</span></Link></li>)}</ul>}
      </section>
      {!isFaculty(me.profile) && <section className="panel center rail-eyewee">
        <p className="eyebrow">eyewee</p>
        <Eye size={104} />
        <p className="says">{line}</p>
        <button type="button" className="talk" disabled={!speech.supported} onPointerDown={speech.start} onPointerUp={speech.stop} onPointerLeave={speech.stop}
          onKeyDown={(event) => { if (event.key === " " && !event.repeat) speech.start(); }} onKeyUp={(event) => { if (event.key === " ") speech.stop(); }}>
          <span aria-hidden="true">🎙</span> {speech.listening ? "Listening…" : "Hold to talk"}
        </button>
        {speech.transcript && <p className="small">“{speech.transcript}”</p>}
        <p className="muted fine">{speech.supported ? "Hold the button and speak. Your words open in eyewee." : "Voice is not supported in this browser. Type to eyewee instead."}</p>
        {/* what eyewee does at its limit (eyewee lib/eyewee/limits.ts: 20 AI messages in any 24 hours) */}
        <p className="muted fine">eyewee allows 20 AI messages in any rolling 24 hours. At the limit it stops answering new ones and tells you when you can send again.</p>
      </section>}
      <section className="panel rail-help">
        <p className="eyebrow">Need help?</p>
        <p className="muted">On every chat. Report and Block are always one tap away.</p>
        <details className="help-lines"><summary>Help lines</summary><p className="muted">In an emergency call your local emergency number. {HELP_LINES}.</p></details>
      </section>
    </aside>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const results = JUMPS.filter(([label]) => label.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => { input.current?.focus(); }, []);
  const go = (href: string) => { onClose(); router.push(href); };
  return (
    <div className="backdrop" onClick={onClose}>
      <form className="palette" role="dialog" aria-modal="true" aria-label="Search or jump to" onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => { event.preventDefault(); if (results[0]) go(results[0][1]); }}>
        <input ref={input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search or jump to…" />
        {results.map(([label, href]) => <button type="button" key={label} onClick={() => go(href)}>{label}</button>)}
        {results.length === 0 && <p className="muted">No match.</p>}
      </form>
    </div>
  );
}
