"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { CONTINENTS, POINT_RULES, STAGES, US_REGIONS } from "@/lib/d2p/config";
import { DOC2POSTDOC_PILLAR_NAMES } from "@/lib/doc2postdoc/taxonomy";
import { CREDENTIAL_HELP, ENDORSER_FIELD_NOTICE, PUBLIC_PAGE_LABEL, PUBLIC_PAGE_NOTICE } from "@/lib/d2p/legal";
import { IDENTITY_NAMES, ORCID_TAKEN, PROFILE_TAKEN } from "@/lib/d2p/identity";
import { memberLink } from "@/lib/d2p/memberLink";
import { isOrcidId } from "@/lib/d2p/orcid";
import { isProfileLink, PROFILE_SITES, profileLinkProblem, withHttps, type ProfileSite } from "@/lib/d2p/profileLinks";
import type { SignupDetails } from "@/lib/d2p/signupDetails";
import { ProfileDetails } from "./ProfileDetails";
import { isFaculty, memberLabel, post, rpc, useMe, useView, type MemberStatus } from "./data";
import { Check, Chip, Choice, Note } from "./ui";

const ORCID_RESULTS: Record<string, string> = {
  verified: "Your ORCID is verified.",
  failed: "ORCID sign-in did not complete. Please try again.",
  taken: ORCID_TAKEN,
  unavailable: "ORCID sign-in is not set up yet. A typed ORCID iD shows as Pending until you sign in with ORCID.",
};

export function ProfileBadges({ orcidResult, signup, refused = [] }: { orcidResult: string; signup: SignupDetails | null; refused?: string[] }) {
  const { me, refresh, notice } = useMe();
  const missing = Object.entries(me.checklist).filter(([, done]) => !done).map(([name]) => name);
  return (
    <>
      <header className="page-head"><h1>My profile and badges</h1><p className="muted">Profile {me.percent}% complete.</p></header>
      <nav className="me-links" aria-label="Your account">
        <Link href="/dashboard/network">My network ({me.network.total})</Link>
        {isFaculty(me.profile) && <Link href="/dashboard/endorsements">Endorsements</Link>}
        <Link href="/dashboard/plan">Plan and billing</Link>
        <Link href="/dashboard/settings">Settings and log out</Link>
      </nav>
      {ORCID_RESULTS[orcidResult] && <Note>{ORCID_RESULTS[orcidResult]}</Note>}
      {/* left out at sign-up because another account holds it */}
      {refused.length > 0 && <Note>{refused.map((kind) => IDENTITY_NAMES[kind] ?? kind).join(", ")}: {refused.every((kind) => kind === "orcid") ? ORCID_TAKEN : PROFILE_TAKEN}</Note>}
      {missing.length > 0 && <p className="panel small">Still to add: {missing.join(", ")}.</p>}
      <ProfileDetails signup={signup} />
      <Identity refresh={refresh} notice={notice} />
      <MatchProfile />
      <BadgesPanel />
      {!isFaculty(me.profile) && <Endorser />}
      <MemberId />
    </>
  );
}

const STATUS_NAMES: Record<MemberStatus, string> = { verified: "Verified", pending: "Pending", unverified: "Unverified" };

