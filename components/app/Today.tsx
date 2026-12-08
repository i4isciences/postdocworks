"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { AIRPORT_NAMES, SAY_HELLO, SERVICES } from "@/lib/d2p/config";
import { isFaculty, memberLabel, rpc, useMe } from "./data";
import { askEyeweeHref } from "./eyeweeLinks";
import { dayLabel } from "./ui";

// The first two are eyewee questions; finding who is free is Peerhello's job.
const PROMPTS = [
  ["Find gaps in my field", askEyeweeHref("Find gaps in my field")],
  ["Rehearse my talk", askEyeweeHref("Help me rehearse my talk")],
  ["Who is free this week?", SERVICES.matching.href],
];

const TRAVELLERS: Record<string, string> = { myself: "you", family: "your family", family_children: "your family", parents: "your parents" };

const subscribe = () => () => undefined;
function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

// "Trip · Match · Pickup · Done": what the member is filling in at each of the ten steps.
const TRIP_STEPS = ["Trip", "Needs", "Agreement", "Pickup", "Request", "Offers", "Choose", "Safety check", "Pickup day", "Done"];
const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function Today() {
  const { me, notice } = useMe();
  const [ask, setAsk] = useState("");
  const [skipped, setSkipped] = useState(false);
  const [why, setWhy] = useState(false);
  const [papers, setPapers] = useState(0);
  const hello = useSyncExternalStore(subscribe, greeting, () => "Hello");
  // eyewee AI messages are off for faculty until Ran decides (fix list, item 15)
  const faculty = isFaculty(me.profile);
  const linked = Boolean(me.profile.orcid_id || me.profile.pubmed_id);
  const first = me.profile.display_name.split(" ")[0] || "there";
  const isNew = !linked && !me.hero;
  const showWelcome = isNew && !skipped;
  const left = Object.values(me.checklist).filter((done) => !done).length;
  const started = me.network.total > 0;
  // The greeting chip is the member's own view. What other people see is memberLabel() (fix list, item 10).
  const verifiedTone = Boolean(me.profile.orcid_verified_at) || me.status === "verified";
  const chip = me.profile.orcid_verified_at ? "✓ ORCID-verified" : me.status === "verified" ? `✓ ${memberLabel(true)}` : "Not yet verified";

  useEffect(() => {
    if (faculty) return;
    let live = true;
    fetch("/api/d2p/found").then((response) => (response.ok ? response.json() : null))
      .then((data: { papers?: number } | null) => { if (live && data?.papers) setPapers(data.papers); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [faculty]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ask.trim()) window.location.assign(askEyeweeHref(ask));
  }

  const helloCard = (
    <Link href={started ? SERVICES.matching.href : "/dashboard/network"} className="panel link-card">
      <strong>{SAY_HELLO}</strong>
      <span className="muted">Your first accepted connection unlocks it. Invite a peer or a mentor to begin.</span>
    </Link>
  );
  const airport = me.trip ? AIRPORT_NAMES[me.trip.airport] ?? me.trip.airport : "";
  const tripCard = !me.open.landra ? (
    <Link href={SERVICES.travel.href} className="panel link-card">
      <strong>{SERVICES.travel.name}</strong>
      <span className="muted">Opening soon.</span>
    </Link>
  ) : me.trip ? (
    <Link href={SERVICES.travel.href} className="panel link-card">
      <strong>{SERVICES.travel.name} · step {me.trip.step} of 10</strong>
      <span className="muted">{TRIP_STEPS[me.trip.step - 1] ?? "Trip"} form for {TRAVELLERS[me.trip.who] ?? "your trip"}{me.trip.arrival ? ` arriving ${dayLabel(me.trip.arrival)}` : ""}{airport ? ` (${airport})` : ""}.</span>
    </Link>
  ) : (
    <Link href={SERVICES.travel.href} className="panel link-card">
      <strong>{SERVICES.travel.name}</strong>
      <span className="muted">Parents coming from abroad? Start a trip when you are ready.</span>
    </Link>
  );
  const foundCard = !faculty && (
    <a href={askEyeweeHref("Find gaps in my field")} className="panel link-card">
      <strong>{papers ? "eyewee found something" : "eyewee can look for gaps"}</strong>
      <span className="muted">{papers ? `${NUMBERS[papers] ?? papers} new paper${papers === 1 ? "" : "s"} in your field since last week. Open Gap Finder?` : "Check a finding against PubMed and public datasets. Open Gap Finder?"}</span>
    </a>
  );

  return (
    <>
      <header className="greet">
        <h1>{hello}, {first} <span className={verifiedTone ? "chip chip-green" : "chip chip-grey"}>{chip}</span></h1>
        <p className="muted">{isNew ? "Two quick steps to get started." : me.hero ? "You have one thing that needs you today." : "Nothing needs you right now."}</p>
      </header>

      {!faculty && (
        <div className="ask">
          <form className="ask-bar" onSubmit={submit}>
            <input value={ask} onChange={(event) => setAsk(event.target.value)} placeholder="Ask eyewee: find gaps, draft a letter, prepare a talk…" aria-label="Ask eyewee" />
            <button type="submit" className="btn">Ask eyewee</button>
          </form>
          <p className="prompts">{PROMPTS.map(([label, href]) => <a key={label} href={href}>{label}</a>)}</p>
        </div>
      )}

      {showWelcome && (
        <section className="hero">
          <p className="eyebrow gold">Welcome · Step 1 of 2 · Takes a minute</p>
          <h2>Link your ORCID to start your profile</h2>
          <p>Linking ORCID shows your ORCID iD on your profile. No ORCID? Add a PubMed ID, or your name and workplace. Those members show as Unverified until checked.</p>
          <p className="actions">
            <Link className="btn" href="/dashboard/profile#identity">Link ORCID</Link>
            <Link className="btn ghost" href="/dashboard/profile#identity">Use PubMed ID</Link>
            <button type="button" className="btn ghost" onClick={() => setSkipped(true)}>Skip for now</button>
          </p>
        </section>
      )}

      {me.hero?.type === "session" && (
        <section className="hero">
          <p className="eyebrow gold">Do this first · A person replied</p>
          <h2>{me.hero.iAsked ? `${me.hero.partner.name} accepted your ${SAY_HELLO}` : `You accepted a hello from ${me.hero.partner.name}`}</h2>
          <p>A peer in your field is free to talk. Next: a short safety check for both of you, then you can swap details.</p>
          <p className="hero-tips">Never pay in advance, meet in public first, tell someone.</p>
          <button type="button" className="why" onClick={() => setWhy(!why)} aria-expanded={why}>▸ Why this is first: someone is ready to talk</button>
          {why && <p className="small">A person waiting for you always comes before trip steps and eyewee suggestions.</p>}
          <p className="actions">
            <Link className="btn" href={SERVICES.matching.href}>Start safety check</Link>
            <button type="button" className="btn ghost" onClick={() => { const id = me.hero?.type === "session" ? me.hero.sessionId : "";
              rpc("d2p_session_action", { session: id, action: "thanks" }).then(() => notice("Thanks sent.")).catch((error: Error) => notice(error.message)); }}>Say thanks</button>
            <Link className="btn ghost wide-only" href="/dashboard/network">See their profile</Link>
          </p>
        </section>
      )}
      {me.hero?.type === "invite" && (
        <section className="hero">
          <p className="eyebrow gold">Do this first · Someone says hello</p>
          <h2>A peer in your field is free to talk</h2>
          <p>Say yes, or ignore it. “Not now” costs nothing.</p>
          <p className="actions"><Link className="btn" href={SERVICES.matching.href}>See who it is</Link></p>
        </section>
      )}

      <div className="two">
        {started ? <>{tripCard}{foundCard}</> : <>{helloCard}{tripCard}</>}
      </div>

      <div className="stats">
        <Stat label="Profile" value={`${me.percent}%`} share={me.percent / 100} note={!linked ? "Link ORCID to continue" : left ? `${count(left, "field")} left` : "Complete"} href="/dashboard/profile" />
        <Stat label="Platform-Proven" value={`${me.points90} of 100`} share={me.points90 / 100} note={isNew ? "Points in the last 90 days" : "Points, last 90 days"} href="/dashboard/profile#badges" />
        <Stat label={SAY_HELLO} value={String(me.sessionsMonth)} share={me.sessionsMonth / 6} note="sessions this month" href={SERVICES.matching.href} />
        {!faculty && <Stat label="eyewee points" value={`${me.eyeweePoints} of 10`} share={me.eyeweePoints / 10} note="most you can earn here" href={SERVICES.eyewee.href} />}
      </div>

      <div className="plan-strip">
        <p><strong>Plan: {me.profile.plan === "member" ? "Member" : "Free"}</strong> <span className="muted">· free to join, match, ring and use eyewee within a limit</span></p>
        <Link href="/dashboard/plan">Member plan · $5 a month, opens later. No payment is taken during testing.</Link>
      </div>

      <div className="services">
        <Link href={SERVICES.matching.href} className="service purple">
          <strong>{SERVICES.matching.name}</strong>
          {started ? <><span>{count(me.network.peers, "peer")} · {count(me.network.mentors, "mentor")} · {me.network.faculty} faculty</span><span className="muted">Accepted connections ring first. The wider ring opens when 3 are free in your field.</span></> : <span>Find peers by field and place.</span>}
          <em>Open {SERVICES.matching.name} →</em>
        </Link>
        <Link href={SERVICES.travel.href} className="service orange">
          <strong>{SERVICES.travel.name}</strong>
          {me.trip && me.open.landra ? <><span>Trip · Match · Pickup · Done</span><span className="muted">Safety check first, contact sharing after.</span></> : <span>For parents arriving from abroad.</span>}
          <em>{!me.open.landra ? "Opening soon" : me.trip ? "Continue trip form →" : "Learn how it works →"}</em>
        </Link>
        {!faculty && (
          <Link href={SERVICES.eyewee.href} className="service teal">
            <strong>eyewee</strong>
            {started ? <><span>Gap Finder · Deck Studio</span><span className="muted">Your public papers and datasets, found by ORCID.</span></> : <span>Gap Finder and Deck Studio.</span>}
            <em>{started ? "Open eyewee →" : "Meet eyewee →"}</em>
          </Link>
        )}
      </div>
    </>
  );
}

function Stat({ label, value, share, note, href }: { label: string; value: string; share: number; note: string; href: string }) {
  return (
    <Link href={href} className="stat">
      <span className="eyebrow">{label}</span>
      <strong>{value}</strong>
      <i><b style={{ width: `${Math.min(100, share * 100)}%` }} /></i>
      <span className="muted small">{note}</span>
    </Link>
  );
}
