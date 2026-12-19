import { loadDataset } from "../dataset";
import { formatUnitPrice } from "../unit-price";
import { roundMoney } from "../units";
import { getChpCache, setChpCache, chpCacheKey } from "./cache";
import { chpGet, ChpHttpError } from "./http";
import { parseChpCompareHtml } from "./parse";
import type {
  ChpAddress,
  ChpBasketItem,
  ChpBranchComparison,
  ChpBranchPrice,
  ChpCompareResponse,
  ChpComparedLine,
  ChpProductResult,
} from "./types";

export const CHP_MAX_BARCODES = 40;
export const CHP_CONCURRENCY = 4;

export function branchKey(branch: Pick<ChpBranchPrice, "chainName" | "branchName" | "branchAddress">): string {
  return `${branch.chainName}\t${branch.branchName}\t${branch.branchAddress}`;
}

export function dedupeBasket(items: ChpBasketItem[]): ChpBasketItem[] {
  const merged = new Map<string, number>();
  for (const item of items) {
    const barcode = item.barcode.trim();
    if (!barcode) continue;
    const qty = Math.min(99, Math.max(1, Math.floor(Number(item.qty) || 1)));
    merged.set(barcode, Math.min(99, (merged.get(barcode) ?? 0) + qty));
  }
  return [...merged.entries()]
    .slice(0, CHP_MAX_BARCODES)
    .map(([barcode, qty]) => ({ barcode, qty }));
}

export function aggregateBranchBaskets(
  items: ChpBasketItem[],
  products: ChpProductResult[],
  fetchedAt: string,
): ChpBranchComparison[] {
  const names = new Map<string, string>();
  const measures = new Map<string, { unitValue: number | null; unitType: string | null }>();
  try {
    const catalog = loadDataset().catalog.products;
    for (const item of items) {
      const product = catalog[item.barcode];
      if (product?.n) names.set(item.barcode, product.n);
      if (product) {
        measures.set(item.barcode, { unitValue: product.q, unitType: product.u || null });
      }
    }
  } catch {
    /* catalog is optional for isolated tests */
  }
  for (const product of products) {
    if (product.productName) names.set(product.barcode, product.productName);
  }

  const branchMap = new Map<
    string,
    {
      chainName: string;
      branchName: string;
      branchAddress: string;
      prices: Map<string, ChpBranchPrice>;
    }
  >();

  for (const product of products) {
    for (const branch of product.branches) {
      const key = branchKey(branch);
      const current = branchMap.get(key) ?? {
        chainName: branch.chainName,
        branchName: branch.branchName,
        branchAddress: branch.branchAddress,
        prices: new Map<string, ChpBranchPrice>(),
      };
      const existing = current.prices.get(product.barcode);
      if (!existing || branch.price < existing.price) {
        current.prices.set(product.barcode, branch);
      }
      branchMap.set(key, current);
    }
  }

  const basketSize = items.length;
  const branches: ChpBranchComparison[] = [...branchMap.entries()].map(([branchId, branch]) => {
    const lines: ChpComparedLine[] = [];
    const missing: Array<{ barcode: string; name: string }> = [];
    let coverage = 0;
    let itemsSubtotal = 0;

    for (const item of items) {
      const name = names.get(item.barcode) || item.barcode;
      const priceRow = branch.prices.get(item.barcode);
      if (!priceRow) {
        missing.push({ barcode: item.barcode, name });
        lines.push({
          barcode: item.barcode,
          name,
          qty: item.qty,
          found: false,
          unitPrice: null,
          lineTotal: null,
          promoText: null,
          promoPrice: null,
          unitPriceText: null,
        });
        continue;
      }
      coverage += 1;
      const unitPrice = priceRow.price;
      const lineTotal = roundMoney(unitPrice * item.qty);
      itemsSubtotal += lineTotal;
      const measure = measures.get(item.barcode);
      lines.push({
        barcode: item.barcode,
        name,
        qty: item.qty,
        found: true,
        unitPrice,
        lineTotal,
        promoText: priceRow.promoText,
        promoPrice: priceRow.promoPrice,
        unitPriceText: formatUnitPrice({
          price: unitPrice,
          unitValue: measure?.unitValue,
          unitType: measure?.unitType,
        }),
      });
    }

    itemsSubtotal = roundMoney(itemsSubtotal);
    return {
      branchId,
      chainName: branch.chainName,
      branchName: branch.branchName,
      branchAddress: branch.branchAddress,
      coverage,
      basketSize,
      fullCoverage: basketSize > 0 && coverage === basketSize,
      itemsSubtotal,
      total: coverage > 0 ? itemsSubtotal : null,
      savingsVsHighestComplete: null,
      cheapestComplete: false,
      missing,
      lines,
      fetchedAt,
    };
  });

  const complete = branches.filter((branch) => branch.fullCoverage && branch.total != null);
  const highest = complete.reduce((max, branch) => Math.max(max, branch.total ?? 0), 0);
  const cheapest = complete.reduce(
    (min, branch) => Math.min(min, branch.total ?? Number.POSITIVE_INFINITY),
    Number.POSITIVE_INFINITY,
  );
  for (const branch of branches) {
    if (branch.fullCoverage && branch.total != null && complete.length > 0) {
      branch.savingsVsHighestComplete = roundMoney(highest - branch.total);
      branch.cheapestComplete = branch.total === cheapest;
    }
  }

  branches.sort((a, b) => {
    if (a.fullCoverage !== b.fullCoverage) return a.fullCoverage ? -1 : 1;
    if (!a.fullCoverage && a.coverage !== b.coverage) return b.coverage - a.coverage;
    const at = a.total ?? Number.POSITIVE_INFINITY;
    const bt = b.total ?? Number.POSITIVE_INFINITY;
    if (at !== bt) return at - bt;
    return a.chainName.localeCompare(b.chainName, "he");
  });

  return branches;
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index]);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

