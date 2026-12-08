"use client";

import Link from "next/link";
import { ReactNode, useEffect, useRef, useState } from "react";
import { HELP_LINES, labelFor, SERVICES, STAGES, WHEN, WHERE, WHO } from "@/lib/d2p/config";
import { Card, memberLabel, rpc, useMe, useView } from "./data";
import { Avatar, Badges, Check, Chip, dayLabel, Loading, OpeningSoon, ReportBlock, StepHeader } from "./ui";
import { WhoIsOn, Walkthrough, teamWindow, useCentralWindow, type WalkthroughData } from "./LandraExtras";

// Landra, the travel companion service, as the step-by-step design of October 22, 2026 draws it: ten steps, one
// screen each. Every rule is enforced by the database; these screens only show what it allows.

export type Airport = { code: string; name: string; shortName: string; arrival: boolean; transit: boolean; departure: boolean; emergency: string };
type Point = { airport: string; kind: "airport" | "city"; label: string; placeholder: boolean };
type Content = {
  video: string | null; captionsEn: string; captionsHi: string; responsibility: string; responsibilityApproved: boolean;
  strongAirportMain: boolean; helpLinesVerifiedOn: string | null;
};
type CheckItem = { key: string; label: string; done: boolean };
type Offer = { member: Card; luggage: "yes" | "carry_on" | "no"; fits: boolean; bags: number };
type Agreement = { parent_agrees: boolean; stays_responsible: boolean; videoCurrent: boolean; responsibilityCurrent: boolean; share_name: string; share_phone: string } | null;
export type Trip = {
  id: string; status: "draft" | "open" | "paused" | "matched" | "confirmed" | "completed" | "cancelled"; step: number;
  who: string; special_needs: boolean; when_kind: string; where_kind: string; arrival_date: string | null; arrival_date_end: string | null; arrival_time: string | null;
  airport: string; flight_no: string; care_level: "standard" | "strong"; meet_airport: string; meet_city: string; main_point: "airport" | "city";
  meeting_window: string; help_kind: "pickup" | "travel"; onward: string; switch_requested_by: string | null; met_at: string | null;
  requester_done: boolean; companion_done: boolean; closed_at: string | null; needs_deleted_at: string | null;
  flight_status: "" | "on_time" | "delayed" | "landed"; flight_status_at: string | null; flightReportedBy: string | null;
  isRequester: boolean; partner: Card | null; myChecks: CheckItem[] | null; theirChecks: CheckItem[] | null; agreement: Agreement;
  bagChecklist: Record<string, boolean>; contact: { name: string; email: string; phone: string; note: string } | null;
  partnerShare: { name: string; phone: string } | null; terminal: string; insured: boolean; insuranceRequested: boolean; scored: boolean;
  today: string; offers: Offer[] | null;
};
type Needs = {
  wheelchair: boolean; walks_slowly: boolean; special_food: boolean; checked_bags: number; carry_on: number;
  bag_heavy: boolean; cart_porter: boolean; children_under_5: number; children_5_12: number; children_13_17: number;
};
type BoardItem = { id: string; airport: string; who: string; arrival: string | null; arrivalEnd: string | null; whenKind: string; window: string; help: string; care: string; member: Card; offered: boolean };
type State = {
  teamOn: boolean; canHelp: boolean; airports: Airport[]; points: Point[]; walkthroughs: WalkthroughData[]; content: Content;
  trip: Trip | null; helping: Trip[]; board: BoardItem[]; myOffers: { id: string; airport: string; arrival: string | null }[];
  past: { id: string; airport: string; arrival: string | null; status: string; member: Card }[];
};
type View = ReturnType<typeof useView<State>>;
type Screen = null | "trip" | "help" | "walk" | "who";

const EMPTY_NEEDS: Needs = { wheelchair: false, walks_slowly: false, special_food: false, checked_bags: 0, carry_on: 0, bag_heavy: false, cart_porter: false, children_under_5: 0, children_5_12: 0, children_13_17: 0 };
const TRAVELLERS: Record<string, string> = { myself: "you", family: "your family", family_children: "your family", parents: "your parent" };
const firstName = (name: string) => name.split(" ")[0];
const airportOf = (airports: Airport[], code: string) => airports.find((item) => item.code === code);
const shortName = (airports: Airport[], code: string) => airportOf(airports, code)?.shortName ?? code;
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const stageName = (stage: string) => (stage === "doc1" || stage === "doc2" ? "PhD student" : STAGES.find((item) => item.code === stage)?.label ?? "Member");

/** While the "landra" switch is off the page only says it opens soon; nothing else is shown or loaded. */
export function Landra() {
  const { me } = useMe();
  if (!me.open.landra) return <div className="peer landra"><OpeningSoon name={SERVICES.travel.name} /></div>;
  return <LandraService />;
}

function LandraService() {
  const { me } = useMe();
  const view = useView<State>("d2p_landra_state", 4000);
  const [screen, setScreen] = useState<Screen>(null);
  if (!view.data) return <div className="peer landra"><Loading error={view.error} /></div>;
  const data = view.data;
  const go = (next: Screen) => { setScreen(next); window.scrollTo({ top: 0 }); };
  // A member who is only helping goes straight to that trip.
  const shown = screen ?? (!data.trip && data.helping.length ? "help" : "trip");
  const waiting = data.helping.length + data.board.length;

  return (
    <div className="peer landra">
      {shown !== "help" && data.helping.some((trip) => trip.status !== "completed") && (
        <p className="peer-note">You are helping a family. <button type="button" className="link" onClick={() => go("help")}>Open that trip</button></p>
      )}
      {shown === "trip" && (data.trip
        ? <MyTrip key={data.trip.id} trip={data.trip} view={view} onWalk={() => go("walk")} />
        : <TripForm view={view} trip={null} />)}
      {shown === "help" && <Helping data={data} view={view} onWalk={() => go("walk")} />}
      {shown === "walk" && <Walkthrough airports={data.airports} walkthroughs={data.walkthroughs} start={data.trip?.airport ?? data.helping[0]?.airport ?? "ORD"} />}
      {shown === "who" && <WhoIsOn airports={data.airports} />}
      <p className="peer-back">
        {shown !== "trip" && <button type="button" className="link" onClick={() => go("trip")}>← My trip</button>}
        {shown !== "help" && <button type="button" className="link" onClick={() => go("help")}>Help a family{waiting ? ` (${waiting})` : ""} →</button>}
        {shown !== "walk" && <button type="button" className="link" onClick={() => go("walk")}>Airport walkthrough →</button>}
        {shown !== "who" && <button type="button" className="link" onClick={() => go("who")}>Who is on →</button>}
      </p>
      {data.past.length > 0 && shown === "trip" && <PastTrips data={data} view={view} />}
    </div>
  );
}

