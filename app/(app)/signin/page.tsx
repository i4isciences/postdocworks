import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in | Doc2Postdoc" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "" } = await searchParams;
  const target = /^(\/connect\/eyewee\?state=[A-Za-z0-9_-]+|\/api\/sso\/eyewee\?state=[A-Za-z0-9_-]+|\/dashboard\/endorsements)$/.test(next) ? next : "/dashboard";
  // already signed in: no need to type anything again
  const { user } = await requireDoc2PostdocUser();
  if (user) redirect(target);
  return <SignInForm next={target} />;
}