function Identity({ refresh, notice }: { refresh: () => Promise<void>; notice: (text: string) => void }) {
  const { me } = useMe();
  const p = me.profile;
  const [form, setForm] = useState({
    orcid: p.orcid_id, pubmed: p.pubmed_id, linkedin: p.linkedin_url ?? "", scholar: p.scholar_url ?? "",
    researchgate: p.researchgate_url ?? "", thesis: p.thesis_link ?? "", conference: p.conference_link ?? "",
  });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });
  const orcidLinked = Boolean(p.orcid_verified_at);
  const verified = me.status === "verified";

  async function save() {
    const links = { linkedin: withHttps(form.linkedin), scholar: withHttps(form.scholar), researchgate: withHttps(form.researchgate) };
    // checked before anything is saved, so a wrong link never leaves the form half saved
    const wrong = (Object.keys(links) as ProfileSite[]).find((site) => links[site] && !isProfileLink(site, links[site]));
    if (wrong) { notice(profileLinkProblem(wrong)); return; }
    if (form.orcid && form.orcid !== p.orcid_id && !isOrcidId(form.orcid)) { notice("Enter a valid ORCID iD."); return; }
    setForm({ ...form, ...links });
    setBusy(true);
    try {
      await rpc("d2p_link_identity", { orcid: form.orcid, pubmed: form.pubmed });
      await rpc("d2p_save_links", { ...links, thesis: form.thesis, conference: form.conference });
      let message = "Saved.";
      if (form.pubmed) {
        const { result } = await post<{ result: "match" | "no_match" | "unavailable" }>("/api/d2p/pubmed");
        message = result === "match" ? "Saved. Your name is among that paper's authors."
          : result === "no_match" ? "Saved. We did not find your name among that paper's authors, so it doesn't count yet."
          : "Saved. PubMed can't be checked right now. Press Save again later.";
      }
      await refresh();
      notice(message);
    } catch (error) { await refresh(); notice(error instanceof Error ? error.message : "Something went wrong."); }
    finally { setBusy(false); }
  }

  const input = (key: keyof typeof form, label: string, placeholder: string) => (
    <label className="field"><span className="field-label">{label}</span><input value={form[key]} onChange={(event) => set(key, event.target.value.trim())} placeholder={placeholder} /></label>
  );

  return (
    <section className="panel" id="identity">
      <h2>Verification <Chip tone={verified ? "green" : "grey"}>{memberLabel(verified)}</Chip></h2>
      <p className="small">Status: <strong>{STATUS_NAMES[me.status]}</strong></p>
      <div className="two">
        {input("orcid", "ORCID iD", "0000-0000-0000-0000")}
        {input("pubmed", "PubMed ID", "e.g. 34567890")}
        {input("linkedin", PROFILE_SITES.linkedin.label, PROFILE_SITES.linkedin.placeholder)}
        {input("scholar", PROFILE_SITES.scholar.label, PROFILE_SITES.scholar.placeholder)}
        {input("researchgate", PROFILE_SITES.researchgate.label, PROFILE_SITES.researchgate.placeholder)}
      </div>
      <p className="muted small">{CREDENTIAL_HELP}</p>
      <p className="muted small">
        {orcidLinked ? "ORCID: linked by sign-in." : p.orcid_id ? "ORCID: Pending until you sign in with ORCID." : "ORCID: not added."}
        {" "}
        {p.pubmed_verified_at ? "PubMed: your name is among the paper's authors." : p.pubmed_id ? "PubMed: your name is not confirmed yet." : "PubMed: not added."}
      </p>
      {(p.no_publication || p.thesis_link || p.conference_link) && (
        <div className="two">
          {input("thesis", "Thesis link", "https://...")}
          {input("conference", "Conference link", "https://...")}
        </div>
      )}
      <p className="actions">
        <button type="button" className="btn outline" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
        {!orcidLinked && <a className="btn" href="/api/orcid/start">Link ORCID</a>}
      </p>
    </section>
  );
}

