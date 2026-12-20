import { formatSlotWindow, relativeDayLabel } from "./time";
import type { DeliverySlot } from "./types";

export function buildSlot(
  start: Date,
  end: Date,
  fee: number | null,
  now = new Date(),
): DeliverySlot | null {
  if (!(start instanceof Date) || !(end instanceof Date)) return null;
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null;
  if (end.getTime() <= start.getTime()) return null;
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    label: formatSlotWindow(start, end, now),
    fee,
  };
}

export function sortSlots(slots: DeliverySlot[]): DeliverySlot[] {
  return [...slots].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export function upcomingSlots(slots: DeliverySlot[], now = new Date(), limit = 8): DeliverySlot[] {
  const cutoff = now.getTime() - 5 * 60 * 1000;
  return sortSlots(slots)
    .filter((slot) => Date.parse(slot.end) > cutoff)
    .slice(0, limit);
}

export function parseVictoryHours(
  date: string,
  hours: string,
): { startHour: string; endHour: string } | null {
  const match = hours.trim().match(/^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/);
  if (!match || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { startHour: match[1], endHour: match[2] };
}

export function translateWoltEta(label: string | null | undefined): string | null {
  if (!label) return null;
  const match = label.trim().match(/(\d+)\s*[-–]\s*(\d+)\s*min/i);
  if (match) return `${match[1]}–${match[2]} דק׳`;
  const single = label.trim().match(/(\d+)\s*min/i);
  if (single) return `${single[1]} דק׳`;
  return label.trim();
}

export function formatWoltClosedLabel(nextOpenIso: string | null | undefined): string | null {
  if (!nextOpenIso) return null;
  const date = new Date(nextOpenIso);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value;
  const minute = parts.find((part) => part.type === "minute")?.value;
  if (!hour || !minute) return null;
  return `נפתח ב-${hour}:${minute}`;
}

export function groupSlotsByDay(
  slots: DeliverySlot[],
  now = new Date(),
): Array<{ day: string; slots: DeliverySlot[] }> {
  const groups: Array<{ day: string; slots: DeliverySlot[] }> = [];
  for (const slot of sortSlots(slots)) {
    const day = relativeDayLabel(new Date(slot.start), now);
    const current = groups[groups.length - 1];
    if (current && current.day === day) current.slots.push(slot);
    else groups.push({ day, slots: [slot] });
  }
  return groups;
}

export function slotTimeLabel(slot: DeliverySlot, day: string): string {
  return slot.label.startsWith(`${day} `) ? slot.label.slice(day.length).trim() : slot.label;
}
