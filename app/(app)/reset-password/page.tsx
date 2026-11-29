import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { ResetForm } from "./ResetForm";

export const metadata: Metadata = { title: "Choose a new password | Doc2Postdoc", robots: { index: false } };

// Reached from the reset email (which signs the member in), so only someone with that email gets here signed out.
export default async function ResetPasswordPage() {
  const { user } = await requireDoc2PostdocUser();
  if (!user) redirect("/forgot-password?expired=1");
  return <ResetForm email={user.email ?? ""} />;
}
