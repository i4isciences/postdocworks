import type { Metadata } from "next";
import { ProfileBadges } from "@/components/app/ProfileBadges";
import { signupDetails } from "@/lib/d2p/signupDetails";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";

export const metadata: Metadata = { title: "My profile and badges | Doc2Postdoc" };

export default async function Page({ searchParams }: { searchParams: Promise<{ orcid?: string }> }) {
  const { orcid = "" } = await searchParams;
  const { user, supabase } = await requireDoc2PostdocUser();
  // empty until the database script for one identifier per account has run
  const { data: refused } = user ? await supabase.rpc("d2p_identity_refused") : { data: null };
  return <ProfileBadges orcidResult={orcid} signup={user ? await signupDetails(user.id) : null} refused={(refused as string[] | null) ?? []} />;
}
