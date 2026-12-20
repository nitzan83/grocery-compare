import { describe, expect, it } from "vitest";
import { isBelowMinOrder, minOrderGap, minOrderGapLabel } from "../src/lib/min-order";
import { getStore } from "../src/lib/stores";

describe("verified delivery fees and minimum orders", () => {
  it("stores the verified online terms for the seven live chains", () => {
    expect(getStore("rami-levy")).toMatchObject({
      deliveryFee: 35.9,
      deliveryFeeStatus: "verified",
      minOrder: null,
      minOrderStatus: "unverified",
      sourceNote: "מאתר רמי לוי אונליין",
    });
    expect(getStore("carrefour")).toMatchObject({
      deliveryFee: 35.9,
      deliveryFeeStatus: "verified",
      minOrder: null,
      minOrderStatus: "unverified",
      sourceNote: "מדיניות משלוחים רשמית של קרפור",
    });
    expect(getStore("victory")).toMatchObject({
      deliveryFee: 35.9,
      deliveryFeeStatus: "verified",
      minOrder: 250,
      minOrderStatus: "verified",
      sourceNote: "מתקנון ויקטורי אונליין",
    });
    expect(getStore("hatzi-hinam")).toMatchObject({
      deliveryFee: 35.9,
      deliveryFeeStatus: "verified",
      minOrder: 500,
      minOrderStatus: "verified",
      sourceNote: "מתקנון חצי חינם אונליין",
    });
    expect(getStore("shufersal")).toMatchObject({
      deliveryFee: 35.9,
      deliveryFeeStatus: "estimated",
      minOrder: null,
      minOrderStatus: "unverified",
      sourceNote: "לפי דיווחי עיתונות (תקנון ישן מציין 29.90 ₪)",
    });
    expect(getStore("mahsanei-hashuk")).toMatchObject({
      deliveryFee: 35.9,
      deliveryFeeStatus: "estimated",
      minOrder: null,
      minOrderStatus: "unverified",
      sourceNote: "לפי דיווחי עיתונות",
    });
    expect(getStore("wolt")).toMatchObject({
      deliveryFee: null,
      deliveryFeeStatus: "unverified",
      sourceNote: "תלוי בכתובת (Wolt+ ללא דמי משלוח)",
    });
  });

  it("warns when Victory is under 250 ₪ and Hatzi Hinam is under 500 ₪", () => {
    const victory = getStore("victory")!;
    const hatzi = getStore("hatzi-hinam")!;
    expect(isBelowMinOrder(victory.minOrder, 249.99)).toBe(true);
    expect(isBelowMinOrder(victory.minOrder, 250)).toBe(false);
    expect(isBelowMinOrder(hatzi.minOrder, 499.99)).toBe(true);
    expect(isBelowMinOrder(hatzi.minOrder, 500)).toBe(false);
    expect(isBelowMinOrder(null, 100)).toBe(false);
    expect(isBelowMinOrder(250, 0)).toBe(false);
  });

  it("reports the exact remaining amount to the store minimum", () => {
    expect(minOrderGap(250, 102.8)).toBe(147.2);
    expect(minOrderGapLabel(250, 102.8)).toBe("חסרים ₪147.20 למינימום (₪250)");
    expect(minOrderGapLabel(250, 250)).toBeNull();
    expect(minOrderGapLabel(null, 80)).toBeNull();
  });
});
