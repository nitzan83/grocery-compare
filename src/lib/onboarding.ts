export const ONBOARDING_DISMISS_KEY = "grocery-compare-onboarding-dismissed";

export type OnboardingStorage = Pick<Storage, "getItem" | "setItem">;

export const ONBOARDING_STEPS = [
  {
    n: 1,
    title: "בונים סל",
    body: "חפשו מוצרים, הדביקו רשימה מוואטסאפ, או טענו סל לדוגמה בקליק.",
  },
  {
    n: 2,
    title: "משווים מחיר אמיתי",
    body: "כולל משלוח, מינימום הזמנה, מבצעים וחסרים (וגם מחירי סניף פיזי ב-CHP).",
  },
  {
    n: 3,
    title: "ממלאים עגלה בקליק",
    body: "בוחרים את הרשת הזולה וממלאים את העגלה בחשבון שלכם (בלי להשאיר פרטים או לשלם כאן).",
  },
] as const;

function defaultStorage(): OnboardingStorage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadOnboardingDismissed(
  storage: OnboardingStorage | null | undefined = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(ONBOARDING_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveOnboardingDismissed(
  storage: OnboardingStorage | null | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(ONBOARDING_DISMISS_KEY, "1");
  } catch {
    /* ignore quota / private mode */
  }
}

export function shouldShowOnboardingGuide(opts: {
  hydrated: boolean;
  dismissed: boolean;
  basketEmpty: boolean;
  forcedOpen: boolean;
}): boolean {
  if (!opts.hydrated) return false;
  if (opts.forcedOpen) return true;
  return !opts.dismissed && opts.basketEmpty;
}
