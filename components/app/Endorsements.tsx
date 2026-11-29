"use client";

import { rpc, useMe, useView, isFaculty } from "./data";
import { Chip, Loading, Note } from "./ui";

type Request = { id: string; name: string; role: "phd_student" | "postdoc"; field: string; institution: string; askedAt: string; answer: "endorsed" | "declined" | null };

// Fix list, item 14: a faculty member endorses a student or postdoc here. The database shows a request only to a
// faculty account signed in with the confirmed address it was sent to.
export function Endorsements() {
  const { me } = useMe();
  if (!isFaculty(me.profile)) return <Note>Endorsements are for faculty members.</Note>;
  return <Inbox />;
}

function Inbox() {
  const view = useView<Request[]>("d2p_endorsement_inbox", 60000);
  if (!view.data) return <Loading error={view.error} />;
  const answer = (id: string, endorse: boolean, name: string) => {
    if (!window.confirm(endorse ? `Endorse ${name}? This can't be undone here.` : `Decline the request from ${name}?`)) return;
    void view.act(() => rpc("d2p_answer_endorsement", { request: id, endorse }), "Your answer is saved.");
  };
  return (
    <>
      <header className="page-head"><h1>Endorsements</h1><p className="muted">Requests sent to your email address. An endorsement is your own opinion.</p></header>
      {view.data.length === 0 && <p className="panel muted">No requests right now.</p>}
      {view.data.map((item) => (
        <section className="panel" key={item.id}>
          <h2>{item.name}</h2>
          <p className="muted small">{[item.role === "postdoc" ? "Postdoc" : "PhD student", item.field, item.institution].filter(Boolean).join(" · ")}</p>
          {item.answer ? <Chip tone={item.answer === "endorsed" ? "green" : "grey"}>{item.answer === "endorsed" ? "Endorsed" : "Declined"}</Chip> : (
            <p className="actions">
              <button type="button" className="btn" disabled={view.busy} onClick={() => answer(item.id, true, item.name)}>Endorse</button>
              <button type="button" className="btn outline" disabled={view.busy} onClick={() => answer(item.id, false, item.name)}>Decline</button>
            </p>
          )}
        </section>
      ))}
    </>
  );
}
