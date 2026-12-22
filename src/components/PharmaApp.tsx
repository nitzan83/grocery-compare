"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import ChpPanel from "@/components/ChpPanel";
import PasteListModal from "@/components/PasteListModal";
import ProductImage from "@/components/ProductImage";
import StoreCard, { type StoreCardModel } from "@/components/StoreCard";
import {
  addBasketItem,
  basketProductCount,
  basketQty,
  changeBasketQty,
  mergeBasketItems,
  type BasketItem,
} from "@/lib/basket";
import type { ChpAddress } from "@/lib/chp/types";
import { PHARMA_CATEGORY_CHIPS } from "@/lib/pharma/categories";

type SearchHit = {
  barcode: string;
  name: string;
  manufacturer: string;
  unitDisplay: string;
  chainCount: number;
  lowestPrice: number | null;
  unitPriceText: string | null;
};

type StatusStore = {
  id: string;
  nameHe: string;
  ok: boolean;
  itemCount: number;
  promoCount: number;
  error: string | null;
  updatedAt: string;
  channel: "online" | "in-store";
};

type PharmaStoreComparison = StoreCardModel & {
  channel: "online" | "in-store";
  badgeHe: string;
  updatedAt: string;
  searchUrl: string;
  sourceNote: string;
};

const STORAGE_KEY = "gc_pharma_basket";

