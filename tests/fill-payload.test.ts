import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  PENDING_FILL_STORAGE_KEY,
  captureFillPayload,
  encodeFillHashPayload,
  parseFillHash,
  parseFillSearch,
} from "../src/lib/fill-cart";

const hebrewItems = [
  { barcode: "7290000066318", name: "חלב תנובה 3%", qty: 2 },
  { barcode: "7290014940901", name: "קוטג' תנובה 5%", qty: 1 },
];

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key: string, value: string) {
      data[key] = String(value);
    },
    removeItem(key: string) {
      delete data[key];
    },
    dump() {
      return { ...data };
    },
  };
}

function loadUserscriptHelpers() {
  const source = readFileSync(
    path.resolve(__dirname, "..", "extension", "fill-hash.js"),
    "utf8",
  );
  const context: Record<string, unknown> = {
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    Uint8Array,
  };
  vm.createContext(context);
  vm.runInContext(
    `${source}
    this.gcParseFillSearch = gcParseFillSearch;
    this.gcParseFillHash = gcParseFillHash;
    this.gcParseFillLocation = gcParseFillLocation;
    this.gcCapturePendingFill = gcCapturePendingFill;
    this.gcReadPendingFill = gcReadPendingFill;
    this.gcPersistPendingFill = gcPersistPendingFill;
    this.gcStoreIdFromHost = gcStoreIdFromHost;
    this.gcBuildStoreFillUrl = gcBuildStoreFillUrl;
    `,
    context,
  );
  return context as {
    gcParseFillSearch: (search: string) => unknown;
    gcParseFillHash: (hash: string) => unknown;
    gcParseFillLocation: (loc: { search?: string; hash?: string }) => unknown;
    gcCapturePendingFill: (
      loc: { search?: string; hash?: string },
      storage: ReturnType<typeof memoryStorage>,
    ) => unknown;
    gcReadPendingFill: (storage: ReturnType<typeof memoryStorage>) => unknown;
    gcStoreIdFromHost: (host: string) => string | null;
    gcBuildStoreFillUrl: (storeId: string, items: typeof hebrewItems) => string | null;
  };
}

describe("fill payload extraction and sessionStorage persistence", () => {
  const encoded = encodeFillHashPayload({ storeId: "shufersal", items: hebrewItems })!;
  const payload = { storeId: "shufersal" as const, items: hebrewItems };

  it("reads ?gc_fill= from the query string", () => {
    expect(parseFillSearch(`gc_fill=${encoded}`)).toEqual(payload);
    expect(parseFillSearch(`?foo=1&gc_fill=${encoded}&bar=2`)).toEqual(payload);
  });

  it("reads #gc_fill= from the hash", () => {
    expect(parseFillHash(`#gc_fill=${encoded}`)).toEqual(payload);
  });

  it("persists a URL payload into sessionStorage and restores it after the URL is stripped", () => {
    const storage = memoryStorage();
    expect(
      captureFillPayload({ search: `?gc_fill=${encoded}`, hash: "" }, storage),
    ).toEqual(payload);
    expect(storage.getItem(PENDING_FILL_STORAGE_KEY)).toContain("shufersal");
    expect(captureFillPayload({ search: "", hash: "" }, storage)).toEqual(payload);

    const hashStorage = memoryStorage();
    expect(
      captureFillPayload({ search: "", hash: `#gc_fill=${encoded}` }, hashStorage),
    ).toEqual(payload);
    expect(captureFillPayload({ search: "", hash: "" }, hashStorage)).toEqual(payload);
  });

  it("runs the same extraction and persistence inside the userscript helpers", () => {
    const helpers = loadUserscriptHelpers();
    const storage = memoryStorage();
    expect(helpers.gcParseFillSearch(`?gc_fill=${encoded}`)).toEqual(payload);
    expect(helpers.gcParseFillHash(`#gc_fill=${encoded}`)).toEqual(payload);
    expect(
      helpers.gcCapturePendingFill({ search: `?gc_fill=${encoded}`, hash: "" }, storage),
    ).toEqual(payload);
    expect(helpers.gcReadPendingFill(storage)).toEqual(payload);
    expect(
      helpers.gcCapturePendingFill({ search: "", hash: `#gc_fill=${encoded}` }, memoryStorage()),
    ).toEqual(payload);
    const url = helpers.gcBuildStoreFillUrl("carrefour", hebrewItems);
    expect(url).toMatch(/\?gc_fill=[A-Za-z0-9_-]+#gc_fill=[A-Za-z0-9_-]+$/);
    expect(helpers.gcStoreIdFromHost("carrefour.co.il")).toBe("carrefour");
    expect(helpers.gcStoreIdFromHost("www.rami-levy.co.il")).toBe("rami-levy");
    expect(helpers.gcStoreIdFromHost("shop.hazi-hinam.co.il")).toBe("hatzi-hinam");
    expect(helpers.gcStoreIdFromHost("mck.co.il")).toBe("mahsanei-hashuk");
  });
});
