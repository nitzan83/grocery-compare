import { isBelowMinOrder } from "./min-order";
import { roundMoney } from "./units";
import {
  chosenSubstituteForLine,
  chosenSwapForLine,
  type SubstitutePricedLine,
} from "./substitutes";

export const MIN_SPLIT_SAVINGS = 10;

export type SplitLine = {
  barcode: string;
  name: string;
  qty: number;
  payableTotal: number;
};

export type SplitStorePortion = {
  storeId: string;
  nameHe: string;
  itemCount: number;
  itemsSubtotal: number;
  deliveryFee: number;
  minOrder: number | null;
  belowMinOrder: boolean;
  total: number;
  lines: SplitLine[];
};

export type TwoStoreSplit = {
  stores: [SplitStorePortion, SplitStorePortion];
  combinedTotal: number;
  combinedDelivery: number;
  savings: number;
  baselineStoreId: string;
  baselineNameHe: string;
  baselineTotal: number;
};

export type SplitStoreInput = {
  storeId: string;
  nameHe: string;
  available: boolean;
  fullCoverage: boolean;
  itemsSubtotal: number;
  deliveryFee: number | null;
  minOrder: number | null;
  belowMinOrder: boolean;
  total: number | null;
  lines: Array<
    SubstitutePricedLine & {
      payableUnit?: number | null;
    }
  >;
};

function effectiveLine(
  line: SplitStoreInput["lines"][number],
  substituteChoices: Record<string, string> | undefined,
  swapChoices: Record<string, string> | undefined,
): SplitLine | null {
  const qty = Math.max(1, Math.floor(line.qty) || 1);
  if (line.found && line.payableTotal != null) {
    const swapped = chosenSwapForLine(line, swapChoices?.[line.barcode]);
    if (swapped) {
      return {
        barcode: swapped.barcode,
        name: swapped.name,
        qty,
        payableTotal: swapped.payableTotal,
      };
    }
    return {
      barcode: line.barcode,
      name: line.name,
      qty,
      payableTotal: line.payableTotal,
    };
  }
  const substitute = chosenSubstituteForLine(line, substituteChoices?.[line.barcode]);
  if (!substitute) return null;
  return {
    barcode: substitute.barcode,
    name: substitute.name,
    qty,
    payableTotal: substitute.payableTotal,
  };
}

function storeCanFulfill(
  store: SplitStoreInput,
  substituteChoices: Record<string, Record<string, string>>,
  swapChoices: Record<string, Record<string, string>>,
): boolean {
  if (store.lines.length === 0) return false;
  return store.lines.every((line) =>
    Boolean(
      effectiveLine(line, substituteChoices[store.storeId], swapChoices[store.storeId]),
    ),
  );
}

function isValidSingleStore(
  store: SplitStoreInput,
  substituteChoices: Record<string, Record<string, string>>,
  swapChoices: Record<string, Record<string, string>>,
): boolean {
  return (
    store.available &&
    storeCanFulfill(store, substituteChoices, swapChoices) &&
    store.deliveryFee != null &&
    store.total != null &&
    !store.belowMinOrder
  );
}

