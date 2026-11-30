// On-screen text from "Consent and Notice Wording: eyewee and Doc2Postdoc members" (November 26, 2026): "Use this
// text exactly as written." A change here needs a matching change in the published documents.

// Keep in step with d2p_legal_current() in supabase/migrations/202611300011_legal_effective_dates.sql.
export const TERMS_VERSION = "v8";
export const PRIVACY_VERSION = "v7";
export const TERMS_EFFECTIVE_DATE = "November 29, 2026";
export const PRIVACY_EFFECTIVE_DATE = "November 29, 2026";
/** Set to the deployment date on the day it goes live, e.g. "December 1, 2026". Empty keeps the supplied blank lines. */
export const LEGAL_EFFECTIVE_DATE: string = "November 29, 2026";

// 10. Public member page switch
export const PUBLIC_PAGE_LABEL = "Public page";
export const PUBLIC_PAGE_NOTICE =
  "When on, anyone with your link sees only \"Verified member\" (if you have it) and the badges you choose. \"Verified member\" means you linked a publication record and a professional profile. It does not confirm your identity, role or institution.";

// 15. Member sign-up acceptance. Split so the two document names can be links (components/app/Acceptance.tsx).
export const ACCEPTANCE_PARTS = ["I am 18 or older. I have read and agree to the ", "Terms of Use", " and the ", "Privacy Policy", "."] as const;

// 16. Help text under the ORCID, PubMed ID and profile link fields
export const CREDENTIAL_HELP =
  "A member is Verified with one publication record (ORCID or PubMed ID) and one professional profile (LinkedIn, ResearchGate or Google Scholar). Signing in with ORCID confirms that the ORCID record is yours. A typed ORCID iD without signing in shows as Pending.";

// 17. Next to the endorser name and email fields
export const ENDORSER_FIELD_NOTICE =
  "We will email this person once, with one reminder, to ask them to endorse you. Please enter only someone who is happy to be contacted.";

// 18. Faculty endorser email: that person's privacy notice
export const endorserEmailSubject = (member: string) => `${member} named you as a faculty endorser on Doc2Postdoc`;
export const endorserEmailBody = (member: string) =>
  `${member} named you as a faculty endorser on Doc2Postdoc. We use your email address only to send this request and to record your answer. You can ignore this email. To have your details removed, write to privacy@doc2postdoc.org.`;

// 19. Connecting to eyewee (Ranjit's final wording, November 30, 2026)
export const CONNECT_EYEWEE = {
  title: "Connect to eyewee",
  body: "If you connect, we send eyewee your name, role, career stage, research field, research keywords and the list of papers on your profile. We do not send your account email or phone number. eyewee tells us only whether you used it on a given day, so we can award points. You can disconnect at any time from either service.",
  connect: "Connect",
  notNow: "Not now",
} as const;

export const ACCEPT_REQUIRED = "Accept the current Terms of Use and Privacy Policy to continue.";
