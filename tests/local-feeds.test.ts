import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { getStore } from "../src/lib/stores";
import {
  findLocalFeedFiles,
  loadLocalPriceAndPromo,
  localPriceFileName,
  localPromoFileName,
  parseSyncArgs,
} from "../src/lib/feeds/local";
import { chooseSampleBasket } from "../src/lib/feeds/sync";

const PRICE_XML = `<?xml version="1.0" encoding="utf-8"?>
<Root>
  <ChainID>7290055700007</ChainID>
  <StoreID>530</StoreID>
  <Items>
    <Item>
      <ItemCode>7290000060214</ItemCode>
      <ItemName>חלב תנובה 3%</ItemName>
      <ManufactureName>תנובה</ManufactureName>
      <UnitQty>ליטר</UnitQty>
      <Quantity>1</Quantity>
      <UnitOfMeasure>ליטר</UnitOfMeasure>
      <bIsWeighted>0</bIsWeighted>
      <ItemPrice>7.20</ItemPrice>
      <UnitOfMeasurePrice>7.20</UnitOfMeasurePrice>
      <ItemStatus>1</ItemStatus>
    </Item>
  </Items>
</Root>`;

const PROMO_XML = `<?xml version="1.0" encoding="utf-8"?>
<Root>
  <ChainID>7290055700007</ChainID>
  <StoreID>471</StoreID>
  <Promotions>
    <Promotion>
      <PromotionID>99</PromotionID>
      <PromotionDescription>חלב ב-6.5</PromotionDescription>
      <PromotionStartDateTime>2026-01-01T00:00:00.000</PromotionStartDateTime>
      <PromotionEndDateTime>2027-01-01T00:00:00.000</PromotionEndDateTime>
      <ClubID>0</ClubID>
      <AdditionalIsCoupon>0</AdditionalIsCoupon>
      <Groups>
        <Group>
          <PromotionItems>
            <PromotionItem>
              <ItemCode>7290000060214</ItemCode>
              <MinQty>1</MinQty>
              <DiscountRate>9.72</DiscountRate>
              <DiscountedPrice>6.50</DiscountedPrice>
            </PromotionItem>
          </PromotionItems>
        </Group>
      </Groups>
    </Promotion>
  </Promotions>
</Root>`;

describe("local feed ingestion", () => {
  it("parses --local-feeds from argv", () => {
    expect(parseSyncArgs(["--local-feeds", "uploads/"])).toEqual({
      localFeedsDir: "uploads/",
    });
    expect(parseSyncArgs(["--local-feeds=uploads"])).toEqual({
      localFeedsDir: "uploads",
    });
    expect(parseSyncArgs([])).toEqual({ localFeedsDir: null });
  });

  it("loads gzipped PriceFull/PromoFull through the shared XML parser", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "grocery-feeds-"));
    writeFileSync(
      path.join(dir, localPriceFileName("carrefour", "471")),
      gzipSync(Buffer.from(PRICE_XML, "utf8")),
    );
    writeFileSync(
      path.join(dir, localPromoFileName("carrefour", "471")),
      gzipSync(Buffer.from(PROMO_XML, "utf8")),
    );

    const store = getStore("carrefour");
    expect(store).toBeTruthy();
    const files = findLocalFeedFiles(dir, store!);
    expect(files?.priceFile).toBe("carrefour-471-pricefull.xml.gz");
    expect(files?.promoFile).toBe("carrefour-471-promofull.xml.gz");
    expect(files?.branchId).toBe("471");

    const loaded = loadLocalPriceAndPromo(files!);
    expect(loaded.items).toHaveLength(1);
    expect(loaded.items[0]?.itemName).toContain("חלב");
    expect(loaded.items[0]?.itemPrice).toBe(7.2);
    expect(loaded.promotions).toHaveLength(1);
    expect(loaded.promotions[0]?.discountedPrice).toBe(6.5);
    expect(loaded.branchId).toBe("471");
  });

  it("matches zero-padded branch filenames such as 097", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "grocery-feeds-"));
    writeFileSync(
      path.join(dir, localPriceFileName("victory", "097")),
      gzipSync(Buffer.from(PRICE_XML, "utf8")),
    );
    const store = getStore("victory");
    const files = findLocalFeedFiles(dir, store!);
    expect(files?.priceFile).toBe("victory-097-pricefull.xml.gz");
    expect(files?.branchId).toBe("97");
  });
});

describe("sample basket coverage", () => {
  it("prefers barcodes carried by almost every live chain", () => {
    const products = {
      "1111111": { n: "חלב בקרטון 3% 1 ל", m: "", q: 1, u: "ליטר", w: 0 as const },
      "2222222": { n: "לחם אחיד", m: "", q: 1, u: "יח'", w: 0 as const },
      "3333333": { n: "מוצר נדיר", m: "", q: 1, u: "יח'", w: 0 as const },
    };
    const prices = {
      a: { "1111111": [6, 6] as [number, number], "2222222": [8, 8] as [number, number] },
      b: { "1111111": [6.2, 6.2] as [number, number], "2222222": [8.1, 8.1] as [number, number] },
      c: { "1111111": [6.1, 6.1] as [number, number] },
    };
    const basket = chooseSampleBasket(products, prices);
    expect(basket.map((item) => item.barcode)).toContain("1111111");
    expect(basket.map((item) => item.barcode)).not.toContain("3333333");
  });
});
