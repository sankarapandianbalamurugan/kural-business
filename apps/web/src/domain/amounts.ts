function parseFixed(value: string, places: number): bigint | null {
  if (!new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`).test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return (
    BigInt(whole) * 10n ** BigInt(places) + BigInt(fraction.padEnd(places, "0"))
  );
}

export function parsePaise(value: string): bigint | null {
  // Accept ungrouped digits, Indian lakh grouping and international grouping.
  const clean = value.trim();
  if (
    clean.includes(",") &&
    !/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(
      clean,
    )
  )
    return null;
  return parseFixed(clean.replaceAll(",", ""), 2);
}

export function resolveAmount(candidates: readonly string[]): bigint | null {
  const amounts = candidates.map(parsePaise);
  const first = amounts[0];
  return first != null && amounts.every((amount) => amount === first)
    ? first
    : null;
}

export function parseQuantity(value: string): bigint | null {
  return parseFixed(value.trim(), 3);
}

export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n)
    throw new RangeError("Invalid rounding operands");
  return (numerator + denominator / 2n) / denominator;
}
