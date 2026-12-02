// An ORCID iD's shape and check digit (ISO 7064 mod 11-2). The database repeats this (d2p_orcid_ok).
// A correct check digit only means the iD was typed correctly. Only ORCID sign-in proves whose it is.
export function isOrcidId(value: string): boolean {
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(value)) return false;
  const digits = value.replace(/-/g, "");
  let total = 0;
  for (const digit of digits.slice(0, 15)) total = (total + Number(digit)) * 2;
  const expected = (12 - (total % 11)) % 11;
  return digits[15] === (expected === 10 ? "X" : String(expected));
}
