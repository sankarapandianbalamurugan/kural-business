import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Activity,
  Advance,
  Attempt,
  Submission,
  StockEntry,
  LedgerEntry,
  ShopSummary,
  Balance,
  LedgerBill,
  LineSummary,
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
  stage(
    shop: string,
    attempt: Attempt,
    generation: string | null,
  ): Promise<Submission>;
  submission(shop: string, signal?: AbortSignal): Promise<Submission>;
  submit(shop: string, request: string): Promise<Submission>;
  acknowledge(shop: string, request: string): Promise<void>;
  stockHistory(
    shop: string,
    item: string,
    signal: AbortSignal,
  ): Promise<StockEntry[]>;
  ledger(
    shop: string,
    party: string,
    signal: AbortSignal,
  ): Promise<LedgerEntry[]>;
  summary(shop: string, signal: AbortSignal): Promise<ShopSummary[]>;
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
    filter?: [string, string],
  ) {
    const rows: T[] = [];
    const size = 200;
    for (let offset = 0; ; offset += size) {
      let query = client.from(table).select("*").eq("business_id", shop);
      if (filter) query = query.eq(...filter);
      const { data, error } = await query
        .order(order, { ascending: !filter })
        .order(filter ? "posting_number" : order, { ascending: !filter })
        .range(offset, offset + size - 1)
        .abortSignal(signal)
        .returns<T[]>();
      if (error) throw error;
      rows.push(...data);
      if (data.length < size) return rows;
    }
  }
  async function reconcile(
    name: string,
    args: Record<string, unknown>,
    signal?: AbortSignal,
  ) {
    const query = client.rpc(name, args);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw error;
    return data as unknown as Submission;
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
    stage: (shop, attempt, generation) =>
      reconcile("stage_financial_submission", {
        p_business: shop,
        p_request: attempt.request,
        p_payload: attempt.payload,
        p_confirmation: attempt.confirmation,
        p_generation: generation,
      }),
    submission: (shop, signal) =>
      reconcile("financial_submission_status", { p_business: shop }, signal),
    submit: (shop, request) =>
      reconcile("submit_staged_financial_transaction", {
        p_business: shop,
        p_request: request,
      }),
    async acknowledge(shop, request) {
      const { error } = await client.rpc("acknowledge_financial_submission", {
        p_business: shop,
        p_request: request,
      });
      if (error) throw error;
    },
    stockHistory: (shop, item, signal) =>
      list<StockEntry>(
        "financial_stock_history",
        shop,
        "business_date",
        signal,
        ["item_id", item],
      ),
    ledger: (shop, party, signal) =>
      list<LedgerEntry>(
        "financial_ledger_history",
        shop,
        "business_date",
        signal,
        ["party_id", party],
      ),
    summary: (shop, signal) =>
      list<ShopSummary>("financial_summary", shop, "business_id", signal),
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
