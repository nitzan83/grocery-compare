import type { StorePricesFile } from "./catalog-types";
import { roundMoney } from "./units";

export const HISTORY_DIR_NAME = "history";
export const MAX_DAILY_SNAPSHOTS = 30;
export const ITEM_DELTA_MIN_SHEKELS = 0.1;
export const BASKET_DELTA_PILL_MIN_SHEKELS = 0.5;
export const COMPARISON_WINDOW_DAYS = 7;
export const WEEKLY_LABEL_MIN_DAYS = 6;

export type CompactSnapshotPrices = Record<string, Record<string, number>>;

export type PriceSnapshot = {
  date: string;
  recordedAt: string;
  source: string;
  pricesUpdatedAt: string;
  prices: CompactSnapshotPrices;
};

export type PriceHistoryIndexEntry = {
  date: string;
  file: string;
  source: string;
  pricesUpdatedAt: string;
  barcodeCount: number;
  storeCount: number;
};

export type PriceHistoryIndex = {
  updatedAt: string;
  snapshots: PriceHistoryIndexEntry[];
};

export type BasketItemInput = { barcode: string; qty: number };

export type ItemPriceDelta = {
  deltaShekels: number;
  deltaPct: number;
  sinceDate: string;
  sinceLabel: string;
};

export type StoreBasketDelta = {
  basketDelta: number | null;
  sinceDate: string | null;
  sinceLabel: string | null;
  snapshotCount: number;
  matchedItemCount: number;
  previousDate: string | null;
};

export type PriceHistoryPoint = {
  date: string;
  price: number;
};

export type BarcodePriceHistory = {
  barcode: string;
  snapshotCount: number;
  measurementNote: string;
  stores: Array<{
    storeId: string;
    points: PriceHistoryPoint[];
  }>;
};

export function toJerusalemDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid timestamp for Asia/Jerusalem date: ${String(value)}`);
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatDayMonth(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}`;
}

