import type { CompactProduct, CompactPromo } from "./catalog-types";
import { priceLine, type PromoRule } from "./pricing";
import { computeUnitPrice } from "./unit-price";
import { parseHebrewUnit, roundMoney, unitPriceLabel, type UnitKind } from "./units";
import { isBelowMinOrder } from "./min-order";

export type SubstituteCandidate = {
  barcode: string;
  name: string;
  manufacturer: string;
  unitDisplay: string;
  unitPriceText: string | null;
  payableUnit: number;
  payableTotal: number;
  promoDescription: string | null;
  score: number;
};

export type SubstituteSource = {
  barcode: string;
  name: string;
  manufacturer?: string | null;
  unitValue?: number | null;
  unitType?: string | null;
};

export type SubstituteChoiceMap = Record<string, Record<string, string>>;

export type SubstitutePricedLine = {
  barcode: string;
  name: string;
  qty: number;
  found: boolean;
  payableTotal: number | null;
  substitutes: SubstituteCandidate[];
};

export type SubstituteStoreView = {
  storeId: string;
  available: boolean;
  coverage: number;
  basketSize: number;
  fullCoverage: boolean;
  itemsSubtotal: number;
  deliveryFee: number | null;
  minOrder: number | null;
  belowMinOrder: boolean;
  total: number | null;
  lines: SubstitutePricedLine[];
};

const MAX_SUBSTITUTES = 3;
const MIN_SCORE = 60;
const SIZE_RATIO_MIN = 0.5;
const SIZE_RATIO_MAX = 2;

const FILLER_TOKENS = new Set([
  "של",
  "עם",
  "בלי",
  "ללא",
  "או",
  "את",
  "על",
  "מן",
  "אל",
  "כל",
  "גם",
  "זה",
  "זו",
  "הוא",
  "היא",
  "גרם",
  "גר",
  "ג",
  "קג",
  "קילו",
  "קילוגרם",
  "קילוגרמים",
  "ליטר",
  "ליטרים",
  "ל",
  "מל",
  "מיליליטר",
  "יח",
  "יחידה",
  "יחידות",
  "יחידת",
  "מפוסטר",
  "מפוסטרת",
  "הומוגני",
  "הומוגנית",
  "טרי",
  "טריה",
  "טריים",
  "טריות",
  "ארוז",
  "ארוזה",
  "ארוזות",
  "ארוזים",
  "קרטון",
  "בקרטון",
  "בקבוק",
  "בבקבוק",
  "שקית",
  "בשקית",
  "מארז",
  "באריזה",
  "שומן",
  "כשר",
  "בדץ",
  "בעמ",
  "משק",
]);

const REQUIRED_MODIFIERS = new Set([
  "עיזימ",
  "סויה",
  "שקדימ",
  "שיבולת",
  "קוקוס",
  "אורז",
  "אורגני",
  "אורגנית",
  "דיאט",
  "לייט",
  "נטול",
  "לקטוז",
  "דל",
]);

const SIZE_GRADES = new Set(["s", "m", "l", "xl", "xxl"]);

type ResolvedMeasure = {
  kind: UnitKind;
  baseAmount: number | null;
  display: string;
};

type ProductProfile = {
  barcode: string;
  name: string;
  manufacturer: string;
  tokens: string[];
  contentTokens: string[];
  coreNoun: string | null;
  fatPercents: string[];
  modifiers: string[];
  grade: string | null;
  measure: ResolvedMeasure;
};

function cleanManufacturer(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed || trimmed === "---" || trimmed === "," || trimmed === "-") return "";
  return trimmed;
}

