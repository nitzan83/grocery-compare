import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { CompactProduct, CompactPromo } from "../catalog-types";
import { PHARMA_STORES, type PharmaChannel } from "./stores";

const DATA_DIR = path.join(process.cwd(), "data");

export type PharmaStoreMeta = {
  id: string;
  nameHe: string;
  channel: PharmaChannel;
  chainId: string;
  branchId: string;
  branchName?: string;
  searchUrl: string;
  sourceNote: string;
  updatedAt: string;
  itemCount?: number;
  promoCount?: number;
  priceFile?: string | null;
  promoFile?: string | null;
  source?: string | null;
};

export type PharmaCatalogFile = {
  updatedAt: string;
  products: Record<string, CompactProduct>;
  prices: Record<string, Record<string, [number, number | null]>>;
  promos: Record<string, CompactPromo[]>;
  stores: PharmaStoreMeta[];
  sample: Array<{ barcode: string; qty: number }>;
};

export type PharmaSyncStatusFile = {
  syncedAt: string;
  stores: Array<{
    storeId: string;
    nameHe: string;
    ok: boolean;
    branchId: string | null;
    itemCount: number;
    promoCount: number;
    priceFile: string | null;
    promoFile: string | null;
    source: string | null;
    error: string | null;
    httpStatus: number | null;
    updatedAt: string;
    syncedAt: string;
  }>;
};

export type PharmaDataset = {
  catalog: PharmaCatalogFile;
  status: PharmaSyncStatusFile;
};

let cached: PharmaDataset | null = null;

function emptyCatalog(): PharmaCatalogFile {
  return {
    updatedAt: "",
    products: {},
    prices: {},
    promos: {},
    stores: PHARMA_STORES.map((store) => ({
      ...store,
      updatedAt: "",
    })),
    sample: [],
  };
}

function emptyStatus(): PharmaSyncStatusFile {
  return {
    syncedAt: "",
    stores: PHARMA_STORES.map((store) => ({
      storeId: store.id,
      nameHe: store.nameHe,
      ok: false,
      branchId: null,
      itemCount: 0,
      promoCount: 0,
      priceFile: null,
      promoFile: null,
      source: null,
      error: "No pharma sync has been run yet",
      httpStatus: null,
      updatedAt: "",
      syncedAt: "",
    })),
  };
}

function readJson<T>(fileName: string, fallback: T): T {
  const filePath = path.join(DATA_DIR, fileName);
  if (!existsSync(filePath)) return fallback;
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}

export function loadPharmaDataset(): PharmaDataset {
  if (cached) return cached;
  cached = {
    catalog: readJson("pharma-catalog.json", emptyCatalog()),
    status: readJson("pharma-sync-status.json", emptyStatus()),
  };
  return cached;
}

export function clearPharmaDatasetCache() {
  cached = null;
}

export function pharmaPriceForBarcode(
  storeId: string,
  barcode: string,
): [number, number | null] | null {
  const data = loadPharmaDataset();
  return data.catalog.prices[storeId]?.[barcode] ?? null;
}

/** Exact barcode/GTIN lookup across Super-Pharm, Be and Good Pharm. */
export function matchPharmaBarcode(barcode: string): {
  barcode: string;
  stores: string[];
} {
  const data = loadPharmaDataset();
  const stores = PHARMA_STORES.map((store) => store.id).filter(
    (storeId) => data.catalog.prices[storeId]?.[barcode],
  );
  return { barcode, stores };
}
