import { describe, expect, it } from "vitest";
import { computeUnitPrice, formatUnitPrice } from "../src/lib/unit-price";

describe("unit price formatter", () => {
  it("formats grams as price per 100g", () => {
    expect(formatUnitPrice({ price: 4.4, unitValue: 80, unitType: "grams" })).toBe(
      '5.50 ₪ ל-100 גרם',
    );
    expect(computeUnitPrice({ price: 5.9, unitValue: 250, unitType: "גרם" })).toEqual({
      amount: 2.36,
      basis: "100g",
      label: "ל-100 גרם",
      text: "2.36 ₪ ל-100 גרם",
    });
  });

  it("formats kilograms as price per kg", () => {
    expect(formatUnitPrice({ price: 11.9, unitValue: 1, unitType: "kg" })).toBe('11.90 ₪ לק"ג');
    expect(formatUnitPrice({ price: 11.9, unitValue: 1, unitType: "קילוגרם" })).toBe(
      '11.90 ₪ לק"ג',
    );
    expect(formatUnitPrice({ price: 17.85, unitValue: 1.5, unitType: "kg" })).toBe(
      '11.90 ₪ לק"ג',
    );
  });

  it("formats milliliters as price per 100ml", () => {
    expect(formatUnitPrice({ price: 7.3, unitValue: 500, unitType: "ml" })).toBe(
      '1.46 ₪ ל-100 מ"ל',
    );
    expect(formatUnitPrice({ price: 7.3, unitValue: 500, unitType: 'מ"ל' })).toBe(
      '1.46 ₪ ל-100 מ"ל',
    );
  });

  it("formats liters as price per liter", () => {
    expect(formatUnitPrice({ price: 6.9, unitValue: 1, unitType: "liters" })).toBe(
      "6.90 ₪ לליטר",
    );
    expect(formatUnitPrice({ price: 6.9, unitValue: 1, unitType: "ליטר" })).toBe(
      "6.90 ₪ לליטר",
    );
    expect(formatUnitPrice({ price: 10.35, unitValue: 1500, unitType: "ml" })).toBe(
      "6.90 ₪ לליטר",
    );
  });

  it("returns null for units, unknown types, and missing or invalid measures", () => {
    expect(formatUnitPrice({ price: 14, unitValue: 12, unitType: "units" })).toBeNull();
    expect(formatUnitPrice({ price: 14, unitValue: 1, unitType: "יחידות" })).toBeNull();
    expect(formatUnitPrice({ price: 10, unitValue: 1, unitType: "unknown" })).toBeNull();
    expect(formatUnitPrice({ price: 10, unitValue: 1, unitType: "לא ידוע" })).toBeNull();
    expect(formatUnitPrice({ price: 10, unitValue: 0, unitType: "grams" })).toBeNull();
    expect(formatUnitPrice({ price: 10, unitValue: -5, unitType: "ml" })).toBeNull();
    expect(formatUnitPrice({ price: 10, unitValue: null, unitType: "kg" })).toBeNull();
    expect(formatUnitPrice({ price: 0, unitValue: 100, unitType: "grams" })).toBeNull();
    expect(formatUnitPrice({ price: null, unitValue: 100, unitType: "grams" })).toBeNull();
  });
});
