import { createClient } from "@supabase/supabase-js";

export function createSupabaseClient() {
  const url: string | undefined = import.meta.env.VITE_SUPABASE_URL;
  const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  const endpoint = new URL(url);
  const localDevelopment =
    import.meta.env.DEV &&
    endpoint.protocol === "http:" &&
    (endpoint.hostname === "127.0.0.1" ||
      endpoint.hostname === "localhost" ||
      endpoint.hostname === "[::1]");
  if (
    (!localDevelopment && endpoint.protocol !== "https:") ||
    endpoint.username ||
    endpoint.password ||
    endpoint.pathname !== "/" ||
    endpoint.search ||
    endpoint.hash ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  ) {
    throw new Error("Use a Supabase project URL and a publishable key.");
  }
  return createClient(endpoint.origin, key, {
    auth: { storageKey: "kural-production:auth" },
  });
}