function MyTrip({ trip, view, onWalk }: { trip: Trip; view: View; onWalk: () => void }) {
  const [startNew, setStartNew] = useState(false);
  if (startNew) return <TripForm view={view} trip={null} onStarted={() => setStartNew(false)} />;
  if (trip.status === "draft") return <TripForm view={view} trip={trip} />;
  if (trip.status === "open" || trip.status === "paused") return trip.offers?.length ? <Offers trip={trip} view={view} /> : <Sent trip={trip} view={view} />;
  if (trip.status === "matched") return <SafetyCheck trip={trip} view={view} />;
  if (trip.status === "confirmed") return <PickupDay trip={trip} view={view} onWalk={onWalk} />;
  return <Completed trip={trip} view={view} onNew={() => setStartNew(true)} />;
}

/** A tick-box row as the design draws it. */
function Ticks({ children }: { children: ReactNode }) {
  return <div className="ticks">{children}</div>;
}

/* ---------------------------------------------------------------- Steps 1 to 4 */
function TripForm({ trip, view, onStarted }: { trip: Trip | null; view: View; onStarted?: () => void }) {
  const { me, notice } = useMe();
  const data = view.data as State;
  const arrivals = data.airports.filter((item) => item.arrival);
  const [step, setStep] = useState(() => Math.min(Math.max(trip?.step ?? 1, 1), 4));
  const [one, setOne] = useState({
    who: trip?.who ?? "parents", special_needs: trip?.special_needs ?? false, when_kind: trip?.when_kind ?? "fixed", where_kind: trip?.where_kind ?? "fixed",
    airport: trip?.airport ?? arrivals[0]?.code ?? "ORD", arrival_date: trip?.arrival_date ?? "", arrival_date_end: trip?.arrival_date_end ?? "", arrival_time: trip?.arrival_time?.slice(0, 5) ?? "",
  });
  const [needs, setNeeds] = useState<Needs>(EMPTY_NEEDS);
  const [agree, setAgree] = useState({
    parent_agrees: trip?.agreement?.parent_agrees ?? false, stays_responsible: trip?.agreement?.stays_responsible ?? false,
    responsibility: trip?.agreement?.responsibilityCurrent ?? false, video: trip?.agreement?.videoCurrent ?? false,
  });
  const [pickup, setPickup] = useState({
    meet_airport: trip?.meet_airport ?? "", meet_city: trip?.meet_city ?? "", main_point: trip?.main_point ?? "airport",
    meeting_window: trip?.meeting_window ?? "", help_kind: trip?.help_kind ?? "pickup", onward: trip?.onward ?? "", flight_no: trip?.flight_no ?? "",
  });
  const [soon, setSoon] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const tripId = trip?.id;

  // Saved needs are loaded back, so going to an earlier step never wipes them. The family's own look is not logged.
  useEffect(() => {
    if (!tripId) return;
    let live = true;
    rpc<Needs | null>("d2p_trip_needs_view", { trip: tripId }).then((stored) => { if (live && stored) setNeeds(stored); }).catch(() => undefined);
    return () => { live = false; };
  }, [tripId]);

  const strong = one.who === "parents" || one.who === "family_children" || one.special_needs || needs.wheelchair || needs.walks_slowly || needs.special_food;
  const strongSaved = trip?.care_level === "strong";
  const furthest = Math.min(Math.max(trip?.step ?? 1, 1), 4);
  const openStep = (number: number) => { setStep(number); window.scrollTo({ top: 0 }); };
  async function save(number: number, payload: object) {
    const done = await view.act(() => rpc("d2p_trip_save", { step_no: number, p: payload }));
    if (done) onStarted?.();
    return done;
  }

  const count = (key: keyof Needs, label: string, max: number) => (
    <label className="field"><span className="field-label">{label}</span>
      <input type="number" inputMode="numeric" min={0} max={max} value={Number(needs[key])} onChange={(event) => setNeeds({ ...needs, [key]: Math.min(max, Math.max(0, Math.floor(Number(event.target.value) || 0))) })} />
    </label>
  );
  const tick = (key: keyof Needs, label: string) => <Check checked={Boolean(needs[key])} onChange={(value) => setNeeds({ ...needs, [key]: value })}>{label}</Check>;
  const pills = (label: string, options: string[][], value: string, onChange: (next: string) => void, extra?: ReactNode) => (
    <div className="field"><span className="field-label">{label}</span>
      <div className="pills" role="group" aria-label={label}>
        {options.map(([key, text]) => <button key={key} type="button" aria-pressed={value === key} className={value === key ? "pill on" : "pill"} onClick={() => onChange(key)}>{text}</button>)}
        {extra}
      </div>
    </div>
  );

  const airportPoints = data.points.filter((point) => point.airport === (trip?.airport ?? one.airport) && point.kind === "airport");
  const cityPoints = data.points.filter((point) => point.airport === (trip?.airport ?? one.airport) && point.kind === "city");
  const meetAirport = airportPoints.some((point) => point.label === pickup.meet_airport) ? pickup.meet_airport : airportPoints[0]?.label ?? "";
  const meetCity = cityPoints.some((point) => point.label === pickup.meet_city) ? pickup.meet_city : cityPoints[0]?.label ?? "";
  const mainFixed = strongSaved && data.content.strongAirportMain;
  const main = mainFixed ? "airport" : pickup.main_point;
  const placeholderPoint = [...airportPoints, ...cityPoints].some((point) => point.placeholder && (point.label === meetAirport || point.label === meetCity));

  const pointBox = (kind: "airport" | "city", label: string, list: Point[], value: string) => (
    <div className={main === kind ? "field point chosen" : "field point"}>
      <span className="field-label">{label}</span>
      <div className="point-box">
        <select aria-label={label} value={value} onChange={(event) => setPickup({ ...pickup, [kind === "airport" ? "meet_airport" : "meet_city"]: event.target.value })}>
          {list.length === 0 && <option value="">No approved point yet</option>}
          {list.map((point) => <option key={point.label}>{point.label}</option>)}
        </select>
        {main === kind ? <Chip tone="gold">Main</Chip>
          : mainFixed ? <Chip tone="green">Backup</Chip>
          : <button type="button" className="chip chip-green" title="Make this the main point" onClick={() => setPickup({ ...pickup, main_point: kind })}>Backup</button>}
      </div>
    </div>
  );

  return (
    <div ref={top}>
      {step === 1 && (
        <>
          <section className="landra-banner">
            <div><strong>{SERVICES.travel.name}</strong><span>For parents arriving from abroad · Trip · Match · Pickup · Done</span></div>
            <button type="button" className="btn outline" onClick={() => top.current?.querySelector<HTMLButtonElement>(".pill")?.focus()}>Open</button>
          </section>
          <StepHeader step={1} kicker="Step 1 of 10 · Who, when, where" title="Three quick questions" />
          <section className="panel">
            {pills("Who is travelling?", WHO, one.who, (who) => setOne({ ...one, who }),
              <button type="button" aria-pressed={one.special_needs} className={one.special_needs ? "addon on" : "addon"} onClick={() => setOne({ ...one, special_needs: !one.special_needs })}>{one.special_needs ? "✓" : "+"} Special needs (optional)</button>)}
            {pills("When?", WHEN.filter(([key]) => key !== "last_minute" || data.teamOn), one.when_kind, (when_kind) => setOne({ ...one, when_kind }))}
            {one.when_kind === "last_minute" && <p className="muted small">Last minute means arriving within 72 hours.</p>}
            {pills("Where?", WHERE, one.where_kind, (where_kind) => setOne({ ...one, where_kind }))}
            <div className="trip-when">
              <label><span className="field-label">{one.when_kind === "range" ? "Earliest arrival" : "Arrival date"}</span><input type="date" value={one.arrival_date} onChange={(event) => setOne({ ...one, arrival_date: event.target.value })} /></label>
              {one.when_kind === "range" && <label><span className="field-label">Latest arrival</span><input type="date" value={one.arrival_date_end} onChange={(event) => setOne({ ...one, arrival_date_end: event.target.value })} /></label>}
              {one.when_kind === "last_minute" && <label><span className="field-label">Arrival time at the airport</span><input type="time" value={one.arrival_time} onChange={(event) => setOne({ ...one, arrival_time: event.target.value })} /></label>}
              <label><span className="field-label">Arrival airport</span><select value={one.airport} onChange={(event) => setOne({ ...one, airport: event.target.value })}>{arrivals.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
              <Chip tone={strong ? "gold" : "grey"}>{strong ? "Strong care level" : "Standard care level"}</Chip>
            </div>
            <p className="actions"><button type="button" className="btn" disabled={view.busy} onClick={async () => { if (await save(1, one)) openStep(2); }}>Save and continue</button></p>
          </section>
        </>
      )}

      {step === 2 && (
        <>
          <StepHeader step={2} title="Needs, bags and children" sub="Tick-boxes and counts only. Never names, never typing about health." />
          <div className="two">
            <section className="panel"><h2>Special needs</h2><Ticks>{tick("wheelchair", "Wheelchair help")}{tick("walks_slowly", "Walks slowly, needs seats")}{tick("special_food", "Special food")}</Ticks><p className="peer-note">🔒 Locked tier. Shown to the companion only after the match.</p></section>
            <section className="panel"><h2>Bags (counts only)</h2><div className="two">{count("checked_bags", "Checked", 20)}{count("carry_on", "Carry-on", 20)}</div><Ticks>{tick("bag_heavy", "A bag is heavy")}{tick("cart_porter", "A cart or porter would help")}</Ticks></section>
          </div>
          <section className="panel">
            <h2>If children travel</h2>
            <p className="muted">Number of children and age band only: under 5, 5 to 12, 13 to 17. No names. An adult always stays responsible. No child ever travels alone.</p>
            {(trip?.who ?? one.who) === "family_children"
              ? <div className="three">{count("children_under_5", "Under 5", 10)}{count("children_5_12", "5 to 12", 10)}{count("children_13_17", "13 to 17", 10)}</div>
              : <p className="muted small">To add children, choose “Family with children” in step 1.</p>}
          </section>
          <p className="actions"><button type="button" className="btn" disabled={view.busy} onClick={async () => { if (await save(2, needs)) openStep(3); }}>Save and continue</button></p>
        </>
      )}

      {step === 3 && trip && (
        <>
          <StepHeader step={3} title="Agreement, safety video, insurance" sub="Everyone watches and agrees before any match." />
          <div className="two">
            <section className="panel">
              <Ticks>
                {trip.who === "parents" && <Check checked={agree.parent_agrees} onChange={(parent_agrees) => setAgree({ ...agree, parent_agrees })}>My parent knows and agrees.</Check>}
                <Check checked={agree.stays_responsible} onChange={(stays_responsible) => setAgree({ ...agree, stays_responsible })}>I stay responsible for everyone I bring.</Check>
                <Check checked={agree.responsibility} onChange={(responsibility) => setAgree({ ...agree, responsibility })}>I accepted the responsibility page.</Check>
                {trip.care_level === "strong" && <Check checked={trip.insured}>Insurance proof checked (Strong care only)</Check>}
              </Ticks>
              <ResponsibilityPage content={data.content} />
              {trip.care_level === "strong" && (
                <>
                  <p className="peer-note">🛡 Only &apos;verified&apos; and the expiry date are stored, never the document.</p>
                  {!trip.insured && <InsuranceAsk trip={trip} view={view} />}
                </>
              )}
            </section>
            <SafetyVideo content={data.content} watched={agree.video} onWatched={() => setAgree((current) => ({ ...current, video: true }))} />
          </div>
          {!data.content.responsibilityApproved && <p className="peer-note">⚖ Responsibility page wording is a PLACEHOLDER until counsel writes it and the insurer confirms.</p>}
          <p className="actions"><button type="button" className="btn" disabled={view.busy} onClick={async () => { if (await save(3, agree)) openStep(4); }}>Save and continue</button></p>
        </>
      )}

      {step === 4 && trip && (
        <>
          <StepHeader step={4} title="Pickup details" sub="Two meeting points, one in the city and one at the airport." />
          <div className="two">
            <section className="panel">
              <h2>Meeting points (approved list)</h2>
              {pointBox("airport", "Airport point", airportPoints, meetAirport)}
              {pointBox("city", "City point near the airport", cityPoints, meetCity)}
              <p className="muted">Switching needs both people to confirm.{data.content.strongAirportMain ? " For Strong care the airport point is main." : ""}</p>
              {placeholderPoint && <p className="muted small">PLACEHOLDER meeting point: real approved points are not published yet.</p>}
            </section>
            <section className="panel">
              <label className="field"><span className="field-label">Meeting window</span><input value={pickup.meeting_window} maxLength={100} onChange={(event) => setPickup({ ...pickup, meeting_window: event.target.value })} placeholder={`${trip.arrival_date ? dayLabel(trip.arrival_date) : "Nov 14"} · 5:30 to 7:00 PM`} /></label>
              {pills("Help", [["pickup", "Pickup"], ["travel", trip.who === "parents" ? "Travel with my parent" : "Travel with us"]], pickup.help_kind, (help_kind) => setPickup({ ...pickup, help_kind: help_kind as "pickup" | "travel" }))}
              <label className="field"><span className="field-label">Onward city and how</span><input value={pickup.onward} maxLength={200} onChange={(event) => setPickup({ ...pickup, onward: event.target.value })} placeholder="St. Louis · Car" /></label>
              <label className="field"><span className="field-label">Flight number (optional)</span><input value={pickup.flight_no} maxLength={10} onChange={(event) => setPickup({ ...pickup, flight_no: event.target.value })} placeholder="AI 127" /></label>
              <p className="rides"><RideLinks /></p>
              <p className="muted">Opens your own app. We never book or take payment.</p>
            </section>
          </div>
          <p className="actions">
            <button type="button" className="btn" disabled={view.busy} onClick={async () => {
              if (!(await save(4, { ...pickup, meet_airport: meetAirport, meet_city: meetCity, main_point: main }))) return;
              if (!me.open.landra) { setSoon(true); return; }
              if (trip.when_kind !== "planning") await view.act(() => rpc("d2p_trip_request", { trip: trip.id, action: "send" }), "Request sent.");
              else notice("Draft saved. Choose your dates in step 1 when you are ready to send.");
            }}>{!me.open.landra || trip.when_kind !== "planning" ? "Send request" : "Save draft"}</button>
          </p>
          {soon && !me.open.landra && <OpeningSoon name={SERVICES.travel.name} saved />}
        </>
      )}

      {trip && (
        <p className="step-links">
          {[1, 2, 3, 4].filter((number) => number <= furthest && number !== step).map((number) => <button type="button" className="link" key={number} onClick={() => openStep(number)}>Step {number}</button>)}
          <button type="button" className="link-danger" disabled={view.busy} onClick={() => { if (window.confirm("Delete this draft?")) void view.act(() => rpc("d2p_trip_request", { trip: trip.id, action: "cancel" })); }}>Delete draft</button>
        </p>
      )}
    </div>
  );
}

function ResponsibilityPage({ content }: { content: Content }) {
  return (
    <details className="responsibility">
      <summary>Read the responsibility page</summary>
      <p>{content.responsibility}</p>
    </details>
  );
}

function InsuranceAsk({ trip, view }: { trip: Trip; view: View }) {
  if (trip.insuranceRequested) return <p className="muted small">Our team has your request and will check your insurance by hand. Do not upload or email the document.</p>;
  return <p><button type="button" className="btn outline" disabled={view.busy} onClick={() => view.act(() => rpc("d2p_trip_insurance_request", { trip: trip.id }), "We asked our team to check your insurance.")}>Ask for the insurance check</button></p>;
}

/** "Everyone watches the illustrated safety video (English and Hindi captions)." Skipping ahead does not count. */
function SafetyVideo({ content, watched, onWatched }: { content: Content; watched: boolean; onWatched: () => void }) {
  const furthest = useRef(0);
  return (
    <section className="panel video-card">
      {content.video ? (
        <video controls preload="metadata" playsInline src={content.video}
          onTimeUpdate={(event) => { const player = event.currentTarget; if (!player.seeking && player.currentTime <= furthest.current + 2) furthest.current = Math.max(furthest.current, player.currentTime); }}
          onSeeking={(event) => { const player = event.currentTarget; if (!watched && player.currentTime > furthest.current + 2) player.currentTime = furthest.current; }}
          onEnded={(event) => { if (watched || furthest.current >= event.currentTarget.duration - 3) onWatched(); }}>
          <track kind="captions" srcLang="en" label="English" src={content.captionsEn} default />
          <track kind="captions" srcLang="hi" label="हिन्दी" src={content.captionsHi} />
        </video>
      ) : <div className="video-box" aria-hidden="true">▶</div>}
      <strong>Safety video · about 3 minutes</strong>
      <p className="muted">Illustrated, with voice-over. English and Hindi captions.</p>
      {watched ? <Chip tone="green">Watched ✓</Chip>
        : content.video ? <p className="muted small">It is marked watched when you reach the end.</p>
        : <><p className="muted small">PLACEHOLDER: the video has not been added yet. A draft can be marked watched; everyone watches the real video before any match.</p><button type="button" className="btn outline" onClick={onWatched}>Mark as watched (draft only)</button></>}
    </section>
  );
}

/** "Open Uber or Open Lyft opens the rider's own app." No booking, no payment, nothing stored. */
function RideLinks() {
  return (
    <>
      <a className="btn outline" href="https://m.uber.com/" target="_blank" rel="noopener noreferrer">Open Uber</a>
      <a className="btn outline" href="https://ride.lyft.com/" target="_blank" rel="noopener noreferrer">Open Lyft</a>
    </>
  );
}

/* ---------------------------------------------------------------- Step 5 */
function Sent({ trip, view }: { trip: Trip; view: View }) {
  const data = view.data as State;
  const [needs, setNeeds] = useState<Needs | null>(null);
  const central = useCentralWindow();
  useEffect(() => {
    let live = true;
    rpc<Needs | null>("d2p_trip_needs_view", { trip: trip.id }).then((stored) => { if (live) setNeeds(stored); }).catch(() => undefined);
    return () => { live = false; };
  }, [trip.id]);
  const request = (action: string) => view.act(() => rpc("d2p_trip_request", { trip: trip.id, action }));
  const paused = trip.status === "paused";
  return (
    <>
      <StepHeader step={5} title={paused ? "Request paused" : "Request sent"} sub={paused ? "Nobody can see it while it is paused." : "Verified members in reach can see it. Nobody sees the needs yet."} />
      <section className="panel summary">
        <span className="plane" aria-hidden="true">✈️</span>
        <div>
          <h2>{shortName(data.airports, trip.airport)} · {dayLabel(trip.arrival_date)} · {labelFor(WHO, trip.who)}</h2>
          <p className="muted">{needs ? `${needs.checked_bags} checked bag${needs.checked_bags === 1 ? "" : "s"}, ${needs.carry_on} carry-on · ` : ""}Meeting {trip.meeting_window}</p>
          <p className="chips"><Chip tone="gold">{paused ? "Paused" : "Waiting for offers"}</Chip><Chip tone={trip.care_level === "strong" ? "green" : "grey"}>{trip.care_level === "strong" ? "Strong care" : "Standard care"}</Chip></p>
        </div>
      </section>
      <div className="two">
        <section className="panel"><h3>Reach</h3><p className="muted">City first, then state, then wider. Helpers must have been active in the last 14 days for last-minute trips.</p></section>
        <section className="panel"><h3>Our team hours</h3><p className="muted">Last-minute help only while our team is on: {central || teamWindow()} Central. Reports are reviewed in the next window.</p></section>
      </div>
      <p className="actions">
        <button type="button" className="btn outline" disabled={view.busy} onClick={() => request("edit")}>Edit request</button>
        <button type="button" className="btn outline" disabled={view.busy} onClick={() => request(paused ? "resume" : "pause")}>{paused ? "Resume request" : "Pause request"}</button>
        <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => { if (window.confirm("Cancel this request?")) void request("cancel"); }}>Cancel request</button>
      </p>
    </>
  );
}

