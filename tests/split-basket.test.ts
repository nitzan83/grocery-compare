import { describe, expect, it } from "vitest";
import { findBestTwoStoreSplit, type SplitStoreInput } from "../src/lib/split-basket";

function store(partial: Partial<SplitStoreInput> & Pick<SplitStoreInput, "storeId" | "nameHe">): SplitStoreInput {
  return {
    available: true,
    fullCoverage: true,
    itemsSubtotal: 0,
    deliveryFee: 35.9,
    minOrder: null,
    belowMinOrder: false,
    total: 0,
    lines: [],
    ...partial,
  };
}

describe("honest 2-store split", () => {
  it("shows a split only when both fees and minimums still beat a valid single store by ₪10", () => {
    const milk = {
      barcode: "1",
      name: "חלב",
      qty: 1,
      found: true,
      payableTotal: 80,
      substitutes: [],
    };
    const bread = {
      barcode: "2",
      name: "לחם",
      qty: 1,
      found: true,
      payableTotal: 80,
      substitutes: [],
    };
    const split = findBestTwoStoreSplit([
      store({
        storeId: "a",
        nameHe: "רשת א",
        itemsSubtotal: 160,
        total: 195.9,
        lines: [milk, bread],
      }),
      store({
        storeId: "b",
        nameHe: "רשת ב",
        itemsSubtotal: 160,
        total: 195.9,
        lines: [
          { ...milk, payableTotal: 40 },
          { ...bread, payableTotal: 120 },
        ],
      }),
      store({
        storeId: "c",
        nameHe: "רשת ג",
        itemsSubtotal: 160,
        total: 195.9,
        lines: [
          { ...milk, payableTotal: 120 },
          { ...bread, payableTotal: 40 },
        ],
      }),
    ]);

    expect(split).not.toBeNull();
    expect(split?.combinedDelivery).toBe(71.8);
    expect(split?.combinedTotal).toBe(151.8);
    expect(split?.savings).toBe(44.1);
    expect(split?.baselineStoreId).toBe("a");
    expect(split?.stores.map((row) => row.itemCount)).toEqual([1, 1]);
  });

  it("hides the split when savings are under ₪10 or a store misses its minimum", () => {
    const item = {
      barcode: "1",
      name: "חלב",
      qty: 1,
      found: true,
      payableTotal: 20,
      substitutes: [],
    };
    const other = {
      barcode: "2",
      name: "לחם",
      qty: 1,
      found: true,
      payableTotal: 20,
      substitutes: [],
    };
    expect(
      findBestTwoStoreSplit([
        store({
          storeId: "a",
          nameHe: "רשת א",
          itemsSubtotal: 40,
          total: 75.9,
          lines: [item, other],
        }),
        store({
          storeId: "b",
          nameHe: "רשת ב",
          itemsSubtotal: 42,
          total: 77.9,
          lines: [
            { ...item, payableTotal: 21 },
            { ...other, payableTotal: 21 },
          ],
        }),
      ]),
    ).toBeNull();

    expect(
      findBestTwoStoreSplit([
        store({
          storeId: "a",
          nameHe: "רשת א",
          itemsSubtotal: 300,
          total: 335.9,
          minOrder: 250,
          lines: [
            { ...item, payableTotal: 150 },
            { ...other, payableTotal: 150 },
          ],
        }),
        store({
          storeId: "b",
          nameHe: "רשת ב",
          itemsSubtotal: 80,
          total: 115.9,
          minOrder: 250,
          belowMinOrder: true,
          lines: [
            { ...item, payableTotal: 20 },
            { ...other, payableTotal: 200 },
          ],
        }),
      ]),
    ).toBeNull();
  });
});
