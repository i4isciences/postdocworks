"use client";

import Link from "next/link";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { MEMBER_PRICE, REACH, SAY_HELLO, SERVICES, STAGES } from "@/lib/d2p/config";
import { DOC2POSTDOC_PILLAR_NAMES } from "@/lib/doc2postdoc/taxonomy";
import { Card, memberLabel, post, rpc, useMe, useView, type Profile } from "./data";
import { Avatar, Check, Chip, Loading, OpeningSoon, ReportBlock, StepHeader } from "./ui";
import { say } from "./speech";

// The Peerhello step-by-step design (October 21, 2026): ten screens, one for each step. The words on each screen
// are the design's. The deck's own labels ("Built", "Sample data", open decisions) are notes to the team, not
// part of a member's screen.

type Person = Card & { connection: { id: string; status: string; mine: boolean } | null };
type Side = { verified: boolean; tips: boolean; meetPublic: boolean; swap: boolean; confirmed: boolean };
type Session = {
  id: string; partner: Card; me: Side; them: Side; swapped: boolean; confirmedAt: string | null; needsMember: boolean;
  contact: { name: string; email: string; phone: string; note: string } | null;
};
type Mine = { id: string; field: string; reach: string; ring: "connections" | "wider"; status: "open" | "expired"; expires_at: string; asked: number; widerFree: number; notify_when_free: boolean };
type Invite = { id: string; field: string; member: Card };
type HelloState = { mine: Mine | null; incoming: Invite[]; sessions: Session[] };
type Connection = { id: string; status: "pending" | "accepted"; mine: boolean; member: Card };
type NetworkData = { connections: Connection[] };
type HelloView = ReturnType<typeof useView<HelloState>>;
type PeopleView = ReturnType<typeof useView<Person[]>>;

/** Which screen the member asked for. null follows what is happening: a hello for them, a session, their request. */
type Screen = null | { name: "home" | "profile" | "people" | "ask" } | { name: "connect"; id?: string } | { name: "session"; id: string };

const RING_LINE = "A peer in your field is free to talk. Want to say hello?";
const cap = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const firstName = (name: string) => name.split(" ")[0];
const isStudent = (stage: string) => stage === "doc1" || stage === "doc2";
const stageName = (stage: string) => (isStudent(stage) ? "PhD student" : STAGES.find((item) => item.code === stage)?.label ?? "Member");
/** A session still needs this member: not confirmed yet, or a swap one side has asked for. */
const unfinished = (session: Session) => !session.confirmedAt || (!session.swapped && (session.me.swap || session.them.swap));

function timeLeft(expires: string, now: number) {
  const minutes = Math.max(0, Math.ceil((new Date(expires).getTime() - now) / 60000));
  return `${Math.floor(minutes / 60)} h ${minutes % 60} m left`;
}

function reachPlace(reach: string, profile: Profile) {
  const places: Record<string, string> = {
    campus: profile.institution, department: profile.department, city: profile.city, state: profile.state_province,
    country: profile.country, continent: profile.continent,
  };
  return places[reach] ? `${cap(reach)}: ${places[reach]}` : cap(reach);
}

