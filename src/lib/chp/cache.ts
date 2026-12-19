export const CHP_CACHE_TTL_MS = 30 * 60 * 1000;

type CacheEntry<T> = {
  expiresAt: number;
  value: T;
};

const store = new Map<string, CacheEntry<unknown>>();

export function chpCacheKey(cityId: string, streetId: string, barcode: string): string {
  return `${cityId}|${streetId}|${barcode}`;
}

export function getChpCache<T>(key: string, now = Date.now()): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setChpCache<T>(key: string, value: T, now = Date.now(), ttlMs = CHP_CACHE_TTL_MS): void {
  store.set(key, { value, expiresAt: now + ttlMs });
}

export function clearChpCache(): void {
  store.clear();
}
