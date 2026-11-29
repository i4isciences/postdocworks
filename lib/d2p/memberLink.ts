// The link a member sees, copies and shares: always the same string, and always one that opens (fix list, item 7).
// Until eyewee.id points at this app, that is the real address, <this site>/id/<ID>. Once it does, set
// NEXT_PUBLIC_MEMBER_LINK_BASE=https://eyewee.id and next.config.ts redirects eyewee.id/<ID> to the public page.
export function memberLink(code: string): string {
  const base = process.env.NEXT_PUBLIC_MEMBER_LINK_BASE || `${window.location.origin}/id`;
  // the design shows "eyewee.id/<ID>" without "https://"; shown and copied stay the same string
  return `${base.replace(/\/+$/, "").replace(/^https:\/\/(?=eyewee\.id)/, "")}/${code}`;
}
