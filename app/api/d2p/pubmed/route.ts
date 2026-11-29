import { NextResponse } from "next/server";
import { pubmedAuthorCheck } from "@/lib/credentials/liveVerify";
import { adminClient } from "@/lib/d2p/admin";
import { requireAcceptedMember } from "@/lib/d2p/member";

// "PubMed ID: check that the member's name appears among the authors of that paper." Only the server records
// the result; the database removes it again whenever the name or the ID changes.
export async function POST() {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: "The PubMed check is not set up yet." }, { status: 503 });
  const { data: profile, error } = await member.supabase.from("doc2postdoc_profiles").select("display_name, pubmed_id").eq("id", member.user.id).single();
  if (error || !profile) return NextResponse.json({ error: "Your profile could not be read." }, { status: 503 });
  if (!profile.pubmed_id) return NextResponse.json({ error: "Add a PubMed ID first." }, { status: 400 });

  const result = await pubmedAuthorCheck(profile.pubmed_id, profile.display_name);
  if (result !== "unavailable") {
    // only for the name and ID that were checked
    const saved = await admin.from("doc2postdoc_profiles").update({ pubmed_verified_at: result === "match" ? new Date().toISOString() : null })
      .eq("id", member.user.id).eq("pubmed_id", profile.pubmed_id).eq("display_name", profile.display_name);
    if (saved.error) return NextResponse.json({ error: "The result could not be saved. Please try again." }, { status: 503 });
  }
  return NextResponse.json({ result });
}
