import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import type {
  CatalogFile,
  PromosFile,
  SampleBasketFile,
  StorePricesFile,
} from "./catalog-types";
import type { SyncStatusFile } from "./feeds/types";
import { STORES } from "./stores";

const DATA_DIR = path.join(process.cwd(), "data");

export type Dataset = {
  catalog: CatalogFile;
  prices: StorePricesFile;
  promos: PromosFile;
  status: SyncStatusFile;
  sample: SampleBasketFile;
};

let cached: Dataset | null = null;

function readGzipJson<T>(fileName: string, fallback: T): T {
  const filePath = path.join(DATA_DIR, fileName);
  if (!existsSync(filePath)) return fallback;
  const raw = gunzipSync(readFileSync(filePath)).toString("utf8");
  return JSON.parse(raw) as T;
}

function readJson<T>(fileName: string, fallback: T): T {
  const filePath = path.join(DATA_DIR, fileName);
  if (!existsSync(filePath)) return fallback;
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}

export function loadDataset(): Dataset {
  if (cached) return cached;
  const emptyStatus: SyncStatusFile = {
    syncedAt: "",
    stores: STORES.map((store) => ({
      storeId: store.id,
      nameHe: store.nameHe,
      ok: false,
      branchId: null,
      itemCount: 0,
      promoCount: 0,
      priceFile: null,
      promoFile: null,
      error: "No sync has been run yet",
      httpStatus: null,
      syncedAt: "",
    })),
  };
  cached = {
    catalog: readGzipJson("catalog.json.gz", { updatedAt: "", products: {} }),
    prices: readGzipJson("prices.json.gz", { updatedAt: "", prices: {} }),
    promos: readGzipJson("promos.json.gz", { updatedAt: "", promos: {} }),
    status: readJson("sync-status.json", emptyStatus),
    sample: readJson("sample-basket.json", { updatedAt: "", items: [] }),
  };
  return cached;
}

export function clearDatasetCache() {
  cached = null;
}
