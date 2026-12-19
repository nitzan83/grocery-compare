export type BasketItem = { barcode: string; qty: number; name?: string };

export function addBasketItem(
  items: BasketItem[],
  hit: { barcode: string; name?: string },
): BasketItem[] {
  return mergeBasketItems(items, [{ barcode: hit.barcode, qty: 1, name: hit.name }]);
}

export function mergeBasketItems(
  items: BasketItem[],
  additions: Array<{ barcode: string; qty: number; name?: string }>,
): BasketItem[] {
  let next = items;
  for (const addition of additions) {
    const qty = Math.min(99, Math.max(1, Math.round(addition.qty) || 1));
    const existing = next.find((item) => item.barcode === addition.barcode);
    if (existing) {
      next = next.map((item) =>
        item.barcode === addition.barcode
          ? {
              ...item,
              qty: Math.min(99, item.qty + qty),
              name: addition.name ?? item.name,
            }
          : item,
      );
    } else {
      next = [...next, { barcode: addition.barcode, qty, name: addition.name }];
    }
  }
  return next;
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
