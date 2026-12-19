import { describe, expect, it } from "vitest";
import { aggregateBranchBaskets, dedupeBasket } from "../src/lib/chp/compare";
import type { ChpProductResult } from "../src/lib/chp/types";

function product(
  barcode: string,
  branches: ChpProductResult["branches"],
  name = barcode,
): ChpProductResult {
  return {
    barcode,
    productName: name,
    found: branches.length > 0,
    branches,
    error: branches.length > 0 ? null : "missing",
    unavailable: false,
    fetchedAt: "2026-12-19T12:00:00.000Z",
  };
}

describe("CHP basket aggregation and ranking", () => {
  it("dedupes barcodes and sums quantities", () => {
    expect(
      dedupeBasket([
        { barcode: "1111111", qty: 1 },
        { barcode: "1111111", qty: 2 },
        { barcode: "  ", qty: 4 },
        { barcode: "2222222", qty: 0 },
      ]),
    ).toEqual([
      { barcode: "1111111", qty: 3 },
      { barcode: "2222222", qty: 1 },
    ]);
  });

  it("ranks full-coverage branches by lowest in-store total, then partial by coverage", () => {
    const items = [
      { barcode: "a", qty: 1 },
      { barcode: "b", qty: 2 },
    ];
    const products = [
      product("a", [
        {
          chainName: "רמי לוי",
          branchName: "זול",
          branchAddress: "א 1",
          price: 10,
          promoText: null,
          promoPrice: null,
        },
        {
          chainName: "שופרסל דיל",
          branchName: "יקר",
          branchAddress: "ב 2",
          price: 12,
          promoText: "מבצע",
          promoPrice: 9,
        },
        {
          chainName: "ויקטורי",
          branchName: "חלקי",
          branchAddress: "ג 3",
          price: 8,
          promoText: null,
          promoPrice: null,
        },
      ]),
      product("b", [
        {
          chainName: "רמי לוי",
          branchName: "זול",
          branchAddress: "א 1",
          price: 5,
          promoText: null,
          promoPrice: null,
        },
        {
          chainName: "שופרסל דיל",
          branchName: "יקר",
          branchAddress: "ב 2",
          price: 7,
          promoText: null,
          promoPrice: null,
        },
      ]),
    ];

    const ranked = aggregateBranchBaskets(items, products, "2026-12-19T12:00:00.000Z");
    expect(ranked.map((row) => row.branchName)).toEqual(["זול", "יקר", "חלקי"]);
    expect(ranked[0]).toMatchObject({
      fullCoverage: true,
      coverage: 2,
      itemsSubtotal: 20,
      total: 20,
      cheapestComplete: true,
      savingsVsHighestComplete: 6,
    });
    expect(ranked[1]).toMatchObject({
      fullCoverage: true,
      itemsSubtotal: 26,
      savingsVsHighestComplete: 0,
    });
    expect(ranked[1].lines[0].promoText).toBe("מבצע");
    expect(ranked[1].total).toBe(26);
    expect(ranked[2]).toMatchObject({
      fullCoverage: false,
      coverage: 1,
      itemsSubtotal: 8,
      missing: [{ barcode: "b", name: "b" }],
    });
    expect(ranked.every((row) => row.total === row.itemsSubtotal)).toBe(true);
  });

  it("does not invent coverage when a barcode has no CHP branch prices", () => {
    const ranked = aggregateBranchBaskets(
      [
        { barcode: "a", qty: 1 },
        { barcode: "missing", qty: 1 },
      ],
      [
        product("a", [
          {
            chainName: "אושר עד",
            branchName: "סניף",
            branchAddress: "רחוב 1",
            price: 11.5,
            promoText: null,
            promoPrice: null,
          },
        ]),
        product("missing", []),
      ],
      "2026-12-19T12:00:00.000Z",
    );
    expect(ranked).toHaveLength(1);
    expect(ranked[0].fullCoverage).toBe(false);
    expect(ranked[0].coverage).toBe(1);
    expect(ranked[0].missing[0].barcode).toBe("missing");
  });
});
