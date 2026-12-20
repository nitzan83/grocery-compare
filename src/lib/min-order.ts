import { roundMoney } from "./units";

export function isBelowMinOrder(
  minOrder: number | null,
  itemsSubtotal: number,
): boolean {
  return minOrder != null && itemsSubtotal > 0 && itemsSubtotal < minOrder;
}

export function minOrderGap(
  minOrder: number | null,
  itemsSubtotal: number,
): number | null {
  if (!isBelowMinOrder(minOrder, itemsSubtotal) || minOrder == null) return null;
  return roundMoney(minOrder - itemsSubtotal);
}

export function minOrderGapLabel(
  minOrder: number | null,
  itemsSubtotal: number,
): string | null {
  const gap = minOrderGap(minOrder, itemsSubtotal);
  if (gap == null || minOrder == null) return null;
  return `חסרים ₪${gap.toFixed(2)} למינימום (₪${minOrder})`;
}
