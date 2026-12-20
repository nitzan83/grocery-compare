import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import path from "node:path";
import { STORES, type StoreDefinition } from "../stores";
import { matchKey } from "../matching";
import { decodeFeedBuffer } from "./decode";
import { fetchBuffer, HttpError } from "./http";
import { parsePriceXml, parsePromoXml } from "./xml";
import { pickPreferredStoreFile } from "./select";
import { listShufersalFiles } from "./shufersal";
import {
  downloadCerberusFile,
  listCerberusFiles,
  loginCerberus,
  type CerberusSession,
} from "./cerberus";
import { listLaibFiles } from "./laib";
import { listCarrefourFiles } from "./carrefour";
import { listWoltFiles } from "./wolt";
import { listHaziFiles } from "./hazi";
import { findLocalFeedFiles, loadLocalPriceAndPromo } from "./local";
import type {
  CatalogFile,
  CompactProduct,
  CompactPromo,
  PromosFile,
  StorePricesFile,
} from "../catalog-types";
import type { PriceItem, Promotion, RemoteFile, StoreSyncStatus, SyncStatusFile } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

export type SyncOptions = {
  localFeedsDir?: string | null;
  dataDir?: string;
};

type StorePayload = {
  store: StoreDefinition;
  branchId: string | null;
  items: PriceItem[];
  promotions: Promotion[];
  priceFile: string | null;
  promoFile: string | null;
};

function errorInfo(error: unknown): { message: string; status: number | null } {
  if (error instanceof HttpError) return { message: error.message, status: error.status };
  if (error instanceof Error) return { message: error.message, status: null };
  return { message: String(error), status: null };
}

async function downloadRemote(file: RemoteFile, session?: CerberusSession): Promise<Buffer> {
  if (session) return downloadCerberusFile(session, file);
  const { buffer } = await fetchBuffer(file.url, { timeoutMs: 60000 });
  return buffer;
}

async function loadPriceAndPromo(
  priceFile: RemoteFile | null,
  promoFile: RemoteFile | null,
  session?: CerberusSession,
): Promise<{ items: PriceItem[]; promotions: Promotion[]; branchId: string | null }> {
  if (!priceFile) {
    return { items: [], promotions: [], branchId: null };
  }
  const priceXml = decodeFeedBuffer(await downloadRemote(priceFile, session));
  const parsed = parsePriceXml(priceXml);
  let promotions: Promotion[] = [];
  if (promoFile) {
    try {
      const promoXml = decodeFeedBuffer(await downloadRemote(promoFile, session));
      promotions = parsePromoXml(promoXml).promotions;
    } catch (error) {
      console.warn(`Promo parse skipped for ${promoFile.name}: ${errorInfo(error).message}`);
    }
  }
  return {
    items: parsed.items,
    promotions,
    branchId: priceFile.storeId ?? parsed.storeId ?? null,
  };
}

async function syncShufersal(store: StoreDefinition): Promise<StorePayload> {
  const branch = store.branchIds[0];
  const [priceFiles, promoFiles] = await Promise.all([
    listShufersalFiles(branch, "pricefull"),
    listShufersalFiles(branch, "promofull"),
  ]);
  const priceFile = pickPreferredStoreFile(priceFiles, "pricefull", store.branchIds);
  const promoFile = pickPreferredStoreFile(promoFiles, "promofull", store.branchIds);
  if (!priceFile) throw new Error(`No Shufersal PriceFull for branch ${branch}`);
  const loaded = await loadPriceAndPromo(priceFile, promoFile);
  return {
    store,
    branchId: loaded.branchId ?? branch,
    items: loaded.items,
    promotions: loaded.promotions,
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
  };
}