function assignPair(
  left: SplitStoreInput,
  right: SplitStoreInput,
  substituteChoices: Record<string, Record<string, string>>,
  swapChoices: Record<string, Record<string, string>>,
): TwoStoreSplit | null {
  if (left.deliveryFee == null || right.deliveryFee == null) return null;
  if (!left.available || !right.available) return null;

  const leftLines: SplitLine[] = [];
  const rightLines: SplitLine[] = [];
  const barcodes = left.lines.map((line) => line.barcode);

  for (const barcode of barcodes) {
    const leftLine = left.lines.find((line) => line.barcode === barcode);
    const rightLine = right.lines.find((line) => line.barcode === barcode);
    if (!leftLine || !rightLine) return null;
    const leftEffective = effectiveLine(
      leftLine,
      substituteChoices[left.storeId],
      swapChoices[left.storeId],
    );
    const rightEffective = effectiveLine(
      rightLine,
      substituteChoices[right.storeId],
      swapChoices[right.storeId],
    );
    if (!leftEffective && !rightEffective) return null;
    if (leftEffective && !rightEffective) {
      leftLines.push(leftEffective);
      continue;
    }
    if (rightEffective && !leftEffective) {
      rightLines.push(rightEffective);
      continue;
    }
    if (!leftEffective || !rightEffective) return null;
    if (rightEffective.payableTotal < leftEffective.payableTotal) {
      rightLines.push(rightEffective);
    } else if (leftEffective.payableTotal < rightEffective.payableTotal) {
      leftLines.push(leftEffective);
    } else if (right.deliveryFee < left.deliveryFee) {
      rightLines.push(rightEffective);
    } else {
      leftLines.push(leftEffective);
    }
  }

  if (leftLines.length === 0 || rightLines.length === 0) return null;

  const leftSubtotal = roundMoney(leftLines.reduce((sum, line) => sum + line.payableTotal, 0));
  const rightSubtotal = roundMoney(rightLines.reduce((sum, line) => sum + line.payableTotal, 0));
  if (isBelowMinOrder(left.minOrder, leftSubtotal) || isBelowMinOrder(right.minOrder, rightSubtotal)) {
    return null;
  }

  const leftPortion: SplitStorePortion = {
    storeId: left.storeId,
    nameHe: left.nameHe,
    itemCount: leftLines.length,
    itemsSubtotal: leftSubtotal,
    deliveryFee: left.deliveryFee,
    minOrder: left.minOrder,
    belowMinOrder: false,
    total: roundMoney(leftSubtotal + left.deliveryFee),
    lines: leftLines,
  };
  const rightPortion: SplitStorePortion = {
    storeId: right.storeId,
    nameHe: right.nameHe,
    itemCount: rightLines.length,
    itemsSubtotal: rightSubtotal,
    deliveryFee: right.deliveryFee,
    minOrder: right.minOrder,
    belowMinOrder: false,
    total: roundMoney(rightSubtotal + right.deliveryFee),
    lines: rightLines,
  };

  return {
    stores: [leftPortion, rightPortion],
    combinedTotal: roundMoney(leftPortion.total + rightPortion.total),
    combinedDelivery: roundMoney(left.deliveryFee + right.deliveryFee),
    savings: 0,
    baselineStoreId: "",
    baselineNameHe: "",
    baselineTotal: 0,
  };
}

export function findBestTwoStoreSplit(
  stores: SplitStoreInput[],
  substituteChoices: Record<string, Record<string, string>> = {},
  swapChoices: Record<string, Record<string, string>> = {},
): TwoStoreSplit | null {
  const eligible = stores.filter(
    (store) => store.available && store.deliveryFee != null && store.lines.length > 0,
  );
  const validSingles = stores.filter((store) =>
    isValidSingleStore(store, substituteChoices, swapChoices),
  );
  if (validSingles.length === 0) return null;
  const baseline = validSingles.reduce((best, store) =>
    (store.total ?? Number.POSITIVE_INFINITY) < (best.total ?? Number.POSITIVE_INFINITY)
      ? store
      : best,
  );
  if (baseline.total == null) return null;

  let best: TwoStoreSplit | null = null;
  for (let i = 0; i < eligible.length; i += 1) {
    for (let j = i + 1; j < eligible.length; j += 1) {
      const candidate = assignPair(
        eligible[i]!,
        eligible[j]!,
        substituteChoices,
        swapChoices,
      );
      if (!candidate) continue;
      const savings = roundMoney(baseline.total - candidate.combinedTotal);
      if (savings < MIN_SPLIT_SAVINGS) continue;
      const scored: TwoStoreSplit = {
        ...candidate,
        savings,
        baselineStoreId: baseline.storeId,
        baselineNameHe: baseline.nameHe,
        baselineTotal: baseline.total,
      };
      if (!best || scored.combinedTotal < best.combinedTotal) best = scored;
    }
  }
  return best;
}
