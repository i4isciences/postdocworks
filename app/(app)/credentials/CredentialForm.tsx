"use client";

import Image from "next/image";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Check, Lock, LoaderCircle, X } from "lucide-react";
import { AcceptanceSentence } from "@/components/app/Acceptance";
import { CREDENTIAL_HELP, ENDORSER_FIELD_NOTICE } from "@/lib/d2p/legal";
import { isProfileLink, PROFILE_SITES, profileLinkProblem, withHttps } from "@/lib/d2p/profileLinks";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[+()\d\s-]{7,20}$/;
const orcidPattern = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
const pmidPattern = /^\d{4,9}$/;

export type SignupRole = "phd_student" | "postdoc" | "faculty";
const ROLE_NAMES: Record<SignupRole, string> = { phd_student: "PhD student", postdoc: "Postdoc", faculty: "Faculty" };

type Relationship = "pi" | "coauthor" | "committee";
type Row = { id: number; value: string };
type Chip = "required" | "verified" | "unverified" | "pending" | "reference";
type CheckStatus = { status: "idle" | "checking" | "valid" | "invalid" | "not_found" | "unavailable"; message?: string; name?: string; title?: string; authorMatch?: "match" | "no_match" | "unavailable" };
type SubmitStatus = "idle" | "submitting" | "sent" | "error";
type PasswordStatus = "idle" | "submitting" | "success" | "error";
type AuthState = { checking: boolean; authenticated: boolean; email: string };

