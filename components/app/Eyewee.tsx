"use client";

import { FormEvent, useState } from "react";
import { isFaculty, rpc, useMe, useView } from "./data";
import { askEyeweeHref, openEyeweeHref } from "./eyeweeLinks";
import { Chip, dayLabel, Eye, Loading, Note } from "./ui";

type LinkStatus = { devices: number; connectedAt: string | null };

const TOOLS = [
  ["chat", "Ask eyewee", "Chat in your own language, search PubMed, read your files and draft letters or decks."],
  ["leverage", "Gap check and Deck Studio", "Check a finding against PubMed, sequence archives and public datasets, then build decks."],
  ["documents", "Document Search", "Find and read papers."],
  ["reminders", "Lab Reminders", "Be reminded to step away and run your real experiment."],
];

/** eyewee's page in the dashboard: the way into the eyewee app, and the account link. */
export function Eyewee({ available }: { available: boolean }) {
  const { me } = useMe();
  const [question, setQuestion] = useState("");

  function ask(event: FormEvent) {
    event.preventDefault();
    if (question.trim()) window.location.assign(askEyeweeHref(question));
  }

  return (
    <>
      <header className="page-head eyewee-head">
        <Eye size={96} />
        <div><h1>eyewee</h1><p className="muted">The helper in the middle. It speeds up your work; it never replaces you.</p></div>
      </header>

      {isFaculty(me.profile) ? <Note>Coming soon: eyewee AI is not on for faculty accounts yet.</Note> : !available ? <Note>eyewee is not connected to this site yet.</Note> : (
        <>
          <form className="ask-bar" onSubmit={ask}>
            <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask eyewee: find gaps, draft a letter, prepare a talk…" aria-label="Ask eyewee" />
            <button type="submit" className="btn">Ask eyewee</button>
          </form>
          <p className="muted small">Your question opens in eyewee, ready to send. eyewee has its own early-access sign-in and daily message limit.</p>

          <div className="two">
            {TOOLS.map(([key, title, copy]) => (
              <a key={key} className="panel link-card" href={openEyeweeHref(key)}>
                <strong>{title} →</strong>
                <span className="muted">{copy}</span>
              </a>
            ))}
          </div>

          <Connection />
        </>
      )}
    </>
  );
}

function Connection() {
  const view = useView<LinkStatus>("d2p_eyewee_status", 20000);
  const connectOpen = useView<boolean>("d2p_eyewee_connect_open").data === true;
  if (!view.data) return <Loading error={view.error} />;
  const { devices, connectedAt } = view.data;
  return (
    <section className="panel">
      <h2>Your account and eyewee <Chip tone={devices ? "green" : "grey"}>{devices ? "Connected" : "Not connected"}</Chip></h2>
      <p className="muted small">
        {!connectOpen
          ? "Connecting to eyewee is not on yet."
          : devices
          ? `Connected to ${devices === 1 ? "your eyewee account" : `${devices} eyewee accounts`}${connectedAt ? `, most recently ${dayLabel(connectedAt.slice(0, 10))}` : ""}. Using eyewee there earns eyewee points here.`
          : "You choose on the next screens what happens. Using eyewee when connected earns eyewee points here."}
      </p>
      <p className="actions">
        {connectOpen && <a className="btn" href={openEyeweeHref("connect")}>{devices ? "Connect another eyewee account" : "Connect eyewee"}</a>}
        {devices > 0 && (
          <button type="button" className="btn outline-danger" disabled={view.busy}
            onClick={() => { if (window.confirm("Disconnect eyewee everywhere? What eyewee copied from your profile is removed from its memory.")) void view.act(() => rpc("d2p_eyewee_disconnect"), "eyewee disconnected."); }}>
            Disconnect everywhere
          </button>
        )}
      </p>
      <p className="muted small">When you change your profile here, eyewee picks it up the next time you open it.</p>
    </section>
  );
}
