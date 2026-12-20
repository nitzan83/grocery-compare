import { describe, expect, it } from "vitest";
import { compareBasket } from "../src/lib/compare";
import { loadDataset } from "../src/lib/dataset";
import {
  applySubstituteChoices,
  fillCartItemsWithSubstitutes,
  findCheaperEquivalent,
  findStoreSubstitutes,
  missingSubstituteHint,
  rankStoresWithSubstitutes,
  scoreSubstituteCandidate,
  substituteBadgeLabel,
  type SubstituteCandidate,
  type SubstituteStoreView,
  type SwapCandidate,
} from "../src/lib/substitutes";
import type { CompactProduct, CompactPromo } from "../src/lib/catalog-types";

const milk3: CompactProduct = {
  n: "חלב 3% בקרטון 1 ל",
  m: 'תנובה בע"מ',
  q: 1,
  u: "ליטר",
  w: 0,
};
const milk3Other: CompactProduct = {
  n: "חלב טרי 3% שומן 1 ליטר",
  m: 'תנובה בע"מ',
  q: 1,
  u: "ליטר",
  w: 0,
};
const milk1: CompactProduct = {
  n: "חלב מפוסטר 1% בקרטון 1ל",
  m: 'תנובה בע"מ',
  q: 1,
  u: "ליטר",
  w: 0,
};
const cottage: CompactProduct = {
  n: "קוטג 5% 250 גרם",
  m: "תנובה",
  q: 250,
  u: "גרם",
  w: 0,
};
const milk3Half: CompactProduct = {
  n: "חלב 3% 500 מ\"ל",
  m: "יטבתה",
  q: 500,
  u: 'מ"ל',
  w: 0,
};
const soyMilk: CompactProduct = {
  n: "חלב סויה 3% 1 ליטר",
  m: "תנובה",
  q: 1,
  u: "ליטר",
  w: 0,
};

const catalog: Record<string, CompactProduct> = {
  "7290000000001": milk3,
  "7290000000002": milk3Other,
  "7290000000003": milk1,
  "7290000000004": cottage,
  "7290000000005": milk3Half,
  "7290000000006": soyMilk,
};

const storePrices: Record<string, [number, number | null]> = {
  "7290000000002": [7.4, 7.4],
  "7290000000003": [6.9, 6.9],
  "7290000000004": [6.5, 2.6],
  "7290000000005": [5.2, 10.4],
  "7290000000006": [12.9, 12.9],
};

const emptyPromos: CompactPromo[] = [];

function missingMilk() {
  return {
    barcode: "7290000000001",
    name: milk3.n,
    manufacturer: milk3.m,
    unitValue: milk3.q,
    unitType: milk3.u,
  };
}

describe("strict substitute scoring", () => {
  it("ranks an exact same-category, fat-percent, and size match first", () => {
    const ranked = findStoreSubstitutes({
      missing: missingMilk(),
      qty: 1,
      catalog,
      storePrices,
      storePromos: emptyPromos,
    });
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0]?.barcode).toBe("7290000000002");
    expect(ranked[0]?.name).toMatch(/3%/);
    expect(ranked[0]?.payableTotal).toBe(7.4);
    expect(ranked[0]?.unitDisplay).toMatch(/ליטר/);
    expect(ranked.every((row) => catalog[row.barcode])).toBe(true);
  });

  it("rejects incompatible unit kinds and unrelated products", () => {
    expect(
      scoreSubstituteCandidate(missingMilk(), {
        barcode: "7290000000004",
        name: cottage.n,
        manufacturer: cottage.m,
        unitValue: cottage.q,
        unitType: cottage.u,
      }),
    ).toBeNull();
    expect(
      findStoreSubstitutes({
        missing: missingMilk(),
        qty: 1,
        catalog: { "7290000000004": cottage },
        storePrices: { "7290000000004": [6.5, 2.6] },
        storePromos: emptyPromos,
      }),
    ).toEqual([]);
    expect(
      findStoreSubstitutes({
        missing: {
          barcode: "7290000000004",
          name: cottage.n,
          manufacturer: cottage.m,
          unitValue: cottage.q,
          unitType: cottage.u,
        },
        qty: 1,
        catalog: { "7290000000001": milk3 },
        storePrices: { "7290000000001": [7.2, 7.2] },
        storePromos: emptyPromos,
      }),
    ).toEqual([]);
  });

  it("ranks a fat-percentage mismatch below an exact 3% match", () => {
    const exact = scoreSubstituteCandidate(missingMilk(), {
      barcode: "7290000000002",
      name: milk3Other.n,
      manufacturer: milk3Other.m,
      unitValue: milk3Other.q,
      unitType: milk3Other.u,
    });
    const mismatch = scoreSubstituteCandidate(missingMilk(), {
      barcode: "7290000000003",
      name: milk1.n,
      manufacturer: milk1.m,
      unitValue: milk1.q,
      unitType: milk1.u,
    });
    expect(exact).not.toBeNull();
    expect(mismatch).not.toBeNull();
    expect(exact!).toBeGreaterThan(mismatch!);

    const ranked = findStoreSubstitutes({
      missing: missingMilk(),
      qty: 1,
      catalog,
      storePrices,
      storePromos: emptyPromos,
    });
    const exactIndex = ranked.findIndex((row) => row.barcode === "7290000000002");
    const mismatchIndex = ranked.findIndex((row) => row.barcode === "7290000000003");
    expect(exactIndex).toBe(0);
    expect(mismatchIndex).toBeGreaterThan(exactIndex);
  });

  it("does not invent products or prices and stays within the same store catalog", () => {
    const ranked = findStoreSubstitutes({
      missing: missingMilk(),
      qty: 2,
      catalog,
      storePrices: { "7290000000002": [7.4, 7.4] },
      storePromos: emptyPromos,
    });
    expect(ranked).toHaveLength(1);
    expect(ranked[0]?.barcode).toBe("7290000000002");
    expect(ranked[0]?.payableTotal).toBe(14.8);
    expect(ranked[0]?.payableUnit).toBe(7.4);
  });
});

