"use client";

import { useEffect, useMemo, useState } from "react";
import {
  EXTENSION_DOWNLOAD_PATH,
  STORE_FILL_NAMES,
  USERSCRIPT_DOWNLOAD_PATH,
  USERSCRIPTS_APP_STORE_URL,
  buildStoreFillUrl,
  storeSearchUrl,
  type FillableStoreId,
  type FillCartItem,
} from "@/lib/fill-cart";

type ModalTab = "desktop" | "ios" | "manual";

function defaultTab(): ModalTab {
  if (typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return "ios";
  }
  return "desktop";
}

export default function FillCartModal({
  storeId,
  items,
  onClose,
}: {
  storeId: FillableStoreId;
  items: FillCartItem[];
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ModalTab>(defaultTab);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const storeName = STORE_FILL_NAMES[storeId];
  const storeFillUrl = useMemo(() => buildStoreFillUrl(storeId, items), [storeId, items]);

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
          className="mt-4 grid grid-cols-3 gap-1 rounded-2xl border border-[var(--line)] bg-white p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "desktop"}
            data-fill-tab="desktop"
            onClick={() => setTab("desktop")}
            className={`rounded-full px-2 py-1.5 text-center text-xs font-medium sm:px-3 sm:text-sm ${
              tab === "desktop" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
            }`}
          >
            דסקטופ (Chrome)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "ios"}
            data-fill-tab="ios"
            onClick={() => setTab("ios")}
            className={`rounded-full px-2 py-1.5 text-center text-xs font-medium sm:px-3 sm:text-sm ${
              tab === "ios" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
            }`}
          >
            אייפון (Safari)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "manual"}
            data-fill-tab="manual"
            onClick={() => setTab("manual")}
            className={`rounded-full px-2 py-1.5 text-center text-xs font-medium sm:px-3 sm:text-sm ${
              tab === "manual" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
            }`}
          >
            פתיחה ידנית מהירה
          </button>
        </div>

        {tab === "desktop" ? (
          <section className="mt-4 space-y-3" data-fill-section="desktop">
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
        ) : null}

        {tab === "ios" ? (
          <section className="mt-4 space-y-3" data-fill-section="ios">
            <h3 className="font-semibold">אייפון (Safari)</h3>
            <p className="text-sm text-[var(--muted)]">
              בלי Mac, בלי Xcode ובלי חשבון מפתח של Apple. אחרי ההתקנה העגלה ב{storeName} מתמלאת
              בקליק, בלי תשלום או הזמנה.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <a
                data-userscript-download
                href={USERSCRIPT_DOWNLOAD_PATH}
                className="inline-flex items-center justify-center rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
              >
                פתיחת grocery-compare.user.js
              </a>
              <a
                href={USERSCRIPTS_APP_STORE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
              >
                Userscripts ב-App Store
              </a>
            </div>
            <ol className="list-decimal space-y-2 pr-5 text-sm">
              <li>
                הורידו את האפליקציה החינמית <span className="font-medium">Userscripts</span> מה-App
                Store והפעילו אותה בהגדרות Safari → הרחבות.
              </li>
              <li>
                הורידו את הקובץ <span className="font-medium">grocery-compare.user.js</span> ושמרו
                בתיקיית ה-Userscripts (ב-iCloud / Files).
              </li>
              <li>
                פתחו את Grocery Compare בספארי ולחצו שוב{" "}
                <span className="font-medium">&quot;מלא עגלה&quot;</span> — העגלה תתמלא אוטומטית (בלי
                תשלום או הזמנה).
              </li>
            </ol>
            {storeFillUrl ? (
              <a
                data-userscript-fill-link={storeId}
                href={storeFillUrl}
                className="inline-flex items-center justify-center rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-center text-sm font-semibold text-[var(--accent)]"
              >
                פתח ב{storeName} עם הסל (אם Userscripts כבר מותקן)
              </a>
            ) : (
              <p className="text-sm text-[var(--warn)]">
                רשימת המוצרים ארוכה מדי לקישור ישיר. התקינו את Userscripts ולחצו שוב על מלא עגלה.
              </p>
            )}
          </section>
        ) : null}

        {tab === "manual" ? (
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
        ) : null}
      </div>
    </div>
  );
}
