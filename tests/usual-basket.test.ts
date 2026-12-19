import { describe, expect, it } from "vitest";
import {
  USUAL_BASKET_KEY,
  clearUsualBasket,
  loadUsualBasket,
  saveUsualBasket,
  usualBasketToItems,
  type UsualBasketStorage,
} from "../src/lib/usual-basket";

function memoryStorage(initial: Record<string, string> = {}): UsualBasketStorage {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

describe("saved usual basket localStorage helper", () => {
  it("saves barcode and quantity pairs", () => {
    const storage = memoryStorage();
    const saved = saveUsualBasket(
      [
        { barcode: "7290000066318", qty: 2 },
        { barcode: "7290000042435", quantity: 1 },
      ],
      storage,
    );
    expect(saved).toEqual([
      { barcode: "7290000066318", quantity: 2 },
      { barcode: "7290000042435", quantity: 1 },
    ]);
    expect(JSON.parse(storage.getItem(USUAL_BASKET_KEY) ?? "null")).toEqual(saved);
  });

  it("loads a saved usual basket and maps it back to basket qty", () => {
    const storage = memoryStorage();
    saveUsualBasket([{ barcode: "7290004127329", qty: 3 }], storage);
    const loaded = loadUsualBasket(storage);
    expect(loaded).toEqual([{ barcode: "7290004127329", quantity: 3 }]);
    expect(usualBasketToItems(loaded ?? [])).toEqual([
      { barcode: "7290004127329", qty: 3 },
    ]);
  });

  it("returns null for missing or corrupt storage and can clear a saved basket", () => {
    const storage = memoryStorage({ [USUAL_BASKET_KEY]: "{not json" });
    expect(loadUsualBasket(storage)).toBeNull();
    expect(loadUsualBasket(memoryStorage())).toBeNull();

    saveUsualBasket([{ barcode: "7290000066318", qty: 1 }], storage);
    expect(loadUsualBasket(storage)).toHaveLength(1);
    clearUsualBasket(storage);
    expect(loadUsualBasket(storage)).toBeNull();
    expect(storage.getItem(USUAL_BASKET_KEY)).toBeNull();
  });

  it("does not persist an empty basket", () => {
    const storage = memoryStorage();
    expect(saveUsualBasket([], storage)).toEqual([]);
    expect(storage.getItem(USUAL_BASKET_KEY)).toBeNull();
  });
});