export function daysBetween(fromDate: string, toDate: string): number {
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  const to = Date.parse(`${toDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86_400_000);
}

export function addDays(isoDate: string, days: number): string {
  const stamp = Date.parse(`${isoDate}T00:00:00Z`);
  const next = new Date(stamp + days * 86_400_000);
  const year = next.getUTCFullYear();
  const month = String(next.getUTCMonth() + 1).padStart(2, "0");
  const day = String(next.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function comparisonSinceLabel(baselineDate: string, latestDate: string): string {
  const days = daysBetween(baselineDate, latestDate);
  if (days >= WEEKLY_LABEL_MIN_DAYS) return "מול השבוע שעבר";
  return `מול ${formatDayMonth(baselineDate)}`;
}

export function itemSinceLabel(previousDate: string): string {
  return `מול ${formatDayMonth(previousDate)}`;
}

export function basketDeltaPillLabel(
  delta: number | null | undefined,
  sinceLabel: string | null | undefined,
): string | null {
  if (delta == null || !sinceLabel) return null;
  if (Math.abs(delta) < BASKET_DELTA_PILL_MIN_SHEKELS) return null;
  const amount = Math.abs(delta).toFixed(2);
  if (delta < 0) return `↓ ירד ב-₪${amount} (${sinceLabel})`;
  return `↑ עלה ב-₪${amount} (${sinceLabel})`;
}

export function itemDeltaBadgeLabel(deltaShekels: number): string {
  const amount = Math.abs(deltaShekels).toFixed(2);
  return deltaShekels < 0 ? `↓ ₪${amount}` : `↑ ₪${amount}`;
}

export function compactPricesFromStoreFile(file: StorePricesFile): CompactSnapshotPrices {
  const compact: CompactSnapshotPrices = {};
  for (const [storeId, storePrices] of Object.entries(file.prices ?? {})) {
    for (const [barcode, row] of Object.entries(storePrices ?? {})) {
      const price = Array.isArray(row) ? row[0] : null;
      if (typeof price !== "number" || !Number.isFinite(price)) continue;
      if (!compact[barcode]) compact[barcode] = {};
      compact[barcode][storeId] = roundMoney(price);
    }
  }
  return compact;
}

export function snapshotStats(prices: CompactSnapshotPrices): {
  barcodeCount: number;
  storeCount: number;
} {
  const stores = new Set<string>();
  for (const storePrices of Object.values(prices)) {
    for (const storeId of Object.keys(storePrices)) stores.add(storeId);
  }
  return { barcodeCount: Object.keys(prices).length, storeCount: stores.size };
}

export function priceAt(
  snapshot: PriceSnapshot | null | undefined,
  barcode: string,
  storeId: string,
): number | null {
  const price = snapshot?.prices?.[barcode]?.[storeId];
  return typeof price === "number" && Number.isFinite(price) ? price : null;
}

export function selectComparisonSnapshots(snapshots: PriceSnapshot[]): {
  latest: PriceSnapshot | null;
  baseline: PriceSnapshot | null;
  previous: PriceSnapshot | null;
} {
  const ordered = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  if (ordered.length === 0) {
    return { latest: null, baseline: null, previous: null };
  }
  const latest = ordered[ordered.length - 1];
  const previous = ordered.length >= 2 ? ordered[ordered.length - 2] : null;
  if (ordered.length < 2) {
    return { latest, baseline: null, previous: null };
  }
  const windowStart = addDays(latest.date, -COMPARISON_WINDOW_DAYS);
  const inWindow = ordered.filter(
    (snapshot) => snapshot.date >= windowStart && snapshot.date < latest.date,
  );
  const baseline = inWindow[0] ?? previous;
  return { latest, baseline, previous };
}

export function computeBasketDelta(options: {
  basket: BasketItemInput[];
  storeId: string;
  latest: PriceSnapshot | null;
  baseline: PriceSnapshot | null;
  snapshotCount: number;
}): StoreBasketDelta {
  const { basket, storeId, latest, baseline, snapshotCount } = options;
  if (!latest || !baseline || snapshotCount < 2) {
    return {
      basketDelta: null,
      sinceDate: null,
      sinceLabel: null,
      snapshotCount,
      matchedItemCount: 0,
      previousDate: null,
    };
  }

  let latestSubtotal = 0;
  let baselineSubtotal = 0;
  let matchedItemCount = 0;
  for (const item of basket) {
    const qty = Math.max(1, Math.floor(item.qty) || 1);
    const latestPrice = priceAt(latest, item.barcode, storeId);
    const baselinePrice = priceAt(baseline, item.barcode, storeId);
    if (latestPrice == null || baselinePrice == null) continue;
    latestSubtotal += latestPrice * qty;
    baselineSubtotal += baselinePrice * qty;
    matchedItemCount += 1;
  }

  if (matchedItemCount === 0) {
    return {
      basketDelta: null,
      sinceDate: baseline.date,
      sinceLabel: comparisonSinceLabel(baseline.date, latest.date),
      snapshotCount,
      matchedItemCount: 0,
      previousDate: null,
    };
  }

  return {
    basketDelta: roundMoney(latestSubtotal - baselineSubtotal),
    sinceDate: baseline.date,
    sinceLabel: comparisonSinceLabel(baseline.date, latest.date),
    snapshotCount,
    matchedItemCount,
    previousDate: null,
  };
}

export function computeItemDelta(options: {
  barcode: string;
  storeId: string;
  latest: PriceSnapshot | null;
  previous: PriceSnapshot | null;
}): ItemPriceDelta | null {
  const { barcode, storeId, latest, previous } = options;
  if (!latest || !previous) return null;
  const latestPrice = priceAt(latest, barcode, storeId);
  const previousPrice = priceAt(previous, barcode, storeId);
  if (latestPrice == null || previousPrice == null) return null;
  const deltaShekels = roundMoney(latestPrice - previousPrice);
  if (Math.abs(deltaShekels) < ITEM_DELTA_MIN_SHEKELS) return null;
  const deltaPct =
    previousPrice === 0 ? 0 : roundMoney((deltaShekels / previousPrice) * 100);
  return {
    deltaShekels,
    deltaPct,
    sinceDate: previous.date,
    sinceLabel: itemSinceLabel(previous.date),
  };
}

export function resolveHistoryBarcode(
  snapshots: PriceSnapshot[],
  barcode: string,
): string {
  if (snapshots.some((snapshot) => snapshot.prices[barcode])) return barcode;
  const stripped = barcode.replace(/^0+/, "") || barcode;
  if (stripped !== barcode && snapshots.some((snapshot) => snapshot.prices[stripped])) {
    return stripped;
  }
  return barcode;
}

export function lookupBarcodeHistory(
  snapshots: PriceSnapshot[],
  barcode: string,
): BarcodePriceHistory {
  const key = resolveHistoryBarcode(snapshots, barcode);
  const ordered = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const storeIds = new Set<string>();
  for (const snapshot of ordered) {
    const row = snapshot.prices[key];
    if (!row) continue;
    for (const storeId of Object.keys(row)) storeIds.add(storeId);
  }
  const stores = [...storeIds].sort().map((storeId) => ({
    storeId,
    points: ordered.flatMap((snapshot) => {
      const price = priceAt(snapshot, key, storeId);
      return price == null ? [] : [{ date: snapshot.date, price }];
    }),
  }));
  const snapshotCount = ordered.length;
  return {
    barcode: key,
    snapshotCount,
    measurementNote:
      snapshotCount === 0
        ? "אין מדידות יומיות אמיתיות עדיין"
        : `מבוסס על ${snapshotCount} מדידות יומיות אמיתיות`,
    stores: stores.filter((store) => store.points.length > 0),
  };
}

export function snapshotFromPricesFile(
  file: StorePricesFile,
  source: string,
  recordedAt = new Date().toISOString(),
): PriceSnapshot {
  if (!file.updatedAt) {
    throw new Error("prices.json.gz has no updatedAt; refusing to invent a snapshot date");
  }
  return {
    date: toJerusalemDate(file.updatedAt),
    recordedAt,
    source,
    pricesUpdatedAt: file.updatedAt,
    prices: compactPricesFromStoreFile(file),
  };
}

export function attachPriceHistoryToStores<
  T extends {
    storeId: string;
    lines: Array<{ barcode: string; found: boolean }>;
  },
>(
  stores: T[],
  basket: BasketItemInput[],
  snapshots: PriceSnapshot[],
): Array<
  T & {
    priceHistory: StoreBasketDelta;
    lines: Array<T["lines"][number] & { priceDelta: ItemPriceDelta | null }>;
  }
> {
  const snapshotCount = snapshots.length;
  const { latest, baseline, previous } = selectComparisonSnapshots(snapshots);
  return stores.map((store) => {
    const basketDelta = computeBasketDelta({
      basket,
      storeId: store.storeId,
      latest,
      baseline,
      snapshotCount,
    });
    basketDelta.previousDate = previous?.date ?? null;
    return {
      ...store,
      priceHistory: basketDelta,
      lines: store.lines.map((line) => ({
        ...line,
        priceDelta: line.found
          ? computeItemDelta({
              barcode: line.barcode,
              storeId: store.storeId,
              latest,
              previous,
            })
          : null,
      })),
    };
  });
}
