import { isOrcidId } from "../d2p/orcid";
import { authorPositions, authorsFromPubmedXml } from "./authorMatch";

const pmidPattern = /^\d{4,9}$/;

export type LiveCheckStatus = "invalid" | "valid" | "not_found" | "unavailable";
export type LiveCheckResult = { status: LiveCheckStatus; message?: string; name?: string; title?: string; journal?: string };

type OrcidRecord = {
  person?: {
    name?: {
      "given-names"?: { value?: string } | null;
      "family-name"?: { value?: string } | null;
    } | null;
  } | null;
};

export async function verifyOrcidLive(id: string): Promise<LiveCheckResult> {
  if (!isOrcidId(id)) {
    return { status: "invalid", message: "Enter a valid ORCID iD, e.g. 0000-0002-1825-0097." };
  }
  try {
    const response = await fetch(`https://pub.orcid.org/v3.0/${id}/record`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });
    if (response.status === 404) return { status: "not_found", message: "No ORCID record found for this iD." };
    if (!response.ok) return { status: "unavailable", message: "ORCID lookup is temporarily unavailable." };
    const record = (await response.json()) as OrcidRecord;
    const given = record.person?.name?.["given-names"]?.value || "";
    const family = record.person?.name?.["family-name"]?.value || "";
    const name = [given, family].filter(Boolean).join(" ");
    return { status: "valid", name: name || undefined };
  } catch {
    return { status: "unavailable", message: "ORCID lookup is temporarily unavailable." };
  }
}

type EsummaryResponse = {
  result?: Record<string, { title?: string; fulljournalname?: string; error?: string } | string[]> & { uids?: string[] };
};

export async function verifyPubmedLive(pmid: string): Promise<LiveCheckResult> {
  if (!pmidPattern.test(pmid)) {
    return { status: "invalid", message: "Enter a valid numeric PubMed ID." };
  }
  try {
    const response = await fetch(
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!response.ok) return { status: "unavailable", message: "PubMed lookup is temporarily unavailable." };
    const data = (await response.json()) as EsummaryResponse;
    const entry = data.result?.[pmid];
    if (!entry || Array.isArray(entry) || "error" in entry) return { status: "not_found", message: "No publication found for this PubMed ID." };
    return { status: "valid", title: entry.title, journal: entry.fulljournalname };
  } catch {
    return { status: "unavailable", message: "PubMed lookup is temporarily unavailable." };
  }
}

export type AuthorCheck = "match" | "no_match" | "unavailable";

/** Is this person one of the paper's authors? "unavailable" means PubMed could not be read, not "no". */
export async function pubmedAuthorCheck(pmid: string, name: string): Promise<AuthorCheck> {
  return (await pubmedAuthorMatch(pmid, name)).check;
}

/** The same check, with the author positions that fit the name: one account for each author of a paper. */
export async function pubmedAuthorMatch(pmid: string, name: string): Promise<{ check: AuthorCheck; positions: number[] }> {
  if (!pmidPattern.test(pmid)) return { check: "no_match", positions: [] };
  try {
    const response = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&id=${pmid}`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return { check: "unavailable", positions: [] };
    const positions = authorPositions(name, authorsFromPubmedXml(await response.text()));
    return { check: positions.length ? "match" : "no_match", positions };
  } catch {
    return { check: "unavailable", positions: [] };
  }
}
