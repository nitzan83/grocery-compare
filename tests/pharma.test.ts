import { describe, expect, it } from "vitest";
import { loadPharmaDataset, matchPharmaBarcode } from "../src/lib/pharma/catalog";
import { comparePharmaBasket } from "../src/lib/pharma/compare";
import {
  SUPER_PHARM_FEE_AT_OR_ABOVE,
  SUPER_PHARM_FEE_BELOW,
  superPharmDeliveryFee,
} from "../src/lib/pharma/delivery";
import { searchPharmaProducts } from "../src/lib/pharma/search";

describe("pharma catalog", () => {
  it("loads real Super-Pharm, Be and Good Pharm prices", () => {
    const data = loadPharmaDataset();
    expect(Object.keys(data.catalog.products).length).toBeGreaterThan(1000);
    expect(Object.keys(data.catalog.prices["super-pharm"] ?? {}).length).toBeGreaterThan(1000);
    expect(Object.keys(data.catalog.prices["be-pharm"] ?? {}).length).toBeGreaterThan(500);
    expect(Object.keys(data.catalog.prices["good-pharm"] ?? {}).length).toBeGreaterThan(500);
    expect(data.catalog.stores.map((store) => store.id)).toEqual([
      "super-pharm",
      "be-pharm",
      "good-pharm",
    ]);
    expect(data.status.stores.every((store) => store.ok)).toBe(true);
  });

  it("keeps parent staples that overlap by exact barcode", () => {
    const data = loadPharmaDataset();
    const names = Object.values(data.catalog.products).map((product) => product.n);
    expect(names.some((name) => /פמפרס|האגיס/.test(name) && /חיתול|מכנס|שלב|מידה/.test(name))).toBe(
      true,
    );
    expect(names.some((name) => /סימילאק|מטרנה|נוטרילון/.test(name))).toBe(true);
    expect(names.some((name) => /מגבונ/.test(name))).toBe(true);
    expect(names.some((name) => /פנטן|שולדרס/.test(name))).toBe(true);
    expect(names.some((name) => /קולגייט|סנסודיין/.test(name))).toBe(true);
  });
});

describe("Super-Pharm delivery fee", () => {
  it("charges ₪22.90 under ₪299 and ₪14.90 from ₪299", () => {
    expect(superPharmDeliveryFee(0)).toBe(SUPER_PHARM_FEE_BELOW);
    expect(superPharmDeliveryFee(298.99)).toBe(22.9);
    expect(superPharmDeliveryFee(299)).toBe(SUPER_PHARM_FEE_AT_OR_ABOVE);
    expect(superPharmDeliveryFee(450)).toBe(14.9);
  });
});

describe("exact barcode matching", () => {
  it("matches the parent sample basket across Super-Pharm, Be and Good Pharm", () => {
    const data = loadPharmaDataset();
    expect(data.catalog.sample.length).toBeGreaterThanOrEqual(5);
    for (const item of data.catalog.sample) {
      const matched = matchPharmaBarcode(item.barcode);
      expect(matched.stores).toEqual(["super-pharm", "be-pharm", "good-pharm"]);
      expect(data.catalog.prices["super-pharm"][item.barcode]?.[0]).toBeGreaterThan(0);
      expect(data.catalog.prices["be-pharm"][item.barcode]?.[0]).toBeGreaterThan(0);
      expect(data.catalog.prices["good-pharm"][item.barcode]?.[0]).toBeGreaterThan(0);
    }
  });

  it("does not treat a nearby barcode as the same product", () => {
    const data = loadPharmaDataset();
    const barcode = data.catalog.sample[0]?.barcode;
    expect(barcode).toBeTruthy();
    const nearby = `${barcode}9`;
    expect(matchPharmaBarcode(nearby).stores).toEqual([]);
  });
});

describe("pharma compare", () => {
  it("applies Super-Pharm tiered delivery and keeps in-store fees at zero", () => {
    const data = loadPharmaDataset();
    const comparison = comparePharmaBasket(data.catalog.sample, { includeBenchmark: false });
    const superPharm = comparison.online.find((store) => store.storeId === "super-pharm");
    const be = comparison.instore.find((store) => store.storeId === "be-pharm");
    const good = comparison.instore.find((store) => store.storeId === "good-pharm");
    expect(superPharm?.available).toBe(true);
    expect(superPharm?.fullCoverage).toBe(true);
    expect(superPharm?.deliveryFee).toBe(superPharmDeliveryFee(superPharm?.itemsSubtotal ?? 0));
    expect(superPharm?.total).toBeCloseTo(
      (superPharm?.itemsSubtotal ?? 0) + (superPharm?.deliveryFee ?? 0),
      2,
    );
    expect(be?.channel).toBe("in-store");
    expect(be?.deliveryFee).toBe(0);
    expect(be?.total).toBe(be?.itemsSubtotal);
    expect(good?.channel).toBe("in-store");
    expect(good?.deliveryFee).toBe(0);
    expect(good?.nameHe).toContain("מחיר סניף");
  });

  it("finds overlapping parent products by name search", () => {
    const hits = searchPharmaProducts("פמפרס", 10);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.barcode.length).toBeGreaterThanOrEqual(7);
  });
});
