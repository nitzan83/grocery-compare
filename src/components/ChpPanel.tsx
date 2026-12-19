"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  ChpAddress,
  ChpAddressSuggestion,
  ChpBranchComparison,
  ChpCompareResponse,
} from "@/lib/chp/types";

type BasketItem = { barcode: string; qty: number; name?: string };

const CITY_CHIPS = ["תל אביב", "ירושלים", "חיפה", "ראשון לציון", "פתח תקווה", "באר שבע"];

function ils(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toFixed(2)} ₪`;
}

function BranchCard({
  branch,
  expanded,
  onToggle,
}: {
  branch: ChpBranchComparison;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <article
      data-chp-branch={branch.branchId}
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{branch.chainName}</h3>
            {branch.cheapestComplete && (
              <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs text-white">
                הכי זול
              </span>
            )}
          </div>
          <p className="mt-1 font-medium">{branch.branchName}</p>
          <p className="text-sm text-[var(--muted)]">{branch.branchAddress}</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {branch.coverage}/{branch.basketSize} מוצרים
            {branch.fullCoverage ? " · כיסוי מלא" : " · כיסוי חלקי"}
          </p>
        </div>
        <div className="text-left">
          <p className="text-2xl font-bold">{ils(branch.total)}</p>
          <p className="text-xs text-[var(--muted)]">מחיר בסניף · ללא דמי משלוח</p>
          {branch.savingsVsHighestComplete != null && branch.savingsVsHighestComplete > 0 && (
            <p className="text-sm text-[var(--accent)]">
              חיסכון {ils(branch.savingsVsHighestComplete)} מול הסניף המלא היקר
            </p>
          )}
        </div>
      </div>
      {branch.missing.length > 0 && (
        <p className="mt-2 text-sm text-[var(--warn)]">
          חסרים: {branch.missing.map((item) => item.name).join(", ")}
        </p>
      )}
      <p className="mt-2 text-xs text-[var(--muted)]">
        מקור: CHP · עודכן {new Date(branch.fetchedAt).toLocaleString("he-IL")}
      </p>
      <button
        type="button"
        className="mt-3 text-sm font-medium text-[var(--accent)]"
        onClick={onToggle}
      >
        {expanded ? "הסתרת פירוט" : "פירוט פריטים"}
      </button>
      {expanded && (
        <ul className="mt-3 space-y-2 text-sm">
          {branch.lines.map((line) => (
            <li
              key={line.barcode}
              className="rounded-xl border border-[var(--line)] bg-white px-3 py-2"
            >
              <div className="flex justify-between gap-3">
                <span>{line.name}</span>
                <span>{line.found ? ils(line.lineTotal) : "חסר"}</span>
              </div>
              {line.found && (
                <p className="text-xs text-[var(--muted)]">
                  {ils(line.unitPrice)} × {line.qty}
                  {line.promoText ? ` · מבצע: ${line.promoText}` : ""}
                  {line.promoPrice != null ? ` · מחיר מבצע ${ils(line.promoPrice)}` : ""}
                </p>
              )}
              {line.found && line.unitPriceText ? (
                <span
                  data-unit-price
                  className="mt-1 inline-flex whitespace-nowrap rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]"
                >
                  {line.unitPriceText}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export default function ChpPanel({
  basket,
  address,
  onAddressChange,
}: {
  basket: BasketItem[];
  address: ChpAddress | null;
  onAddressChange: (address: ChpAddress | null) => void;
}) {
  const [query, setQuery] = useState(address?.label ?? "");
  const [suggestions, setSuggestions] = useState<ChpAddressSuggestion[]>([]);
  const [cityChips, setCityChips] = useState<ChpAddressSuggestion[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [result, setResult] = useState<ChpCompareResponse | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [chainFilter, setChainFilter] = useState<string | null>(null);

  useEffect(() => {
    setQuery(address?.label ?? "");
  }, [address?.label]);

  useEffect(() => {
    fetch("/api/chp/address?cities=1")
      .then(async (res) => {
        const data = (await res.json()) as { results?: ChpAddressSuggestion[]; error?: string };
        if (!res.ok) throw new Error(data.error || "lookup failed");
        setCityChips(data.results ?? []);
      })
      .catch(() => setCityChips([]));
  }, []);

  useEffect(() => {
    if (query.trim().length < 2 || query.trim() === address?.label) {
      setSuggestions([]);
      return;
    }
    const handle = window.setTimeout(() => {
      setLoadingLookup(true);
      fetch(`/api/chp/address?q=${encodeURIComponent(query.trim())}`)
        .then(async (res) => {
          const data = (await res.json()) as { results?: ChpAddressSuggestion[]; error?: string };
          if (!res.ok) throw new Error(data.error || "lookup failed");
          setSuggestions(data.results ?? []);
          setLookupError(null);
        })
        .catch(() => {
          setSuggestions([]);
          setLookupError("לא ניתן לטעון כתובות מ-CHP כרגע.");
        })
        .finally(() => setLoadingLookup(false));
    }, 180);
    return () => window.clearTimeout(handle);
  }, [query, address?.label]);

  useEffect(() => {
    if (!address || basket.length === 0) {
      setResult(null);
      setCompareError(null);
      return;
    }
    const handle = window.setTimeout(() => {
      setComparing(true);
      fetch("/api/chp/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          items: basket.map(({ barcode, qty }) => ({ barcode, qty })),
        }),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("compare failed");
          return res.json() as Promise<ChpCompareResponse>;
        })
        .then((data) => {
          setResult(data);
          setCompareError(data.message);
          setChainFilter(null);
        })
        .catch(() => {
          setResult(null);
          setCompareError("לא ניתן להשוות סניפים פיזיים כרגע. לא הומצאו מחירים.");
        })
        .finally(() => setComparing(false));
    }, 120);
    return () => window.clearTimeout(handle);
  }, [address, basket]);

  const chips = useMemo(() => {
    if (cityChips.length > 0) return cityChips;
    return CITY_CHIPS.map((label) => ({
      id: label,
      label,
      cityId: "",
      streetId: "",
    }));
  }, [cityChips]);

  const chainChips = useMemo(() => {
    const names = [
      ...new Set((result?.branches ?? []).map((branch) => branch.chainName).filter(Boolean)),
    ];
    return names.sort((a, b) => a.localeCompare(b, "he"));
  }, [result]);

  const visibleBranches = useMemo(() => {
    const branches = result?.branches ?? [];
    if (!chainFilter) return branches;
    return branches.filter((branch) => branch.chainName === chainFilter);
  }, [result, chainFilter]);

  const selectSuggestion = async (suggestion: ChpAddressSuggestion) => {
    let chosen = suggestion;
    if (!chosen.cityId || !chosen.streetId) {
      try {
        const res = await fetch(`/api/chp/address?q=${encodeURIComponent(suggestion.label)}`);
        const data = (await res.json()) as { results?: ChpAddressSuggestion[]; error?: string };
        if (!res.ok) throw new Error(data.error || "lookup failed");
        const match =
          data.results?.find((row) => row.label === suggestion.label) ?? data.results?.[0] ?? null;
        if (!match) {
          setLookupError("CHP לא החזיר מזהה לכתובת הזו.");
          return;
        }
        chosen = { ...match, label: suggestion.label };
        setLookupError(null);
      } catch {
        setLookupError("לא ניתן לטעון כתובות מ-CHP כרגע.");
        return;
      }
    }
    onAddressChange({
      label: chosen.label,
      cityId: chosen.cityId,
      streetId: chosen.streetId,
    });
    setQuery(chosen.label);
    setSuggestions([]);
  };

  return (
    <div>
      <div className="mb-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
        <label className="mb-2 block text-sm font-medium" htmlFor="chp-address">
          כתובת או עיר לחיפוש סניפים קרובים
        </label>
        <input
          id="chp-address"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="לדוגמה: תל אביב או דיזנגוף, תל אביב"
          className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-3 outline-none ring-[var(--accent)] focus:ring-2"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              data-city-chip={chip.label}
              data-city-id={chip.cityId || undefined}
              onClick={() => void selectSuggestion(chip)}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                address?.label === chip.label
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--line)] bg-white"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
        {loadingLookup && <p className="mt-3 text-sm text-[var(--muted)]">מחפש כתובות...</p>}
        {lookupError && <p className="mt-3 text-sm text-[var(--warn)]">{lookupError}</p>}
        {suggestions.length > 0 && (
          <ul className="mt-3 divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-white">
            {suggestions.map((suggestion) => (
              <li key={suggestion.id}>
                <button
                  type="button"
                  onClick={() => void selectSuggestion(suggestion)}
                  className="w-full px-3 py-2 text-right hover:bg-[var(--accent-soft)]"
                >
                  {suggestion.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {address && (
          <p className="mt-3 text-sm text-[var(--muted)]">
            נבחר: {address.label} · מזהה CHP {address.cityId}_{address.streetId}
          </p>
        )}
      </div>

      {basket.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">ההשוואה בסניפים תופיע אחרי הוספת מוצרים לסל.</p>
      ) : !address ? (
        <p className="text-sm text-[var(--muted)]">בחרו עיר או כתובת כדי להשוות סניפים פיזיים לפי CHP.</p>
      ) : comparing ? (
        <p className="text-sm text-[var(--muted)]">טוען מחירי סניפים מ-CHP...</p>
      ) : (
        <div className="grid gap-3">
          {compareError && <p className="text-sm text-[var(--warn)]">{compareError}</p>}
          {result && (
            <p className="text-xs text-[var(--muted)]">
              מקור:{" "}
              <a href="https://chp.co.il/" className="underline" target="_blank" rel="noreferrer">
                chp.co.il
              </a>{" "}
              · נשלף {new Date(result.fetchedAt).toLocaleString("he-IL")} · מחיר בסניף · ללא דמי משלוח
            </p>
          )}
          {result && chainChips.length > 0 && (
            <div
              data-chp-chain-filters
              className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
            >
              <button
                type="button"
                data-chp-chain-chip="הכל"
                onClick={() => setChainFilter(null)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                  chainFilter == null
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--line)] bg-white"
                }`}
              >
                הכל
              </button>
              {chainChips.map((chain) => (
                <button
                  key={chain}
                  type="button"
                  data-chp-chain-chip={chain}
                  onClick={() => setChainFilter(chain)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                    chainFilter === chain
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--line)] bg-white"
                  }`}
                >
                  {chain}
                </button>
              ))}
            </div>
          )}
          {visibleBranches.length > 30 && (
            <p className="text-sm text-[var(--muted)]">
              מוצגים 30 הסניפים המובילים מתוך {visibleBranches.length}.
            </p>
          )}
          {chainFilter && visibleBranches.length === 0 && (
            <p className="text-sm text-[var(--muted)]">אין סניפים של {chainFilter} בתוצאות האלה.</p>
          )}
          {visibleBranches.slice(0, 30).map((branch) => (
            <BranchCard
              key={branch.branchId}
              branch={branch}
              expanded={expanded === branch.branchId}
              onToggle={() =>
                setExpanded((current) => (current === branch.branchId ? null : branch.branchId))
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
