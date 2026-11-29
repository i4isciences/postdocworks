import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/app/ui";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { AcceptForm } from "./AcceptForm";

export const metadata: Metadata = { title: "Terms of Use and Privacy Policy | Doc2Postdoc", robots: { index: false } };

const SAFE_NEXT = /^\/(dashboard(\/[a-z]+)?|connect\/eyewee\?state=[A-Za-z0-9_-]+)$/;

// "Anyone who accepted an older version accepts the new one at next sign-in." (Item 15.)
export default async function AcceptPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "" } = await searchParams;
  const target = SAFE_NEXT.test(next) ? next : "/dashboard";
  const { supabase, user } = await requireDoc2PostdocUser();
  if (!user) redirect("/signin");
  const { data: pending } = await supabase.rpc("d2p_signup_pending");
  if (pending === true) redirect("/signup?finish=1");
  const { data } = await supabase.rpc("d2p_my_acceptance");
  if (data === true) redirect(target);
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Logo />
        <AcceptForm next={target} email={user.email ?? ""} />
      </section>
    </main>
  );
}
