import { describe, expect, it } from "vitest";
import {
  cheapestOfferLabel,
  findCheapestOffers,
  formatPromoEndBadge,
  promoSavingsLabel,
} from "../src/lib/compare-ux";

describe("comparison UX labels", () => {
  it("formats real promo end dates as DD.MM", () => {
    expect(formatPromoEndBadge("2026-12-21T00:00:00.000")).toBe("מבצע עד 21.12");
    expect(formatPromoEndBadge("2027-01-02")).toBe("מבצע עד 02.01");
    expect(formatPromoEndBadge("")).toBeNull();
    expect(formatPromoEndBadge("not-a-date")).toBeNull();
    expect(formatPromoEndBadge(null)).toBeNull();
  });

  it("summarizes promo savings only when the basket actually saved money", () => {
    expect(promoSavingsLabel(12.4)).toBe("חסכת ₪12.40 ממבצעים");
    expect(promoSavingsLabel(0)).toBeNull();
  });

  it("tags each item with the cheapest compared online store", () => {
    const offers = findCheapestOffers([
      {
        storeId: "rami-levy",
        nameHe: "רמי לוי אונליין",
        available: true,
        lines: [{ barcode: "111", found: true, payableUnit: 3.6 }],
      },
      {
        storeId: "shufersal",
        nameHe: "שופרסל אונליין",
        available: true,
        lines: [{ barcode: "111", found: true, payableUnit: 4.1 }],
      },
    ]);
    expect(cheapestOfferLabel(offers["111"])).toBe("הכי זול: רמי לוי ₪3.60");
  });
});
