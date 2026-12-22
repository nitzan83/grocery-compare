import type { FillCartItem, FillableStoreId } from "@/lib/fill-cart";

export const SAFARI_CHECKLIST_STORAGE_KEY = "gc_safari_userscript_checklist";
export const EXPRESS_FILL_STORAGE_PREFIX = "gc_express_fill";

export const SAFARI_SETUP_STEP_IDS = ["directory", "safari-extension", "install-script"] as const;
export type SafariSetupStepId = (typeof SAFARI_SETUP_STEP_IDS)[number];

export type SafariChecklistState = Record<SafariSetupStepId, boolean>;

export type ExpressFillProgress = {
  done: Record<string, boolean>;
  awaitingReturn: string | null;
};

export type FillStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function isIosDevice(userAgent = "", platform = "", maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return platform === "MacIntel" && maxTouchPoints > 1;
}

export function isIosChrome(userAgent = ""): boolean {
  return /CriOS/i.test(userAgent) && isIosDevice(userAgent);
}

export function isIosSafari(userAgent = ""): boolean {
  if (!isIosDevice(userAgent)) return false;
  return !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(userAgent);
}

export function emptySafariChecklist(): SafariChecklistState {
  return {
    directory: false,
    "safari-extension": false,
    "install-script": false,
  };
}

export function loadSafariChecklist(storage: FillStorage | null | undefined): SafariChecklistState {
  const empty = emptySafariChecklist();
  if (!storage) return empty;
  try {
    const raw = storage.getItem(SAFARI_CHECKLIST_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<SafariChecklistState>;
    return {
      directory: Boolean(parsed.directory),
      "safari-extension": Boolean(parsed["safari-extension"]),
      "install-script": Boolean(parsed["install-script"]),
    };
  } catch {
    return empty;
  }
}

export function saveSafariChecklist(
  storage: FillStorage,
  state: SafariChecklistState,
): SafariChecklistState {
  storage.setItem(SAFARI_CHECKLIST_STORAGE_KEY, JSON.stringify(state));
  return state;
}

export function setSafariChecklistStep(
  storage: FillStorage,
  stepId: SafariSetupStepId,
  done: boolean,
): SafariChecklistState {
  const next = { ...loadSafariChecklist(storage), [stepId]: done };
  return saveSafariChecklist(storage, next);
}

export function safariChecklistProgress(state: SafariChecklistState): {
  done: number;
  total: number;
  complete: boolean;
  nextStepId: SafariSetupStepId | null;
} {
  const done = SAFARI_SETUP_STEP_IDS.filter((id) => state[id]).length;
  const nextStepId = SAFARI_SETUP_STEP_IDS.find((id) => !state[id]) ?? null;
  return {
    done,
    total: SAFARI_SETUP_STEP_IDS.length,
    complete: done === SAFARI_SETUP_STEP_IDS.length,
    nextStepId,
  };
}

export function expressBasketFingerprint(items: FillCartItem[]): string {
  return items
    .map((item) => `${item.barcode}:${item.qty}`)
    .sort()
    .join(",");
}

export function expressFillStorageKey(storeId: FillableStoreId, items: FillCartItem[]): string {
  return `${EXPRESS_FILL_STORAGE_PREFIX}:${storeId}:${expressBasketFingerprint(items)}`;
}

export function emptyExpressProgress(): ExpressFillProgress {
  return { done: {}, awaitingReturn: null };
}

export function loadExpressProgress(
  storage: FillStorage | null | undefined,
  storeId: FillableStoreId,
  items: FillCartItem[],
): ExpressFillProgress {
  const empty = emptyExpressProgress();
  if (!storage) return empty;
  try {
    const raw = storage.getItem(expressFillStorageKey(storeId, items));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ExpressFillProgress>;
    const done: Record<string, boolean> = {};
    if (parsed.done && typeof parsed.done === "object") {
      for (const [barcode, value] of Object.entries(parsed.done)) {
        if (value) done[barcode] = true;
      }
    }
    return {
      done,
      awaitingReturn: typeof parsed.awaitingReturn === "string" ? parsed.awaitingReturn : null,
    };
  } catch {
    return empty;
  }
}

export function saveExpressProgress(
  storage: FillStorage,
  storeId: FillableStoreId,
  items: FillCartItem[],
  progress: ExpressFillProgress,
): ExpressFillProgress {
  storage.setItem(expressFillStorageKey(storeId, items), JSON.stringify(progress));
  return progress;
}

export function markExpressItemDone(
  progress: ExpressFillProgress,
  barcode: string,
  done = true,
): ExpressFillProgress {
  const nextDone = { ...progress.done };
  if (done) nextDone[barcode] = true;
  else delete nextDone[barcode];
  return {
    done: nextDone,
    awaitingReturn: progress.awaitingReturn === barcode ? null : progress.awaitingReturn,
  };
}

export function markExpressAwaitingReturn(
  progress: ExpressFillProgress,
  barcode: string,
): ExpressFillProgress {
  return { ...progress, awaitingReturn: barcode };
}

export function completeExpressReturn(progress: ExpressFillProgress): ExpressFillProgress {
  if (!progress.awaitingReturn) return progress;
  return markExpressItemDone(progress, progress.awaitingReturn, true);
}

export function expressDoneCount(items: FillCartItem[], progress: ExpressFillProgress): number {
  return items.filter((item) => progress.done[item.barcode]).length;
}

export function nextExpressItem(
  items: FillCartItem[],
  progress: ExpressFillProgress,
): FillCartItem | null {
  return items.find((item) => !progress.done[item.barcode]) ?? null;
}

export function expressProgressLabel(done: number, total: number): string {
  return `${done} מתוך ${total} בעגלה`;
}

export function expressNextButtonLabel(item: FillCartItem): string {
  return `פתח מוצר הבא בחנות (${item.name} × ${item.qty})`;
}

export function readUserscriptVersion(
  dataset: DOMStringMap | Record<string, string | undefined>,
): string | null {
  const version = dataset.gcUserscript || dataset.gcUserscriptVersion || "";
  return version.trim() ? version.trim() : null;
}
