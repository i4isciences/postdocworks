import type { Metadata } from "next";
import { Logo } from "@/components/app/ui";
import { memberLabel } from "@/lib/d2p/labels";
import Link from "next/link";
import { createDoc2PostdocServerClient } from "@/lib/doc2postdoc/server";

// Search engines must not list member pages (fix list, item 9). next.config.ts sends the same as a header.
export const metadata: Metadata = { title: "Member page | Doc2Postdoc", robots: { index: false, follow: false } };

// The database returns only these two things: no name, research field or institution (fix list, item 8).
type PublicPage = { verified: boolean; badges: string[] };

export default async function MemberPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createDoc2PostdocServerClient();
  const { data } = /^[A-Za-z0-9-]{8,16}$/.test(code) ? await supabase.rpc("d2p_public_page", { code }) : { data: null };
  const page = data as PublicPage | null;
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Logo />
        {page ? (
          <>
            <h1>{memberLabel(page.verified)}</h1>
            {page.badges.length > 0 && <p className="chips">{page.badges.map((badge) => <span key={badge} className="chip chip-purple">{badge}</span>)}</p>}
          </>
        ) : (
          <p>This member page is not available.</p>
        )}
        <Link href="/">Doc2Postdoc home</Link>
      </section>
    </main>
  );
}
