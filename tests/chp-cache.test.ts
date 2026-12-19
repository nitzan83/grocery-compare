import { afterEach, describe, expect, it } from "vitest";
import { chpCacheKey, clearChpCache, getChpCache, setChpCache } from "../src/lib/chp/cache";

afterEach(() => {
  clearChpCache();
});

describe("CHP in-memory cache", () => {
  it("keys entries by city, street, and barcode and expires after TTL", () => {
    const key = chpCacheKey("5000", "9000", "7290000042435");
    expect(key).toBe("5000|9000|7290000042435");
    setChpCache(key, { price: 6.8 }, 1_000, 30 * 60 * 1000);
    expect(getChpCache<{ price: number }>(key, 1_000 + 10)).toEqual({ price: 6.8 });
    expect(getChpCache(key, 1_000 + 30 * 60 * 1000)).toBeNull();
  });
});
