"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import ChpPanel from "@/components/ChpPanel";
import FillCartModal from "@/components/FillCartModal";
import PasteListModal from "@/components/PasteListModal";
import ProductImage from "@/components/ProductImage";
import {
  addBasketItem,
  basketProductCount,
  basketQty,
  changeBasketQty,
  mergeBasketItems,
  type BasketItem,
} from "@/lib/basket";
import type { ChpAddress } from "@/lib/chp/types";
import {
  fillCartButtonLabel,
  isFillableStoreId,
  STORE_FILL_NAMES,
  type FillableStoreId,
  type FillCartItem,
} from "@/lib/fill-cart";
import {
  chosenSubstituteForLine,
  fillCartItemsWithSubstitutes,
  missingSubstituteHint,
  rankStoresWithSubstitutes,
  substituteBadgeLabel,
  type SubstituteCandidate,
  type SubstituteChoiceMap,
} from "@/lib/substitutes";
import {
  clearUsualBasket,
  loadUsualBasket,
  saveUsualBasket,
  usualBasketToItems,
  type UsualBasketItem,
} from "@/lib/usual-basket";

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
};

type ComparedLine = {
  barcode: string;
  name: string;
  qty: number;
  found: boolean;
  regularUnit: number | null;
  payableUnit: number | null;
  payableTotal: number | null;
  promoDescription: string | null;
  clubPromoDescription: string | null;
  unitPrice: number | null;
  unitPriceLabel: string | null;
  unitPriceText: string | null;
  substitutes: SubstituteCandidate[];
};

type StoreComparison = {
  storeId: string;
  nameHe: string;
  coverage: number;
  basketSize: number;
  fullCoverage: boolean;
  itemsSubtotal: number;
  deliveryFee: number | null;
  deliveryFeeStatus: "verified" | "estimated" | "unverified";
  minOrder: number | null;
  minOrderStatus: "verified" | "estimated" | "unverified";
  belowMinOrder: boolean;
  total: number | null;
  savingsVsHighestComplete: number | null;
  cheapestComplete: boolean;
  missing: Array<{ barcode: string; name: string }>;
  lines: ComparedLine[];
  available: boolean;
  substituteCount?: number;
};

const STORAGE_KEY = "grocery-compare-basket";