function ils(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(2)} ₪`;
}

function parseBasketParam(raw: string | null): BasketItem[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((part) => {
      const [barcode, qty] = part.split(":");
      if (!barcode) return null;
      return { barcode, qty: Math.max(1, Number(qty) || 1) };
    })
    .filter((item): item is BasketItem => Boolean(item));
}

function serializeBasket(items: BasketItem[]): string {
  return items.map((item) => `${item.barcode}:${item.qty}`).join(",");
}

function parseAddressParam(params: URLSearchParams): ChpAddress | null {
  const label = params.get("addr")?.trim() ?? "";
  const cityId = params.get("city")?.trim() ?? "";
  const streetId = params.get("street")?.trim() ?? "";
  if (!label || !/^\d+$/.test(cityId) || !/^\d+$/.test(streetId)) return null;
  return { label, cityId, streetId };
}

function QtyStepper({
  qty,
  onDecrement,
  onIncrement,
}: {
  qty: number;
  onDecrement: () => void;
  onIncrement: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent)] bg-white px-1 py-0.5">
      <button type="button" aria-label="הפחתה" onClick={onDecrement} className="h-8 w-8 rounded-full text-lg leading-none text-[var(--accent)]">
        −
      </button>
      <span className="w-6 text-center text-sm font-semibold">{qty}</span>
      <button type="button" aria-label="הוספה" onClick={onIncrement} className="h-8 w-8 rounded-full text-lg leading-none text-[var(--accent)]">
        +
      </button>
    </div>
  );
}

export default function PharmaApp() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState<{ syncedAt: string; stores: StatusStore[] } | null>(null);
  const [online, setOnline] = useState<PharmaStoreComparison[]>([]);
  const [instore, setInstore] = useState<PharmaStoreComparison[]>([]);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tab, setTab] = useState<"compare" | "chp">("compare");
  const [chpAddress, setChpAddress] = useState<ChpAddress | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pasteListOpen, setPasteListOpen] = useState(false);
  const [benchmark, setBenchmark] = useState<"all" | "pharma">("all");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = parseBasketParam(params.get("b"));
    if (fromUrl.length > 0) {
      setBasket(fromUrl);
    } else {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) setBasket(JSON.parse(stored) as BasketItem[]);
      } catch {
        /* ignore */
      }
    }
    if (params.get("tab") === "chp") setTab("chp");
    setChpAddress(parseAddressParam(params));
    setHydrated(true);
    fetch("/api/pharma/status")
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(basket));
    const params = new URLSearchParams();
    params.set("mode", "pharma");
    if (basket.length > 0) params.set("b", serializeBasket(basket));
    if (tab === "chp") params.set("tab", "chp");
    if (chpAddress) {
      params.set("addr", chpAddress.label);
      params.set("city", chpAddress.cityId);
      params.set("street", chpAddress.streetId);
    }
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }, [basket, hydrated, tab, chpAddress]);

  useEffect(() => {
    if (!hydrated) return;
    if (basket.length === 0) {
      setOnline([]);
      setInstore([]);
      return;
    }
    const handle = window.setTimeout(() => {
      fetch("/api/pharma/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: basket.map(({ barcode, qty }) => ({ barcode, qty })),
          includeBenchmark: benchmark === "all",
        }),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("compare failed");
          return res.json();
        })
        .then((data: { online: PharmaStoreComparison[]; instore: PharmaStoreComparison[] }) => {
          setOnline(data.online ?? []);
          setInstore(data.instore ?? []);
          setCompareError(null);
        })
        .catch(() => setCompareError("לא ניתן לחשב השוואת פארם כרגע."));
    }, 120);
    return () => window.clearTimeout(handle);
  }, [basket, hydrated, benchmark]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      setSearching(true);
      fetch(`/api/pharma/search?q=${encodeURIComponent(query.trim())}`)
        .then((res) => res.json())
        .then((data: { results: SearchHit[] }) => setHits(data.results ?? []))
        .catch(() => setHits([]))
        .finally(() => setSearching(false));
    }, 160);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    if (!toast) return;
    const handle = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(handle);
  }, [toast]);

  const addItem = useCallback((hit: { barcode: string; name?: string }) => {
    setBasket((prev) => addBasketItem(prev, hit));
    if (hit.name) setToast(`נוסף לסל: ${hit.name}`);
  }, []);

  const loadSample = async () => {
    const res = await fetch("/api/pharma/sample-basket");
    const data = (await res.json()) as {
      items: Array<{ barcode: string; qty: number; name: string }>;
    };
    setBasket(data.items.map((item) => ({ barcode: item.barcode, qty: item.qty, name: item.name })));
    setToast("סל הורים לדוגמה נטען");
  };

  const namedBasket = useMemo(() => {
    return basket.map((item) => {
      const line = [...online, ...instore][0]?.lines.find((row) => row.barcode === item.barcode);
      return { ...item, name: item.name || line?.name || item.barcode };
    });
  }, [basket, online, instore]);

  const productCount = basketProductCount(basket);
  const visibleOnline = benchmark === "pharma" ? online.filter((store) => store.storeId !== "shufersal") : online;

  const renderStore = (store: PharmaStoreComparison) => (
    <StoreCard
      key={store.storeId}
      store={store}
      expanded={expanded === store.storeId}
      choices={{}}
      swaps={{}}
      cheapestOffers={{}}
      onToggle={() => setExpanded((current) => (current === store.storeId ? null : store.storeId))}
      onChooseSubstitute={() => undefined}
      onCancelSubstitute={() => undefined}
      onSwap={() => undefined}
      onUndoSwap={() => undefined}
    />
  );

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="sticky top-[env(safe-area-inset-top)] z-20 mb-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-sm">
        <p className="text-sm text-[var(--muted)]">Grocery Compare</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">פארם ותינוקות</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          השוואת חיתולים, תמ״ל, מגבונים וטיפוח בין סופר-פארם, Be וגוד פארם
        </p>
        {toast ? (
          <div role="status" className="toast-in mt-3 rounded-full bg-[var(--accent)] px-4 py-2 text-center text-sm font-medium text-white">
            {toast}
          </div>
        ) : null}
        {status ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {status.stores.map((store) => (
              <div key={store.id} className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{store.nameHe}</span>
                  <span className={store.ok ? "text-[var(--accent)]" : "text-[var(--warn)]"}>
                    {store.ok ? `${store.itemCount.toLocaleString("he-IL")} פריטים` : "לא זמין"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {store.updatedAt ? `עודכן ${new Date(store.updatedAt).toLocaleString("he-IL")}` : "טרם סונכרן"}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </header>

      <section className="mb-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
        <label className="mb-2 block text-sm font-medium" htmlFor="pharma-search">
          חיפוש מוצר פארם לפי שם, יצרן או ברקוד
        </label>
        <input
          id="pharma-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="לדוגמה: פמפרס או מטרנה"
          className="w-full rounded-xl border border-[var(--line)] bg-white py-3 px-3 outline-none ring-[var(--accent)] focus:ring-2"
          autoComplete="off"
        />
        <div className="mt-3 flex flex-wrap gap-2" data-pharma-chips>
          {PHARMA_CATEGORY_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              data-pharma-chip={chip.id}
              onClick={() => setQuery(chip.query)}
              className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-sm"
            >
              {chip.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            data-pharma-sample
            onClick={() => void loadSample()}
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
          >
            סל הורים לדוגמה
          </button>
          <button
            type="button"
            data-paste-list-open
            onClick={() => setPasteListOpen(true)}
            className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-sm font-semibold text-[var(--accent)]"
          >
            הדבק רשימה (וואטסאפ)
          </button>
          {basket.length > 0 ? (
            <button type="button" onClick={() => setBasket([])} className="rounded-full border border-[var(--line)] px-4 py-2 text-sm">
              ניקוי הסל
            </button>
          ) : null}
        </div>
        {searching ? <p className="mt-3 text-sm text-[var(--muted)]">מחפש...</p> : null}
        {hits.length > 0 ? (
          <ul data-search-results className="mt-3 max-h-[420px] overflow-y-auto divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-white">
            {hits.map((hit) => {
              const qty = basketQty(basket, hit.barcode);
              return (
                <li key={hit.barcode} data-search-hit={hit.barcode} className="flex items-center gap-3 px-3 py-3">
                  <ProductImage barcode={hit.barcode} name={hit.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{hit.name}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {hit.manufacturer || "יצרן לא צוין"} · {hit.unitDisplay || "יחידה לא צוינה"} · {hit.chainCount} רשתות · מ־{ils(hit.lowestPrice)}
                    </p>
                  </div>
                  {qty > 0 ? (
                    <QtyStepper
                      qty={qty}
                      onDecrement={() => setBasket((prev) => changeBasketQty(prev, hit.barcode, -1))}
                      onIncrement={() => setBasket((prev) => changeBasketQty(prev, hit.barcode, 1))}
                    />
                  ) : (
                    <button
                      type="button"
                      data-add-to-basket={hit.barcode}
                      onClick={() => addItem(hit)}
                      className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white"
                    >
                      הוספה לסל
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <section id="basket" className="mb-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
        <h2 className="mb-3 text-lg font-semibold">סל פארם ותינוקות · {productCount} מוצרים</h2>
        {namedBasket.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">הוסיפו מוצרים, הדביקו רשימה, או טענו סל הורים לדוגמה.</p>
        ) : (
          <ul className="space-y-2">
            {namedBasket.map((item) => (
              <li key={item.barcode} data-basket-item={item.barcode} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-white px-3 py-2">
                <div className="flex min-w-0 items-center gap-3">
                  <ProductImage barcode={item.barcode} name={item.name} size="md" />
                  <div className="min-w-0">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-xs text-[var(--muted)]">{item.barcode}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <QtyStepper
                    qty={item.qty}
                    onDecrement={() => setBasket((prev) => changeBasketQty(prev, item.barcode, -1))}
                    onIncrement={() => setBasket((prev) => changeBasketQty(prev, item.barcode, 1))}
                  />
                  <button type="button" onClick={() => setBasket((prev) => prev.filter((row) => row.barcode !== item.barcode))} className="text-sm text-[var(--warn)]">
                    הסרה
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="comparison">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">השוואת מחירים</h2>
          <div role="tablist" className="inline-flex rounded-full border border-[var(--line)] bg-[var(--card)] p-1">
            <button
              type="button"
              data-tab="pharma-compare"
              onClick={() => setTab("compare")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === "compare" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"}`}
            >
              פארם ורשתות
            </button>
            <button
              type="button"
              data-tab="chp"
              onClick={() => setTab("chp")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === "chp" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"}`}
            >
              סניפים פיזיים (CHP)
            </button>
          </div>
        </div>

        {tab === "compare" ? (
          <>
            <div className="mb-3 flex flex-wrap gap-2" data-pharma-filter>
              <button
                type="button"
                data-filter="all"
                onClick={() => setBenchmark("all")}
                className={`rounded-full border px-3 py-1.5 text-sm ${benchmark === "all" ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--line)] bg-white"}`}
              >
                הכל
              </button>
              <button
                type="button"
                data-filter="pharma"
                onClick={() => setBenchmark("pharma")}
                className={`rounded-full border px-3 py-1.5 text-sm ${benchmark === "pharma" ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--line)] bg-white"}`}
              >
                פארם בלבד
              </button>
            </div>
            {compareError ? <p className="mb-3 text-sm text-[var(--warn)]">{compareError}</p> : null}
            {basket.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">ההשוואה תופיע אחרי הוספת מוצרים לסל.</p>
            ) : (
              <div className="grid gap-5">
                <div>
                  <h3 className="mb-3 text-base font-semibold">משלוח אונליין</h3>
                  <div className="grid gap-3">{visibleOnline.map(renderStore)}</div>
                </div>
                <div>
                  <h3 className="mb-3 text-base font-semibold">מחיר סניף · ללא דמי משלוח</h3>
                  <p className="mb-3 text-sm text-[var(--muted)]">
                    מחירי Be וגוד פארם הם מחירי סניף מקבצי השקיפות. הם לא כוללים דמי משלוח ולא מדורגים מול סכומי אונליין.
                  </p>
                  <div className="grid gap-3">{instore.map(renderStore)}</div>
                </div>
              </div>
            )}
          </>
        ) : (
          <ChpPanel basket={namedBasket} address={chpAddress} onAddressChange={setChpAddress} />
        )}
      </section>

      {pasteListOpen ? (
        <PasteListModal
          mode="pharma"
          onClose={() => setPasteListOpen(false)}
          onAdd={(items) => {
            setBasket((prev) => mergeBasketItems(prev, items));
            setPasteListOpen(false);
            setToast(`נוספו לסל ${items.length} מוצרים מהרשימה`);
          }}
        />
      ) : null}

      <footer className="mt-8 pb-6 text-xs text-[var(--muted)]">
        מחירי פארם נלקחים מקבצי שקיפות המחירים הרשמיים. סופר-פארם מוצג כמשלוח אונליין עם דמי משלוח מדורגים.
        Be וגוד פארם מוצגים כמחיר סניף בלי דמי משלוח. אין כאן הזמנה או תשלום.
      </footer>
    </div>
  );
}