export function Peerhello() {
  const { me, refresh, notice } = useMe();
  const hello = useView<HelloState>("d2p_hello_state", 10000);
  const people = useView<Person[]>("d2p_people", 60000);
  const [screen, setScreen] = useState<Screen>(null);
  const verified = Boolean(me.profile.orcid_verified_at);
  const reload = () => { void hello.load(); void people.load(); void refresh(); };
  const go = (next: Screen) => { setScreen(next); window.scrollTo({ top: 0 }); };

  async function setOptIn(value: boolean) {
    try { await rpc("d2p_save_profile", { p: { say_hello_opt_in: value } }); await refresh(); }
    catch (error) { notice(error instanceof Error ? error.message : "Unable to save."); }
  }

  if (!hello.data) return <div className="peer"><Loading error={hello.error} /></div>;
  const { incoming, sessions, mine } = hello.data;
  const waitingSession = sessions.find(unfinished);
  const hasProfile = Boolean(me.profile.stage_code && me.profile.pillar);
  // "Say hello" goes to the match profile first when the field or stage is missing.
  const ask = () => go({ name: hasProfile ? "ask" : "profile" });
  const home = () => go({ name: "home" });
  const back = <p className="peer-back"><button type="button" className="link" onClick={home}>← {SERVICES.matching.name}</button></p>;

  let body: ReactNode;
  const chosenSession = screen?.name === "session" ? sessions.find((item) => item.id === screen.id) : undefined;
  // In order: a hello for the member, their own open request, then a session that still needs them.
  const auto = screen !== null ? null : incoming.length ? "ring" : mine?.status === "open" ? "waiting" : waitingSession ? "session" : mine ? "waiting" : null;
  if (chosenSession || auto === "session") {
    const session = (chosenSession ?? waitingSession) as Session;
    // Once the member acts, the screen stays on this session, so "Session confirmed by both" is seen.
    body = <><SessionSteps key={session.id} session={session} view={hello} onStay={() => setScreen({ name: "session", id: session.id })} onBlocked={() => { go(null); reload(); }} />{back}</>;
  } else if (auto === "ring") {
    body = <><Ring invites={incoming} view={hello} onBlocked={reload} />{back}</>;
  } else if (auto === "waiting" && mine) {
    body = <><Waiting mine={mine} view={hello} onDone={home} />{back}</>;
  } else if (screen?.name === "profile") {
    body = <>{<MatchLayers onDone={() => go({ name: "people" })} />}{back}</>;
  } else if (screen?.name === "people") {
    body = <>{<People view={people} onBlocked={reload} onOpen={(id) => go({ name: "connect", id })} onProfile={() => go({ name: "profile" })} />}{back}</>;
  } else if (screen?.name === "connect") {
    body = <>{<Connect people={people} focus={screen.id} onBlocked={reload} />}<p className="peer-back"><button type="button" className="link" onClick={() => go({ name: "people" })}>← People in your field</button> <button type="button" className="link" onClick={ask}>{SAY_HELLO} →</button></p></>;
  } else if (screen?.name === "ask") {
    body = <>{<Ask view={hello} blocked={(me.open.matching && !verified) || Boolean(mine?.status === "open")} onSent={() => go(null)} onCancel={home} />}{back}</>;
  } else {
    // Step 1: the service page
    const names = (people.data ?? []).slice(0, 3);
    body = (
      <>
        <StepHeader step={1} title={SERVICES.matching.name} sub="Find the right person fast." />
        {!me.open.matching && <p className="peer-note">{SERVICES.matching.name} opens soon. You can explore every step and set up your profile now.</p>}
        {(incoming.length > 0 || waitingSession || mine) && (
          <p className="peer-note">
            {incoming.length > 0 ? "Someone says hello to you." : waitingSession ? `Your session with ${waitingSession.partner.name} is waiting.` : mine?.status === "open" ? "Your hello is waiting for a reply." : "Nobody answered your last hello."}
            {" "}<button type="button" className="link" onClick={() => go(null)}>Open it</button>
          </p>
        )}
        <div className="two">
          <section className="panel">
            <h2>{SAY_HELLO}</h2>
            <p className="muted">Ask for a quick chat with someone in your field. Your accepted connections are asked first, for 2 hours.</p>
            <button type="button" className="btn" disabled={(me.open.matching && !verified) || mine?.status === "open"} onClick={ask}>{SAY_HELLO}</button>
            <Check checked={me.profile.say_hello_opt_in} onChange={setOptIn}>Let people say hello to me</Check>
            {me.open.matching && !verified && <p className="muted small">{SAY_HELLO} opens once you are <Link href="/dashboard/profile#identity">ORCID-verified</Link>.</p>}
          </section>
          <section className="panel">
            <h2><button type="button" className="card-link" onClick={() => go({ name: "people" })}>People in your field</button></h2>
            <p className="muted">Ranked by shared keywords, then same field, then recent activity.</p>
            {!people.data ? <Loading error={people.error} />
              : names.length ? <p className="chips">{names.map((person) => <button type="button" key={person.id} className="chip chip-green" onClick={() => go({ name: "people" })}>{person.name}</button>)}</p>
              : <p className="muted small">{hasProfile ? "No one in your field yet." : "Add your field and stage to see people."}</p>}
          </section>
        </div>
        <p className="peer-back">
          <button type="button" className="link" onClick={() => go({ name: "profile" })}>Your match profile →</button>{" "}
          <button type="button" className="link" onClick={() => go({ name: "connect" })}>Connect with someone →</button>
          {sessions.filter((item) => !unfinished(item)).slice(0, 3).map((item) => <button type="button" key={item.id} className="link" onClick={() => go({ name: "session", id: item.id })}>Session with {item.partner.name} →</button>)}
        </p>
      </>
    );
  }

  return <div className="peer">{body}</div>;
}

