import { roundMoney } from "./units";

export type CheapestOffer = {
  storeId: string;
  nameHe: string;
  payableUnit: number;
};

export function refreshCompleteBadges<
  T extends {
    available: boolean;
    fullCoverage: boolean;
    total: number | null;
    deliveryFee: number | null;
    savingsVsHighestComplete: number | null;
    cheapestComplete: boolean;
  },
>(stores: T[]): T[] {
  const comparable = stores.filter(
    (store) =>
      store.available &&
      store.fullCoverage &&
      store.total != null &&
      store.deliveryFee != null,
  );
  const highest = comparable.reduce((max, store) => Math.max(max, store.total ?? 0), 0);
  const cheapestTotal = comparable.reduce(
    (min, store) => Math.min(min, store.total ?? Number.POSITIVE_INFINITY),
    Number.POSITIVE_INFINITY,
  );
  for (const store of stores) {
    if (
      store.fullCoverage &&
      store.total != null &&
      comparable.length > 0 &&
      store.deliveryFee != null
    ) {
      store.savingsVsHighestComplete = roundMoney(highest - store.total);
      store.cheapestComplete = store.total === cheapestTotal;
    } else {
      store.savingsVsHighestComplete = null;
      store.cheapestComplete = false;
    }
  }
  return stores;
}

export function shortStoreName(nameHe: string): string {
  return nameHe.replace(/\s*אונליין$/, "");
}

export function formatPromoEndBadge(end: string | null | undefined): string | null {
  if (!end) return null;
  const trimmed = end.trim();
  if (!trimmed) return null;
  const datePart = trimmed.slice(0, 10);
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const parsed = Date.parse(trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T"));
    if (!Number.isFinite(parsed)) return null;
    const date = new Date(parsed);
    const day = String(date.getUTCDate()).padStart(2, "0");
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    return `מבצע עד ${day}.${month}`;
  }
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `מבצע עד ${match[3]}.${match[2]}`;
}

export function promoSavingsLabel(savings: number | null | undefined): string | null {
  if (savings == null || savings <= 0) return null;
  return `חסכת ₪${savings.toFixed(2)} ממבצעים`;
}

export function cheapestOfferLabel(offer: CheapestOffer | null | undefined): string | null {
  if (!offer) return null;
  return `הכי זול: ${shortStoreName(offer.nameHe)} ₪${offer.payableUnit.toFixed(2)}`;
}

export function findCheapestOffers(
  stores: Array<{
    storeId: string;
    nameHe: string;
    available: boolean;
    lines: Array<{
      barcode: string;
      found: boolean;
      payableUnit: number | null;
    }>;
  }>,
): Record<string, CheapestOffer> {
  const offers: Record<string, CheapestOffer> = {};
  for (const store of stores) {
    if (!store.available) continue;
    for (const line of store.lines) {
      if (!line.found || line.payableUnit == null) continue;
      const current = offers[line.barcode];
      if (
        !current ||
        line.payableUnit < current.payableUnit ||
        (line.payableUnit === current.payableUnit &&
          shortStoreName(store.nameHe).localeCompare(shortStoreName(current.nameHe), "he") < 0)
      ) {
        offers[line.barcode] = {
          storeId: store.storeId,
          nameHe: store.nameHe,
          payableUnit: line.payableUnit,
        };
      }
    }
  }
  return offers;
}
