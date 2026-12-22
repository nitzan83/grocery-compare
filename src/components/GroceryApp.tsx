"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ChpPanel from "@/components/ChpPanel";
import CoupleListPanel from "@/components/CoupleListPanel";
import DeliverySlotBar, { type DeliveryAddressForm } from "@/components/DeliverySlotBar";
import FillCartModal from "@/components/FillCartModal";
import InstallHomeScreen from "@/components/InstallHomeScreen";
import OnboardingGuide from "@/components/OnboardingGuide";
import PasteListModal from "@/components/PasteListModal";
import ProductImage from "@/components/ProductImage";
import SplitBasketCard from "@/components/SplitBasketCard";
import StoreCard, { type StoreCardLine, type StoreCardModel } from "@/components/StoreCard";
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
  cheapestOfferLabel,
  findCheapestOffers,
  refreshCompleteBadges,
  shortStoreName,
} from "@/lib/compare-ux";
import {
  STORE_FILL_NAMES,
  type FillableStoreId,
  type FillCartItem,
} from "@/lib/fill-cart";
import { isIosDevice, readUserscriptVersion } from "@/lib/mobile-fill";
import {
  loadOnboardingDismissed,
  saveOnboardingDismissed,
  shouldShowOnboardingGuide,
} from "@/lib/onboarding";
import { findBestTwoStoreSplit } from "@/lib/split-basket";
import {
  rankStoresWithSubstitutes,
  type SubstituteChoiceMap,
  type SwapChoiceMap,
} from "@/lib/substitutes";
import {
  clearUsualBasket,
  loadUsualBasket,
  saveUsualBasket,
  usualBasketToItems,
  type UsualBasketItem,
} from "@/lib/usual-basket";
import {
  clearCoupleListToken,
  loadCoupleListToken,
  loadCoupleNickname,
  saveCoupleListToken,
  saveCoupleNickname,
} from "@/lib/couple-list-client";
import { isValidCoupleListToken } from "@/lib/couple-list-token";
import type { CoupleList, CoupleListOp } from "@/lib/couple-list-store";
import { DELIVERY_ADDRESS_STORAGE_KEY } from "@/lib/delivery-slots/address";
import { fastestSortValue } from "@/lib/delivery-slots/ui";
import {
  isDeliveryStoreId,
  type DeliverySlotsResponse,
  type StoreDeliveryResult,
} from "@/lib/delivery-slots/types";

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

type ComparedLine = StoreCardLine & {
  unitPrice: number | null;
  unitPriceLabel: string | null;
};

type StoreComparison = StoreCardModel & {
  regularSubtotal?: number;
  lines: ComparedLine[];
  swapCount?: number;
};

const STORAGE_KEY = "gc_basket";
const LEGACY_STORAGE_KEY = "grocery-compare-basket";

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

