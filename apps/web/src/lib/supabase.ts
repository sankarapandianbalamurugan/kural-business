import { createClient } from "@supabase/supabase-js";

// The next phase will attach this factory to the live auth and data services.
export function createSupabaseClient() {
  const url: string | undefined = import.meta.env.VITE_SUPABASE_URL;
  const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  const endpoint = new URL(url);
  if (endpoint.protocol !== "https:" || !key.startsWith("sb_publishable_")) {
    throw new Error("Use an HTTPS Supabase URL and a publishable key.");
  }
  return createClient(endpoint.href, key, {
    auth: { storageKey: "kural-production:auth" },
  });
}
