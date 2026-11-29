import type { Metadata } from "next";
import { SignupChooser } from "./SignupChooser";

export const metadata: Metadata = { title: "Sign up | Doc2Postdoc" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ ref?: string; finish?: string }> }) {
  const { ref = "", finish } = await searchParams;
  return <SignupChooser referral={/^[A-Za-z0-9]{8}$/.test(ref) ? ref : ""} finish={finish === "1"} />;
}
