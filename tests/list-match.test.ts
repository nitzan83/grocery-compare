import { describe, expect, it } from "vitest";
import { matchShoppingList } from "../src/lib/list-match";
import { loadDataset } from "../src/lib/dataset";

describe("shopping list catalog matching", () => {
  it("matches real catalog products and never invents barcodes", () => {
    const catalog = loadDataset().catalog.products;
    const items = matchShoppingList(`2 חלב 3% תנובה
קוטג' 5%
ביצים L
במבה 80 גרם
לחם אחיד פרוס
מוצרשאינוקייםבכללxyz`);

    expect(items).toHaveLength(6);
    expect(items[0].quantity).toBe(2);
    expect(items[0].query).toBe("חלב 3% תנובה");
    expect(items[0].bestMatch).not.toBeNull();
    expect(catalog[items[0].bestMatch!.barcode]).toBeTruthy();
    expect(items[0].bestMatch!.name).toMatch(/חלב/);
    expect(items[0].bestMatch!.name).toMatch(/3%/);
    expect(
      `${items[0].bestMatch!.name} ${items[0].bestMatch!.manufacturer}`,
    ).toMatch(/תנובה/);
    expect(items[0].bestMatch!.lowestPrice == null || items[0].bestMatch!.lowestPrice > 0).toBe(
      true,
    );

    const bamba = items.find((item) => item.query.includes("במבה"));
    expect(bamba?.bestMatch?.name).toMatch(/במבה/);
    expect(bamba?.bestMatch?.name).not.toMatch(/בננה|ביסלי|מתוקה/);
    expect(bamba?.alternatives.length).toBeGreaterThan(0);

    const missing = items[items.length - 1];
    expect(missing.status).toBe("unmatched");
    expect(missing.bestMatch).toBeNull();
  });

  it("matches an exact GTIN from the catalog", () => {
    const items = matchShoppingList("7290000066318");
    expect(items).toHaveLength(1);
    expect(items[0].status).toBe("matched");
    expect(items[0].bestMatch?.barcode).toBe("7290000066318");
    expect(items[0].bestMatch?.name).toMatch(/במבה/);
  });
});
