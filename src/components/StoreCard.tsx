"use client";

import DeliverySlotPill from "@/components/DeliverySlotPill";
import PriceHistoryPopover from "@/components/PriceHistoryPopover";
import ProductImage from "@/components/ProductImage";
import { isDeliveryStoreId, type StoreDeliveryResult } from "@/lib/delivery-slots/types";
import {
  cheapestOfferLabel,
  formatPromoEndBadge,
  promoSavingsLabel,
  type CheapestOffer,
} from "@/lib/compare-ux";
import {
  fillCartButtonLabel,
  isFillableStoreId,
  type FillableStoreId,
  type FillCartItem,
} from "@/lib/fill-cart";
import { minOrderGapLabel } from "@/lib/min-order";
import {
  basketDeltaPillLabel,
  itemDeltaBadgeLabel,
  type ItemPriceDelta,
  type StoreBasketDelta,
} from "@/lib/price-history-shared";
import {
  chosenSubstituteForLine,
  chosenSwapForLine,
  fillCartItemsWithSubstitutes,
  missingSubstituteHint,
  substituteBadgeLabel,
  type SubstituteCandidate,
  type SwapCandidate,
} from "@/lib/substitutes";

export type StoreCardLine = {
  barcode: string;
  name: string;
  qty: number;
  found: boolean;
  regularUnit: number | null;
  payableUnit: number | null;
  payableTotal: number | null;
  promoDescription: string | null;
  promoEnd: string | null;
  clubPromoDescription: string | null;
  unitPriceText: string | null;
  unitPrice?: number | null;
  unitPriceLabel?: string | null;
  substitutes: SubstituteCandidate[];
  swapCandidate: SwapCandidate | null;
  priceDelta?: ItemPriceDelta | null;
};

export type StoreCardModel = {
  storeId: string;
  nameHe: string;
  coverage: number;
  basketSize: number;
  fullCoverage: boolean;
  itemsSubtotal: number;
  promoSavings?: number;
  deliveryFee: number | null;
  deliveryFeeStatus: "verified" | "estimated" | "unverified";
  minOrder: number | null;
  minOrderStatus: "verified" | "estimated" | "unverified";
  belowMinOrder: boolean;
  total: number | null;
  savingsVsHighestComplete: number | null;
  cheapestComplete: boolean;
  missing: Array<{ barcode: string; name: string }>;
  lines: StoreCardLine[];
  available: boolean;
  substituteCount?: number;
  swapCount?: number;
  priceHistory?: StoreBasketDelta | null;
  channel?: "online" | "in-store";
  badgeHe?: string;
  updatedAt?: string;
  searchUrl?: string;
  sourceNote?: string;
};

function ils(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(2)} ₪`;
}

function feeLabel(status: StoreCardModel["deliveryFeeStatus"]): string {
  if (status === "verified") return "מאומת";
  if (status === "estimated") return "הערכה";
  return "לא אומת";
}

function BasketDeltaPill({ history }: { history: StoreBasketDelta | null | undefined }) {
  const label = basketDeltaPillLabel(history?.basketDelta, history?.sinceLabel);
  if (!label || history?.basketDelta == null) return null;
  const cheaper = history.basketDelta < 0;
  return (
    <span
      data-basket-delta={history.basketDelta}
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
        cheaper ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-amber-100 text-amber-900"
      }`}
    >
      {label}
    </span>
  );
}

