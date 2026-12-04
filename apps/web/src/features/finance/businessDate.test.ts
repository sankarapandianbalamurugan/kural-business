import { expect, it } from "vitest";
import { businessDate, dateRange } from "./model";
it("uses the shop-local day and inclusive business week and month ranges", () => {
  const utc = new Date("2026-03-01T20:00:00Z");
  expect(businessDate(utc, "Asia/Kolkata")).toBe("2026-03-02");
  expect(businessDate(utc, "UTC")).toBe("2026-03-01");
  expect(dateRange("week", businessDate(utc, "Asia/Kolkata"))).toEqual({
    from: "2026-03-02",
    to: "2026-03-02",
  });
  expect(dateRange("lastMonth", businessDate(utc, "Asia/Kolkata"))).toEqual({
    from: "2026-02-01",
    to: "2026-02-28",
  });
});
