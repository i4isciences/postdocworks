import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { ProfileSetup } from "./ProfileSetup";

export const metadata: Metadata = { title: "Finish your profile | Doc2Postdoc", robots: { index: false } };

// Shown once, between the first sign-in and the dashboard.
export default async function CompleteProfilePage() {
  const { supabase, user } = await requireDoc2PostdocUser();
  if (!user) redirect("/signin");
  const { data: pending } = await supabase.rpc("d2p_signup_pending");
  if (pending === true) redirect("/signup?finish=1");
  const { data: accepted } = await supabase.rpc("d2p_my_acceptance");
  if (accepted !== true) redirect("/accept?next=/dashboard");
  const { data: profile, error } = await supabase.from("doc2postdoc_profiles").select("*").eq("id", user.id).single();
  if (error || !profile) throw new Error("Your profile could not be loaded. Please try again.");
  if (profile.profile_completed_at) redirect("/dashboard");
  const text = (key: string) => String(profile[key] ?? "");
  return (
    <ProfileSetup
      role={text("role")}
      signedUp={Boolean(profile.signup_completed_at)}
      initial={{
        display_name: text("display_name"), stage_code: text("stage_code"), pillar: text("pillar"), thesis_topic: text("thesis_topic"),
        institution: text("institution"), department: text("department"), city: text("city"), state_province: text("state_province"),
        country: text("country"), continent: text("continent"), usa_region: text("usa_region"),
        languages: text("languages"), hobbies: text("hobbies"), academic_memberships: text("academic_memberships"),
        social_memberships: text("social_memberships"), marital_status: text("marital_status"), dietary: text("dietary"),
        say_hello_opt_in: profile.say_hello_opt_in === true, broadcast_opt_in: profile.broadcast_opt_in === true,
      }}
    />
  );
}
