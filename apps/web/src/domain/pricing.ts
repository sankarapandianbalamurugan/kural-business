import { roundHalfUp } from "./amounts";

const basis = 10_000n;
export type Discount = { mode: "fixed" | "percent"; value: bigint };
export type UnitPricing = {
  basePaise: bigint;
  taxMode: "inclusive" | "exclusive";
  taxBasisPoints: bigint;
  discount: Discount;
};

export function calculateUnitPrice({
  basePaise,
  taxMode,
  taxBasisPoints,
  discount,
}: UnitPricing) {
  if (
    basePaise < 0n ||
    taxBasisPoints < 0n ||
    taxBasisPoints > basis ||
    discount.value < 0n ||
    (discount.mode === "percent" && discount.value > basis)
  )
    return null;
  const discountPaise =
    discount.mode === "percent"
      ? roundHalfUp(basePaise * discount.value, basis)
      : discount.value;
  if (discountPaise > basePaise) return null;
  const discounted = basePaise - discountPaise;
  const grossPaise =
    taxMode === "inclusive"
      ? discounted
      : roundHalfUp(discounted * (basis + taxBasisPoints), basis);
  const taxPaise =
    taxMode === "inclusive"
      ? roundHalfUp(grossPaise * taxBasisPoints, basis + taxBasisPoints)
      : grossPaise - discounted;
  return {
    netPaise: grossPaise - taxPaise,
    taxPaise,
    discountPaise,
    grossPaise,
  };
}

export function calculateLineTotal(
  quantityThousandths: bigint,
  unitPaise: bigint,
) {
  if (quantityThousandths <= 0n || unitPaise <= 0n) return null;
  const totalPaise = roundHalfUp(quantityThousandths * unitPaise, 1000n);
  return totalPaise > 0n ? totalPaise : null;
}

export function calculateTradeTotals(
  lineTotals: readonly bigint[],
  paidPaise: bigint,
) {
  const totalPaise = lineTotals.reduce((total, line) => total + line, 0n);
  if (
    totalPaise <= 0n ||
    lineTotals.some((line) => line <= 0n) ||
    paidPaise < 0n ||
    paidPaise > totalPaise
  )
    return null;
  return { totalPaise, paidPaise, outstandingPaise: totalPaise - paidPaise };
}
