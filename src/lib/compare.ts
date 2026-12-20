import { loadDataset } from "./dataset";
import { STORES, type StoreDefinition } from "./stores";
import { computeUnitPrice } from "./unit-price";
import { roundMoney } from "./units";
import { priceLine, type PromoRule } from "./pricing";
import type { CompactPromo } from "./catalog-types";
import { isBelowMinOrder } from "./min-order";
import { refreshCompleteBadges } from "./compare-ux";
import { attachPriceHistoryToStores, loadPriceSnapshots } from "./price-history";
import type { ItemPriceDelta, StoreBasketDelta } from "./price-history-shared";
import {
  buildCatalogSwapProfiles,
  buildStoreSwapIndex,
  findCheaperEquivalent,
  findStoreSubstitutes,
  indexPromosByBarcode,
  type CatalogSwapProfile,
  type StoreSwapIndex,
  type SubstituteCandidate,
  type SwapCandidate,
} from "./substitutes";

type CompareCache = {
  stamp: string;
  catalogProfiles: Map<string, CatalogSwapProfile>;
  swapIndexes: Map<string, StoreSwapIndex>;
  promoIndexes: Map<string, Map<string, CompactPromo[]>>;
};

let compareCache: CompareCache | null = null;

function getCompareCache(): CompareCache {
  const data = loadDataset();
  const stamp = `${data.catalog.updatedAt}|${data.prices.updatedAt}|${data.promos.updatedAt}`;
  if (compareCache?.stamp === stamp) return compareCache;
  const catalogProfiles = buildCatalogSwapProfiles(data.catalog.products);
  const swapIndexes = new Map<string, StoreSwapIndex>();
  const promoIndexes = new Map<string, Map<string, CompactPromo[]>>();
  for (const store of STORES) {
    const storePrices = data.prices.prices[store.id];
    if (storePrices) {
      swapIndexes.set(
        store.id,
        buildStoreSwapIndex(data.catalog.products, storePrices, catalogProfiles),
      );
    }
    promoIndexes.set(store.id, indexPromosByBarcode(data.promos.promos[store.id] ?? []));
  }
  compareCache = { stamp, catalogProfiles, swapIndexes, promoIndexes };
  return compareCache;
}

export { refreshCompleteBadges };

export type BasketItemInput = { barcode: string; qty: number };

export type ComparedLine = {
  barcode: string;
  name: string;
  qty: number;
  found: boolean;
  regularUnit: number | null;
  regularTotal: number | null;
  payableUnit: number | null;
  payableTotal: number | null;
  promoDescription: string | null;
  promoEnd: string | null;
  clubPromoDescription: string | null;
  unitPrice: number | null;
  unitPriceLabel: string | null;
  unitPriceText: string | null;
  unitValue: number | null;
  unitType: string | null;
  substitutes: SubstituteCandidate[];
  swapCandidate: SwapCandidate | null;
  priceDelta: ItemPriceDelta | null;
};

export type StoreComparison = {
  storeId: string;
  nameHe: string;
  coverage: number;
  basketSize: number;
  fullCoverage: boolean;
  itemsSubtotal: number;
  regularSubtotal: number;
  promoSavings: number;
  deliveryFee: number | null;
  deliveryFeeStatus: StoreDefinition["deliveryFeeStatus"];
  minOrder: number | null;
  minOrderStatus: StoreDefinition["minOrderStatus"];
  belowMinOrder: boolean;
  total: number | null;
  savingsVsHighestComplete: number | null;
  cheapestComplete: boolean;
  missing: Array<{ barcode: string; name: string }>;
  lines: ComparedLine[];
  sourceNote: string;
  available: boolean;
  priceHistory: StoreBasketDelta;
};

function toPromoRule(promo: CompactPromo): PromoRule {
  return {
    promotionId: promo.id,
    description: promo.d,
    minQty: promo.min,
    discountRate: promo.rate,
    discountedPrice: promo.price,
    clubOnly: promo.club,
    isCoupon: promo.coupon,
    start: promo.start,
    end: promo.end,
    minPurchaseAmount: promo.minSpend ?? null,
  };
}

