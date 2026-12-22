"use client";

import { ONBOARDING_STEPS } from "@/lib/onboarding";

export default function OnboardingGuide({ onDismiss }: { onDismiss: () => void }) {
  return (
    <section
      data-onboarding-guide
      dir="rtl"
      lang="he"
      aria-labelledby="onboarding-guide-title"
      className="mb-5 overflow-x-hidden rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)] p-4"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="onboarding-guide-title" className="text-base font-semibold text-[var(--accent)]">
            איך זה עובד
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">שלושה צעדים קצרים עד השוואה ומילוי עגלה.</p>
        </div>
        <button
          type="button"
          data-onboarding-dismiss
          onClick={onDismiss}
          className="shrink-0 rounded-full border border-[var(--accent)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--accent)]"
        >
          הבנתי, הסתר
        </button>
      </div>
      <ol className="grid gap-2 sm:grid-cols-3">
        {ONBOARDING_STEPS.map((step) => (
          <li
            key={step.n}
            data-onboarding-step={step.n}
            className="min-w-0 rounded-xl border border-[var(--line)] bg-white px-3 py-2.5"
          >
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs text-white">
                {step.n}
              </span>
              <span className="min-w-0">{step.title}</span>
            </p>
            <p className="mt-1.5 text-xs leading-5 text-[var(--muted)]">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
