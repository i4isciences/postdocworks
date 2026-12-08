"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState } from "react";

type Status = "idle" | "submitting" | "error";

const COPY = {
  signup: { title: "Confirm your email", text: "Click below to finish verifying your email address and sign in.", button: "Confirm email address" },
  signin: { title: "Sign in to Doc2Postdoc", text: "Click below to sign in.", button: "Sign in" },
  reset: { title: "Reset your password", text: "Click below to choose a new password.", button: "Continue" },
};
const page = (next: string) => (next === "/reset-password" ? "reset" : next === "/dashboard" ? "signin" : "signup");

export function ConfirmEmailClient({
  tokenHash,
  kind,
  next,
}: {
  tokenHash: string;
  kind: "doc2postdoc" | "credential";
  next: string;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  async function confirm() {
    setStatus("submitting");
    setError("");
    try {
      const response = await fetch("/api/auth/confirm-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token_hash: tokenHash, kind }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "This link is invalid or has expired.");
      window.location.href = next;
    } catch (submitError) {
      setStatus("error");
      setError(submitError instanceof Error ? submitError.message : "This link is invalid or has expired.");
    }
  }

  if (status === "error") {
    return (
      <div className="verify-body">
        <h1>{page(next) === "reset" ? "This reset link no longer works" : "This link no longer works"}</h1>
        <p>{error}</p>
        {page(next) === "reset"
          ? <><a className="verify-submit" href="/forgot-password">Send me a new reset link <ArrowRight size={16} /></a><p><a href="/signin"><u>Back to sign in</u></a></p></>
          : <a className="verify-submit" href="/signin">Sign in <ArrowRight size={16} /></a>}
      </div>
    );
  }

  return (
    <div className="verify-body">
      <h1>{COPY[page(next)].title}</h1>
      <p>{COPY[page(next)].text}</p>
      <button className="verify-submit" type="button" onClick={confirm} disabled={status === "submitting"}>
        {status === "submitting" ? (
          <>
            <LoaderCircle size={16} className="cred-spin" /> Confirming...
          </>
        ) : (
          <>
            {COPY[page(next)].button} <ArrowRight size={16} />
          </>
        )}
      </button>
    </div>
  );
}
