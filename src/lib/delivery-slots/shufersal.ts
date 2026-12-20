import { cityQueryVariants, pickBestNamedMatch } from "./address";
import { fetchJsonChecked, fetchTextChecked, extractCsrfToken, type CookieJar } from "./http";
import { coveredSlotsResult } from "./result";
import { buildSlot } from "./slots";
import { epochMsToDate } from "./time";
import { notCoveredResult, unavailableResult, type ResolvedDeliveryAddress, type StoreDeliveryResult } from "./types";

const ORIGIN = "https://www.shufersal.co.il";

type ShufersalCity = { code?: string; name?: string; hasStreets?: boolean };
type ShufersalStreet = { code?: string; name?: string };
type ShufersalSlot = {
  fromHour?: number | string;
  toHour?: number | string;
  fromHourString?: string;
  toHourString?: string;
  selectable?: boolean;
  available?: boolean;
  price?: { value?: number };
};

function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function parseShufersalSlots(payload: unknown, now = new Date()) {
  const slots = [];
  const groups =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? Object.values(payload as Record<string, unknown>)
      : Array.isArray(payload)
        ? [payload]
        : [];
  for (const group of groups) {
    for (const raw of asList<ShufersalSlot>(group)) {
      if (raw.selectable === false || raw.available === false) continue;
      const start = epochMsToDate(raw.fromHour);
      const end = epochMsToDate(raw.toHour);
      if (!start || !end) continue;
      const fee = typeof raw.price?.value === "number" ? raw.price.value : null;
      const slot = buildSlot(start, end, fee, now);
      if (slot) slots.push(slot);
    }
  }
  return slots;
}

async function findCity(city: string, timeoutMs: number): Promise<ShufersalCity | null> {
  for (const query of cityQueryVariants(city)) {
    const rows = await fetchJsonChecked<ShufersalCity[]>(
      `${ORIGIN}/online/he/assortment/cities/${encodeURIComponent(query)}`,
      { timeoutMs, headers: { Accept: "application/json" } },
    );
    const match = pickBestNamedMatch(asList<ShufersalCity>(rows), query, (row) => row.name ?? "");
    if (match?.code) return match;
  }
  return null;
}

export async function lookupShufersal(
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
  now = new Date(),
): Promise<StoreDeliveryResult> {
  try {
    const city = await findCity(address.city, timeoutMs);
    if (!city?.code) return notCoveredResult("shufersal");

    let streetCode = "";
    const several = await fetchJsonChecked<boolean>(
      `${ORIGIN}/online/he/assortment/severaldeliveryzones/${encodeURIComponent(city.code)}`,
      { timeoutMs, headers: { Accept: "application/json" } },
    ).catch(() => city.hasStreets === true);

    if (address.street || several) {
      if (!address.street) return unavailableResult("shufersal", "יש להזין רחוב לבדיקת שופרסל");
      const streets = await fetchJsonChecked<ShufersalStreet[]>(
        `${ORIGIN}/online/he/assortment/streets/${encodeURIComponent(city.code)}/${encodeURIComponent(address.street)}`,
        { timeoutMs, headers: { Accept: "application/json" } },
      );
      const street = pickBestNamedMatch(asList<ShufersalStreet>(streets), address.street, (row) => row.name ?? "");
      if (!street?.code) return notCoveredResult("shufersal");
      streetCode = street.code;
    }

    const jar: CookieJar = new Map();
    const home = await fetchTextChecked(`${ORIGIN}/online/he/`, {
      timeoutMs,
      jar,
      headers: { Accept: "text/html,application/xhtml+xml" },
    });
    const csrf = extractCsrfToken(home.text);
    if (!csrf) return unavailableResult("shufersal");

    const house = address.houseNumber || "1";
    const setUrl = streetCode
      ? `${ORIGIN}/online/he/assortment/setAddress?city=${encodeURIComponent(city.code)}&street=${encodeURIComponent(streetCode)}&streetNumber=${encodeURIComponent(house)}`
      : `${ORIGIN}/online/he/assortment/setcity?city=${encodeURIComponent(city.code)}`;
    await fetchTextChecked(setUrl, {
      method: "POST",
      timeoutMs,
      jar,
      headers: {
        Accept: "application/json,text/html,*/*",
        CSRFToken: csrf,
        "X-Requested-With": "XMLHttpRequest",
      },
    });

    const payload = await fetchJsonChecked<unknown>(
      `${ORIGIN}/online/he/timeSlot/preselection/getHomeDeliverySlots?amount=1.0&prescription=false`,
      {
        timeoutMs,
        jar,
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
      },
    );
    const slots = parseShufersalSlots(payload, now);
    return coveredSlotsResult("shufersal", slots, {}, now);
  } catch {
    return unavailableResult("shufersal");
  }
}
