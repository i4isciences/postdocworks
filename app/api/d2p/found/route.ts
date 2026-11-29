import { NextResponse } from "next/server";
import { requireAcceptedMember } from "@/lib/d2p/member";

// The "eyewee found something" card: how many papers matching the member's own focus keywords PubMed added in
// the last seven days. Only the keywords are sent to PubMed, from this server, with nothing that identifies
// the member. If PubMed cannot be reached the card simply offers a gap search instead.
const CACHE_MS = 12 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; papers: number }>();

export async function GET() {
  const member = await requireAcceptedMember();
  if (!member.ok) return NextResponse.json({ error: member.error }, { status: member.status });
  // row-level security returns only the member's own row
  const { data } = await member.supabase.from("doc2postdoc_profiles").select("focus_keywords").eq("id", member.user.id).maybeSingle();
  const keywords = ((data?.focus_keywords as string[] | null) ?? [])
    .map((word) => word.replace(/["[\]()]/g, " ").trim()).filter(Boolean).slice(0, 3);
  if (!keywords.length) return NextResponse.json({ papers: 0 });

  const term = keywords.map((word) => `"${word}"[Title/Abstract]`).join(" AND ");
  const saved = cache.get(term);
  if (saved && Date.now() - saved.at < CACHE_MS) return NextResponse.json({ papers: saved.papers });
  try {
    const url = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&rettype=count&datetype=edat&reldate=7&term=${encodeURIComponent(term)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!response.ok) return NextResponse.json({ papers: 0 });
    const result = (await response.json()) as { esearchresult?: { count?: string } };
    const papers = Number(result.esearchresult?.count) || 0;
    if (cache.size > 500) cache.clear();
    cache.set(term, { at: Date.now(), papers });
    return NextResponse.json({ papers });
  } catch {
    return NextResponse.json({ papers: 0 });
  }
}