describe("opt-in substitute totals", () => {
  const substitute: SubstituteCandidate = {
    barcode: "7290000000002",
    name: milk3Other.n,
    manufacturer: milk3Other.m,
    unitDisplay: "1 ליטר",
    unitPriceText: "7.40 ₪ לליטר",
    payableUnit: 7.4,
    payableTotal: 7.4,
    promoDescription: null,
    score: 90,
  };

  const store: SubstituteStoreView = {
    storeId: "shufersal",
    available: true,
    coverage: 1,
    basketSize: 2,
    fullCoverage: false,
    itemsSubtotal: 10,
    deliveryFee: 35.9,
    minOrder: null,
    belowMinOrder: false,
    total: 45.9,
    lines: [
      {
        barcode: "111",
        name: "במבה",
        qty: 1,
        found: true,
        payableTotal: 10,
        substitutes: [],
      },
      {
        barcode: "7290000000001",
        name: milk3.n,
        qty: 1,
        found: false,
        payableTotal: null,
        substitutes: [substitute],
      },
    ],
  };

  it("keeps default totals honest until the user opts in", () => {
    const untouched = applySubstituteChoices(store, {});
    expect(untouched.itemsSubtotal).toBe(10);
    expect(untouched.total).toBe(45.9);
    expect(untouched.substituteCount).toBe(0);
    expect(substituteBadgeLabel(untouched.substituteCount)).toBeNull();
    expect(missingSubstituteHint(1, true)).toBe("חסר מוצר 1 · יש תחליף תואם");
  });

  it("recalculates the store total and badge only after an explicit substitute choice", () => {
    const chosen = applySubstituteChoices(store, { "7290000000001": substitute.barcode });
    expect(chosen.substituteCount).toBe(1);
    expect(chosen.itemsSubtotal).toBe(17.4);
    expect(chosen.total).toBe(53.3);
    expect(substituteBadgeLabel(chosen.substituteCount)).toBe("כולל תחליף");
    expect(substituteBadgeLabel(2)).toBe("כולל 2 תחליפים");

    const fillItems = fillCartItemsWithSubstitutes(store.lines, {
      "7290000000001": substitute.barcode,
    });
    expect(fillItems.map((item) => item.barcode)).toEqual(["111", "7290000000002"]);

    const cheaperPartial: SubstituteStoreView = {
      ...store,
      storeId: "rami-levy",
      itemsSubtotal: 12,
      total: 47.9,
    };
    const ranked = rankStoresWithSubstitutes(
      [store, cheaperPartial],
      { shufersal: { "7290000000001": substitute.barcode } },
    );
    expect(ranked[0]?.storeId).toBe("rami-levy");
    expect(ranked[1]?.storeId).toBe("shufersal");
    expect(ranked[1]?.total).toBe(53.3);
  });
});

