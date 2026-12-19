const NON_DIGITS = /\D+/g;

export const RAMI_LEVY_IMAGE_BASE = "https://img.rami-levy.co.il/product";
export const PRICEZ_IMAGE_BASE = "https://m.pricez.co.il/ProductPictures/200x";

/** Digits-only barcode used for remote product image URLs. */
export function imageBarcode(barcode: string): string {
  return barcode.replace(NON_DIGITS, "");
}

/**
 * Ordered remote image URLs for an Israeli grocery barcode.
 * Empty / non-digit barcodes skip remote lookups so the UI can show a placeholder.
 */
export function productImageUrls(barcode: string): string[] {
  const digits = imageBarcode(barcode);
  if (!digits) return [];
  return [
    `${RAMI_LEVY_IMAGE_BASE}/${digits}/small.jpg`,
    `${PRICEZ_IMAGE_BASE}/${digits}.jpg`,
  ];
}