async function syncCerberus(store: StoreDefinition): Promise<StorePayload> {
  if (!store.cerberusUser) throw new Error("Missing Cerberus username");
  const session = await loginCerberus(store.cerberusUser);
  const { files, lockedCount } = await listCerberusFiles(session);
  const preferred = store.branchIds;
  const priceFile = preferred.length
    ? pickPreferredStoreFile(files, "pricefull", preferred)
    : pickPreferredStoreFile(files, "pricefull", []);
  if (!priceFile) {
    const lockedHint =
      lockedCount > 0
        ? `PriceFull unavailable; ${lockedCount} locked files skipped`
        : "No unlocked PriceFull found";
    throw new Error(
      store.id === "tiv-taam"
        ? `${lockedHint}. Incremental Price files may be unlocked, but a complete online catalog cannot be reconstructed without an unlocked PriceFull.`
        : lockedHint,
    );
  }
  if (preferred.length > 0 && !preferred.some((id) => priceFile.storeId === id || priceFile.storeId?.replace(/^0+/, "") === id.replace(/^0+/, ""))) {
    throw new Error(
      `No unlocked PriceFull for preferred branches ${preferred.join(", ")}; latest unlocked is ${priceFile.name}`,
    );
  }
  const promoFile = pickPreferredStoreFile(
    files,
    "promofull",
    priceFile.storeId ? [priceFile.storeId] : preferred,
  );
  const loaded = await loadPriceAndPromo(priceFile, promoFile, session);
  return {
    store,
    branchId: loaded.branchId ?? priceFile.storeId,
    items: loaded.items,
    promotions: loaded.promotions,
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
  };
}

async function syncLaib(store: StoreDefinition): Promise<StorePayload> {
  if (!store.chainId) throw new Error("Missing chain id");
  const files = await listLaibFiles(store.chainId);
  const priceFile = pickPreferredStoreFile(files, "pricefull", store.branchIds);
  const promoFile = pickPreferredStoreFile(files, "promofull", store.branchIds);
  if (!priceFile) throw new Error(`No Laib PriceFull for branches ${store.branchIds.join(",")}`);
  const loaded = await loadPriceAndPromo(priceFile, promoFile);
  return {
    store,
    branchId: loaded.branchId ?? priceFile.storeId,
    items: loaded.items,
    promotions: loaded.promotions,
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
  };
}

async function syncCarrefour(store: StoreDefinition): Promise<StorePayload> {
  const files = await listCarrefourFiles();
  const priceFile = pickPreferredStoreFile(files, "pricefull", store.branchIds);
  const promoFile = pickPreferredStoreFile(files, "promofull", store.branchIds);
  if (!priceFile) throw new Error("No Carrefour PriceFull for branch 471");
  const loaded = await loadPriceAndPromo(priceFile, promoFile);
  return {
    store,
    branchId: loaded.branchId ?? priceFile.storeId,
    items: loaded.items,
    promotions: loaded.promotions,
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
  };
}

async function syncWolt(store: StoreDefinition): Promise<StorePayload> {
  const files = await listWoltFiles();
  for (const branch of store.branchIds) {
    const priceFile = pickPreferredStoreFile(files, "pricefull", [branch]);
    if (!priceFile) continue;
    const promoFile = pickPreferredStoreFile(files, "promofull", [branch]);
    const loaded = await loadPriceAndPromo(priceFile, promoFile);
    if (loaded.items.length === 0) {
      console.warn(`Wolt branch ${branch} PriceFull is empty; trying next dark store`);
      continue;
    }
    return {
      store,
      branchId: loaded.branchId ?? branch,
      items: loaded.items,
      promotions: loaded.promotions,
      priceFile: priceFile.name,
      promoFile: promoFile?.name ?? null,
    };
  }
  throw new Error("No active Wolt Market PriceFull with items");
}

function syncLocalStore(store: StoreDefinition, localFeedsDir: string): StorePayload | null {
  const files = findLocalFeedFiles(localFeedsDir, store);
  if (!files) return null;
  const loaded = loadLocalPriceAndPromo(files);
  return {
    store,
    branchId: loaded.branchId,
    items: loaded.items,
    promotions: loaded.promotions,
    priceFile: files.priceFile,
    promoFile: files.promoFile,
  };
}