/* ---------------------------------------------------------------- Steps 6 and 7 */
const luggageChip = (luggage: Offer["luggage"]) => (luggage === "yes" ? <Chip tone="green">Can help with luggage ✓</Chip>
  : <Chip tone="gold">{luggage === "carry_on" ? "Luggage: carry-on only" : "No luggage help"}</Chip>);
const trips = (n: number) => `★ ${n} trip${n === 1 ? "" : "s"}`;

function Offers({ trip, view }: { trip: Trip; view: View }) {
  const [chosenId, setChosen] = useState<string | null>(null);
  const chosen = trip.offers?.find((offer) => offer.member.id === chosenId) ?? null;
  const request = (action: string) => view.act(() => rpc("d2p_trip_request", { trip: trip.id, action }));
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => { if (chosenId) dialog.current?.querySelector<HTMLButtonElement>("button")?.focus(); }, [chosenId]);

  if (chosen) {
    const who = TRAVELLERS[trip.who] === "you" ? "your" : `${TRAVELLERS[trip.who]}'s`;
    const name = firstName(chosen.member.name);
    const line = ["ORCID-verified", ...chosen.member.badges.filter((badge) => badge !== "Publication-Verified"), ...(chosen.member.trips ? [trips(chosen.member.trips)] : [])].join(" · ");
    return (
      <>
        <StepHeader step={7} title="Choose your companion" sub="One tap. The others are told politely." />
        <section className="panel faded" aria-hidden="true">Offers list</section>
        <section className="choose" ref={dialog} role="dialog" aria-label={`Choose ${chosen.member.name}?`} onKeyDown={(event) => { if (event.key === "Escape") setChosen(null); }}>
          <div className="choose-who"><Avatar name={chosen.member.name} /><div><h2>Choose {chosen.member.name}?</h2><p className="muted">{line}</p></div></div>
          <p>What happens next:</p>
          <Ticks>
            <Check checked>{name} sees {who} needs, bag counts and any child counts. Each look is logged.</Check>
            <Check checked>Other offers are declined with a kind note.</Check>
            <Check checked>Both of you watch the video, accept the responsibility page and finish the safety check.</Check>
          </Ticks>
          <p className="actions">
            <button type="button" className="btn" disabled={view.busy} onClick={() => view.act(() => rpc("d2p_trip_choose", { trip: trip.id, helper: chosen.member.id }))}>Yes, choose {name}</button>
            <button type="button" className="btn outline" onClick={() => setChosen(null)}>Not yet</button>
          </p>
          <ReportBlock memberId={chosen.member.id} context="landra-choose" onBlocked={() => { setChosen(null); void view.load(); }} />
        </section>
      </>
    );
  }

  return (
    <>
      <StepHeader step={6} title="Offers are in" sub="Compare, including who can help with luggage." />
      {trip.status === "paused" && <p className="peer-note">Your request is paused. Resume it to choose a companion.</p>}
      {trip.offers?.map((offer) => (
        <article className="peer-person" key={offer.member.id}>
          <Avatar name={offer.member.name} />
          <div className="peer-who">
            <p><strong>{offer.member.name}</strong> <span className="muted">· {stageName(offer.member.stage)}{offer.member.institution ? ` · ${offer.member.institution}` : ""}</span></p>
            <p className="chips"><Badges card={offer.member} />{offer.member.trips > 0 && <Chip tone="orange">{trips(offer.member.trips)}</Chip>}{luggageChip(offer.luggage)}</p>
            <p className="muted">{offer.member.languages ? `Speaks ${offer.member.languages}` : "Languages not added"}{offer.fits && offer.bags > 0 ? ` · Fits your ${offer.bags} bag${offer.bags === 1 ? "" : "s"}` : ""} · Trip-share contact included</p>
          </div>
          <div className="peer-do">
            <button type="button" className="btn" disabled={trip.status !== "open"} onClick={() => setChosen(offer.member.id)}>Choose</button>
            <ReportBlock memberId={offer.member.id} context="landra-offer" onBlocked={() => void view.load()} />
          </div>
        </article>
      ))}
      <p className="actions">
        <button type="button" className="btn outline" disabled={view.busy} onClick={() => { if (window.confirm("Editing clears the offers. Continue?")) void request("edit"); }}>Edit request</button>
        <button type="button" className="btn outline" disabled={view.busy} onClick={() => request(trip.status === "paused" ? "resume" : "pause")}>{trip.status === "paused" ? "Resume request" : "Pause request"}</button>
        <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => { if (window.confirm("Cancel this request?")) void request("cancel"); }}>Cancel request</button>
      </p>
    </>
  );
}

