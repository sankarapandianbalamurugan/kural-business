import { describe, expect, it } from "vitest";
import { parsePaise, parseQuantity, resolveAmount } from "./amounts";
import {
  calculateLineTotal,
  calculateTradeTotals,
  calculateUnitPrice,
} from "./pricing";
import { firstNegativeStock } from "./stock";
import { transactionDraftSchema } from "./transactions";

describe("exact prices", () => {
  it("preserves rounding and inclusive and exclusive price examples", () => {
    expect(calculateLineTotal(parseQuantity("1.125")!, 35000n)).toBe(39375n);
    expect(calculateLineTotal(1n, 500n)).toBe(1n);
    expect(
      calculateUnitPrice({
        basePaise: 40000n,
        taxMode: "inclusive",
        taxBasisPoints: 0n,
        discount: { mode: "percent", value: 1000n },
      })?.grossPaise,
    ).toBe(36000n);
    expect(
      calculateUnitPrice({
        basePaise: 10000n,
        taxMode: "exclusive",
        taxBasisPoints: 1800n,
        discount: { mode: "fixed", value: 1000n },
      }),
    ).toEqual({
      netPaise: 9000n,
      taxPaise: 1620n,
      grossPaise: 10620n,
      discountPaise: 1000n,
    });
  });

  it("rejects a discount larger than the price or 100%", () => {
    for (const mode of ["fixed", "percent"] as const) {
      expect(
        calculateUnitPrice({
          basePaise: 10000n,
          taxMode: "inclusive",
          taxBasisPoints: 0n,
          discount: { mode, value: 10001n },
        }),
      ).toBeNull();
    }
  });

  it("uses exact quantities and large monetary values", () => {
    expect(parsePaise("900719925474099.93")).toBe(90071992547409993n);
    expect(parseQuantity("0.0001")).toBeNull();
    expect(calculateTradeTotals([100n, 300n], 250n)).toEqual({
      totalPaise: 400n,
      paidPaise: 250n,
      outstandingPaise: 150n,
    });
    expect(calculateTradeTotals([100n], 101n)).toBeNull();
  });

  it("rejects malformed grouping and conflicting amount candidates", () => {
    expect(parsePaise("1,2,3")).toBeNull();
    expect(parsePaise("12,34,567.50")).toBe(123456750n);
    expect(resolveAmount(["500", "900"])).toBeNull();
    expect(resolveAmount(["100", "200"])).toBeNull();
    expect(resolveAmount(["1,000", "1000.00"])).toBe(100000n);
  });
});

describe("historical stock", () => {
  it("rejects selling before the stock arrives even when final stock is zero", () => {
    const sale = { date: "2026-05-01", sequence: 2, deltaThousandths: -5000n };
    const purchase = {
      date: "2026-05-10",
      sequence: 1,
      deltaThousandths: 5000n,
    };
    expect(firstNegativeStock(0n, [purchase, sale])).toEqual({
      movement: sale,
      balanceThousandths: -5000n,
    });
    expect(
      firstNegativeStock(0n, [purchase, { ...sale, date: purchase.date }]),
    ).toBeNull();
  });
});

describe("transaction draft schemas", () => {
  const sale = {
    businessId: "c2791011-36ed-4e96-bc2d-29c68b3eb28b",
    date: "2026-12-03",
    kind: "sale",
    pricing: { mode: "amount", amountPaise: 1000n },
    paidPaise: 1000n,
    method: "cash",
  };
  it("validates fully paid walk-ins and rejects invalid dates, missing methods and unpaid walk-ins", () => {
    expect(transactionDraftSchema.safeParse(sale).success).toBe(true);
    for (const override of [
      { date: "2026-02-30" },
      { method: undefined },
      { paidPaise: 0n },
    ]) {
      expect(
        transactionDraftSchema.safeParse({ ...sale, ...override }).success,
      ).toBe(false);
    }
  });
});
