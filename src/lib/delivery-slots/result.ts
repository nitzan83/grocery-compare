import { upcomingSlots } from "./slots";
import type { DeliverySlot, DeliveryStoreId, StoreDeliveryResult } from "./types";

export function coveredSlotsResult(
  storeId: DeliveryStoreId,
  slots: DeliverySlot[],
  extras: Partial<StoreDeliveryResult> = {},
  now = new Date(),
): StoreDeliveryResult {
  const upcoming = upcomingSlots(slots, now, 8);
  const nextSlot = upcoming[0] ?? null;
  return {
    storeId,
    status: "ok",
    covered: true,
    slots: upcoming,
    nextSlot,
    etaLabel: extras.etaLabel ?? (nextSlot ? `משלוח קרוב: ${nextSlot.label}` : null),
    earliestAt: extras.earliestAt ?? nextSlot?.start ?? null,
    note: extras.note ?? (nextSlot ? null : "מגיע לכתובת · אין חלון פנוי כרגע"),
    fee: extras.fee ?? nextSlot?.fee ?? null,
  };
}
