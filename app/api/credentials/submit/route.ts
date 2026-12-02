import { NextResponse } from "next/server";
import { pubmedAuthorMatch, verifyOrcidLive, verifyPubmedLive } from "../../../../lib/credentials/liveVerify";
import { adminClient } from "@/lib/d2p/admin";
import { sendAuthEmail } from "@/lib/d2p/authEmail";
import { keepSignupPhone } from "@/lib/d2p/signupDetails";
import { PRIVACY_EFFECTIVE_DATE, PRIVACY_VERSION, TERMS_EFFECTIVE_DATE, TERMS_VERSION } from "@/lib/d2p/legal";
import { ORCID_TAKEN, PROFILE_TAKEN } from "@/lib/d2p/identity";
import { isOrcidId } from "@/lib/d2p/orcid";
import { isProfileLink, profileLinkProblem, withHttps, type ProfileSite } from "@/lib/d2p/profileLinks";
import { tooMany } from "@/lib/d2p/rateLimit";
import { claimForBrowser } from "@/lib/d2p/signupClaim";
import { createDoc2PostdocServerClient } from "../../../../lib/doc2postdoc/server";
import { after } from "next/server";
import { sendPendingEndorserEmail } from "@/lib/d2p/endorser";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[+()\d\s-]{7,20}$/;
const pmidPattern = /^\d{4,9}$/;
const relationships = new Set(["pi", "coauthor", "committee"]);
// the one required role question
const ROLES = new Set(["phd_student", "postdoc", "faculty"]);

function str(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 500) : "";
}