/** Step 2: Your match profile. */
function MatchLayers({ onDone }: { onDone: () => void }) {
  const { me, refresh, notice } = useMe();
  const profile = me.profile;
  const [field, setField] = useState(profile.pillar);
  const [stage, setStage] = useState(profile.stage_code);
  const [thesis, setThesis] = useState(profile.thesis_topic);
  const [busy, setBusy] = useState("");
  // The role is chosen at sign-up, so only the stages that belong to it can be picked.
  const allowed = !profile.signup_completed_at && !profile.stage_code ? ["doc1", "doc2", "postdoc"]
    : profile.role === "faculty" ? ["faculty"] : profile.role === "postdoc" ? ["postdoc"] : ["doc1", "doc2"];
  const canRead = Boolean(profile.orcid_verified_at || profile.pubmed_verified_at);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!field || !stage) { notice("Choose your broad field and stage."); return; }
    setBusy("save");
    try {
      await rpc("d2p_save_profile", { p: { pillar: field, stage_code: stage, thesis_topic: thesis } });
      await refresh();
      notice("Match profile saved.");
      onDone();
    } catch (error) { notice(error instanceof Error ? error.message : "Unable to save."); }
    finally { setBusy(""); }
  }
  async function readKeywords() {
    setBusy("keywords");
    try {
      const result = await post<{ keywords: string[] }>("/api/d2p/keywords");
      await refresh();
      notice(result.keywords.length ? "Focus keywords updated." : "No keywords were found on ORCID or PubMed.");
    } catch (error) { notice(error instanceof Error ? error.message : "Unable to fetch keywords."); }
    finally { setBusy(""); }
  }

  return (
    <>
      <StepHeader step={2} title="Your match profile" sub="Optional layers. Matching needs no badge." />
      <div className="two">
        <form className="panel" onSubmit={save}>
          <label className="field"><span className="field-label">Broad field (12 fields)</span>
            <select value={field} onChange={(event) => setField(event.target.value)}><option value="">Select one</option>{DOC2POSTDOC_PILLAR_NAMES.map((name) => <option key={name}>{name}</option>)}</select>
          </label>
          <div className="field"><span className="field-label">Stage</span>
            <div className="pills" role="radiogroup" aria-label="Stage">
              {STAGES.map((item) => <button key={item.code} type="button" role="radio" aria-checked={stage === item.code} disabled={!allowed.includes(item.code)}
                className={stage === item.code ? "pill on" : "pill"} onClick={() => setStage(item.code)}>{item.label}</button>)}
            </div>
          </div>
          {(isStudent(stage) || profile.role === "phd_student") && (
            <label className="field"><span className="field-label">Thesis topic (students)</span><input value={thesis} maxLength={300} onChange={(event) => setThesis(event.target.value)} /></label>
          )}
          <p className="actions"><button type="submit" className="btn" disabled={busy !== ""}>{busy === "save" ? "Saving…" : "Save"}</button></p>
        </form>
        <section className="panel">
          <span className="field-label">Focus keywords (from ORCID and PubMed)</span>
          {profile.focus_keywords.length ? <p className="chips">{profile.focus_keywords.map((word) => <Chip key={word} tone="green">{word}</Chip>)}</p>
            : <p className="muted small">{canRead ? "None yet." : "They appear once your ORCID iD or PubMed ID is verified."}</p>}
          {canRead && <p><button type="button" className="link" disabled={busy !== ""} onClick={() => void readKeywords()}>{busy === "keywords" ? "Reading…" : "Refresh from ORCID and PubMed"}</button></p>}
          <span className="field-label">Optional</span>
          <p className="muted">Languages, US region, hobbies, memberships, marital status, diet. Each has &quot;prefer not to say&quot;.</p>
          <p><Link className="link" href="/dashboard/profile#match">Add the optional details →</Link></p>
        </section>
      </div>
    </>
  );
}

function PeerChips({ card }: { card: Card }) {
  return (
    <p className="chips">
      <Chip tone={card.verified ? "green" : "gold"}>{memberLabel(card.verified)}</Chip>
      {card.badges.includes("Publication-Verified") && <Chip tone="green">Publication-Verified</Chip>}
      {card.badges.includes("Faculty-Endorsed") && <Chip tone="gold">Faculty-Endorsed</Chip>}
      {card.badges.includes("Platform-Proven") && <Chip tone="purple">Platform-Proven</Chip>}
      {card.shared.length > 0 && <Chip tone="orange">Shares: {card.shared.join(", ")}</Chip>}
    </p>
  );
}

