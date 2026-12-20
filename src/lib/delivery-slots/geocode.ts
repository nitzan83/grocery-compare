import { compactPlaceName } from "./address";
import { getDeliveryCache, setDeliveryCache, WOLT_VENUES_TTL_MS } from "./cache";
import { fetchJsonChecked } from "./http";
import { MAJOR_CITY_COORDS, type LatLon } from "./geo";
import type { ResolvedDeliveryAddress } from "./types";

type NominatimHit = { lat?: string; lon?: string };

export function lookupCityCoordinates(city: string): LatLon | null {
  return MAJOR_CITY_COORDS[compactPlaceName(city)] ?? null;
}

export async function geocodeAddress(
  address: ResolvedDeliveryAddress,
  timeoutMs = 4000,
): Promise<LatLon | null> {
  if (address.lat != null && address.lon != null) {
    return { lat: address.lat, lon: address.lon };
  }
  const cacheKey = `geo:${compactPlaceName(address.city)}|${compactPlaceName(address.street)}|${address.houseNumber}`;
  const cached = getDeliveryCache<LatLon>(cacheKey);
  if (cached) return cached;

  const query = [address.street, address.houseNumber, address.city, "ישראל"]
    .filter(Boolean)
    .join(" ");
  try {
    const hits = await fetchJsonChecked<NominatimHit[]>(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=il&q=${encodeURIComponent(query)}`,
      {
        timeoutMs,
        headers: {
          Accept: "application/json",
          "User-Agent": "GroceryCompare/1.0 (Israeli grocery delivery coverage; +https://github.com/nitzan83/grocery-compare)",
        },
      },
    );
    const hit = Array.isArray(hits) ? hits[0] : null;
    const lat = hit?.lat ? Number(hit.lat) : NaN;
    const lon = hit?.lon ? Number(hit.lon) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const point = { lat, lon };
      setDeliveryCache(cacheKey, point, WOLT_VENUES_TTL_MS);
      return point;
    }
  } catch {
    /* fall through to the city table */
  }
  return lookupCityCoordinates(address.city);
}
