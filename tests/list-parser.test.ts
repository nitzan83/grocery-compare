import { describe, expect, it } from "vitest";
import { parseLineQuantity, parseShoppingList, SAMPLE_SHOPPING_LIST } from "../src/lib/list-parser";

describe("Hebrew shopping list parser", () => {
  it("parses leading quantities without treating fat percent as quantity", () => {
    expect(parseLineQuantity("2 חלב 3%")).toEqual({ query: "חלב 3%", quantity: 2 });
    expect(parseLineQuantity("3x קוטג'")).toEqual({ query: "קוטג'", quantity: 3 });
    expect(parseLineQuantity("2 יח' שמנת")).toEqual({ query: "שמנת", quantity: 2 });
    expect(parseLineQuantity("שני חלב")).toEqual({ query: "חלב", quantity: 2 });
    expect(parseLineQuantity("שתי ביצים")).toEqual({ query: "ביצים", quantity: 2 });
  });

  it("parses trailing quantities", () => {
    expect(parseLineQuantity("חלב 3% x2")).toEqual({ query: "חלב 3%", quantity: 2 });
    expect(parseLineQuantity("קוטג' 5% x3")).toEqual({ query: "קוטג' 5%", quantity: 3 });
    expect(parseLineQuantity("קוטג' * 3")).toEqual({ query: "קוטג'", quantity: 3 });
    expect(parseLineQuantity("ביצים (2)")).toEqual({ query: "ביצים", quantity: 2 });
  });

  it("does not confuse package weights or volumes with quantity", () => {
    expect(parseLineQuantity("במבה 80 גרם")).toEqual({ query: "במבה 80 גרם", quantity: 1 });
    expect(parseLineQuantity("500 גרם גבינה")).toEqual({ query: "500 גרם גבינה", quantity: 1 });
    expect(parseLineQuantity("1 ליטר חלב")).toEqual({ query: "1 ליטר חלב", quantity: 1 });
    expect(parseLineQuantity('750 מ"ל שמנת')).toEqual({ query: '750 מ"ל שמנת', quantity: 1 });
    expect(parseLineQuantity("חלב 3%")).toEqual({ query: "חלב 3%", quantity: 1 });
    expect(parseLineQuantity("קוטג' 5%")).toEqual({ query: "קוטג' 5%", quantity: 1 });
  });

  it("strips numbered bullets, dashes, and checkboxes", () => {
    expect(parseShoppingList("1. ביצים L")).toEqual([
      { rawLine: "1. ביצים L", query: "ביצים L", quantity: 1 },
    ]);
    expect(parseLineQuantity("- חלב")).toEqual({ query: "חלב", quantity: 1 });
    expect(parseLineQuantity("• קוטג'")).toEqual({ query: "קוטג'", quantity: 1 });
    expect(parseLineQuantity("* במבה")).toEqual({ query: "במבה", quantity: 1 });
    expect(parseLineQuantity("☐ לחם אחיד")).toEqual({ query: "לחם אחיד", quantity: 1 });
    expect(parseLineQuantity("✅ ביצים L")).toEqual({ query: "ביצים L", quantity: 1 });
    expect(parseLineQuantity("[ ] חלב 3%")).toEqual({ query: "חלב 3%", quantity: 1 });
  });

  it("splits comma-separated single-line lists and skips empty lines", () => {
    const parsed = parseShoppingList("חלב 3%, קוטג' 5%, ביצים L\n\nבמבה אוסם");
    expect(parsed.map((line) => line.query)).toEqual([
      "חלב 3%",
      "קוטג' 5%",
      "ביצים L",
      "במבה אוסם",
    ]);
    expect(parseShoppingList("   \n\n")).toEqual([]);
  });

  it("strips WhatsApp timestamps, sender prefixes, bullets, and emojis", () => {
    const pasted = `[12:34, 19/12/2026] אמא: 2 חלב 3% תנובה
• קוטג' 5%
✅ ביצים L
🛒 במבה אוסם`;
    const parsed = parseShoppingList(pasted);
    expect(parsed).toEqual([
      {
        rawLine: "2 חלב 3% תנובה",
        query: "חלב 3% תנובה",
        quantity: 2,
      },
      { rawLine: "• קוטג' 5%", query: "קוטג' 5%", quantity: 1 },
      { rawLine: "✅ ביצים L", query: "ביצים L", quantity: 1 },
      { rawLine: "🛒 במבה אוסם", query: "במבה אוסם", quantity: 1 },
    ]);
  });

  it("parses the sample shopping list with default quantities", () => {
    const parsed = parseShoppingList(SAMPLE_SHOPPING_LIST);
    expect(parsed).toHaveLength(5);
    expect(parsed[0]).toMatchObject({ query: "חלב 3% תנובה", quantity: 2 });
    expect(parsed[1]).toMatchObject({ query: "קוטג' 5%", quantity: 1 });
    expect(parsed.every((line) => line.quantity >= 1)).toBe(true);
  });
});
