import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { StoreDefinition } from "../stores";
import { decodeFeedBuffer } from "./decode";
import { sameStoreId } from "./filename";
import type { PriceItem, Promotion } from "./types";
import { parsePriceXml, parsePromoXml } from "./xml";

export type LocalFeedFiles = {
  branchId: string;
  pricePath: string;
  promoPath: string | null;
  priceFile: string;
  promoFile: string | null;
};

export function localPriceFileName(storeId: string, branchId: string): string {
  return `${storeId}-${branchId}-pricefull.xml.gz`;
}

export function localPromoFileName(storeId: string, branchId: string): string {
  return `${storeId}-${branchId}-promofull.xml.gz`;
}

function existingFile(dir: string, name: string): string | null {
  const filePath = path.join(dir, name);
  return existsSync(filePath) ? filePath : null;
}

function filesForBranch(dir: string, storeId: string, branchId: string): LocalFeedFiles | null {
  const priceFile = localPriceFileName(storeId, branchId);
  const pricePath = existingFile(dir, priceFile);
  if (!pricePath) return null;
  const promoFile = localPromoFileName(storeId, branchId);
  const promoPath = existingFile(dir, promoFile);
  return {
    branchId,
    pricePath,
    promoPath,
    priceFile,
    promoFile: promoPath ? promoFile : null,
  };
}

function paddedBranchIds(branchId: string): string[] {
  const stripped = branchId.replace(/^0+/, "") || "0";
  return [...new Set([branchId, stripped, stripped.padStart(3, "0")])];
}

export function findLocalFeedFiles(dir: string, store: StoreDefinition): LocalFeedFiles | null {
  if (!dir || !existsSync(dir)) return null;

  const preferred = store.branchIds.flatMap(paddedBranchIds);
  for (const branchId of preferred) {
    const hit = filesForBranch(dir, store.id, branchId);
    if (hit) {
      const canonical =
        store.branchIds.find((id) => sameStoreId(id, hit.branchId)) ?? hit.branchId;
      return { ...hit, branchId: canonical };
    }
  }

  const names = readdirSync(dir);
  const pattern = new RegExp(`^${store.id}-([^-]+)-pricefull\\.xml\\.gz$`, "i");
  for (const name of names) {
    const match = name.match(pattern);
    if (!match?.[1]) continue;
    const branchId = match[1];
    if (
      store.branchIds.length > 0 &&
      !store.branchIds.some((id) => sameStoreId(id, branchId))
    ) {
      continue;
    }
    const hit = filesForBranch(dir, store.id, branchId);
    if (hit) return hit;
  }
  return null;
}

export function loadLocalPriceAndPromo(files: LocalFeedFiles): {
  items: PriceItem[];
  promotions: Promotion[];
  branchId: string;
} {
  const parsed = parsePriceXml(decodeFeedBuffer(readFileSync(files.pricePath)));
  let promotions: Promotion[] = [];
  if (files.promoPath) {
    promotions = parsePromoXml(decodeFeedBuffer(readFileSync(files.promoPath))).promotions;
  }
  return {
    items: parsed.items,
    promotions,
    branchId: files.branchId,
  };
}

export function parseSyncArgs(argv: string[]): { localFeedsDir: string | null } {
  let localFeedsDir: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--local-feeds") {
      const value = argv[i + 1];
      if (!value || value.startsWith("-")) {
        throw new Error("Missing directory after --local-feeds");
      }
      localFeedsDir = value;
      i += 1;
    } else if (arg.startsWith("--local-feeds=")) {
      localFeedsDir = arg.slice("--local-feeds=".length) || null;
    }
  }
  return { localFeedsDir };
}