/** One person: the same card on every step that shows someone. No contact details are ever on it. */
function PeerCard({ card, detail, children }: { card: Card; detail?: string; children: ReactNode }) {
  return (
    <article className="peer-person">
      <Avatar name={card.name} />
      <div className="peer-who">
        <p><strong>{card.name}</strong> <span className="muted">· {stageName(card.stage)}{card.institution ? ` · ${card.institution}` : ""}</span></p>
        <PeerChips card={card} />
        {detail !== undefined && <p className="muted">{detail}</p>}
      </div>
      <div className="peer-do">{children}</div>
    </article>
  );
}

/** Step 3: People in your field. */
function People({ view, onBlocked, onOpen, onProfile }: { view: PeopleView; onBlocked: () => void; onOpen: (id: string) => void; onProfile: () => void }) {
  const { me } = useMe();
  async function connect(id: string) {
    if (await view.act(() => rpc("d2p_connect", { target: id }), "Connection request sent.")) onOpen(id);
  }
  return (
    <>
      <StepHeader step={3} title="People in your field" sub="Ranked by shared keywords. Badges show who is verified." />
      {(!me.profile.stage_code || !me.profile.pillar) && <p className="peer-note"><button type="button" className="link" onClick={onProfile}>Set your broad field and stage in your match profile</button> to see people. Matching needs no badge.</p>}
      {!view.data ? <Loading error={view.error} /> : view.data.length === 0 ? <p className="panel muted">No one in your field yet. Invite a peer or a mentor from <Link className="link" href="/dashboard/settings">Settings</Link>.</p>
        : view.data.map((person) => (
          <PeerCard key={person.id} card={person} detail={person.shared.length ? person.languages : "No shared keywords yet"}>
            {!person.connection && <button type="button" className="btn" disabled={view.busy} onClick={() => void connect(person.id)}>Connect</button>}
            {person.connection?.status === "pending" && <button type="button" className="btn outline" onClick={() => onOpen(person.id)}>{person.connection.mine ? "Requested" : "Answer"}</button>}
            {person.connection?.status === "accepted" && <Chip tone="green">Connected</Chip>}
            {person.connection?.status === "declined" && <Chip>Not connected</Chip>}
            <ReportBlock memberId={person.id} context="peerhello" onBlocked={onBlocked} />
          </PeerCard>
        ))}
    </>
  );
}