async function syncHazi(store: StoreDefinition): Promise<StorePayload> {
  const files = await listHaziFiles();
  const online = files.filter((file) => file.kind === "pricefull");
  if (online.length === 0) {
    throw new Error("Hatzi Hinam Prices page had no PriceFull files");
  }
  const priceFile = pickPreferredStoreFile(files, "pricefull", store.branchIds);
  const promoFile = pickPreferredStoreFile(
    files,
    "promofull",
    priceFile?.storeId ? [priceFile.storeId] : [],
  );
  if (!priceFile) throw new Error("No Hatzi Hinam PriceFull selected");
  const loaded = await loadPriceAndPromo(priceFile, promoFile);
  if (loaded.items.length === 0) throw new Error("Hatzi Hinam PriceFull contained no items");
  return {
    store,
    branchId: loaded.branchId ?? priceFile.storeId,
    items: loaded.items,
    promotions: loaded.promotions,
    priceFile: priceFile.name,
    promoFile: promoFile?.name ?? null,
  };
}

async function syncStore(
  store: StoreDefinition,
  localFeedsDir?: string | null,
): Promise<StorePayload> {
  if (localFeedsDir) {
    const local = syncLocalStore(store, localFeedsDir);
    if (local) {
      console.log(`  using local feeds ${local.priceFile}${local.promoFile ? ` + ${local.promoFile}` : ""}`);
      return local;
    }
  }
  switch (store.feed) {
    case "shufersal":
      return syncShufersal(store);
    case "cerberus":
      return syncCerberus(store);
    case "laib":
      return syncLaib(store);
    case "carrefour":
      return syncCarrefour(store);
    case "wolt":
      return syncWolt(store);
    case "hazi":
      return syncHazi(store);
  }
}

function writeGzipJson(filePath: string, value: unknown) {
  const json = Buffer.from(JSON.stringify(value));
  writeFileSync(filePath, gzipSync(json, { level: 9 }));
}

function readGzipJson<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(gunzipSync(readFileSync(filePath)).toString("utf8")) as T;
  } catch {
    return null;
  }
}

function readJsonFile<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

type PreviousCatalog = {
  products: Record<string, CompactProduct>;
  prices: Record<string, Record<string, [number, number | null]>>;
  promos: Record<string, CompactPromo[]>;
  status: SyncStatusFile | null;
};

function loadPreviousCatalog(dataDir: string): PreviousCatalog {
  const catalog = readGzipJson<CatalogFile>(path.join(dataDir, "catalog.json.gz"));
  const prices = readGzipJson<StorePricesFile>(path.join(dataDir, "prices.json.gz"));
  const promos = readGzipJson<PromosFile>(path.join(dataDir, "promos.json.gz"));
  return {
    products: catalog?.products ?? {},
    prices: prices?.prices ?? {},
    promos: promos?.promos ?? {},
    status: readJsonFile<SyncStatusFile>(path.join(dataDir, "sync-status.json")),
  };
}

