"use client";

import { Source_Serif_4 } from "next/font/google";
import { FormEvent, useState } from "react";
import { ArrowRight } from "lucide-react";
import { rpc } from "@/components/app/data";
import { CONTINENTS, SERVICES, STAGES, US_REGIONS } from "@/lib/d2p/config";
import { DOC2POSTDOC_PILLAR_NAMES } from "@/lib/doc2postdoc/taxonomy";

const serif = Source_Serif_4({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-source-serif" });

type Form = Record<
  "display_name" | "stage_code" | "pillar" | "thesis_topic" | "institution" | "department" | "city" | "state_province" | "country" | "continent" | "usa_region"
  | "languages" | "hobbies" | "academic_memberships" | "social_memberships" | "marital_status" | "dietary", string
> & { say_hello_opt_in: boolean; broadcast_opt_in: boolean };

const ROLE_NAMES: Record<string, string> = { phd_student: "PhD student", postdoc: "Postdoc", faculty: "Faculty" };

export function ProfileSetup({ role, signedUp, initial }: { role: string; signedUp: boolean; initial: Form }) {
  // The role is chosen at sign-up. Only PhD students have a choice here (Doc 1 or Doc 2).
  const stages = !signedUp && !initial.stage_code ? ["doc1", "doc2", "postdoc"]
    : role === "faculty" ? ["faculty"] : role === "postdoc" ? ["postdoc"] : ["doc1", "doc2"];
  const [form, setForm] = useState<Form>({ ...initial, stage_code: initial.stage_code || (stages.length === 1 ? stages[0] : "") });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof Form, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));
  const student = form.stage_code === "doc1" || form.stage_code === "doc2";
  const american = /^(united states|usa|us)/i.test(form.country.trim());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.display_name.trim() || !form.stage_code || !form.pillar) { setError("Enter your name, career stage and broad field."); return; }
    setBusy(true); setError("");
    try {
      await rpc("d2p_save_profile", { p: form });
      window.location.assign("/dashboard");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We could not save your profile.");
      setBusy(false);
    }
  }
  async function signOut() {
    await fetch("/api/doc2postdoc/auth", { method: "DELETE" });
    window.location.assign("/signin");
  }

  const input = (key: keyof Form, label: string, placeholder = "") => (
    <div className="d2p-pf-field">
      <label htmlFor={key}>{label}</label>
      <input id={key} type="text" value={String(form[key])} placeholder={placeholder} disabled={busy} onChange={(event) => set(key, event.target.value)} />
    </div>
  );
  const select = (key: keyof Form, label: string, options: string[][], empty: string, required = false) => (
    <div className="d2p-pf-field">
      <label htmlFor={key}>{label} {required && <span className="d2p-pf-req">*</span>}</label>
      <select id={key} value={String(form[key])} required={required} disabled={busy} onChange={(event) => set(key, event.target.value)}>
        <option value="">{empty}</option>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </div>
  );
  const plain = (values: string[]) => values.map((value) => [value, value]);
  const section = (number: number, title: string, note: string) => (
    <>
      <div className="d2p-pf-section-head"><span className="d2p-pf-section-num">{number}</span><h2>{title}</h2></div>
      <p className="d2p-pf-section-sub">{note}</p>
    </>
  );

  return (
    <div className={`${serif.variable} d2p-pf-body`}>
      <div className="d2p-pf-wrap">
        <header className="d2p-pf-header">
          <div className="d2p-pf-kicker">
            Doc2Postdoc · Signed in as {initial.display_name || "you"}{ROLE_NAMES[role] ? ` (${ROLE_NAMES[role]})` : ""} ·{" "}
            <button type="button" className="d2p-pf-back inline" onClick={signOut}>Not you? Sign out</button>
          </div>
          <h1>Finish your match profile</h1>
          <p>Your account is ready. These details help you find people in your field. Only the starred fields are needed.</p>
        </header>

        <form onSubmit={submit}>
          <section className="d2p-pf-card">
            {section(1, "About you", "Required")}
            <div className="d2p-pf-row2">
              <div className="d2p-pf-field">
                <label htmlFor="display_name">Name <span className="d2p-pf-req">*</span></label>
                <input id="display_name" type="text" required value={form.display_name} disabled={busy} onChange={(event) => set("display_name", event.target.value)} />
              </div>
              {select("stage_code", "Career stage", STAGES.filter((stage) => stages.includes(stage.code)).map((stage) => [stage.code, stage.label]), "Select one", true)}
            </div>
          </section>

          <section className="d2p-pf-card">
            {section(2, "Field and research", "Your broad field is required")}
            {select("pillar", "Broad field", plain(DOC2POSTDOC_PILLAR_NAMES), "Select one", true)}
            {student && input("thesis_topic", "Thesis topic", "e.g. IL-6 signalling in lung inflammation")}
            {input("academic_memberships", "Academic memberships", "Comma-separated")}
            {input("social_memberships", "Social memberships", "Comma-separated")}
          </section>

          <section className="d2p-pf-card">
            {section(3, "Location and institution", "Optional. Used for how far a match can reach")}
            <div className="d2p-pf-row2">{input("institution", "Institution, campus or workplace")}{input("department", "Department")}</div>
            <div className="d2p-pf-row2">{input("city", "City")}{input("state_province", "State or province")}</div>
            <div className="d2p-pf-row2">{input("country", "Country")}{select("continent", "Continent", plain(CONTINENTS), "Select one")}</div>
            {american && select("usa_region", "US region", plain([...US_REGIONS, "Prefer not to say"]), "Select one")}
          </section>

          <section className="d2p-pf-card">
            {section(4, "Personal and lifestyle", "Optional. You can leave any of these blank")}
            {input("languages", "Languages spoken", "e.g. Hindi, Tamil, English")}
            {input("hobbies", "Hobbies and interests outside academia")}
            <div className="d2p-pf-row2">
              {select("marital_status", "Marital status", plain(["Single", "Married", "Looking", "Prefer not to say"]), "Not answered")}
              {select("dietary", "Diet", plain(["Vegetarian", "Non-vegetarian", "Prefer not to say"]), "Not answered")}
            </div>
          </section>

          <section className="d2p-pf-card">
            {section(5, "Matching preferences", "You can change these at any time")}
            <div className="d2p-pf-check-row">
              <input type="checkbox" id="say_hello_opt_in" checked={form.say_hello_opt_in} disabled={busy} onChange={(event) => set("say_hello_opt_in", event.target.checked)} />
              <div><label htmlFor="say_hello_opt_in">Let people say hello to me</label><p className="d2p-pf-hint">{SERVICES.matching.name} hellos are not switched on yet.</p></div>
            </div>
            <div className="d2p-pf-check-row">
              <input type="checkbox" id="broadcast_opt_in" checked={form.broadcast_opt_in} disabled={busy} onChange={(event) => set("broadcast_opt_in", event.target.checked)} />
              <div><label htmlFor="broadcast_opt_in">Also include me in the wider ring</label><p className="d2p-pf-hint">Requests from people who are not your connections.</p></div>
            </div>
          </section>

          <div className="d2p-pf-actions">
            <button type="submit" className="d2p-pf-submit" disabled={busy}>{busy ? "Saving…" : "Save and go to my dashboard"} <ArrowRight size={15} /></button>
            <p className="d2p-pf-foot-note">You can change any of this later under My profile and badges.</p>
            {error && <p className="d2p-pf-error" role="alert">{error}</p>}
          </div>
        </form>
      </div>
    </div>
  );
}