/** Step 4: Connect with someone. */
function Connect({ people, focus, onBlocked }: { people: PeopleView; focus?: string; onBlocked: () => void }) {
  const { me } = useMe();
  const view = useView<NetworkData>("d2p_network", 15000);
  const blocked = () => { void view.load(); onBlocked(); };
  const act = (id: string, action: string) => view.act(async () => { await rpc("d2p_connection_action", { connection: id, action }); await people.load(); });
  const pending = view.data?.connections.filter((item) => item.status === "pending") ?? [];
  const sent = pending.filter((item) => item.mine);
  const received = pending.filter((item) => !item.mine);
  const request = sent.find((item) => item.member.id === focus) ?? sent[0];
  const incoming = received.find((item) => item.member.id === focus) ?? received[0];
  const accepted = view.data?.connections.find((item) => item.status === "accepted" && item.member.id === focus);
  const kind = (stage: string) => (stage === "faculty" ? "Faculty" : stage === "postdoc" && isStudent(me.profile.stage_code) ? "Mentor" : "Peer");
  const { peers, mentors, faculty } = me.network;

  return (
    <>
      <StepHeader step={4} title="Connect with someone" sub="They accept first. Then you are connected." />
      {!view.data ? <Loading error={view.error} /> : (
        <div className="two">
          <section className="panel">
            {request ? (
              <>
                <h2>Request sent to {request.member.name}</h2>
                <p className="muted">{kind(request.member.stage)} connection · waiting for their answer</p>
                <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => void act(request.id, "withdraw")}>Withdraw</button>
                {sent.length > 1 && <p className="muted small">{sent.length - 1} more waiting, listed in <Link className="link" href="/dashboard/network">My network</Link>.</p>}
                <ReportBlock memberId={request.member.id} context="connect" onBlocked={blocked} />
              </>
            ) : accepted ? (
              <>
                <h2>You are connected to {accepted.member.name}</h2>
                <p className="muted">{kind(accepted.member.stage)} connection</p>
                <ReportBlock memberId={accepted.member.id} context="connect" onBlocked={blocked} />
              </>
            ) : (
              <>
                <h2>No request waiting</h2>
                <p className="muted">Send one from People in your field.</p>
              </>
            )}
          </section>
          <section className="panel">
            <h2><Link href="/dashboard/network">My network</Link></h2>
            <p className="muted">{peers} peer{peers === 1 ? "" : "s"} · {mentors} mentor{mentors === 1 ? "" : "s"} · {faculty} faculty</p>
            {incoming ? (
              <>
                <p><strong>{incoming.member.name}</strong> <span className="muted">wants to connect</span></p>
                <p className="chips">
                  <button type="button" className="chip chip-green" disabled={view.busy} onClick={() => void act(incoming.id, "accept")}>Accept</button>
                  <button type="button" className="chip chip-gold" disabled={view.busy} onClick={() => void act(incoming.id, "decline")}>Decline</button>
                </p>
                <ReportBlock memberId={incoming.member.id} context="connect" onBlocked={blocked} />
              </>
            ) : (
              <p className="chips">
                <Link className="chip chip-green" href="/dashboard/network">Accept</Link>
                <Link className="chip chip-gold" href="/dashboard/network">Decline</Link>
                <Link className="chip chip-orange" href="/dashboard/network">Block</Link>
              </p>
            )}
          </section>
        </div>
      )}
      <p className="peer-note">🛡 No contact details here. Report and Block are on every card. Blocked pairs never see each other.</p>
    </>
  );
}

/** Step 5: Say hello, field and reach. */
function Ask({ view, blocked, onSent, onCancel }: { view: HelloView; blocked: boolean; onSent: () => void; onCancel: () => void }) {
  const { me } = useMe();
  const [field, setField] = useState(me.profile.pillar || DOC2POSTDOC_PILLAR_NAMES[0]);
  // The design pack's default; the member can narrow it.
  const [reach, setReach] = useState("world");
  const [soon, setSoon] = useState(false);
  return (
    <>
      <StepHeader step={5} title={SAY_HELLO} sub="Choose your field and how far to reach." />
      <section className="panel">
        <label className="field"><span className="field-label">Field</span>
          <select value={field} onChange={(event) => setField(event.target.value)}>{DOC2POSTDOC_PILLAR_NAMES.map((name) => <option key={name}>{name}</option>)}</select>
        </label>
        <div className="field"><span className="field-label">Reach</span>
          <div className="pills" role="radiogroup" aria-label="Reach">
            {REACH.map((value) => <button key={value} type="button" role="radio" aria-checked={reach === value} className={reach === value ? "pill on" : "pill"} onClick={() => setReach(value)}>{cap(value)}</button>)}
          </div>
        </div>
        <p className="muted">Your accepted connections are asked first, all at once, for 2 hours. First to accept wins. No pressure wording, no penalty for saying no.</p>
        <p className="actions">
          <button type="button" className="btn" disabled={blocked || view.busy} onClick={async () => { if (!me.open.matching) { setSoon(true); return; } if (await view.act(() => rpc("d2p_say_hello", { f: field, reach }))) onSent(); }}>{SAY_HELLO}</button>
          <button type="button" className="btn outline" onClick={onCancel}>Cancel</button>
        </p>
        {soon && !me.open.matching && <OpeningSoon name={SERVICES.matching.name} />}
        {me.open.matching && !me.profile.orcid_verified_at && <p className="muted small">{SAY_HELLO} opens once you are <Link className="link" href="/dashboard/profile#identity">ORCID-verified</Link>.</p>}
      </section>
    </>
  );
}