/* ---------------------------------------------------------------- Step 8 */
function SafetyCheck({ trip, view }: { trip: Trip; view: View }) {
  const data = view.data as State;
  const [share, setShare] = useState({ share_name: trip.agreement?.share_name ?? "", share_phone: trip.agreement?.share_phone ?? "" });
  const [accepting, setAccepting] = useState(false);
  const update = (payload: object, success?: string) => view.act(() => rpc("d2p_trip_check", { trip: trip.id, p: payload }), success);
  const pending = (key: string) => trip.myChecks?.some((item) => item.key === key && !item.done) ?? false;
  const partner = trip.partner ? firstName(trip.partner.name) : "Your match";
  const column = (title: string, items: CheckItem[], mine: boolean) => {
    const done = items.filter((item) => item.done).length;
    // as drawn: your own count turns green when at most one item is left, the other person's when all are done
    const tone = items.length - done <= (mine ? 1 : 0) ? "green" : "gold";
    return (
      <section className="panel">
        <h2>{title} <Chip tone={tone}>{done} of {items.length} done</Chip></h2>
        <Ticks>{items.map((item) => <Check key={item.key} checked={item.done}>{item.label}</Check>)}</Ticks>
      </section>
    );
  };
  return (
    <>
      <StepHeader step={8} title="Safety check, both sides" sub="Nothing is shared until both of you finish." />
      <div className="two">{column("You", trip.myChecks ?? [], true)}{column(partner, trip.theirChecks ?? [], false)}</div>
      <p className="peer-note">🔔 Contact details appear for both at the same moment. No message text is stored. Report and Block stay on every screen.</p>

      {(trip.myChecks?.some((item) => !item.done) ?? false) && <h3 className="finish">Finish your list</h3>}
      {pending("orcid") && <section className="panel"><p><Link className="link" href="/dashboard/profile#identity">Verify your ORCID</Link> by signing in with ORCID.</p></section>}
      {pending("email") && <section className="panel"><p className="muted">Your account needs a confirmed institutional email address.</p></section>}
      {pending("video") && <SafetyVideo content={data.content} watched={false} onWatched={() => void update({ video: true })} />}
      {pending("responsibility") && (
        <section className="panel">
          <ResponsibilityPage content={data.content} />
          <Check checked={accepting} onChange={(value) => { setAccepting(value); if (value) void update({ responsibility: true }); }}>I accept the responsibility page.</Check>
          {!data.content.responsibilityApproved && <p className="peer-note">⚖ Responsibility page wording is a PLACEHOLDER until counsel writes it and the insurer confirms.</p>}
        </section>
      )}
      {pending("insurance") && <section className="panel"><p>Insurance proof is checked by hand by our team. Only &apos;verified&apos; and the expiry date are stored, never the document.</p><InsuranceAsk trip={trip} view={view} /></section>}
      {(pending("share") || pending("point")) && (
        <section className="panel">
          {pending("share") && (
            <>
              <p className="muted">Your trip-share contact: someone you trust, with a country code in the number.</p>
              <div className="two">
                <label className="field"><span className="field-label">Trip-share contact name</span><input value={share.share_name} maxLength={100} onChange={(event) => setShare({ ...share, share_name: event.target.value })} /></label>
                <label className="field"><span className="field-label">Trip-share contact phone</span><input type="tel" value={share.share_phone} maxLength={30} placeholder="+1 314 555 0100" onChange={(event) => setShare({ ...share, share_phone: event.target.value })} /></label>
              </div>
              <button type="button" className="btn" disabled={view.busy || !share.share_name.trim() || !share.share_phone.trim()} onClick={() => update(share, "Trip-share contact saved.")}>Save trip-share contact</button>
            </>
          )}
          {pending("point") && (
            <>
              <p className="muted">Public meeting points: main {trip.main_point === "airport" ? trip.meet_airport : trip.meet_city}; backup {trip.main_point === "airport" ? trip.meet_city : trip.meet_airport}.</p>
              <button type="button" className="btn outline" disabled={view.busy} onClick={() => update({ point: true })}>Confirm public meeting point</button>
            </>
          )}
        </section>
      )}
      {!trip.isRequester && <LockedNeeds trip={trip} />}
      <p className="actions">
        {trip.isRequester
          ? <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => { if (window.confirm("Cancel this trip?")) void view.act(() => rpc("d2p_trip_request", { trip: trip.id, action: "cancel" })); }}>Cancel trip</button>
          : <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => { if (window.confirm("Step back from this trip? The family will be told.")) void view.act(() => rpc("d2p_trip_withdraw", { trip: trip.id })); }}>I can&apos;t help any more</button>}
      </p>
      {trip.partner && <ReportBlock memberId={trip.partner.id} context="landra-safety" onBlocked={() => void view.load()} />}
    </>
  );
}

