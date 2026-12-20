import { fetchJsonChecked } from "./http";
import { coveredSlotsResult } from "./result";
import { buildSlot, parseVictoryHours } from "./slots";
import { combineIsraelDateAndHour } from "./time";
import { notCoveredResult, unavailableResult, type ResolvedDeliveryAddress, type StoreDeliveryResult } from "./types";

type VictorySlot = {
  date?: string;
  hours?: string;
  fee?: number;
  minOrder?: number;
};

export function parseVictorySlots(payload: unknown, now = new Date()) {
  const data =
    payload && typeof payload === "object" ? (payload as { data?: unknown }).data : null;
  if (!data || typeof data !== "object" || Array.isArray(data)) return { empty: true, slots: [] };
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length === 0) return { empty: true, slots: [] };
  const slots = [];
  for (const [date, rows] of entries) {
    if (!Array.isArray(rows)) continue;
    for (const raw of rows as VictorySlot[]) {
      const day = (raw.date || date).slice(0, 10);
      const hours = raw.hours ? parseVictoryHours(day, raw.hours) : null;
      if (!hours) continue;
      const start = combineIsraelDateAndHour(day, hours.startHour);
      const end = combineIsraelDateAndHour(day, hours.endHour);
      if (!start || !end) continue;
      const fee = typeof raw.fee === "number" ? raw.fee : null;
      const slot = buildSlot(start, end, fee, now);
      if (slot) slots.push(slot);
    }
  }
  return { empty: false, slots };
}

export async function lookupVictory(
  address: ResolvedDeliveryAddress,
  timeoutMs: number,
  now = new Date(),
): Promise<StoreDeliveryResult> {
  try {
    const payload = await fetchJsonChecked<unknown>("https://api.victoryonline.co.il/api/web/delivery-slots", {
      method: "POST",
      timeoutMs,
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        city: address.city,
        street: address.street || "",
        houseNumber: address.houseNumber || "1",
      }),
    });
    const parsed = parseVictorySlots(payload, now);
    if (parsed.empty) return notCoveredResult("victory");
    return coveredSlotsResult("victory", parsed.slots, {}, now);
  } catch {
    return unavailableResult("victory");
  }
}
