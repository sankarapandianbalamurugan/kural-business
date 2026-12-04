import { voiceHandler } from "./handler.ts";
import { openAiVoice, ProviderError } from "./providers.ts";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const apiKey = Deno.env.get("OPENAI_API_KEY");
const origin = Deno.env.get("VOICE_APP_ORIGIN");
const limit = Number(Deno.env.get("VOICE_DAILY_LIMIT") ?? "50");
const bytes = Number(Deno.env.get("VOICE_MAX_BYTES") ?? "4194304");
if (
  !url ||
  !anon ||
  !serviceKey ||
  !origin ||
  !Number.isInteger(limit) ||
  !Number.isInteger(bytes) ||
  bytes < 1024 ||
  bytes > 8_388_608
)
  throw new Error("Invalid voice configuration");

Deno.serve(
  voiceHandler({
    origin,
    maximumBytes: bytes,
    provider: apiKey
      ? openAiVoice(
          apiKey,
          Deno.env.get("VOICE_STT_MODEL") ?? "gpt-4o-mini-transcribe",
          Deno.env.get("VOICE_EXTRACT_MODEL") ?? "gpt-4o-mini",
        )
      : undefined,
    async authenticate(token, signal) {
      const response = await fetch(url + "/auth/v1/user", {
        headers: { apikey: anon, Authorization: `Bearer ${token}` },
        signal,
      });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new ProviderError(502);
      const profile = await response.json();
      return typeof profile.id === "string" ? profile.id : null;
    },
    async reserve(shop, actor, request, signal) {
      const response = await fetch(url + "/rest/v1/rpc/reserve_voice_request", {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_business: shop,
          p_actor: actor,
          p_request: request,
          p_daily_limit: limit,
        }),
        signal,
      });
      if (!response.ok)
        throw new ProviderError(
          [403, 409, 429].includes(response.status) ? response.status : 502,
        );
      const result = await response.json();
      if (typeof result.today !== "string") throw new ProviderError(502);
      return result.today;
    },
  }),
);
