import { settingsService } from "../features/settings/service";
import { invoiceService } from "../features/invoices/service";
import { createVoiceService } from "../features/voice/service";
import { createFinanceService } from "../features/finance/service";
import { createCatalogService } from "../features/catalog/service";
import type { Services, Role } from "./services";
import { createSupabaseClient } from "./supabase";

export function createLiveServices(): Services | null {
  const client = createSupabaseClient();
  if (!client) return null;
  return {
    ...(import.meta.env.VITE_ENABLE_VOICE === "true"
      ? { voice: createVoiceService(client) }
      : {}),
    settings: settingsService(client),
    invoices: invoiceService(client),
    finance: createFinanceService(client),
    catalog: createCatalogService(client),
    auth: {
      async restore() {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        return data.session?.user.id ?? null;
      },
      subscribe(handler) {
        const { data } = client.auth.onAuthStateChange((event, session) => {
          if (event !== "INITIAL_SESSION") handler(session?.user.id ?? null);
        });
        return () => data.subscription.unsubscribe();
      },
      async signInWithPassword(email, password) {
        const { data, error } = await client.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        if (!data.session) throw new Error("Session missing");
      },
      async requestOtp(phone) {
        const { error } = await client.auth.signInWithOtp({
          phone,
          options: { channel: "sms" },
        });
        if (error) throw error;
      },
      async verifyOtp(phone, token) {
        const { data, error } = await client.auth.verifyOtp({
          phone,
          token,
          type: "sms",
        });
        if (error) throw error;
        if (!data.session) throw new Error("Session missing");
      },
      async signOut() {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) throw error;
      },
    },
    businesses: {
      async list(signal) {
        const { data, error } = await client
          .from("business_members")
          .select("role, business:businesses!inner(id, shop_name, timezone)")
          .eq("active", true)
          .abortSignal(signal)
          .returns<
            {
              role: Role;
              business: { id: string; shop_name: string; timezone: string };
            }[]
          >();
        if (error) throw error;
        return data
          .map(({ role, business }) => ({
            id: business.id,
            name: business.shop_name,
            timezone: business.timezone,
            role,
          }))
          .sort((left, right) => left.name.localeCompare(right.name));
      },
      async create(input, requestId) {
        const { data, error } = await client.rpc("create_business", {
          p_request_id: requestId,
          p_shop_name: input.shopName,
          p_owner_name: input.ownerName,
          p_category: input.category,
          p_phone: input.phone ?? null,
          p_address: input.address,
          p_email: input.email,
          p_gstin: input.gstin,
          p_language: input.language,
        });
        if (error) throw error;
        if (typeof data !== "string") throw new Error("Business ID missing");
        return data;
      },
    },
  };
}
