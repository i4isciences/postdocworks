"use client";

import Image from "next/image";
import { ReactNode, useState } from "react";
import { stageLabel } from "@/lib/d2p/config";
import { Card, memberLabel, rpc } from "./data";
import { EYE_SHAPES, EYE_VIEWBOX } from "./eyeArt";

export function Eye({ size = 88, tint = 0 }: { size?: number; tint?: number }) {
  // The iris shifts from orange toward red as usage nears 100%.
  const heat = Math.min(1, Math.max(0, tint));
  const mix = (from: number, to: number) => Math.round(from + (to - from) * heat);
  const fills: Record<string, string> = {
    "eye-white": "var(--eye-white)", "eye-ink": "var(--eye-ink)", pupil: "#182d5a", glint: "#fff",
    iris: `rgb(${mix(244, 214)}, ${mix(167, 50)}, ${mix(37, 40)})`,
    "iris-light": `rgb(${mix(255, 240)}, ${mix(210, 128)}, ${mix(122, 116)})`,
  };
  return (
    <svg className="eye" width={size} height={Math.round((size / 192.3) * 100)} viewBox={EYE_VIEWBOX} aria-hidden="true">
      {EYE_SHAPES.map(([role, d]) => <path key={d} d={d} fill={fills[role]} fillRule={role === "eye-ink" ? "evenodd" : undefined} />)}
    </svg>
  );
}

/** The Doc2Postdoc logo as supplied in the dashboard design. */
export function Logo({ width = 190 }: { width?: number }) {
  return (
    <span className="brand-logo">
      <Image src="/doc2postdoc-logo.png" alt="Doc2Postdoc" width={width} height={Math.round((width / 975) * 324)} priority />
    </span>
  );
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "?";
export const Avatar = ({ name }: { name: string }) => <span className="avatar">{initials(name)}</span>;

export function Chip({ children, tone = "grey" }: { children: ReactNode; tone?: "grey" | "green" | "purple" | "gold" | "orange" }) {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}

export function Badges({ card }: { card: Pick<Card, "verified" | "badges"> }) {
  return (
    <>
      <Chip tone={card.verified ? "green" : "grey"}>{memberLabel(card.verified)}</Chip>
      {/* a different label: ORCID sign-in only */}
      {card.badges.includes("Publication-Verified") && <Chip tone="green">Publication-Verified</Chip>}
      {card.badges.includes("Faculty-Endorsed") && <Chip tone="gold">Faculty-Endorsed</Chip>}
      {card.badges.includes("Platform-Proven") && <Chip tone="purple">Platform-Proven</Chip>}
    </>
  );
}

export function PersonRow({ card, chips, detail, children }: { card: Card; chips?: ReactNode; detail?: string; children?: ReactNode }) {
  return (
    <article className="person">
      <Avatar name={card.name} />
      <div className="person-body">
        <p><strong>{card.name}</strong> <span className="muted">· {stageLabel(card.stage)}{card.institution ? ` · ${card.institution}` : ""}</span></p>
        <p className="chips"><Badges card={card} />{chips}</p>
        <p className="muted small">{detail ?? card.languages}</p>
      </div>
      <div className="person-actions">{children}</div>
    </article>
  );
}

export function Choice({ options, value, onChange, label }: { options: readonly (readonly string[])[]; value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="pills" role="radiogroup" aria-label={label}>
        {options.map(([key, text]) => (
          <button key={key} type="button" role="radio" aria-checked={value === key} className={value === key ? "pill on" : "pill"} onClick={() => onChange(key)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

export function Check({ checked, onChange, disabled, children }: { checked: boolean; onChange?: (value: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled || !onChange} onChange={(event) => onChange?.(event.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** The calm stop at the last step of a service that has not opened yet. Nothing is sent. */
export function OpeningSoon({ name, saved }: { name: string; saved?: boolean }) {
  return (
    <section className="soon" role="status">
      <h2>We&apos;re opening soon</h2>
      <p>{name} isn&apos;t taking requests just yet, so nothing has been sent.{saved ? " Your draft is saved." : ""} Thank you for exploring.</p>
    </section>
  );
}

export function StepHeader({ step, kicker, title, sub }: { step: number; kicker?: string; title: string; sub?: string }) {
  return (
    <header className="step-head">
      <p className="eyebrow orange">{kicker ?? `Step ${step} of 10`}</p>
      <h1>{title}</h1>
      {sub && <p className="muted">{sub}</p>}
      <div className="steps" aria-label={`Step ${step} of 10`}>
        {Array.from({ length: 10 }, (_, index) => <i key={index} className={index + 1 < step ? "done" : index + 1 === step ? "now" : ""} />)}
      </div>
    </header>
  );
}

const CATEGORIES = [["safety", "Safety"], ["conduct", "Conduct"], ["content", "Content"], ["ip", "Intellectual property"], ["privacy", "Privacy"]];

/** Report and Block stay visible on every screen that involves another person. */
export function ReportBlock({ memberId, context, onBlocked }: { memberId: string; context: string; onBlocked?: () => void }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("conduct");
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");

  async function report() {
    if (text.trim().length < 10) { setMessage("Describe what happened in at least 10 characters."); return; }
    try {
      await rpc("d2p_report", { target: memberId, context, category, description: text });
      setText(""); setMessage("Report sent. It will be reviewed.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to send the report."); }
  }
  async function block() {
    if (!window.confirm("Block this member? You will not see each other again, and any shared trip is cancelled.")) return;
    try { await rpc("d2p_block", { target: memberId }); onBlocked?.(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to block."); setOpen(true); }
  }

  return (
    <div className="report">
      <button type="button" className="link-danger" onClick={() => setOpen(!open)} aria-expanded={open}>Report</button>
      <button type="button" className="link-danger" onClick={block}>Block</button>
      {open && (
        <div className="report-form">
          <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Report category">
            {CATEGORIES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="What happened?" rows={3} />
          <button type="button" className="btn small" onClick={report}>Send report</button>
          {message && <p className="small">{message}</p>}
        </div>
      )}
    </div>
  );
}

export const Note = ({ children }: { children: ReactNode }) => <p className="note">{children}</p>;
export const Loading = ({ error }: { error?: string }) => <p className={error ? "note" : "muted"}>{error || "Loading…"}</p>;

export function timeAgo(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return minutes < 2880 ? "yesterday" : `${Math.round(minutes / 1440)} days ago`;
}
export function dayLabel(date: string | null) {
  if (!date) return "Date not set";
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
