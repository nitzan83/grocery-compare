"use client";

import { useState } from "react";
import { groupSlotsByDay, slotTimeLabel } from "@/lib/delivery-slots/slots";
import { deliveryPillLabel, deliveryPillTone } from "@/lib/delivery-slots/ui";
import type { StoreDeliveryResult } from "@/lib/delivery-slots/types";

export default function DeliverySlotPill({
  result,
  loading,
  onRetry,
}: {
  result: StoreDeliveryResult | null;
  loading?: boolean;
  onRetry?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (loading && !result) {
    return (
      <span
        data-delivery-loading
        className="inline-flex rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-[var(--muted)]"
      >
        בודק זמני משלוח...
      </span>
    );
  }
  if (!result) return null;
  const label = deliveryPillLabel(result);
  if (!label) return null;
  const tone = deliveryPillTone(result);
  const toneClass =
    tone === "ok"
      ? "bg-teal-50 text-teal-800 border-teal-200"
      : tone === "warn"
        ? "bg-stone-100 text-stone-600 border-stone-200"
        : tone === "muted"
          ? "bg-stone-100 text-[var(--muted)] border-[var(--line)]"
          : "bg-[var(--accent-soft)] text-[var(--accent)] border-transparent";
  const canExpand = result.slots.length > 1 || (result.storeId === "wolt" && result.covered);

  return (
    <div className="mt-2" data-delivery-store={result.storeId} data-delivery-status={result.status}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-delivery-pill={result.storeId}
          onClick={() => {
            if (canExpand) setOpen((value) => !value);
          }}
          className={`inline-flex max-w-full rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClass}`}
        >
          {label}
        </button>
        {result.status === "unavailable" && onRetry ? (
          <button
            type="button"
            data-delivery-retry={result.storeId}
            onClick={onRetry}
            className="text-xs font-medium text-[var(--accent)]"
          >
            נסו שוב
          </button>
        ) : null}
      </div>
      {open && result.slots.length > 0 ? (
        <div
          data-delivery-drawer={result.storeId}
          className="mt-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-xs"
        >
          {groupSlotsByDay(result.slots).map((group) => (
            <div key={group.day} className="mb-1.5 last:mb-0">
              <p className="font-semibold text-[var(--muted)]">{group.day}</p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {group.slots.map((slot) => (
                  <li
                    key={`${slot.start}-${slot.end}`}
                    className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[var(--accent)]"
                  >
                    {slotTimeLabel(slot, group.day)}
                    {slot.fee != null ? ` · ${slot.fee.toFixed(2)} ₪` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      {open && result.storeId === "wolt" && result.note ? (
        <p className="mt-1 text-xs text-[var(--muted)]">{result.note}</p>
      ) : null}
    </div>
  );
}
