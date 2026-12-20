import { cityQueryVariants, pickBestNamedMatch } from "./address";
import { fetchJsonChecked } from "./http";
import { coveredSlotsResult } from "./result";
import { buildSlot } from "./slots";
import { combineIsraelDateAndHour } from "./time";
import { notCoveredResult, unavailableResult, type ResolvedDeliveryAddress, type StoreDeliveryResult } from "./types";

type CityHit = { city_id?: number; city_name?: string };
type StreetHit = { street_id?: number; street_name?: string };
type Strip = {
  active?: boolean;
  fromHour?: string;
  toHour?: string;
  date?: string;
  deliveryCost?: number;
};

function listData<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)) {
    return (payload as { data: T[] }).data;
  }
  return [];
}

export function parseRamiLevySlots(payload: unknown, now = new Date()) {
  const data =
    payload && typeof payload === "object" && (payload as { data?: unknown }).data
      ? (payload as { data: unknown }).data
      : payload;
  if (!data || typeof data !== "object") return [];
  const slots = [];
  for (const [date, rows] of Object.entries(data as Record<string, unknown>)) {
    if (!Array.isArray(rows)) continue;
    for (const raw of rows as Strip[]) {
      if (raw.active !== true) continue;
      const day = (raw.date || date).slice(0, 10);
      const start = raw.fromHour ? combineIsraelDateAndHour(day, raw.fromHour) : null;
      const end = raw.toHour ? combineIsraelDateAndHour(day, raw.toHour) : null;
      if (!start || !end) continue;
      const fee = typeof raw.deliveryCost === "number" ? raw.deliveryCost : null;
      const slot = buildSlot(start, end, fee, now);
      if (slot) slots.push(slot);
    }
  }
  return slots;
}

async function findCity(city: string, timeoutMs: number): Promise<CityHit | null> {
  for (const query of cityQueryVariants(city)) {
    const payload = await fetchJsonChecked<unknown>(
      `https://www.rami-levy.co.il/api/address-autocomplete/city?q=${encodeURIComponent(query)}`,
      { timeoutMs, headers: { Accept: "application/json" } },
    );
    const match = pickBestNamedMatch(listData<CityHit>(payload), query, (row) => row.city_name ?? "");
    if (match?.city_id) return match;
  }
  return null;
}

export async function lookupRamiLevy(
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
  now = new Date(),
): Promise<StoreDeliveryResult> {
  try {
    const city = await findCity(address.city, timeoutMs);
    if (!city?.city_id || !city.city_name) return notCoveredResult("rami-levy");

    const streetQuery = address.street || "";
    const streetsPayload = await fetchJsonChecked<unknown>(
      `https://www.rami-levy.co.il/api/address-autocomplete/street?q=${encodeURIComponent(streetQuery)}&city_id=${city.city_id}`,
      { timeoutMs, headers: { Accept: "application/json" } },
    );
    const streets = listData<StreetHit>(streetsPayload);
    const street = streetQuery
      ? pickBestNamedMatch(streets, streetQuery, (row) => row.street_name ?? "")
      : streets[0] ?? null;
    if (streetQuery && !street?.street_id) return notCoveredResult("rami-levy");

    const house = address.houseNumber || "1";
    const payload = await fetchJsonChecked<unknown>(
      "https://www-api.rami-levy.co.il/api/v2/site/supply/get-supply-date",
      {
        method: "POST",
        timeoutMs,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Origin: "https://www.rami-levy.co.il",
          Referer: "https://www.rami-levy.co.il/",
        },
        body: JSON.stringify({
          only_area_availability: false,
          city_id: city.city_id,
          street_id: street?.street_id ?? null,
          street_name: street?.street_name ?? streetQuery,
          home_num: house,
          entrance: null,
          is_save_request: false,
          user_id: null,
          name: null,
          email: null,
          city: city.city_name,
          street: street?.street_name ?? streetQuery,
          street_number: house,
          showStreet: 0,
        }),
      },
    );
    const slots = parseRamiLevySlots(payload, now);
    if (slots.length === 0) {
      const data = payload && typeof payload === "object" ? (payload as { data?: unknown }).data : null;
      if (data && typeof data === "object" && Object.keys(data as object).length === 0) {
        return notCoveredResult("rami-levy");
      }
    }
    return coveredSlotsResult("rami-levy", slots, {}, now);
  } catch {
    return unavailableResult("rami-levy");
  }
}
