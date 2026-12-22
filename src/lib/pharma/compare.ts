import { loadDataset } from "../dataset";
import { priceLine, type PromoRule } from "../pricing";
import { getStore } from "../stores";
import { computeUnitPrice } from "../unit-price";
import { roundMoney } from "../units";
import type { CompactPromo } from "../catalog-types";
import { loadPharmaDataset } from "./catalog";
import { pharmaDeliveryFee } from "./delivery";
import {
  PHARMA_STORES,
  SHUFERSAL_BENCHMARK,
  type PharmaChannel,
  type PharmaStoreDefinition,
} from "./stores";

export type PharmaBasketItemInput = { barcode: string; qty: number };

export type PharmaComparedLine = {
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
};

export type PharmaStoreComparison = {
  storeId: string;
  nameHe: string;
  channel: PharmaChannel;
  badgeHe: string;
  coverage: number;
  basketSize: number;
  fullCoverage: boolean;
  itemsSubtotal: number;
  regularSubtotal: number;
  promoSavings: number;
  deliveryFee: number | null;
  deliveryFeeStatus: "verified" | "estimated" | "unverified";
  minOrder: number | null;
  minOrderStatus: "verified" | "estimated" | "unverified";
  belowMinOrder: boolean;
  total: number | null;
  savingsVsHighestComplete: number | null;
  cheapestComplete: boolean;
  missing: Array<{ barcode: string; name: string }>;
  lines: PharmaComparedLine[];
  sourceNote: string;
  available: boolean;
  updatedAt: string;
  searchUrl: string;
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

function indexPromos(promos: CompactPromo[]): Map<string, CompactPromo[]> {
  const index = new Map<string, CompactPromo[]>();
  for (const promo of promos) {
    for (const barcode of promo.items) {
      const list = index.get(barcode) ?? [];
      list.push(promo);
      index.set(barcode, list);
    }
  }
  return index;
}

function compareStore(options: {
  store: PharmaStoreDefinition;
  basket: Array<{ barcode: string; qty: number }>;
  products: Record<string, { n: string; q: number | null; u: string }>;
  storePrices: Record<string, [number, number | null]>;
  storePromos: CompactPromo[];
  available: boolean;
  updatedAt: string;
  groceryShufersalFee: number | null;
}): PharmaStoreComparison {
  const { store, basket, products, storePrices, storePromos, available, updatedAt } = options;
  const promoIndex = indexPromos(storePromos);
  const lines: PharmaComparedLine[] = [];
  const missing: Array<{ barcode: string; name: string }> = [];
  let coverage = 0;
  let itemsSubtotal = 0;
  let regularSubtotal = 0;

  for (const item of basket) {
    const product = products[item.barcode];
    const name = product?.n || item.barcode;
    const unitValue = product?.q ?? null;
    const unitType = product?.u || null;
    const priceRow = storePrices[item.barcode];
    if (!priceRow) {
      missing.push({ barcode: item.barcode, name });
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
      });
      continue;
    }
    coverage += 1;
    const regularUnit = priceRow[0];
    const matchingPromos = (promoIndex.get(item.barcode) ?? []).map(toPromoRule);
    const priced = priceLine(regularUnit, item.qty, matchingPromos);
    itemsSubtotal += priced.payableTotal;
    regularSubtotal += priced.regularTotal;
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
    });
  }

  itemsSubtotal = roundMoney(itemsSubtotal);
  regularSubtotal = roundMoney(regularSubtotal);
  const promoSavings = roundMoney(Math.max(0, regularSubtotal - itemsSubtotal));
  const fee = pharmaDeliveryFee(store.id, itemsSubtotal, options.groceryShufersalFee);
  const total =
    available && coverage > 0 && fee != null ? roundMoney(itemsSubtotal + fee) : available && coverage > 0 ? itemsSubtotal : null;

  return {
    storeId: store.id,
    nameHe: store.nameHe,
    channel: store.channel,
    badgeHe: store.badgeHe,
    coverage,
    basketSize: basket.length,
    fullCoverage: basket.length > 0 && coverage === basket.length,
    itemsSubtotal,
    regularSubtotal,
    promoSavings,
    deliveryFee: fee,
    deliveryFeeStatus: store.id === "shufersal" ? "estimated" : "verified",
    minOrder: store.channel === "online" ? 0 : null,
    minOrderStatus: "verified",
    belowMinOrder: false,
    total,
    savingsVsHighestComplete: null,
    cheapestComplete: false,
    missing,
    lines,
    sourceNote: store.sourceNote,
    available,
    updatedAt,
    searchUrl: store.searchUrl,
  };
}

