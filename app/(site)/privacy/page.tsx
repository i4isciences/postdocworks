import type { Metadata } from "next";
import { LegalPage } from "@/components/site/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy — Doc2Postdoc & eyewee",
  description: "How I4I Sciences LLC (Doc2Postdoc and eyewee) handles personal information.",
};

export default function Page() {
  return <LegalPage name="privacy" />;
}
