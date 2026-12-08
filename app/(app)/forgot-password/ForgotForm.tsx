"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { post } from "@/components/app/data";
import { Logo } from "@/components/app/ui";

export function ForgotForm({ expired }: { expired: boolean }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(expired ? "That link has expired. Ask for a new one." : "");

  useEffect(() => {
    const timer = setTimeout(() => {
      try { const typed = window.sessionStorage.getItem("d2p-email"); if (typed) setEmail((current) => current || typed); } catch { /* nothing to carry over */ }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function run(task: () => Promise<void>, fallback: string) {
    setBusy(true); setMessage("");
    try { await task(); }
    catch (error) { setMessage(error instanceof Error ? error.message : fallback); }
    finally { setBusy(false); }
  }
  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { await post("/api/doc2postdoc/auth", { action: "forgot", email }); setSent(true); }, "We could not send the email.");
  };
  const useCode = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { await post("/api/auth/verify-code", { email, token: code }); window.location.assign("/reset-password"); }, "That code did not work.");
  };

  return (
    <main className="auth-page">
      {!sent ? (
        <form className="auth-card" onSubmit={send}>
          <Link href="/"><Logo /></Link>
          <h1>Forgot password?</h1>
          <p className="muted">Enter your account email and we will send you a link to choose a new password.</p>
          <label className="field"><span className="field-label">Email address</span><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          {message && <p role="alert">{message}</p>}
          <button type="submit" className="btn" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
          <p><Link href="/signin"><u>Back to sign in</u></Link></p>
        </form>
      ) : (
        <form className="auth-card" onSubmit={useCode}>
          <Link href="/"><Logo /></Link>
          <h1>Check your email</h1>
          <p>If <strong>{email}</strong> has a Doc2Postdoc account, we have sent it a link to choose a new password. Look in your spam folder too.</p>
          <label className="field"><span className="field-label">Or type the code from the email</span><input required inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={8} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} /></label>
          {message && <p role="alert">{message}</p>}
          <button type="submit" className="btn" disabled={busy || code.length < 6}>Continue</button>
          <button type="button" className="link" disabled={busy} onClick={() => { setSent(false); setCode(""); setMessage(""); }}>Send it again or use another email</button>
          <p><Link href="/signin"><u>Back to sign in</u></Link></p>
        </form>
      )}
    </main>
  );
}
