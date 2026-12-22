import { describe, expect, it } from "vitest";
import {
  MAX_FILL_URL_LENGTH,
  buildRamiLevyCartPayload,
  buildStoreFillUrl,
  decodeFillHashPayload,
  encodeFillHashPayload,
  fillCartButtonLabel,
  mergeRamiLevyCartItems,
  parseFillHash,
  parseFillLocation,
  parseFillSearch,
  shufersalSearchQueries,
  shufersalSearchQuery,
  storeSearchUrl,
} from "../src/lib/fill-cart";

describe("Shufersal barcode-to-search-query helper", () => {
  it("keeps the full barcode and strips a 72900000 prefix", () => {
    expect(shufersalSearchQueries("7290000066318")).toEqual(["7290000066318", "66318"]);
    expect(shufersalSearchQueries("7290000042435")).toEqual(["7290000042435", "42435"]);
    expect(shufersalSearchQuery("7290000066318")).toBe("66318");
    expect(shufersalSearchQuery("7290000042435")).toBe("42435");
  });

  it("leaves barcodes without the 72900000 prefix unchanged", () => {
    expect(shufersalSearchQueries("7290014940901")).toEqual(["7290014940901"]);
    expect(shufersalSearchQuery("7290014940901")).toBe("7290014940901");
  });
});

describe("store deep-link URL builders", () => {
  it("builds search URLs for all six fillable chains", () => {
    expect(storeSearchUrl("carrefour", "7290000066318")).toBe(
      "https://www.carrefour.co.il/search/7290000066318",
    );
    expect(storeSearchUrl("rami-levy", "7290000066318")).toBe(
      "https://www.rami-levy.co.il/he/online/search?q=7290000066318",
    );
    expect(storeSearchUrl("shufersal", "7290000066318")).toBe(
      "https://www.shufersal.co.il/online/he/search?text=66318",
    );
    expect(storeSearchUrl("shufersal", "7290014940901")).toBe(
      "https://www.shufersal.co.il/online/he/search?text=7290014940901",
    );
    expect(storeSearchUrl("victory", "7290000066318")).toBe(
      "https://www.victoryonline.co.il/search?q=7290000066318",
    );
    expect(storeSearchUrl("hatzi-hinam", "7290000066318")).toBe(
      "https://shop.hazi-hinam.co.il/searchResults/7290000066318",
    );
    expect(storeSearchUrl("mahsanei-hashuk", "7290000066318")).toBe(
      "https://www.mck.co.il/search/7290000066318",
    );
  });

  it("labels fill buttons with the short store name", () => {
    expect(fillCartButtonLabel("carrefour")).toBe("מלא עגלה בקרפור");
    expect(fillCartButtonLabel("rami-levy")).toBe("מלא עגלה ברמי לוי");
    expect(fillCartButtonLabel("shufersal")).toBe("מלא עגלה בשופרסל");
    expect(fillCartButtonLabel("victory")).toBe("מלא עגלה בויקטורי");
    expect(fillCartButtonLabel("hatzi-hinam")).toBe("מלא עגלה בחצי חינם");
    expect(fillCartButtonLabel("mahsanei-hashuk")).toBe("מלא עגלה במחסני השוק");
  });
});

describe("Rami Levy cart-merge payload builder", () => {
  it("preserves existing cart items and formats quantities as N.00", () => {
    const merged = mergeRamiLevyCartItems(
      { "164854": "1.00", "393721": 2 },
      [
        { id: 398173, qty: 2 },
        { id: "164854", qty: 1 },
      ],
    );
    expect(merged).toEqual({
      "164854": "2.00",
      "393721": "2.00",
      "398173": "2.00",
    });

    const payload = buildRamiLevyCartPayload("331", merged, "2026-12-19T00:00:00.000Z");
    expect(payload).toEqual({
      store: "331",
      storeByDefault: true,
      isClub: 0,
      supplyAt: "2026-12-19T00:00:00.000Z",
      items: merged,
      meta: null,
    });
    expect(payload.items["398173"]).toBe("2.00");
  });
});