export async function fetchChpProduct(
  address: ChpAddress,
  barcode: string,
): Promise<ChpProductResult> {
  const key = chpCacheKey(address.cityId, address.streetId, barcode);
  const cached = getChpCache<ChpProductResult>(key);
  if (cached) return cached;

  const fetchedAt = new Date().toISOString();
  const params = new URLSearchParams({
    shopping_address: address.label,
    shopping_address_city_id: address.cityId,
    shopping_address_street_id: address.streetId,
    product_name_or_barcode: barcode,
    product_barcode: barcode,
  });

  try {
    const html = await chpGet(`/main_page/compare_results?${params.toString()}`);
    const parsed = parseChpCompareHtml(html);
    const result: ChpProductResult = {
      barcode,
      productName: parsed.productName,
      found: parsed.branches.length > 0,
      branches: parsed.branches,
      error: parsed.notFound
        ? "המוצר לא נמצא ב-CHP"
        : parsed.branches.length === 0
          ? "לא נמצאו סניפים פיזיים למוצר זה"
          : null,
      unavailable: false,
      fetchedAt,
    };
    setChpCache(key, result);
    return result;
  } catch (error) {
    const message =
      error instanceof ChpHttpError
        ? error.status === 429
          ? "CHP הגביל את קצב הבקשות"
          : error.message.includes("timed out")
            ? "פג הזמן בפנייה ל-CHP"
            : "CHP לא זמין כרגע"
        : "CHP לא זמין כרגע";
    return {
      barcode,
      productName: null,
      found: false,
      branches: [],
      error: message,
      unavailable: true,
      fetchedAt,
    };
  }
}

export async function compareChpBasket(
  address: ChpAddress,
  rawItems: ChpBasketItem[],
): Promise<ChpCompareResponse> {
  const items = dedupeBasket(rawItems);
  const fetchedAt = new Date().toISOString();
  if (items.length === 0) {
    return {
      source: "CHP",
      sourceUrl: "https://chp.co.il/",
      fetchedAt,
      address,
      basketSize: 0,
      branches: [],
      failedBarcodes: [],
      missingBarcodes: [],
      message: "הוסיפו מוצרים לסל כדי להשוות סניפים פיזיים.",
    };
  }

  const products = await mapPool(items.map((item) => item.barcode), CHP_CONCURRENCY, (barcode) =>
    fetchChpProduct(address, barcode),
  );
  const failedBarcodes = products
    .filter((product) => product.unavailable)
    .map((product) => ({ barcode: product.barcode, error: product.error ?? "CHP לא זמין כרגע" }));
  const missingBarcodes = products
    .filter((product) => !product.unavailable && product.branches.length === 0)
    .map((product) => product.barcode);

  const branches = aggregateBranchBaskets(items, products, fetchedAt);
  let message: string | null = null;
  if (branches.length === 0 && failedBarcodes.length === products.length) {
    message = "לא ניתן היה לקבל מחירי סניפים מ-CHP כרגע. לא הומצאו מחירים חלופיים.";
  } else if (branches.length === 0) {
    message = "CHP לא החזיר סניפים פיזיים לסל ולכתובת שנבחרו.";
  } else if (failedBarcodes.length > 0) {
    message = `חלק מהמוצרים לא נטענו מ-CHP (${failedBarcodes.length}). הסניפים מדורגים לפי המחירים שהתקבלו בפועל.`;
  }

  return {
    source: "CHP",
    sourceUrl: "https://chp.co.il/",
    fetchedAt,
    address,
    basketSize: items.length,
    branches,
    failedBarcodes,
    missingBarcodes,
    message,
  };
}