function isValidUrl(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const numbers = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length >= 5).map((item) => item.trim().slice(0, 40)).slice(0, 20) : [];

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Please fill in the form and try again." }, { status: 400 });
    const fullName = str(body.fullName).slice(0, 160);
    const email = str(body.email).toLowerCase();
    const phone = str(body.phone);
    const role = str(body.role);
    const noPublication = body.noPublication === true;
    const orcid = noPublication ? "" : str(body.orcid);
    const pmid = noPublication ? "" : str(body.pmid);
    const thesisLink = noPublication ? str(body.thesisLink) : "";
    const conferenceLink = noPublication ? str(body.conferenceLink) : "";
    const links: Record<ProfileSite, string> = { linkedin: withHttps(str(body.linkedin)), scholar: withHttps(str(body.scholar)), researchgate: withHttps(str(body.researchgate)) };
    const faculty = role === "faculty";
    const endorserName = faculty ? "" : str(body.endorserName).slice(0, 160);
    const endorserEmail = faculty ? "" : str(body.endorserEmail).toLowerCase();
    const endorserPhone = faculty ? "" : str(body.endorserPhone);
    const endorserRelationship = relationships.has(str(body.endorserRelationship)) ? str(body.endorserRelationship) : "pi";
    const patents = numbers(body.patents);
    const trademarks = numbers(body.trademarks);

    const errors: string[] = [];
    if (fullName.length < 2) errors.push("Enter your full name.");
    if (!ROLES.has(role)) errors.push("Choose your role: PhD student, Postdoc or Faculty.");
    if (body.accepted !== true) errors.push("Tick the box to confirm you are 18 or older and agree to the Terms of Use and the Privacy Policy.");
    if (!emailPattern.test(email)) errors.push("Enter a valid email address.");
    if (phone && !phonePattern.test(phone)) errors.push("Enter a valid phone number.");
    if (orcid && !isOrcidId(orcid)) errors.push("Enter a valid ORCID iD.");
    if (pmid && !pmidPattern.test(pmid)) errors.push("Enter a valid PubMed ID.");
    if (!isValidUrl(thesisLink)) errors.push("Enter a valid thesis link.");
    if (!isValidUrl(conferenceLink)) errors.push("Enter a valid conference link.");
    for (const [site, value] of Object.entries(links) as [ProfileSite, string][]) {
      if (value && !isProfileLink(site, value)) errors.push(profileLinkProblem(site));
    }
    if (Boolean(endorserName) !== Boolean(endorserEmail)) errors.push("Provide both the endorser's name and email, or leave both blank.");
    if (endorserEmail && !emailPattern.test(endorserEmail)) errors.push("Enter a valid endorser email address.");
    if (endorserEmail && endorserEmail === email) errors.push("Your endorser must be another person.");
    if (endorserPhone && !phonePattern.test(endorserPhone)) errors.push("Enter a valid endorser phone number.");
    if (errors.length) return NextResponse.json({ error: errors[0] }, { status: 400 });

    const limited = await tooMany(request, "signup", 10, 3600, { value: email, max: 5 });
    if (limited) return limited;

    // Only the server can save a sign-up form, and the database creates no account without one.
    const admin = adminClient();
    if (!admin) {
      console.error("Sign-up is not configured: SUPABASE_SECRET_KEY is missing.");
      return NextResponse.json({ error: "Sign-up is not available right now. Please try again later." }, { status: 503 });
    }

    const [orcidResult, pmidResult] = await Promise.all([
      orcid ? verifyOrcidLive(orcid) : Promise.resolve(null),
      pmid ? verifyPubmedLive(pmid) : Promise.resolve(null),
    ]);
    if (orcidResult?.status === "not_found") {
      return NextResponse.json({ error: "We could not find an ORCID record for that iD. Check it, or clear the field." }, { status: 400 });
    }
    if (pmidResult?.status === "not_found") {
      return NextResponse.json({ error: "We could not find a PubMed publication for that ID. Check it, or clear the field." }, { status: 400 });
    }
    // A lookup that is down never blocks joining: the member just isn't Verified until it is checked.
    const authorMatch = pmid ? await pubmedAuthorMatch(pmid, fullName) : null;
    const authorCheck = authorMatch?.check ?? null;
    // One researcher, one account: refused here with a clear message. The database holds the same rule for two
    // sign-ups that arrive at once. Until the database script has run there is nothing to ask, and sign-up works.
    const { data: taken, error: takenError } = await admin.rpc("d2p_identity_taken", {
      p_email: email, p_orcid: orcid, p_linkedin: links.linkedin, p_scholar: links.scholar, p_researchgate: links.researchgate,
      p_pmid: pmid, p_positions: authorMatch?.positions ?? [],
    });
    if (takenError) console.warn("Sign-up identifier check is not available:", takenError.message);
    else if (taken) return NextResponse.json({ error: taken === "orcid" ? ORCID_TAKEN : PROFILE_TAKEN }, { status: 409 });

    const record = {
      claim_hash: await claimForBrowser(),
      full_name: fullName,
      email,
      phone,
      member_role: role,
      no_publication: noPublication,
      orcid,
      orcid_verified: false,
      pmid,
      pmid_verified: pmidResult?.status === "valid",
      pmid_author_match: authorCheck === "match",
      pmid_author_positions: authorMatch?.positions ?? [],
      dissertation_link: thesisLink,
      abstract_link: conferenceLink,
      linkedin: links.linkedin,
      scholar: links.scholar,
      researchgate: links.researchgate,
      endorser_name: endorserName,
      endorser_email: endorserEmail,
      endorser_phone: endorserPhone,
      endorser_relationship: endorserRelationship,
      patents,
      trademarks,
      terms_version: TERMS_VERSION,
      privacy_version: PRIVACY_VERSION,
      terms_effective_date: TERMS_EFFECTIVE_DATE,
      privacy_effective_date: PRIVACY_EFFECTIVE_DATE,
      age_confirmed: true,
      terms_accepted_at: new Date().toISOString(),
    };
    const save = (row: Record<string, unknown>) => admin.from("credential_applications").insert(row).select("id").single();
    // Some columns come with database scripts (effective dates: November 30; author positions: one account for each
    // identifier). Until a script has run, sign-up still works and only those values are not saved.
    const newer = [["terms_effective_date", "privacy_effective_date"], ["pmid_author_positions"]];
    const row: Record<string, unknown> = { ...record };
    let { data: saved, error: insertError } = await save(row);
    for (let attempt = 0; attempt < newer.length && insertError; attempt++) {
      const message = insertError.message;
      const missing = newer.find((columns) => columns.some((column) => column in row && message.includes(column)));
      if (!missing) break;
      console.warn(`Sign-up saved without ${missing.join(" and ")}: a database script has not been run yet.`);
      for (const column of missing) delete row[column];
      ({ data: saved, error: insertError } = await save(row));
    }
    if (insertError || !saved) throw insertError ?? new Error("The sign-up form was not saved.");

    // A signed-in owner finishing an interrupted sign-up: the address is already confirmed, so apply it now.
    const session = await createDoc2PostdocServerClient();
    const { data: { user } } = await session.auth.getUser();
    if (user && user.email?.toLowerCase() === email) {
      const { data: pending } = await session.rpc("d2p_signup_pending");
      if (pending === true) {
        const { error } = await admin.rpc("d2p_finish_signup", { member: user.id, form_id: saved.id });
        if (error) throw error;
        await keepSignupPhone(user.id);
        after(() => sendPendingEndorserEmail(user.id).catch((problem) => console.error("Endorser email failed", problem)));
        return NextResponse.json({ success: true, finished: true });
      }
    }

    const mail = await sendAuthEmail(email, "signin", fullName);
    if (!mail.ok) {
      return NextResponse.json({ error: "Your form is saved, but we could not send the confirmation email. Please try again in a few minutes." }, { status: 503 });
    }

    return NextResponse.json({ success: true, pubmed: authorCheck });
  } catch (error) {
    console.error("Sign-up failed", error);
    return NextResponse.json({ error: "We could not save your sign-up. Please try again." }, { status: 500 });
  }
}
