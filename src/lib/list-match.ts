import { loadDataset } from "./dataset";
import { parseShoppingList, type ParsedListLine } from "./list-parser";
import { digitsOnly, isSearchableBarcode, stripLeadingZeros } from "./matching";
import { productImageUrls } from "./product-image";
import { parseHebrewUnit } from "./units";

export type ListMatchStatus = "matched" | "ambiguous" | "unmatched";

export type ListMatchProduct = {
  barcode: string;
  name: string;
  manufacturer: string;
  unitDisplay: string;
  chainCount: number;
  lowestPrice: number | null;
  thumbnail: string | null;
};

export type ListMatchItem = {
  rawLine: string;
  query: string;
  quantity: number;
  status: ListMatchStatus;
  bestMatch: ListMatchProduct | null;
  alternatives: ListMatchProduct[];
};

type IndexedProduct = ListMatchProduct & {
  nameNorm: string;
  manufacturerNorm: string;
  nameTokens: Set<string>;
  manufacturerTokens: Set<string>;
};

const MAX_ALTERNATIVES = 4;
const MIN_SCORE = 18;

let cachedIndex: IndexedProduct[] | null = null;

const TOKEN_ALIASES: Record<string, string[]> = {
  אוסם: ["אסם"],
  אסם: ["אוסם"],
  קוטג: ["קוטג'"],
};

export function normalizeHebrewSearch(value: string): string {
  return value
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/["״]/g, '"')
    .replace(/['׳ʼ`]/g, "'")
    .replace(/(\d+(?:[.,]\d+)?)\s*%/g, " $1% ")
    .replace(/(\d+(?:[.,]\d+)?)(קילוגרם|קילו|גרם|ליטר|יחידות|יחידה|מ"ל|מל)/g, " $1 $2 ")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function tokenizeHebrewSearch(value: string): string[] {
  return normalizeHebrewSearch(value)
    .split(" ")
    .map((token) => token.replace(/'/g, "").trim())
    .filter((token) => token.length > 0);
}

function tokenVariants(token: string): string[] {
  return [token, ...(TOKEN_ALIASES[token] ?? [])];
}

function priceStats(barcode: string): { chainCount: number; lowestPrice: number | null } {
  const data = loadDataset();
  let chainCount = 0;
  let lowest: number | null = null;
  for (const storePrices of Object.values(data.prices.prices)) {
    const row = storePrices[barcode];
    if (!row) continue;
    chainCount += 1;
    lowest = lowest == null ? row[0] : Math.min(lowest, row[0]);
  }
  return { chainCount, lowestPrice: lowest };
}

function toMatchProduct(barcode: string): ListMatchProduct | null {
  const data = loadDataset();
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
  const data = loadDataset();
  const index: IndexedProduct[] = [];
  for (const barcode of Object.keys(data.catalog.products)) {
    const product = toMatchProduct(barcode);
    if (!product) continue;
    const nameNorm = normalizeHebrewSearch(product.name);
    const manufacturerNorm = normalizeHebrewSearch(product.manufacturer);
    index.push({
      ...product,
      nameNorm,
      manufacturerNorm,
      nameTokens: new Set(tokenizeHebrewSearch(product.name)),
      manufacturerTokens: new Set(tokenizeHebrewSearch(product.manufacturer)),
    });
  }
  cachedIndex = index;
  return index;
}

export function clearListMatchCache() {
  cachedIndex = null;
}

function fieldHasToken(token: string, tokens: Set<string>, haystack: string): boolean {
  for (const variant of tokenVariants(token)) {
    if (tokens.has(variant)) return true;
    if (variant.length >= 2 && haystack.includes(variant)) return true;
  }
  return false;
}

function scoreProduct(queryTokens: string[], product: IndexedProduct): number {
  if (queryTokens.length === 0) return 0;
  let matched = 0;
  let nameMatched = 0;
  let score = 0;
  for (const token of queryTokens) {
    const inName = fieldHasToken(token, product.nameTokens, product.nameNorm);
    const inManufacturer = fieldHasToken(
      token,
      product.manufacturerTokens,
      product.manufacturerNorm,
    );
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
  const extraNameTokens = Math.max(0, product.nameTokens.size - queryTokens.length);
  score -= extraNameTokens * 0.7;
  score += Math.min(product.chainCount, 7) * 0.8;
  if (!product.barcode.startsWith("plu:")) score += 2;
  return score;
}

function barcodeMatch(query: string): ListMatchProduct | null {
  if (!isSearchableBarcode(query)) return null;
  const digits = stripLeadingZeros(digitsOnly(query));
  if (digits.length < 7) return null;
  const data = loadDataset();
  if (data.catalog.products[digits]) return toMatchProduct(digits);
  const padded = Object.keys(data.catalog.products).find(
    (barcode) => stripLeadingZeros(digitsOnly(barcode)) === digits,
  );
  return padded ? toMatchProduct(padded) : null;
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

function statusFor(
  ranked: Array<{ product: ListMatchProduct; score: number }>,
): ListMatchStatus {
  if (ranked.length === 0) return "unmatched";
  if (ranked[0].score >= 1000) return "matched";
  if (ranked.length === 1) return "matched";
  const best = ranked[0].score;
  const second = ranked[1].score;
  if (second >= best * 0.9) return "ambiguous";
  return "matched";
}

export function matchParsedLines(lines: ParsedListLine[]): ListMatchItem[] {
  return lines.map((line) => {
    const ranked = rankQuery(line.query);
    const status = statusFor(ranked);
    const bestMatch = ranked[0]?.product ?? null;
    const alternatives = ranked.slice(1).map((row) => row.product);
    return {
      rawLine: line.rawLine,
      query: line.query,
      quantity: line.quantity,
      status,
      bestMatch,
      alternatives,
    };
  });
}

export function matchShoppingList(text: string): ListMatchItem[] {
  return matchParsedLines(parseShoppingList(text));
}
