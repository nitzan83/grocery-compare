import { roundMoney } from "./units";

export type PromoRule = {
  promotionId: string;
  description: string;
  minQty: number;
  discountRate: number | null;
  discountedPrice: number | null;
  clubOnly: boolean;
  isCoupon: boolean;
  start: string;
  end: string;
};

export type LinePrice = {
  regularUnit: number;
  qty: number;
  regularTotal: number;
  payableTotal: number;
  payableUnit: number;
  promo: PromoRule | null;
  clubPromo: PromoRule | null;
};

function parseWhen(value: string, endOfDay: boolean): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const iso = endOfDay ? `${trimmed}T23:59:59+02:00` : `${trimmed}T00:00:00+02:00`;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : null;
  }
  const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
  const withZone = /Z$|[+-]\d{2}:\d{2}$/.test(normalized)
    ? normalized
    : `${normalized}+02:00`;
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? ms : null;
}

export function isPromoActive(promo: PromoRule, now = new Date()): boolean {
  const start = parseWhen(promo.start, false);
  const end = parseWhen(promo.end, true);
  const t = now.getTime();
  if (start != null && t < start) return false;
  if (end != null && t > end) return false;
  return true;
}

export function lineTotalForPromo(
  regularUnit: number,
  qty: number,
  promo: PromoRule,
): number | null {
  if (qty <= 0 || regularUnit < 0) return null;
  const minQty = promo.minQty > 0 ? promo.minQty : 1;
  const discounted = promo.discountedPrice;
  const rate = promo.discountRate;

  if (discounted != null && discounted > 0) {
    if (minQty <= 1) {
      if (discounted < regularUnit) return roundMoney(discounted * qty);
      return null;
    }
    if (qty < minQty) return null;
    if (discounted >= regularUnit) {
      const bundles = Math.floor(qty / minQty);
      const remainder = qty % minQty;
      return roundMoney(bundles * discounted + remainder * regularUnit);
    }
    return roundMoney(discounted * qty);
  }

  if (rate != null && rate > 0 && rate < 100 && qty >= minQty) {
    return roundMoney(regularUnit * qty * (1 - rate / 100));
  }
  return null;
}

export function priceLine(
  regularUnit: number,
  qty: number,
  promos: PromoRule[],
  now = new Date(),
): LinePrice {
  const regularTotal = roundMoney(regularUnit * qty);
  let best: { promo: PromoRule; total: number } | null = null;
  let clubPromo: PromoRule | null = null;

  for (const promo of promos) {
    if (!isPromoActive(promo, now)) continue;
    if (promo.clubOnly) {
      if (!clubPromo) clubPromo = promo;
      continue;
    }
    if (promo.isCoupon) continue;
    const total = lineTotalForPromo(regularUnit, qty, promo);
    if (total == null || total >= regularTotal) continue;
    if (!best || total < best.total) best = { promo, total };
  }

  const payableTotal = best?.total ?? regularTotal;
  return {
    regularUnit,
    qty,
    regularTotal,
    payableTotal,
    payableUnit: qty > 0 ? roundMoney(payableTotal / qty) : regularUnit,
    promo: best?.promo ?? null,
    clubPromo,
  };
}
