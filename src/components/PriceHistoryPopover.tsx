"use client";

import { useEffect, useState } from "react";
import { formatDayMonth } from "@/lib/price-history-shared";

type HistoryPoint = { date: string; price: number };

type HistoryStore = {
  storeId: string;
  nameHe: string;
  points: HistoryPoint[];
};

type HistoryResponse = {
  barcode: string;
  snapshotCount: number;
  measurementNote: string;
  stores: HistoryStore[];
};

function Sparkline({ points }: { points: HistoryPoint[] }) {
  if (points.length === 0) return null;
  const width = 220;
  const height = 44;
  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * (width - 8) + 4;
    const y = height - 6 - ((point.price - min) / span) * (height - 12);
    return `${x},${y}`;
  });
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-11 w-full max-w-full"
      role="img"
      aria-label="גרף מחיר יומי אמיתי"
    >
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
        points={coords.join(" ")}
      />
      {points.map((point, index) => {
        const [x, y] = coords[index].split(",");
        return <circle key={point.date} cx={x} cy={y} r="2.5" fill="var(--accent)" />;
      })}
    </svg>
  );
}

export default function PriceHistoryPopover({
  barcode,
  name,
}: {
  barcode: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const openHistory = async () => {
    setOpen(true);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/price-history?barcode=${encodeURIComponent(barcode)}`);
      if (!res.ok) throw new Error("history failed");
      const data = (await res.json()) as HistoryResponse;
      setHistory(data);
    } catch {
      setError("לא ניתן לטעון היסטוריית מחירים כרגע.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        data-price-history-open={barcode}
        onClick={() => void openHistory()}
        className="rounded-full border border-[var(--line)] bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]"
      >
        היסטוריית מחירים
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-3 sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div
            data-price-history-popover={barcode}
            role="dialog"
            aria-modal="true"
            aria-label={`היסטוריית מחירים עבור ${name}`}
            className="max-h-[82vh] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="break-words text-base font-semibold">היסטוריית מחירים</h3>
                <p className="mt-1 break-words text-sm text-[var(--muted)]">{name}</p>
              </div>
              <button
                type="button"
                data-price-history-close
                onClick={() => setOpen(false)}
                className="shrink-0 rounded-full border border-[var(--line)] px-2 py-1 text-xs"
              >
                סגור
              </button>
            </div>
            {loading ? <p className="mt-3 text-sm text-[var(--muted)]">טוען מדידות אמיתיות...</p> : null}
            {error ? <p className="mt-3 text-sm text-[var(--warn)]">{error}</p> : null}
            {history ? (
              <div className="mt-3 space-y-3">
                <p data-price-history-note className="text-xs text-[var(--muted)]">
                  {history.measurementNote}
                </p>
                {history.stores.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">אין מחירים שמורים לברקוד הזה במדידות האמיתיות.</p>
                ) : (
                  history.stores.map((store) => (
                    <section
                      key={store.storeId}
                      data-price-history-store={store.storeId}
                      className="rounded-xl border border-[var(--line)] bg-white px-3 py-2"
                    >
                      <p className="text-sm font-medium">{store.nameHe}</p>
                      <Sparkline points={store.points} />
                      <table className="mt-1 w-full text-xs">
                        <thead>
                          <tr className="text-[var(--muted)]">
                            <th className="py-1 text-right font-medium">תאריך</th>
                            <th className="py-1 text-left font-medium">מחיר</th>
                          </tr>
                        </thead>
                        <tbody>
                          {store.points.map((point) => (
                            <tr key={`${store.storeId}-${point.date}`}>
                              <td className="py-0.5">{formatDayMonth(point.date)}</td>
                              <td className="py-0.5 text-left">{point.price.toFixed(2)} ₪</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
