"use client";

import Link from "next/link";
import { useSyncExternalStore, useState } from "react";
import { MEMBER_PRICE, SERVICES } from "@/lib/d2p/config";
import { Card, isFaculty, rpc, useMe, useView } from "./data";
import { Check, Chip, Loading, PersonRow, ReportBlock } from "./ui";
import { PushSettings } from "./PushSettings";

type Connection = { id: string; status: "pending" | "accepted"; mine: boolean; endorsed: boolean; member: Card };
type NetworkData = { connections: Connection[]; blocked: { id: string; name: string }[] };

export function Network() {
  const { me } = useMe();
  const view = useView<NetworkData>("d2p_network", 20000);
  if (!view.data) return <Loading error={view.error} />;
  const { connections, blocked } = view.data;
  const act = (id: string, action: string) => view.act(() => rpc("d2p_connection_action", { connection: id, action }));
  const waiting = connections.filter((item) => item.status === "pending" && !item.mine);
  const sent = connections.filter((item) => item.status === "pending" && item.mine);
  const accepted = connections.filter((item) => item.status === "accepted");
  // Peers, mentors and faculty, relative to the member's own stage.
  const student = me.profile.stage_code === "doc1" || me.profile.stage_code === "doc2";
  const groups: [string, Connection[]][] = [
    ["Peers", accepted.filter((item) => item.member.stage !== "faculty" && !(student && item.member.stage === "postdoc"))],
    ["Mentors", accepted.filter((item) => student && item.member.stage === "postdoc")],
    ["Faculty", accepted.filter((item) => item.member.stage === "faculty")],
  ];

  return (
    <>
      <header className="page-head"><h1>My network</h1><p className="muted">{me.network.peers} peers · {me.network.mentors} mentors · {me.network.faculty} faculty</p></header>
      {waiting.length > 0 && <h2>Waiting for your answer</h2>}
      {waiting.map((item) => (
        <PersonRow key={item.id} card={item.member}>
          <button type="button" className="btn" disabled={view.busy} onClick={() => act(item.id, "accept")}>Accept</button>
          <button type="button" className="btn outline" disabled={view.busy} onClick={() => act(item.id, "decline")}>Decline</button>
          <ReportBlock memberId={item.member.id} context="network" onBlocked={() => void view.load()} />
        </PersonRow>
      ))}
      {sent.length > 0 && <h2>Requests you sent</h2>}
      {sent.map((item) => (
        <PersonRow key={item.id} card={item.member} detail="Waiting for an answer">
          <button type="button" className="btn outline-danger" disabled={view.busy} onClick={() => act(item.id, "withdraw")}>Withdraw</button>
          <ReportBlock memberId={item.member.id} context="network" onBlocked={() => void view.load()} />
        </PersonRow>
      ))}
      {accepted.length === 0 && <p className="panel muted">No accepted connections yet. <Link href={SERVICES.matching.href}>Find people in your field</Link>.</p>}
      {groups.filter(([, items]) => items.length > 0).map(([title, items]) => (
        <section key={title}>
          <h2>{title}</h2>
          {items.map((item) => (
            <PersonRow key={item.id} card={item.member}>
              {item.endorsed ? <Chip tone="green">Endorsed</Chip> : <button type="button" className="btn outline" disabled={view.busy} onClick={() => view.act(() => rpc("d2p_endorse", { target: item.member.id }), "Endorsement saved.")}>Endorse</button>}
              <ReportBlock memberId={item.member.id} context="network" onBlocked={() => void view.load()} />
            </PersonRow>
          ))}
        </section>
      ))}
      {blocked.length > 0 && (
        <section className="panel">
          <h2>Blocked</h2>
          {blocked.map((item) => <p key={item.id}>{item.name} <button type="button" className="link" onClick={() => view.act(() => rpc("d2p_block", { target: item.id, undo: true }))}>Unblock</button></p>)}
        </section>
      )}
    </>
  );
}

