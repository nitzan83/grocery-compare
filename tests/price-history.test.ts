import { describe, expect, it } from "vitest";
import {
  attachPriceHistoryToStores,
  basketDeltaPillLabel,
  comparisonSinceLabel,
  computeBasketDelta,
  computeItemDelta,
  lookupBarcodeHistory,
  selectComparisonSnapshots,
  toJerusalemDate,
  type PriceSnapshot,
} from "../src/lib/price-history-shared";
import { loadPriceSnapshots, readHistoryIndex } from "../src/lib/price-history";

function snapshot(
  date: string,
  prices: PriceSnapshot["prices"],
  source = "fixture",
): PriceSnapshot {
  return {
    date,
    recordedAt: `${date}T08:00:00.000Z`,
    source,
    pricesUpdatedAt: `${date}T08:00:00.000Z`,
    prices,
  };
}

describe("price history comparison", () => {
  it("compares only barcodes present in both snapshots so missing items never fake a drop", () => {
    const baseline = snapshot("2026-12-19", {
      "1111111": { "rami-levy": 10 },
      "2222222": { "rami-levy": 20 },
    });
    const latest = snapshot("2026-12-20", {
      "1111111": { "rami-levy": 10 },
    });
    const result = computeBasketDelta({
      basket: [
        { barcode: "1111111", qty: 1 },
        { barcode: "2222222", qty: 1 },
      ],
      storeId: "rami-levy",
      latest,
      baseline,
      snapshotCount: 2,
    });
    expect(result.matchedItemCount).toBe(1);
    expect(result.basketDelta).toBe(0);
    expect(result.sinceDate).toBe("2026-12-19");
  });

  it("uses an exact DD.MM label until snapshots are at least 6 days apart", () => {
    expect(comparisonSinceLabel("2026-12-19", "2026-12-20")).toBe("מול 19.12");
    expect(comparisonSinceLabel("2026-12-15", "2026-12-20")).toBe("מול 15.12");
    expect(comparisonSinceLabel("2026-12-14", "2026-12-20")).toBe("מול השבוע שעבר");
    expect(basketDeltaPillLabel(-1.2, "מול 19.12")).toBe("↓ ירד ב-₪1.20 (מול 19.12)");
    expect(basketDeltaPillLabel(0.8, "מול 19.12")).toBe("↑ עלה ב-₪0.80 (מול 19.12)");
    expect(basketDeltaPillLabel(0.4, "מול 19.12")).toBeNull();
  });

  it("returns no fabricated deltas when fewer than 2 real snapshots exist", () => {
    const latest = snapshot("2026-12-20", {
      "1111111": { "rami-levy": 9.5 },
    });
    const selected = selectComparisonSnapshots([latest]);
    expect(selected.baseline).toBeNull();
    expect(selected.previous).toBeNull();

    const basket = computeBasketDelta({
      basket: [{ barcode: "1111111", qty: 1 }],
      storeId: "rami-levy",
      latest: selected.latest,
      baseline: selected.baseline,
      snapshotCount: 1,
    });
    expect(basket.basketDelta).toBeNull();
    expect(basket.sinceDate).toBeNull();
    expect(basket.sinceLabel).toBeNull();

    expect(
      computeItemDelta({
        barcode: "1111111",
        storeId: "rami-levy",
        latest: selected.latest,
        previous: selected.previous,
      }),
    ).toBeNull();

    const attached = attachPriceHistoryToStores(
      [
        {
          storeId: "rami-levy",
          lines: [{ barcode: "1111111", found: true }],
        },
      ],
      [{ barcode: "1111111", qty: 1 }],
      [latest],
    );
    expect(attached[0].priceHistory.basketDelta).toBeNull();
    expect(attached[0].priceHistory.snapshotCount).toBe(1);
    expect(attached[0].lines[0].priceDelta).toBeNull();
    expect(lookupBarcodeHistory([latest], "1111111").measurementNote).toBe(
      "מבוסס על 1 מדידות יומיות אמיתיות",
    );
    expect(lookupBarcodeHistory([], "1111111").snapshotCount).toBe(0);
    expect(lookupBarcodeHistory([], "1111111").stores).toEqual([]);
  });

  it("records item deltas only when the same barcode moved by at least ₪0.10", () => {
    const previous = snapshot("2026-12-19", {
      "1111111": { "rami-levy": 10 },
      "2222222": { "rami-levy": 5 },
    });
    const latest = snapshot("2026-12-20", {
      "1111111": { "rami-levy": 8.8 },
      "2222222": { "rami-levy": 5.05 },
    });
    expect(
      computeItemDelta({
        barcode: "1111111",
        storeId: "rami-levy",
        latest,
        previous,
      }),
    ).toEqual({
      deltaShekels: -1.2,
      deltaPct: -12,
      sinceDate: "2026-12-19",
      sinceLabel: "מול 19.12",
    });
    expect(
      computeItemDelta({
        barcode: "2222222",
        storeId: "rami-levy",
        latest,
        previous,
      }),
    ).toBeNull();
    expect(
      computeItemDelta({
        barcode: "3333333",
        storeId: "rami-levy",
        latest,
        previous,
      }),
    ).toBeNull();
  });

  it("converts real commit timestamps to Asia/Jerusalem calendar dates", () => {
    expect(toJerusalemDate("2026-12-19T15:44:56.000Z")).toBe("2026-12-19");
    expect(toJerusalemDate("2026-12-20T08:03:16.000Z")).toBe("2026-12-20");
    expect(toJerusalemDate("2026-12-20T22:30:00.000Z")).toBe("2026-12-21");
  });
});

describe("seeded real snapshot store", () => {
  it("loads only real daily snapshots already recorded from git prices", () => {
    const index = readHistoryIndex();
    const snapshots = loadPriceSnapshots();
    expect(index.snapshots.length).toBe(snapshots.length);
    expect(snapshots.length).toBeGreaterThanOrEqual(2);
    expect(snapshots.map((row) => row.date)).toEqual(index.snapshots.map((row) => row.date));
    expect(snapshots.map((row) => row.date).slice(0, 2)).toEqual(["2026-12-19", "2026-12-20"]);
    expect(snapshots.map((row) => row.date)).toContain("2026-12-21");
    for (const snapshot of snapshots) {
      expect(snapshot.source.startsWith("git:") || snapshot.source.startsWith("live-prices")).toBe(
        true,
      );
      expect(Object.keys(snapshot.prices).length).toBeGreaterThan(1000);
    }
    const lotus = lookupBarcodeHistory(snapshots, "5410126116953");
    const rami = lotus.stores.find((store) => store.storeId === "rami-levy");
    expect(rami?.points.slice(0, 2).map((point) => point.date)).toEqual([
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(rami?.points[0]?.price).toBe(19.7);
    expect(rami?.points[1]?.price).toBe(12.8);
    expect(rami?.points.find((point) => point.date === "2026-12-21")?.price).toBe(12.8);
  });
});
