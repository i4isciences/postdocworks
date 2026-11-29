import "server-only";
import { adminClient } from "./admin";

// What the sign-up form holds that the member profile table does not: phone, the endorser's phone and
// relationship, patents and trademarks. Only the form the database applied to this account carries its user_id,
// so a form someone else sent for the same address is never read. Callers pass the signed-in member's own ID.

export type SignupDetails = { phone: string; endorserName: string; endorserEmail: string; endorserPhone: string; endorserRelationship: string; patents: string[]; trademarks: string[] };

const list = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

export async function signupDetails(userId: string): Promise<SignupDetails | null> {
  const admin = adminClient();
  if (!admin) return null;
  const { data, error } = await admin.from("credential_applications")
    .select("phone, endorser_name, endorser_email, endorser_phone, endorser_relationship, patents, trademarks")
    .eq("user_id", userId).order("email_verified_at", { ascending: false }).limit(1);
  if (error) { console.error("Could not read the sign-up details", error.message); return null; }
  const form = data?.[0];
  if (!form) return null;
  return {
    phone: form.phone ?? "", endorserName: form.endorser_name ?? "", endorserEmail: form.endorser_email ?? "",
    endorserPhone: form.endorser_phone ?? "", endorserRelationship: form.endorser_relationship ?? "",
    patents: list(form.patents), trademarks: list(form.trademarks),
  };
}

/**
 * The phone typed at sign-up becomes the member's "contact details to swap" phone. It is only added when they have
 * no contact record yet, so a number they later change or remove never comes back.
 */
export async function keepSignupPhone(userId: string) {
  try {
    const admin = adminClient();
    const phone = (await signupDetails(userId))?.phone.trim();
    if (!admin || !phone) return;
    const { error } = await admin.from("d2p_contacts").upsert({ member_id: userId, phone: phone.slice(0, 40), note: "" }, { onConflict: "member_id", ignoreDuplicates: true });
    if (error) console.error("Could not keep the sign-up phone", error.message);
  } catch (error) {
    console.error("Could not keep the sign-up phone", error);
  }
}