function isValidUrl(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

let rowIdCounter = 2;

export function CredentialForm({ onClose, role }: { onClose: () => void; role: SignupRole }) {
  const [applicantName, setApplicantName] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [orcid, setOrcid] = useState("");
  const [pmid, setPmid] = useState("");
  const [noPublication, setNoPublication] = useState(false);
  const [thesisLink, setThesisLink] = useState("");
  const [conferenceLink, setConferenceLink] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [scholar, setScholar] = useState("");
  const [researchgate, setResearchgate] = useState("");
  const [endorserName, setEndorserName] = useState("");
  const [endorserEmail, setEndorserEmail] = useState("");
  const [endorserPhone, setEndorserPhone] = useState("");
  const [endorserRelationship, setEndorserRelationship] = useState<Relationship>("pi");
  const [patents, setPatents] = useState<Row[]>([{ id: 0, value: "" }]);
  const [trademarks, setTrademarks] = useState<Row[]>([{ id: 1, value: "" }]);
  const [touched, setTouched] = useState<Set<string>>(new Set());

  const [orcidCheck, setOrcidCheck] = useState<CheckStatus>({ status: "idle" });
  const [pmidCheck, setPmidCheck] = useState<CheckStatus>({ status: "idle" });

  const [previewOpen, setPreviewOpen] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<SubmitStatus>("idle");
  const [submitError, setSubmitError] = useState("");
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [authState, setAuthState] = useState<AuthState>({ checking: false, authenticated: false, email: "" });
  const [otpCode, setOtpCode] = useState("");
  const [otpStatus, setOtpStatus] = useState<SubmitStatus>("idle");
  const [otpError, setOtpError] = useState("");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<PasswordStatus>("idle");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSet, setPasswordSet] = useState(false);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  useEffect(() => {
    if (submitStatus !== "sent" || authState.authenticated) return;
    let cancelled = false;
    async function poll() {
      const response = await fetch("/api/doc2postdoc/auth").catch(() => null);
      if (cancelled || !response) return;
      if (response.ok) {
        const data = (await response.json()) as { user?: { email?: string } };
        // someone else already signed in on this browser must not count as this person verifying
        if (data.user?.email?.toLowerCase() !== applicantEmail.trim().toLowerCase()) return;
        setAuthState({ checking: false, authenticated: true, email: data.user.email });
      }
    }
    const interval = setInterval(poll, 4000);
    poll();
    return () => { cancelled = true; clearInterval(interval); };
  }, [submitStatus, authState.authenticated, applicantEmail]);

  function touch(name: string) { setTouched((prev) => new Set(prev).add(name)); }
  function showError(name: string, condition: boolean) { return touched.has(name) && condition; }

  function addRow(kind: "patent" | "trademark") {
    const row = { id: rowIdCounter++, value: "" };
    (kind === "patent" ? setPatents : setTrademarks)((rows) => [...rows, row]);
  }
  function removeRow(kind: "patent" | "trademark", id: number) {
    (kind === "patent" ? setPatents : setTrademarks)((rows) => rows.filter((row) => row.id !== id));
  }
  function updateRow(kind: "patent" | "trademark", id: number, value: string) {
    (kind === "patent" ? setPatents : setTrademarks)((rows) => rows.map((row) => (row.id === id ? { ...row, value } : row)));
  }

  async function checkOrcid(value: string) {
    if (!orcidPattern.test(value)) { setOrcidCheck({ status: "idle" }); return; }
    setOrcidCheck({ status: "checking" });
    try {
      const response = await fetch(`/api/verify/orcid?id=${encodeURIComponent(value)}`);
      setOrcidCheck(await response.json());
    } catch {
      setOrcidCheck({ status: "unavailable", message: "ORCID lookup is temporarily unavailable." });
    }
  }

  async function checkPmid(value: string) {
    if (!pmidPattern.test(value)) { setPmidCheck({ status: "idle" }); return; }
    setPmidCheck({ status: "checking" });
    try {
      const response = await fetch(`/api/verify/pubmed?pmid=${encodeURIComponent(value)}&name=${encodeURIComponent(applicantName.trim())}`);
      setPmidCheck(await response.json());
    } catch {
      setPmidCheck({ status: "unavailable", message: "PubMed lookup is temporarily unavailable." });
    }
  }

  const faculty = role === "faculty";
  const linkOk = (site: "linkedin" | "scholar" | "researchgate", value: string) => !value.trim() || isProfileLink(site, withHttps(value));
  const problems = [
    applicantName.trim().length < 2 && "your full name",
    !emailPattern.test(applicantEmail) && "a valid email address",
    applicantPhone && !phonePattern.test(applicantPhone) && "a valid phone number (or leave it empty)",
    !noPublication && orcid && (!orcidPattern.test(orcid) || orcidCheck.status === "not_found") && "a correct ORCID iD (or leave it empty)",
    !noPublication && pmid && (!pmidPattern.test(pmid) || pmidCheck.status === "not_found") && "a correct PubMed ID (or leave it empty)",
    noPublication && (!isValidUrl(thesisLink) || !isValidUrl(conferenceLink)) && "valid thesis and conference links (or leave them empty)",
    !linkOk("linkedin", linkedin) && "a linkedin.com LinkedIn link",
    !linkOk("scholar", scholar) && "a scholar.google.com Google Scholar link",
    !linkOk("researchgate", researchgate) && "a researchgate.net ResearchGate link",
    !faculty && Boolean(endorserName.trim()) !== Boolean(endorserEmail) && "both your endorser's name and email (or neither)",
    !faculty && endorserEmail && !emailPattern.test(endorserEmail) && "a valid endorser email address",
    !faculty && endorserPhone && !phonePattern.test(endorserPhone) && "a valid endorser phone number",
  ].filter((item): item is string => Boolean(item));
  const ready = problems.length === 0;

  function reviewCredentials() {
    setTouched(new Set(["applicantName", "applicantEmail", "applicantPhone", "orcid", "pmid", "thesisLink", "conferenceLink", "linkedin", "scholar", "researchgate", "endorserName", "endorserEmail", "endorserPhone", "patents", "trademarks"]));
    // the name may have changed since the PubMed ID was typed
    if (!noPublication && pmid) void checkPmid(pmid);
    setPreviewOpen(true);
  }

  async function confirmAndSend() {
    if (!ready || !termsAccepted) return;
    setSubmitStatus("submitting");
    setSubmitError("");
    try {
      const response = await fetch("/api/credentials/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: applicantName, email: applicantEmail, phone: applicantPhone, role,
          noPublication, orcid, pmid, thesisLink, conferenceLink,
          linkedin, scholar, researchgate,
          endorserName, endorserEmail, endorserPhone, endorserRelationship,
          patents: patents.map((row) => row.value), trademarks: trademarks.map((row) => row.value),
          accepted: termsAccepted,
        }),
      });
      const result = (await response.json()) as { error?: string; finished?: boolean };
      if (!response.ok) throw new Error(result.error || "We could not save your sign-up.");
      if (result.finished) { window.location.assign("/dashboard"); return; }
      setSubmitStatus("sent");
    } catch (error) {
      setSubmitStatus("error");
      setSubmitError(error instanceof Error ? error.message : "Please try again.");
    }
  }

  async function resendEmail() {
    setResending(true);
    setResendMessage("");
    try {
      const response = await fetch("/api/doc2postdoc/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "magiclink", email: applicantEmail, displayName: applicantName }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "We could not resend the email.");
      setResendMessage("Verification email sent again.");
    } catch (error) {
      setResendMessage(error instanceof Error ? error.message : "We could not resend the email.");
    } finally {
      setResending(false);
    }
  }

  async function submitOtpCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOtpStatus("submitting");
    setOtpError("");
    try {
      const response = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: applicantEmail, token: otpCode }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "That code is invalid or has expired.");
      setOtpStatus("sent");
      setAuthState({ checking: false, authenticated: true, email: applicantEmail });
    } catch (error) {
      setOtpStatus("error");
      setOtpError(error instanceof Error ? error.message : "That code is invalid or has expired.");
    }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 8) { setPasswordStatus("error"); setPasswordError("Choose a password with at least 8 characters."); return; }
    if (password !== confirmPassword) { setPasswordStatus("error"); setPasswordError("Passwords do not match."); return; }
    setPasswordStatus("submitting");
    setPasswordError("");
    try {
      const response = await fetch("/api/doc2postdoc/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "setPassword", password }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "We could not set your password.");
      setPasswordStatus("success");
      setPasswordSet(true);
    } catch (error) {
      setPasswordStatus("error");
      setPasswordError(error instanceof Error ? error.message : "We could not set your password.");
    }
  }

  const relationshipLabels: Record<Relationship, string> = { pi: "Primary PI", coauthor: "Co-author", committee: "Thesis Committee" };
  const previewRows: { label: string; value: string; chip: Chip }[] = [{ label: "Role", value: ROLE_NAMES[role], chip: "required" }];
  const add = (label: string, value: string, chip: Chip) => { if (value.trim()) previewRows.push({ label, value: value.trim(), chip }); };
  add("Full name", applicantName, "required");
  add("Email", applicantEmail, "required");
  add("Phone", applicantPhone, "reference");
  if (noPublication) {
    add("Thesis link", thesisLink, "reference");
    add("Conference link", conferenceLink, "reference");
  } else {
    add("ORCID iD", orcid, "pending");
    add("PubMed ID", pmid, pmidCheck.authorMatch === "match" ? "verified" : "unverified");
  }
  add("LinkedIn", linkedin, "reference");
  add("Google Scholar", scholar, "reference");
  add("ResearchGate", researchgate, "reference");
  if (!faculty) {
    add("Faculty endorser", endorserName ? `${endorserName} (${relationshipLabels[endorserRelationship]})` : "", "reference");
    add("Endorser email", endorserEmail, "reference");
    add("Endorser phone", endorserPhone, "reference");
  }
  patents.forEach((row) => add("Patent", row.value, "reference"));
  trademarks.forEach((row) => add("Trademark", row.value, "reference"));
  const chipText: Record<Chip, string> = { required: "Required", verified: "Name found", unverified: "Not confirmed", pending: "Pending", reference: "Added by you" };

  return (
    <div className="cred-backdrop">
      <section className="cred-document" role="dialog" aria-modal="true" aria-labelledby="cred-title">
        <header className="cred-doc-header">
          <button className="cred-close" type="button" onClick={onClose} aria-label="Close registration form"><X size={19} /></button>
          <div className="cred-wordmark">
            <Image className="cred-wordmark-logo" src="/doc2postdoc.png" alt="Doc2Postdoc logo" width={48} height={40} priority />
            <div>
              <p className="cred-brand">Doc<span className="cred-brand-works">2</span>Postdoc<sup className="cred-sm-mark">SM</sup></p>
              <p className="cred-doc-title" id="cred-title">Sign up</p>
              <p className="cred-doc2postdoc-kicker">Signing up for Doc2Postdoc as: {ROLE_NAMES[role]} · <button type="button" className="cred-change-role" onClick={onClose}>Change</button></p>
            </div>
          </div>
          <div className="cred-side-stack">
            <EyeMark />
          </div>
          <p className="cred-doc-sub">Only your name and email are required. You can add the rest later from your profile.</p>
        </header>

        <form onSubmit={(event) => event.preventDefault()}>
          <section className="cred-block">
            <div className="cred-block-head">
              <div className="cred-block-title"><span className="cred-block-num">1</span><h2>Your Details</h2></div>
              <span className="cred-chip cred-chip-required">Required</span>
            </div>
            <FieldWrap label="Full name" error={showError("applicantName", applicantName.trim().length > 0 && applicantName.trim().length < 2)}>
              <input type="text" value={applicantName} onChange={(e) => setApplicantName(e.target.value)} onBlur={() => touch("applicantName")} placeholder="e.g. Priya Raman" />
            </FieldWrap>
            <FieldWrap label="Email address" error={showError("applicantEmail", Boolean(applicantEmail) && !emailPattern.test(applicantEmail))} errorText="Enter a valid email address.">
              <input type="email" value={applicantEmail} onChange={(e) => setApplicantEmail(e.target.value)} onBlur={() => touch("applicantEmail")} placeholder="you@example.com" />
            </FieldWrap>
            <FieldWrap label="Phone number" optional error={showError("applicantPhone", Boolean(applicantPhone) && !phonePattern.test(applicantPhone))} errorText="Enter a valid phone number.">
              <input type="tel" value={applicantPhone} onChange={(e) => setApplicantPhone(e.target.value)} onBlur={() => touch("applicantPhone")} placeholder="+1 (314) 555-0100" />
            </FieldWrap>
          </section>

          <section className="cred-block">
            <div className="cred-block-head">
              <div className="cred-block-title"><span className="cred-block-num">2</span><h2>Publication record and professional profile</h2></div>
              <span className="cred-chip cred-chip-reference">Optional</span>
            </div>
            {!noPublication && (
              <>
                <FieldWrap
                  label="ORCID iD"
                  optional
                  error={showError("orcid", Boolean(orcid) && (!orcidPattern.test(orcid) || orcidCheck.status === "not_found"))}
                  errorText={!orcidPattern.test(orcid) ? "Enter a valid ORCID iD, e.g. 0000-0002-1825-0097." : "No ORCID record was found for this iD."}
                >
                  <input type="text" value={orcid} onChange={(e) => { setOrcid(e.target.value.trim()); setOrcidCheck({ status: "idle" }); }} onBlur={() => { touch("orcid"); void checkOrcid(orcid); }} placeholder="0000-0000-0000-0000" />
                  {orcidCheck.status === "checking" && <CheckHint check={orcidCheck} validLabel={() => ""} />}
                  {orcidCheck.status === "valid" && <p className="cred-check-hint valid"><Check size={12} /> Record found. It shows as Pending until you use Link ORCID on your profile.</p>}
                </FieldWrap>
                <FieldWrap
                  label="PubMed ID (PMID) of one publication"
                  optional
                  error={showError("pmid", Boolean(pmid) && (!pmidPattern.test(pmid) || pmidCheck.status === "not_found"))}
                  errorText={!pmidPattern.test(pmid) ? "Enter a valid numeric PubMed ID." : "No publication was found for this PubMed ID."}
                >
                  <input type="text" value={pmid} onChange={(e) => { setPmid(e.target.value.trim()); setPmidCheck({ status: "idle" }); }} onBlur={() => { touch("pmid"); void checkPmid(pmid); }} placeholder="e.g. 34567890" />
                  {pmidCheck.status === "checking" && <CheckHint check={pmidCheck} validLabel={() => ""} />}
                  {pmidCheck.status === "valid" && pmidCheck.authorMatch === "match" && <p className="cred-check-hint valid"><Check size={12} /> Your name is among the authors{pmidCheck.title ? `: ${pmidCheck.title.slice(0, 60)}${pmidCheck.title.length > 60 ? "…" : ""}` : ""}</p>}
                  {pmidCheck.status === "valid" && pmidCheck.authorMatch === "no_match" && <p className="cred-check-hint invalid">We did not find your name among this paper&apos;s authors, so it won&apos;t count yet. Check that your full name is written as on the paper.</p>}
                  {(pmidCheck.status === "unavailable" || pmidCheck.authorMatch === "unavailable") && <p className="cred-check-hint invalid">PubMed can&apos;t be checked right now. You can still sign up and check it later on your profile.</p>}
                </FieldWrap>
              </>
            )}
            <label className="cred-radio-row cred-nopub">
              <input type="checkbox" checked={noPublication} onChange={(e) => setNoPublication(e.target.checked)} />
              I don&apos;t have a publication yet.
            </label>
            {noPublication && (
              <>
                <FieldWrap label="Thesis link" optional error={showError("thesisLink", !isValidUrl(thesisLink))} errorText="Enter a valid link.">
                  <input type="url" value={thesisLink} onChange={(e) => setThesisLink(e.target.value)} onBlur={() => touch("thesisLink")} placeholder="https://repository.example.org/..." />
                </FieldWrap>
                <FieldWrap label="Conference link" optional error={showError("conferenceLink", !isValidUrl(conferenceLink))} errorText="Enter a valid link.">
                  <input type="url" value={conferenceLink} onChange={(e) => setConferenceLink(e.target.value)} onBlur={() => touch("conferenceLink")} placeholder="https://conference.example.org/..." />
                </FieldWrap>
              </>
            )}
            <FieldWrap label="LinkedIn profile" optional error={showError("linkedin", !linkOk("linkedin", linkedin))} errorText={profileLinkProblem("linkedin")}>
              <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={linkedin} onChange={(e) => setLinkedin(e.target.value)} onBlur={() => { setLinkedin(withHttps(linkedin)); touch("linkedin"); }} placeholder={PROFILE_SITES.linkedin.placeholder} />
            </FieldWrap>
            <FieldWrap label="Google Scholar profile" optional error={showError("scholar", !linkOk("scholar", scholar))} errorText={profileLinkProblem("scholar")}>
              <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={scholar} onChange={(e) => setScholar(e.target.value)} onBlur={() => { setScholar(withHttps(scholar)); touch("scholar"); }} placeholder={PROFILE_SITES.scholar.placeholder} />
            </FieldWrap>
            <FieldWrap label="ResearchGate profile" optional error={showError("researchgate", !linkOk("researchgate", researchgate))} errorText={profileLinkProblem("researchgate")}>
              <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={researchgate} onChange={(e) => setResearchgate(e.target.value)} onBlur={() => { setResearchgate(withHttps(researchgate)); touch("researchgate"); }} placeholder={PROFILE_SITES.researchgate.placeholder} />
            </FieldWrap>
            <p className="cred-hint">{CREDENTIAL_HELP}</p>
          </section>

          {!faculty && (
          <section className="cred-block">
            <div className="cred-block-head">
              <div className="cred-block-title"><span className="cred-block-num">3</span><h2>Faculty Endorsement</h2></div>
              <span className="cred-chip cred-chip-reference">Optional</span>
            </div>
            <p className="cred-hint">{ENDORSER_FIELD_NOTICE}</p>
            <FieldWrap label="Endorser's full name" optional={!endorserEmail} error={showError("endorserName", Boolean(endorserEmail) && !endorserName.trim())} errorText="Enter your endorser's name.">
              <input type="text" value={endorserName} onChange={(e) => setEndorserName(e.target.value)} onBlur={() => touch("endorserName")} placeholder="e.g. Dr. Jane Smith" />
            </FieldWrap>
            <FieldWrap label="Endorser's email" optional={!endorserName} error={showError("endorserEmail", Boolean(endorserName) && !emailPattern.test(endorserEmail))} errorText="Enter a valid email address.">
              <input type="email" value={endorserEmail} onChange={(e) => setEndorserEmail(e.target.value)} onBlur={() => touch("endorserEmail")} placeholder="name@example.org" />
            </FieldWrap>
            <FieldWrap label="Endorser's phone number" optional error={showError("endorserPhone", Boolean(endorserPhone) && !phonePattern.test(endorserPhone))} errorText="Enter a valid phone number.">
              <input type="tel" value={endorserPhone} onChange={(e) => setEndorserPhone(e.target.value)} onBlur={() => touch("endorserPhone")} placeholder="+1 (314) 555-0100" />
            </FieldWrap>
            <div className="cred-field">
              <label>Relationship to you</label>
              <div className="cred-radio-group">
                {(["pi", "coauthor", "committee"] as Relationship[]).map((value) => (
                  <label className="cred-radio-row" key={value}>
                    <input type="radio" name="endorserRelationship" checked={endorserRelationship === value} onChange={() => setEndorserRelationship(value)} />
                    {value === "pi" ? "Primary PI" : value === "coauthor" ? "Co-authored a publication with me" : "Served on my thesis/dissertation committee"}
                  </label>
                ))}
              </div>
            </div>
          </section>
          )}

          <section className="cred-block">
            <div className="cred-block-head">
              <div className="cred-block-title"><span className="cred-block-num">{faculty ? 3 : 4}</span><h2>Patents &amp; Trademarks</h2></div>
              <span className="cred-chip cred-chip-reference">Optional · US only</span>
            </div>
            <RepeatGroup label="Patents" rows={patents} placeholder="e.g. US10,123,456" fieldLabel="US Patent Number" onAdd={() => addRow("patent")} onRemove={(id) => removeRow("patent", id)} onChange={(id, value) => updateRow("patent", id, value)} addLabel="+ Add another patent" hint="Reviewed by our team; USPTO live verification activates once configured." />
            <RepeatGroup label="Trademarks" rows={trademarks} placeholder="e.g. 90123456" fieldLabel="US Trademark Serial or Registration No." onAdd={() => addRow("trademark")} onRemove={(id) => removeRow("trademark", id)} onChange={(id, value) => updateRow("trademark", id, value)} addLabel="+ Add another trademark" hint="Checked against USPTO TSDR by serial or registration number once configured." />
          </section>

          <button type="button" className="cred-submit-btn" onClick={reviewCredentials}>Review your details</button>
        </form>

        {previewOpen && (
          <div className="cred-preview">
            <h3>Preview</h3>
            {previewRows.length === 0 ? <p>Nothing entered yet.</p> : previewRows.map((row, index) => (
              <div className="cred-preview-row" key={`${row.label}-${index}`}>
                <span className="cred-preview-label">{row.label}</span>
                <span className="cred-preview-value">{row.value}</span>
                <span className={`cred-chip cred-chip-${row.chip}`}>{chipText[row.chip]}</span>
              </div>
            ))}
          </div>
        )}

        <div className="cred-activation">
          <p className="cred-activation-title">Confirm &amp; verify your email</p>
          <p className="cred-hint">Review your details above first, then confirm to receive a verification email at the address you gave in Your Details.</p>
          <div className="consent-row">
            <input
              type="checkbox"
              id="cred-terms"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              disabled={submitStatus === "submitting" || submitStatus === "sent"}
            />
            <label htmlFor="cred-terms">
              <AcceptanceSentence />
            </label>
          </div>
          <button
            type="button"
            className="cred-submit-btn"
            disabled={!previewOpen || !ready || !termsAccepted || submitStatus === "submitting" || submitStatus === "sent"}
            onClick={confirmAndSend}
          >
            {submitStatus === "submitting" ? "Sending..." : submitStatus === "sent" ? "Verification email sent ✓" : "Confirm & send verification email"}
          </button>
          {previewOpen && !ready && <p className="cred-gate-hint">Still needed: {problems.join("; ")}.</p>}
          {submitStatus === "error" && <p className="cred-error">{submitError}</p>}

          {submitStatus === "sent" && !authState.authenticated && (
            <div className="cred-email-sent-box">
              <p className="cred-hint">Verification email sent to {applicantEmail}. Click the link inside to activate your login — this page updates automatically once you do.</p>
              <button type="button" className="cred-resend-btn" onClick={resendEmail} disabled={resending}>
                {resending ? "Resending..." : "Resend verification email"}
              </button>
              {resendMessage && <p className="cred-hint">{resendMessage}</p>}
              <form className="cred-otp-form" onSubmit={submitOtpCode}>
                <FieldWrap label="Link not working? Enter the code from the email instead">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="e.g. 123456"
                    maxLength={8}
                  />
                </FieldWrap>
                {otpStatus === "error" && <p className="cred-error">{otpError}</p>}
                <button type="submit" className="cred-resend-btn" disabled={otpStatus === "submitting" || otpCode.length < 6}>
                  {otpStatus === "submitting" ? "Verifying..." : "Verify code"}
                </button>
              </form>
              <p className="cred-waiting"><LoaderCircle size={14} className="cred-spin" /> Waiting for verification…</p>
            </div>
          )}

          {!authState.authenticated ? (
            <div className="cred-login-locked">
              <Lock size={28} className="cred-lock-icon" />
              <p className="cred-login-title cred-login-title-center">Login</p>
              <p className="cred-hint">Frozen until you verify your email above.</p>
            </div>
          ) : (
            <div className="cred-login-active">
              <p className="cred-login-title"><Check size={16} /> Email verified — welcome</p>
              {!passwordSet ? (
                <form onSubmit={submitPassword}>
                  <FieldWrap label="Email"><input type="email" value={authState.email} disabled /></FieldWrap>
                  <FieldWrap label="Create a password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" /></FieldWrap>
                  <FieldWrap label="Confirm password"><input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter your password" /></FieldWrap>
                  {passwordStatus === "error" && <p className="cred-error">{passwordError}</p>}
                  <button type="submit" className="cred-submit-btn" disabled={passwordStatus === "submitting"}>{passwordStatus === "submitting" ? "Saving..." : "Set password & continue"}</button>
                </form>
              ) : (
                <a className="cred-submit-btn cred-submit-link" href="/dashboard">Log in to your dashboard</a>
              )}
            </div>
          )}
        </div>

        <footer className="cred-legend">
          <div className="cred-legend-item"><span className="cred-chip cred-chip-required">Required</span> needed to join</div>
          <div className="cred-legend-item"><span className="cred-chip cred-chip-verified">Name found</span> your name is among the paper&apos;s authors on PubMed</div>
          <div className="cred-legend-item"><span className="cred-chip cred-chip-unverified">Not confirmed</span> we could not find your name for this PubMed ID</div>
          <div className="cred-legend-item"><span className="cred-chip cred-chip-reference">Pending</span> a typed ORCID iD, until you sign in with ORCID</div>
          <p className="cred-legend-note">Patent and trademark numbers cover US filings only and are reviewed by our team.</p>
        </footer>
      </section>
    </div>
  );
}