describe("opt-in swap and save", () => {
  it("suggests a strictly cheaper equivalent only when unit price and line cost both drop", () => {
    const swapCatalog = {
      ...catalog,
      "7290000000001": milk3,
    };
    const swap = findCheaperEquivalent({
      original: missingMilk(),
      qty: 1,
      originalPayableUnit: 8.2,
      originalPayableTotal: 8.2,
      catalog: swapCatalog,
      storePrices: {
        "7290000000001": [8.2, 8.2],
        "7290000000002": [7.4, 7.4],
        "7290000000003": [6.9, 6.9],
      },
      storePromos: emptyPromos,
    });
    expect(swap?.barcode).toBe("7290000000003");
    expect(swap?.payableTotal).toBe(6.9);
    expect(swap?.savings).toBe(1.3);
  });

  it("does not swap when the candidate is cheaper per unit but costs more for the requested quantity", () => {
    const milk3Double: CompactProduct = {
      n: "חלב 3% בקרטון 2 ליטר",
      m: 'תנובה בע"מ',
      q: 2,
      u: "ליטר",
      w: 0,
    };
    const swap = findCheaperEquivalent({
      original: missingMilk(),
      qty: 1,
      originalPayableUnit: 8,
      originalPayableTotal: 8,
      catalog: {
        "7290000000001": milk3,
        "7290000000007": milk3Double,
      },
      storePrices: {
        "7290000000001": [8, 8],
        "7290000000007": [12, 6],
      },
      storePromos: emptyPromos,
    });
    expect(swap).toBeNull();
  });

  it("recalculates totals and cart barcodes only after an explicit swap", () => {
    const swap: SwapCandidate = {
      barcode: "7290000000002",
      name: milk3Other.n,
      manufacturer: milk3Other.m,
      unitDisplay: "1 ליטר",
      unitPriceText: "7.40 ₪ לליטר",
      payableUnit: 7.4,
      payableTotal: 7.4,
      promoDescription: null,
      score: 90,
      regularUnit: 7.4,
      regularTotal: 7.4,
      promoEnd: null,
      savings: 0.8,
      unitPrice: 7.4,
      unitPriceLabel: "לליטר",
    };
    const store: SubstituteStoreView = {
      storeId: "shufersal",
      available: true,
      coverage: 1,
      basketSize: 1,
      fullCoverage: true,
      itemsSubtotal: 8.2,
      deliveryFee: 35.9,
      minOrder: null,
      belowMinOrder: false,
      total: 44.1,
      lines: [
        {
          barcode: "7290000000001",
          name: milk3.n,
          qty: 1,
          found: true,
          payableTotal: 8.2,
          regularTotal: 8.2,
          substitutes: [],
          swapCandidate: swap,
        },
      ],
    };
    const untouched = rankStoresWithSubstitutes([store], {}, {});
    expect(untouched[0]?.total).toBe(44.1);
    expect(fillCartItemsWithSubstitutes(store.lines, {}, {})[0]?.barcode).toBe("7290000000001");

    const swapped = rankStoresWithSubstitutes(
      [store],
      {},
      { shufersal: { "7290000000001": swap.barcode } },
    );
    expect(swapped[0]?.itemsSubtotal).toBe(7.4);
    expect(swapped[0]?.total).toBe(43.3);
    expect(swapped[0]?.swapCount).toBe(1);
    expect(
      fillCartItemsWithSubstitutes(store.lines, {}, { "7290000000001": swap.barcode })[0]?.barcode,
    ).toBe("7290000000002");
  });
});

describe("live catalog substitutes", () => {
  it("suggests real same-store substitutes only for missing barcodes", () => {
    const data = loadDataset();
    const eggs = "7290001201589";
    expect(data.catalog.products[eggs]?.n).toMatch(/ביצ/);
    const result = compareBasket([{ barcode: eggs, qty: 1 }]);
    const mahsanei = result.stores.find((store) => store.storeId === "mahsanei-hashuk");
    expect(mahsanei?.available).toBe(true);
    const line = mahsanei?.lines[0];
    expect(line?.found).toBe(false);
    expect(line?.substitutes.length).toBeGreaterThan(0);
    expect(line?.substitutes.length).toBeLessThanOrEqual(3);
    for (const candidate of line?.substitutes ?? []) {
      expect(data.prices.prices["mahsanei-hashuk"]?.[candidate.barcode]).toBeTruthy();
      expect(data.catalog.products[candidate.barcode]?.n).toBe(candidate.name);
      expect(candidate.payableTotal).toBeGreaterThan(0);
      expect(candidate.name).toMatch(/ביצ/);
    }

    const shufersal = result.stores.find((store) => store.storeId === "shufersal");
    expect(shufersal?.lines[0]?.found).toBe(true);
    expect(shufersal?.lines[0]?.substitutes).toEqual([]);
  });
});
