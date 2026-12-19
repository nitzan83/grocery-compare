import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePriceXml, parsePromoXml } from "../src/lib/feeds/xml";
import { decodeFeedBuffer } from "../src/lib/feeds/decode";
import { classifyFileName, parseStoreIdFromName } from "../src/lib/feeds/filename";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("XML parsing", () => {
  it("parses Shufersal ManufactureName and item fields", () => {
    const parsed = parsePriceXml(fixture("pricefull-shufersal.xml"));
    expect(parsed.storeId).toBe("413");
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]?.manufacturer).toBe("תנובה");
    expect(parsed.items[0]?.itemName).toContain("חלב");
    expect(parsed.items[1]?.weighted).toBe(true);
  });

  it("parses Cerberus ItemNm and ManufacturerName aliases", () => {
    const parsed = parsePriceXml(fixture("pricefull-rami.xml"));
    expect(parsed.items[0]?.itemName).toContain("חלב");
    expect(parsed.items[0]?.manufacturer).toBe("תנובה");
    expect(parsed.items[0]?.itemPrice).toBe(6.9);
  });

  it("parses Cerberus promos including club flags", () => {
    const parsed = parsePromoXml(fixture("promofull-rami.xml"));
    expect(parsed.promotions).toHaveLength(2);
    expect(parsed.promotions[0]?.minQty).toBe(2);
    expect(parsed.promotions[0]?.discountedPrice).toBe(20);
    expect(parsed.promotions[0]?.clubOnly).toBe(false);
    expect(parsed.promotions[1]?.clubOnly).toBe(true);
  });

  it("classifies filenames with longer prefixes first", () => {
    expect(classifyFileName("PriceFull7290-413-20261219.gz")).toBe("pricefull");
    expect(classifyFileName("Price7290-413-20261219.gz")).toBe("price");
    expect(parseStoreIdFromName("PriceFull7290027600007-002-413-20261219-034000.gz")).toBe(
      "413",
    );
  });

  it("decodes UTF-16 stores XML", () => {
    const xml = "<Root><ChainID>1</ChainID></Root>";
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, "utf16le")]);
    expect(decodeFeedBuffer(utf16)).toContain("<ChainID>1</ChainID>");
  });
});