function ils(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(2)} ₪`;
}

function feeLabel(status: StoreComparison["deliveryFeeStatus"]): string {
  if (status === "verified") return "מאומת";
  if (status === "estimated") return "הערכה";
  return "לא אומת";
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

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

type CompareTab = "online" | "chp";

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
    <div
      data-qty-stepper
      className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent)] bg-white px-1 py-0.5"
    >
      <button
        type="button"
        aria-label="הפחתה"
        onClick={onDecrement}
        className="h-8 w-8 rounded-full text-lg leading-none text-[var(--accent)]"
      >
        −
      </button>
      <span data-qty-value className="w-6 text-center text-sm font-semibold">
        {qty}
      </span>
      <button
        type="button"
        aria-label="הוספה"
        onClick={onIncrement}
        className="h-8 w-8 rounded-full text-lg leading-none text-[var(--accent)]"
      >
        +
      </button>
    </div>
  );
}

function UnitPricePill({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  return (
    <span
      data-unit-price
      className="mt-1 inline-flex whitespace-nowrap rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]"
    >
      {text}
    </span>
  );
}

function shortStoreName(nameHe: string): string {
  return nameHe.replace(/\s*אונליין$/, "");
}

function isMobileClient(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  return window.matchMedia("(max-width: 767px)").matches;
}

function SubstituteCard({
  candidate,
  selected,
  onChoose,
  onCancel,
}: {
  candidate: SubstituteCandidate;
  selected: boolean;
  onChoose: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      data-substitute={candidate.barcode}
      className={`flex items-start gap-3 rounded-xl border px-3 py-2 ${
        selected
          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
          : "border-[var(--line)] bg-white"
      }`}
    >
      <ProductImage barcode={candidate.barcode} name={candidate.name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{candidate.name}</p>
        <p className="text-xs text-[var(--muted)]">
          {candidate.manufacturer || "יצרן לא צוין"}
          {candidate.unitDisplay ? ` · ${candidate.unitDisplay}` : ""}
        </p>
        <p className="mt-1 text-sm font-semibold">{ils(candidate.payableTotal)}</p>
        <UnitPricePill text={candidate.unitPriceText} />
        {candidate.promoDescription ? (
          <p className="mt-1 text-xs text-[var(--muted)]">מבצע: {candidate.promoDescription}</p>
        ) : null}
      </div>
      {selected ? (
        <button
          type="button"
          data-cancel-substitute={candidate.barcode}
          onClick={onCancel}
          className="shrink-0 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-semibold"
        >
          בטל תחליף
        </button>
      ) : (
        <button
          type="button"
          data-choose-substitute={candidate.barcode}
          onClick={onChoose}
          className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white"
        >
          בחר תחליף
        </button>
      )}
    </div>
  );
}

function MissingItemBlock({
  line,
  selectedBarcode,
  onChoose,
  onCancel,
}: {
  line: ComparedLine;
  selectedBarcode: string | undefined;
  onChoose: (substituteBarcode: string) => void;
  onCancel: () => void;
}) {
  const chosen = chosenSubstituteForLine(line, selectedBarcode);
  return (
    <div
      data-missing-item={line.barcode}
      className="rounded-xl border border-[var(--line)] bg-white px-3 py-2"
    >
      <div className="flex justify-between gap-3 text-sm">
        <span>{line.name}</span>
        <span className="text-[var(--warn)]">{chosen ? "תחליף נבחר" : "חסר"}</span>
      </div>
      {chosen ? (
        <p className="mt-1 text-xs text-[var(--muted)]">
          {line.name} → {chosen.name} (תחליף, לא התאמת ברקוד)
        </p>
      ) : null}
      {line.substitutes.length > 0 ? (
        <div className="mt-2 space-y-2">
          <p className="text-xs font-medium text-[var(--muted)]">תחליפים תואמים מהקטלוג של הרשת</p>
          {line.substitutes.map((candidate) => (
            <SubstituteCard
              key={candidate.barcode}
              candidate={candidate}
              selected={chosen?.barcode === candidate.barcode}
              onChoose={() => onChoose(candidate.barcode)}
              onCancel={onCancel}
            />
          ))}
        </div>
      ) : (
        <p className="mt-1 text-xs text-[var(--muted)]">אין תחליף תואם ברשת</p>
      )}
    </div>
  );
}

function StoreCard({
  store,
  expanded,
  choices,
  onToggle,
  onFillCart,
  onChooseSubstitute,
  onCancelSubstitute,
}: {
  store: StoreComparison;
  expanded: boolean;
  choices: Record<string, string>;
  onToggle: () => void;
  onFillCart?: (storeId: FillableStoreId, items: FillCartItem[]) => void;
  onChooseSubstitute: (missingBarcode: string, substituteBarcode: string) => void;
  onCancelSubstitute: (missingBarcode: string) => void;
}) {
  const fillItems = fillCartItemsWithSubstitutes(store.lines, choices);
  const canFill =
    Boolean(onFillCart) &&
    store.available &&
    isFillableStoreId(store.storeId) &&
    fillItems.length > 0;
  const missingLines = store.lines.filter((line) => !line.found);
  const hasSubstitute = missingLines.some((line) => line.substitutes.length > 0);
  const badge = substituteBadgeLabel(store.substituteCount ?? 0);
  return (
    <article
      data-store-id={store.storeId}
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{store.nameHe}</h3>
            {store.cheapestComplete && (
              <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs text-white">
                הכי זול
              </span>
            )}
            {!store.available && (
              <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs">
                אין נתונים חיים
              </span>
            )}
            {badge ? (
              <span
                data-substitute-badge={store.storeId}
                className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)]"
              >
                {badge}
              </span>
            ) : null}
            {store.belowMinOrder && (
              <span
                data-min-order-warning={store.storeId}
                className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-[var(--warn)]"
              >
                מתחת למינימום {ils(store.minOrder)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {store.coverage}/{store.basketSize} מוצרים נמצאו
            {store.fullCoverage ? " · כיסוי מלא" : " · כיסוי חלקי"}
          </p>
        </div>
        <div className="text-left">
          <p data-store-total={store.storeId} className="text-2xl font-bold">
            {ils(store.total)}
          </p>
          {store.savingsVsHighestComplete != null && store.savingsVsHighestComplete > 0 && (
            <p className="text-sm text-[var(--accent)]">
              חיסכון {ils(store.savingsVsHighestComplete)} מול הסל המלא היקר
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 grid gap-1 text-sm">
        <p>סכום מוצרים: {ils(store.itemsSubtotal)}</p>
        <p>
          דמי משלוח:{" "}
          {store.deliveryFee == null
            ? "לא ידוע / תלוי כתובת"
            : ils(store.deliveryFee)}{" "}
          <span className="text-[var(--muted)]">({feeLabel(store.deliveryFeeStatus)})</span>
        </p>
        {store.belowMinOrder && (
          <p className="font-medium text-[var(--warn)]">
            הסל נמוך ממינימום ההזמנה {ils(store.minOrder)} ({feeLabel(store.minOrderStatus)})
          </p>
        )}
      </div>
      {missingLines.length > 0 && (
        <div className="mt-3 space-y-2">
          <p data-missing-hint={store.storeId} className="text-sm text-[var(--warn)]">
            {missingSubstituteHint(missingLines.length, hasSubstitute)}
          </p>
          <p className="text-sm text-[var(--warn)]">
            חסרים: {store.missing.map((item) => item.name).join(", ")}
          </p>
          {missingLines.map((line) => (
            <MissingItemBlock
              key={line.barcode}
              line={line}
              selectedBarcode={choices[line.barcode]}
              onChoose={(substituteBarcode) => onChooseSubstitute(line.barcode, substituteBarcode)}
              onCancel={() => onCancelSubstitute(line.barcode)}
            />
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {canFill && isFillableStoreId(store.storeId) ? (
          <button
            type="button"
            data-fill-cart={store.storeId}
            onClick={() => onFillCart?.(store.storeId as FillableStoreId, fillItems)}
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
          >
            {fillCartButtonLabel(store.storeId)}
          </button>
        ) : null}
        <button
          type="button"
          className="text-sm font-medium text-[var(--accent)]"
          onClick={onToggle}
        >
          {expanded ? "הסתרת פירוט" : "פירוט פריטים"}
        </button>
      </div>
      {expanded && (
        <ul className="mt-3 space-y-2 text-sm">
          {store.lines.map((line) => {
            const chosen = chosenSubstituteForLine(line, choices[line.barcode]);
            return (
              <li
                key={line.barcode}
                className="rounded-xl border border-[var(--line)] bg-white px-3 py-2"
              >
                <div className="flex justify-between gap-3">
                  <span>{line.name}</span>
                  <span>
                    {line.found
                      ? ils(line.payableTotal)
                      : chosen
                        ? ils(chosen.payableTotal)
                        : "חסר"}
                  </span>
                </div>
                {line.found && (
                  <p className="text-xs text-[var(--muted)]">
                    מחיר רגיל {ils(line.regularUnit)}
                    {line.promoDescription
                      ? ` · מבצע: ${line.promoDescription} · אחרי הנחה ${ils(line.payableUnit)}`
                      : ""}
                    {line.clubPromoDescription
                      ? ` · מבצע מועדון (לא חושב): ${line.clubPromoDescription}`
                      : ""}
                  </p>
                )}
                {!line.found && chosen ? (
                  <p className="text-xs text-[var(--muted)]">
                    {line.name} → {chosen.name} · תחליף שנבחר, לא התאמת ברקוד
                  </p>
                ) : null}
                {line.found && line.unitPriceText ? (
                  <UnitPricePill text={line.unitPriceText} />
                ) : null}
                {!line.found && chosen?.unitPriceText ? (
                  <UnitPricePill text={chosen.unitPriceText} />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

export default function GroceryApp() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [status, setStatus] = useState<{ syncedAt: string; stores: StatusStore[] } | null>(
    null,
  );
  const [comparison, setComparison] = useState<StoreComparison[]>([]);
  const [substituteChoices, setSubstituteChoices] = useState<SubstituteChoiceMap>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [tab, setTab] = useState<CompareTab>("online");
  const [chpAddress, setChpAddress] = useState<ChpAddress | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [extVersion, setExtVersion] = useState<string | null>(null);
  const [userscriptVersion, setUserscriptVersion] = useState<string | null>(null);
  const [fillTarget, setFillTarget] = useState<{
    storeId: FillableStoreId;
    items: FillCartItem[];
  } | null>(null);
  const [fillStatus, setFillStatus] = useState<string | null>(null);
  const [pasteListOpen, setPasteListOpen] = useState(false);
  const [usualBasket, setUsualBasket] = useState<UsualBasketItem[] | null>(null);
  const [comparisonInView, setComparisonInView] = useState(true);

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
    setUsualBasket(loadUsualBasket());
    setHydrated(true);
    fetch("/api/status")
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus(null));

    const detected = document.documentElement.dataset.gcExtVersion;
    if (detected) setExtVersion(detected);
    const detectedUserscript = document.documentElement.dataset.gcUserscriptVersion;
    if (detectedUserscript) setUserscriptVersion(detectedUserscript);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; version?: string; ok?: boolean; status?: string };
      if (data?.type === "GC_EXT_READY" && data.version) {
        setExtVersion(data.version);
      }
      if (data?.type === "GC_USERSCRIPT_READY" && data.version) {
        setUserscriptVersion(data.version);
      }
      if (data?.type === "GC_FILL_STATUS") {
        if (data.status === "done") setFillStatus("המילוי הסתיים באתר הרשת.");
        if (data.status === "cancelled") setFillStatus("מילוי העגלה בוטל.");
        if (data.status === "running") {
          setFillStatus("פותח את אתר הרשת וממלא את העגלה...");
        }
        if (data.ok === false && data.status !== "cancelled") {
          setFillStatus("לא ניתן להתחיל את מילוי העגלה.");
        }
      }
    };
    window.addEventListener("message", onMessage);
    const readyTimer = window.setTimeout(() => {
      const lateExt = document.documentElement.dataset.gcExtVersion;
      if (lateExt) setExtVersion(lateExt);
      const lateUserscript = document.documentElement.dataset.gcUserscriptVersion;
      if (lateUserscript) setUserscriptVersion(lateUserscript);
    }, 250);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(readyTimer);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(basket));
    const params = new URLSearchParams();
    if (basket.length > 0) params.set("b", serializeBasket(basket));
    if (tab === "chp") params.set("tab", "chp");
    if (chpAddress) {
      params.set("addr", chpAddress.label);
      params.set("city", chpAddress.cityId);
      params.set("street", chpAddress.streetId);
    }
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}`;
    window.history.replaceState(null, "", next);
  }, [basket, hydrated, tab, chpAddress]);

  useEffect(() => {
    if (!hydrated) return;
    if (basket.length === 0) {
      setComparison([]);
      return;
    }
    const handle = window.setTimeout(() => {
      fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: basket.map(({ barcode, qty }) => ({ barcode, qty })),
        }),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("compare failed");
          return res.json();
        })
        .then((data: { stores: StoreComparison[] }) => {
          setComparison(
            data.stores.map((store) => ({
              ...store,
              lines: store.lines.map((line) => ({
                ...line,
                substitutes: line.substitutes ?? [],
              })),
            })),
          );
          setCompareError(null);
        })
        .catch(() => setCompareError("לא ניתן לחשב השוואה כרגע."));
    }, 120);
    return () => window.clearTimeout(handle);
  }, [basket, hydrated]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      setSearching(true);
      fetch(`/api/search?q=${encodeURIComponent(query.trim())}`)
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

  useEffect(() => {
    const node = document.getElementById("comparison");
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setComparisonInView(Boolean(entry?.isIntersecting)),
      { threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const addItem = useCallback((hit: { barcode: string; name?: string }) => {
    setBasket((prev) => addBasketItem(prev, hit));
    if (hit.name) setToast(`נוסף לסל: ${hit.name}`);
  }, []);

  const chooseSubstitute = useCallback(
    (storeId: string, missingBarcode: string, substituteBarcode: string) => {
      setSubstituteChoices((prev) => ({
        ...prev,
        [storeId]: { ...(prev[storeId] ?? {}), [missingBarcode]: substituteBarcode },
      }));
    },
    [],
  );

  const cancelSubstitute = useCallback((storeId: string, missingBarcode: string) => {
    setSubstituteChoices((prev) => {
      const storeChoices = { ...(prev[storeId] ?? {}) };
      delete storeChoices[missingBarcode];
      return { ...prev, [storeId]: storeChoices };
    });
  }, []);

  const changeQty = (barcode: string, delta: number) => {
    setBasket((prev) => changeBasketQty(prev, barcode, delta));
  };

  const clearSearch = () => {
    setQuery("");
    setHits([]);
  };

  const loadSample = async () => {
    const res = await fetch("/api/sample-basket");
    const data = (await res.json()) as {
      items: Array<{ barcode: string; qty: number; name: string }>;
    };
    setBasket(data.items.map((item) => ({ barcode: item.barcode, qty: item.qty, name: item.name })));
    setSubstituteChoices({});
  };

  const syncedCount = status?.stores.filter((store) => store.ok).length ?? 0;
  const freshness = status?.syncedAt
    ? new Date(status.syncedAt).toLocaleString("he-IL")
    : "טרם סונכרן";

  const rankedComparison = useMemo(
    () => rankStoresWithSubstitutes(comparison, substituteChoices),
    [comparison, substituteChoices],
  );
  const liveComparison = useMemo(
    () => rankedComparison.filter((store) => store.available),
    [rankedComparison],
  );
  const lockedComparison = useMemo(
    () => rankedComparison.filter((store) => !store.available),
    [rankedComparison],
  );
  const productCount = basketProductCount(basket);

  const namedBasket = useMemo(() => {
    return basket.map((item) => {
      const namedLine = comparison[0]?.lines.find((row) => row.barcode === item.barcode);
      let unitPriceText: string | null = null;
      let bestPayable: number | null = null;
      for (const store of liveComparison) {
        const line = store.lines.find((row) => row.barcode === item.barcode);
        if (!line?.found || !line.unitPriceText || line.payableUnit == null) continue;
        if (bestPayable == null || line.payableUnit < bestPayable) {
          bestPayable = line.payableUnit;
          unitPriceText = line.unitPriceText;
        }
      }
      return {
        ...item,
        name: item.name || namedLine?.name || item.barcode,
        unitPriceText,
      };
    });
  }, [basket, comparison, liveComparison]);

  const cheapestLiveStore = useMemo(() => {
    const complete = liveComparison.find((store) => store.cheapestComplete && store.total != null);
    if (complete) return complete;
    return liveComparison.find((store) => store.total != null) ?? null;
  }, [liveComparison]);

  const modalOpen = Boolean(fillTarget || pasteListOpen);
  const showMobileBar =
    hydrated && productCount >= 1 && !comparisonInView && !modalOpen;

  const saveCurrentAsUsual = () => {
    const saved = saveUsualBasket(basket);
    if (saved.length === 0) return;
    setUsualBasket(saved);
    setToast("נשמר כסל קבוע");
  };

  const loadSavedUsualBasket = () => {
    const saved = usualBasket ?? loadUsualBasket();
    if (!saved?.length) return;
    setBasket(usualBasketToItems(saved));
    setToast("הסל הקבוע נטען");
  };

  const resetUsualBasket = () => {
    clearUsualBasket();
    setUsualBasket(null);
    setToast("הסל הקבוע נמחק");
  };

  const handleFillCart = (storeId: FillableStoreId, items: FillCartItem[]) => {
    const scriptVersion =
      userscriptVersion || document.documentElement.dataset.gcUserscriptVersion || null;
    if (scriptVersion) {
      window.postMessage(
        { type: "GC_FILL_CART_USERSCRIPT", storeId, items },
        window.location.origin,
      );
      setFillStatus(`פותח את ${STORE_FILL_NAMES[storeId]} וממלא ${items.length} מוצרים...`);
      return;
    }
    const version = extVersion || document.documentElement.dataset.gcExtVersion || null;
    if (version && !isMobileClient()) {
      window.postMessage(
        { type: "GC_FILL_CART", storeId, items },
        window.location.origin,
      );
      setFillStatus(`פותח את ${STORE_FILL_NAMES[storeId]} וממלא ${items.length} מוצרים...`);
      return;
    }
    setFillTarget({ storeId, items });
  };

  return (
    <div
      className={`mx-auto min-h-screen max-w-6xl px-4 py-4 sm:px-6 ${
        showMobileBar ? "pb-28" : ""
      }`}
    >
      <header className="sticky top-0 z-20 mb-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm text-[var(--muted)]">Grocery Compare</p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              השוואת סל קניות
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {tab === "online"
                ? `משלוח אונליין · עודכן לאחרונה: ${freshness}`
                : "סניפים פיזיים לפי CHP · ללא דמי משלוח"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-basket-count
              onClick={() => {
                if (productCount > 0) scrollToId("basket");
              }}
              className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-semibold text-[var(--accent)]"
            >
              בסל: {productCount} מוצרים
            </button>
            {productCount > 0 && (
              <button
                type="button"
                data-jump-comparison
                onClick={() => scrollToId("comparison")}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-sm font-medium"
              >
                להשוואה
              </button>
            )}
            <button
              type="button"
              onClick={() => setStatusOpen((open) => !open)}
              className="rounded-full border border-[var(--line)] bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-medium text-[var(--accent)]"
            >
              כיסוי רשתות: {syncedCount}/{status?.stores.length ?? 10}
            </button>
          </div>
        </div>
        {toast && (
          <div
            role="status"
            aria-live="polite"
            data-toast
            className="toast-in mt-3 rounded-full bg-[var(--accent)] px-4 py-2 text-center text-sm font-medium text-white"
          >
            {toast}
          </div>
        )}
        {fillStatus ? (
          <div
            role="status"
            aria-live="polite"
            data-fill-cart-status
            className="toast-in mt-3 rounded-full bg-[var(--accent-soft)] px-4 py-2 text-center text-sm font-medium text-[var(--accent)]"
          >
            {fillStatus}
          </div>
        ) : null}
        {statusOpen && status && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {status.stores.map((store) => (
              <div
                key={store.id}
                className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{store.nameHe}</span>
                  <span className={store.ok ? "text-[var(--accent)]" : "text-[var(--warn)]"}>
                    {store.ok ? `${store.itemCount.toLocaleString("he-IL")} פריטים` : "לא זמין"}
                  </span>
                </div>
                {store.error && (
                  <p className="mt-1 text-xs text-[var(--muted)]">{store.error}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </header>

      <section className="mb-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
        <label className="mb-2 block text-sm font-medium" htmlFor="search">
          חיפוש מוצר לפי שם, יצרן או ברקוד
        </label>
        <div className="relative">
          <input
            id="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="לדוגמה: חלב תנובה או 729000"
            className="w-full rounded-xl border border-[var(--line)] bg-white py-3 pe-12 ps-3 outline-none ring-[var(--accent)] focus:ring-2"
            autoComplete="off"
          />
          {query.length > 0 && (
            <button
              type="button"
              data-clear-search
              aria-label="נקה"
              onClick={clearSearch}
              className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-lg text-[var(--muted)] hover:bg-[var(--accent-soft)]"
            >
              ×
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={loadSample}
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
          >
            סל שבועי לדוגמה
          </button>
          <button
            type="button"
            data-paste-list-open
            onClick={() => setPasteListOpen(true)}
            className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-sm font-semibold text-[var(--accent)]"
          >
            הדבק רשימה (וואטסאפ)
          </button>
          {basket.length > 0 && (
            <button
              type="button"
              onClick={() => {
              setBasket([]);
              setSubstituteChoices({});
            }}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-sm"
            >
              ניקוי הסל
            </button>
          )}
        </div>
        {searching && <p className="mt-3 text-sm text-[var(--muted)]">מחפש...</p>}
        {hits.length > 0 && (
          <ul
            data-search-results
            className="mt-3 max-h-[420px] overflow-y-auto divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-white"
          >
            {hits.map((hit) => {
              const qty = basketQty(basket, hit.barcode);
              const inBasket = qty > 0;
              return (
                <li
                  key={hit.barcode}
                  data-search-hit={hit.barcode}
                  data-in-basket={inBasket ? "true" : "false"}
                  className={`flex items-center gap-3 px-3 py-3 ${
                    inBasket ? "bg-[var(--accent-soft)]" : ""
                  }`}
                >
                  <ProductImage barcode={hit.barcode} name={hit.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{hit.name}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {hit.manufacturer || "יצרן לא צוין"} · {hit.unitDisplay || "יחידה לא צוינה"} ·{" "}
                      {hit.chainCount} רשתות · מ־{ils(hit.lowestPrice)}
                    </p>
                    <UnitPricePill text={hit.unitPriceText} />
                    {inBasket && (
                      <p className="mt-0.5 text-xs font-semibold text-[var(--accent)]">בסל</p>
                    )}
                  </div>
                  {inBasket ? (
                    <QtyStepper
                      qty={qty}
                      onDecrement={() => changeQty(hit.barcode, -1)}
                      onIncrement={() => changeQty(hit.barcode, 1)}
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
        )}
      </section>

      <section
        id="basket"
        className="mb-5 scroll-mt-28 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">הסל שלי</h2>
          <div className="flex flex-wrap items-center gap-2">
            {basket.length > 0 && (
              <button
                type="button"
                data-save-usual-basket
                onClick={saveCurrentAsUsual}
                className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]"
              >
                שמור כסל קבוע
              </button>
            )}
            {hydrated && usualBasket && usualBasket.length > 0 ? (
              <>
                <button
                  type="button"
                  data-load-usual-basket
                  onClick={loadSavedUsualBasket}
                  className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-medium"
                >
                  טען סל קבוע
                </button>
                <button
                  type="button"
                  data-clear-usual-basket
                  aria-label="מחיקת הסל הקבוע"
                  onClick={resetUsualBasket}
                  className="rounded-full border border-[var(--line)] px-2 py-1.5 text-xs text-[var(--muted)]"
                >
                  ×
                </button>
              </>
            ) : null}
          </div>
        </div>
        {namedBasket.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            הוסיפו מוצרים מהחיפוש, הדביקו רשימה מוואטסאפ, או טענו סל שבועי לדוגמה כדי לראות השוואה
            אמיתית.
          </p>
        ) : (
          <ul className="space-y-2">
            {namedBasket.map((item) => (
              <li
                key={item.barcode}
                data-basket-item={item.barcode}
                className="flex flex-col gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ProductImage barcode={item.barcode} name={item.name} size="md" />
                  <div className="min-w-0">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-xs text-[var(--muted)]">{item.barcode}</p>
                    <UnitPricePill text={item.unitPriceText} />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <QtyStepper
                    qty={item.qty}
                    onDecrement={() => changeQty(item.barcode, -1)}
                    onIncrement={() => changeQty(item.barcode, 1)}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setBasket((prev) => prev.filter((row) => row.barcode !== item.barcode));
                      setSubstituteChoices((prev) => {
                        const next: SubstituteChoiceMap = {};
                        for (const [storeId, choices] of Object.entries(prev)) {
                          const rest = { ...choices };
                          delete rest[item.barcode];
                          next[storeId] = rest;
                        }
                        return next;
                      });
                    }}
                    className="text-sm text-[var(--warn)]"
                  >
                    הסרה
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="comparison" className="scroll-mt-28">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">השוואת מחירים</h2>
          <div
            role="tablist"
            aria-label="סוג השוואה"
            className="inline-flex rounded-full border border-[var(--line)] bg-[var(--card)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "online"}
              data-tab="online"
              onClick={() => setTab("online")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                tab === "online" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
              }`}
            >
              משלוח אונליין
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "chp"}
              data-tab="chp"
              onClick={() => setTab("chp")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                tab === "chp" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
              }`}
            >
              סניפים פיזיים (CHP)
            </button>
          </div>
        </div>

        {tab === "online" ? (
          <>
            <h3 className="mb-3 text-base font-semibold">השוואת רשתות</h3>
            {compareError && <p className="mb-3 text-sm text-[var(--warn)]">{compareError}</p>}
            {basket.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">ההשוואה תופיע אחרי הוספת מוצרים לסל.</p>
            ) : (
              <div className="grid gap-3">
                {liveComparison.map((store) => (
                  <StoreCard
                    key={store.storeId}
                    store={store}
                    expanded={expanded === store.storeId}
                    choices={substituteChoices[store.storeId] ?? {}}
                    onToggle={() =>
                      setExpanded((current) => (current === store.storeId ? null : store.storeId))
                    }
                    onFillCart={handleFillCart}
                    onChooseSubstitute={(missingBarcode, substituteBarcode) =>
                      chooseSubstitute(store.storeId, missingBarcode, substituteBarcode)
                    }
                    onCancelSubstitute={(missingBarcode) =>
                      cancelSubstitute(store.storeId, missingBarcode)
                    }
                  />
                ))}
                {lockedComparison.length > 0 && (
                  <details className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
                    <summary className="cursor-pointer text-sm font-medium text-[var(--muted)]">
                      רשתות נוספות ללא נתונים זמינים כרגע ({lockedComparison.length})
                    </summary>
                    <div className="mt-3 grid gap-3">
                      {lockedComparison.map((store) => (
                        <StoreCard
                          key={store.storeId}
                          store={store}
                          expanded={expanded === store.storeId}
                          choices={substituteChoices[store.storeId] ?? {}}
                          onToggle={() =>
                            setExpanded((current) =>
                              current === store.storeId ? null : store.storeId,
                            )
                          }
                          onFillCart={handleFillCart}
                          onChooseSubstitute={(missingBarcode, substituteBarcode) =>
                            chooseSubstitute(store.storeId, missingBarcode, substituteBarcode)
                          }
                          onCancelSubstitute={(missingBarcode) =>
                            cancelSubstitute(store.storeId, missingBarcode)
                          }
                        />
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
          </>
        ) : (
          <ChpPanel basket={namedBasket} address={chpAddress} onAddressChange={setChpAddress} />
        )}
      </section>

      {pasteListOpen ? (
        <PasteListModal
          onClose={() => setPasteListOpen(false)}
          onAdd={(items) => {
            setBasket((prev) => mergeBasketItems(prev, items));
            setPasteListOpen(false);
            setToast(`נוספו לסל ${items.length} מוצרים מהרשימה`);
          }}
        />
      ) : null}

      {fillTarget ? (
        <FillCartModal
          storeId={fillTarget.storeId}
          items={fillTarget.items}
          onClose={() => setFillTarget(null)}
        />
      ) : null}

      <footer className="mt-8 pb-6 text-xs text-[var(--muted)]">
        מחירי משלוח אונליין נלקחים מקבצי שקיפות המחירים הרשמיים של הרשתות. מחירי סניפים פיזיים
        נלקחים מ-CHP ומוצגים ללא דמי משלוח. אין כאן הזמנה או תשלום. דמי משלוח מסומנים כמאומתים רק
        כשאומתו מול אתר הרשת.
      </footer>

      {showMobileBar ? (
        <div
          data-mobile-basket-bar
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--card)]/95 px-3 pt-2 shadow-[0_-8px_24px_rgba(28,25,23,0.08)] backdrop-blur md:hidden pb-[env(safe-area-inset-bottom)]"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 pb-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold">בסל: {productCount} מוצרים</p>
              <p className="truncate text-xs text-[var(--muted)]">
                {cheapestLiveStore?.total != null
                  ? `הכי זול: ${shortStoreName(cheapestLiveStore.nameHe)} · ${ils(cheapestLiveStore.total)}`
                  : "מחשב השוואה..."}
              </p>
            </div>
            <button
              type="button"
              data-mobile-jump-comparison
              onClick={() => scrollToId("comparison")}
              className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white"
            >
              להשוואה ↓
            </button>
          </div>
        </div>
      ) : null}

    </div>
  );
}
