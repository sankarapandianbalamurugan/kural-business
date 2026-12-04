import type { VoiceDraft } from "./contract";
import {
  blankLine,
  newDraft,
  type Draft,
  type EntryKind,
} from "../finance/model";

export type Handoff = {
  shop: string;
  user: string;
  draft: VoiceDraft;
  partyId: string;
  itemIds: string[];
  walkIn: boolean;
};
let pending: { token: string; value: Handoff } | null = null;
export function storeVoiceHandoff(value: Handoff) {
  const token = crypto.randomUUID();
  pending = { token, value };
  return { voiceToken: token };
}
export function voiceHandoff(state: unknown, shop: string, user: string) {
  return pending &&
    pending.value.shop === shop &&
    pending.value.user === user &&
    state &&
    typeof state === "object" &&
    "voiceToken" in state &&
    state.voiceToken === pending.token
    ? pending.value
    : null;
}
export function voiceTarget(draft: VoiceDraft) {
  if (draft.intent === "CREATE_OPENING_STOCK" && draft.lines.length > 1)
    return null;
  const kinds: Partial<Record<VoiceDraft["intent"], EntryKind>> = {
    CREATE_SALE: "sale",
    CREATE_PURCHASE: "purchase",
    RECEIVE_CUSTOMER_PAYMENT: "collection",
    PAY_SUPPLIER: "payment",
    CREATE_EXPENSE: "expense",
    CREATE_OPENING_STOCK: "opening_stock",
    CREATE_OPENING_BALANCE:
      draft.partyKind === "supplier" ? "opening-supplier" : "opening-customer",
  };
  if (draft.intent === "CREATE_ITEM") return "/items";
  if (draft.intent === "CREATE_CUSTOMER" || draft.intent === "CREATE_SUPPLIER")
    return "/parties";
  const kind = kinds[draft.intent];
  return kind ? `/transactions/new/${kind}` : null;
}
export function financeVoiceDraft({
  draft,
  partyId,
  itemIds,
  walkIn,
}: Handoff): Draft {
  return {
    ...newDraft(),
    date: draft.businessDate ?? "",
    party: partyId,
    note: draft.notes ?? "",
    amount: draft.amount ?? "",
    paid: draft.paid ?? "",
    full: walkIn,
    method: draft.method ?? "",
    category: draft.category ?? "",
    mode: draft.lines.length ? "lines" : "amount",
    lines: draft.lines.length
      ? draft.lines.map((line, index) => ({
          ...blankLine,
          item: itemIds[index] ?? "",
          quantity: line.quantity ?? "",
          price: line.price ?? "",
          taxMode: line.taxMode ?? "inclusive",
          taxRate: line.tax ?? "",
          discountMode: line.discountMode ?? "fixed",
          discount: line.discount ?? "",
        }))
      : [{ ...blankLine, quantity: "" }],
  };
}
function normalize(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{Z}\s]+/gu, " ")
    .trim();
}
export function exactName(stored: string, spoken: string | null) {
  if (!spoken || !normalize(spoken)) return false;
  const term = normalize(spoken);
  return (
    normalize(stored) === term ||
    stored.split(/[·/]/).some((part) => normalize(part) === term)
  );
}
export function candidates<T extends { name: string }>(
  rows: T[],
  spoken: string | null,
) {
  if (!spoken || !normalize(spoken)) return [];
  const term = normalize(spoken);
  const exact = rows.filter(
    (row) =>
      normalize(row.name) === term ||
      row.name.split(/[·/]/).some((part) => normalize(part) === term),
  );
  return exact.length
    ? exact
    : rows.filter((row) => {
        const name = normalize(row.name);
        const fold = (word: string) =>
          /^[a-z ]+$/.test(word)
            ? word.replace(/([a-z])\1+/g, "$1").replace(/[aeiou]/g, "")
            : "";
        const similar = fold(term);
        return (
          name.includes(term) ||
          (name.length >= 3 && term.includes(name)) ||
          (similar.length >= 3 && similar === fold(name))
        );
      });
}

const unitAliases: Record<string, string> = {
  bag: "bag",
  மூட்டை: "bag",
  kg: "kg",
  kilo: "kg",
  kilogram: "kg",
  கிலோ: "kg",
  ton: "ton",
  tonne: "ton",
  டன்: "ton",
  piece: "piece",
  pieces: "piece",
  துண்டு: "piece",
  feet: "feet",
  foot: "feet",
  ft: "feet",
  அடி: "feet",
  meter: "metre",
  meters: "metre",
  metre: "metre",
  m: "metre",
  மீட்டர்: "metre",
};
export function matchingUnits(left: string, right: string) {
  const a = normalize(left),
    b = normalize(right);
  return (unitAliases[a] ?? a) === (unitAliases[b] ?? b);
}
