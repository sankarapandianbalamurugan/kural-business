import type { SupabaseClient } from "@supabase/supabase-js";
import type { Item, ItemInput, Party, PartyInput } from "./model";

export interface CatalogService {
  searchParties?(
    businessId: string,
    term: string,
    signal: AbortSignal,
  ): Promise<Party[]>;
  searchItems?(
    businessId: string,
    term: string,
    signal: AbortSignal,
  ): Promise<Item[]>;
  listParties(businessId: string, signal: AbortSignal): Promise<Party[]>;
  listItems(businessId: string, signal: AbortSignal): Promise<Item[]>;
  createParty(businessId: string, input: PartyInput): Promise<void>;
  updateParty(
    businessId: string,
    id: string,
    input: Pick<PartyInput, "name" | "phone">,
  ): Promise<void>;
  archiveParty(
    businessId: string,
    id: string,
    archived: boolean,
  ): Promise<void>;
  deleteParty(businessId: string, id: string): Promise<void>;
  createItem(businessId: string, item: ItemInput): Promise<string>;
  createItems(businessId: string, items: ItemInput[]): Promise<void>;
  updateItem(businessId: string, id: string, item: ItemInput): Promise<void>;
}

export function createCatalogService(client: SupabaseClient): CatalogService {
  async function list<T extends { name: string }>(
    table: "parties" | "items",
    businessId: string,
    signal: AbortSignal,
  ) {
    const size = 200;
    const rows: T[] = [];
    for (let offset = 0; ; offset += size) {
      const { data, error } = await client
        .from(table)
        .select("*")
        .eq("business_id", businessId)
        .order("id")
        .range(offset, offset + size - 1)
        .abortSignal(signal)
        .returns<T[]>();
      if (error) throw error;
      rows.push(...data);
      if (data.length < size) break;
    }
    return rows.sort((left, right) => left.name.localeCompare(right.name));
  }

  async function search<T>(
    table: "parties" | "items",
    shop: string,
    term: string,
    signal: AbortSignal,
  ) {
    const column =
      table === "parties" && /^\+?\d+$/.test(term) ? "phone" : "name";
    const escaped = term.replace(/[\\%_*]/g, (value) => "\\" + value);
    let query = client.from(table).select("*").eq("business_id", shop);
    if (table === "parties") query = query.eq("archived", false);
    const { data, error } = await query
      .ilike(column, "%" + escaped + "%")
      .order("name")
      .order("id")
      .limit(30)
      .abortSignal(signal)
      .returns<T[]>();
    if (error) throw error;
    return data;
  }
  return {
    searchParties: (shop, term, signal) =>
      search<Party>("parties", shop, term, signal),
    searchItems: (shop, term, signal) =>
      search<Item>("items", shop, term, signal),
    listParties: (businessId, signal) =>
      list<Party>("parties", businessId, signal),
    listItems: (businessId, signal) => list<Item>("items", businessId, signal),
    async createParty(businessId, input) {
      const { error } = await client
        .from("parties")
        .insert({ ...input, business_id: businessId });
      if (error) throw error;
    },
    async updateParty(businessId, id, input) {
      const { error } = await client
        .from("parties")
        .update(input)
        .eq("id", id)
        .eq("business_id", businessId)
        .select("id")
        .single();
      if (error) throw error;
    },
    async archiveParty(businessId, id, archived) {
      const { error } = await client
        .from("parties")
        .update({ archived })
        .eq("id", id)
        .eq("business_id", businessId)
        .select("id")
        .single();
      if (error) throw error;
    },
    async deleteParty(businessId, id) {
      const { error } = await client
        .from("parties")
        .delete()
        .eq("id", id)
        .eq("business_id", businessId)
        .select("id")
        .single();
      if (error) throw error;
    },
    async createItem(businessId, item) {
      const { data, error } = await client
        .from("items")
        .insert({ ...item, business_id: businessId })
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    },
    async createItems(businessId, items) {
      const { error } = await client
        .from("items")
        .insert(items.map((item) => ({ ...item, business_id: businessId })));
      if (error) throw error;
    },
    async updateItem(businessId, id, item) {
      const { error } = await client
        .from("items")
        .update(item)
        .eq("id", id)
        .eq("business_id", businessId)
        .select("id")
        .single();
      if (error) throw error;
    },
  };
}
