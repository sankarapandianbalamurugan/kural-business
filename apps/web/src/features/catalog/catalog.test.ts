import { expect, it } from "vitest";
import { itemColumns, itemCsvRow, parseCsv, readItemCsv, toCsv } from "./csv";
import { finalPrice, matches, readItem, readParty } from "./model";

it("validates and normalizes contacts and supports mobile and name searches", () => {
  const input = readParty(
    "supplier",
    new Map([
      ["name", " Example Supplier "],
      ["phone", "98765 43210"],
    ]),
  );
  expect(input).toEqual({
    kind: "supplier",
    name: "Example Supplier",
    phone: "+919876543210",
  });
  expect(matches(input!, "98765 43210")).toBe(true);
  expect(matches(input!, "SUPPLIER")).toBe(true);
  expect(matches(input!, "retail")).toBe(false);
  expect(
    readParty(
      "customer",
      new Map([
        ["name", "Valid"],
        ["phone", "123"],
      ]),
    ),
  ).toBeNull();
  expect(readParty("customer", new Map([["name", "  "]]))).toBeNull();
});

it("uses integer paise and applies distinct sale and purchase pricing rules", () => {
  const fields = new Map([
    ["name", "Bag"],
    ["unit", "Piece"],
    ["salePrice", "100.00"],
    ["purchasePrice", "45.25"],
    ["saleTaxMode", "exclusive"],
    ["saleTax", "18"],
    ["saleDiscount", "10"],
  ]);
  const item = readItem(fields);
  expect(item?.purchase_paise).toBe(4525);
  expect(item && finalPrice(item, "sale")).toBe(10620);
  fields.set("purchasePrice", "0.015");
  expect(readItem(fields)).toBeNull();
  fields.set("purchasePrice", "45.25");
  fields.set("saleDiscount", "101");
  expect(readItem(fields)).toBeNull();
});

it("round-trips prices and quoted CSV, rejecting duplicate names and malformed files", () => {
  const item = readItemCsv(
    'name,unit,salePrice,purchasePrice\r\n"Test, ""Item""",Box,100,75.50',
    [],
  )[0];
  expect(item.name).toBe('Test, "Item"');
  expect(readItemCsv(toCsv([itemColumns, itemCsvRow(item)]), [])).toEqual([
    item,
  ]);
  expect(() =>
    readItemCsv(toCsv([itemColumns, itemCsvRow(item)]), [
      item.name.toLowerCase(),
    ]),
  ).toThrow();
  expect(() => parseCsv('a,"unclosed')).toThrow();
  expect(toCsv([["=1+1", "  @a", "+919876543210"]])).toContain(
    `"'=1+1","'  @a","'+919876543210"`,
  );
});