describe("#gc_fill= base64url payload", () => {
  const hebrewItems = [
    { barcode: "7290000066318", name: "חלב תנובה 3%", qty: 2 },
    { barcode: "7290014940901", name: "קוטג' תנובה 5%", qty: 1 },
  ];

  it("round-trips Hebrew product names through encode and decode", () => {
    const encoded = encodeFillHashPayload({ storeId: "carrefour", items: hebrewItems });
    expect(encoded).toBeTruthy();
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeFillHashPayload(encoded!)).toEqual({
      storeId: "carrefour",
      items: hebrewItems,
    });
    expect(parseFillHash(`#gc_fill=${encoded}`)).toEqual({
      storeId: "carrefour",
      items: hebrewItems,
    });
    expect(parseFillSearch(`?gc_fill=${encoded}`)).toEqual({
      storeId: "carrefour",
      items: hebrewItems,
    });
    expect(parseFillLocation({ search: `?gc_fill=${encoded}`, hash: "" })).toEqual({
      storeId: "carrefour",
      items: hebrewItems,
    });
    for (const storeId of ["victory", "hatzi-hinam", "mahsanei-hashuk"] as const) {
      const next = encodeFillHashPayload({ storeId, items: hebrewItems });
      expect(decodeFillHashPayload(next!)).toEqual({ storeId, items: hebrewItems });
    }
  });

  it("builds a store URL that stays within the safe length limit", () => {
    const url = buildStoreFillUrl("rami-levy", hebrewItems);
    expect(url).toMatch(
      /^https:\/\/www\.rami-levy\.co\.il\/he\/online\/market\?gc_fill=[A-Za-z0-9_-]+#gc_fill=[A-Za-z0-9_-]+$/,
    );
    expect(buildStoreFillUrl("victory", hebrewItems)).toMatch(
      /^https:\/\/www\.victoryonline\.co\.il\/\?gc_fill=[A-Za-z0-9_-]+#gc_fill=[A-Za-z0-9_-]+$/,
    );
    expect(buildStoreFillUrl("hatzi-hinam", hebrewItems)).toMatch(
      /^https:\/\/shop\.hazi-hinam\.co\.il\/\?gc_fill=[A-Za-z0-9_-]+#gc_fill=[A-Za-z0-9_-]+$/,
    );
    expect(buildStoreFillUrl("mahsanei-hashuk", hebrewItems)).toMatch(
      /^https:\/\/www\.mck\.co\.il\/\?gc_fill=[A-Za-z0-9_-]+#gc_fill=[A-Za-z0-9_-]+$/,
    );
    expect(url!.length).toBeLessThanOrEqual(MAX_FILL_URL_LENGTH);
    const parsedUrl = new URL(url!);
    expect(parseFillHash(parsedUrl.hash)).toEqual({
      storeId: "rami-levy",
      items: hebrewItems,
    });
    expect(parseFillSearch(parsedUrl.search)).toEqual({
      storeId: "rami-levy",
      items: hebrewItems,
    });
  });

  it("rejects malformed payloads", () => {
    expect(decodeFillHashPayload("")).toBeNull();
    expect(decodeFillHashPayload("!!!")).toBeNull();
    expect(decodeFillHashPayload("abc")).toBeNull();
    expect(encodeFillHashPayload({ storeId: "wolt", items: hebrewItems })).toBeNull();
    expect(parseFillHash("#other=abc")).toBeNull();
    expect(parseFillHash("#gc_fill=")).toBeNull();
    expect(
      decodeFillHashPayload(
        Buffer.from(JSON.stringify({ storeId: "shufersal", items: [] }), "utf8")
          .toString("base64url"),
      ),
    ).toBeNull();
    expect(
      decodeFillHashPayload(
        Buffer.from(
          JSON.stringify({
            storeId: "shufersal",
            items: [{ barcode: "", name: "חסר ברקוד", qty: 1 }],
          }),
          "utf8",
        ).toString("base64url"),
      ),
    ).toBeNull();
    expect(
      decodeFillHashPayload(
        Buffer.from(JSON.stringify({ storeId: "shufersal", items: [{ name: "בלי ברקוד", qty: 1 }] }), "utf8")
          .toString("base64url"),
      ),
    ).toBeNull();
    expect(encodeFillHashPayload({ storeId: "carrefour", items: [{ barcode: "1", qty: 0 }] })).toBeNull();
  });
});
