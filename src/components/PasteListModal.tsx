"use client";

import { useEffect, useMemo, useState } from "react";
import ProductImage from "@/components/ProductImage";
import { SAMPLE_SHOPPING_LIST } from "@/lib/list-parser";
import type { ListMatchItem, ListMatchProduct, ListMatchStatus } from "@/lib/list-match";

type SearchHit = {
  barcode: string;
  name: string;
  manufacturer: string;
  unitDisplay: string;
  chainCount: number;
  lowestPrice: number | null;
};

type ReviewRow = {
  rawLine: string;
  query: string;
  quantity: number;
  status: ListMatchStatus;
  selected: ListMatchProduct | null;
  alternatives: ListMatchProduct[];
  checked: boolean;
  searchOpen: boolean;
  searchQuery: string;
  searchHits: SearchHit[];
};

function ils(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(2)} ₪`;
}

function hitToMatch(hit: SearchHit): ListMatchProduct {
  return {
    barcode: hit.barcode,
    name: hit.name,
    manufacturer: hit.manufacturer,
    unitDisplay: hit.unitDisplay,
    chainCount: hit.chainCount,
    lowestPrice: hit.lowestPrice,
    thumbnail: null,
  };
}

function toReviewRow(item: ListMatchItem): ReviewRow {
  return {
    rawLine: item.rawLine,
    query: item.query,
    quantity: item.quantity,
    status: item.status,
    selected: item.bestMatch,
    alternatives: item.alternatives,
    checked: Boolean(item.bestMatch),
    searchOpen: item.status === "unmatched",
    searchQuery: item.query,
    searchHits: [],
  };
}

export default function PasteListModal({
  onClose,
  onAdd,
  mode = "grocery",
}: {
  onClose: () => void;
  onAdd: (items: Array<{ barcode: string; qty: number; name: string }>) => void;
  mode?: "grocery" | "pharma";
}) {
  const [text, setText] = useState("");
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<ReviewRow[] | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const selectedCount = useMemo(
    () => rows?.filter((row) => row.checked && row.selected).length ?? 0,
    [rows],
  );

  const matchList = async (source = text) => {
    const payload = source.trim();
    if (!payload) {
      setError("הדביקו רשימת קניות כדי להתאים מוצרים.");
      return;
    }
    setMatching(true);
    setError(null);
    try {
      const res = await fetch("/api/match-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: payload, mode }),
      });
      if (!res.ok) throw new Error("match failed");
      const data = (await res.json()) as { items: ListMatchItem[] };
      if (!data.items?.length) {
        setRows([]);
        setError("לא זוהו פריטים ברשימה.");
        return;
      }
      setRows(data.items.map(toReviewRow));
    } catch {
      setError("לא ניתן להתאים את הרשימה כרגע.");
    } finally {
      setMatching(false);
    }
  };

  const updateRow = (index: number, patch: Partial<ReviewRow>) => {
    setRows((current) =>
      current ? current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)) : current,
    );
  };

  const chooseProduct = (index: number, product: ListMatchProduct) => {
    setRows((current) =>
      current
        ? current.map((row, rowIndex) => {
            if (rowIndex !== index) return row;
            const previous = row.selected;
            const alternatives = [
              ...(previous && previous.barcode !== product.barcode ? [previous] : []),
              ...row.alternatives.filter((item) => item.barcode !== product.barcode),
            ].slice(0, 4);
            return {
              ...row,
              selected: product,
              alternatives,
              status: "matched",
              checked: true,
              searchOpen: false,
            };
          })
        : current,
    );
  };

  const searchManual = async (index: number, query: string) => {
    updateRow(index, { searchQuery: query });
    if (query.trim().length < 2) {
      updateRow(index, { searchHits: [] });
      return;
    }
    try {
      const searchPath =
        mode === "pharma"
          ? `/api/pharma/search?q=${encodeURIComponent(query.trim())}`
          : `/api/search?q=${encodeURIComponent(query.trim())}`;
      const res = await fetch(searchPath);
      const data = (await res.json()) as { results: SearchHit[] };
      updateRow(index, { searchHits: data.results ?? [] });
    } catch {
      updateRow(index, { searchHits: [] });
    }
  };

  const addSelected = () => {
    if (!rows) return;
    const additions = rows
      .filter((row) => row.checked && row.selected)
      .map((row) => ({
        barcode: row.selected!.barcode,
        qty: row.quantity,
        name: row.selected!.name,
      }));
    if (additions.length === 0) return;
    onAdd(additions);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-list-title"
        data-paste-list-modal
        dir="rtl"
        lang="he"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] p-4">
          <div>
            <p className="text-sm text-[var(--muted)]">הדבקת רשימה</p>
            <h2 id="paste-list-title" className="text-xl font-bold">
              הדבק רשימת קניות
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              הדביקו רשימה מוואטסאפ או מהערות, התאימו מוצרים מהקטלוג, והוסיפו לסל בלחיצה אחת.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[var(--line)] px-3 py-1 text-sm"
          >
            סגירה
          </button>
        </div>

        <div className="overflow-y-auto p-4">
          {rows == null ? (
            <>
              <label className="mb-2 block text-sm font-medium" htmlFor="paste-list-input">
                רשימת קניות
              </label>
              <textarea
                id="paste-list-input"
                data-paste-list-input
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={`לדוגמה:\n2 חלב 3% תנובה\nקוטג' 5%\nביצים L\nבמבה אוסם\nלחם אחיד פרוס`}
                rows={8}
                className="w-full resize-y rounded-xl border border-[var(--line)] bg-white px-3 py-3 outline-none ring-[var(--accent)] focus:ring-2"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-paste-list-match
                  onClick={() => matchList()}
                  disabled={matching}
                  className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {matching ? "מתאים מוצרים..." : "התאם מוצרים"}
                </button>
                <button
                  type="button"
                  data-paste-list-sample
                  onClick={() => {
                    setText(SAMPLE_SHOPPING_LIST);
                    void matchList(SAMPLE_SHOPPING_LIST);
                  }}
                  className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-medium"
                >
                  נסה רשימה לדוגמה
                </button>
              </div>
            </>
          ) : (
            <ul className="space-y-3" data-paste-list-review>
              {rows.map((row, index) => (
                <li
                  key={`${row.rawLine}-${index}`}
                  data-paste-list-item={index}
                  data-paste-list-status={row.status}
                  className="rounded-xl border border-[var(--line)] bg-white p-3"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      data-paste-list-check={index}
                      checked={row.checked}
                      disabled={!row.selected}
                      onChange={(event) => updateRow(index, { checked: event.target.checked })}
                      className="mt-2 h-4 w-4 accent-[var(--accent)]"
                      aria-label={`בחירת ${row.query}`}
                    />
                    {row.selected ? (
                      <ProductImage barcode={row.selected.barcode} name={row.selected.name} size="sm" />
                    ) : (
                      <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-xs text-[var(--muted)]">
                        ?
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[var(--muted)]">{row.rawLine}</p>
                      {row.selected ? (
                        <>
                          <p className="font-medium" data-paste-list-name>
                            {row.selected.name}
                          </p>
                          <p className="text-xs text-[var(--muted)]">
                            {row.selected.unitDisplay || "יחידה לא צוינה"} · {row.selected.chainCount}{" "}
                            רשתות · מ־{ils(row.selected.lowestPrice)}
                          </p>
                        </>
                      ) : (
                        <p
                          data-paste-list-unmatched
                          className="mt-1 inline-flex rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-[var(--warn)]"
                        >
                          לא נמצא בקטלוג — אפשר לחפש ידנית
                        </p>
                      )}
                      {row.status === "ambiguous" && row.selected && (
                        <p className="mt-1 text-xs text-[var(--warn)]">יש כמה התאמות דומות — אפשר להחליף</p>
                      )}
                    </div>
                    <div
                      data-qty-stepper
                      className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent)] bg-white px-1 py-0.5"
                    >
                      <button
                        type="button"
                        aria-label="הפחתה"
                        onClick={() =>
                          updateRow(index, { quantity: Math.max(1, row.quantity - 1) })
                        }
                        className="h-8 w-8 rounded-full text-lg leading-none text-[var(--accent)]"
                      >
                        −
                      </button>
                      <span data-qty-value className="w-6 text-center text-sm font-semibold">
                        {row.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="הוספה"
                        onClick={() =>
                          updateRow(index, { quantity: Math.min(99, row.quantity + 1) })
                        }
                        className="h-8 w-8 rounded-full text-lg leading-none text-[var(--accent)]"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {row.alternatives.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5" data-paste-list-alternatives>
                      {row.alternatives.map((alt) => (
                        <button
                          key={alt.barcode}
                          type="button"
                          data-paste-list-alt={alt.barcode}
                          onClick={() => chooseProduct(index, alt)}
                          className="max-w-full truncate rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-1 text-xs"
                        >
                          {alt.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {(row.status === "unmatched" || row.searchOpen) && (
                    <div className="mt-2">
                      <input
                        value={row.searchQuery}
                        onChange={(event) => void searchManual(index, event.target.value)}
                        placeholder="חיפוש ידני בקטלוג"
                        className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none ring-[var(--accent)] focus:ring-2"
                      />
                      {row.searchHits.length > 0 && (
                        <ul className="mt-2 max-h-36 overflow-y-auto divide-y divide-[var(--line)] rounded-lg border border-[var(--line)]">
                          {row.searchHits.slice(0, 6).map((hit) => (
                            <li key={hit.barcode}>
                              <button
                                type="button"
                                onClick={() => chooseProduct(index, hitToMatch(hit))}
                                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-right text-sm"
                              >
                                <span>{hit.name}</span>
                                <span className="text-xs text-[var(--muted)]">בחירה</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {error && <p className="mt-3 text-sm text-[var(--warn)]">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] p-4">
          {rows != null ? (
            <button
              type="button"
              onClick={() => {
                setRows(null);
                setError(null);
              }}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-sm"
            >
              חזרה לרשימה
            </button>
          ) : (
            <span />
          )}
          {rows != null && (
            <button
              type="button"
              data-paste-list-add
              onClick={addSelected}
              disabled={selectedCount === 0}
              className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              הוסף לסל ({selectedCount} מוצרים)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
