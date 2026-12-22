import { describe, expect, it } from "vitest";
import {
  ONBOARDING_DISMISS_KEY,
  ONBOARDING_STEPS,
  loadOnboardingDismissed,
  saveOnboardingDismissed,
  shouldShowOnboardingGuide,
  type OnboardingStorage,
} from "../src/lib/onboarding";

function memoryStorage(initial: Record<string, string> = {}): OnboardingStorage {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

describe("first-time onboarding guide", () => {
  it("keeps the three Hebrew steps scannable and specific", () => {
    expect(ONBOARDING_STEPS).toHaveLength(3);
    expect(ONBOARDING_STEPS[0]).toMatchObject({
      title: "בונים סל",
      body: "חפשו מוצרים, הדביקו רשימה מוואטסאפ, או טענו סל לדוגמה בקליק.",
    });
    expect(ONBOARDING_STEPS[1]?.title).toBe("משווים מחיר אמיתי");
    expect(ONBOARDING_STEPS[2]?.title).toBe("ממלאים עגלה בקליק");
  });

  it("persists dismiss in localStorage and shows only for empty first visits", () => {
    const storage = memoryStorage();
    expect(loadOnboardingDismissed(storage)).toBe(false);
    saveOnboardingDismissed(storage);
    expect(storage.getItem(ONBOARDING_DISMISS_KEY)).toBe("1");
    expect(loadOnboardingDismissed(storage)).toBe(true);

    expect(
      shouldShowOnboardingGuide({
        hydrated: true,
        dismissed: false,
        basketEmpty: true,
        forcedOpen: false,
      }),
    ).toBe(true);
    expect(
      shouldShowOnboardingGuide({
        hydrated: true,
        dismissed: false,
        basketEmpty: false,
        forcedOpen: false,
      }),
    ).toBe(false);
    expect(
      shouldShowOnboardingGuide({
        hydrated: true,
        dismissed: true,
        basketEmpty: true,
        forcedOpen: false,
      }),
    ).toBe(false);
    expect(
      shouldShowOnboardingGuide({
        hydrated: true,
        dismissed: true,
        basketEmpty: false,
        forcedOpen: true,
      }),
    ).toBe(true);
    expect(
      shouldShowOnboardingGuide({
        hydrated: false,
        dismissed: false,
        basketEmpty: true,
        forcedOpen: false,
      }),
    ).toBe(false);
  });
});
