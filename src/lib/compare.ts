import { loadDataset } from "./dataset";
import { STORES, type StoreDefinition } from "./stores";
import { computeUnitPrice } from "./unit-price";
import { roundMoney } from "./units";
import { priceLine, type PromoRule } from "./pricing";
import type { CompactPromo } from "./catalog-types";
import { isBelowMinOrder } from "./min-order";
import { findStoreSubstitutes, type SubstituteCandidate } from "./substitutes";

export type BasketItemInput = { barcode: string; qty: number };

export type ComparedLine = {
  barcode: string;
  name: string;
  qty: number;
  found: boolean;
  regularUnit: number | null;
  payableUnit: number | null;
  payableTotal: number | null;
  promoDescription: string | null;
  clubPromoDescription: string | null;
  unitPrice: number | null;
  unitPriceLabel: string | null;
  unitPriceText: string | null;
  unitValue: number | null;
  unitType: string | null;
  substitutes: SubstituteCandidate[];
};

export type StoreComparison = {
  storeId: string;
  nameHe: string;
  coverage: number;
  basketSize: number;
  fullCoverage: boolean;
  itemsSubtotal: number;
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
  };
}

export function compareBasket(items: BasketItemInput[]): {
  updatedAt: string;
  stores: StoreComparison[];
} {
  const data = loadDataset();
  const basket = items
    .map((item) => ({ barcode: item.barcode, qty: Math.max(1, Math.floor(item.qty) || 1) }))
    .filter((item) => item.barcode);
  const basketSize = basket.length;

  const stores: StoreComparison[] = STORES.map((store) => {
    const status = data.status.stores.find((row) => row.storeId === store.id);
    const available = Boolean(status?.ok && data.prices.prices[store.id]);
    const storePrices = data.prices.prices[store.id] ?? {};
    const storePromos = data.promos.promos[store.id] ?? [];
    const lines: ComparedLine[] = [];
    const missing: Array<{ barcode: string; name: string }> = [];
    let coverage = 0;
    let itemsSubtotal = 0;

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
            })
          : [];
        lines.push({
          barcode: item.barcode,
          name,
          qty: item.qty,
          found: false,
          regularUnit: null,
          payableUnit: null,
          payableTotal: null,
          promoDescription: null,
          clubPromoDescription: null,
          unitPrice: null,
          unitPriceLabel: null,
          unitPriceText: null,
          unitValue,
          unitType,
          substitutes,
        });
        continue;
      }
      coverage += 1;
      const regularUnit = priceRow[0];
      const matchingPromos = storePromos
        .filter((promo) => promo.items.includes(item.barcode))
        .map(toPromoRule);
      const priced = priceLine(regularUnit, item.qty, matchingPromos);
      itemsSubtotal += priced.payableTotal;
      const unit = computeUnitPrice({
        price: priced.payableUnit,
        unitValue,
        unitType,
      });
      lines.push({
        barcode: item.barcode,
        name,
        qty: item.qty,
        found: true,
        regularUnit,
        payableUnit: priced.payableUnit,
        payableTotal: priced.payableTotal,
        promoDescription: priced.promo?.description ?? null,
        clubPromoDescription: priced.clubPromo?.description ?? null,
        unitPrice: unit?.amount ?? null,
        unitPriceLabel: unit?.label ?? null,
        unitPriceText: unit?.text ?? null,
        unitValue,
        unitType,
        substitutes: [],
      });
    }

    itemsSubtotal = roundMoney(itemsSubtotal);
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
    };
  });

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
    if (store.fullCoverage && store.total != null && comparable.length > 0 && store.deliveryFee != null) {
      store.savingsVsHighestComplete = roundMoney(highest - store.total);
      store.cheapestComplete = store.total === cheapestTotal;
    }
  }

  stores.sort((a, b) => {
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

  return { updatedAt: data.status.syncedAt || data.catalog.updatedAt, stores };
}