export function normalizeSubstituteText(value: string): string {
  return value
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/["״]/g, '"')
    .replace(/['׳ʼ`]/g, "'")
    .replace(/(\d+(?:[.,]\d+)?)\s*%/g, " $1% ")
    .replace(
      /(\d+(?:[.,]\d+)?)(קילוגרם|קילו|גרם|ליטר|יחידות|יחידה|מ"ל|מל|ק"ג)/g,
      " $1 $2 ",
    )
    .replace(/(\d+(?:[.,]\d+)?)(ל|ג)(?=\s|$)/g, " $1 $2 ")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function tokenizeSubstituteText(value: string): string[] {
  return normalizeSubstituteText(value)
    .split(" ")
    .map((token) => token.replace(/'/g, "").trim())
    .filter((token) => token.length > 0);
}

export function stemHebrewToken(token: string): string {
  let value = token.replace(/'/g, "");
  if (value.startsWith("ה") && value.length >= 4) value = value.slice(1);
  if (value.endsWith("יות") && value.length >= 6) value = value.slice(0, -3);
  else if (value.endsWith("ים") && value.length >= 5) value = value.slice(0, -2);
  else if (value.endsWith("ות") && value.length >= 5) value = value.slice(0, -2);
  else if (value.endsWith("ית") && value.length >= 5) value = value.slice(0, -2);
  else if ((value.endsWith("י") || value.endsWith("ת")) && value.length >= 4) {
    value = value.slice(0, -1);
  }
  return value
    .replace(/ך/g, "כ")
    .replace(/ם/g, "מ")
    .replace(/ן/g, "נ")
    .replace(/ף/g, "פ")
    .replace(/ץ/g, "צ");
}

function isNumericToken(token: string): boolean {
  return /^\d+(?:[.,]\d+)?%?$/.test(token);
}

function isFillerToken(token: string): boolean {
  return FILLER_TOKENS.has(token) || FILLER_TOKENS.has(stemHebrewToken(token));
}

function extractFatPercents(name: string): string[] {
  const matches = normalizeSubstituteText(name).match(/\d+(?:[.,]\d+)?%/g) ?? [];
  return [...new Set(matches.map((value) => value.replace(",", ".")))];
}

function parseMeasureFromName(name: string): ResolvedMeasure | null {
  const text = normalizeSubstituteText(name);
  const kg = text.match(/(\d+(?:[.,]\d+)?)\s*(?:קילוגרם|קילו|קג|kg)\b/);
  if (kg) {
    const amount = Number(kg[1].replace(",", "."));
    if (amount > 0) {
      return { kind: "mass", baseAmount: amount * 1000, display: `${amount} ק"ג` };
    }
  }
  const grams = text.match(/(\d+(?:[.,]\d+)?)\s*(?:גרם|גר|ג)\b/);
  if (grams) {
    const amount = Number(grams[1].replace(",", "."));
    if (amount > 0) {
      return { kind: "mass", baseAmount: amount, display: `${amount} גרם` };
    }
  }
  const liters = text.match(/(\d+(?:[.,]\d+)?)\s*(?:ליטר|ליטרים|ל)\b/);
  if (liters) {
    const amount = Number(liters[1].replace(",", "."));
    if (amount > 0) {
      return { kind: "volume", baseAmount: amount * 1000, display: `${amount} ליטר` };
    }
  }
  const ml = text.match(/(\d+(?:[.,]\d+)?)\s*(?:מיליליטר|מל|מ"ל)\b/);
  if (ml) {
    const amount = Number(ml[1].replace(",", "."));
    if (amount > 0) {
      return { kind: "volume", baseAmount: amount, display: `${amount} מ"ל` };
    }
  }
  const count = text.match(/(\d+(?:[.,]\d+)?)\s*(?:יחידות|יחידה|יח)\b/);
  if (count) {
    const amount = Number(count[1].replace(",", "."));
    if (amount > 0) {
      return { kind: "count", baseAmount: amount, display: `${amount} יח'` };
    }
  }
  const leadingCount = text.match(/^(\d+(?:[.,]\d+)?)\s+/);
  if (leadingCount) {
    const amount = Number(leadingCount[1].replace(",", "."));
    if (amount > 1) {
      return { kind: "count", baseAmount: amount, display: `${amount} יח'` };
    }
  }
  return null;
}

export function resolveProductMeasure(source: SubstituteSource): ResolvedMeasure {
  const parsed = parseHebrewUnit(source.unitType || "", source.unitValue);
  const fromName = parseMeasureFromName(source.name);
  const catalogAmount = parsed.baseAmount;
  const catalogLooksPlaceholder =
    parsed.kind === "count" && (catalogAmount == null || catalogAmount <= 1);
  if (parsed.kind !== "unknown" && catalogAmount && catalogAmount > 0 && !catalogLooksPlaceholder) {
    return { kind: parsed.kind, baseAmount: catalogAmount, display: parsed.display };
  }
  if (fromName) return fromName;
  if (parsed.kind !== "unknown") {
    return { kind: parsed.kind, baseAmount: catalogAmount, display: parsed.display };
  }
  return { kind: "unknown", baseAmount: null, display: parsed.display || source.unitType || "" };
}

function profileProduct(source: SubstituteSource): ProductProfile {
  const tokens = tokenizeSubstituteText(source.name);
  const fatPercents = extractFatPercents(source.name);
  const contentTokens: string[] = [];
  const modifiers: string[] = [];
  let grade: string | null = null;
  for (const token of tokens) {
    if (SIZE_GRADES.has(token)) {
      grade = token;
      continue;
    }
    if (isNumericToken(token) || isFillerToken(token)) continue;
    const stemmed = stemHebrewToken(token);
    if (!stemmed || isFillerToken(stemmed)) continue;
    contentTokens.push(stemmed);
    if (REQUIRED_MODIFIERS.has(stemmed) || REQUIRED_MODIFIERS.has(token)) {
      modifiers.push(stemmed);
    }
  }
  return {
    barcode: source.barcode,
    name: source.name,
    manufacturer: cleanManufacturer(source.manufacturer),
    tokens,
    contentTokens,
    coreNoun: contentTokens[0] ?? null,
    fatPercents,
    modifiers: [...new Set(modifiers)],
    grade,
    measure: resolveProductMeasure(source),
  };
}

function kindsCompatible(missing: ResolvedMeasure, candidate: ResolvedMeasure): boolean {
  if (missing.kind === "unknown" || candidate.kind === "unknown") {
    return missing.kind === "unknown" && candidate.kind === "unknown";
  }
  return missing.kind === candidate.kind;
}

function sizeRatio(missing: ResolvedMeasure, candidate: ResolvedMeasure): number | null {
  if (!missing.baseAmount || !candidate.baseAmount) return null;
  if (missing.baseAmount <= 0 || candidate.baseAmount <= 0) return null;
  return candidate.baseAmount / missing.baseAmount;
}

function modifierSetsCompatible(missing: string[], candidate: string[]): boolean {
  const missingSet = new Set(missing);
  const candidateSet = new Set(candidate);
  for (const modifier of missingSet) {
    if (!candidateSet.has(modifier)) return false;
  }
  for (const modifier of candidateSet) {
    if (!missingSet.has(modifier)) return false;
  }
  return true;
}

export function scoreSubstituteCandidate(
  missingSource: SubstituteSource,
  candidateSource: SubstituteSource,
): number | null {
  if (!missingSource.barcode || !candidateSource.barcode) return null;
  if (missingSource.barcode === candidateSource.barcode) return null;
  if (!missingSource.name.trim() || !candidateSource.name.trim()) return null;

  const missing = profileProduct(missingSource);
  const candidate = profileProduct(candidateSource);
  if (!missing.coreNoun || !candidate.coreNoun) return null;
  if (missing.coreNoun !== candidate.coreNoun) return null;
  if (!kindsCompatible(missing.measure, candidate.measure)) return null;
  if (!modifierSetsCompatible(missing.modifiers, candidate.modifiers)) return null;

  const ratio = sizeRatio(missing.measure, candidate.measure);
  if (ratio != null && (ratio < SIZE_RATIO_MIN || ratio > SIZE_RATIO_MAX)) return null;

  let score = 40;
  if (missing.measure.kind !== "unknown" && missing.measure.kind === candidate.measure.kind) {
    score += 10;
  }
  if (ratio != null) {
    const closeness = 1 - Math.min(1, Math.abs(Math.log2(ratio)));
    score += closeness * 15;
  }

  if (missing.fatPercents.length > 0) {
    const sameFat = missing.fatPercents.some((fat) => candidate.fatPercents.includes(fat));
    if (sameFat) score += 20;
    else if (candidate.fatPercents.length > 0) score -= 5;
  }

  if (missing.grade && candidate.grade) {
    score += missing.grade === candidate.grade ? 8 : -12;
  }

  const missingExtras = new Set(missing.contentTokens.slice(1));
  let extraOverlap = 0;
  for (const token of candidate.contentTokens.slice(1)) {
    if (missingExtras.has(token)) extraOverlap += 1;
  }
  score += Math.min(12, extraOverlap * 4);

  if (
    missing.manufacturer &&
    candidate.manufacturer &&
    normalizeSubstituteText(missing.manufacturer) ===
      normalizeSubstituteText(candidate.manufacturer)
  ) {
    score += 6;
  }

  if (score < MIN_SCORE) return null;
  return Math.round(score * 100) / 100;
}

function substituteUnitPriceText(
  price: number,
  product: CompactProduct,
  measure: ResolvedMeasure,
): string | null {
  const computed = computeUnitPrice({
    price,
    unitValue: product.q,
    unitType: product.u,
  });
  if (computed?.text) return computed.text;
  const labeled = unitPriceLabel(price, {
    kind: measure.kind,
    baseAmount: measure.baseAmount,
    display: measure.display,
  });
  if (!labeled) return null;
  return `${labeled.amount.toFixed(2)} ₪ ${labeled.label}`;
}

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

export function findStoreSubstitutes(input: {
  missing: SubstituteSource;
  qty: number;
  catalog: Record<string, CompactProduct>;
  storePrices: Record<string, [number, number | null]>;
  storePromos: CompactPromo[];
  limit?: number;
}): SubstituteCandidate[] {
  const qty = Math.max(1, Math.floor(input.qty) || 1);
  const limit = input.limit ?? MAX_SUBSTITUTES;
  const ranked: Array<{ candidate: SubstituteCandidate; regularUnit: number }> = [];

  for (const [barcode, priceRow] of Object.entries(input.storePrices)) {
    if (barcode === input.missing.barcode) continue;
    const product = input.catalog[barcode];
    if (!product?.n) continue;
    const regularUnit = priceRow[0];
    if (!Number.isFinite(regularUnit) || regularUnit <= 0) continue;
    const score = scoreSubstituteCandidate(input.missing, {
      barcode,
      name: product.n,
      manufacturer: product.m,
      unitValue: product.q,
      unitType: product.u,
    });
    if (score == null) continue;
    const matchingPromos = input.storePromos
      .filter((promo) => promo.items.includes(barcode))
      .map(toPromoRule);
    const priced = priceLine(regularUnit, qty, matchingPromos);
    const measure = resolveProductMeasure({
      barcode,
      name: product.n,
      manufacturer: product.m,
      unitValue: product.q,
      unitType: product.u,
    });
    ranked.push({
      regularUnit,
      candidate: {
        barcode,
        name: product.n,
        manufacturer: cleanManufacturer(product.m),
        unitDisplay: measure.display,
        unitPriceText: substituteUnitPriceText(priced.payableUnit, product, measure),
        payableUnit: priced.payableUnit,
        payableTotal: priced.payableTotal,
        promoDescription: priced.promo?.description ?? null,
        score,
      },
    });
  }

  ranked.sort((a, b) => {
    if (b.candidate.score !== a.candidate.score) return b.candidate.score - a.candidate.score;
    if (a.candidate.payableTotal !== b.candidate.payableTotal) {
      return a.candidate.payableTotal - b.candidate.payableTotal;
    }
    return a.candidate.name.localeCompare(b.candidate.name, "he");
  });

  return ranked.slice(0, limit).map((row) => row.candidate);
}

export function chosenSubstituteForLine(
  line: SubstitutePricedLine,
  selectedBarcode: string | undefined,
): SubstituteCandidate | null {
  if (!selectedBarcode || line.found) return null;
  return line.substitutes.find((candidate) => candidate.barcode === selectedBarcode) ?? null;
}

export function applySubstituteChoices<T extends SubstituteStoreView>(
  store: T,
  choices: Record<string, string> | undefined,
): T & {
  substituteCount: number;
  itemsSubtotal: number;
  total: number | null;
  belowMinOrder: boolean;
} {
  let extra = 0;
  let substituteCount = 0;
  for (const line of store.lines) {
    const chosen = chosenSubstituteForLine(line, choices?.[line.barcode]);
    if (!chosen) continue;
    extra += chosen.payableTotal;
    substituteCount += 1;
  }
  const itemsSubtotal = roundMoney(store.itemsSubtotal + extra);
  const fee = store.deliveryFee;
  const total =
    store.available && (store.coverage > 0 || substituteCount > 0)
      ? fee != null
        ? roundMoney(itemsSubtotal + fee)
        : itemsSubtotal
      : store.total;
  return {
    ...store,
    substituteCount,
    itemsSubtotal,
    total: substituteCount > 0 ? total : store.total,
    belowMinOrder: isBelowMinOrder(store.minOrder, itemsSubtotal),
  };
}

export function rankStoresWithSubstitutes<T extends SubstituteStoreView>(
  stores: T[],
  choices: SubstituteChoiceMap,
): Array<
  T & {
    substituteCount: number;
    itemsSubtotal: number;
    total: number | null;
    belowMinOrder: boolean;
  }
> {
  const adjusted = stores.map((store) => applySubstituteChoices(store, choices[store.storeId]));
  return adjusted.sort((a, b) => {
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
}

export function substituteBadgeLabel(count: number): string | null {
  if (count <= 0) return null;
  if (count === 1) return "כולל תחליף";
  return `כולל ${count} תחליפים`;
}

export function missingSubstituteHint(missingCount: number, hasSubstitute: boolean): string {
  const missingLabel = missingCount === 1 ? "חסר מוצר 1" : `חסרים ${missingCount} מוצרים`;
  if (hasSubstitute) return `${missingLabel} · יש תחליף תואם`;
  return `${missingLabel} · אין תחליף תואם ברשת`;
}

export function fillCartItemsWithSubstitutes(
  lines: SubstitutePricedLine[],
  choices: Record<string, string> | undefined,
): Array<{ barcode: string; name: string; qty: number }> {
  const items: Array<{ barcode: string; name: string; qty: number }> = [];
  for (const line of lines) {
    const qty = Math.min(99, Math.max(1, Math.floor(line.qty) || 1));
    if (line.found) {
      items.push({ barcode: line.barcode, name: line.name, qty });
      continue;
    }
    const chosen = chosenSubstituteForLine(line, choices?.[line.barcode]);
    if (!chosen) continue;
    items.push({ barcode: chosen.barcode, name: chosen.name, qty });
  }
  return items;
}
