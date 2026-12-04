import type { SupabaseClient } from "@supabase/supabase-js";
import { isIsoDate, parseVoiceDraft, type VoiceDraft } from "./contract";

export type VoiceSettings = { enabled: boolean; match: boolean; ask: boolean };
export type VoiceService = {
  settings(shop: string, signal: AbortSignal): Promise<VoiceSettings>;
  save(shop: string, settings: VoiceSettings): Promise<void>;
  process(
    shop: string,
    input: Blob | string,
    signal: AbortSignal,
    prior?: VoiceDraft,
  ): Promise<{ draft: VoiceDraft; today: string }>;
};

export function createVoiceService(client: SupabaseClient): VoiceService {
  return {
    async settings(shop, signal) {
      const { data, error } = await client
        .from("business_settings")
        .select("voice_enabled,voice_match_items,voice_ask_customer")
        .eq("business_id", shop)
        .abortSignal(signal)
        .single();
      if (error) throw error;
      return {
        enabled: data.voice_enabled,
        match: data.voice_match_items,
        ask: data.voice_ask_customer,
      };
    },
    async save(shop, settings) {
      const { error } = await client.rpc("voice_preferences", {
        p_business: shop,
        p_enabled: settings.enabled,
        p_match: settings.match,
        p_ask: settings.ask,
      });
      if (error) throw error;
    },
    async process(shop, input, signal, prior) {
      const body = new FormData();
      body.set("shop", shop);
      if (prior) body.set("draft", JSON.stringify(prior));
      body.set("request", crypto.randomUUID());
      if (typeof input === "string") body.set("transcript", input);
      else body.set("audio", input, "recording");
      const { data, error } = await client.functions.invoke("voice-draft", {
        body,
        signal,
      });
      if (error) throw error;
      const draft = parseVoiceDraft(data?.draft);
      if (!draft || typeof data?.today !== "string" || !isIsoDate(data.today))
        throw new Error("Invalid voice result");
      return { draft, today: data.today };
    },
  };
}
