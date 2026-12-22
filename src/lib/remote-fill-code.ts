export const REMOTE_FILL_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REMOTE_FILL_CODE_LENGTH = 6;
export const REMOTE_FILL_SECRET_LENGTH = 32;
export const REMOTE_FILL_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
export const REMOTE_FILL_SECRET_RE = /^[A-Za-z0-9_-]{32}$/;
export const REMOTE_FILL_CODE_STORAGE_KEY = "grocery-compare-remote-fill-code";

export type RemoteFillStatus = "idle" | "pending" | "running" | "done" | "error";

export type RemoteFillProgress = {
  done: number;
  total: number;
  currentItem: string | null;
};

export function normalizeRemoteFillCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, "").toUpperCase();
}

export function isValidRemoteFillCode(value: unknown): value is string {
  return typeof value === "string" && REMOTE_FILL_CODE_RE.test(normalizeRemoteFillCode(value));
}

export function isValidRemoteFillSecret(value: unknown): value is string {
  return typeof value === "string" && REMOTE_FILL_SECRET_RE.test(value);
}

export function emptyRemoteFillProgress(total = 0): RemoteFillProgress {
  return { done: 0, total: Math.max(0, Math.floor(total) || 0), currentItem: null };
}

export function remoteFillStatusLabel(
  status: RemoteFillStatus | string | null | undefined,
  progress?: Partial<RemoteFillProgress> | null,
  error?: string | null,
): string {
  if (status === "pending") return "ממתין ל-Chrome במחשב...";
  if (status === "running") {
    const done = Math.max(0, Math.floor(Number(progress?.done) || 0));
    const total = Math.max(0, Math.floor(Number(progress?.total) || 0));
    const current = typeof progress?.currentItem === "string" ? progress.currentItem.trim() : "";
    if (total > 0 && current) return `ממלא ${done}/${total} (${current})...`;
    if (total > 0) return `ממלא ${done}/${total}...`;
    return "ממלא את העגלה במחשב...";
  }
  if (status === "done") {
    return "✅ הושלם! פתחו את אפליקציית/אתר הרשת בנייד — העגלה כבר מחכה שם";
  }
  if (status === "error") {
    return error?.trim() || "המילוי במחשב נכשל. בדקו שהתוסף פתוח ומאזין לבקשות.";
  }
  return "הזינו את קוד החיבור מהמחשב כדי לשלוח את העגלה.";
}

export function loadRemoteFillCode(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): string {
  if (!storage) return "";
  try {
    const code = normalizeRemoteFillCode(storage.getItem(REMOTE_FILL_CODE_STORAGE_KEY));
    return isValidRemoteFillCode(code) ? code : "";
  } catch {
    return "";
  }
}

export function saveRemoteFillCode(
  code: string,
  storage: Pick<Storage, "setItem" | "removeItem"> | null = defaultStorage(),
): string {
  const next = normalizeRemoteFillCode(code);
  if (!storage) return isValidRemoteFillCode(next) ? next : "";
  if (isValidRemoteFillCode(next)) storage.setItem(REMOTE_FILL_CODE_STORAGE_KEY, next);
  else storage.removeItem(REMOTE_FILL_CODE_STORAGE_KEY);
  return isValidRemoteFillCode(next) ? next : "";
}

function defaultStorage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}
