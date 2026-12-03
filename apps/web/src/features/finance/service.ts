import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Activity,
  Advance,
  Attempt,
  Balance,
  LedgerBill,
  LineSummary,
  Posted,
  Quote,
  Stock,
  WirePayload,
  TransactionKind,
} from "./model";

export type BillFilters = {
  from: string;
  to: string;
  kind: TransactionKind | "";
};
export type Detail = {
  transaction: Activity;
  lines: LineSummary[];
  allocations: { bill_id: string; delta_paise: number }[];
};
export interface FinanceService {
  preview(shop: string, payload: WirePayload): Promise<Quote>;
  post(shop: string, attempt: Attempt): Promise<Posted>;
  balances(shop: string, signal: AbortSignal): Promise<Balance[]>;
  stock(shop: string, signal: AbortSignal): Promise<Stock[]>;
  openBills(shop: string, signal: AbortSignal): Promise<LedgerBill[]>;
  advances(shop: string, signal: AbortSignal): Promise<Advance[]>;
  bills(
    shop: string,
    filters: BillFilters,
    signal: AbortSignal,
  ): Promise<Activity[]>;
  detail(shop: string, id: string, signal: AbortSignal): Promise<Detail>;
}

export function createFinanceService(client: SupabaseClient): FinanceService {
  async function list<T>(
    table: string,
    shop: string,
    order: string,
    signal: AbortSignal,
  ) {
    const rows: T[] = [];
    const size = 200;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await client
        .from(table)
        .select("*")
        .eq("business_id", shop)
        .order(order)
        .range(offset, offset + size - 1)
        .abortSignal(signal)
        .returns<T[]>();
      if (error) throw error;
      rows.push(...data);
      if (data.length < size) return rows;
    }
  }
  return {
    async preview(shop, payload) {
      const { data, error } = await client.rpc(
        "preview_financial_transaction",
        {
          p_business: shop,
          p_payload: payload,
        },
      );
      if (error) throw error;
      const result = data as unknown as Quote | null;
      if (!result?.confirmation) throw new Error("Missing preview");
      return result;
    },
    async post(shop, attempt) {
      const { data, error } = await client.rpc("post_financial_transaction", {
        p_business: shop,
        p_request: attempt.request,
        p_payload: attempt.payload,
        p_confirmation: attempt.confirmation,
      });
      if (error) throw error;
      const result = data as unknown as Posted | null;
      if (!result?.id) throw new Error("Missing confirmation");
      return result;
    },
    balances: (shop, signal) =>
      list<Balance>("financial_party_balances", shop, "party_id", signal),
    stock: (shop, signal) =>
      list<Stock>("financial_inventory_balances", shop, "item_id", signal),
    openBills: (shop, signal) =>
      list<LedgerBill>(
        "financial_bill_balances",
        shop,
        "posting_number",
        signal,
      ),
    advances: (shop, signal) =>
      list<Advance>(
        "financial_available_advances",
        shop,
        "posting_number",
        signal,
      ),
    async bills(shop, filters, signal) {
      const rows: Activity[] = [];
      for (let offset = 0; ; offset += 200) {
        let query = client
          .from("financial_activity")
          .select("*")
          .eq("business_id", shop);
        if (filters.from) query = query.gte("business_date", filters.from);
        if (filters.to) query = query.lte("business_date", filters.to);
        if (filters.kind) query = query.eq("kind", filters.kind);
        const { data, error } = await query
          .order("business_date", { ascending: false })
          .order("posting_number", { ascending: false })
          .range(offset, offset + 199)
          .abortSignal(signal)
          .returns<Activity[]>();
        if (error) throw error;
        rows.push(...data);
        if (data.length < 200) return rows;
      }
    },
    async detail(shop, id, signal) {
      const [transaction, lines, allocations] = await Promise.all([
        client
          .from("financial_activity")
          .select("*")
          .eq("business_id", shop)
          .eq("id", id)
          .abortSignal(signal)
          .single<Activity>(),
        client
          .from("financial_lines")
          .select("*")
          .eq("business_id", shop)
          .eq("transaction_id", id)
          .order("line_number")
          .abortSignal(signal)
          .returns<LineSummary[]>(),
        client
          .from("financial_allocations")
          .select("bill_id,delta_paise")
          .eq("business_id", shop)
          .eq("transaction_id", id)
          .abortSignal(signal)
          .returns<Detail["allocations"]>(),
      ]);
      if (transaction.error) throw transaction.error;
      if (lines.error) throw lines.error;
      if (allocations.error) throw allocations.error;
      return {
        transaction: transaction.data,
        lines: lines.data,
        allocations: allocations.data,
      };
    },
  };
}
