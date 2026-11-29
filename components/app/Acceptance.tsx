import { ACCEPTANCE_PARTS } from "@/lib/d2p/legal";

/** Item 15's sentence, word for word. Each document name opens its full text in a new tab. */
export function AcceptanceSentence() {
  const [start, terms, middle, privacy, end] = ACCEPTANCE_PARTS;
  return (
    <>
      {start}
      <a href="/terms" target="_blank" rel="noreferrer">{terms}</a>
      {middle}
      <a href="/privacy" target="_blank" rel="noreferrer">{privacy}</a>
      {end}
    </>
  );
}
