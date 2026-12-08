"use client";

import { Logo } from "@/components/app/ui";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { post } from "@/components/app/data";

// so "Forgot password?" starts with the address already typed (kept in this tab only, never in the web address)
function rememberTyped(email: string) {
  try { window.sessionStorage.setItem("d2p-email", email); } catch { /* private browsing: the box starts empty */ }
}

export function SignInForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      await post("/api/doc2postdoc/auth", { action: "signin", email, password });
      window.location.assign(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign in failed.");
      setBusy(false);
    }
  }
  // For members who never set a password, or forgot it.
  async function emailLink() {
    if (!email) { setMessage("Enter your email address first."); return; }
    setBusy(true); setMessage("");
    try {
      await post("/api/doc2postdoc/auth", { action: "magiclink", email });
      setMessage("Check your email for a sign-in link.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "We could not send the email."); }
    finally { setBusy(false); }
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <Link href="/"><Logo /></Link>
        <h1>Sign in</h1>
        <label className="field"><span className="field-label">Email address</span><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label className="field"><span className="field-label">Password</span><input required minLength={8} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <p className="forgot"><Link href="/forgot-password" onClick={() => rememberTyped(email)}><u>Forgot password?</u></Link></p>
        {message && <p role="alert">{message}</p>}
        <button type="submit" className="btn" disabled={busy}>Sign in</button>
        <button type="button" className="link" disabled={busy} onClick={emailLink}>Email me a sign-in link instead</button>
        <div className="signup-panel">
          <p className="signup-lead"><strong>New to Doc2Postdoc?</strong> Registration comes first. Complete it to open your dashboard.</p>
          <Link href="/signup" className="signup-btn">Sign up</Link>
        </div>
        <p className="muted small"><Link href="/terms">Terms of Use</Link> · <Link href="/privacy">Privacy Policy</Link></p>
      </form>
    </main>
  );
}
