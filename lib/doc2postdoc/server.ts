import "server-only";

import { createServerClient } from "@supabase/ssr";
import { liveCookies, sessionCookieWrites } from "@/lib/d2p/sessionCookie";
import { cookies } from "next/headers";
import { requireSupabaseEnv } from "./env";

export async function createDoc2PostdocServerClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = requireSupabaseEnv();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() { return liveCookies(cookieStore.getAll()); },
      setAll(cookiesToSet) {
        try { sessionCookieWrites(cookiesToSet, cookieStore.getAll()).forEach(({ name, value, options }) => cookieStore.set(name, value, options)); } catch { /* Server Components cannot mutate cookies. */ }
      },
    },
  });
}

export async function requireDoc2PostdocUser() {
  const supabase = await createDoc2PostdocServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { supabase, user: null };
  return { supabase, user };
}