function ItemDeltaBadge({ delta }: { delta: ItemPriceDelta | null | undefined }) {
  if (!delta) return null;
  const cheaper = delta.deltaShekels < 0;
  return (
    <span
      data-item-delta={delta.deltaShekels}
      title={delta.sinceLabel}
      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        cheaper ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-amber-100 text-amber-900"
      }`}
    >
      {itemDeltaBadgeLabel(delta.deltaShekels)}
    </span>
  );
}

function UnitPricePill({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  return (
    <span
      data-unit-price
      className="mt-1 inline-flex max-w-full whitespace-nowrap rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]"
    >
      {text}
    </span>
  );
}

function PromoEndBadge({ end }: { end: string | null | undefined }) {
  const label = formatPromoEndBadge(end);
  if (!label) return null;
  return (
    <span
      data-promo-end
      className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]"
    >
      {label}
    </span>
  );
}

function CheapestChip({ offer }: { offer: CheapestOffer | undefined }) {
  const label = cheapestOfferLabel(offer);
  if (!label) return null;
  return (
    <span
      data-cheapest-store={offer?.storeId}
      className="inline-flex max-w-full rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]"
    >
      {label}
    </span>
  );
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
        <p className="break-words font-medium">{candidate.name}</p>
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
  line: StoreCardLine;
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
        <span className="min-w-0 break-words">{line.name}</span>
        <span className="shrink-0 text-[var(--warn)]">{chosen ? "תחליף נבחר" : "חסר"}</span>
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

function SwapSaveControl({
  line,
  swapped,
  onSwap,
  onUndo,
}: {
  line: StoreCardLine;
  swapped: SwapCandidate | null;
  onSwap: () => void;
  onUndo: () => void;
}) {
  const candidate = line.swapCandidate;
  if (!candidate) return null;
  if (swapped) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--muted)]">
          הוחלף ב־{swapped.name} · {ils(swapped.payableTotal)}
        </span>
        <button
          type="button"
          data-undo-swap={line.barcode}
          onClick={onUndo}
          className="rounded-full border border-[var(--line)] px-2.5 py-1 text-xs font-semibold"
        >
          בטל החלפה
        </button>
      </div>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button
        type="button"
        data-swap-save={line.barcode}
        onClick={onSwap}
        className="rounded-full bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-white"
      >
        החלף וחסוך ₪{candidate.savings.toFixed(2)}
      </button>
      <span className="min-w-0 break-words text-xs text-[var(--muted)]">
        {candidate.name} · {ils(candidate.payableTotal)}
      </span>
    </div>
  );
}

export default function StoreCard({
  store,
  expanded,
  choices,
  swaps,
  cheapestOffers,
  onToggle,
  onFillCart,
  onChooseSubstitute,
  onCancelSubstitute,
  onSwap,
  onUndoSwap,
  delivery,
  deliveryLoading,
  onRetryDelivery,
}: {
  store: StoreCardModel;
  expanded: boolean;
  choices: Record<string, string>;
  swaps: Record<string, string>;
  cheapestOffers: Record<string, CheapestOffer>;
  onToggle: () => void;
  onFillCart?: (storeId: FillableStoreId, items: FillCartItem[]) => void;
  onChooseSubstitute: (missingBarcode: string, substituteBarcode: string) => void;
  onCancelSubstitute: (missingBarcode: string) => void;
  onSwap: (originalBarcode: string, swapBarcode: string) => void;
  onUndoSwap: (originalBarcode: string) => void;
  delivery?: StoreDeliveryResult | null;
  deliveryLoading?: boolean;
  onRetryDelivery?: () => void;
}) {
  const fillItems = fillCartItemsWithSubstitutes(store.lines, choices, swaps);
  const canFill =
    Boolean(onFillCart) &&
    store.available &&
    isFillableStoreId(store.storeId) &&
    fillItems.length > 0;
  const missingLines = store.lines.filter((line) => !line.found);
  const hasSubstitute = missingLines.some((line) => line.substitutes.length > 0);
  const badge = substituteBadgeLabel(store.substituteCount ?? 0);
  const minGap = minOrderGapLabel(store.minOrder, store.itemsSubtotal);
  const savingsLabel = promoSavingsLabel(store.promoSavings);

  return (
    <article
      data-store-id={store.storeId}
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{store.nameHe}</h3>
            {store.badgeHe ? (
              <span
                data-channel-badge={store.channel ?? store.storeId}
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  store.channel === "in-store"
                    ? "bg-amber-100 text-amber-900"
                    : "bg-[var(--accent-soft)] text-[var(--accent)]"
                }`}
              >
                {store.badgeHe}
              </span>
            ) : null}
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
            {minGap ? (
              <span
                data-min-order-warning={store.storeId}
                data-min-order-gap={store.storeId}
                className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-[var(--warn)]"
              >
                {minGap}
              </span>
            ) : null}
            <BasketDeltaPill history={store.priceHistory} />
          </div>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {store.coverage}/{store.basketSize} מוצרים נמצאו
            {store.fullCoverage ? " · כיסוי מלא" : " · כיסוי חלקי"}
          </p>
          {isDeliveryStoreId(store.storeId) ? (
            <DeliverySlotPill
              result={delivery ?? null}
              loading={deliveryLoading}
              onRetry={onRetryDelivery}
            />
          ) : null}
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
        {savingsLabel ? (
          <p data-promo-savings={store.storeId} className="font-medium text-[var(--accent)]">
            {savingsLabel}
          </p>
        ) : null}
        {store.channel === "in-store" ? (
          <p data-instore-note={store.storeId}>
            {store.sourceNote || "מחיר סניף · ללא דמי משלוח"}
          </p>
        ) : (
          <p>
            דמי משלוח:{" "}
            {store.deliveryFee == null
              ? "לא ידוע / תלוי כתובת"
              : ils(store.deliveryFee)}{" "}
            <span className="text-[var(--muted)]">({feeLabel(store.deliveryFeeStatus)})</span>
          </p>
        )}
        {store.updatedAt ? (
          <p className="text-xs text-[var(--muted)]" data-store-updated={store.storeId}>
            עודכן: {new Date(store.updatedAt).toLocaleString("he-IL")}
          </p>
        ) : null}
        {store.sourceNote && store.channel !== "in-store" ? (
          <p className="text-xs text-[var(--muted)]">{store.sourceNote}</p>
        ) : null}
        {minGap ? (
          <p data-min-order-gap-detail={store.storeId} className="font-medium text-[var(--warn)]">
            {minGap} ({feeLabel(store.minOrderStatus)})
          </p>
        ) : null}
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
            const swapped = chosenSwapForLine(line, swaps[line.barcode]);
            const displayName = swapped?.name ?? line.name;
            const displayTotal = line.found
              ? swapped?.payableTotal ?? line.payableTotal
              : chosen
                ? chosen.payableTotal
                : null;
            const promoDescription = swapped?.promoDescription ?? line.promoDescription;
            const promoEnd = swapped?.promoEnd ?? line.promoEnd;
            const unitPriceText = swapped?.unitPriceText ?? line.unitPriceText;
            return (
              <li
                key={line.barcode}
                data-store-line={line.barcode}
                className="rounded-xl border border-[var(--line)] bg-white px-3 py-2"
              >
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{displayName}</span>
                  <span className="shrink-0">
                    {line.found || chosen ? ils(displayTotal) : "חסר"}
                  </span>
                </div>
                {line.found && (
                  <p className="text-xs text-[var(--muted)]">
                    מחיר רגיל {ils(swapped?.regularUnit ?? line.regularUnit)}
                    {promoDescription
                      ? ` · מבצע: ${promoDescription} · אחרי הנחה ${ils(swapped?.payableUnit ?? line.payableUnit)}`
                      : ""}
                    {line.clubPromoDescription
                      ? ` · מבצע מועדון (לא חושב): ${line.clubPromoDescription}`
                      : ""}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {line.found && promoDescription ? <PromoEndBadge end={promoEnd} /> : null}
                  <CheapestChip offer={cheapestOffers[line.barcode]} />
                  {line.found && !swapped ? <ItemDeltaBadge delta={line.priceDelta} /> : null}
                  {line.found ? <PriceHistoryPopover barcode={line.barcode} name={displayName} /> : null}
                </div>
                {!line.found && chosen ? (
                  <p className="text-xs text-[var(--muted)]">
                    {line.name} → {chosen.name} · תחליף שנבחר, לא התאמת ברקוד
                  </p>
                ) : null}
                {line.found && unitPriceText ? <UnitPricePill text={unitPriceText} /> : null}
                {store.searchUrl && line.found ? (
                  <a
                    href={`${store.searchUrl}${encodeURIComponent(line.barcode)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex text-xs font-medium text-[var(--accent)]"
                    data-store-search={store.storeId}
                  >
                    חיפוש ברשת לפי ברקוד
                  </a>
                ) : null}
                {!line.found && chosen?.unitPriceText ? (
                  <UnitPricePill text={chosen.unitPriceText} />
                ) : null}
                {line.found ? (
                  <SwapSaveControl
                    line={line}
                    swapped={swapped}
                    onSwap={() => {
                      if (line.swapCandidate) onSwap(line.barcode, line.swapCandidate.barcode);
                    }}
                    onUndo={() => onUndoSwap(line.barcode)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
