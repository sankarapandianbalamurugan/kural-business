import type { SupabaseClient } from "@supabase/supabase-js";
import type { Paper } from "../invoices/document";

export type ShopInput = {
  p_name: string;
  p_owner: string;
  p_category: string;
  p_phone: string;
  p_email: string;
  p_address: string;
  p_gstin: string;
  p_prefix: string;
  p_paper: Paper;
  p_footer: string;
  p_show_logo: boolean;
  p_tax_inclusive: boolean;
  p_whatsapp: boolean;
  p_logo_action: "keep" | "remove" | "replace";
  p_mime: string | null;
  p_image: string | null;
};
export function settingsService(client: SupabaseClient) {
  return {
    async shop(shop: string, signal: AbortSignal) {
      const [business, prefs, logo] = await Promise.all([
        client
          .from("businesses")
          .select("shop_name,owner_name,category,phone,email,address,gstin")
          .eq("id", shop)
          .abortSignal(signal)
          .single(),
        client
          .from("business_settings")
          .select(
            "receipt_prefix,receipt_paper,invoice_footer,invoice_show_logo,new_item_tax_inclusive,invoice_whatsapp_enabled",
          )
          .eq("business_id", shop)
          .abortSignal(signal)
          .single(),
        client
          .from("business_logos")
          .select("mime,image_base64")
          .eq("business_id", shop)
          .abortSignal(signal)
          .maybeSingle(),
      ]);
      if (business.error || prefs.error || logo.error)
        throw business.error ?? prefs.error ?? logo.error;
      return { ...business.data, ...prefs.data, logo: logo.data };
    },
    async save(shop: string, input: ShopInput) {
      const { error } = await client.rpc("save_shop_profile", {
        p_business: shop,
        ...input,
      });
      if (error) throw error;
    },
    async defaults(shop: string, signal: AbortSignal) {
      const { data, error } = await client
        .from("business_settings")
        .select("new_item_tax_inclusive,invoice_whatsapp_enabled")
        .eq("business_id", shop)
        .abortSignal(signal)
        .single();
      if (error) throw error;
      return {
        inclusive: !!data.new_item_tax_inclusive,
        whatsapp: !!data.invoice_whatsapp_enabled,
      };
    },
    async account(signal: AbortSignal) {
      const [profile, closure, memberships] = await Promise.all([
        client
          .from("profiles")
          .select("display_name,preferred_language")
          .abortSignal(signal)
          .maybeSingle(),
        client
          .from("account_closure_requests")
          .select("status,requested_at")
          .abortSignal(signal)
          .maybeSingle(),
        client
          .from("business_members")
          .select("id", { head: true, count: "exact" })
          .eq("role", "owner")
          .eq("active", true)
          .abortSignal(signal),
      ]);
      if (profile.error || closure.error || memberships.error)
        throw profile.error ?? closure.error ?? memberships.error;
      return {
        profile: profile.data,
        closure: closure.data,
        owned: memberships.count ?? 0,
      };
    },
    async setLanguage(language: "en" | "ta") {
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) throw error ?? new Error("Session missing");
      const result = await client
        .from("profiles")
        .update({ preferred_language: language })
        .eq("id", data.user.id)
        .select("id")
        .single();
      if (result.error) throw result.error;
    },
    async saveAccount(name: string, language: string) {
      const { error } = await client.rpc("save_account_profile", {
        p_name: name,
        p_language: language,
      });
      if (error) throw error;
    },
    async requestClosure(requested: boolean) {
      const { error } = await client.rpc("set_account_closure_request", {
        p_requested: requested,
      });
      if (error) throw error;
    },
  };
}
export type SettingsService = ReturnType<typeof settingsService>;
