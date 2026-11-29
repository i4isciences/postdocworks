"use client";

import { Logo } from "@/components/app/ui";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, GraduationCap, Microscope } from "lucide-react";
import { CredentialForm, type SignupRole } from "../credentials/CredentialForm";

const ROLE_CARDS: { role: SignupRole; title: string; text: string; start: string; Icon: typeof BookOpen }[] = [
  { role: "phd_student", title: "PhD student", text: "Facing the postdoc transition and want guidance from someone who has made the move.", start: "Start as a PhD student", Icon: GraduationCap },
  { role: "postdoc", title: "Postdoc", text: "You have made the transition. Build your profile and be found.", start: "Start as a Postdoc", Icon: Microscope },
  { role: "faculty", title: "Faculty", text: "Free during the free phase. Endorse your students and postdocs.", start: "Start as Faculty", Icon: BookOpen },
];

// "Add a role question: PhD student, Postdoc, or Faculty. Required." The form can't open without an answer.
export function SignupChooser({ referral, finish = false }: { referral: string; finish?: boolean }) {
  const [role, setRole] = useState<SignupRole | null>(null);
  useEffect(() => { if (referral) window.localStorage.setItem("d2p-ref", referral); }, [referral]);

  if (role) return <CredentialForm onClose={() => setRole(null)} role={role} />;
  return (
    <main className="auth-page">
      <section className="auth-card wide">
        <Link href="/"><Logo /></Link>
        <h1>How are you joining Doc2Postdoc?</h1>
        <p>Already have an account? <Link href="/signin"><u><strong>Sign in</strong></u></Link></p>
        {finish && <p className="note">Your email is confirmed. We received more than one sign-up form for it, so we have not used any. Please fill in yours once more, with the same email address.</p>}
        <div className="two">
          {ROLE_CARDS.map(({ role: value, title, text, start, Icon }) => (
            <button key={value} type="button" className="role-card" onClick={() => setRole(value)}>
              <Icon size={24} />
              <strong>{title}</strong>
              <span className="muted">{text}</span>
              <em>{start} <ArrowRight size={14} /></em>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
