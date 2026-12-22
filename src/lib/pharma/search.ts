import { loadDataset } from "../dataset";
import { digitsOnly, isSearchableBarcode, stripLeadingZeros } from "../matching";
import { formatUnitPrice } from "../unit-price";
import { parseHebrewUnit } from "../units";
import { loadPharmaDataset } from "./catalog";
import { PHARMA_STORES } from "./stores";

export type PharmaSearchHit = {
  barcode: string;
  name: string;
  manufacturer: string;
  unitDisplay: string;
  chainCount: number;
  lowestPrice: number | null;
  unitPriceText: string | null;
};

export function searchPharmaProducts(query: string, limit = 20): PharmaSearchHit[] {
  const q = query.trim();
  if (q.length < 2) return [];
  const data = loadPharmaDataset();
  const barcodeQuery = isSearchableBarcode(q) ? stripLeadingZeros(digitsOnly(q)) : null;
  const needle = q.toLowerCase();
  const hits: PharmaSearchHit[] = [];

  for (const [barcode, product] of Object.entries(data.catalog.products)) {
    const name = product.n || "";
    const manufacturer = product.m || "";
    const barcodeMatch =
      barcodeQuery != null &&
      (barcode === barcodeQuery || barcode.includes(barcodeQuery) || barcode.endsWith(barcodeQuery));
    const textMatch =
      name.toLowerCase().includes(needle) || manufacturer.toLowerCase().includes(needle);
    if (!barcodeMatch && !textMatch) continue;

    let chainCount = 0;
    let lowest: number | null = null;
    for (const store of PHARMA_STORES) {
      const row = data.catalog.prices[store.id]?.[barcode];
      if (!row) continue;
      chainCount += 1;
      lowest = lowest == null ? row[0] : Math.min(lowest, row[0]);
    }
    const unit = parseHebrewUnit(product.u, product.q);
    hits.push({
      barcode,
      name,
      manufacturer,
      unitDisplay: unit.display,
      chainCount,
      lowestPrice: lowest,
      unitPriceText: formatUnitPrice({
        price: lowest,
        unitValue: product.q,
        unitType: product.u,
      }),
    });
  }

  hits.sort((a, b) => {
    if (barcodeQuery) {
      const aExact = a.barcode === barcodeQuery ? 1 : 0;
      const bExact = b.barcode === barcodeQuery ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
    }
    if (a.chainCount !== b.chainCount) return b.chainCount - a.chainCount;
    return a.name.localeCompare(b.name, "he");
  });
  return hits.slice(0, limit);
}

export function groceryShufersalPrice(barcode: string): [number, number | null] | null {
  const grocery = loadDataset();
  return grocery.prices.prices.shufersal?.[barcode] ?? null;
}
