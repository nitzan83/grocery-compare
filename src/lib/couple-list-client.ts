import { isValidCoupleListToken } from "./couple-list-token";

export const COUPLE_LIST_TOKEN_KEY = "grocery-compare-couple-list";
export const COUPLE_LIST_NICKNAME_KEY = "grocery-compare-couple-nickname";

export const COUPLE_LIST_STAPLES = [
  "חלב 3%",
  "ביצים L",
  "לחם אחיד",
  "גבינה צהובה",
  "קוטג׳ 5%",
  "עגבניות",
  "מלפפונים",
  "בננות",
  "שמן זית",
  "נייר טואלט",
] as const;

export function loadCoupleListToken(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): string | null {
  if (!storage) return null;
  try {
    const token = storage.getItem(COUPLE_LIST_TOKEN_KEY);
    return isValidCoupleListToken(token) ? token : null;
  } catch {
    return null;
  }
}

export function saveCoupleListToken(
  token: string,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
): void {
  if (!storage || !isValidCoupleListToken(token)) return;
  storage.setItem(COUPLE_LIST_TOKEN_KEY, token);
}

export function clearCoupleListToken(
  storage: Pick<Storage, "removeItem"> | null = defaultStorage(),
): void {
  storage?.removeItem(COUPLE_LIST_TOKEN_KEY);
}

export function loadCoupleNickname(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): string {
  if (!storage) return "";
  try {
    return (storage.getItem(COUPLE_LIST_NICKNAME_KEY) ?? "").trim().slice(0, 32);
  } catch {
    return "";
  }
}

export function saveCoupleNickname(
  nickname: string,
  storage: Pick<Storage, "setItem" | "removeItem"> | null = defaultStorage(),
): string {
  const next = nickname.replace(/\s+/g, " ").trim().slice(0, 32);
  if (!storage) return next;
  if (next) storage.setItem(COUPLE_LIST_NICKNAME_KEY, next);
  else storage.removeItem(COUPLE_LIST_NICKNAME_KEY);
  return next;
}

export function coupleListShareUrl(token: string, origin = ""): string {
  const base = origin || (typeof window !== "undefined" ? window.location.origin : "");
  return `${base}/?list=${encodeURIComponent(token)}`;
}

export function coupleListWhatsAppUrl(token: string, origin = ""): string {
  const url = coupleListShareUrl(token, origin);
  const text = `הרשימה המשותפת שלנו ב-Grocery Compare:\n${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function defaultStorage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}
