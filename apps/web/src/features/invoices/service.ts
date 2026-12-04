import type { SupabaseClient } from "@supabase/supabase-js";
import type { Invoice } from "./document";
export function invoiceService(client: SupabaseClient) {
  return {
    async load(shop: string, sale: string, signal?: AbortSignal) {
      const query = client.rpc("sale_invoice_document", {
        p_business: shop,
        p_sale: sale,
      });
      const { data, error } = await (signal
        ? query.abortSignal(signal)
        : query);
      if (error) throw error;
      return data as unknown as Invoice | null;
    },
    async issue(shop: string, sale: string) {
      const { error } = await client.rpc("issue_sale_invoice", {
        p_business: shop,
        p_sale: sale,
      });
      if (error) throw error;
    },
  };
}
export type InvoiceService = ReturnType<typeof invoiceService>;