function isMobileClient(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  return window.matchMedia("(max-width: 767px)").matches;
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
  const [swapChoices, setSwapChoices] = useState<SwapChoiceMap>({});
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
  const [coupleToken, setCoupleToken] = useState<string | null>(null);
  const [coupleList, setCoupleList] = useState<CoupleList | null>(null);
  const [coupleNickname, setCoupleNickname] = useState("");
  const [coupleCreating, setCoupleCreating] = useState(false);
  const [coupleSynced, setCoupleSynced] = useState(false);
  const [coupleError, setCoupleError] = useState<string | null>(null);
  const [deliveryForm, setDeliveryForm] = useState<DeliveryAddressForm>({
    city: "",
    street: "",
    houseNumber: "",
  });
  const [deliveryResult, setDeliveryResult] = useState<DeliverySlotsResponse | null>(null);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [hideUncovered, setHideUncovered] = useState(false);
  const [storeSort, setStoreSort] = useState<"cheap" | "fast">("cheap");
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [onboardingForcedOpen, setOnboardingForcedOpen] = useState(false);
  const previousBasketEmpty = useRef(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = parseBasketParam(params.get("b"));
    if (fromUrl.length > 0) {
      setBasket(fromUrl);
    } else {
      try {
        const stored = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
        if (stored) setBasket(JSON.parse(stored) as BasketItem[]);
      } catch {
        /* ignore */
      }
    }
    if (params.get("tab") === "chp") setTab("chp");
    setChpAddress(parseAddressParam(params));
    setUsualBasket(loadUsualBasket());
    try {
      const storedAddress = localStorage.getItem(DELIVERY_ADDRESS_STORAGE_KEY);
      if (storedAddress) {
        const parsed = JSON.parse(storedAddress) as Partial<DeliveryAddressForm>;
        setDeliveryForm({
          city: typeof parsed.city === "string" ? parsed.city : "",
          street: typeof parsed.street === "string" ? parsed.street : "",
          houseNumber: typeof parsed.houseNumber === "string" ? parsed.houseNumber : "",
        });
      }
    } catch {
      /* ignore */
    }
    const listFromUrl = params.get("list");
    const storedList = loadCoupleListToken();
    const nextToken = isValidCoupleListToken(listFromUrl)
      ? listFromUrl
      : storedList;
    if (nextToken) {
      setCoupleToken(nextToken);
      saveCoupleListToken(nextToken);
    }
    setCoupleNickname(loadCoupleNickname());
    setOnboardingDismissed(loadOnboardingDismissed());
    setHydrated(true);
    fetch("/api/status")
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus(null));

    const detected = document.documentElement.dataset.gcExtVersion;
    if (detected) setExtVersion(detected);
    const detectedUserscript = readUserscriptVersion(document.documentElement.dataset);
    if (detectedUserscript) setUserscriptVersion(detectedUserscript);
    const onUserscriptReady = (event: Event) => {
      const version = (event as CustomEvent<{ version?: string }>).detail?.version;
      if (version) setUserscriptVersion(version);
      else {
        const live = readUserscriptVersion(document.documentElement.dataset);
        if (live) setUserscriptVersion(live);
      }
    };
    window.addEventListener("gc-userscript-ready", onUserscriptReady);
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
      const lateUserscript = readUserscriptVersion(document.documentElement.dataset);
      if (lateUserscript) setUserscriptVersion(lateUserscript);
    }, 250);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("gc-userscript-ready", onUserscriptReady);
      window.clearTimeout(readyTimer);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(basket));
    const params = new URLSearchParams();
    const currentMode = new URLSearchParams(window.location.search).get("mode");
    if (currentMode === "pharma") params.set("mode", "pharma");
    if (coupleToken) params.set("list", coupleToken);
    else if (basket.length > 0) params.set("b", serializeBasket(basket));
    if (tab === "chp") params.set("tab", "chp");
    if (chpAddress) {
      params.set("addr", chpAddress.label);
      params.set("city", chpAddress.cityId);
      params.set("street", chpAddress.streetId);
    }
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}`;
    window.history.replaceState(null, "", next);
  }, [basket, hydrated, tab, chpAddress, coupleToken]);

  const comparisonBasket = useMemo(() => {
    if (!coupleList) return basket;
    return coupleList.items
      .filter((item) => !item.checked && item.barcode)
      .map((item) => ({
        barcode: item.barcode as string,
        qty: item.quantity,
        name: item.name,
      }));
  }, [basket, coupleList]);

  useEffect(() => {
    if (!hydrated) return;
    if (comparisonBasket.length === 0) {
      setComparison([]);
      return;
    }
    const handle = window.setTimeout(() => {
      fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: comparisonBasket.map(({ barcode, qty }) => ({ barcode, qty })),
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
                swapCandidate: line.swapCandidate ?? null,
                promoEnd: line.promoEnd ?? null,
                unitPrice: line.unitPrice ?? null,
                unitPriceLabel: line.unitPriceLabel ?? null,
              })),
            })),
          );
          setCompareError(null);
        })
        .catch(() => setCompareError("לא ניתן לחשב השוואה כרגע."));
    }, 120);
    return () => window.clearTimeout(handle);
  }, [comparisonBasket, hydrated]);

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

  const refreshCoupleList = useCallback(async (token: string) => {
    try {
      const res = await fetch(`/api/couple-list/${token}`, { cache: "no-store" });
      if (res.status === 404) {
        clearCoupleListToken();
        setCoupleToken(null);
        setCoupleList(null);
        setCoupleSynced(false);
        setCoupleError("הרשימה המשותפת לא נמצאה.");
        return;
      }
      if (!res.ok) throw new Error("load failed");
      const data = (await res.json()) as { list: CoupleList };
      setCoupleList(data.list);
      setCoupleSynced(true);
      setCoupleError(null);
    } catch {
      setCoupleSynced(false);
      setCoupleError("לא ניתן לסנכרן את הרשימה המשותפת כרגע.");
    }
  }, []);

  useEffect(() => {
    if (!hydrated || !coupleToken) return;
    void refreshCoupleList(coupleToken);
    const interval = window.setInterval(() => {
      void refreshCoupleList(coupleToken);
    }, 5000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshCoupleList(coupleToken);
    };
    const onFocus = () => {
      void refreshCoupleList(coupleToken);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [hydrated, coupleToken, refreshCoupleList]);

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

  const patchCoupleList = useCallback(
    async (op: CoupleListOp) => {
      if (!coupleToken) return;
      setCoupleSynced(false);
      const res = await fetch(`/api/couple-list/${coupleToken}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(op),
      });
      if (!res.ok) {
        setCoupleError("לא ניתן לעדכן את הרשימה המשותפת.");
        setCoupleSynced(false);
        return;
      }
      const data = (await res.json()) as { list: CoupleList };
      setCoupleList(data.list);
      setCoupleSynced(true);
      setCoupleError(null);
    },
    [coupleToken],
  );

  const addItem = useCallback((hit: { barcode: string; name?: string }) => {
    if (coupleToken) {
      void patchCoupleList({
        op: "add",
        item: {
          barcode: hit.barcode,
          name: hit.name || hit.barcode,
          quantity: 1,
          addedBy: coupleNickname || undefined,
        },
      });
      if (hit.name) setToast(`נוסף לרשימה: ${hit.name}`);
      return;
    }
    setBasket((prev) => addBasketItem(prev, hit));
    if (hit.name) setToast(`נוסף לסל: ${hit.name}`);
  }, [coupleToken, coupleNickname, patchCoupleList]);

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
    if (coupleToken && coupleList) {
      const row = coupleList.items.find((item) => !item.checked && item.barcode === barcode);
      if (!row) return;
      void patchCoupleList({ op: "update", id: row.id, quantity: row.quantity + delta });
      return;
    }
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
    const items = data.items.map((item) => ({ barcode: item.barcode, qty: item.qty, name: item.name }));
    if (coupleToken) {
      await patchCoupleList({
        op: "sync-from-basket",
        items,
        addedBy: coupleNickname || undefined,
      });
    } else {
      setBasket(items);
    }
    setSubstituteChoices({});
    setSwapChoices({});
  };

  const syncedCount = status?.stores.filter((store) => store.ok).length ?? 0;
  const freshness = status?.syncedAt
    ? new Date(status.syncedAt).toLocaleString("he-IL")
    : "טרם סונכרן";

  const rankedComparison = useMemo(() => {
    const ranked = rankStoresWithSubstitutes(comparison, substituteChoices, swapChoices);
    return refreshCompleteBadges(ranked.map((store) => ({ ...store })));
  }, [comparison, substituteChoices, swapChoices]);
  const liveComparison = useMemo(() => {
    const live = rankedComparison.filter((store) => store.available);
    const visible =
      hideUncovered && deliveryResult
        ? live.filter((store) => {
            if (!isDeliveryStoreId(store.storeId)) return true;
            return deliveryResult.stores[store.storeId]?.status !== "not_covered";
          })
        : live;
    if (storeSort !== "fast" || !deliveryResult) return visible;
    return [...visible].sort((a, b) => {
      const aScore = isDeliveryStoreId(a.storeId)
        ? fastestSortValue(deliveryResult.stores[a.storeId])
        : Number.POSITIVE_INFINITY;
      const bScore = isDeliveryStoreId(b.storeId)
        ? fastestSortValue(deliveryResult.stores[b.storeId])
        : Number.POSITIVE_INFINITY;
      return aScore - bScore;
    });
  }, [rankedComparison, hideUncovered, deliveryResult, storeSort]);
  const lockedComparison = useMemo(
    () => rankedComparison.filter((store) => !store.available),
    [rankedComparison],
  );
  const productCount = basketProductCount(comparisonBasket);

  const cheapestOffers = useMemo(() => findCheapestOffers(liveComparison), [liveComparison]);
  const twoStoreSplit = useMemo(
    () => findBestTwoStoreSplit(rankedComparison, substituteChoices, swapChoices),
    [rankedComparison, substituteChoices, swapChoices],
  );

  const namedBasket = useMemo(() => {
    return comparisonBasket.map((item) => {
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
        cheapestLabel: cheapestOfferLabel(cheapestOffers[item.barcode]),
      };
    });
  }, [comparisonBasket, comparison, liveComparison, cheapestOffers]);

  const cheapestLiveStore = useMemo(() => {
    const complete = liveComparison.find((store) => store.cheapestComplete && store.total != null);
    if (complete) return complete;
    return liveComparison.find((store) => store.total != null) ?? null;
  }, [liveComparison]);

  const modalOpen = Boolean(fillTarget || pasteListOpen);
  const showMobileBar =
    hydrated && productCount >= 1 && !comparisonInView && !modalOpen;
  const basketEmpty = comparisonBasket.length === 0;
  const showOnboarding = shouldShowOnboardingGuide({
    hydrated,
    dismissed: onboardingDismissed,
    basketEmpty,
    forcedOpen: onboardingForcedOpen,
  });

  useEffect(() => {
    if (!hydrated) return;
    if (previousBasketEmpty.current && !basketEmpty) {
      setOnboardingForcedOpen(false);
    }
    previousBasketEmpty.current = basketEmpty;
  }, [basketEmpty, hydrated]);

  const dismissOnboarding = () => {
    saveOnboardingDismissed();
    setOnboardingDismissed(true);
    setOnboardingForcedOpen(false);
  };

  const reopenOnboarding = () => {
    setOnboardingForcedOpen(true);
    window.requestAnimationFrame(() => {
      document.getElementById("onboarding-guide")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  };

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

  const persistDeliveryForm = (next: DeliveryAddressForm) => {
    setDeliveryForm(next);
    try {
      localStorage.setItem(DELIVERY_ADDRESS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const checkDeliverySlots = async (refresh = false) => {
    if (!deliveryForm.city.trim()) {
      setDeliveryError("יש להזין עיר");
      return;
    }
    persistDeliveryForm(deliveryForm);
    setDeliveryLoading(true);
    setDeliveryError(null);
    try {
      const res = await fetch("/api/delivery-slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city: deliveryForm.city.trim(),
          street: deliveryForm.street.trim() || undefined,
          houseNumber: deliveryForm.houseNumber.trim() || undefined,
          refresh,
        }),
      });
      const data = (await res.json()) as DeliverySlotsResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || "lookup failed");
      setDeliveryResult(data);
    } catch {
      setDeliveryError("לא ניתן לבדוק זמני משלוח כרגע.");
    } finally {
      setDeliveryLoading(false);
    }
  };

  const deliveryForStore = (storeId: string): StoreDeliveryResult | null => {
    if (!deliveryResult || !isDeliveryStoreId(storeId)) return null;
    return deliveryResult.stores[storeId] ?? null;
  };

  const handleFillCart = (storeId: FillableStoreId, items: FillCartItem[]) => {
    const ios = isIosDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
    if (ios || isMobileClient()) {
      setFillTarget({ storeId, items });
      return;
    }
    const scriptVersion =
      userscriptVersion || readUserscriptVersion(document.documentElement.dataset) || null;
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
      className={`mx-auto min-h-screen max-w-6xl overflow-x-hidden px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 ${
        showMobileBar
          ? "pb-[calc(7rem+env(safe-area-inset-bottom))]"
          : "pb-[max(1rem,env(safe-area-inset-bottom))]"
      }`}
    >
      <header className="sticky top-[env(safe-area-inset-top)] z-20 mb-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-sm">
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
              data-onboarding-toggle
              onClick={reopenOnboarding}
              className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-sm font-medium text-[var(--muted)]"
            >
              איך זה עובד?
            </button>
            <button
              type="button"
              data-couple-list-open
              onClick={() => scrollToId("couple-list")}
              title="רשימת קניות משותפת בלי חשבון"
              className="rounded-full border border-[var(--accent)] bg-white px-3 py-1.5 text-sm font-semibold text-[var(--accent)]"
            >
              {coupleToken ? "רשימה משותפת · מסונכרן" : "רשימה משותפת לזוג"}
            </button>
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

      {showOnboarding ? (
        <div id="onboarding-guide" className="scroll-mt-28">
          <OnboardingGuide onDismiss={dismissOnboarding} />
        </div>
      ) : null}

      <CoupleListPanel
        list={coupleList}
        token={coupleToken}
        nickname={coupleNickname}
        creating={coupleCreating}
        synced={coupleSynced}
        error={coupleError}
        onNicknameChange={(value) => setCoupleNickname(saveCoupleNickname(value))}
        onCreate={() => {
          void (async () => {
            setCoupleCreating(true);
            setCoupleError(null);
            try {
              const res = await fetch("/api/couple-list", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  title: "הקניות שלנו",
                  items: basket.map((item) => ({
                    barcode: item.barcode,
                    name: item.name,
                    qty: item.qty,
                  })),
                  addedBy: coupleNickname || undefined,
                }),
              });
              if (!res.ok) throw new Error("create failed");
              const data = (await res.json()) as { token: string; list: CoupleList };
              saveCoupleListToken(data.token);
              setCoupleToken(data.token);
              setCoupleList(data.list);
              setCoupleSynced(true);
              setToast("הרשימה המשותפת נוצרה");
            } catch {
              setCoupleError("לא ניתן ליצור רשימה משותפת כרגע.");
            } finally {
              setCoupleCreating(false);
            }
          })();
        }}
        onLeave={() => {
          clearCoupleListToken();
          setCoupleToken(null);
          setCoupleList(null);
          setCoupleSynced(false);
        }}
        onPatch={patchCoupleList}
        onMatchItem={async () => undefined}
      />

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
            data-sample-basket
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
            הדבק רשימה מוואטסאפ
          </button>
          {basket.length > 0 && (
            <button
              type="button"
              onClick={() => {
              setBasket([]);
              setSubstituteChoices({});
              setSwapChoices({});
            }}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-sm"
            >
              ניקוי הסל
            </button>
          )}
        </div>
        {showOnboarding ? null : (
          <p data-search-hint className="mt-2 text-xs text-[var(--muted)]">
            חפשו מוצר, הדביקו רשימה מוואטסאפ או מהערות, או טענו סל לדוגמה כדי להתחיל השוואה.
          </p>
        )}
        {searching && <p className="mt-3 text-sm text-[var(--muted)]">מחפש...</p>}
        {hits.length > 0 && (
          <ul
            data-search-results
            className="mt-3 max-h-[420px] overflow-y-auto divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-white"
          >
            {hits.map((hit) => {
              const qty = basketQty(comparisonBasket, hit.barcode);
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
            הסל ריק. הוסיפו מוצרים מהחיפוש כדי לראות מחירים אמיתיים.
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
                    {item.cheapestLabel ? (
                      <p
                        data-cheapest-store={cheapestOffers[item.barcode]?.storeId}
                        className="mt-1 inline-flex max-w-full rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]"
                      >
                        {item.cheapestLabel}
                      </p>
                    ) : null}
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
                      if (coupleToken && coupleList) {
                        const row = coupleList.items.find(
                          (entry) => !entry.checked && entry.barcode === item.barcode,
                        );
                        if (row) void patchCoupleList({ op: "remove", id: row.id });
                      } else {
                        setBasket((prev) => prev.filter((row) => row.barcode !== item.barcode));
                      }
                      setSubstituteChoices((prev) => {
                        const next: SubstituteChoiceMap = {};
                        for (const [storeId, choices] of Object.entries(prev)) {
                          const rest = { ...choices };
                          delete rest[item.barcode];
                          next[storeId] = rest;
                        }
                        return next;
                      });
                      setSwapChoices((prev) => {
                        const next: SwapChoiceMap = {};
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
        <p data-compare-mode-hint className="mb-4 text-xs text-[var(--muted)]">
          {tab === "online"
            ? "משלוח אונליין: מחיר כולל דמי משלוח, מינימום הזמנה, מבצעים ומוצרים חסרים."
            : "סניף פיזי לפי CHP: מחיר במדף, בלי דמי משלוח ובלי לערבב עם אונליין."}
        </p>

        {tab === "online" ? (
          <>
            <h3 className="mb-3 text-base font-semibold">השוואת רשתות</h3>
            <DeliverySlotBar
              value={deliveryForm}
              loading={deliveryLoading}
              error={deliveryError}
              hideUncovered={hideUncovered}
              onChange={persistDeliveryForm}
              onCheck={() => void checkDeliverySlots(false)}
              onHideUncoveredChange={setHideUncovered}
            />
            {deliveryResult ? (
              <div className="mb-3 flex flex-wrap gap-2" data-delivery-sort>
                <button
                  type="button"
                  data-sort-cheap
                  onClick={() => setStoreSort("cheap")}
                  className={`rounded-full border px-3 py-1.5 text-sm ${
                    storeSort === "cheap"
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--line)] bg-white"
                  }`}
                >
                  הכי זול
                </button>
                <button
                  type="button"
                  data-sort-fast
                  onClick={() => setStoreSort("fast")}
                  className={`rounded-full border px-3 py-1.5 text-sm ${
                    storeSort === "fast"
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--line)] bg-white"
                  }`}
                >
                  הכי מהיר
                </button>
              </div>
            ) : null}
            {compareError && <p className="mb-3 text-sm text-[var(--warn)]">{compareError}</p>}
            {comparisonBasket.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">ההשוואה תופיע אחרי הוספת מוצרים לסל.</p>
            ) : (
              <div className="grid gap-3">
                {twoStoreSplit ? <SplitBasketCard split={twoStoreSplit} /> : null}
                {liveComparison.map((store) => (
                  <StoreCard
                    key={store.storeId}
                    store={store}
                    expanded={expanded === store.storeId}
                    choices={substituteChoices[store.storeId] ?? {}}
                    swaps={swapChoices[store.storeId] ?? {}}
                    cheapestOffers={cheapestOffers}
                    delivery={deliveryForStore(store.storeId)}
                    deliveryLoading={deliveryLoading}
                    onRetryDelivery={() => void checkDeliverySlots(true)}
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
                    onSwap={(originalBarcode, swapBarcode) =>
                      setSwapChoices((prev) => ({
                        ...prev,
                        [store.storeId]: {
                          ...(prev[store.storeId] ?? {}),
                          [originalBarcode]: swapBarcode,
                        },
                      }))
                    }
                    onUndoSwap={(originalBarcode) =>
                      setSwapChoices((prev) => {
                        const storeSwaps = { ...(prev[store.storeId] ?? {}) };
                        delete storeSwaps[originalBarcode];
                        return { ...prev, [store.storeId]: storeSwaps };
                      })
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
                          swaps={swapChoices[store.storeId] ?? {}}
                          cheapestOffers={cheapestOffers}
                          delivery={deliveryForStore(store.storeId)}
                          deliveryLoading={deliveryLoading}
                          onRetryDelivery={() => void checkDeliverySlots(true)}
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
                          onSwap={(originalBarcode, swapBarcode) =>
                            setSwapChoices((prev) => ({
                              ...prev,
                              [store.storeId]: {
                                ...(prev[store.storeId] ?? {}),
                                [originalBarcode]: swapBarcode,
                              },
                            }))
                          }
                          onUndoSwap={(originalBarcode) =>
                            setSwapChoices((prev) => {
                              const storeSwaps = { ...(prev[store.storeId] ?? {}) };
                              delete storeSwaps[originalBarcode];
                              return { ...prev, [store.storeId]: storeSwaps };
                            })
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
            if (coupleToken) {
              void patchCoupleList({
                op: "sync-from-basket",
                items,
                addedBy: coupleNickname || undefined,
              });
            } else {
              setBasket((prev) => mergeBasketItems(prev, items));
            }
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
        <InstallHomeScreen />
      </footer>

      {showMobileBar ? (
        <div
          data-mobile-basket-bar
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--card)]/95 pt-2 shadow-[0_-8px_24px_rgba(28,25,23,0.08)] backdrop-blur md:hidden pb-[env(safe-area-inset-bottom)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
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