function rankChannel(stores: PharmaStoreComparison[]): PharmaStoreComparison[] {
  const comparable = stores.filter(
    (store) => store.available && store.fullCoverage && store.total != null,
  );
  const highest = comparable.reduce((max, store) => Math.max(max, store.total ?? 0), 0);
  const cheapestTotal = comparable.reduce(
    (min, store) => Math.min(min, store.total ?? Number.POSITIVE_INFINITY),
    Number.POSITIVE_INFINITY,
  );
  for (const store of stores) {
    if (store.fullCoverage && store.total != null && comparable.length > 0) {
      store.savingsVsHighestComplete = roundMoney(highest - store.total);
      store.cheapestComplete = store.total === cheapestTotal;
    } else {
      store.savingsVsHighestComplete = null;
      store.cheapestComplete = false;
    }
  }
  return [...stores].sort((a, b) => {
    if (a.available !== b.available) return a.available ? -1 : 1;
    if (a.fullCoverage !== b.fullCoverage) return a.fullCoverage ? -1 : 1;
    if (a.coverage !== b.coverage) return b.coverage - a.coverage;
    const at = a.total ?? Number.POSITIVE_INFINITY;
    const bt = b.total ?? Number.POSITIVE_INFINITY;
    return at - bt;
  });
}

export function comparePharmaBasket(
  items: PharmaBasketItemInput[],
  options: { includeBenchmark?: boolean } = {},
): {
  updatedAt: string;
  stores: PharmaStoreComparison[];
  online: PharmaStoreComparison[];
  instore: PharmaStoreComparison[];
} {
  const data = loadPharmaDataset();
  const grocery = loadDataset();
  const basket = items
    .map((item) => ({ barcode: item.barcode, qty: Math.max(1, Math.floor(item.qty) || 1) }))
    .filter((item) => item.barcode);

  const products: Record<string, { n: string; q: number | null; u: string }> = {};
  for (const [barcode, product] of Object.entries(data.catalog.products)) {
    products[barcode] = { n: product.n, q: product.q, u: product.u };
  }
  for (const item of basket) {
    if (!products[item.barcode] && grocery.catalog.products[item.barcode]) {
      const product = grocery.catalog.products[item.barcode];
      products[item.barcode] = { n: product.n, q: product.q, u: product.u };
    }
  }

  const groceryFee = getStore("shufersal")?.deliveryFee ?? null;

  const pharmaStores = PHARMA_STORES.map((store) => {
    const status = data.status.stores.find((row) => row.storeId === store.id);
    const meta = data.catalog.stores.find((row) => row.id === store.id);
    const available = Boolean(status?.ok && data.catalog.prices[store.id]);
    return compareStore({
      store,
      basket,
      products,
      storePrices: data.catalog.prices[store.id] ?? {},
      storePromos: data.catalog.promos[store.id] ?? [],
      available,
      updatedAt: meta?.updatedAt || status?.updatedAt || data.catalog.updatedAt,
      groceryShufersalFee: groceryFee,
    });
  });

  const online = pharmaStores.filter((store) => store.channel === "online");
  const instore = pharmaStores.filter((store) => store.channel === "in-store");

  if (options.includeBenchmark !== false) {
    const shufersalPrices = grocery.prices.prices.shufersal ?? {};
    const matchedPrices: Record<string, [number, number | null]> = {};
    for (const item of basket) {
      const row = shufersalPrices[item.barcode];
      if (row) matchedPrices[item.barcode] = row;
    }
    const status = grocery.status.stores.find((row) => row.storeId === "shufersal");
    online.push(
      compareStore({
        store: SHUFERSAL_BENCHMARK,
        basket,
        products,
        storePrices: matchedPrices,
        storePromos: grocery.promos.promos.shufersal ?? [],
        available: Boolean(status?.ok && grocery.prices.prices.shufersal),
        updatedAt: grocery.status.syncedAt || grocery.catalog.updatedAt,
        groceryShufersalFee: groceryFee,
      }),
    );
  }

  const rankedOnline = rankChannel(online);
  const rankedInstore = rankChannel(instore);
  return {
    updatedAt: data.status.syncedAt || data.catalog.updatedAt,
    stores: [...rankedOnline, ...rankedInstore],
    online: rankedOnline,
    instore: rankedInstore,
  };
}
