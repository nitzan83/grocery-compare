"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import {
  FILL_RECOMMENDED_PILL,
  detectFillDevice,
  recommendedFillHint,
  recommendedFillTab,
  type FillModalTab,
} from "@/lib/fill-recommend";
import {
  completeExpressReturn,
  expressDoneCount,
  expressNextButtonLabel,
  expressProgressLabel,
  loadExpressProgress,
  loadSafariChecklist,
  markExpressAwaitingReturn,
  markExpressItemDone,
  nextExpressItem,
  readUserscriptVersion,
  safariChecklistProgress,
  saveExpressProgress,
  setSafariChecklistStep,
  type ExpressFillProgress,
  type SafariChecklistState,
  type SafariSetupStepId,
} from "@/lib/mobile-fill";
import {
  isValidRemoteFillCode,
  loadRemoteFillCode,
  normalizeRemoteFillCode,
  remoteFillStatusLabel,
  saveRemoteFillCode,
  type RemoteFillProgress,
  type RemoteFillStatus,
} from "@/lib/remote-fill-code";
import { MCP_ENDPOINT_URL } from "@/lib/public-app";

type ModalTab = FillModalTab;

type BasketHandoffUi = {
  token: string;
  url: string;
  expiresAt: string;
  prompt: string;
};

const STEP_COPY: Record<
  SafariSetupStepId,
  { title: string; body: string }
> = {
  directory: {
    title: "באפליקציית Userscripts",
    body: "פתחו את האפליקציה ולחצו Set Userscripts Directory (לבחור תיקייה ב-iCloud/iPhone — בלי זה הסקריפט לא נשמר!).",
  },
  "safari-extension": {
    title: "בהגדרות iPhone",
    body: "הגדרות ← Safari ← הרחבות ← Userscripts ← הפעילו וגם בחרו הרשה בכל האתרים (Allow on All Websites).",
  },
  "install-script": {
    title: "התקנת הסקריפט (2 דרכים קלות)",
    body: "אפשר להתקין ישר מ-Safari, או להדביק את הקוד באפליקציית Userscripts אם Safari מציג רק את הקוד.",
  },
};

function detectUserscriptVersion(): string | null {
  if (typeof document === "undefined") return null;
  return readUserscriptVersion(document.documentElement.dataset);
}

function browserFlags() {
  if (typeof navigator === "undefined") {
    return { ios: false, crios: false, mobile: false, chromiumDesktop: false };
  }
  return detectFillDevice({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  });
}

