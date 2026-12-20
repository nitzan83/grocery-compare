import type { DeliveryAddressInput, ResolvedDeliveryAddress } from "./types";

export const DELIVERY_CITY_CHIPS = [
  "תל אביב-יפו",
  "ירושלים",
  "חיפה",
  "באר שבע",
  "ראשון לציון",
  "רעננה",
] as const;

export const DELIVERY_ADDRESS_STORAGE_KEY = "grocery-compare-delivery-address";

export function normalizePlaceName(value: string): string {
  return value
    .replace(/[־–—]/g, "-")
    .replace(/["'`״׳]/g, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function compactPlaceName(value: string): string {
  return normalizePlaceName(value).replace(/[-\s]/g, "");
}

export function cityQueryVariants(city: string): string[] {
  const trimmed = city.trim();
  const variants: string[] = [];
  const add = (value: string) => {
    const next = value.replace(/\s+/g, " ").trim();
    if (next && !variants.includes(next)) variants.push(next);
  };
  add(trimmed);
  add(trimmed.replace(/-/g, " "));
  add(trimmed.replace(/\s*-\s*/g, " - "));
  add(trimmed.replace(/-יפו$/u, "").replace(/\s+יפו$/u, ""));
  if (/תל[\s-]*אביב/u.test(trimmed)) {
    add("תל אביב");
    add("תל אביב - יפו");
    add("תל אביב-יפו");
  }
  return variants;
}

export function placesMatch(a: string, b: string): boolean {
  const left = compactPlaceName(a);
  const right = compactPlaceName(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

export function pickBestNamedMatch<T>(
  items: T[],
  query: string,
  getName: (item: T) => string,
): T | null {
  const needle = compactPlaceName(query);
  if (!needle || items.length === 0) return null;
  let best: T | null = null;
  let bestScore = -1;
  for (const item of items) {
    const name = compactPlaceName(getName(item));
    if (!name) continue;
    let score = -1;
    if (name === needle) score = 100;
    else if (name.startsWith(needle) || needle.startsWith(name)) score = 80 - Math.abs(name.length - needle.length);
    else if (name.includes(needle) || needle.includes(name)) score = 50 - Math.abs(name.length - needle.length);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return bestScore >= 50 ? best : null;
}

export function sanitizeAddressInput(input: DeliveryAddressInput): ResolvedDeliveryAddress | null {
  const city = input.city?.replace(/\s+/g, " ").trim() ?? "";
  if (!city || city.length > 80) return null;
  const street = (input.street ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const houseNumber = (input.houseNumber ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : null;
  const lon = typeof input.lon === "number" && Number.isFinite(input.lon) ? input.lon : null;
  return { city, street, houseNumber, lat, lon };
}

export function deliveryCacheKey(address: ResolvedDeliveryAddress): string {
  const lat = address.lat == null ? "" : address.lat.toFixed(4);
  const lon = address.lon == null ? "" : address.lon.toFixed(4);
  return [
    compactPlaceName(address.city),
    compactPlaceName(address.street),
    address.houseNumber || "1",
    lat,
    lon,
  ].join("|");
}

export function matchHatziHinamCity(
  city: string,
  cities: Array<{ name: string }>,
): { name: string } | null {
  return pickBestNamedMatch(cities, city, (row) => row.name);
}
