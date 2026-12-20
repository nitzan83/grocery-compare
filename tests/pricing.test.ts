import { describe, expect, it } from "vitest";
import { compareBasket } from "../src/lib/compare";
import {
  isConditionalBasketPromo,
  isCorruptPromoPrice,
  lineTotalForPromo,
  priceLine,
  type PromoRule,
} from "../src/lib/pricing";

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

const lilyConditional: PromoRule = {
  promotionId: "999231",
  description: "אונליין/נייר ט. לילי 30גל ב19.90ש מעל 500ש מוגבל מנה",
  minQty: 1,
  discountRate: 100.05,
  discountedPrice: 0.01,
  clubOnly: false,
  isCoupon: false,
  start: "2023-02-23T00:00:00.000",
  end: "2027-01-01T00:00:00.000",
};

const lilyHonest: PromoRule = {
  promotionId: "368390",
  description: "א/נייר ט. לילי 18גל. ב31.90",
  minQty: 1,
  discountRate: 5.9,
  discountedPrice: 31.9,
  clubOnly: false,
  isCoupon: false,
  start: "2026-12-06T00:00:00.000",
  end: "2027-01-02T00:00:00.000",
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

describe("conditional and corrupt promo guards", () => {
  it("detects minimum-basket promo descriptions and minPurchaseAmount", () => {
    expect(isConditionalBasketPromo(lilyConditional)).toBe(true);
    expect(
      isConditionalBasketPromo({
        ...bundle,
        description: "בקניה מעל 300 שח",
      }),
    ).toBe(true);
    expect(
      isConditionalBasketPromo({
        ...bundle,
        description: "60שח מתנה בקניה מעל 300 שח",
      }),
    ).toBe(true);
    expect(
      isConditionalBasketPromo({
        ...bundle,
        description: "הנחה בקניה ב-250",
      }),
    ).toBe(true);
    expect(
      isConditionalBasketPromo({
        ...lilyHonest,
        minPurchaseAmount: 500,
      }),
    ).toBe(true);
    expect(isConditionalBasketPromo(lilyHonest)).toBe(false);
    expect(
      isConditionalBasketPromo({
        ...bundle,
        description: "2ב15 10לפתניות מעלי דקל-ישיר",
      }),
    ).toBe(false);
  });

  it("rejects placeholder promo prices such as ₪0.01", () => {
    expect(isCorruptPromoPrice(33.9, lilyConditional)).toBe(true);
    expect(isCorruptPromoPrice(33.9, lilyHonest)).toBe(false);
    expect(
      isCorruptPromoPrice(40, { discountedPrice: 0.01, discountRate: null }),
    ).toBe(true);
    expect(
      isCorruptPromoPrice(8, { discountedPrice: 0.05, discountRate: 99 }),
    ).toBe(true);
  });

  it("never prices barcode 7290111347597 at ₪0.01 from the מעל 500ש promo", () => {
    const priced = priceLine(
      33.9,
      1,
      [lilyConditional, lilyHonest],
      new Date("2026-12-20T10:00:00+02:00"),
    );
    expect(priced.payableUnit).not.toBe(0.01);
    expect(priced.payableTotal).toBe(31.9);
    expect(priced.promo?.promotionId).toBe("368390");
    expect(lineTotalForPromo(33.9, 1, lilyConditional)).toBeNull();
  });

  it("keeps the live Mahsanei Hashuk price for 7290111347597 honest", () => {
    const result = compareBasket([{ barcode: "7290111347597", qty: 1 }]);
    const mahsanei = result.stores.find((store) => store.storeId === "mahsanei-hashuk");
    const line = mahsanei?.lines[0];
    expect(mahsanei?.available).toBe(true);
    expect(line?.found).toBe(true);
    expect(line?.regularUnit).toBe(33.9);
    expect(line?.payableUnit).not.toBe(0.01);
    expect(line?.payableTotal).not.toBe(0.01);
    expect(line?.payableUnit).toBeGreaterThan(1);
    expect(line?.promoDescription ?? "").not.toMatch(/מעל\s*500/);
  });
});
