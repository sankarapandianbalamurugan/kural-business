import { describe, expect, it } from "vitest";
import { exactDecimal, reportCsv, safeCsvText } from "./reportCsv";

describe("report CSV", () => {
  it("escapes formula prefixes, quotes and Tamil text", () => {
    expect(safeCsvText('  =HYPERLINK("x")')).toBe('"\'  =HYPERLINK(""x"")"');
    expect(safeCsvText("காவிரி, கடை")).toBe('"காவிரி, கடை"');
    expect(safeCsvText("\t@SUM(A1)")).toBe('"\'\t@SUM(A1)"');
  });
  it("formats signed amounts and quantities without floating point", () => {
    expect(exactDecimal("900719925474099301", 2)).toBe("9007199254740993.01");
    expect(exactDecimal("-5", 3)).toBe("-0.005");
    expect(exactDecimal("=1+1", 2)).toBe("");
    expect(reportCsv([], "movement")).toMatch(
      /^\uFEFFReference,.*Stock after movement/,
    );
  });
});
