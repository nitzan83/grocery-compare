const DIGITS = /\D+/g;

export const FILLABLE_STORE_IDS = [
  "carrefour",
  "rami-levy",
  "shufersal",
  "victory",
  "hatzi-hinam",
  "mahsanei-hashuk",
] as const;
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
  victory: "ויקטורי",
  "hatzi-hinam": "חצי חינם",
  "mahsanei-hashuk": "מחסני השוק",
};

export const STORE_HOME_URLS: Record<FillableStoreId, string> = {
  carrefour: "https://www.carrefour.co.il/",
  "rami-levy": "https://www.rami-levy.co.il/he/online/market",
  shufersal: "https://www.shufersal.co.il/online/he",
  victory: "https://www.victoryonline.co.il/",
  "hatzi-hinam": "https://shop.hazi-hinam.co.il/",
  "mahsanei-hashuk": "https://www.mck.co.il/",
};

export const EXTENSION_DOWNLOAD_PATH = "/downloads/grocery-compare-extension.zip";
export const USERSCRIPT_DOWNLOAD_PATH = "/downloads/grocery-compare.user.js";
export const USERSCRIPTS_APP_STORE_URL = "https://apps.apple.com/app/userscripts/id1463298887";
export const GROCERY_COMPARE_URL = "https://grocery-compare-xi-virid.vercel.app/";
export const FILL_HASH_KEY = "gc_fill";
export const FILL_QUERY_KEY = "gc_fill";
export const PENDING_FILL_STORAGE_KEY = "gc_pending_fill";
export const MAX_FILL_URL_LENGTH = 8192;
export const USERSCRIPT_VERSION = "1.1.0";

export type FillStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
};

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
  if (storeId === "victory") {
    return `https://www.victoryonline.co.il/search?q=${encodeURIComponent(digits)}`;
  }
  if (storeId === "hatzi-hinam") {
    return `https://shop.hazi-hinam.co.il/searchResults/${encodeURIComponent(digits)}`;
  }
  if (storeId === "mahsanei-hashuk") {
    return `https://www.mck.co.il/search/${encodeURIComponent(digits)}`;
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

export type FillHashPayload = {
  storeId: FillableStoreId;
  items: FillCartItem[];
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeBase64Url(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function decodeBase64Url(encoded: string): string | null {
  if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encoded.length + 3) % 4);
  try {
    return new TextDecoder().decode(base64ToBytes(padded));
  } catch {
    return null;
  }
}

export function encodeFillHashPayload(payload: { storeId: string; items: unknown }): string | null {
  if (!isFillableStoreId(payload.storeId)) return null;
  const items = sanitizeFillItems(payload.items);
  if (!items) return null;
  return encodeBase64Url(JSON.stringify({ storeId: payload.storeId, items }));
}

export function decodeFillHashPayload(encoded: string): FillHashPayload | null {
  const json = decodeBase64Url(encoded);
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as { storeId?: unknown; items?: unknown };
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.storeId !== "string" || !isFillableStoreId(parsed.storeId)) return null;
    const items = sanitizeFillItems(parsed.items);
    if (!items) return null;
    return { storeId: parsed.storeId, items };
  } catch {
    return null;
  }
}

export function parseFillHash(hash: string): FillHashPayload | null {
  const raw = String(hash || "");
  const trimmed = raw.startsWith("#") ? raw.slice(1) : raw;
  const prefix = `${FILL_HASH_KEY}=`;
  if (!trimmed.startsWith(prefix)) return null;
  const token = trimmed.slice(prefix.length).split("&")[0] ?? "";
  return decodeFillHashPayload(token);
}

export function parseFillSearch(search: string): FillHashPayload | null {
  const raw = String(search || "");
  const query = raw.startsWith("?") ? raw.slice(1) : raw;
  if (!query) return null;
  const token = new URLSearchParams(query).get(FILL_QUERY_KEY);
  return token ? decodeFillHashPayload(token) : null;
}

export function parseFillLocation(locationLike: {
  search?: string;
  hash?: string;
}): FillHashPayload | null {
  return parseFillSearch(locationLike.search || "") || parseFillHash(locationLike.hash || "");
}

export function persistPendingFill(storage: FillStorage, payload: FillHashPayload): void {
  storage.setItem(PENDING_FILL_STORAGE_KEY, JSON.stringify(payload));
}

export function readPendingFill(storage: FillStorage): FillHashPayload | null {
  try {
    const raw = storage.getItem(PENDING_FILL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { storeId?: unknown; items?: unknown };
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.storeId !== "string" || !isFillableStoreId(parsed.storeId)) return null;
    const items = sanitizeFillItems(parsed.items);
    if (!items) return null;
    return { storeId: parsed.storeId, items };
  } catch {
    return null;
  }
}

export function captureFillPayload(
  locationLike: { search?: string; hash?: string },
  storage: FillStorage,
): FillHashPayload | null {
  const fromUrl = parseFillLocation(locationLike);
  if (fromUrl) {
    persistPendingFill(storage, fromUrl);
    return fromUrl;
  }
  return readPendingFill(storage);
}

export function buildStoreFillUrl(storeId: FillableStoreId, items: FillCartItem[]): string | null {
  const cleaned = sanitizeFillItems(items);
  if (!cleaned) return null;
  const home = STORE_HOME_URLS[storeId];
  const join = home.includes("?") ? "&" : "?";
  const attempts: FillCartItem[][] = [
    cleaned,
    cleaned.map((item) => ({ barcode: item.barcode, name: item.barcode, qty: item.qty })),
  ];
  for (const attempt of attempts) {
    const encoded = encodeFillHashPayload({ storeId, items: attempt });
    if (!encoded) continue;
    const candidates = [
      `${home}${join}${FILL_QUERY_KEY}=${encoded}#${FILL_HASH_KEY}=${encoded}`,
      `${home}${join}${FILL_QUERY_KEY}=${encoded}`,
      `${home}#${FILL_HASH_KEY}=${encoded}`,
    ];
    for (const url of candidates) {
      if (url.length <= MAX_FILL_URL_LENGTH) return url;
    }
  }
  return null;
}
