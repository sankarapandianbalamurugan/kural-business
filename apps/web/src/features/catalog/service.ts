import type { SupabaseClient } from "@supabase/supabase-js";
import type { Item, ItemInput, Party, PartyInput } from "./model";

export interface CatalogService {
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

  return {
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