function MatchProfile() {
  const { me, refresh, notice } = useMe();
  const p = me.profile;
  const [form, setForm] = useState({
    display_name: p.display_name, stage_code: p.stage_code, pillar: p.pillar, thesis_topic: p.thesis_topic,
    institution: p.institution, department: p.department, city: p.city, state_province: p.state_province, country: p.country, continent: p.continent, usa_region: p.usa_region,
    languages: p.languages, hobbies: p.hobbies, academic_memberships: p.academic_memberships, social_memberships: p.social_memberships, marital_status: p.marital_status, dietary: p.dietary,
  });
  const [busy, setBusy] = useState("");
  const set = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });
  const student = form.stage_code === "doc1" || form.stage_code === "doc2";
  // The role is chosen at sign-up. Only PhD students have a choice here (Doc 1 or Doc 2).
  const allowedStages = !p.signup_completed_at && !p.stage_code ? ["doc1", "doc2", "postdoc"]
    : p.role === "faculty" ? ["faculty"] : p.role === "postdoc" ? ["postdoc"] : ["doc1", "doc2"];
  const american = /^(united states|usa|us)/i.test(form.country.trim());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.stage_code || !form.pillar) { notice("Choose your stage and broad field."); return; }
    setBusy("save");
    try { await rpc("d2p_save_profile", { p: form }); await refresh(); notice("Match profile saved."); }
    catch (error) { notice(error instanceof Error ? error.message : "Unable to save."); }
    finally { setBusy(""); }
  }
  async function keywords() {
    setBusy("keywords");
    try {
      const result = await post<{ keywords: string[] }>("/api/d2p/keywords");
      await refresh();
      notice(result.keywords.length ? "Focus keywords updated." : "No keywords were found on ORCID or PubMed.");
    } catch (error) { notice(error instanceof Error ? error.message : "Unable to fetch keywords."); }
    finally { setBusy(""); }
  }

  const text = (key: keyof typeof form, label: string, placeholder = "") => (
    <label className="field"><span className="field-label">{label}</span><input value={form[key]} onChange={(event) => set(key, event.target.value)} placeholder={placeholder} /></label>
  );
  // Every optional layer offers "Prefer not to say".
  const optionalText = (key: keyof typeof form, label: string) => (
    <div className="field">
      <span className="field-label">{label}</span>
      <input aria-label={label} value={form[key] === "Prefer not to say" ? "" : form[key]} disabled={form[key] === "Prefer not to say"} onChange={(event) => set(key, event.target.value)} />
      <Check checked={form[key] === "Prefer not to say"} onChange={(value) => set(key, value ? "Prefer not to say" : "")}>Prefer not to say</Check>
    </div>
  );
  const pick = (key: keyof typeof form, label: string, options: string[], empty: string) => (
    <label className="field"><span className="field-label">{label}</span><select value={form[key]} onChange={(event) => set(key, event.target.value)}><option value="">{empty}</option>{options.map((option) => <option key={option}>{option}</option>)}</select></label>
  );

  return (
    <form className="panel" id="match" onSubmit={submit}>
      <h2>Your match profile</h2>
      <p className="muted small">Optional layers. Matching needs no badge, and a badge needs no match profile.</p>
      {text("display_name", "Name")}
      {pick("pillar", "Broad field (12 fields)", DOC2POSTDOC_PILLAR_NAMES, "Select one")}
      <Choice label="Stage" options={STAGES.filter((stage) => allowedStages.includes(stage.code)).map((stage) => [stage.code, stage.label])} value={form.stage_code} onChange={(value) => set("stage_code", value)} />
      {student && text("thesis_topic", "Thesis topic (students)", "IL-6 signalling in lung inflammation")}
      <div className="inset">
        <strong>Focus keywords (from ORCID and PubMed)</strong>
        <p className="chips">{p.focus_keywords.length ? p.focus_keywords.map((keyword) => <Chip key={keyword} tone="green">{keyword}</Chip>) : <span className="muted small">None yet.</span>}</p>
        <button type="button" className="btn outline" disabled={Boolean(busy) || (!p.orcid_id && !p.pubmed_id)} onClick={keywords}>{busy === "keywords" ? "Reading…" : "Refresh from ORCID and PubMed"}</button>
      </div>
      <h3>Place (used for reach)</h3>
      <div className="two">
        {text("institution", "Institution, campus or workplace")}{text("department", "Department")}
        {text("city", "City")}{text("state_province", "State or province")}
        {text("country", "Country")}{pick("continent", "Continent", CONTINENTS, "Select one")}
        {american && pick("usa_region", "US region", [...US_REGIONS, "Prefer not to say"], "Select one")}
      </div>
      <h3>Optional</h3>
      <div className="two">
        {optionalText("languages", "Languages")}{optionalText("hobbies", "Hobbies")}
        {optionalText("academic_memberships", "Academic memberships")}{optionalText("social_memberships", "Social memberships")}
        {pick("marital_status", "Marital status", ["Single", "Married", "Looking", "Prefer not to say"], "Not answered")}
        {pick("dietary", "Diet", ["Vegetarian", "Non-vegetarian", "Prefer not to say"], "Not answered")}
      </div>
      <button type="submit" className="btn" disabled={Boolean(busy)}>{busy === "save" ? "Saving…" : "Save match profile"}</button>
    </form>
  );
}

