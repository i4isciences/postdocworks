import { redirect } from "next/navigation";
import { createDoc2PostdocServerClient } from "@/lib/doc2postdoc/server";
import { hasSignedInBefore } from "@/lib/d2p/returning";

// Every "Sign in" button on the home page comes here: signed in goes to the dashboard, a browser that has signed
// in before gets the sign-in page, and everyone else gets sign-up. Each of those two pages links to the other.
export async function GET() {
  let signedIn = false;
  try {
    const supabase = await createDoc2PostdocServerClient();
    signedIn = Boolean((await supabase.auth.getUser()).data.user);
  } catch (error) {
    console.error("Could not check the session", error);
  }
  if (signedIn) redirect("/dashboard");
  redirect((await hasSignedInBefore()) ? "/signin" : "/signup");
}
