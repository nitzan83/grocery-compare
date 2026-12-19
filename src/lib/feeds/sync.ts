import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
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
import type { CompactProduct, CompactPromo } from "../catalog-types";
import type { PriceItem, Promotion, RemoteFile, StoreSyncStatus } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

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

async function syncStore(store: StoreDefinition): Promise<StorePayload> {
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

function chooseSampleBasket(
  products: Record<string, CompactProduct>,
  prices: Record<string, Record<string, [number, number | null]>>,
): Array<{ barcode: string; qty: number }> {
  const storeIds = Object.keys(prices);
  const scored = Object.keys(products)
    .filter((barcode) => !barcode.startsWith("plu:"))
    .map((barcode) => {
      const coverage = storeIds.filter((id) => prices[id]?.[barcode]).length;
      return { barcode, coverage, name: products[barcode]?.n ?? "" };
    })
    .filter((row) => row.coverage >= Math.min(2, storeIds.length) && row.name)
    .sort((a, b) => b.coverage - a.coverage || a.name.localeCompare(b.name, "he"));

  const keywords = ["חלב", "לחם", "ביצ", "קוטג", "במבה", "שוקולד", "קפה", "אורז", "פסטה", "שמן", "סוכר", "מים"];
  const picked: Array<{ barcode: string; qty: number }> = [];
  const used = new Set<string>();
  for (const keyword of keywords) {
    const hit = scored.find((row) => !used.has(row.barcode) && row.name.includes(keyword));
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

export async function runSync(): Promise<StoreSyncStatus[]> {
  mkdirSync(DATA_DIR, { recursive: true });
  const syncedAt = new Date().toISOString();
  const statuses: StoreSyncStatus[] = [];
  const products: Record<string, CompactProduct> = {};
  const prices: Record<string, Record<string, [number, number | null]>> = {};
  const promos: Record<string, CompactPromo[]> = {};

  for (const store of STORES) {
    console.log(`Syncing ${store.id}...`);
    try {
      const payload = await syncStore(store);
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
  writeGzipJson(path.join(DATA_DIR, "catalog.json.gz"), { updatedAt: syncedAt, products });
  writeGzipJson(path.join(DATA_DIR, "prices.json.gz"), { updatedAt: syncedAt, prices });
  writeGzipJson(path.join(DATA_DIR, "promos.json.gz"), { updatedAt: syncedAt, promos });
  writeFileSync(
    path.join(DATA_DIR, "sample-basket.json"),
    JSON.stringify({ updatedAt: syncedAt, items: sample }, null, 2),
  );
  writeFileSync(
    path.join(DATA_DIR, "sync-status.json"),
    JSON.stringify({ syncedAt, stores: statuses }, null, 2),
  );
  return statuses;
}
