import type { Metadata } from "next";
import { ProfileBadges } from "@/components/app/ProfileBadges";
import { signupDetails } from "@/lib/d2p/signupDetails";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";

export const metadata: Metadata = { title: "My profile and badges | Doc2Postdoc" };

export default async function Page({ searchParams }: { searchParams: Promise<{ orcid?: string }> }) {
  const { orcid = "" } = await searchParams;
  const { user } = await requireDoc2PostdocUser();
  return <ProfileBadges orcidResult={orcid} signup={user ? await signupDetails(user.id) : null} />;
}
