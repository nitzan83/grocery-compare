export function isBelowMinOrder(
  minOrder: number | null,
  itemsSubtotal: number,
): boolean {
  return minOrder != null && itemsSubtotal > 0 && itemsSubtotal < minOrder;
}
