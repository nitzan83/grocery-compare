import { describe, expect, it } from "vitest";
import { lineTotalForPromo, priceLine, type PromoRule } from "../src/lib/pricing";

const bundle: PromoRule = {
  promotionId: "1",
  description: "2 ב-20",
  minQty: 2,
  discountRate: 0,
  discountedPrice: 20,
  clubOnly: false,
  isCoupon: false,
  start: "2026-01-01",
  end: "2027-01-01",
};

const club: PromoRule = {
  ...bundle,
  promotionId: "2",
  description: "מועדון",
  minQty: 1,
  discountedPrice: 5,
  clubOnly: true,
};

describe("promo calculations", () => {
  it("applies quantity bundle pricing when qty >= MinQty", () => {
    expect(lineTotalForPromo(12, 1, bundle)).toBeNull();
    expect(lineTotalForPromo(12, 2, bundle)).toBe(20);
    expect(lineTotalForPromo(12, 3, bundle)).toBe(32);
  });

  it("does not apply club-only promos to a guest basket", () => {
    const priced = priceLine(7.2, 1, [club], new Date("2026-12-19T10:00:00+02:00"));
    expect(priced.payableTotal).toBe(7.2);
    expect(priced.promo).toBeNull();
    expect(priced.clubPromo?.description).toBe("מועדון");
  });
});
