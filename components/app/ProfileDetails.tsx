"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { stageLabel } from "@/lib/d2p/config";
import type { SignupDetails } from "@/lib/d2p/signupDetails";
import { isFaculty, useMe } from "./data";
import { Chip } from "./ui";

// Everything the member has told us, in one place: the sign-up form and the profile page.

const ROLE_NAMES = { phd_student: "PhD student", postdoc: "Postdoc", faculty: "Faculty", industry: "Industry" };
const RELATIONSHIPS: Record<string, string> = { pi: "Primary PI", coauthor: "Co-authored a publication with me", committee: "Served on my thesis committee" };

type Row = [label: string, value: ReactNode];

const link = (url: string) => (/^https?:\/\//i.test(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\/(www\.)?/i, "")}</a> : url);

function Group({ title, edit, rows }: { title: string; edit?: [href: string, label: string]; rows: Row[] }) {
  const filled = rows.filter(([, value]) => value);
  const empty = rows.filter(([, value]) => !value).map(([label]) => label);
  return (
    <section className="detail-group">
      <h3>{title}{edit && <Link href={edit[0]} aria-label={`${edit[1]}: ${title}`}>{edit[1]}</Link>}</h3>
      {filled.length > 0 && <dl>{filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {empty.length > 0 && <p className="muted small">Not added: {empty.join(", ")}.</p>}
    </section>
  );
}

export function ProfileDetails({ signup }: { signup: SignupDetails | null }) {
  const { me } = useMe();
  const p = me.profile;
  const student = p.stage_code === "doc1" || p.stage_code === "doc2";
  const links = (url: string) => (url ? link(url) : "");
  const endorser: Row[] = [
    ["Name", signup?.endorserName],
    ["Email", signup?.endorserEmail],
    ["Phone", signup?.endorserPhone],
    ["Relationship", signup?.endorserName ? RELATIONSHIPS[signup.endorserRelationship] : ""],
  ];
  const numbers: Row[] = [["Patents", signup?.patents.join(", ")], ["Trademarks", signup?.trademarks.join(", ")]];

  return (
    <section className="panel" id="details">
      <h2>Your details</h2>
      <p className="muted small">Only you see this page. What other members see is limited to your match card and, if you turn it on, your public page.</p>
      <Group title="About you" edit={["/dashboard/profile#match", "Edit"]} rows={[
        ["Name", p.display_name], ["Email", me.contact.email], ["Role", ROLE_NAMES[p.role]], ["Career stage", p.stage_code ? stageLabel(p.stage_code) : ""],
      ]} />
      <Group title="Contact details to swap" edit={["/dashboard/settings", "Edit"]} rows={[["Phone", me.contact.phone], ["Anything else", me.contact.note]]} />
      <Group title="Field and research" edit={["/dashboard/profile#match", "Edit"]} rows={[
        ["Broad field", p.pillar], ...(student ? [["Thesis topic", p.thesis_topic] as Row] : []),
        ["Focus keywords", p.focus_keywords.length ? <span className="chips">{p.focus_keywords.map((keyword) => <Chip key={keyword} tone="green">{keyword}</Chip>)}</span> : ""],
        ["Academic memberships", p.academic_memberships], ["Social memberships", p.social_memberships],
      ]} />
      <Group title="Publication record and profiles" edit={["/dashboard/profile#identity", "Edit"]} rows={[
        ["ORCID iD", p.orcid_id ? `${p.orcid_id}${p.orcid_verified_at ? " (linked by ORCID sign-in)" : " (Pending)"}` : ""],
        ["PubMed ID", p.pubmed_id ? `${p.pubmed_id}${p.pubmed_verified_at ? " (your name is among the authors)" : " (not confirmed)"}` : ""],
        ["LinkedIn", links(p.linkedin_url)], ["Google Scholar", links(p.scholar_url)], ["ResearchGate", links(p.researchgate_url)],
        ...(p.no_publication || p.thesis_link || p.conference_link ? [["Thesis link", links(p.thesis_link)] as Row, ["Conference link", links(p.conference_link)] as Row] : []),
      ]} />
      <Group title="Location and institution" edit={["/dashboard/profile#match", "Edit"]} rows={[
        ["Institution", p.institution], ["Department", p.department], ["City", p.city], ["State or province", p.state_province],
        ["Country", p.country], ["Continent", p.continent], ...(p.usa_region ? [["US region", p.usa_region] as Row] : []),
      ]} />
      <Group title="Personal and lifestyle" edit={["/dashboard/profile#match", "Edit"]} rows={[
        ["Languages", p.languages], ["Hobbies", p.hobbies], ["Marital status", p.marital_status], ["Diet", p.dietary],
      ]} />
      <Group title="Matching preferences" edit={["/dashboard/settings", "Edit"]} rows={[
        ["Say hello", p.say_hello_opt_in ? "People may say hello to me" : "Off"], ["Wider ring", p.broadcast_opt_in ? "Included" : "Off"],
      ]} />
      {!isFaculty(p) && endorser.some(([, value]) => value) && <Group title="Faculty endorser named at sign-up" edit={["/dashboard/profile#endorser", "Status"]} rows={endorser} />}
      {numbers.some(([, value]) => value) && <Group title="Patents and trademarks named at sign-up" rows={numbers} />}
    </section>
  );
}