/** Steps 6 and 8: waiting for a reply, and nobody answered. */
function Waiting({ mine, view, onDone }: { mine: Mine; view: HelloView; onDone: () => void }) {
  const { me } = useMe();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer); }, []);
  const action = (name: string, success?: string) => view.act(() => rpc("d2p_hello_action", { hello: mine.id, action: name }), success);
  const cancel = async () => { if (await action("cancel")) onDone(); };

  if (mine.status === "open") {
    const asked = mine.ring === "wider"
      ? `Asked ${mine.asked} ${mine.asked === 1 ? "person" : "people"} in the wider ring who ${mine.asked === 1 ? "is" : "are"} free right now`
      : `Asked ${mine.asked} connection${mine.asked === 1 ? "" : "s"} who ${mine.asked === 1 ? "is" : "are"} free right now`;
    return (
      <>
        <StepHeader step={6} title="Waiting for a reply" sub="2 hours. You can leave this page." />
        <section className="panel hello-sent">
          <span className="hand" aria-hidden="true">✋</span>
          <div>
            <h2>Hello sent in {mine.field} · {reachPlace(mine.reach, me.profile)}</h2>
            <p className="muted">{asked}</p>
            <Chip tone="gold">{timeLeft(mine.expires_at, now)}</Chip>
          </div>
        </section>
        <div className="two">
          <section className="panel"><h3>We tell you</h3><p className="muted">Push first, email as backup. No repeated pings.</p><p><Link className="link" href="/dashboard/settings#notifications">Notification settings</Link></p></section>
          <section className="panel"><h3>You can</h3><p className="muted">Cancel any time. One open request at a time.</p><p><button type="button" className="link-danger" disabled={view.busy} onClick={() => void cancel()}>Cancel request</button></p></section>
        </div>
      </>
    );
  }

  const asked = mine.ring === "wider";
  const opens = !asked && mine.widerFree >= 3;
  return (
    <>
      <StepHeader step={8} title="Nobody answered" sub="The wider ring opens only when 3 or more people are free." />
      <div className="two">
        <section className="panel ring-open">
          <h2>Wider ring opens</h2>
          <p className="muted">3 or more people are free in your field. The people asked are not your connections, and they opted in to wider requests.</p>
          <p><Chip tone="gold">Another 2 hours</Chip></p>
          {opens && <button type="button" className="btn" disabled={view.busy} onClick={() => void view.act(() => rpc("d2p_widen", { hello: mine.id }))}>Open the wider ring</button>}
        </section>
        <section className="panel ring-closed">
          <h2>Wider ring stays closed</h2>
          <p className="muted">Fewer than 3 are free. We do not broadcast to strangers.</p>
          {!opens && !asked && (mine.notify_when_free ? <p className="small">We will tell you when someone is free.</p>
            : <button type="button" className="btn" disabled={view.busy} onClick={() => void action("notify", "We will tell you when someone is free.")}>Tell me when someone is free</button>)}
          {asked && <p className="small">The wider ring has been asked for this hello. You can close it and say hello again.</p>}
        </section>
      </div>
      <p><button type="button" className="link" disabled={view.busy} onClick={() => void cancel()}>Close this request</button></p>
    </>
  );
}

/** eyewee says the line once for each hello, in this browser's voice. The eye plays it again. */
function speakOnce(invites: Invite[]) {
  try {
    const fresh = invites.filter((invite) => !window.sessionStorage.getItem(`d2p-said-${invite.id}`));
    if (!fresh.length) return;
    fresh.forEach((invite) => window.sessionStorage.setItem(`d2p-said-${invite.id}`, "1"));
    say(RING_LINE);
  } catch { /* a browser without storage or speech just shows the words */ }
}

/** Step 7: Someone says hello to you. */
function Ring({ invites, view, onBlocked }: { invites: Invite[]; view: HelloView; onBlocked: () => void }) {
  const { notice } = useMe();
  useEffect(() => { speakOnce(invites); }, [invites]);
  const answer = (id: string, accept: boolean) => view.act(async () => {
    const result = await rpc<{ taken: boolean }>("d2p_answer_hello", { hello: id, accept });
    if (result.taken) notice("Someone else accepted first. It was taken.");
  });
  return (
    <>
      <StepHeader step={7} title="Someone says hello to you" sub="eyewee tells you in its own voice. Say yes, or ignore it." />
      <section className="peer-person eyewee-says">
        <button type="button" className="eyewee-dot" aria-label="Hear eyewee say it" title="Hear it" onClick={() => say(RING_LINE)}><span aria-hidden="true">👁</span></button>
        <div className="peer-who"><p><strong>eyewee</strong></p><p className="muted">“{RING_LINE}”</p></div>
      </section>
      {invites.map((invite) => (
        <PeerCard key={invite.id} card={invite.member}>
          <div className="peer-answer">
            <button type="button" className="btn" disabled={view.busy} onClick={() => void answer(invite.id, true)}>Accept</button>
            <button type="button" className="btn outline" disabled={view.busy} onClick={() => void answer(invite.id, false)}>Not now</button>
          </div>
          <ReportBlock memberId={invite.member.id} context="hello" onBlocked={onBlocked} />
        </PeerCard>
      ))}
      <p className="peer-note">🙂 &quot;Not now&quot; costs nothing. Only available members are asked (verified, opted in, active in the last 14 days).</p>
    </>
  );
}

