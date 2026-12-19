import type { FeedFileKind } from "./types";
import { isLockedName } from "./decode";

const KIND_PREFIXES: Array<[string, FeedFileKind]> = [
  ["pricefull", "pricefull"],
  ["promofull", "promofull"],
  ["storesfull", "stores"],
  ["stores", "stores"],
  ["price", "price"],
  ["promo", "promo"],
];

export function classifyFileName(name: string): FeedFileKind | null {
  const base = name.split("/").pop() ?? name;
  const lower = base.toLowerCase();
  for (const [prefix, kind] of KIND_PREFIXES) {
    if (lower.startsWith(prefix)) return kind;
  }
  return null;
}

export function parseStoreIdFromName(name: string): string | null {
  const base = (name.split("/").pop() ?? name).replace(/\.locked$/i, "");
  const stem = base.replace(/\.(gz|xml|zip)$/i, "");
  const parts = stem.split("-");
  // 5-segment: TypeChain-Sub-Store-YYYYMMDD-HHMMSS
  if (parts.length >= 5 && /^\d{8}$/.test(parts[parts.length - 2] ?? "")) {
    return parts[parts.length - 3] ?? null;
  }
  // 3-segment: TypeChain-Store-YYYYMMDDHHMM
  if (parts.length >= 3) {
    return parts[1] ?? null;
  }
  return null;
}

export function parsePublishedAt(name: string): string | null {
  const match = name.match(/(20\d{6})(?:-?(\d{4,6}))?/);
  if (!match) return null;
  return match[2] ? `${match[1]}${match[2]}` : match[1];
}

export function isUsableFeedFile(name: string): boolean {
  return !isLockedName(name) && classifyFileName(name) !== null;
}

export function sameStoreId(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.replace(/^0+/, "") === b.replace(/^0+/, "") || a === b;
}
