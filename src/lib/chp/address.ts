import { chpGet } from "./http";
import { parseChpAddressId } from "./parse";
import type { ChpAddressSuggestion } from "./types";

export const MAJOR_CITY_QUERIES = [
  "תל אביב",
  "ירושלים",
  "חיפה",
  "ראשון לציון",
  "פתח תקווה",
  "באר שבע",
] as const;

type RawSuggestion = {
  id?: unknown;
  value?: unknown;
  label?: unknown;
};

export function normalizeAddressSuggestion(raw: RawSuggestion): ChpAddressSuggestion | null {
  if (typeof raw.id !== "string") return null;
  const parsed = parseChpAddressId(raw.id);
  if (!parsed) return null;
  const labelSource =
    (typeof raw.label === "string" && raw.label) ||
    (typeof raw.value === "string" && raw.value) ||
    "";
  const label = labelSource.replace(/\s+/g, " ").trim();
  if (!label) return null;
  return { id: raw.id, label, cityId: parsed.cityId, streetId: parsed.streetId };
}

export async function searchChpAddresses(query: string): Promise<ChpAddressSuggestion[]> {
  const term = query.trim();
  if (term.length < 2) return [];
  const params = new URLSearchParams({
    term,
    from: "0",
    u: String(Math.random()),
  });
  const body = await chpGet(`/autocompletion/shopping_address?${params.toString()}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error("CHP address lookup returned a non-JSON response");
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((row) => normalizeAddressSuggestion(row as RawSuggestion))
    .filter((row): row is ChpAddressSuggestion => Boolean(row));
}

export async function resolveMajorCities(): Promise<ChpAddressSuggestion[]> {
  const resolved: ChpAddressSuggestion[] = [];
  for (const city of MAJOR_CITY_QUERIES) {
    try {
      const hits = await searchChpAddresses(city);
      const exact =
        hits.find((hit) => hit.label === city || hit.label.startsWith(city)) ?? hits[0] ?? null;
      if (exact) resolved.push({ ...exact, label: city });
    } catch {
      /* skip a city rather than inventing an id */
    }
  }
  return resolved;
}