export function compareBasket(items: BasketItemInput[]): {
  updatedAt: string;
  snapshotCount: number;
  stores: StoreComparison[];
} {
  const data = loadDataset();
  const cache = getCompareCache();
  const basket = items
    .map((item) => ({ barcode: item.barcode, qty: Math.max(1, Math.floor(item.qty) || 1) }))
    .filter((item) => item.barcode);
  const basketSize = basket.length;

  const stores: StoreComparison[] = STORES.map((store) => {
    const status = data.status.stores.find((row) => row.storeId === store.id);
    const available = Boolean(status?.ok && data.prices.prices[store.id]);
    const storePrices = data.prices.prices[store.id] ?? {};
    const storePromos = data.promos.promos[store.id] ?? [];
    const swapIndex = available ? cache.swapIndexes.get(store.id) : undefined;
    const promoIndex = available ? cache.promoIndexes.get(store.id) : undefined;
    const lines: ComparedLine[] = [];
    const missing: Array<{ barcode: string; name: string }> = [];
    let coverage = 0;
    let itemsSubtotal = 0;
    let regularSubtotal = 0;

    for (const item of basket) {
      const product = data.catalog.products[item.barcode];
      const name = product?.n || item.barcode;
      const unitValue = product?.q ?? null;
      const unitType = product?.u || null;
      const priceRow = storePrices[item.barcode];
      if (!priceRow) {
        missing.push({ barcode: item.barcode, name });
        const substitutes = available
          ? findStoreSubstitutes({
              missing: {
                barcode: item.barcode,
                name,
                manufacturer: product?.m ?? "",
                unitValue,
                unitType,
              },
              qty: item.qty,
              catalog: data.catalog.products,
              storePrices,
              storePromos,
              promoIndex,
            })
          : [];
        lines.push({
          barcode: item.barcode,
          name,
          qty: item.qty,
          found: false,
          regularUnit: null,
          regularTotal: null,
          payableUnit: null,
          payableTotal: null,
          promoDescription: null,
          promoEnd: null,
          clubPromoDescription: null,
          unitPrice: null,
          unitPriceLabel: null,
          unitPriceText: null,
          unitValue,
          unitType,
          substitutes,
          swapCandidate: null,
          priceDelta: null,
        });
        continue;
      }
      coverage += 1;
      const regularUnit = priceRow[0];
      const matchingPromos = (promoIndex?.get(item.barcode) ?? []).map(toPromoRule);
      const priced = priceLine(regularUnit, item.qty, matchingPromos);
      itemsSubtotal += priced.payableTotal;
      regularSubtotal += priced.regularTotal;
      const unit = computeUnitPrice({
        price: priced.payableUnit,
        unitValue,
        unitType,
      });
      const swapCandidate = available
        ? findCheaperEquivalent({
            original: {
              barcode: item.barcode,
              name,
              manufacturer: product?.m ?? "",
              unitValue,
              unitType,
            },
            qty: item.qty,
            originalPayableUnit: priced.payableUnit,
            originalPayableTotal: priced.payableTotal,
            catalog: data.catalog.products,
            storePrices,
            storePromos,
            index: swapIndex,
            promoIndex,
          })
        : null;
      lines.push({
        barcode: item.barcode,
        name,
        qty: item.qty,
        found: true,
        regularUnit,
        regularTotal: priced.regularTotal,
        payableUnit: priced.payableUnit,
        payableTotal: priced.payableTotal,
        promoDescription: priced.promo?.description ?? null,
        promoEnd: priced.promo?.end ?? null,
        clubPromoDescription: priced.clubPromo?.description ?? null,
        unitPrice: unit?.amount ?? null,
        unitPriceLabel: unit?.label ?? null,
        unitPriceText: unit?.text ?? null,
        unitValue,
        unitType,
        substitutes: [],
        swapCandidate,
        priceDelta: null,
      });
    }

    itemsSubtotal = roundMoney(itemsSubtotal);
    regularSubtotal = roundMoney(regularSubtotal);
    const promoSavings = roundMoney(Math.max(0, regularSubtotal - itemsSubtotal));
    const fee = store.deliveryFee;
    const total =
      available && coverage > 0 && fee != null
        ? roundMoney(itemsSubtotal + fee)
        : available && coverage > 0
          ? itemsSubtotal
          : null;
    const belowMinOrder = isBelowMinOrder(store.minOrder, itemsSubtotal);

    return {
      storeId: store.id,
      nameHe: store.nameHe,
      coverage,
      basketSize,
      fullCoverage: basketSize > 0 && coverage === basketSize,
      itemsSubtotal,
      regularSubtotal,
      promoSavings,
      deliveryFee: fee,
      deliveryFeeStatus: store.deliveryFeeStatus,
      minOrder: store.minOrder,
      minOrderStatus: store.minOrderStatus,
      belowMinOrder,
      total: fee == null && available ? itemsSubtotal : total,
      savingsVsHighestComplete: null,
      cheapestComplete: false,
      missing,
      lines,
      sourceNote: store.sourceNote,
      available,
      priceHistory: {
        basketDelta: null,
        sinceDate: null,
        sinceLabel: null,
        snapshotCount: 0,
        matchedItemCount: 0,
        previousDate: null,
      },
    };
  });

  const snapshots = loadPriceSnapshots();
  const storesWithHistory = attachPriceHistoryToStores(stores, basket, snapshots);

  refreshCompleteBadges(storesWithHistory);

  storesWithHistory.sort((a, b) => {
    if (a.available !== b.available) return a.available ? -1 : 1;
    if (a.fullCoverage !== b.fullCoverage) return a.fullCoverage ? -1 : 1;
    if (a.coverage !== b.coverage) return b.coverage - a.coverage;
    const aFeeKnown = a.deliveryFee != null ? 1 : 0;
    const bFeeKnown = b.deliveryFee != null ? 1 : 0;
    if (aFeeKnown !== bFeeKnown) return bFeeKnown - aFeeKnown;
    const at = a.total ?? Number.POSITIVE_INFINITY;
    const bt = b.total ?? Number.POSITIVE_INFINITY;
    return at - bt;
  });

  return {
    updatedAt: data.status.syncedAt || data.catalog.updatedAt,
    snapshotCount: snapshots.length,
    stores: storesWithHistory,
  };
}
