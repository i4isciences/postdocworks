import "server-only";
import { after } from "next/server";
import { adminClient } from "@/lib/d2p/admin";
import { sendPendingEndorserEmail } from "@/lib/d2p/endorser";
import { keepSignupPhone } from "@/lib/d2p/signupDetails";
import { browserClaim } from "@/lib/d2p/signupClaim";

// The first time a new member's address is confirmed, the database applies the sign-up form they confirmed
// (d2p_confirm_signup), and then the one request email to a named endorser goes out. Both happen only once.
// A typed ORCID iD stays Pending: only ORCID sign-in proves it.
export async function confirmSignup(userId: string) {
  try {
    const admin = adminClient();
    if (!admin) return;
    // the database applies the form this browser sent; with conflicting forms from elsewhere it applies none
    const { data, error } = await admin.rpc("d2p_confirm_signup", { member: userId, claim: await browserClaim() });
    if (error) throw new Error(error.message);
    if (data !== "done") return;
    await keepSignupPhone(userId);
    after(() => sendPendingEndorserEmail(userId).catch((problem) => console.error("Endorser email failed", problem)));
  } catch (error) {
    console.error("Could not complete the sign-up after email confirmation", error);
  }
}
