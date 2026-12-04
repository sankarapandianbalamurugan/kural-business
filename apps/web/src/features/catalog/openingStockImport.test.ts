import { expect, it } from "vitest";
import { stockCsv } from "./OpeningStockImport";
import type { Item } from "./model";
const item = {
  id: "test",
  name: "கம்பி",
  unit: "Metre",
  has_stock_movements: false,
} as Item;
const header = "name,businessDate,quantity,unitCost\n";
it("accepts decimal stock and cost but rejects duplicates and existing stock activity", () => {
  expect(
    stockCsv(header + "கம்பி,2026-01-10,1.125,12.50", [item])[0],
  ).toMatchObject({ valid: true, quantity: "1.125" });
  expect(
    stockCsv(header + "கம்பி,2026-01-10,1.125,12.50", [
      item,
      { ...item, has_stock_movements: true },
    ])[0].valid,
  ).toBe(false);
  expect(
    stockCsv(header + "கம்பி,2026-01-10,1.125,12.50\nகம்பி,2026-01-11,2,10", [
      item,
    ]).every((row) => !row.valid),
  ).toBe(true);
  expect(
    stockCsv(header + "கம்பி,2026-01-10,1.1255,12.50", [item])[0].valid,
  ).toBe(false);
});
