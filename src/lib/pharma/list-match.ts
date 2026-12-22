import { parseShoppingList, type ParsedListLine } from "../list-parser";
import { digitsOnly, isSearchableBarcode, stripLeadingZeros } from "../matching";
import { productImageUrls } from "../product-image";
import { parseHebrewUnit } from "../units";
import {
  normalizeHebrewSearch,
  tokenizeHebrewSearch,
  type ListMatchItem,
  type ListMatchProduct,
  type ListMatchStatus,
} from "../list-match";
import { loadPharmaDataset } from "./catalog";
import { PHARMA_STORES } from "./stores";

const MAX_ALTERNATIVES = 4;
const MIN_SCORE = 18;

type IndexedProduct = ListMatchProduct & {
  nameNorm: string;
  manufacturerNorm: string;
  nameTokens: Set<string>;
  manufacturerTokens: Set<string>;
};

let cachedIndex: IndexedProduct[] | null = null;

function priceStats(barcode: string): { chainCount: number; lowestPrice: number | null } {
  const data = loadPharmaDataset();
  let chainCount = 0;
  let lowest: number | null = null;
  for (const store of PHARMA_STORES) {
    const row = data.catalog.prices[store.id]?.[barcode];
    if (!row) continue;
    chainCount += 1;
    lowest = lowest == null ? row[0] : Math.min(lowest, row[0]);
  }
  return { chainCount, lowestPrice: lowest };
}

function toMatchProduct(barcode: string): ListMatchProduct | null {
  const data = loadPharmaDataset();
  const product = data.catalog.products[barcode];
  if (!product) return null;
  const stats = priceStats(barcode);
  const unit = parseHebrewUnit(product.u, product.q);
  return {
    barcode,
    name: product.n || barcode,
    manufacturer: product.m || "",
    unitDisplay: unit.display,
    chainCount: stats.chainCount,
    lowestPrice: stats.lowestPrice,
    thumbnail: productImageUrls(barcode)[0] ?? null,
  };
}

function buildIndex(): IndexedProduct[] {
  if (cachedIndex) return cachedIndex;
  const data = loadPharmaDataset();
  const index: IndexedProduct[] = [];
  for (const barcode of Object.keys(data.catalog.products)) {
    const product = toMatchProduct(barcode);
    if (!product) continue;
    index.push({
      ...product,
      nameNorm: normalizeHebrewSearch(product.name),
      manufacturerNorm: normalizeHebrewSearch(product.manufacturer),
      nameTokens: new Set(tokenizeHebrewSearch(product.name)),
      manufacturerTokens: new Set(tokenizeHebrewSearch(product.manufacturer)),
    });
  }
  cachedIndex = index;
  return index;
}

export function clearPharmaListMatchCache() {
  cachedIndex = null;
}

function fieldHasToken(token: string, tokens: Set<string>, haystack: string): boolean {
  if (tokens.has(token)) return true;
  return token.length >= 2 && haystack.includes(token);
}

function scoreProduct(queryTokens: string[], product: IndexedProduct): number {
  if (queryTokens.length === 0) return 0;
  let matched = 0;
  let nameMatched = 0;
  let score = 0;
  for (const token of queryTokens) {
    const inName = fieldHasToken(token, product.nameTokens, product.nameNorm);
    const inManufacturer = fieldHasToken(token, product.manufacturerTokens, product.manufacturerNorm);
    if (!inName && !inManufacturer) continue;
    matched += 1;
    if (inName) {
      nameMatched += 1;
      score += 14;
    } else {
      score += 6;
    }
  }
  if (matched === 0) return 0;
  const coverage = matched / queryTokens.length;
  if (coverage < 0.5) return 0;
  score += coverage * 22;
  if (coverage === 1) score += 18;
  if (nameMatched === queryTokens.length) score += 16;
  if (queryTokens[0] && product.nameNorm.startsWith(queryTokens[0])) score += 6;
  score += Math.min(product.chainCount, 3) * 0.8;
  return score;
}

function barcodeMatch(query: string): ListMatchProduct | null {
  if (!isSearchableBarcode(query)) return null;
  const digits = stripLeadingZeros(digitsOnly(query));
  if (digits.length < 7) return null;
  const data = loadPharmaDataset();
  if (data.catalog.products[digits]) return toMatchProduct(digits);
  return null;
}

function rankQuery(query: string): Array<{ product: ListMatchProduct; score: number }> {
  const exact = barcodeMatch(query);
  if (exact) return [{ product: exact, score: 1000 }];
  const queryTokens = tokenizeHebrewSearch(query);
  if (queryTokens.length === 0) return [];
  const ranked: Array<{ product: ListMatchProduct; score: number }> = [];
  for (const product of buildIndex()) {
    const score = scoreProduct(queryTokens, product);
    if (score < MIN_SCORE) continue;
    ranked.push({ product, score });
  }
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.product.chainCount !== a.product.chainCount) {
      return b.product.chainCount - a.product.chainCount;
    }
    return a.product.name.localeCompare(b.product.name, "he");
  });
  return ranked.slice(0, 1 + MAX_ALTERNATIVES);
}

function statusFor(ranked: Array<{ product: ListMatchProduct; score: number }>): ListMatchStatus {
  if (ranked.length === 0) return "unmatched";
  if (ranked[0].score >= 1000) return "matched";
  if (ranked.length === 1) return "matched";
  if (ranked[1].score >= ranked[0].score * 0.9) return "ambiguous";
  return "matched";
}

export function matchPharmaParsedLines(lines: ParsedListLine[]): ListMatchItem[] {
  return lines.map((line) => {
    const ranked = rankQuery(line.query);
    return {
      rawLine: line.rawLine,
      query: line.query,
      quantity: line.quantity,
      status: statusFor(ranked),
      bestMatch: ranked[0]?.product ?? null,
      alternatives: ranked.slice(1).map((row) => row.product),
    };
  });
}

export function matchPharmaShoppingList(text: string): ListMatchItem[] {
  return matchPharmaParsedLines(parseShoppingList(text));
}
