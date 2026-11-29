import "server-only";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";
import { ACCEPT_REQUIRED } from "@/lib/d2p/legal";

/** For server routes: signed in AND the current Terms and Privacy Policy accepted. Fails closed. */
export async function requireAcceptedMember() {
  const { supabase, user } = await requireDoc2PostdocUser();
  if (!user) return { ok: false as const, status: 401, error: "Sign in first.", supabase, user: null };
  const { data, error } = await supabase.rpc("d2p_my_acceptance");
  if (error) return { ok: false as const, status: 503, error: "Please try again in a moment.", supabase, user: null };
  if (data !== true) return { ok: false as const, status: 403, error: ACCEPT_REQUIRED, supabase, user: null };
  return { ok: true as const, supabase, user };
}
