import { describe, expect, it } from "vitest";
import { parseHebrewUnit, unitPriceLabel } from "../src/lib/units";

describe("Hebrew unit parsing", () => {
  it("parses grams, kilos, milliliters, liters and units", () => {
    expect(parseHebrewUnit("גרם", 100).baseAmount).toBe(100);
    expect(parseHebrewUnit('ק"ג', 1).baseAmount).toBe(1000);
    expect(parseHebrewUnit("קילו", 0.5).display).toContain('ק"ג');
    expect(parseHebrewUnit('מ"ל', 200).baseAmount).toBe(200);
    expect(parseHebrewUnit("ליטר", 1).baseAmount).toBe(1000);
    expect(parseHebrewUnit("יח'", 6).kind).toBe("count");
  });

  it("computes price per 100g / 100ml / unit", () => {
    const grams = parseHebrewUnit("גרם", 200);
    expect(unitPriceLabel(10, grams)).toEqual({ amount: 5, label: "ל־100 גרם" });
    const ml = parseHebrewUnit('מ"ל', 500);
    expect(unitPriceLabel(10, ml)?.amount).toBe(2);
    const units = parseHebrewUnit("יח'", 4);
    expect(unitPriceLabel(12, units)).toEqual({ amount: 3, label: "ליחידה" });
  });
});
