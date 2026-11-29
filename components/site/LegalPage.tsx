import { readFileSync } from "node:fs";
import path from "node:path";
import { LEGAL_EFFECTIVE_DATE } from "@/lib/d2p/legal";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import "@/app/(site)/landing.css";

// The supplied Terms and Privacy Policy, kept exactly as written. It is our own static content; never
// interpolate user input into it.
export function LegalPage({ name }: { name: "terms" | "privacy" }) {
  let html = readFileSync(path.join(process.cwd(), "content", "legal", `${name}.html`), "utf8");
  // Both leave the two dates blank, to be filled in with the deployment date.
  if (LEGAL_EFFECTIVE_DATE) {
    html = html.replace(/(Effective date:|Last updated:)\s*_{3,}/g, (_, label: string) => `${label} ${LEGAL_EFFECTIVE_DATE}`);
  }
  return (
    <main className="teaser-site lp">
      <SiteHeader />
      <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: html }} />
      <SiteFooter />
    </main>
  );
}