export function Plan() {
  const { me } = useMe();
  const member = me.profile.plan === "member";
  if (isFaculty(me.profile)) {
    return (
      <>
        <header className="page-head"><h1>Plan and billing</h1></header>
        <section className="panel"><h2>Free</h2><p>Faculty accounts are free during the free phase. No payment is taken.</p></section>
      </>
    );
  }
  return (
    <>
      <header className="page-head"><h1>Plan and billing</h1><p className="muted">You are on the {member ? "Member" : "Free"} plan.</p></header>
      <div className="two">
        <section className="panel"><h2>Free</h2><p>Free to join, match, ring and use eyewee within a limit.</p>{!member && <Chip tone="green">Your plan</Chip>}</section>
        <section className="panel"><h2>Member · {MEMBER_PRICE}</h2><p>Unlocks contact exchange. {SERVICES.travel.name} is included.</p>{member ? <Chip tone="green">Your plan</Chip> : <><button type="button" className="btn" disabled>Upgrade</button><p className="muted small">Billing is not open yet. No payment is taken.</p></>}</section>
      </div>
      <p className="panel muted small">Swapping details needs both members ORCID-verified, a short safety check and the Member plan. Details are shown to both together; no message text is kept.</p>
    </>
  );
}

const subscribeTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};

export function Settings() {
  const { me, refresh, notice } = useMe();
  const theme = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.theme ?? "device", () => "device");
  const [phone, setPhone] = useState(me.contact.phone);
  const [contactNote, setContactNote] = useState(me.contact.note);
  const save = (p: object) => rpc("d2p_save_profile", { p }).then(refresh).then(() => notice("Saved.")).catch((error: Error) => notice(error.message));

  function chooseTheme(value: string) {
    if (value === "device") { delete document.documentElement.dataset.theme; window.localStorage.removeItem("d2p-theme"); }
    else { document.documentElement.dataset.theme = value; window.localStorage.setItem("d2p-theme", value); }
  }

  return (
    <>
      <header className="page-head"><h1>Settings</h1></header>
      <section className="panel">
        <h2>Appearance</h2>
        <label className="field"><span className="field-label">Light or dark</span><select value={theme} onChange={(event) => chooseTheme(event.target.value)}><option value="device">Follow the device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
      </section>
      <PushSettings />
      <section className="panel">
        <h2>Availability</h2>
        <Check checked={me.profile.say_hello_opt_in} onChange={(value) => void save({ say_hello_opt_in: value })}>Let people say hello to me</Check>
        <Check checked={me.profile.broadcast_opt_in} onChange={(value) => void save({ broadcast_opt_in: value })}>Also include me in the wider ring (requests from people who are not my connections)</Check>
      </section>
      <section className="panel">
        <h2>Contact details to swap</h2>
        <p className="muted small">Your account email ({me.contact.email}) and these are shown only after a completed safety check, to both people at the same moment.</p>
        <label className="field"><span className="field-label">Phone (optional)</span><input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        <label className="field"><span className="field-label">Anything else, e.g. preferred app (optional)</span><input value={contactNote} onChange={(event) => setContactNote(event.target.value)} /></label>
        <button type="button" className="btn" onClick={() => void save({ phone, contact_note: contactNote })}>Save contact details</button>
      </section>
      <section className="panel">
        <h2>Invite a peer or a mentor</h2>
        <p className="muted small">You earn 25 points when someone you invite is verified and active.</p>
        <button type="button" className="btn outline" onClick={() => navigator.clipboard.writeText(`${window.location.origin}/signup?ref=${me.profile.referral_code}`).then(() => notice("Invite link copied."))}>Copy invite link</button>
      </section>
      <section className="panel">
        <h2>Password</h2>
        <p className="muted small">We email you a link to choose a new one. Use this too if you have never set a password.</p>
        <Link className="btn outline" href="/forgot-password">Change password</Link>
      </section>
      <p><button type="button" className="btn outline" onClick={() => void fetch("/api/doc2postdoc/auth", { method: "DELETE" }).then(() => window.location.assign("/signin"))}>Log out</button></p>
      <p><Link href="/terms">Terms of Use</Link> · <Link href="/privacy">Privacy Policy</Link></p>
    </>
  );
}
