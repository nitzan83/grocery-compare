import { describe, expect, it } from "vitest";
import {
  addBasketItem,
  basketProductCount,
  basketQty,
  changeBasketQty,
  type BasketItem,
} from "../src/lib/basket";

const bamba = { barcode: "7290000066318", name: "במבה 80 גרם אסם" };

describe("basket add / increment / decrement", () => {
  it("adds a new product at quantity 1", () => {
    const next = addBasketItem([], bamba);
    expect(next).toEqual([{ barcode: bamba.barcode, qty: 1, name: bamba.name }]);
    expect(basketProductCount(next)).toBe(1);
    expect(basketQty(next, bamba.barcode)).toBe(1);
  });

  it("increments quantity when the same barcode is added again", () => {
    const once = addBasketItem([], bamba);
    const twice = addBasketItem(once, bamba);
    expect(twice).toHaveLength(1);
    expect(basketQty(twice, bamba.barcode)).toBe(2);
  });

  it("increments and decrements from the stepper, removing the row at zero", () => {
    const start: BasketItem[] = [{ barcode: bamba.barcode, qty: 1, name: bamba.name }];
    const incremented = changeBasketQty(start, bamba.barcode, 1);
    expect(basketQty(incremented, bamba.barcode)).toBe(2);

    const decremented = changeBasketQty(incremented, bamba.barcode, -1);
    expect(basketQty(decremented, bamba.barcode)).toBe(1);

    const removed = changeBasketQty(decremented, bamba.barcode, -1);
    expect(removed).toEqual([]);
    expect(basketQty(removed, bamba.barcode)).toBe(0);
  });
});
