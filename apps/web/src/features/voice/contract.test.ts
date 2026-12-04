import { describe, expect, it } from "vitest";
import { isIsoDate, parseVoiceDraft, type VoiceDraft } from "./contract";
import {
  candidates,
  financeVoiceDraft,
  matchingUnits,
  storeVoiceHandoff,
  voiceHandoff,
  voiceTarget,
} from "./handoff";
const draft: VoiceDraft = {
  intent: "CREATE_SALE",
  businessDate: "2026-12-04",
  party: "காவிரி",
  partyKind: "customer",
  name: null,
  unit: null,
  phone: null,
  amount: "2020.50",
  paid: "250",
  sellPrice: null,
  buyPrice: null,
  notes: null,
  method: "upi",
  category: null,
  lines: [
    {
      name: "Cement",
      unit: "மூட்டை",
      quantity: "1.500",
      price: "420",
      taxMode: null,
      tax: null,
      discountMode: null,
      discount: null,
    },
  ],
};
describe("voice extraction boundary", () => {
  it("preserves decimal strings and rejects unknown fields and unsafe values", () => {
    expect(parseVoiceDraft(draft)).toEqual(draft);
    expect(parseVoiceDraft({ ...draft, amount: 12 })).toBeNull();
    expect(parseVoiceDraft({ ...draft, command: "delete" })).toBeNull();
    expect(
      parseVoiceDraft({
        ...draft,
        lines: [{ ...draft.lines[0], quantity: "1.2345" }],
      }),
    ).toBeNull();
    expect(isIsoDate("2026-02-30")).toBe(false);
  });
  it("recognizes aliases and matches only provided catalog rows", () => {
    expect(matchingUnits("மூட்டை", "Bag")).toBe(true);
    expect(matchingUnits("Feet", "Meter")).toBe(false);
    expect(
      candidates([{ name: "Kaveri · காவிரி" }, { name: "காவிரி" }], "காவிரி"),
    ).toHaveLength(2);
  });
  it("scopes form handoff and leaves unknown amounts unfilled", () => {
    const value = {
      shop: "shop-a",
      user: "user-a",
      draft: { ...draft, businessDate: null, paid: null },
      partyId: "party",
      itemIds: ["item"],
      walkIn: false,
    };
    const state = storeVoiceHandoff(value);
    expect(voiceHandoff(state, "shop-b", "user-a")).toBeNull();
    expect(voiceHandoff(state, "shop-a", "user-b")).toBeNull();
    expect(voiceHandoff(state, "shop-a", "user-a")).toEqual(value);
    expect(voiceTarget(draft)).toBe("/transactions/new/sale");
    expect(financeVoiceDraft(value)).toMatchObject({
      date: "",
      paid: "",
      lines: [{ quantity: "1.500", price: "420" }],
    });
  });
});
