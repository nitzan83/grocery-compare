"use client";

import { useEffect, useMemo, useState } from "react";
import {
  EXTENSION_DOWNLOAD_PATH,
  STORE_FILL_NAMES,
  storeSearchUrl,
  type FillableStoreId,
  type FillCartItem,
} from "@/lib/fill-cart";

type ModalTab = "auto" | "manual";

export default function FillCartModal({
  storeId,
  items,
  onClose,
}: {
  storeId: FillableStoreId;
  items: FillCartItem[];
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ModalTab>("auto");
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const storeName = STORE_FILL_NAMES[storeId];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const remaining = useMemo(
    () => items.filter((item) => !checked[item.barcode]).length,
    [checked, items],
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fill-cart-title"
        data-fill-cart-modal={storeId}
        dir="rtl"
        lang="he"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-[var(--muted)]">מילוי עגלה</p>
            <h2 id="fill-cart-title" className="text-xl font-bold">
              מלא עגלה ב{storeName}
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {items.length} מוצרים שנמצאו ברשת. אין כאן תשלום או שליחת הזמנה.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[var(--line)] px-3 py-1 text-sm"
          >
            סגירה
          </button>
        </div>

        <div
          role="tablist"
          aria-label="אופן מילוי העגלה"
          className="mt-4 inline-flex rounded-full border border-[var(--line)] bg-white p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "auto"}
            data-fill-tab="auto"
            onClick={() => setTab("auto")}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              tab === "auto" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
            }`}
          >
            מילוי אוטומטי בקליק
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "manual"}
            data-fill-tab="manual"
            onClick={() => setTab("manual")}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              tab === "manual" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
            }`}
          >
            פתיחה ידנית מהירה
          </button>
        </div>

        {tab === "auto" ? (
          <section className="mt-4 space-y-3" data-fill-section="auto">
            <h3 className="font-semibold">מילוי אוטומטי בקליק (דסקטופ Chrome)</h3>
            <p className="text-sm text-[var(--muted)]">
              התוסף ממלא את העגלה בלשונית המחוברת שלכם ב{storeName}. אחרי ההתקנה רעננו את הדף ולחצו שוב
              על הכפתור.
            </p>
            <a
              data-extension-download
              href={EXTENSION_DOWNLOAD_PATH}
              download="grocery-compare-extension.zip"
              className="inline-flex rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
            >
              הורדת התוסף
            </a>
            <ol className="list-decimal space-y-1 pr-5 text-sm">
              <li>
                פתחו <span className="font-medium">chrome://extensions</span>
              </li>
              <li>הדליקו את &quot;מצב מפתח&quot;</li>
              <li>לחצו על &quot;טעינת פריט לא ארוז&quot; ובחרו את התיקייה שחולצה</li>
            </ol>
          </section>
        ) : (
          <section className="mt-4" data-fill-section="manual">
            <h3 className="font-semibold">פתיחה ידנית מהירה (עובד גם בנייד)</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              סמנו מוצר אחרי שהוספתם אותו. נשארו {remaining} מתוך {items.length}.
            </p>
            <ul className="mt-3 space-y-2">
              {items.map((item) => {
                const href = storeSearchUrl(storeId, item.barcode);
                const done = Boolean(checked[item.barcode]);
                return (
                  <li
                    key={item.barcode}
                    data-fill-item={item.barcode}
                    className="flex items-start gap-3 rounded-xl border border-[var(--line)] bg-white px-3 py-2"
                  >
                    <label className="mt-1 flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={(event) =>
                          setChecked((current) => ({
                            ...current,
                            [item.barcode]: event.target.checked,
                          }))
                        }
                      />
                      <span aria-hidden="true">{done ? "✓" : ""}</span>
                    </label>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{item.name}</p>
                      <p className="text-xs text-[var(--muted)]">
                        ברקוד {item.barcode} · כמות {item.qty}
                      </p>
                      <a
                        data-store-search-link={item.barcode}
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-block text-sm font-medium text-[var(--accent)]"
                      >
                        חיפוש ב{storeName}
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
