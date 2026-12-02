// Group B of the Verified rule: a link whose domain matches. No live check. The database repeats this
// (d2p_link_ok), so a link can't get in another way.
export const PROFILE_SITES = {
  linkedin: { label: "LinkedIn", domain: "linkedin.com", example: "linkedin.com/in/your-name", placeholder: "linkedin.com/in/..." },
  scholar: { label: "Google Scholar", domain: "scholar.google.com", example: "scholar.google.com/citations?user=your-id", placeholder: "scholar.google.com/citations?user=..." },
  researchgate: { label: "ResearchGate", domain: "researchgate.net", example: "researchgate.net/profile/Your-Name", placeholder: "researchgate.net/profile/..." },
} as const;
export type ProfileSite = keyof typeof PROFILE_SITES;

/** People paste "linkedin.com/in/..." without the https://. It is added for them, before the link is checked and saved. */
export function withHttps(value: string): string {
  const text = value.trim();
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text;
  return `https://${text.replace(/^\/+/, "")}`;
}

/** What to tell a member whose link does not belong in this field. */
export function profileLinkProblem(site: ProfileSite): string {
  const { label, domain, example } = PROFILE_SITES[site];
  return `${label}: paste your profile link from ${domain}, like ${example}`;
}

// The part that says whose profile it is. Each one may be on only one account (the database: d2p_profile_key).
const hasProfilePart = (site: ProfileSite, url: URL) =>
  site === "scholar" ? Boolean(url.searchParams.get("user"))
    : (site === "linkedin" ? /^\/+in\/+[^/]+/i : /^\/+profile\/+[^/]+/i).test(url.pathname);

/** Checks a link that has already been through withHttps. */
export function isProfileLink(site: ProfileSite, value: string): boolean {
  if (/\s/.test(value)) return false; // the database refuses spaces too
  try {
    const url = new URL(value);
    const domain: string = PROFILE_SITES[site].domain;
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      && (url.hostname === domain || url.hostname.endsWith(`.${domain}`))
      && hasProfilePart(site, url);
  } catch {
    return false;
  }
}
