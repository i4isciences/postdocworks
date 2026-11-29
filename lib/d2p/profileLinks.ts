// Group B of the Verified rule: a link whose domain matches. No live check. The database repeats this
// (d2p_link_ok), so a link can't get in another way.
export const PROFILE_SITES = {
  linkedin: { label: "LinkedIn", domain: "linkedin.com", placeholder: "https://www.linkedin.com/in/..." },
  scholar: { label: "Google Scholar", domain: "scholar.google.com", placeholder: "https://scholar.google.com/citations?user=..." },
  researchgate: { label: "ResearchGate", domain: "researchgate.net", placeholder: "https://www.researchgate.net/profile/..." },
} as const;
export type ProfileSite = keyof typeof PROFILE_SITES;

export function isProfileLink(site: ProfileSite, value: string): boolean {
  try {
    const url = new URL(value);
    const domain: string = PROFILE_SITES[site].domain;
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      && (url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}
