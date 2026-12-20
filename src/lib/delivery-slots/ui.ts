import type { StoreDeliveryResult } from "./types";

export function deliveryPillLabel(result: StoreDeliveryResult | null | undefined): string | null {
  if (!result) return null;
  if (result.status === "unavailable") return "לא ניתן לבדוק כרגע";
  if (result.status === "not_covered") return result.note || "לא מגיע לכתובת זו";
  if (result.status === "login_required") return "מגיע לכתובת · שעות באתר הרשת";
  if (result.storeId === "wolt" && result.etaLabel) return result.etaLabel;
  if (result.nextSlot) return `משלוח קרוב: ${result.nextSlot.label}`;
  return result.note || "מגיע לכתובת";
}

export function deliveryPillTone(
  result: StoreDeliveryResult | null | undefined,
): "ok" | "muted" | "warn" | "neutral" {
  if (!result) return "neutral";
  if (result.status === "ok") return "ok";
  if (result.status === "login_required") return "neutral";
  if (result.status === "not_covered") return "warn";
  return "muted";
}

export function fastestSortValue(result: StoreDeliveryResult | undefined): number {
  if (!result) return Number.POSITIVE_INFINITY;
  if (result.status === "ok" && result.earliestAt) {
    const ts = Date.parse(result.earliestAt);
    return Number.isFinite(ts) ? ts : Number.POSITIVE_INFINITY;
  }
  if (result.status === "login_required") return Number.POSITIVE_INFINITY - 2;
  if (result.status === "unavailable") return Number.POSITIVE_INFINITY - 1;
  return Number.POSITIVE_INFINITY;
}
