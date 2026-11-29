import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { Shell } from "@/components/app/Shell";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { supabase, user } = await requireDoc2PostdocUser();
  if (!user) redirect("/signin");
  // Nothing in the dashboard until the current Terms and Privacy Policy are accepted. The database enforces
  // the same rule in every member function.
  const { data: pending } = await supabase.rpc("d2p_signup_pending");
  if (pending === true) redirect("/signup?finish=1");
  const { data: accepted } = await supabase.rpc("d2p_my_acceptance");
  if (accepted !== true) redirect("/accept");
  // First time in: the profile page comes before the dashboard.
  const { data: profile } = await supabase.from("doc2postdoc_profiles").select("profile_completed_at").eq("id", user.id).single();
  if (profile && !profile.profile_completed_at) redirect("/complete-profile");
  return <Shell>{children}</Shell>;
}
