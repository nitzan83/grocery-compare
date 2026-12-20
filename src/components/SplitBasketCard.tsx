"use client";

import { useState } from "react";
import type { TwoStoreSplit } from "@/lib/split-basket";
import { shortStoreName } from "@/lib/compare-ux";

function ils(value: number): string {
  return `${value.toFixed(2)} ₪`;
}

export default function SplitBasketCard({ split }: { split: TwoStoreSplit }) {
  const [open, setOpen] = useState(false);
  const [left, right] = split.stores;

  return (
    <article
      data-two-store-split
      className="rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">פיצול חכם ל-2 רשתות</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {shortStoreName(left.nameHe)} · {left.itemCount} פריטים
            {" + "}
            {shortStoreName(right.nameHe)} · {right.itemCount} פריטים
          </p>
        </div>
        <div className="text-left">
          <p data-split-total className="text-2xl font-bold">
            {ils(split.combinedTotal)}
          </p>
          <p data-split-savings className="text-sm font-semibold text-[var(--accent)]">
            חיסכון ₪{split.savings.toFixed(2)} מול {shortStoreName(split.baselineNameHe)}
          </p>
        </div>
      </div>
      <p className="mt-2 text-sm">
        כולל דמי משלוח משתי הרשתות ({ils(split.combinedDelivery)})
      </p>
      <button
        type="button"
        data-split-toggle
        className="mt-3 text-sm font-medium text-[var(--accent)]"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "הסתרת פיצול הפריטים" : "פירוט הפיצול"}
      </button>
      {open ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {split.stores.map((store) => (
            <div
              key={store.storeId}
              data-split-store={store.storeId}
              className="rounded-xl border border-[var(--line)] bg-white px-3 py-2"
            >
              <p className="font-medium">{store.nameHe}</p>
              <p className="text-xs text-[var(--muted)]">
                {store.itemCount} פריטים · מוצרים {ils(store.itemsSubtotal)} · משלוח{" "}
                {ils(store.deliveryFee)}
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {store.lines.map((line) => (
                  <li key={`${store.storeId}-${line.barcode}`} className="flex justify-between gap-2">
                    <span className="min-w-0 break-words">{line.name}</span>
                    <span className="shrink-0">{ils(line.payableTotal)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
}
