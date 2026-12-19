export type UnitKind = "mass" | "volume" | "count" | "unknown";

export type ParsedUnit = {
  kind: UnitKind;
  /** Amount in base units: grams, milliliters, or item count. */
  baseAmount: number | null;
  display: string;
};

const HEBREW_SPACE = /[\u0591-\u05C7]/g;

function clean(value: string): string {
  return value
    .replace(HEBREW_SPACE, "")
    .replace(/["״]/g, '"')
    .replace(/['׳]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumber(value: string): number | null {
  const match = value.replace(",", ".").match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

export function parseHebrewUnit(rawUnit: string, quantity?: number | null): ParsedUnit {
  const unit = clean(rawUnit || "");
  const qty = quantity && quantity > 0 ? quantity : parseNumber(unit);
  const lower = unit.toLowerCase();

  const isKg =
    /ק"ג|קילוגרם|קילו|kg/.test(unit) || lower.includes("קילו");
  const isGram = /גרם|גר'|ג'|gram/.test(unit) && !isKg;
  const isLiter = /ליטר|ל'/.test(unit) && !/מ"ל|מיליליטר|מל"ל/.test(unit);
  const isMl = /מ"ל|מיליליטר|מל|ml/.test(unit);
  const isCount = /יח'|יחידה|יחידות|unit/.test(unit);

  if (isKg) {
    const amount = qty ?? 1;
    return {
      kind: "mass",
      baseAmount: amount * 1000,
      display: `${formatQty(amount)} ק"ג`,
    };
  }
  if (isGram) {
    const amount = qty ?? 1;
    return {
      kind: "mass",
      baseAmount: amount,
      display: `${formatQty(amount)} גרם`,
    };
  }
  if (isLiter) {
    const amount = qty ?? 1;
    return {
      kind: "volume",
      baseAmount: amount * 1000,
      display: `${formatQty(amount)} ליטר`,
    };
  }
  if (isMl) {
    const amount = qty ?? 1;
    return {
      kind: "volume",
      baseAmount: amount,
      display: `${formatQty(amount)} מ"ל`,
    };
  }
  if (isCount) {
    const amount = qty ?? 1;
    return {
      kind: "count",
      baseAmount: amount,
      display: `${formatQty(amount)} יח'`,
    };
  }

  if (qty) {
    return { kind: "unknown", baseAmount: null, display: `${formatQty(qty)} ${unit}`.trim() };
  }
  return { kind: "unknown", baseAmount: null, display: unit };
}

export function formatQty(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}

export function unitPriceLabel(
  itemPrice: number,
  parsed: ParsedUnit,
): { amount: number; label: string } | null {
  if (!parsed.baseAmount || parsed.baseAmount <= 0 || itemPrice <= 0) return null;
  if (parsed.kind === "mass") {
    const per100 = (itemPrice / parsed.baseAmount) * 100;
    return { amount: roundMoney(per100), label: 'ל־100 גרם' };
  }
  if (parsed.kind === "volume") {
    const per100 = (itemPrice / parsed.baseAmount) * 100;
    return { amount: roundMoney(per100), label: 'ל־100 מ"ל' };
  }
  if (parsed.kind === "count") {
    const perUnit = itemPrice / parsed.baseAmount;
    return { amount: roundMoney(perUnit), label: "ליחידה" };
  }
  return null;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatIls(value: number): string {
  return `${value.toFixed(2)} ₪`;
}
