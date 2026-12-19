import { roundMoney } from "./units";

export type UnitPriceBasis = "100g" | "kg" | "100ml" | "l";

export type UnitPriceResult = {
  amount: number;
  basis: UnitPriceBasis;
  label: string;
  text: string;
};

export type UnitPriceInput = {
  price: number | null | undefined;
  unitValue: number | null | undefined;
  unitType: string | null | undefined;
};

type MeasureKind = "g" | "kg" | "ml" | "l";

function cleanUnitType(raw: string): string {
  return raw
    .replace(/["״]/g, '"')
    .replace(/['׳]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function classifyUnitType(unitType: string): MeasureKind | null {
  const unit = cleanUnitType(unitType);
  if (!unit) return null;

  if (/יח'?|יחידה|יחידות|units?/.test(unit)) return null;
  if (/מטר|ס"מ|cm|meter/.test(unit)) return null;

  const isKg = /ק"ג|קילוגרם|קילוגרמים|קילו|(^|[^a-z])kg([^a-z]|$)/.test(unit);
  const isGram = !isKg && (/גרם|grams?|(^|[^a-z])g([^a-z]|$)/.test(unit) || unit === "גר'");
  const isMl = /מ"ל|מ'ל|מיליליטר|מל"ל|(^|[^a-z])ml([^a-z]|$)/.test(unit);
  const isLiter =
    !isMl && (/ליטר|ליטרים|(^|[^a-z])l(iters?)?([^a-z]|$)/.test(unit) || unit === "ל'");

  if (isKg) return "kg";
  if (isGram) return "g";
  if (isLiter) return "l";
  if (isMl) return "ml";
  return null;
}

function toBaseAmount(unitValue: number, kind: MeasureKind): number {
  if (kind === "kg" || kind === "l") return unitValue * 1000;
  return unitValue;
}

function formatAmount(amount: number, label: string): string {
  return `${amount.toFixed(2)} ₪ ${label}`;
}

export function computeUnitPrice(input: UnitPriceInput): UnitPriceResult | null {
  const price = input.price;
  const unitValue = input.unitValue;
  if (price == null || !Number.isFinite(price) || price <= 0) return null;
  if (unitValue == null || !Number.isFinite(unitValue) || unitValue <= 0) return null;
  if (!input.unitType) return null;

  const kind = classifyUnitType(input.unitType);
  if (!kind) return null;

  const baseAmount = toBaseAmount(unitValue, kind);
  if (!Number.isFinite(baseAmount) || baseAmount <= 0) return null;

  if (kind === "g" || kind === "kg") {
    if (baseAmount >= 1000) {
      const amount = roundMoney((price / baseAmount) * 1000);
      const label = 'לק"ג';
      return { amount, basis: "kg", label, text: formatAmount(amount, label) };
    }
    const amount = roundMoney((price / baseAmount) * 100);
    const label = "ל-100 גרם";
    return { amount, basis: "100g", label, text: formatAmount(amount, label) };
  }

  if (baseAmount >= 1000) {
    const amount = roundMoney((price / baseAmount) * 1000);
    const label = "לליטר";
    return { amount, basis: "l", label, text: formatAmount(amount, label) };
  }
  const amount = roundMoney((price / baseAmount) * 100);
  const label = 'ל-100 מ"ל';
  return { amount, basis: "100ml", label, text: formatAmount(amount, label) };
}

export function formatUnitPrice(input: UnitPriceInput): string | null {
  return computeUnitPrice(input)?.text ?? null;
}
