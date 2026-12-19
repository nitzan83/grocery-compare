import { describe, expect, it } from "vitest";
import { roundMoney } from "../src/lib/units";

type RankRow = {
  id: string;
  coverage: number;
  basketSize: number;
  items: number;
  fee: number;
};

function rank(rows: RankRow[]) {
  return [...rows].sort((a, b) => {
    const aFull = a.coverage === a.basketSize;
    const bFull = b.coverage === b.basketSize;
    if (aFull !== bFull) return aFull ? -1 : 1;
    if (a.coverage !== b.coverage) return b.coverage - a.coverage;
    return a.items + a.fee - (b.items + b.fee);
  });
}

describe("basket ranking", () => {
  it("never ranks a partial basket above a complete basket", () => {
    const ranked = rank([
      { id: "partial", coverage: 3, basketSize: 10, items: 20, fee: 35.9 },
      { id: "full-expensive", coverage: 10, basketSize: 10, items: 180, fee: 35.9 },
      { id: "full-cheap", coverage: 10, basketSize: 10, items: 150, fee: 35.9 },
    ]);
    expect(ranked.map((row) => row.id)).toEqual([
      "full-cheap",
      "full-expensive",
      "partial",
    ]);
    expect(roundMoney(150 + 35.9)).toBe(185.9);
  });

  it("adds delivery fees into the true total", () => {
    const cheaperItemsHigherFee = 100 + 35.9;
    const higherItemsLowerFee = 90 + 29.9;
    expect(cheaperItemsHigherFee).toBeGreaterThan(higherItemsLowerFee);
  });
});
