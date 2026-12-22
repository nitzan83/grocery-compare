export const SUPER_PHARM_DELIVERY_THRESHOLD = 299;
export const SUPER_PHARM_FEE_BELOW = 22.9;
export const SUPER_PHARM_FEE_AT_OR_ABOVE = 14.9;
export const SUPER_PHARM_PICKUP_NOTE = "איסוף מסניף ₪4.90, חינם מעל ₪150";

/** Super-Pharm online delivery: ₪22.90 under ₪299, ₪14.90 from ₪299. */
export function superPharmDeliveryFee(itemsSubtotal: number): number {
  if (!Number.isFinite(itemsSubtotal) || itemsSubtotal < SUPER_PHARM_DELIVERY_THRESHOLD) {
    return SUPER_PHARM_FEE_BELOW;
  }
  return SUPER_PHARM_FEE_AT_OR_ABOVE;
}

export function pharmaDeliveryFee(
  storeId: string,
  itemsSubtotal: number,
  groceryShufersalFee: number | null,
): number | null {
  if (storeId === "super-pharm") return superPharmDeliveryFee(itemsSubtotal);
  if (storeId === "be-pharm" || storeId === "good-pharm") return 0;
  if (storeId === "shufersal") return groceryShufersalFee;
  return null;
}
