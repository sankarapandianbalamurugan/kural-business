import { describe, expect, it } from "vitest";
import { invoiceText, reminder, shareSummary, type Invoice } from "./document";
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
  it("keeps sharing short and excludes the customer contact and line details", () => {
    const shared = shareSummary(
      {
        ...doc,
        snapshot: {
          ...doc.snapshot,
          customerPhone: "+919000000002",
          address: "Private address",
          lines: Array.from({ length: 100 }, () => ({
            name: "Private item",
            unit: "Bag",
            quantity: "1000",
            price: "500",
            discount: "0",
            tax: "0",
            taxRate: "0",
            total: "500",
          })),
        },
      },
      false,
    );
    expect(shared).toContain("Current outstanding: ₹100.00");
    expect(shared).not.toMatch(/Private|9000000002|மீனா/);
    expect(shared?.length).toBeLessThan(200);
    expect(shareSummary({ ...doc, reversed: true }, false)).toBeNull();
  });
  it("uses current dues and suppresses reminders for paid or reversed sales", () => {
    expect(reminder(doc, false)).toContain("₹100.00");
    expect(reminder({ ...doc, outstanding: "0" }, false)).toBeNull();
    expect(reminder({ ...doc, reversed: true }, true)).toBeNull();
    expect(invoiceText({ ...doc, reversed: true })[0]).toMatch(/^VOID/);
  });
});

it("renders invoice identity, contacts, item amounts and tax in both languages", () => {
  const invoice = {
    ...doc,
    snapshot: {
      ...doc.snapshot,
      address: "Erode, Tamil Nadu",
      email: "shop@example.test",
      phone: "+910000000001",
      customerPhone: "+910000000002",
      footer: "Thank you · நன்றி",
      lines: [
        {
          name: "சிமெண்ட்",
          unit: "bag",
          quantity: "1000",
          price: "15000",
          discount: "100",
          tax: "100",
          taxRate: "1000",
          total: "15000",
        },
      ],
    },
  };
  for (const tamil of [true, false]) {
    const content = invoiceText(invoice, tamil).join("\n");
    for (const expected of [
      doc.number,
      "2026-12-03",
      "2026-12-04",
      "Erode, Tamil Nadu",
      "shop@example.test",
      "+910000000001",
      "+910000000002",
      "மீனா",
      "சிமெண்ட்",
      "1.000 bag",
      "₹150.00",
      "₹1.00",
      "10.00%",
      "நன்றி",
    ])
      expect(content).toContain(expected);
  }
});