const SAMPLE_RULES: Array<{ include: RegExp; exclude?: RegExp; prefer?: RegExp }> = [
  {
    include: /חלב (מפוסטר|בקרטון)|חלב \d+%/,
    exclude: /מעדן|שוקו|אבק|משקה|יוגורט|דנונ|יופלה|מולר|חלבון/,
    prefer: /1\s*ל|1ל|קרטון/,
  },
  { include: /^לחם/, exclude: /פירור|גלוטן|לל"ג/, prefer: /אחיד|פרוס|מלא/ },
  { include: /ביצי משק|ביצים טריות/, exclude: /קינדר|אטריות|פסטה/ },
  { include: /קוטג/, exclude: /בקטנה|100 גרם/, prefer: /250/ },
  { include: /במבה/, exclude: /מתוקה|נוגט|מארז|יום הולדת|10\*/, prefer: /80/ },
  { include: /שוקולד פרה|שוקולד פסק|טבלת שוקולד/, exclude: /מעדן|מילקי|פודינג|מריר/ },
  { include: /קפה טורקי|קפה נמס|קפה שחור/, exclude: /משקה|יוגורט|אייס|חלב/ },
  { include: /^אורז/, exclude: /מעד|משקה|עלי גפן|פתית/, prefer: /1\s*ק|1ק/ },
  { include: /פסטה|ספגטי|מקרוני/, exclude: /ברוטב|מ\.חמה|גלוטן|לל"ג|ביצים/ },
  { include: /שמן קנולה|שמן חמניות|שמן זית/, exclude: /טונה|סרדין|לבנה|גריסיני/ },
];
const SERVICE_NAME = /משלוח|איסוף עצמי|דמי |פיקדון|שירות/;

export function chooseSampleBasket(
  products: Record<string, CompactProduct>,
  prices: Record<string, Record<string, [number, number | null]>>,
): Array<{ barcode: string; qty: number }> {
  const storeIds = Object.keys(prices);
  const minCoverage = Math.min(storeIds.length, Math.max(2, storeIds.length - 1));
  const scored = Object.keys(products)
    .filter((barcode) => !barcode.startsWith("plu:"))
    .map((barcode) => {
      const coverage = storeIds.filter((id) => prices[id]?.[barcode]).length;
      const unitPrices = storeIds
        .map((id) => prices[id]?.[barcode]?.[0])
        .filter((value): value is number => typeof value === "number");
      const avgPrice =
        unitPrices.length > 0
          ? unitPrices.reduce((sum, value) => sum + value, 0) / unitPrices.length
          : Number.POSITIVE_INFINITY;
      return { barcode, coverage, name: products[barcode]?.n ?? "", avgPrice };
    })
    .filter(
      (row) =>
        row.coverage >= minCoverage &&
        row.name &&
        !SERVICE_NAME.test(row.name) &&
        row.avgPrice > 0 &&
        row.avgPrice < 40,
    )
    .sort(
      (a, b) =>
        b.coverage - a.coverage ||
        a.avgPrice - b.avgPrice ||
        a.name.localeCompare(b.name, "he"),
    );

  const picked: Array<{ barcode: string; qty: number }> = [];
  const used = new Set<string>();
  for (const rule of SAMPLE_RULES) {
    const matches = scored.filter(
      (row) =>
        !used.has(row.barcode) &&
        rule.include.test(row.name) &&
        !(rule.exclude && rule.exclude.test(row.name)),
    );
    matches.sort((a, b) => {
      const aPrefer = rule.prefer && rule.prefer.test(a.name) ? 1 : 0;
      const bPrefer = rule.prefer && rule.prefer.test(b.name) ? 1 : 0;
      if (aPrefer !== bPrefer) return bPrefer - aPrefer;
      if (a.coverage !== b.coverage) return b.coverage - a.coverage;
      return a.avgPrice - b.avgPrice;
    });
    const hit = matches[0];
    if (hit) {
      picked.push({ barcode: hit.barcode, qty: 1 });
      used.add(hit.barcode);
    }
    if (picked.length >= 10) break;
  }
  for (const row of scored) {
    if (picked.length >= 10) break;
    if (used.has(row.barcode)) continue;
    picked.push({ barcode: row.barcode, qty: 1 });
    used.add(row.barcode);
  }
  return picked;
}

function keepPreviousStore(
  store: StoreDefinition,
  previous: PreviousCatalog,
  products: Record<string, CompactProduct>,
  prices: Record<string, Record<string, [number, number | null]>>,
  promos: Record<string, CompactPromo[]>,
  syncedAt: string,
  error: string,
  httpStatus: number | null,
): StoreSyncStatus | null {
  const previousPrices = previous.prices[store.id];
  const previousStatus = previous.status?.stores.find((row) => row.storeId === store.id);
  if (!previousPrices || Object.keys(previousPrices).length === 0 || !previousStatus?.ok) {
    return null;
  }
  prices[store.id] = previousPrices;
  promos[store.id] = previous.promos[store.id] ?? [];
  for (const barcode of Object.keys(previousPrices)) {
    if (!products[barcode] && previous.products[barcode]) {
      products[barcode] = previous.products[barcode];
    }
  }
  return {
    storeId: store.id,
    nameHe: store.nameHe,
    ok: true,
    branchId: previousStatus.branchId,
    itemCount: Object.keys(previousPrices).length,
    promoCount: (previous.promos[store.id] ?? []).length,
    priceFile: previousStatus.priceFile,
    promoFile: previousStatus.promoFile,
    error: `Live refresh failed; kept previous catalog. ${error}`,
    httpStatus,
    syncedAt: previousStatus.syncedAt || syncedAt,
  };
}

export async function runSync(options: SyncOptions = {}): Promise<StoreSyncStatus[]> {
  const dataDir = options.dataDir ?? DATA_DIR;
  mkdirSync(dataDir, { recursive: true });
  const previous = loadPreviousCatalog(dataDir);
  const syncedAt = new Date().toISOString();
  const statuses: StoreSyncStatus[] = [];
  const products: Record<string, CompactProduct> = {};
  const prices: Record<string, Record<string, [number, number | null]>> = {};
  const promos: Record<string, CompactPromo[]> = {};

  for (const store of STORES) {
    console.log(`Syncing ${store.id}...`);
    try {
      const payload = await syncStore(store, options.localFeedsDir);
      if (payload.items.length === 0) {
        throw new Error("Parsed PriceFull contained zero items");
      }
      const storePrices: Record<string, [number, number | null]> = {};
      for (const item of payload.items) {
        const key = matchKey(item.itemCode, store.id);
        if (!key) continue;
        storePrices[key] = [item.itemPrice, item.unitOfMeasurePrice];
        const existing = products[key];
        if (!existing || (!existing.n && item.itemName)) {
          products[key] = {
            n: item.itemName,
            m: item.manufacturer,
            q: item.quantity,
            u: item.unitQty || item.unitOfMeasure,
            w: item.weighted ? 1 : 0,
          };
        } else if (!existing.m && item.manufacturer) {
          existing.m = item.manufacturer;
        }
      }
      prices[store.id] = storePrices;
      promos[store.id] = payload.promotions.map((promo) => ({
        id: promo.promotionId,
        d: promo.description,
        min: promo.minQty,
        rate: promo.discountRate,
        price: promo.discountedPrice,
        club: promo.clubOnly,
        coupon: promo.isCoupon,
        start: promo.start,
        end: promo.end,
        minSpend: promo.minPurchaseAmount,
        items: [
          ...new Set(
            promo.items
              .map((item) => matchKey(item.itemCode, store.id))
              .filter((key): key is string => Boolean(key)),
          ),
        ],
      }));
      statuses.push({
        storeId: store.id,
        nameHe: store.nameHe,
        ok: true,
        branchId: payload.branchId,
        itemCount: Object.keys(storePrices).length,
        promoCount: payload.promotions.length,
        priceFile: payload.priceFile,
        promoFile: payload.promoFile,
        error: null,
        httpStatus: 200,
        syncedAt,
      });
      console.log(
        `  OK ${store.id}: ${Object.keys(storePrices).length} items, ${payload.promotions.length} promos, branch ${payload.branchId}`,
      );
    } catch (error) {
      const info = errorInfo(error);
      const kept = keepPreviousStore(
        store,
        previous,
        products,
        prices,
        promos,
        syncedAt,
        info.message,
        info.status,
      );
      if (kept) {
        statuses.push(kept);
        console.warn(`  KEEP ${store.id}: ${kept.error}`);
        continue;
      }
      statuses.push({
        storeId: store.id,
        nameHe: store.nameHe,
        ok: false,
        branchId: null,
        itemCount: 0,
        promoCount: 0,
        priceFile: null,
        promoFile: null,
        error: info.message,
        httpStatus: info.status,
        syncedAt,
      });
      console.error(`  FAIL ${store.id}: ${info.message}`);
    }
  }

  const sample = chooseSampleBasket(products, prices);
  writeGzipJson(path.join(dataDir, "catalog.json.gz"), { updatedAt: syncedAt, products });
  writeGzipJson(path.join(dataDir, "prices.json.gz"), { updatedAt: syncedAt, prices });
  writeGzipJson(path.join(dataDir, "promos.json.gz"), { updatedAt: syncedAt, promos });
  writeFileSync(
    path.join(dataDir, "sample-basket.json"),
    JSON.stringify({ updatedAt: syncedAt, items: sample }, null, 2),
  );
  writeFileSync(
    path.join(dataDir, "sync-status.json"),
    JSON.stringify({ syncedAt, stores: statuses }, null, 2),
  );
  return statuses;
}
