const DIGITS = /\D+/g;

export function digitsOnly(value: string): string {
  return value.replace(DIGITS, "");
}

export function stripLeadingZeros(value: string): string {
  const stripped = value.replace(/^0+/, "");
  return stripped.length > 0 ? stripped : "0";
}

/** True for short internal store PLUs that must not be merged across chains. */
export function isInternalPlu(itemCode: string): boolean {
  const digits = digitsOnly(itemCode.trim());
  if (!digits) return true;
  return stripLeadingZeros(digits).length < 7;
}

/**
 * Cross-store match key. Standard GTIN/EAN/729 barcodes are normalized by
 * stripping whitespace and leading zeros. Short PLUs stay store-scoped.
 */
export function matchKey(itemCode: string, storeId: string): string | null {
  const trimmed = itemCode.trim();
  if (!trimmed) return null;
  const digits = digitsOnly(trimmed);
  if (!digits) return null;
  const normalized = stripLeadingZeros(digits);
  if (normalized.length < 7) {
    return `plu:${storeId}:${normalized}`;
  }
  return normalized;
}

export function isSearchableBarcode(query: string): boolean {
  const digits = digitsOnly(query.trim());
  return digits.length >= 4 && digits.length === query.trim().replace(/\s+/g, "").length;
}
