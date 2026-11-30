import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/app/ui";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { linkConfigured, STATE_PATTERN } from "@/lib/eyewee/link";
import { CONNECT_EYEWEE } from "@/lib/d2p/legal";

export const metadata: Metadata = { title: "Connect eyewee | Doc2Postdoc", robots: { index: false } };

export default async function ConnectEyeweePage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const { state = "" } = await searchParams;
  const valid = STATE_PATTERN.test(state);
  const { supabase, user } = await requireDoc2PostdocUser();
  if (!user) redirect(`/signin?next=${encodeURIComponent(valid ? `/connect/eyewee?state=${state}` : "/dashboard/eyewee")}`);
  const { data: accepted } = await supabase.rpc("d2p_my_acceptance");
  if (accepted !== true) redirect(`/accept?next=${encodeURIComponent(valid ? `/connect/eyewee?state=${state}` : "/dashboard/eyewee")}`);
  const { data: profile } = await supabase.from("doc2postdoc_profiles").select("role, stage_code").eq("id", user.id).single();
  const faculty = profile?.role === "faculty" || profile?.stage_code === "faculty";
  // Off until Ranjit writes "go". The database enforces it; anything but a clear yes counts as off.
  const open = (await supabase.rpc("d2p_eyewee_connect_open")).data === true;

  return (
    <main className="auth-page">
      <section className="auth-card wide">
        <Logo />
        <h1>{CONNECT_EYEWEE.title}</h1>
        {faculty ? (
          <p>Coming soon: eyewee is not on for faculty accounts yet.</p>
        ) : !open ? (
          <p>Connecting to eyewee is not on yet.</p>
        ) : !linkConfigured() ? (
          <p>The eyewee connection is not set up yet.</p>
        ) : !valid ? (
          <p>Start the connection from eyewee, or from the eyewee page of your dashboard.</p>
        ) : (
          <>
            <p>You are signed in as <strong>{user.email}</strong>. Continue only if you started this yourself, just now.</p>
            {/* Item 19, word for word: lib/d2p/legal.ts */}
            <div className="share-list"><p>{CONNECT_EYEWEE.body}</p></div>
            <form method="post" action="/api/eyewee-link" className="field">
              <input type="hidden" name="state" value={state} />
              <button type="submit" name="choice" value="connect" className="btn">{CONNECT_EYEWEE.connect}</button>
              <button type="submit" name="choice" value="not_now" className="btn outline">{CONNECT_EYEWEE.notNow}</button>
            </form>
          </>
        )}
        <Link href="/dashboard/eyewee">Back to your dashboard</Link>
      </section>
    </main>
  );
}