/** The locked tier. Each time the companion opens it, the look is logged. */
function LockedNeeds({ trip }: { trip: Trip }) {
  const { notice } = useMe();
  const [needs, setNeeds] = useState<Needs | null | undefined>(undefined);
  if (needs === undefined) {
    return (
      <section className="panel">
        <h2>🔒 Needs, bags and children</h2>
        <p className="muted">Each time you open these, the look is logged.</p>
        <button type="button" className="btn outline" onClick={() => rpc<Needs | null>("d2p_trip_needs_view", { trip: trip.id }).then(setNeeds).catch((error: Error) => notice(error.message))}>Open</button>
      </section>
    );
  }
  if (!needs) return <section className="panel"><p className="muted">These details have been deleted or were never added.</p></section>;
  const items = [needs.wheelchair && "Wheelchair help", needs.walks_slowly && "Walks slowly, needs seats", needs.special_food && "Special food",
    `${needs.checked_bags} checked, ${needs.carry_on} carry-on`, needs.bag_heavy && "A bag is heavy", needs.cart_porter && "A cart or porter would help",
    needs.children_under_5 > 0 && `Children under 5: ${needs.children_under_5}`, needs.children_5_12 > 0 && `Children 5 to 12: ${needs.children_5_12}`,
    needs.children_13_17 > 0 && `Children 13 to 17: ${needs.children_13_17}`].filter(Boolean);
  return <section className="panel"><h2>Needs, bags and children</h2><ul>{items.map((item) => <li key={String(item)}>{item}</li>)}</ul><button type="button" className="link" onClick={() => setNeeds(undefined)}>Close</button></section>;
}

