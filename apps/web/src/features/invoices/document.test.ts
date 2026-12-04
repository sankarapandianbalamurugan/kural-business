import { describe, expect, it } from "vitest";
import { invoiceText, reminder, type Invoice } from "./document";
const doc: Invoice = {
  number: "TN/1",
  issuedAt: "2026-12-04T00:00:00Z",
  reversed: false,
  paid: "5000",
  outstanding: "10000",
  snapshot: {
    shop: "காவிரி Hardware",
    customer: "மீனா",
    customerPhone: null,
    address: null,
    email: null,
    phone: null,
    gstin: null,
    date: "2026-12-03",
    paper: "80mm",
    footer: "",
    logo: null,
    total: "15000",
    paid: "4000",
    outstanding: "11000",
    lines: [],
  },
};
describe("invoice documents", () => {
  it("keeps issuance amounts and current balances distinct for an amount-only sale", () => {
    const text = invoiceText(doc, true).join("\n");
    expect(text).toContain("காவிரி Hardware");
    expect(text).toContain("₹150.00");
    expect(text).toContain("₹110.00");
    expect(text).toContain("₹100.00");
    expect(text).toContain("தொகை மட்டும் விற்பனை");
  });
  it("uses current dues and suppresses reminders for paid or reversed sales", () => {
    expect(reminder(doc, false)).toContain("₹100.00");
    expect(reminder({ ...doc, outstanding: "0" }, false)).toBeNull();
    expect(reminder({ ...doc, reversed: true }, true)).toBeNull();
    expect(invoiceText({ ...doc, reversed: true })[0]).toMatch(/^VOID/);
  });
});
