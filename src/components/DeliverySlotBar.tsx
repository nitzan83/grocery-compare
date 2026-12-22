"use client";

import {
  DELIVERY_CITY_CHIPS,
} from "@/lib/delivery-slots/address";

export type DeliveryAddressForm = {
  city: string;
  street: string;
  houseNumber: string;
};

export default function DeliverySlotBar({
  value,
  loading,
  error,
  hideUncovered,
  onChange,
  onCheck,
  onHideUncoveredChange,
}: {
  value: DeliveryAddressForm;
  loading: boolean;
  error: string | null;
  hideUncovered: boolean;
  onChange: (next: DeliveryAddressForm) => void;
  onCheck: () => void;
  onHideUncoveredChange: (next: boolean) => void;
}) {
  return (
    <div
      data-delivery-slot-bar
      className="mb-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold">בדוק זמני משלוח לפי כתובת</h3>
          <p data-delivery-hint className="mt-0.5 text-xs text-[var(--muted)]">
            הזינו עיר כדי לראות מתי כל רשת יכולה להגיע אליכם, ואם היא בכלל מכסה את הכתובת.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <input
            type="checkbox"
            data-hide-uncovered
            checked={hideUncovered}
            onChange={(event) => onHideUncoveredChange(event.target.checked)}
          />
          הסתר רשתות שלא מגיעות לכתובת
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1.2fr_1.2fr_0.6fr_auto]">
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-[var(--muted)]">עיר</span>
          <input
            data-delivery-city
            value={value.city}
            onChange={(event) => onChange({ ...value, city: event.target.value })}
            placeholder="תל אביב-יפו"
            className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-[var(--muted)]">רחוב</span>
          <input
            data-delivery-street
            value={value.street}
            onChange={(event) => onChange({ ...value, street: event.target.value })}
            placeholder="דיזנגוף"
            className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-[var(--muted)]">מס׳ בית</span>
          <input
            data-delivery-house
            value={value.houseNumber}
            onChange={(event) => onChange({ ...value, houseNumber: event.target.value })}
            placeholder="100"
            className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
          />
        </label>
        <div className="flex items-end">
          <button
            type="button"
            data-delivery-check
            onClick={onCheck}
            disabled={loading || value.city.trim().length === 0}
            className="w-full rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto"
          >
            {loading ? "בודק..." : "בדיקה"}
          </button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {DELIVERY_CITY_CHIPS.map((city) => (
          <button
            key={city}
            type="button"
            data-delivery-city-chip={city}
            onClick={() => onChange({ ...value, city })}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              value.city === city
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--line)] bg-white"
            }`}
          >
            {city}
          </button>
        ))}
      </div>
      {error ? <p className="mt-2 text-sm text-[var(--warn)]">{error}</p> : null}
    </div>
  );
}
