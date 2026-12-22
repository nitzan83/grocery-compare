"use client";

import { useEffect, useMemo, useState } from "react";
import ProductImage from "@/components/ProductImage";
import {
  COUPLE_LIST_STAPLES,
  coupleListShareUrl,
  coupleListWhatsAppUrl,
} from "@/lib/couple-list-client";
import type { CoupleList, CoupleListItem, CoupleListOp } from "@/lib/couple-list-store";

type SearchHit = {
  barcode: string;
  name: string;
  manufacturer: string;
  unitDisplay: string;
  chainCount: number;
  lowestPrice: number | null;
};

type MatchResult = {
  status: "matched" | "ambiguous" | "unmatched";
  bestMatch: { barcode: string; name: string } | null;
};

function isCrossStoreBarcode(barcode: string): boolean {
  if (!barcode || barcode.startsWith("plu:")) return false;
  const digits = barcode.replace(/\D+/g, "").replace(/^0+/, "");
  return digits.length >= 7;
}

function stapleNameFits(productName: string, staple: string): boolean {
  const token = staple.split(/\s+/)[0]?.replace(/[׳']/g, "") ?? "";
  const name = productName.replace(/[\u0591-\u05C7]/g, "").replace(/[׳']/g, "");
  if (!token) return false;
  if (name.startsWith(token) || name.startsWith(staple)) return true;
  return /^\d+/.test(name) && name.includes(token);
}

const PROCESSED_STAPLE_NAME =
  /קצוצ|בחומץ|כבוש|מסוכר|מחית|מוקפא|רוטב|צנצנת|חטיף|ציפס|פסטה|רול און|דאו\./;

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

export default function CoupleListPanel({
  list,
  token,
  nickname,
  creating,
  synced,
  error,
  onNicknameChange,
  onCreate,
  onLeave,
  onPatch,
  onMatchItem,
}: {
  list: CoupleList | null;
  token: string | null;
  nickname: string;
  creating: boolean;
  synced: boolean;
  error: string | null;
  onNicknameChange: (value: string) => void;
  onCreate: () => void;
  onLeave: () => void;
  onPatch: (op: CoupleListOp) => Promise<void>;
  onMatchItem: (item: CoupleListItem) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(nickname);
  const [matcherFor, setMatcherFor] = useState<string | null>(null);
  const [matcherQuery, setMatcherQuery] = useState("");
  const [matcherHits, setMatcherHits] = useState<SearchHit[]>([]);

  useEffect(() => {
    setNameDraft(nickname);
  }, [nickname]);

  useEffect(() => {
    if (draft.trim().length < 2) {
      setHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(draft.trim())}`)
        .then((res) => res.json())
        .then((data: { results: SearchHit[] }) => setHits(data.results ?? []))
        .catch(() => setHits([]));
    }, 120);
    return () => window.clearTimeout(handle);
  }, [draft]);

  useEffect(() => {
    if (!matcherFor || matcherQuery.trim().length < 2) {
      setMatcherHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(matcherQuery.trim())}`)
        .then((res) => res.json())
        .then((data: { results: SearchHit[] }) => setMatcherHits(data.results ?? []))
        .catch(() => setMatcherHits([]));
    }, 120);
    return () => window.clearTimeout(handle);
  }, [matcherFor, matcherQuery]);

  const openItems = useMemo(
    () => (list?.items ?? []).filter((item) => !item.checked),
    [list],
  );
  const checkedItems = useMemo(
    () => (list?.items ?? []).filter((item) => item.checked),
    [list],
  );

  const addNamedItem = async (name: string, barcode?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    await onPatch({
      op: "add",
      item: {
        name: trimmed,
        barcode,
        quantity: 1,
        addedBy: nickname || undefined,
      },
    });
    setDraft("");
    setHits([]);
  };

  const addFreeText = async () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    await addNamedItem(trimmed);
    try {
      const res = await fetch("/api/match-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: [{ query: trimmed, quantity: 1, rawLine: trimmed }] }),
      });
      const data = (await res.json()) as { items?: MatchResult[] };
      const match = data.items?.[0];
      if (
        match?.status === "matched" &&
        match.bestMatch &&
        isCrossStoreBarcode(match.bestMatch.barcode)
      ) {
        const latest = await fetch(`/api/couple-list/${token}`, { cache: "no-store" }).then((r) =>
          r.json(),
        ) as { list?: CoupleList };
        const row = latest.list?.items.find(
          (item) => !item.checked && !item.barcode && item.name === trimmed,
        );
        if (row) {
          await onPatch({
            op: "update",
            id: row.id,
            barcode: match.bestMatch.barcode,
            name: match.bestMatch.name,
          });
        }
      }
    } catch {
      /* keep the free-text row */
    }
  };

  const addStaple = async (name: string) => {
    await addNamedItem(name);
    try {
      const search = await fetch(`/api/search?q=${encodeURIComponent(name)}`);
      const searchData = (await search.json()) as { results?: SearchHit[] };
      const top = (searchData.results ?? []).find(
        (hit) =>
          isCrossStoreBarcode(hit.barcode) &&
          stapleNameFits(hit.name, name) &&
          !PROCESSED_STAPLE_NAME.test(hit.name),
      );
      if (!top || !token) return;
      const latest = (await fetch(`/api/couple-list/${token}`, { cache: "no-store" }).then((r) =>
        r.json(),
      )) as { list?: CoupleList };
      const row = latest.list?.items.find(
        (item) => !item.checked && !item.barcode && item.name === name,
      );
      if (row) {
        await onPatch({
          op: "update",
          id: row.id,
          barcode: top.barcode,
          name: top.name,
        });
      }
    } catch {
      /* keep the staple as free text */
    }
  };

  const copyLink = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(coupleListShareUrl(token));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      id="couple-list"
      data-couple-list
      className="mb-5 scroll-mt-28 overflow-x-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">רשימה משותפת לזוג</h2>
          <p data-couple-hint className="mt-1 text-sm text-[var(--muted)]">
            רשימת קניות משותפת בלי חשבון: שתפו קישור, הוסיפו פריטים משני הטלפונים, וההשוואה מתעדכנת יחד.
          </p>
        </div>
        {token ? (
          <span
            data-couple-synced={synced ? "true" : "false"}
            className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]"
          >
            {synced ? "רשימה משותפת · מסונכרן" : "מסנכרן..."}
          </span>
        ) : null}
      </div>

      {!token ? (
        <div className="mt-4">
          <button
            type="button"
            data-couple-create
            onClick={onCreate}
            disabled={creating}
            className="rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {creating ? "יוצר רשימה..." : "צור רשימה משותפת"}
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 truncate text-sm font-medium">{list?.title ?? "הקניות שלנו"}</p>
            <button
              type="button"
              data-couple-copy
              onClick={copyLink}
              className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]"
            >
              {copied ? "הקישור הועתק" : "העתק קישור"}
            </button>
            <a
              data-couple-whatsapp
              href={coupleListWhatsAppUrl(token)}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-semibold"
            >
              שלח בוואטסאפ
            </a>
            <button
              type="button"
              data-couple-leave
              onClick={onLeave}
              className="rounded-full border border-[var(--line)] px-3 py-1.5 text-xs text-[var(--muted)]"
            >
              יציאה מהרשימה
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {editingName ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  onNicknameChange(nameDraft);
                  setEditingName(false);
                }}
              >
                <label className="sr-only" htmlFor="couple-nickname">
                  השם שלך
                </label>
                <input
                  id="couple-nickname"
                  data-couple-nickname-input
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                  placeholder="השם שלך"
                  className="min-w-0 flex-1 rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-sm outline-none ring-[var(--accent)] focus:ring-2"
                  autoFocus
                />
                <button
                  type="submit"
                  className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  שמירה
                </button>
              </form>
            ) : (
              <button
                type="button"
                data-couple-nickname
                onClick={() => setEditingName(true)}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-medium"
              >
                {nickname ? `השם שלך: ${nickname}` : "הוסיפו שם קצר לפריטים"}
              </button>
            )}
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium" htmlFor="couple-quick-add">
              הוספה מהירה לרשימה
            </label>
            <div className="flex gap-2">
              <input
                id="couple-quick-add"
                data-couple-quick-add
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void addFreeText();
                  }
                }}
                placeholder="חלב, ביצים, אבוקדו..."
                className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-white px-3 py-3 outline-none ring-[var(--accent)] focus:ring-2"
                autoComplete="off"
              />
              <button
                type="button"
                data-couple-quick-add-submit
                onClick={() => void addFreeText()}
                className="shrink-0 rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white"
              >
                + הוסף
              </button>
            </div>
            {hits.length > 0 ? (
              <ul
                data-couple-suggestions
                className="mt-2 max-h-56 overflow-y-auto divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-white"
              >
                {hits.slice(0, 6).map((hit) => (
                  <li key={hit.barcode}>
                    <button
                      type="button"
                      data-couple-suggestion={hit.barcode}
                      onClick={() => void addNamedItem(hit.name, hit.barcode)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-right"
                    >
                      <ProductImage barcode={hit.barcode} name={hit.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{hit.name}</span>
                        <span className="block text-xs text-[var(--muted)]">
                          {hit.manufacturer || "יצרן לא צוין"} · {hit.chainCount} רשתות
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">הוספה מהירה</p>
            <div className="flex flex-wrap gap-2">
              {COUPLE_LIST_STAPLES.map((staple) => (
                <button
                  key={staple}
                  type="button"
                  data-couple-chip={staple}
                  onClick={() => void addStaple(staple)}
                  className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-sm"
                >
                  {staple}
                </button>
              ))}
            </div>
          </div>

          {error ? <p className="text-sm text-[var(--warn)]">{error}</p> : null}

          {openItems.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">הרשימה ריקה. הוסיפו פריט או לחצו על הוספה מהירה.</p>
          ) : (
            <ul className="space-y-2">
              {openItems.map((item) => (
                <li
                  key={item.id}
                  data-couple-item={item.id}
                  data-couple-item-name={item.name}
                  className="rounded-xl border border-[var(--line)] bg-white px-3 py-2"
                >
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      data-couple-check={item.id}
                      aria-label={`סימון ${item.name}`}
                      onClick={() => void onPatch({ op: "update", id: item.id, checked: true })}
                      className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--line)] text-sm"
                    >
                      ☐
                    </button>
                    {item.barcode ? (
                      <ProductImage barcode={item.barcode} name={item.name} size="sm" />
                    ) : (
                      <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-xs text-[var(--muted)]">
                        טקסט
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{item.name}</p>
                      {item.addedBy ? (
                        <p className="text-xs text-[var(--muted)]">הוסיף/ה: {item.addedBy}</p>
                      ) : null}
                      {!item.barcode ? (
                        <button
                          type="button"
                          data-couple-match={item.id}
                          onClick={() => {
                            setMatcherFor(item.id);
                            setMatcherQuery(item.name);
                            void onMatchItem(item);
                          }}
                          className="mt-1 text-xs font-semibold text-[var(--accent)]"
                        >
                          חבר למוצר
                        </button>
                      ) : (
                        <p className="text-xs text-[var(--muted)]">{item.barcode}</p>
                      )}
                    </div>
                    <QtyStepper
                      qty={item.quantity}
                      onDecrement={() =>
                        void onPatch({
                          op: "update",
                          id: item.id,
                          quantity: item.quantity - 1,
                        })
                      }
                      onIncrement={() =>
                        void onPatch({
                          op: "update",
                          id: item.id,
                          quantity: item.quantity + 1,
                        })
                      }
                    />
                  </div>
                  {matcherFor === item.id ? (
                    <div className="mt-2">
                      <input
                        value={matcherQuery}
                        onChange={(event) => setMatcherQuery(event.target.value)}
                        placeholder="חפשו מוצר מהקטלוג"
                        className="w-full rounded-xl border border-[var(--line)] px-3 py-2 text-sm outline-none ring-[var(--accent)] focus:ring-2"
                      />
                      {matcherHits.length > 0 ? (
                        <ul className="mt-2 max-h-40 overflow-y-auto divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
                          {matcherHits.slice(0, 5).map((hit) => (
                            <li key={hit.barcode}>
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 px-3 py-2 text-right text-sm"
                                onClick={() => {
                                  void onPatch({
                                    op: "update",
                                    id: item.id,
                                    barcode: hit.barcode,
                                    name: hit.name,
                                  });
                                  setMatcherFor(null);
                                }}
                              >
                                <ProductImage barcode={hit.barcode} name={hit.name} size="sm" />
                                <span className="min-w-0 truncate">{hit.name}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {checkedItems.length > 0 ? (
            <details data-couple-checked className="rounded-xl border border-[var(--line)] bg-white p-3">
              <summary className="cursor-pointer text-sm font-medium">
                כבר בבית ({checkedItems.length})
              </summary>
              <ul className="mt-2 space-y-1 text-sm text-[var(--muted)]">
                {checkedItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2">
                    <span className="line-through">{item.name}</span>
                    <button
                      type="button"
                      onClick={() => void onPatch({ op: "update", id: item.id, checked: false })}
                      className="text-xs text-[var(--accent)]"
                    >
                      החזרה לרשימה
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                data-couple-clear-checked
                onClick={() => void onPatch({ op: "clear-checked" })}
                className="mt-3 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs"
              >
                נקה מסומנים
              </button>
            </details>
          ) : null}
        </div>
      )}
    </section>
  );
}
