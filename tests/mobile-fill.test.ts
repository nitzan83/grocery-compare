import { describe, expect, it } from "vitest";
import {
  SAFARI_SETUP_STEP_IDS,
  completeExpressReturn,
  emptySafariChecklist,
  expressDoneCount,
  expressNextButtonLabel,
  expressProgressLabel,
  isIosChrome,
  isIosDevice,
  isIosSafari,
  loadExpressProgress,
  loadSafariChecklist,
  markExpressAwaitingReturn,
  markExpressItemDone,
  nextExpressItem,
  readUserscriptVersion,
  safariChecklistProgress,
  saveExpressProgress,
  setSafariChecklistStep,
} from "../src/lib/mobile-fill";

function memoryStorage() {
  const data: Record<string, string> = {};
  return {
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key: string, value: string) {
      data[key] = String(value);
    },
  };
}

describe("iPhone browser detection", () => {
  const safariUa =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  const chromeUa =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";

  it("detects iPhone Safari and iPhone Chrome separately", () => {
    expect(isIosDevice(safariUa)).toBe(true);
    expect(isIosSafari(safariUa)).toBe(true);
    expect(isIosChrome(safariUa)).toBe(false);
    expect(isIosDevice(chromeUa)).toBe(true);
    expect(isIosChrome(chromeUa)).toBe(true);
    expect(isIosSafari(chromeUa)).toBe(false);
  });

  it("reads the live userscript dataset version", () => {
    expect(readUserscriptVersion({ gcUserscript: "1.1.0" })).toBe("1.1.0");
    expect(readUserscriptVersion({ gcUserscriptVersion: "1.1.0" })).toBe("1.1.0");
    expect(readUserscriptVersion({})).toBeNull();
  });
});

describe("Safari setup checklist progression", () => {
  it("starts empty, ticks each step, and reports the next incomplete step", () => {
    const storage = memoryStorage();
    let state = loadSafariChecklist(storage);
    expect(state).toEqual(emptySafariChecklist());
    expect(safariChecklistProgress(state)).toEqual({
      done: 0,
      total: 3,
      complete: false,
      nextStepId: "directory",
    });

    state = setSafariChecklistStep(storage, "directory", true);
    expect(safariChecklistProgress(state).done).toBe(1);
    expect(safariChecklistProgress(state).nextStepId).toBe("safari-extension");

    state = setSafariChecklistStep(storage, "safari-extension", true);
    expect(safariChecklistProgress(state).done).toBe(2);
    expect(safariChecklistProgress(state).nextStepId).toBe("install-script");

    state = setSafariChecklistStep(storage, "install-script", true);
    expect(safariChecklistProgress(state)).toEqual({
      done: 3,
      total: 3,
      complete: true,
      nextStepId: null,
    });
    expect(loadSafariChecklist(storage)).toEqual(state);
    expect(SAFARI_SETUP_STEP_IDS).toHaveLength(3);
  });
});

describe("Mobile Express checklist progression", () => {
  const items = [
    { barcode: "7290000066318", name: "חלב 3%", qty: 2 },
    { barcode: "7290014940901", name: "קוטג'", qty: 1 },
    { barcode: "7290004127329", name: "לחם", qty: 1 },
  ];

  it("advances to the next item after returning from the store and persists per basket", () => {
    const storage = memoryStorage();
    let progress = loadExpressProgress(storage, "carrefour", items);
    expect(nextExpressItem(items, progress)?.name).toBe("חלב 3%");
    expect(expressProgressLabel(0, 3)).toBe("0 מתוך 3 בעגלה");
    expect(expressNextButtonLabel(items[0])).toBe("פתח מוצר הבא בחנות (חלב 3% × 2)");

    progress = markExpressAwaitingReturn(progress, items[0].barcode);
    saveExpressProgress(storage, "carrefour", items, progress);
    progress = completeExpressReturn(loadExpressProgress(storage, "carrefour", items));
    saveExpressProgress(storage, "carrefour", items, progress);

    expect(expressDoneCount(items, progress)).toBe(1);
    expect(nextExpressItem(items, progress)?.barcode).toBe(items[1].barcode);
    expect(expressProgressLabel(1, 3)).toBe("1 מתוך 3 בעגלה");

    progress = markExpressItemDone(progress, items[1].barcode, true);
    progress = markExpressItemDone(progress, items[2].barcode, true);
    expect(nextExpressItem(items, progress)).toBeNull();
    expect(expressDoneCount(items, progress)).toBe(3);
  });
});
