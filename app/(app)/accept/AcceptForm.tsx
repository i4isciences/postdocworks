"use client";

import { useState } from "react";
import { AcceptanceSentence } from "@/components/app/Acceptance";
import { rpc } from "@/components/app/data";

export function AcceptForm({ next, email }: { next: string; email: string }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function accept() {
    setBusy(true);
    setProblem("");
    try {
      await rpc("d2p_accept_terms", { age_confirmed: agreed });
      window.location.assign(next);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Please try again.");
      setBusy(false);
    }
  }
  async function signOut() {
    await fetch("/api/doc2postdoc/auth", { method: "DELETE" });
    window.location.assign("/signin");
  }

  return (
    <>
      <h1>Please accept to continue</h1>
      <p className="muted small">Signed in as {email}</p>
      {/* the box starts unticked */}
      <label className="check">
        <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        <span><AcceptanceSentence /></span>
      </label>
      {problem && <p role="alert">{problem}</p>}
      <button type="button" className="btn" disabled={!agreed || busy} onClick={() => void accept()}>Continue</button>
      <button type="button" className="link" disabled={busy} onClick={() => void signOut()}>Sign out</button>
    </>
  );
}