/** Steps 9 and 10: the safety check for both sides, then swap, confirm and earn. */
function SessionSteps({ session, view, onStay, onBlocked }: { session: Session; view: HelloView; onStay: () => void; onBlocked: () => void }) {
  const { me: self, them, partner } = session;
  const act = (action: string, success?: string) => { onStay(); return view.act(() => rpc("d2p_session_action", { session: session.id, action }), success); };
  const checked = self.tips && self.meetPublic && them.tips && them.meetPublic;
  const name = firstName(partner.name);
  const safety = (
    <div className="peer-safety">
      <ReportBlock memberId={partner.id} context="session" onBlocked={onBlocked} />
    </div>
  );

  if (!checked) {
    const column = (title: string, side: Side, mine: boolean) => {
      const done = [side.verified, side.tips, side.meetPublic].filter(Boolean).length;
      return (
        <section className="panel checks">
          <h2>{title} <Chip tone={done >= 2 ? "green" : "gold"}>{done} of 3 done</Chip></h2>
          <Check checked={side.verified}>ORCID-verified</Check>
          <Check checked={side.tips} onChange={mine && !side.tips ? () => void act("tips") : undefined}>Safety tips read and ticked</Check>
          <Check checked={side.meetPublic} onChange={mine && !side.meetPublic ? () => void act("public") : undefined}>Agree to meet in public first</Check>
        </section>
      );
    };
    return (
      <>
        <StepHeader step={9} title={`${name} accepted`} sub="A short safety check for both of you comes first." />
        <div className="two">{column("You", self, true)}{column(name, them, false)}</div>
        <p className="peer-note">🔔 Never pay in advance, meet in public first, tell someone.</p>
        {safety}
      </>
    );
  }

  return (
    <>
      <StepHeader step={10} title="Swap details, confirm, earn" sub="Contact swap is the Member plan moment." />
      <div className="two">
        <section className="panel">
          <h2>Swap contact details</h2>
          {session.contact ? (
            <p className="contact">{session.contact.name}<br /><a className="link" href={`mailto:${session.contact.email}`}>{session.contact.email}</a>
              {session.contact.phone && <><br />{session.contact.phone}</>}{session.contact.note && <><br />{session.contact.note}</>}</p>
          ) : (
            <>
              <p className="muted">Both people agree. Only the fact of the swap is stored, never message text. Member plan: {MEMBER_PRICE}.</p>
              {session.needsMember ? <p className="small">You both agreed. A <Link className="link" href="/dashboard/plan">Member plan</Link> on one side unlocks the swap.</p>
                : self.swap ? <p className="small">You agreed. Waiting for {name}.</p>
                : them.swap ? <p className="small">{name} agreed to swap.</p> : null}
              {!(self.verified && them.verified) && <p className="small">Both of you must be ORCID-verified to swap details.</p>}
              <button type="button" className="btn" disabled={!(self.verified && them.verified) || view.busy || (self.swap && !session.needsMember)} onClick={() => void act("swap")}>{session.needsMember ? "Check again" : "Request swap"}</button>
            </>
          )}
        </section>
        <section className={session.confirmedAt ? "panel earn" : "panel earn waiting"}>
          <span className="star" aria-hidden="true">⭐</span>
          <h2>{session.confirmedAt ? "Session confirmed by both" : "Did the session happen?"}</h2>
          <p><Chip tone="orange">+20 points each</Chip></p>
          <p className="muted">Once per different partner. 100 points in 90 days earns Platform-Proven.</p>
          {!session.confirmedAt && <button type="button" className="btn" disabled={self.confirmed || view.busy} onClick={() => void act("confirm")}>{self.confirmed ? `Waiting for ${name}` : "Confirm session"}</button>}
          <p><button type="button" className="link" disabled={view.busy} onClick={() => void act("thanks", "Thanks sent.")}>Say thanks</button></p>
        </section>
      </div>
      {safety}
    </>
  );
}