function TabIntro({
  summary,
  steps,
}: {
  summary: string;
  steps: readonly [string, string, string];
}) {
  return (
    <div className="space-y-2">
      <p data-fill-tab-summary className="text-sm leading-6">
        <span className="font-semibold">מה זה עושה: </span>
        {summary}
      </p>
      <ol data-fill-tab-steps className="list-decimal space-y-1 pr-5 text-sm leading-6">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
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
  const [tab, setTab] = useState<ModalTab>(() => recommendedFillTab(browserFlags()));
  const [recommendedTab, setRecommendedTab] = useState<ModalTab>(() =>
    recommendedFillTab(browserFlags()),
  );
  const [ios, setIos] = useState(false);
  const [crios, setCrios] = useState(false);
  const [userscriptVersion, setUserscriptVersion] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [checklist, setChecklist] = useState<SafariChecklistState>(loadSafariChecklist(null));
  const [progress, setProgress] = useState<ExpressFillProgress>({ done: {}, awaitingReturn: null });
  const [copied, setCopied] = useState<string | null>(null);
  const [remoteCode, setRemoteCode] = useState("");
  const [remoteEditing, setRemoteEditing] = useState(true);
  const [remoteJobId, setRemoteJobId] = useState<string | null>(null);
  const [remoteStatus, setRemoteStatus] = useState<RemoteFillStatus | null>(null);
  const [remoteProgress, setRemoteProgress] = useState<RemoteFillProgress | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [remoteSending, setRemoteSending] = useState(false);
  const [handoff, setHandoff] = useState<BasketHandoffUi | null>(null);
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [handoffPreview, setHandoffPreview] = useState<string | null>(null);
  const storeName = STORE_FILL_NAMES[storeId];
  const storeFillUrl = useMemo(() => buildStoreFillUrl(storeId, items), [storeId, items]);
  const doneCount = expressDoneCount(items, progress);
  const nextItem = nextExpressItem(items, progress);
  const checklistProgress = safariChecklistProgress(checklist);

  const refreshUserscript = useCallback(() => {
    setUserscriptVersion(detectUserscriptVersion());
  }, []);

  useEffect(() => {
    const flags = browserFlags();
    setIos(flags.ios);
    setCrios(flags.crios);
    const nextRecommended = recommendedFillTab(flags);
    setRecommendedTab(nextRecommended);
    setTab(nextRecommended);
    setChecklist(loadSafariChecklist(window.localStorage));
    setProgress(loadExpressProgress(window.localStorage, storeId, items));
    const savedCode = loadRemoteFillCode(window.localStorage);
    setRemoteCode(savedCode);
    setRemoteEditing(!savedCode);
    setHandoff(null);
    setHandoffError(null);
    setHandoffPreview(null);
    refreshUserscript();
  }, [items, refreshUserscript, storeId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onReady = () => refreshUserscript();
    window.addEventListener("keydown", onKey);
    window.addEventListener("gc-userscript-ready", onReady);
    document.addEventListener("gc-userscript-ready", onReady);
    const timer = window.setTimeout(refreshUserscript, 250);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("gc-userscript-ready", onReady);
      document.removeEventListener("gc-userscript-ready", onReady);
      window.clearTimeout(timer);
    };
  }, [onClose, refreshUserscript]);

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState && document.visibilityState !== "visible") return;
      setProgress((current) => {
        if (!current.awaitingReturn) return current;
        const next = completeExpressReturn(current);
        try {
          saveExpressProgress(window.localStorage, storeId, items, next);
        } catch {
          /* ignore */
        }
        return next;
      });
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [items, storeId]);

  const flashCopied = (key: string) => {
    setCopied(key);
    window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1800);
  };

  const updateProgress = (next: ExpressFillProgress) => {
    setProgress(next);
    try {
      saveExpressProgress(window.localStorage, storeId, items, next);
    } catch {
      /* ignore */
    }
  };

  const toggleChecklist = (stepId: SafariSetupStepId) => {
    try {
      setChecklist(setSafariChecklistStep(window.localStorage, stepId, !checklist[stepId]));
    } catch {
      setChecklist((current) => ({ ...current, [stepId]: !current[stepId] }));
    }
  };

  const recheckUserscript = () => {
    const version = detectUserscriptVersion();
    if (version) {
      setUserscriptVersion(version);
      return;
    }
    window.location.reload();
  };

  const copySafariLink = async () => {
    const ok = await copyText(window.location.href);
    if (ok) flashCopied("safari-link");
  };

  const copyUserscript = async () => {
    try {
      const response = await fetch(USERSCRIPT_DOWNLOAD_PATH);
      const source = await response.text();
      const ok = await copyText(source);
      if (ok) flashCopied("script");
    } catch {
      setCopied(null);
    }
  };

  const copyBarcode = async (barcode: string) => {
    const ok = await copyText(barcode);
    if (ok) flashCopied(`barcode:${barcode}`);
  };

  const persistRemoteCode = (value: string) => {
    const next = normalizeRemoteFillCode(value).slice(0, 6);
    setRemoteCode(next);
    if (isValidRemoteFillCode(next)) {
      saveRemoteFillCode(next, window.localStorage);
      setRemoteEditing(false);
    }
  };

  const dispatchRemoteFill = async () => {
    const code = normalizeRemoteFillCode(remoteCode);
    if (!isValidRemoteFillCode(code)) {
      setRemoteError("הזינו קוד חיבור בן 6 תווים מהמחשב.");
      setRemoteEditing(true);
      return;
    }
    saveRemoteFillCode(code, window.localStorage);
    setRemoteSending(true);
    setRemoteError(null);
    setRemoteStatus("pending");
    setRemoteProgress({ done: 0, total: items.length, currentItem: items[0]?.name ?? null });
    try {
      const res = await fetch("/api/remote-fill/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, storeId, items }),
      });
      const data = (await res.json()) as { jobId?: string; status?: RemoteFillStatus; error?: string };
      if (!res.ok || !data.jobId) {
        throw new Error(
          data.error === "pairing not found"
            ? "הקוד לא נמצא. צרו קוד חדש בתוסף במחשב."
            : data.error || "השליחה למחשב נכשלה",
        );
      }
      setRemoteJobId(data.jobId);
      setRemoteStatus(data.status || "pending");
    } catch (error) {
      setRemoteJobId(null);
      setRemoteStatus("error");
      setRemoteError(error instanceof Error ? error.message : "השליחה למחשב נכשלה");
    } finally {
      setRemoteSending(false);
    }
  };

  useEffect(() => {
    if (!remoteJobId || !isValidRemoteFillCode(remoteCode)) return;
    if (remoteStatus === "done" || remoteStatus === "error") return;
    let cancelled = false;
    const tick = async () => {
      try {
        const params = new URLSearchParams({ code: remoteCode, jobId: remoteJobId });
        const res = await fetch(`/api/remote-fill/status?${params.toString()}`, { cache: "no-store" });
        const data = (await res.json()) as {
          status?: RemoteFillStatus;
          progress?: RemoteFillProgress;
          error?: string | null;
        };
        if (cancelled) return;
        if (!res.ok) {
          setRemoteStatus("error");
          setRemoteError(data.error || "לא ניתן לקרוא את סטטוס המילוי");
          return;
        }
        if (data.status) setRemoteStatus(data.status);
        if (data.progress) setRemoteProgress(data.progress);
        if (data.status === "error") setRemoteError(data.error || "המילוי במחשב נכשל");
        else setRemoteError(null);
      } catch {
        if (!cancelled) setRemoteError("אין חיבור לשרת כרגע. ממשיכים לנסות...");
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [remoteCode, remoteJobId, remoteStatus]);

  const createAiHandoff = useCallback(async () => {
    setHandoffLoading(true);
    setHandoffError(null);
    try {
      const response = await fetch("/api/basket-handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          items: items.map((item) => ({
            barcode: item.barcode,
            quantity: item.qty,
            name: item.name,
          })),
        }),
      });
      const payload = (await response.json()) as BasketHandoffUi & { error?: string };
      if (!response.ok || !payload.token || !payload.url || !payload.prompt) {
        throw new Error(payload.error || "לא ניתן ליצור קישור לסוכן");
      }
      setHandoff({
        token: payload.token,
        url: payload.url,
        expiresAt: payload.expiresAt,
        prompt: payload.prompt,
      });
      try {
        const preview = await fetch(payload.url, { cache: "no-store" });
        if (preview.ok) {
          setHandoffPreview(JSON.stringify(await preview.json(), null, 2));
        } else {
          setHandoffPreview(null);
        }
      } catch {
        setHandoffPreview(null);
      }
    } catch (error) {
      setHandoff(null);
      setHandoffPreview(null);
      setHandoffError(error instanceof Error ? error.message : "לא ניתן ליצור קישור לסוכן");
    } finally {
      setHandoffLoading(false);
    }
  }, [items, storeId]);

  useEffect(() => {
    if (tab !== "ai" || handoff || handoffLoading || handoffError) return;
    void createAiHandoff();
  }, [createAiHandoff, handoff, handoffError, handoffLoading, tab]);

  const tabClass = (id: ModalTab) =>
    `flex min-h-11 min-w-0 flex-col items-center justify-center rounded-2xl px-1.5 py-2 text-center text-[11px] font-semibold leading-tight sm:px-3 sm:text-sm ${
      tab === id ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
    }`;

  const renderTabButton = (id: ModalTab, label: string) => {
    const recommended = recommendedTab === id;
    return (
      <button
        type="button"
        role="tab"
        aria-selected={tab === id}
        data-fill-tab={id}
        data-fill-recommended={recommended ? "true" : undefined}
        onClick={() => setTab(id)}
        className={tabClass(id)}
      >
        <span className="max-w-full break-words">{label}</span>
        {recommended ? (
          <span
            data-fill-recommended-pill
            className={`mt-1 max-w-full rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-tight ${
              tab === id ? "bg-white/20 text-white" : "bg-[var(--accent-soft)] text-[var(--accent)]"
            }`}
          >
            {FILL_RECOMMENDED_PILL}
          </span>
        ) : null}
      </button>
    );
  };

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
        className="max-h-[92vh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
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
            className="min-h-11 shrink-0 rounded-full border border-[var(--line)] px-3 py-2 text-sm"
          >
            סגירה
          </button>
        </div>

        <div
          role="tablist"
          aria-label="אופן מילוי העגלה"
          className="mt-4 grid grid-cols-2 gap-1 overflow-x-hidden rounded-2xl border border-[var(--line)] bg-white p-1 sm:grid-cols-3"
        >
          {renderTabButton("express", "מילוי מהיר")}
          {renderTabButton("desktop", "תוסף Chrome")}
          {renderTabButton("remote", "שלח למחשב")}
          {renderTabButton("ios", "Safari")}
          {renderTabButton("ai", "סוכן AI")}
        </div>
        {recommendedFillHint(recommendedTab) ? (
          <p data-fill-recommended-hint className="mt-2 text-xs text-[var(--muted)]">
            {recommendedFillHint(recommendedTab)}
          </p>
        ) : null}

        {tab === "express" ? (
          <section className="mt-4 space-y-3" data-fill-section="express">
            <h3 className="text-lg font-semibold">מילוי מהיר בנייד (בלי התקנות)</h3>
            <TabIntro
              summary="בלי התקנות — הכי מהיר. פותחים כל מוצר באתר הרשת, מוסיפים לעגלה, וחוזרים לכאן."
              steps={[
                "לחצו על המוצר הבא כדי לפתוח אותו באתר הרשת.",
                "הוסיפו אותו לעגלה בחשבון שלכם.",
                "חזרו לכאן והמשיכו עד שכל המוצרים מסומנים.",
              ]}
            />
            <div data-express-progress className="rounded-2xl border border-[var(--line)] bg-white p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold">
                <span>{expressProgressLabel(doneCount, items.length)}</span>
                <span className="text-[var(--muted)]">
                  {doneCount}/{items.length}
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-[var(--accent-soft)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width]"
                  style={{ width: `${items.length ? (doneCount / items.length) * 100 : 0}%` }}
                />
              </div>
            </div>
            {nextItem ? (
              <a
                data-express-next
                href={storeSearchUrl(storeId, nextItem.barcode)}
                target="_blank"
                rel="noreferrer"
                onClick={() => updateProgress(markExpressAwaitingReturn(progress, nextItem.barcode))}
                className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--accent)] px-4 py-3 text-center text-base font-bold text-white"
              >
                {expressNextButtonLabel(nextItem)}
              </a>
            ) : (
              <p
                data-express-complete
                className="rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-center text-sm font-semibold text-[var(--accent)]"
              >
                כל המוצרים סומנו. אפשר לעבור לעגלה ב{storeName} ולבדוק.
              </p>
            )}
            <ul className="space-y-2">
              {items.map((item) => {
                const done = Boolean(progress.done[item.barcode]);
                return (
                  <li
                    key={item.barcode}
                    data-fill-item={item.barcode}
                    className="flex items-start gap-3 rounded-xl border border-[var(--line)] bg-white px-3 py-3"
                  >
                    <button
                      type="button"
                      data-express-check={item.barcode}
                      aria-pressed={done}
                      aria-label={done ? `בטל סימון ${item.name}` : `סמן ${item.name} כנוסף`}
                      onClick={() => updateProgress(markExpressItemDone(progress, item.barcode, !done))}
                      className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-lg font-bold ${
                        done
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--line)] bg-white text-[var(--muted)]"
                      }`}
                    >
                      {done ? "✓" : ""}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium break-words">{item.name}</p>
                        <span
                          data-express-qty={item.barcode}
                          className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)]"
                        >
                          × {item.qty}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted)]">ברקוד {item.barcode}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          data-copy-barcode={item.barcode}
                          onClick={() => void copyBarcode(item.barcode)}
                          className="min-h-11 rounded-full border border-[var(--line)] px-3 py-2 text-sm font-semibold"
                        >
                          {copied === `barcode:${item.barcode}` ? "הברקוד הועתק" : "העתק ברקוד"}
                        </button>
                        <a
                          data-store-search-link={item.barcode}
                          href={storeSearchUrl(storeId, item.barcode)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() =>
                            updateProgress(markExpressAwaitingReturn(progress, item.barcode))
                          }
                          className="inline-flex min-h-11 items-center rounded-full px-3 py-2 text-sm font-semibold text-[var(--accent)]"
                        >
                          חיפוש ב{storeName}
                        </a>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {tab === "ios" ? (
          <section className="mt-4 space-y-3" data-fill-section="ios">
            <h3 className="text-lg font-semibold">מילוי אוטומטי (Safari)</h3>
            <TabIntro
              summary="ב-Safari באייפון מתקינים סקריפט קטן שממלא את העגלה אוטומטית בחשבון המחובר שלכם."
              steps={[
                "התקינו את אפליקציית Userscripts מה-App Store.",
                "הפעילו אותה בהגדרות Safari, כולל הרשאה לכל האתרים.",
                "התקינו את הסקריפט, רעננו את הדף, ולחצו התחל מילוי.",
              ]}
            />
            {crios ? (
              <div
                data-chrome-ios-callout
                className="rounded-2xl border border-[var(--warn)] bg-[#fff7ed] p-3 text-sm"
              >
                <p>
                  פתחת את האתר ב-Chrome. למילוי אוטומטי צריך לפתוח את הקישור ב-Safari (או להשתמש
                  במילוי המהיר בלי התקנות).
                </p>
                <button
                  type="button"
                  data-copy-safari-link
                  onClick={() => void copySafariLink()}
                  className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white"
                >
                  {copied === "safari-link" ? "הקישור הועתק" : "העתק קישור ל-Safari"}
                </button>
              </div>
            ) : null}

            {userscriptVersion ? (
              <div
                data-userscript-status="ready"
                className="rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-white"
              >
                ✅ הסקריפט מותקן ופעיל — מוכן למילוי אוטומטי!
              </div>
            ) : (
              <div
                data-userscript-status="missing"
                className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-semibold"
              >
                הסקריפט עדיין לא זוהה ב-Safari
              </div>
            )}

            {userscriptVersion && storeFillUrl ? (
              <a
                data-userscript-fill-link={storeId}
                href={storeFillUrl}
                className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--accent)] px-4 py-3 text-center text-base font-bold text-white"
              >
                התחל מילוי אוטומטי ב{storeName}
              </a>
            ) : null}

            {userscriptVersion ? (
              <button
                type="button"
                data-safari-help-toggle
                onClick={() => setHelpOpen((open) => !open)}
                className="text-sm font-semibold text-[var(--accent)]"
              >
                {helpOpen ? "הסתר עזרה" : "צריך עזרה?"}
              </button>
            ) : null}

            {!userscriptVersion || helpOpen ? (
              <div className="space-y-3" data-safari-setup>
                <p className="text-sm text-[var(--muted)]">
                  שלושה צעדים קצרים. סמנו כל שלב אחרי שביצעתם אותו — הסימון נשמר במכשיר.
                  {checklistProgress.done}/{checklistProgress.total} הושלמו.
                </p>
                <ol className="space-y-3">
                  {(Object.keys(STEP_COPY) as SafariSetupStepId[]).map((stepId, index) => {
                    const done = checklist[stepId];
                    const copy = STEP_COPY[stepId];
                    return (
                      <li
                        key={stepId}
                        data-safari-step={stepId}
                        className={`rounded-2xl border p-3 ${
                          done
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--line)] bg-white"
                        }`}
                      >
                        <button
                          type="button"
                          data-safari-step-toggle={stepId}
                          aria-pressed={done}
                          onClick={() => toggleChecklist(stepId)}
                          className="flex w-full items-start gap-3 text-right"
                        >
                          <span
                            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                              done
                                ? "bg-[var(--accent)] text-white"
                                : "border border-[var(--line)] bg-white"
                            }`}
                          >
                            {done ? "✓" : index + 1}
                          </span>
                          <span className="min-w-0">
                            <span className="block font-semibold">
                              {index + 1}. {copy.title}
                            </span>
                            <span className="mt-1 block text-sm text-[var(--muted)]">{copy.body}</span>
                          </span>
                        </button>
                        {stepId === "directory" ? (
                          <a
                            href={USERSCRIPTS_APP_STORE_URL}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                          >
                            Userscripts ב-App Store
                          </a>
                        ) : null}
                        {stepId === "install-script" ? (
                          <div className="mt-3 space-y-2 text-sm">
                            <p>
                              <span className="font-semibold">דרך א׳ (ישר מ-Safari):</span> לחצו{" "}
                              <span className="font-semibold">פתח קובץ סקריפט</span> ← בסרגל הכתובת של
                              Safari לחצו על אייקון ההרחבות (`AA` או הפאזל) ← Userscripts ← Install ←
                              חזרו לכאן ורעננו.
                            </p>
                            <p>
                              <span className="font-semibold">דרך ב׳ (הכי אמין אם Safari מראה קוד):</span>{" "}
                              לחצו <span className="font-semibold">העתק קוד סקריפט</span> ← פתחו את
                              אפליקציית Userscripts ← + ← הדביקו ושמרו ← חזרו לכאן ורעננו.
                            </p>
                            <div className="flex flex-col gap-2">
                              <a
                                data-userscript-download
                                href={USERSCRIPT_DOWNLOAD_PATH}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-12 items-center justify-center rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white"
                              >
                                פתח קובץ סקריפט
                              </a>
                              <button
                                type="button"
                                data-copy-userscript
                                onClick={() => void copyUserscript()}
                                className="inline-flex min-h-12 items-center justify-center rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-sm font-bold text-[var(--accent)]"
                              >
                                {copied === "script" ? "קוד הסקריפט הועתק" : "העתק קוד סקריפט"}
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
                <button
                  type="button"
                  data-recheck-userscript
                  onClick={recheckUserscript}
                  className="flex min-h-12 w-full items-center justify-center rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-bold"
                >
                  בדוק שוב אם פעיל
                </button>
                {!userscriptVersion && storeFillUrl ? (
                  <a
                    data-userscript-fill-link={storeId}
                    href={storeFillUrl}
                    className="flex min-h-12 items-center justify-center rounded-full border border-[var(--accent)] px-4 py-2 text-center text-sm font-semibold text-[var(--accent)]"
                  >
                    פתח ב{storeName} עם הסל (אם Userscripts כבר מותקן)
                  </a>
                ) : null}
                {!storeFillUrl ? (
                  <p className="text-sm text-[var(--warn)]">
                    רשימת המוצרים ארוכה מדי לקישור ישיר. השתמשו במילוי המהיר, או פצלו את הסל.
                  </p>
                ) : null}
              </div>
            ) : null}
            {ios ? null : (
              <p className="text-xs text-[var(--muted)]">
                המילוי האוטומטי ב-Userscripts מיועד ל-Safari באייפון. במחשב עדיף תוסף Chrome.
              </p>
            )}
          </section>
        ) : null}

        {tab === "desktop" ? (
          <section className="mt-4 space-y-3" data-fill-section="desktop">
            <h3 className="font-semibold">מילוי אוטומטי בקליק (תוסף Chrome)</h3>
            <TabIntro
              summary={`התוסף ממלא את כל העגלה ב${storeName} בחשבון המחובר שלכם, בלי תשלום.`}
              steps={[
                "הורידו את התוסף וחלצו את הקובץ למחשב.",
                "ב-Chrome פתחו את דף ההרחבות, הדליקו מצב מפתח, וטענו את התיקייה.",
                "רעננו את הדף ולחצו שוב על מלא עגלה.",
              ]}
            />
            <a
              data-extension-download
              href={EXTENSION_DOWNLOAD_PATH}
              download="grocery-compare-extension.zip"
              className="inline-flex min-h-12 items-center rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
            >
              הורדת התוסף
            </a>
            <p className="text-xs text-[var(--muted)]">
              בדף ההרחבות: <span className="font-medium">chrome://extensions</span> ← מצב מפתח ← טעינת
              פריט לא ארוז.
            </p>
          </section>
        ) : null}

        {tab === "remote" ? (
          <section className="mt-4 space-y-3" data-fill-section="remote">
            <h3 className="text-lg font-semibold">שלח למחשב (Chrome)</h3>
            <TabIntro
              summary="בונים סל בנייד, שולחים למחשב בלחיצה, והעגלה מתמלאת לבד בחשבון המחובר שלכם."
              steps={[
                "במחשב: התקינו את תוסף Chrome ולחצו צור קוד חיבור.",
                "בנייד: הזינו את הקוד בן 6 התווים.",
                `לחצו שליחה — העגלה תתמלא ב-Chrome במחשב ב${storeName}.`,
              ]}
            />
            <a
              data-extension-download
              href={EXTENSION_DOWNLOAD_PATH}
              download="grocery-compare-extension.zip"
              className="inline-flex min-h-12 items-center rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
            >
              הורדת תוסף Chrome המעודכן
            </a>
            {remoteEditing || !isValidRemoteFillCode(remoteCode) ? (
              <label className="block text-sm font-medium">
                קוד חיבור מהמחשב
                <input
                  data-remote-fill-code
                  value={remoteCode}
                  onChange={(event) => persistRemoteCode(event.target.value)}
                  inputMode="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={6}
                  placeholder="K7P9M2"
                  className="mt-2 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-3 text-center text-2xl font-bold tracking-[0.2em] outline-none ring-[var(--accent)] focus:ring-2"
                />
              </label>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-white px-3 py-3">
                <div>
                  <p className="text-xs text-[var(--muted)]">קוד החיבור השמור</p>
                  <p data-remote-fill-saved-code className="text-xl font-bold tracking-[0.18em]">
                    {remoteCode}
                  </p>
                </div>
                <button
                  type="button"
                  data-remote-fill-edit
                  onClick={() => setRemoteEditing(true)}
                  className="min-h-11 rounded-full border border-[var(--line)] px-3 py-2 text-sm font-semibold"
                >
                  שינוי קוד
                </button>
              </div>
            )}
            <button
              type="button"
              data-remote-fill-send
              onClick={() => void dispatchRemoteFill()}
              disabled={remoteSending || remoteStatus === "pending" || remoteStatus === "running"}
              className="flex min-h-14 w-full items-center justify-center rounded-2xl bg-[var(--accent)] px-4 py-3 text-center text-base font-bold text-white disabled:opacity-70"
            >
              שלח עגלה ל-Chrome במחשב
            </button>
            {remoteStatus || remoteError ? (
              <div
                data-remote-fill-status={remoteStatus || "error"}
                className={`rounded-2xl px-4 py-3 text-sm font-semibold break-words ${
                  remoteStatus === "done"
                    ? "bg-[var(--accent)] text-white"
                    : remoteStatus === "error"
                      ? "border border-[var(--warn)] bg-[#fff7ed] text-[var(--warn)]"
                      : "bg-[var(--accent-soft)] text-[var(--accent)]"
                }`}
              >
                {remoteStatus === "error" || (!remoteStatus && remoteError)
                  ? remoteError
                  : remoteFillStatusLabel(remoteStatus, remoteProgress, remoteError)}
              </div>
            ) : null}
          </section>
        ) : null}

        {tab === "ai" ? (
          <section className="mt-4 space-y-3" data-fill-section="ai">
            <h3 className="text-lg font-semibold">שלח לסוכן AI</h3>
            <TabIntro
              summary="מעתיקים פרומפט מוכן ל-Grok, Claude או ChatGPT כדי שהסוכן ימלא עבורכם את העגלה."
              steps={[
                "המתינו שהקישור והפרומפט יופיעו כאן.",
                "העתיקו את הפרומפט המוכן.",
                "הדביקו אותו ב-Grok, Claude או ChatGPT — הסוכן ממלא רק את העגלה.",
              ]}
            />
            {handoffLoading ? (
              <p data-ai-handoff-status="loading" className="text-sm text-[var(--muted)]">
                יוצרים קישור מאובטח לסוכן...
              </p>
            ) : null}
            {handoffError ? (
              <div className="space-y-2">
                <p data-ai-handoff-status="error" className="text-sm text-[var(--warn)]">
                  {handoffError}
                </p>
                <button
                  type="button"
                  data-ai-handoff-retry
                  onClick={() => {
                    setHandoffError(null);
                    void createAiHandoff();
                  }}
                  className="inline-flex min-h-12 items-center rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
                >
                  יצירת קישור לסוכן AI
                </button>
              </div>
            ) : null}
            {handoff ? (
              <>
                <p className="text-sm">
                  קישור הסל בתוקף עד {new Date(handoff.expiresAt).toLocaleString("he-IL")}
                </p>
                <a
                  data-ai-handoff-url
                  href={handoff.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block break-all rounded-2xl border border-[var(--line)] bg-white px-3 py-3 text-sm font-medium text-[var(--accent)]"
                >
                  {handoff.url}
                </a>
                <pre
                  data-ai-handoff-prompt
                  className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-[var(--line)] bg-white p-3 text-xs leading-5"
                >
                  {handoff.prompt}
                </pre>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    data-ai-copy-prompt
                    onClick={() => {
                      void copyText(handoff.prompt).then((ok) => {
                        if (ok) flashCopied("ai-prompt");
                        else setCopied("ai-copy-failed");
                      });
                    }}
                    className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-[var(--accent)] px-4 py-3 text-center text-sm font-bold text-white"
                  >
                    {copied === "ai-prompt" ? "הועתק!" : "העתק פרומפט לסוכן AI"}
                  </button>
                  <button
                    type="button"
                    data-ai-copy-mcp
                    onClick={() => {
                      void copyText(MCP_ENDPOINT_URL).then((ok) => {
                        if (ok) flashCopied("ai-mcp");
                        else setCopied("ai-copy-failed");
                      });
                    }}
                    className="flex min-h-12 w-full items-center justify-center rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-center text-sm font-bold text-[var(--accent)]"
                  >
                    {copied === "ai-mcp" ? "הועתק!" : "העתק כתובת MCP"}
                  </button>
                </div>
                <p data-ai-mcp-endpoint className="break-all text-xs text-[var(--muted)]">
                  {MCP_ENDPOINT_URL}
                </p>
                {copied === "ai-copy-failed" ? (
                  <p className="text-sm text-[var(--warn)]">ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית.</p>
                ) : null}
                <details data-ai-handoff-preview className="rounded-2xl border border-[var(--line)] bg-white p-3">
                  <summary className="cursor-pointer text-sm font-semibold">תצוגת JSON של הסל</summary>
                  <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs leading-5">
                    {handoffPreview || handoff.url}
                  </pre>
                </details>
              </>
            ) : null}
          </section>
        ) : null}

        <p
          data-fill-safety
          className="mt-4 rounded-2xl bg-[var(--accent-soft)] px-3 py-2 text-xs leading-5 text-[var(--accent)]"
        >
          אנחנו אף פעם לא מבצעים תשלום או הזמנה — אתם עוברים על העגלה ומאשרים בעצמכם באתר הרשת.
        </p>
      </div>
    </div>
  );
}
