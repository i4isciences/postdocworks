// "PubMed ID: check that the member's name appears among the authors of that paper." (Fix list, item 3.)
export type Author = { last: string; fore: string; initials: string };

// accents, case and punctuation don't matter
const words = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
const TITLES = new Set(["dr", "prof", "professor", "mr", "mrs", "ms", "phd", "md"]);

const decode = (text: string) =>
  text.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, number: string) => String.fromCodePoint(Number(number)))
    .replace(/&apos;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&");

/** The paper's own authors, from PubMed's XML. Editors, investigators and authors of cited papers don't count. */
export function authorsFromPubmedXml(xml: string): Author[] {
  const own = xml.replace(/<(InvestigatorList|ReferenceList)\b[\s\S]*?<\/\1>/g, "");
  const list = /<AuthorList\b[^>]*>([\s\S]*?)<\/AuthorList>/.exec(own)?.[1] ?? "";
  return [...list.matchAll(/<Author\b[^>]*>([\s\S]*?)<\/Author>/g)].map((match) => {
    const field = (tag: string) => decode(new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(match[1])?.[1] ?? "");
    return { last: field("LastName"), fore: field("ForeName"), initials: field("Initials") };
  });
}

/**
 * True when one author has the member's family name AND a matching given name. Where either side has only an
 * initial, the initials must agree; two full given names must be the same ("John" does not match "Jane").
 * Name order doesn't matter, so family-name-first spellings work.
 */
export function nameAmongAuthors(name: string, authors: Author[]): boolean {
  return authorPositions(name, authors).length > 0;
}

/** The places on the author list (1 is the first author) that fit the member's name. Usually one. */
export function authorPositions(name: string, authors: Author[]): number[] {
  const mine = words(name).filter((word) => !TITLES.has(word));
  if (mine.length < 2) return [];
  const fits = (author: Author) => {
    const family = words(author.last);
    if (!family.length || !family.every((word) => mine.includes(word))) return false;
    const given = mine.filter((word) => !family.includes(word));
    // PubMed sometimes puts initials ("JA") where the first name belongs: short and all capitals
    const initialsOnly = /^(\p{Lu}{1,3}[ .-]*)+$/u.test(author.fore.trim());
    const fore = words(author.fore);
    const full = initialsOnly ? [] : fore.filter((word) => word.length > 1);
    // each letter of "Initials" is one initial
    const initials = !fore.length ? words(author.initials).join("") : initialsOnly ? fore.join("") : fore.map((word) => word[0]).join("");
    return given.some((word) => {
      if (word.length === 1) return initials.startsWith(word);
      if (full.length) return full.includes(word) || full.join("") === word;
      return initials.startsWith(word[0]);
    });
  };
  return authors.flatMap((author, index) => (fits(author) ? [index + 1] : []));
}
