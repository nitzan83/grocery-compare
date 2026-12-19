const DIGITS = /\D+/g;

export const FILLABLE_STORE_IDS = ["carrefour", "rami-levy", "shufersal"] as const;
export type FillableStoreId = (typeof FILLABLE_STORE_IDS)[number];

export type FillCartItem = {
  barcode: string;
  name: string;
  qty: number;
};

export const STORE_FILL_NAMES: Record<FillableStoreId, string> = {
  carrefour: "קרפור",
  "rami-levy": "רמי לוי",
  shufersal: "שופרסל",
};

export const STORE_HOME_URLS: Record<FillableStoreId, string> = {
  carrefour: "https://www.carrefour.co.il/",
  "rami-levy": "https://www.rami-levy.co.il/he/online/market",
  shufersal: "https://www.shufersal.co.il/online/he",
};

export const EXTENSION_DOWNLOAD_PATH = "/downloads/grocery-compare-extension.zip";
export const GROCERY_COMPARE_URL = "https://grocery-compare-xi-virid.vercel.app/";

export function isFillableStoreId(value: string): value is FillableStoreId {
  return (FILLABLE_STORE_IDS as readonly string[]).includes(value);
}

export function digitsBarcode(barcode: string): string {
  return barcode.replace(DIGITS, "");
}

/**
 * Shufersal search queries for a barcode.
 * Tries the full code first, then strips a 72900000 prefix when present
 * (verified: 7290000066318 → 66318, 7290000042435 → 42435).
 */
export function shufersalSearchQueries(barcode: string): string[] {
  const digits = digitsBarcode(barcode) || barcode.trim();
  const queries = [digits];
  if (digits.startsWith("72900000") && digits.length > 8) {
    const stripped = digits.replace(/^72900000/, "");
    if (stripped && stripped !== digits) queries.push(stripped);
  }
  return queries;
}

/** Preferred Shufersal deep-link query: stripped PLU when the 72900000 prefix is present. */
export function shufersalSearchQuery(barcode: string): string {
  const queries = shufersalSearchQueries(barcode);
  return queries[queries.length - 1] ?? barcode;
}

export function storeSearchUrl(storeId: FillableStoreId, barcode: string): string {
  const digits = digitsBarcode(barcode) || barcode.trim();
  if (storeId === "carrefour") {
    return `https://www.carrefour.co.il/search/${encodeURIComponent(digits)}`;
  }
  if (storeId === "rami-levy") {
    return `https://www.rami-levy.co.il/he/online/search?q=${encodeURIComponent(digits)}`;
  }
  return `https://www.shufersal.co.il/online/he/search?text=${encodeURIComponent(shufersalSearchQuery(barcode))}`;
}

export function fillCartButtonLabel(storeId: FillableStoreId): string {
  return `מלא עגלה ב${STORE_FILL_NAMES[storeId]}`;
}

export function foundFillItems(
  lines: Array<{ barcode: string; name: string; qty: number; found: boolean }>,
): FillCartItem[] {
  return lines
    .filter((line) => line.found)
    .map((line) => ({
      barcode: line.barcode,
      name: line.name,
      qty: Math.min(99, Math.max(1, Math.floor(line.qty) || 1)),
    }));
}

export function formatRamiLevyQty(qty: number | string): string {
  const value = Number(qty);
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  return safe.toFixed(2);
}

/**
 * Merge newly matched Rami Levy catalog IDs into an existing cart map.
 * Existing quantities are preserved and formatted as `"N.00"`.
 */
export function mergeRamiLevyCartItems(
  existing: Record<string, string | number> | null | undefined,
  additions: Array<{ id: string | number; qty: number }>,
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [id, qty] of Object.entries(existing ?? {})) {
    merged[String(id)] = formatRamiLevyQty(qty);
  }
  for (const item of additions) {
    const id = String(item.id);
    const previous = Number(merged[id] ?? 0);
    const add = Math.max(1, Math.floor(Number(item.qty) || 1));
    merged[id] = formatRamiLevyQty(previous + add);
  }
  return merged;
}

export function buildRamiLevyCartPayload(
  store: string | number,
  items: Record<string, string>,
  supplyAt = new Date().toISOString(),
): {
  store: string;
  storeByDefault: true;
  isClub: 0;
  supplyAt: string;
  items: Record<string, string>;
  meta: null;
} {
  return {
    store: String(store),
    storeByDefault: true,
    isClub: 0,
    supplyAt,
    items,
    meta: null,
  };
}

export function sanitizeFillItems(items: unknown): FillCartItem[] | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > 80) return null;
  const cleaned: FillCartItem[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") return null;
    const item = raw as { barcode?: unknown; name?: unknown; qty?: unknown };
    if (typeof item.barcode !== "string" || !item.barcode.trim()) return null;
    const qty = Number(item.qty);
    if (!Number.isFinite(qty) || qty < 1) return null;
    cleaned.push({
      barcode: item.barcode.trim().slice(0, 64),
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 200) : item.barcode.trim(),
      qty: Math.min(99, Math.max(1, Math.floor(qty))),
    });
  }
  return cleaned;
}
