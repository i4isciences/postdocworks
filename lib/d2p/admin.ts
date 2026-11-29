import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseSecretKey, requireSupabaseEnv } from "@/lib/doc2postdoc/env";

export function adminClient() {
  const secret = getSupabaseSecretKey();
  if (!secret) return null;
  return createClient(requireSupabaseEnv().url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
