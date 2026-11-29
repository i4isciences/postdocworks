"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { post } from "@/components/app/data";
import { Logo } from "@/components/app/ui";

export function ResetForm({ email }: { email: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) { setMessage("The two passwords do not match."); return; }
    setBusy(true); setMessage("");
    try { await post("/api/doc2postdoc/auth", { action: "setPassword", password }); setDone(true); }
    catch (error) { setMessage(error instanceof Error ? error.message : "We could not set your password."); }
    finally { setBusy(false); }
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <Link href="/"><Logo /></Link>
        {done ? (
          <>
            <h1>Password saved</h1>
            <p>Use it with {email} the next time you sign in. Other devices have been signed out.</p>
            <a className="btn" href="/dashboard">Go to my dashboard</a>
          </>
        ) : (
          <>
            <h1>Choose a new password</h1>
            <p className="muted">{email}</p>
            {/* lets a password manager save the new password against the right account */}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <label className="field"><span className="field-label">New password (at least 8 characters)</span><input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <label className="field"><span className="field-label">Type it again</span><input required minLength={8} type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
            {message && <p role="alert">{message}</p>}
            <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
          </>
        )}
      </form>
    </main>
  );
}
