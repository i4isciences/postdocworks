import type { Metadata } from "next";
import { LegalPage } from "@/components/site/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Use — Doc2Postdoc & eyewee",
  description: "The terms that apply to the Doc2Postdoc and eyewee services, operated by I4I Sciences LLC.",
};

export default function Page() {
  return <LegalPage name="terms" />;
}
