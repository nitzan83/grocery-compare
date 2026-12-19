export const USUAL_BASKET_KEY = "grocery-compare-usual-basket";

export type UsualBasketItem = {
  barcode: string;
  quantity: number;
};

export type UsualBasketStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): UsualBasketStorage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function normalizeItem(raw: unknown): UsualBasketItem | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as { barcode?: unknown; quantity?: unknown; qty?: unknown };
  const barcode = typeof row.barcode === "string" ? row.barcode.trim() : "";
  if (!barcode) return null;
  const quantity = Math.floor(Number(row.quantity ?? row.qty));
  if (!Number.isFinite(quantity) || quantity < 1) return null;
  return { barcode: barcode.slice(0, 64), quantity: Math.min(99, quantity) };
}

export function normalizeUsualBasket(items: unknown): UsualBasketItem[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const next: UsualBasketItem[] = [];
  for (const item of items) {
    const normalized = normalizeItem(item);
    if (!normalized || seen.has(normalized.barcode)) continue;
    seen.add(normalized.barcode);
    next.push(normalized);
  }
  return next;
}

export function saveUsualBasket(
  items: Array<{ barcode: string; qty?: number; quantity?: number }>,
  storage: UsualBasketStorage | null = defaultStorage(),
): UsualBasketItem[] {
  const saved = normalizeUsualBasket(
    items.map((item) => ({
      barcode: item.barcode,
      quantity: item.quantity ?? item.qty ?? 1,
    })),
  );
  if (!storage || saved.length === 0) return saved;
  storage.setItem(USUAL_BASKET_KEY, JSON.stringify(saved));
  return saved;
}

export function loadUsualBasket(
  storage: UsualBasketStorage | null = defaultStorage(),
): UsualBasketItem[] | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(USUAL_BASKET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const items = normalizeUsualBasket(parsed);
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

export function clearUsualBasket(
  storage: UsualBasketStorage | null = defaultStorage(),
): void {
  storage?.removeItem(USUAL_BASKET_KEY);
}

export function usualBasketToItems(
  items: UsualBasketItem[],
): Array<{ barcode: string; qty: number }> {
  return items.map((item) => ({ barcode: item.barcode, qty: item.quantity }));
}
