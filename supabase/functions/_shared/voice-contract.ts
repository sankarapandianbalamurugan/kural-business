export const intents = [
  "CREATE_CUSTOMER",
  "CREATE_SUPPLIER",
  "CREATE_ITEM",
  "CREATE_SALE",
  "CREATE_PURCHASE",
  "RECEIVE_CUSTOMER_PAYMENT",
  "PAY_SUPPLIER",
  "CREATE_EXPENSE",
  "CREATE_OPENING_BALANCE",
  "CREATE_OPENING_STOCK",
  "UNKNOWN",
] as const;
type Intent = (typeof intents)[number];
const words = { type: ["string", "null"], maxLength: 180 };
const decimal = {
  type: ["string", "null"],
  pattern: "^[0-9]{1,11}(\\.[0-9]{1,3})?$",
};
function object(properties: Record<string, unknown>) {
  return {
    type: "object",
    additionalProperties: false,
    properties,
    required: Object.keys(properties),
  };
}
export const draftSchema = object({
  intent: { type: "string", enum: intents },
  businessDate: {
    type: ["string", "null"],
    pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
  },
  party: words,
  partyKind: { enum: ["customer", "supplier", null] },
  name: words,
  unit: words,
  phone: words,
  amount: decimal,
  paid: decimal,
  sellPrice: decimal,
  buyPrice: decimal,
  notes: { type: ["string", "null"], maxLength: 500 },
  method: { enum: ["cash", "upi", "bank", "card", "other", null] },
  category: {
    enum: [
      "rent",
      "electricity",
      "transport",
      "salary",
      "maintenance",
      "other",
      null,
    ],
  },
  lines: {
    type: "array",
    maxItems: 50,
    items: object({
      name: words,
      unit: words,
      quantity: decimal,
      price: decimal,
      taxMode: { enum: ["inclusive", "exclusive", null] },
      tax: decimal,
      discountMode: { enum: ["fixed", "percent", null] },
      discount: decimal,
    }),
  },
});
export type VoiceLine = {
  name: string | null;
  unit: string | null;
  quantity: string | null;
  price: string | null;
  taxMode: "inclusive" | "exclusive" | null;
  tax: string | null;
  discountMode: "fixed" | "percent" | null;
  discount: string | null;
};
export type VoiceDraft = {
  intent: Intent;
  businessDate: string | null;
  party: string | null;
  partyKind: "customer" | "supplier" | null;
  name: string | null;
  unit: string | null;
  phone: string | null;
  amount: string | null;
  paid: string | null;
  sellPrice: string | null;
  buyPrice: string | null;
  notes: string | null;
  method: "cash" | "upi" | "bank" | "card" | "other" | null;
  category:
    | "rent"
    | "electricity"
    | "transport"
    | "salary"
    | "maintenance"
    | "other"
    | null;
  lines: VoiceLine[];
};

type Rule = {
  type?: string | string[];
  enum?: readonly unknown[];
  maxLength?: number;
  pattern?: string;
  maxItems?: number;
  items?: Rule;
  properties?: Record<string, unknown>;
};
function valid(value: unknown, rule: Rule): boolean {
  if (rule.enum) return rule.enum.includes(value);
  if (value === null)
    return Array.isArray(rule.type) && rule.type.includes("null");
  if (rule.type === "object") {
    if (typeof value !== "object" || Array.isArray(value) || !rule.properties)
      return false;
    const fields = value as Record<string, unknown>;
    return (
      Object.keys(fields).length === Object.keys(rule.properties).length &&
      Object.entries(rule.properties).every(
        ([name, child]) =>
          Object.hasOwn(fields, name) && valid(fields[name], child as Rule),
      )
    );
  }
  if (rule.type === "array")
    return (
      Array.isArray(value) &&
      value.length <= (rule.maxItems ?? 0) &&
      !!rule.items &&
      value.every((row) => valid(row, rule.items!))
    );
  return (
    typeof value === "string" &&
    value.length <= (rule.maxLength ?? 500) &&
    (!rule.pattern || new RegExp(rule.pattern).test(value))
  );
}
export function parseVoiceDraft(data: unknown): VoiceDraft | null {
  return valid(data, draftSchema) ? (data as VoiceDraft) : null;
}
export function isIsoDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(date + "T00:00:00Z");
  return (
    !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === date
  );
}
