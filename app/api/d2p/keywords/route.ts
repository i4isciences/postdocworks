import { NextResponse } from "next/server";
import { requireAcceptedMember } from "@/lib/d2p/member";
import { adminClient } from "@/lib/d2p/admin";

// Focus keywords come from ORCID and PubMed, never from a dropdown or free typing, so they are
// read here and written with the service key. Members cannot edit them.
async function getJson(url: string) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

async function pubmedTerms(ids: string[]) {
  if (!ids.length) return [];
  const response = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&id=${ids.join(",")}`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) return [];
  const xml = await response.text();
  return [...xml.matchAll(/<(?:Keyword|DescriptorName)\b[^>]*>([^<]+)</g)].map((match) => match[1]);
}

// MeSH headings that describe almost every paper say nothing about a member's focus.
const GENERIC = new Set(["humans", "animals", "male", "female", "adult", "mice", "middle aged", "aged"]);

export async function POST() {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  const { supabase, user } = member;
  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: "Keyword lookup is not configured." }, { status: 503 });
  const { data: row } = await supabase.from("doc2postdoc_profiles").select("orcid_id, pubmed_id, orcid_verified_at, pubmed_verified_at").eq("id", user.id).single();
  // Only records shown to be the member's own: ORCID by sign-in, PubMed by the author-name check.
  const profile = { orcid_id: row?.orcid_verified_at ? (row.orcid_id as string) : "", pubmed_id: row?.pubmed_verified_at ? (row.pubmed_id as string) : "" };
  if (!profile.orcid_id && !profile.pubmed_id) return NextResponse.json({ error: "Verify your ORCID iD or PubMed ID first." }, { status: 400 });

  const found: string[] = [];
  let reached = false;
  if (profile.orcid_id) {
    try {
      const orcid = (await getJson(`https://pub.orcid.org/v3.0/${profile.orcid_id}/keywords`)) as { keyword?: { content?: string }[] };
      found.push(...(orcid.keyword ?? []).flatMap((item) => (item.content ?? "").split(/[,;]/)));
      reached = true;
    } catch { /* try PubMed below */ }
  }
  try {
    let ids: string[] = profile.pubmed_id ? [profile.pubmed_id] : [];
    if (profile.orcid_id) {
      const search = (await getJson(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=20&term=${profile.orcid_id}[auid]`)) as { esearchresult?: { idlist?: string[] } };
      ids = [...new Set([...ids, ...(search.esearchresult?.idlist ?? [])])];
    }
    found.push(...(await pubmedTerms(ids)));
    reached = true;
  } catch { /* handled by the reached flag */ }
  if (!reached) return NextResponse.json({ error: "ORCID and PubMed are unavailable right now. Try again later." }, { status: 502 });

  const counts = new Map<string, number>();
  for (const raw of found) {
    const term = raw.trim().toLowerCase();
    if (term.length > 1 && term.length <= 60 && !GENERIC.has(term)) counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  const keywords = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([term]) => term);
  const { error } = await admin.from("doc2postdoc_profiles").update({ focus_keywords: keywords }).eq("id", user.id);
  if (error) return NextResponse.json({ error: "Unable to save keywords." }, { status: 500 });
  return NextResponse.json({ keywords });
}