/* ---------------------------------------------------------------- Step 9 */
const FLIGHT: [Exclude<Trip["flight_status"], "">, string][] = [["on_time", "On time"], ["delayed", "Delayed"], ["landed", "Landed"]];

function PickupDay({ trip, view, onWalk }: { trip: Trip; view: View; onWalk: () => void }) {
  const { me, notice } = useMe();
  const data = view.data as State;
  const [sos, setSos] = useState(false);
  const day = (action: string, success?: string) => view.act(() => rpc("d2p_trip_day", { trip: trip.id, action }), success);
  const done = trip.isRequester ? trip.requester_done : trip.companion_done;
  const main = trip.main_point === "airport" ? trip.meet_airport : trip.meet_city;
  const backup = trip.main_point === "airport" ? trip.meet_city : trip.meet_airport;
  const partner = trip.partner ? firstName(trip.partner.name) : "";
  const arrived = Boolean(trip.arrival_date && trip.today >= trip.arrival_date);
  const nearArrival = Boolean(trip.arrival_date && (Date.parse(trip.arrival_date) - Date.parse(trip.today)) <= 864e5);
  const family = trip.who === "myself" ? "" : trip.who === "parents" ? "parent" : "family";
  const title = trip.isRequester
    ? `${partner} is meeting ${family ? `your ${family}` : "you"}`
    : `You are meeting ${trip.partner ? partner : "the family"}${family ? `’s ${family}` : ""}`;
  const switchAsked = trip.switch_requested_by;
  return (
    <>
      <StepHeader step={9} kicker="Step 9 of 10 · Pickup day" title={`${dayLabel(trip.arrival_date)} · ${title}`} />
      <div className="two">
        <section className="panel">
          <h3>✈️ {trip.flight_no || "Flight number not added"}{trip.terminal ? ` · ${trip.terminal}` : ""}</h3>
          <p className={`flight ${trip.flight_status || "unknown"}`}>
            {trip.flight_status === "landed" && trip.flight_status_at ? `Landed, reported ${clock(trip.flight_status_at)}` : FLIGHT.find(([key]) => key === trip.flight_status)?.[1] ?? "No flight status yet"}
          </p>
          <p className="muted small">{trip.flightReportedBy ? `Reported by ${trip.flightReportedBy.replace(/\.$/, "")}. ` : ""}A live flight feed is not connected. Check your airline.</p>
          <p className="chips">{FLIGHT.map(([key, label]) => <button type="button" key={key} className={trip.flight_status === key ? "chip chip-green" : "chip chip-grey"} aria-pressed={trip.flight_status === key} disabled={view.busy} onClick={() => day(`flight_${key}`)}>{label}</button>)}</p>
          <p className="muted">Main: {main}<br />Backup: {backup}<br />Window: {trip.meeting_window}</p>
          <p className="stack">
            <button type="button" className="btn outline" disabled={view.busy || switchAsked === me.profile.id} onClick={() => day("switch")}>{switchAsked && switchAsked !== me.profile.id ? "Confirm switch point" : "Switch point (both confirm)"}</button>
            {switchAsked && <button type="button" className="link" disabled={view.busy} onClick={() => day("keep")}>Keep the current point</button>}
            <button type="button" className="btn outline" onClick={onWalk}>Airport walkthrough</button>
          </p>
          {switchAsked === me.profile.id && <p className="small">Waiting for the other person to confirm the switch.</p>}
        </section>
        <section className="panel">
          <h3>{trip.partner?.name}</h3>
          <p className="muted">Contact shown after the safety check ✓</p>
          {trip.contact && <p className="contact">{trip.contact.name}<br /><a className="link" href={`mailto:${trip.contact.email}`}>{trip.contact.email}</a>{trip.contact.phone && <><br /><a className="link" href={`tel:${trip.contact.phone}`}>{trip.contact.phone}</a></>}{trip.contact.note && <><br />{trip.contact.note}</>}</p>}
          {trip.partnerShare && <p className="muted small">{partner}&apos;s trip-share contact: {trip.partnerShare.name}, <a className="link" href={`tel:${trip.partnerShare.phone}`}>{trip.partnerShare.phone}</a></p>}
          <p className="muted">Pickup checklist:</p>
          <BagList trip={trip} view={view} door={main} />
          <p className="rides">
            <button type="button" className="btn" disabled={Boolean(trip.met_at) || !nearArrival || view.busy} onClick={() => day("met")}>{trip.met_at ? "They met ✓" : "They met"}</button>
            <button type="button" className="btn outline" disabled={view.busy} onClick={() => day("late", `Sent to ${partner}: running late.`)}>Running late</button>
            <RideLinks />
          </p>
        </section>
      </div>
      {!trip.isRequester && <LockedNeeds trip={trip} />}
      <section className="panel sos-card">
        <div>
          <h3>Help and SOS</h3>
          <p className="muted">SOS calls emergency services and alerts your trip-share contact. We are not an emergency service.<br />{HELP_LINES}</p>
        </div>
        <button type="button" className="btn outline-danger" onClick={() => setSos(true)}>SOS</button>
      </section>
      {sos && <SosDialog trip={trip} emergency={airportOf(data.airports, trip.airport)?.emergency ?? "112"} onClose={() => setSos(false)} onFailed={notice} />}
      <p className="actions">
        <button type="button" className="btn" disabled={done || !arrived || view.busy} onClick={() => day("complete")}>{done ? "Waiting for the other person to confirm" : "Confirm trip completed"}</button>
        {!trip.met_at && (trip.isRequester
          ? <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => { if (window.confirm("Cancel this trip?")) void view.act(() => rpc("d2p_trip_request", { trip: trip.id, action: "cancel" })); }}>Cancel trip</button>
          : <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => { if (window.confirm("Step back from this trip? The family will be told.")) void view.act(() => rpc("d2p_trip_withdraw", { trip: trip.id })); }}>I can&apos;t help any more</button>)}
      </p>
      {!arrived && <p className="muted small">You can confirm completion on the arrival day.</p>}
      {trip.partner && <ReportBlock memberId={trip.partner.id} context="landra-pickup" onBlocked={() => void view.load()} />}
    </>
  );
}

