import { matchHatziHinamCity } from "./address";
import {
  getDeliveryCache,
  HATZI_CITIES_TTL_MS,
  setDeliveryCache,
} from "./cache";
import { fetchJsonChecked, type CookieJar } from "./http";
import {
  notCoveredResult,
  unavailableResult,
  type ResolvedDeliveryAddress,
  type StoreDeliveryResult,
} from "./types";

type HatziInit = {
  Results?: { AnonymousToken?: { access_token?: string } };
};

type HatziCities = {
  Results?: { Cities?: Array<{ Id?: number; Name?: string }> };
};

export function parseHatziCities(payload: unknown): Array<{ id: number | null; name: string }> {
  const cities =
    payload && typeof payload === "object"
      ? ((payload as HatziCities).Results?.Cities ?? [])
      : [];
  return cities
    .map((row) => ({
      id: typeof row.Id === "number" ? row.Id : null,
      name: typeof row.Name === "string" ? row.Name.trim() : "",
    }))
    .filter((row) => row.name);
}

async function loadHatziCities(timeoutMs: number): Promise<Array<{ id: number | null; name: string }>> {
  const cached = getDeliveryCache<Array<{ id: number | null; name: string }>>("hatzi-cities");
  if (cached?.length) return cached;

  const jar: CookieJar = new Map();
  let token: string | null = null;
  try {
    const init = await fetchJsonChecked<HatziInit>("https://shop.hazi-hinam.co.il/proxy/init", {
      timeoutMs,
      jar,
      headers: { Accept: "application/json" },
    });
    token = init.Results?.AnonymousToken?.access_token ?? null;
  } catch {
    token = null;
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const payload = await fetchJsonChecked<HatziCities>(
    "https://shop.hazi-hinam.co.il/proxy/api/distribution/getCities",
    { timeoutMs, jar, headers },
  );
  const cities = parseHatziCities(payload);
  if (cities.length === 0) throw new Error("Hatzi Hinam city list was empty");
  setDeliveryCache("hatzi-cities", cities, HATZI_CITIES_TTL_MS);
  return cities;
}

export async function lookupHatziHinam(
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
): Promise<StoreDeliveryResult> {
  try {
    const cities = await loadHatziCities(timeoutMs);
    const match = matchHatziHinamCity(address.city, cities);
    if (!match) {
      return notCoveredResult("hatzi-hinam", "לא מגיע לעיר זו");
    }
    return {
      storeId: "hatzi-hinam",
      status: "login_required",
      covered: true,
      slots: [],
      nextSlot: null,
      etaLabel: null,
      earliestAt: null,
      note: "מגיע לכתובת · זמני משלוח מוצגים באתר חצי חינם לאחר התחברות",
      fee: null,
    };
  } catch {
    return unavailableResult("hatzi-hinam");
  }
}
