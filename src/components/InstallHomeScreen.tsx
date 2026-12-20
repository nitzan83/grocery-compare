"use client";

import { useEffect, useId, useRef, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "grocery-compare-install-dismissed";

function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const media = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone =
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return media || iosStandalone;
}

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export default function InstallHomeScreen() {
  const popoverId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(
    null,
  );

  useEffect(() => {
    if (isStandaloneDisplay()) return;
    try {
      if (localStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      /* ignore */
    }
    setVisible(true);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setVisible(false);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!iosHint) return;
    popoverRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [iosHint]);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    setIosHint(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const onInstallClick = async () => {
    if (installEvent) {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      setInstallEvent(null);
      if (choice.outcome === "accepted") setVisible(false);
      return;
    }
    setIosHint((open) => !open);
  };

  return (
    <div className="mt-3" data-install-home>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-install-home-button
          aria-expanded={iosHint}
          aria-controls={iosHint ? popoverId : undefined}
          onClick={() => {
            void onInstallClick();
          }}
          className="rounded-full border border-[var(--line)] bg-white px-3 py-1 text-xs font-medium text-[var(--muted)]"
        >
          הוסף למסך הבית
        </button>
        <button
          type="button"
          data-install-home-dismiss
          aria-label="הסתרת כפתור ההתקנה"
          onClick={dismiss}
          className="rounded-full px-2 py-1 text-xs text-[var(--muted)]"
        >
          ×
        </button>
      </div>
      {iosHint ? (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label="הוספה למסך הבית"
          data-install-home-popover
          className="mt-2 w-full max-w-xs rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-start text-xs text-[var(--foreground)] shadow-sm"
        >
          <p className="font-semibold">הוספה למסך הבית</p>
          {isIosDevice() ? (
            <ol className="mt-2 list-decimal space-y-1 ps-4">
              <li>לחצו על שתף</li>
              <li>בחרו הוסף למסך הבית</li>
            </ol>
          ) : (
            <p className="mt-2">
              בתפריט הדפדפן בחרו התקנת האפליקציה, או שתף ← הוסף למסך הבית.
            </p>
          )}
          <button
            type="button"
            onClick={() => setIosHint(false)}
            className="mt-2 text-[var(--accent)]"
          >
            סגירה
          </button>
        </div>
      ) : null}
    </div>
  );
}