function FieldWrap({ label, optional, error, errorText, hint, children }: { label: string; optional?: boolean; error?: boolean; errorText?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="cred-field">
      <label>{label} {optional && <span className="cred-optional-tag">— optional</span>}</label>
      {children}
      {error && errorText && <p className="cred-field-error">{errorText}</p>}
      {hint && <p className="cred-hint">{hint}</p>}
    </div>
  );
}

function CheckHint({ check, validLabel }: { check: CheckStatus; validLabel: (check: CheckStatus) => string }) {
  if (check.status === "idle") return null;
  if (check.status === "checking") return <p className="cred-check-hint checking"><LoaderCircle size={12} className="cred-spin" /> Checking...</p>;
  if (check.status === "valid") return <p className="cred-check-hint valid"><Check size={12} /> {validLabel(check)}</p>;
  const message = check.message || "Not found.";
  return <p className="cred-check-hint invalid">{message}</p>;
}

function RepeatGroup({ label, rows, placeholder, fieldLabel, onAdd, onRemove, onChange, addLabel, hint }: {
  label: string; rows: Row[]; placeholder: string; fieldLabel: string;
  onAdd: () => void; onRemove: (id: number) => void; onChange: (id: number, value: string) => void;
  addLabel: string; hint: string;
}) {
  return (
    <div className="cred-subgroup">
      <p className="cred-subgroup-label">{label}</p>
      {rows.map((row) => {
        const trimmed = row.value.trim();
        const tooShort = trimmed.length > 0 && trimmed.length < 5;
        return (
          <div className="cred-field cred-repeat-row" key={row.id}>
            <div className="cred-repeat-input">
              <label>{fieldLabel}</label>
              <input type="text" value={row.value} onChange={(e) => onChange(row.id, e.target.value)} placeholder={placeholder} />
              {tooShort && <p className="cred-field-error">That doesn&apos;t look like a complete number yet, so it won&apos;t count toward your score.</p>}
            </div>
            {rows.length > 1 && <button type="button" className="cred-remove-row" aria-label="Remove row" onClick={() => onRemove(row.id)}>×</button>}
          </div>
        );
      })}
      <button type="button" className="cred-add-row" onClick={onAdd}>{addLabel}</button>
      <p className="cred-hint">{hint}</p>
    </div>
  );
}

function EyeMark() {
  return (
    <div className="cred-eye-mark" aria-hidden="true">
      <svg viewBox="0 0 70 64" xmlns="http://www.w3.org/2000/svg">
        <g stroke="#F4A725" strokeWidth="1.4" strokeLinecap="round" opacity="0.85">
          <line x1="16" y1="26" x2="6" y2="10" />
          <line x1="24" y1="19" x2="20" y2="2" />
          <line x1="34" y1="17" x2="34" y2="0" />
          <line x1="44" y1="19" x2="48" y2="2" />
          <line x1="52" y1="26" x2="62" y2="10" />
        </g>
        <path d="M8 40 Q34 20 60 40 Q34 58 8 40 Z" stroke="#F4A725" strokeWidth="1.6" fill="none" />
        <circle cx="34" cy="40" r="6.5" fill="#F4A725" />
      </svg>
    </div>
  );
}
