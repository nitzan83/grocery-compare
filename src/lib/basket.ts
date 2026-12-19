export type BasketItem = { barcode: string; qty: number; name?: string };

export function addBasketItem(
  items: BasketItem[],
  hit: { barcode: string; name?: string },
): BasketItem[] {
  const existing = items.find((item) => item.barcode === hit.barcode);
  if (existing) {
    return items.map((item) =>
      item.barcode === hit.barcode
        ? { ...item, qty: item.qty + 1, name: hit.name ?? item.name }
        : item,
    );
  }
  return [...items, { barcode: hit.barcode, qty: 1, name: hit.name }];
}

export function changeBasketQty(
  items: BasketItem[],
  barcode: string,
  delta: number,
): BasketItem[] {
  return items
    .map((item) => (item.barcode === barcode ? { ...item, qty: item.qty + delta } : item))
    .filter((item) => item.qty > 0);
}

export function basketQty(items: BasketItem[], barcode: string): number {
  return items.find((item) => item.barcode === barcode)?.qty ?? 0;
}

export function basketProductCount(items: BasketItem[]): number {
  return items.length;
}
