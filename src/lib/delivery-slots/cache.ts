export const DELIVERY_CACHE_TTL_MS = 10 * 60 * 1000;
export const BRANCH_CACHE_TTL_MS = 60 * 60 * 1000;
export const HATZI_CITIES_TTL_MS = 60 * 60 * 1000;
export const WOLT_VENUES_TTL_MS = 60 * 60 * 1000;

type CacheEntry<T> = {
  expiresAt: number;
  value: T;
};

const store = new Map<string, CacheEntry<unknown>>();

export function getDeliveryCache<T>(key: string, now = Date.now()): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setDeliveryCache<T>(
  key: string,
  value: T,
  ttlMs: number,
  now = Date.now(),
): void {
  store.set(key, { value, expiresAt: now + ttlMs });
}

export function clearDeliveryCache(): void {
  store.clear();
}