/** "Pickup checklist: count bags, cart, meeting door." A tick shows at once and is undone if it can't be saved. */
function BagList({ trip, view, door }: { trip: Trip; view: View; door: string }) {
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  async function set(item: string, done: boolean) {
    setChanged((current) => ({ ...current, [item]: done }));
    if (!(await view.act(() => rpc("d2p_trip_bags_tick", { trip: trip.id, item, done })))) setChanged((current) => ({ ...current, [item]: !done }));
  }
  const items: [string, string][] = [["count_bags", "Count the bags"], ["cart", "Cart"], ["meeting_door", `Meeting door: ${door}`]];
  return <Ticks>{items.map(([key, label]) => <Check key={key} checked={changed[key] ?? Boolean(trip.bagChecklist[key])} onChange={(done) => void set(key, done)}>{label}</Check>)}</Ticks>;
}

/**
 * The call is a plain phone link, so it works even with no connection. Pressing it also alerts the match and, where
 * text messages are set up, texts the trip-share contact. The screen says what really happened.
 */
function SosDialog({ trip, emergency, onClose, onFailed }: { trip: Trip; emergency: string; onClose: () => void; onFailed: (text: string) => void }) {
  const [state, setState] = useState<{ sent: false } | { sent: true; texted: boolean | null; contact: string }>({ sent: false });
  const name = trip.agreement?.share_name || "your trip-share contact";
  const number = trip.agreement?.share_phone ?? "";
  const alert = () => {
    if (state.sent) return;
    setState({ sent: true, texted: null, contact: name });
    rpc<{ texted: boolean; contact: string }>("d2p_trip_day", { trip: trip.id, action: "sos" })
      .then((result) => setState({ sent: true, texted: result.texted, contact: result.contact || name }))
      .catch(() => { setState({ sent: true, texted: false, contact: name }); onFailed("We could not reach our server. Call and text from your phone."); });
  };
  return (
    <div className="backdrop" onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
      <div className="sos-dialog" role="alertdialog" aria-modal="true" aria-label="SOS">
        <h2>SOS</h2>
        <p>If anyone is in danger, call now. We are not an emergency service.</p>
        <a className="btn danger" autoFocus href={`tel:${emergency}`} onClick={alert}>Call {emergency} and alert {name}</a>
        {number && <a className="btn outline" href={`sms:${number}?body=${encodeURIComponent("SOS: I need help at the airport pickup. Please call me.")}`} onClick={alert}>Text {name} from my phone</a>}
        <p className="muted small" role="status">
          {!state.sent ? "" : state.texted === null ? "Alerting…" : state.texted ? `We texted ${state.contact}. Your match was alerted in the app.` : `${state.contact} has NOT been texted automatically. Use the text button or call them. Your match was alerted in the app.`}
        </p>
        <p className="muted small">{HELP_LINES}</p>
        <button type="button" className="btn outline" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Step 10 */
function Completed({ trip, view, onNew }: { trip: Trip; view: View; onNew?: () => void }) {
  const closed = trip.closed_at ? new Date(trip.closed_at).getTime() : null;
  const deleteOn = closed ? new Date(closed + 30 * 864e5).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  const partner = trip.partner ? firstName(trip.partner.name) : "";
  return (
    <>
      <StepHeader step={10} title="Trip completed" sub="Both of you confirm. Then the thank-you." />
      <section className="panel trip-star">
        <span className="star" aria-hidden="true">⭐</span>
        <h2>Trip star earned</h2>
        <p className="chips">
          {trip.scored ? <><Chip tone="orange">+20 points</Chip><Chip tone="green">Counts toward Platform-Proven</Chip></>
            : <Chip>Your trip points were already counted. Only one completed trip counts toward the 100 points.</Chip>}
        </p>
      </section>
      <p className="peer-note">🗑 {trip.needs_deleted_at ? "Needs, bag and child counts have been deleted."
        : `Needs, bag and child counts are deleted on ${deleteOn} (30 days after the trip).${trip.isRequester ? " You will get a reminder email." : ""}`}</p>
      <p className="actions">
        <button type="button" className="btn" disabled={view.busy} onClick={() => view.act(() => rpc("d2p_trip_day", { trip: trip.id, action: "thanks" }), "Thanks sent.")}>Say thanks to {partner}</button>
        <Link className="btn outline" href="/dashboard">Back to Today</Link>
      </p>
      {onNew && <p><button type="button" className="link" onClick={onNew}>Start a new trip</button></p>}
      {trip.partner && <ReportBlock memberId={trip.partner.id} context="landra-after" onBlocked={() => void view.load()} />}
    </>
  );
}

/** "Either side can still report a problem after the trip." */
function PastTrips({ data, view }: { data: State; view: View }) {
  return (
    <details className="past">
      <summary>Earlier trips ({data.past.length})</summary>
      {data.past.map((item) => (
        <div className="panel" key={item.id}>
          <p>{shortName(data.airports, item.airport)} · {dayLabel(item.arrival)} · {item.member.name} · {item.status === "completed" ? "Completed" : "Cancelled"}</p>
          <ReportBlock memberId={item.member.id} context="landra-after" onBlocked={() => void view.load()} />
        </div>
      ))}
    </details>
  );
}

/* ---------------------------------------------------------------- The helper's side */
function Helping({ data, view, onWalk }: { data: State; view: View; onWalk: () => void }) {
  return (
    <>
      {data.helping.map((trip) => (
        <div key={trip.id} className="helping">
          {trip.status === "matched" ? <SafetyCheck trip={trip} view={view} /> : trip.status === "confirmed" ? <PickupDay trip={trip} view={view} onWalk={onWalk} /> : <Completed trip={trip} view={view} />}
        </div>
      ))}
      <header className="step-head"><h1>Families looking for a companion</h1><p className="muted">Only the trip summary is shown. Needs, bags and contacts stay locked.</p></header>
      {!data.canHelp && <p className="peer-note">To offer help you must be ORCID-verified and signed in with an institutional email.</p>}
      {data.myOffers.map((offer) => (
        <section className="panel" key={offer.id}>
          <p>Your offer for {shortName(data.airports, offer.airport)} · {dayLabel(offer.arrival)} is waiting. <button type="button" className="link-danger" disabled={view.busy} onClick={() => view.act(() => rpc("d2p_trip_withdraw", { trip: offer.id }), "Offer taken back.")}>Take back offer</button></p>
        </section>
      ))}
      {data.canHelp && data.board.length === 0 && <p className="panel muted">No requests in your reach right now.</p>}
      {data.board.map((item) => <BoardCard key={item.id} item={item} airports={data.airports} view={view} />)}
    </>
  );
}

function BoardCard({ item, airports, view }: { item: BoardItem; airports: Airport[]; view: View }) {
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState({ luggage: "yes", capacity: 2, share_name: "", share_phone: "" });
  return (
    <section className="panel">
      <h3>✈️ {shortName(airports, item.airport)} · {dayLabel(item.arrival)}{item.arrivalEnd ? ` to ${dayLabel(item.arrivalEnd)}` : ""} · {labelFor(WHO, item.who)}</h3>
      <p className="muted">{item.member.name} · {memberLabel(item.member.verified)} · Meeting {item.window} · {item.help === "travel" ? "Travel with them" : "Pickup"}</p>
      <p className="chips">{item.whenKind === "last_minute" && <Chip tone="orange">Last minute</Chip>}<Chip tone={item.care === "strong" ? "green" : "grey"}>{item.care === "strong" ? "Strong care" : "Standard care"}</Chip>{item.offered && <Chip tone="green">You offered</Chip>}</p>
      {!open ? <button type="button" className="btn" onClick={() => setOpen(true)}>{item.offered ? "Update offer" : "Offer to help"}</button> : (
        <>
          <div className="pills" role="group" aria-label="Luggage">
            {[["yes", "Can help with luggage"], ["carry_on", "Carry-on only"], ["no", "No luggage help"]].map(([key, label]) => <button type="button" key={key} aria-pressed={offer.luggage === key} className={offer.luggage === key ? "pill on" : "pill"} onClick={() => setOffer({ ...offer, luggage: key })}>{label}</button>)}
          </div>
          <div className="three">
            <label className="field"><span className="field-label">Bags you can take</span><input type="number" min={0} max={20} disabled={offer.luggage === "no"} value={offer.capacity} onChange={(event) => setOffer({ ...offer, capacity: Math.min(20, Math.max(0, Math.floor(Number(event.target.value) || 0))) })} /></label>
            <label className="field"><span className="field-label">Your trip-share contact name</span><input value={offer.share_name} maxLength={100} onChange={(event) => setOffer({ ...offer, share_name: event.target.value })} /></label>
            <label className="field"><span className="field-label">Their phone, with country code</span><input type="tel" value={offer.share_phone} maxLength={30} onChange={(event) => setOffer({ ...offer, share_phone: event.target.value })} /></label>
          </div>
          <p className="muted small">Your trip-share contact is part of every offer. It is shown to the family only after both safety checks are finished. Tell this person first.</p>
          <p className="actions">
            <button type="button" className="btn" disabled={view.busy} onClick={async () => { if (await view.act(() => rpc("d2p_trip_offer", { trip: item.id, ...offer }), "Offer sent.")) setOpen(false); }}>Send offer</button>
            <button type="button" className="btn outline" onClick={() => setOpen(false)}>Cancel</button>
          </p>
        </>
      )}
      <ReportBlock memberId={item.member.id} context="landra-board" onBlocked={() => void view.load()} />
    </section>
  );
}
