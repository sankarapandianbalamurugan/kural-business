export type StockMovement = {
  /** ISO business date in Asia/Kolkata. */
  date: string;
  /** Stable posting order for movements sharing a business date. */
  sequence: number;
  deltaThousandths: bigint;
};

export function firstNegativeStock(
  openingThousandths: bigint,
  movements: readonly StockMovement[],
) {
  if (openingThousandths < 0n)
    throw new RangeError("Opening stock cannot be negative");
  let balance = openingThousandths;
  const ordered = [...movements].sort(
    (a, b) => a.date.localeCompare(b.date) || a.sequence - b.sequence,
  );
  for (const movement of ordered) {
    balance += movement.deltaThousandths;
    if (balance < 0n) return { movement, balanceThousandths: balance };
  }
  return null;
}
