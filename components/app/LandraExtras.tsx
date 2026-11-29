"use client";

import { useState, useSyncExternalStore } from "react";
import type { Airport } from "./Landra";

// Extra A: drawn walkthroughs for departure, transit and landing. The steps, terminal map, source map and
// "last checked" date are the team's data; a tour goes stale about 6 months after its last check. No security,
// immigration or customs frames.
export type WalkthroughData = {
  airport: string; stage: "departure" | "transit" | "landing"; steps: { text: string; image?: string }[];
  map: string; lastChecked: string | null; placeholder: boolean; stale: boolean;
};
const STAGE_TABS = [["departure", "Departure"], ["transit", "Transit"], ["landing", "Landing"]] as const;
const safeImage = (url?: string) => (url && /^(https:\/\/|\/)[^\s]+$/.test(url) ? url : "");

export function Walkthrough({ airports, walkthroughs, start }: { airports: Airport[]; walkthroughs: WalkthroughData[]; start: string }) {
  const [code, setCode] = useState(start);
  const [stage, setStage] = useState<WalkthroughData["stage"]>("landing");
  const airport = airports.find((item) => item.code === code) ?? airports[0];
  const tour = walkthroughs.find((item) => item.airport === airport?.code && item.stage === stage);
  const checked = tour && !tour.placeholder && tour.lastChecked
    ? new Date(`${tour.lastChecked}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "PLACEHOLDER date";
  return (
    <>
      <header className="step-head">
        <p className="eyebrow orange">Airport walkthrough</p>
        <h1>{airport?.name} · {stage}</h1>
        <p className="muted">Illustrated step-by-step. Last checked: {checked}.</p>
      </header>
      <div className="pills" role="group" aria-label="Airport">{airports.map((item) => <button type="button" key={item.code} aria-pressed={code === item.code} className={code === item.code ? "pill on" : "pill"} onClick={() => setCode(item.code)}>{item.code}</button>)}</div>
      <div className="pills" role="group" aria-label="Stage">{STAGE_TABS.map(([key, label]) => <button type="button" key={key} aria-pressed={stage === key} className={stage === key ? "pill on" : "pill"} onClick={() => setStage(key)}>{label}</button>)}</div>
      {tour?.stale && <p className="peer-note">This tour was last checked more than 6 months ago and may be out of date. Follow the signs at the airport.</p>}
      <div className="two">
        <section className="panel">
          {tour && tour.steps.length > 0 ? (
            <ol className="walk">
              {tour.steps.map((item, index) => (
                <li key={`${index}-${item.text}`}><span aria-hidden="true">✓</span><div>{index + 1}. {item.text}
                  {/* eslint-disable-next-line @next/next/no-img-element -- the team's own drawing, any size */}
                  {safeImage(item.image) && <img src={safeImage(item.image)} alt="" />}
                </div></li>
              ))}
            </ol>
          ) : <p className="muted">The {stage} steps for this airport have not been added yet.</p>}
        </section>
        <section className="panel walk-map">
          {/* eslint-disable-next-line @next/next/no-img-element -- the team's own drawn map */}
          {safeImage(tour?.map) ? <img src={safeImage(tour?.map)} alt={`Drawn map of ${airport?.name}, ${stage}`} /> : <div className="map-box">Drawn map of the terminal (placeholder)</div>}
          <p className="muted">ORD, STL, DEL first. Drawn walkthroughs now; 360 views or video later.</p>
        </section>
      </div>
    </>
  );
}

// Extra B. The team works 10 AM to midnight IST. The Central time moves when Chicago changes its clocks, so it is
// worked out for today and never written down.
export function teamWindow(now = new Date()) {
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const start = new Date(`${today}T10:00:00+05:30`);
  const end = new Date(start.getTime() + 14 * 3600000);
  const format = (date: Date) => date.toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
  return `${format(start)} to ${format(end)}`;
}
const subscribe = () => () => undefined;
export const useCentralWindow = () => useSyncExternalStore(subscribe, () => teamWindow(), () => "");

export function WhoIsOn({ airports }: { airports: Airport[] }) {
  const central = useCentralWindow();
  const list = (test: (airport: Airport) => boolean) => airports.filter(test).map((item) => item.code).join(" and ");
  return (
    <>
      <header className="step-head"><h1>Who is on</h1><p className="muted">Honest status so nothing is oversold.</p></header>
      <section className="panel">
        <h2>Team hours (no 24/7 promise)</h2>
        <p className="muted">India team of 2: 10 AM to midnight IST = {central} Central. Last-minute is hidden outside these hours. A third shift comes before we open beyond founding members.</p>
        <h2>Launch airports</h2>
        <p className="muted">{list((item) => item.arrival)} (arrival, transit), {list((item) => item.departure)} (departure). Mumbai later.</p>
      </section>
    </>
  );
}