function BadgesPanel() {
  const { me } = useMe();
  const badges: [string, string][] = [
    ["Publication-Verified", "Earned by ORCID verification."],
    ["Faculty-Endorsed", "Given when the faculty member you named endorses you."],
    ["Platform-Proven", "100 points in 90 days. Lasts 12 months, renewed through use."],
  ];
  return (
    <section className="panel" id="badges">
      <h2>Badges</h2>
      <div className="three">{badges.filter(([name]) => name !== "Faculty-Endorsed" || !isFaculty(me.profile)).map(([name, how]) => <div className="inset" key={name}><strong>{name}</strong><p><Chip tone={me.badges.includes(name) ? "green" : "grey"}>{me.badges.includes(name) ? "Earned" : "Not yet"}</Chip></p><p className="muted small">{how}</p></div>)}</div>
      {me.badges.includes("Platform-Proven") && me.profile.platform_proven_until && <p className="small">Platform-Proven until {new Date(me.profile.platform_proven_until).toLocaleDateString("en-US", { dateStyle: "medium" })}.</p>}
      <h3>How this is calculated: {me.points90} of 100 points in the last 90 days</h3>
      <table>
        <thead><tr><th>Activity</th><th>Points</th><th>Yours, last 90 days</th></tr></thead>
        <tbody>{POINT_RULES.map((rule) => <tr key={rule.kind}><td>{rule.label}</td><td>{rule.points}</td><td>{me.pointsLog.filter((entry) => entry.kind === rule.kind).reduce((sum, entry) => sum + entry.points, 0)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

type Endorsement = { name: string; email: string; sentAt: string | null; state: "waiting" | "sent" | "endorsed" | "declined" } | null;
const ENDORSEMENT_STATES = { waiting: "Not sent yet", sent: "Email sent, waiting for an answer", endorsed: "Endorsed", declined: "Declined" };

// Fix list, item 14, with item 17's notice next to the two fields.
function Endorser() {
  const view = useView<Endorsement>("d2p_my_endorsement");
  const { me } = useMe();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const request = view.data;
  if (me.profile.faculty_endorsed_at) return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await view.act(async () => {
      await rpc("d2p_name_endorser", { full_name: name, address: email });
      await post("/api/d2p/endorser");
    }, "Saved.");
    if (done) { setName(""); setEmail(""); }
  }

  return (
    <section className="panel" id="endorser">
      <h2>Faculty endorsement</h2>
      {view.error && <p className="small" role="alert">{view.error}</p>}
      {request && <p className="small">{request.name} ({request.email}): <strong>{ENDORSEMENT_STATES[request.state]}</strong></p>}
      {request?.state === "waiting" && <p><button type="button" className="btn outline" disabled={view.busy} onClick={() => void view.act(() => post("/api/d2p/endorser"))}>Send the email</button></p>}
      <form onSubmit={submit}>
        <p className="muted small">{ENDORSER_FIELD_NOTICE}</p>
        <div className="two">
          <label className="field"><span className="field-label">{request ? "Name a different endorser" : "Endorser's full name"}</span><input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="field"><span className="field-label">Endorser&apos;s email</span><input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        </div>
        <button type="submit" className="btn" disabled={view.busy}>Ask for an endorsement</button>
      </form>
    </section>
  );
}

function MemberId() {
  const { me, refresh, notice } = useMe();
  const link = memberLink(me.profile.eyewee_id);
  const chosen = me.profile.eyewee_public_badges ?? [];
  const run = (fn: string, args: Record<string, unknown>) => rpc(fn, args).then(refresh).catch((error: Error) => notice(error.message));
  async function share() {
    if (!me.profile.eyewee_public) { notice("Turn the public page on before sharing your link."); return; }
    if (navigator.share) await navigator.share({ title: "My member page", url: link }).catch(() => undefined);
    else { await navigator.clipboard.writeText(link); notice("Link copied."); }
  }
  return (
    <section className="panel" id="member-id">
      <h2>Member ID</h2>
      <p><code>{me.profile.eyewee_id}</code></p>
      {/* the same string is shown, copied and opened */}
      <p className="member-link"><code>{link}</code></p>
      {/* the same sentence as Privacy Policy 4A.3 and eyewee's member card */}
      <p className="muted small">Your member ID is permanent. It is the same in Doc2Postdoc and eyewee when you use the same email address. If you need to change your email address, contact us first so we can keep your member ID.</p>
      {/* Item 10 of the Consent and Notice Wording, word for word. It starts off and is never turned on for you. */}
      <Check checked={me.profile.eyewee_public} onChange={(value) => void run("d2p_eyewee_settings", { make_public: value, regenerate: false })}>
        {PUBLIC_PAGE_LABEL}: {me.profile.eyewee_public ? "On" : "Off"}
      </Check>
      <p className="muted small">{PUBLIC_PAGE_NOTICE}</p>
      {me.badges.length > 0 && (
        <fieldset>
          <legend className="field-label">Badges to show</legend>
          {/* one switch for each badge */}
          {me.badges.map((badge) => (
            <Check key={badge} checked={chosen.includes(badge)} onChange={(value) => void run("d2p_eyewee_public_badges", { chosen: value ? [...chosen, badge] : chosen.filter((item) => item !== badge) })}>{badge}</Check>
          ))}
        </fieldset>
      )}
      <p className="actions">
        <button type="button" className="btn outline" onClick={() => navigator.clipboard.writeText(link).then(() => notice("Link copied."))}>Copy</button>
        <button type="button" className="btn outline" onClick={() => void share()}>Share link</button>
      </p>
    </section>
  );
}
