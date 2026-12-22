"use client";

import { useEffect, useState } from "react";
import GroceryApp from "@/components/GroceryApp";
import PharmaApp from "@/components/PharmaApp";

type AppMode = "grocery" | "pharma";

function readMode(): AppMode {
  if (typeof window === "undefined") return "grocery";
  return new URLSearchParams(window.location.search).get("mode") === "pharma" ? "pharma" : "grocery";
}

export default function AppShell() {
  const [mode, setMode] = useState<AppMode>("grocery");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setMode(readMode());
    setReady(true);
    const onPop = () => setMode(readMode());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const switchMode = (next: AppMode) => {
    setMode(next);
    const params = new URLSearchParams(window.location.search);
    if (next === "pharma") params.set("mode", "pharma");
    else params.delete("mode");
    params.delete("b");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  };

  return (
    <div>
      <div className="mx-auto max-w-6xl px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div
          role="tablist"
          aria-label="מצב השוואה"
          data-mode-toggle
          className="mb-3 inline-flex w-full rounded-full border border-[var(--line)] bg-[var(--card)] p-1 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "grocery"}
            data-mode="grocery"
            onClick={() => switchMode("grocery")}
            className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold sm:flex-none ${
              mode === "grocery" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
            }`}
          >
            סופרמרקטים
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "pharma"}
            data-mode="pharma"
            onClick={() => switchMode("pharma")}
            className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold sm:flex-none ${
              mode === "pharma" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"
            }`}
          >
            פארם ותינוקות
          </button>
        </div>
      </div>
      {ready ? mode === "pharma" ? <PharmaApp /> : <GroceryApp /> : null}
    </div>
  );
}
