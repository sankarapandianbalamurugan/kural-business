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

export type ReportRow = {
  reference: string | null;
  business_date: string | null;
  transaction_type: string | null;
  name: string | null;
  unit: string | null;
  quantity_thousandths: string | null;
  total_paise: string | null;
  paid_paise: string | null;
  outstanding_paise: string | null;
  cash_paise: string | null;
  status: string | null;
  tax_paise: string | null;
  discount_paise: string | null;
};
export type ReportFilters = {
  p_business: string;
  p_report: string;
  p_from: string | null;
  p_to: string | null;
  p_party: string | null;
  p_item: string | null;
  p_kind: string | null;
};
export type CostReport = {
  sales_count: number;
  covered_count: number;
  gross_profit_paise: string | null;
  revenue_paise: string;
  covered_cogs_paise: string;
  inventory_paise: string | null;
  unknown_items: number;
  cost_exceptions: number;
  uncovered_references: string[];
};
export type AnalyticsTotals = {
  starts: string;
  ends: string;
  sales: string;
  purchases: string;
  expenses: string;
  collections: string;
  supplier_payments: string;
  inflow: string;
  outflow: string;
  reversals: number;
};
export type Analytics = {
  currency: string;
  today: string;
  receivable: string;
  payable: string;
  periods: Partial<
    Record<"today" | "week" | "month" | "custom", AnalyticsTotals>
  >;
  recent: (Pick<
    Activity,
    "id" | "posting_number" | "kind" | "business_date"
  > & { total: string })[];
};
export type BillCursor = Pick<Activity, "business_date" | "posting_number">;
export type BillFilters = {
  search?: string;
  party?: string;
  before?: BillCursor;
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
  reportRows(
    filters: ReportFilters,
    offset: number,
    signal: AbortSignal,
  ): Promise<ReportRow[]>;
  exportReport(
    filters: ReportFilters,
    signal: AbortSignal,
  ): Promise<{ rows?: ReportRow[]; too_large?: boolean }>;
  costReport(
    shop: string,
    from: string,
    to: string,
    signal: AbortSignal,
  ): Promise<CostReport>;
  alertCount(shop: string, signal: AbortSignal): Promise<number>;
  dashboard(
    shop: string,
    from: string,
    to: string,
    signal: AbortSignal,
  ): Promise<Analytics>;
  preview(
    shop: string,
    payload: WirePayload,
    signal?: AbortSignal,
  ): Promise<Quote>;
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
    before?: BillCursor,
  ): Promise<StockEntry[]>;
  ledger(
    shop: string,
    party: string,
    signal: AbortSignal,
    before?: BillCursor,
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
  async function history<T>(
    table: string,
    shop: string,
    field: string,
    value: string,
    signal: AbortSignal,
    before?: BillCursor,
  ) {
    const query = client
      .from(table)
      .select("*")
      .eq("business_id", shop)
      .eq(field, value);
    if (before)
      query.or(
        `business_date.lt.${before.business_date},and(business_date.eq.${before.business_date},posting_number.lt.${before.posting_number})`,
      );
    const { data, error } = await query
      .order("business_date", { ascending: false })
      .order("posting_number", { ascending: false })
      .limit(51)
      .abortSignal(signal)
      .returns<T[]>();
    if (error) throw error;
    return data;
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
    async reportRows(filters, offset, signal) {
      const { data, error } = await client
        .rpc("financial_report_rows", { ...filters, p_offset: offset })
        .abortSignal(signal);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Invalid report rows");
      return data as ReportRow[];
    },
    async exportReport(filters, signal) {
      const { data, error } = await client
        .rpc("financial_report_export", filters)
        .abortSignal(signal);
      if (error || !data) throw error ?? new Error("Missing export");
      return data as unknown as { rows?: ReportRow[]; too_large?: boolean };
    },
    async costReport(shop, from, to, signal) {
      const { data, error } = await client
        .rpc("inventory_cost_report", {
          p_business: shop,
          p_from: from,
          p_to: to,
        })
        .abortSignal(signal);
      if (error || !data) throw error ?? new Error("Missing cost report");
      return data as unknown as CostReport;
    },
    async alertCount(shop, signal) {
      const { count, error } = await client
        .from("financial_stock_alerts")
        .select("id", { count: "exact", head: true })
        .eq("business_id", shop)
        .in("status", ["low", "out"])
        .abortSignal(signal);
      if (error) throw error;
      return count ?? 0;
    },
    async dashboard(shop, from, to, signal) {
      const { data, error } = await client
        .rpc("financial_dashboard", {
          p_business: shop,
          p_from: from || null,
          p_to: to || null,
        })
        .abortSignal(signal);
      if (error) throw error;
      if (!data) throw new Error("Business analytics unavailable");
      return data as unknown as Analytics;
    },
    async preview(shop, payload, signal) {
      const query = client.rpc("preview_financial_transaction", {
        p_business: shop,
        p_payload: payload,
      });
      const { data, error } = await (signal
        ? query.abortSignal(signal)
        : query);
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
    stockHistory: (shop, item, signal, before) =>
      history<StockEntry>(
        "financial_stock_history",
        shop,
        "item_id",
        item,
        signal,
        before,
      ),
    ledger: (shop, party, signal, before) =>
      history<LedgerEntry>(
        "financial_ledger_history",
        shop,
        "party_id",
        party,
        signal,
        before,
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
      let query = client
        .from("financial_activity")
        .select("*")
        .eq("business_id", shop);
      if (filters.from) query = query.gte("business_date", filters.from);
      if (filters.to) query = query.lte("business_date", filters.to);
      if (filters.party) query = query.eq("party_id", filters.party);
      if (filters.kind) query = query.eq("kind", filters.kind);
      const term = filters.search
        ?.trim()
        .replace(/[\\%_*]/g, (value) => "\\" + value);
      if (term) query = query.ilike("party_name", "%" + term + "%");
      const cursor = filters.before;
      if (cursor)
        query = query.or(
          `business_date.lt.${cursor.business_date},and(business_date.eq.${cursor.business_date},posting_number.lt.${cursor.posting_number})`,
        );
      const { data, error } = await query
        .order("business_date", { ascending: false })
        .order("posting_number", { ascending: false })
        .limit(51)
        .abortSignal(signal)
        .returns<Activity[]>();
      if (error) throw error;
      return data;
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
