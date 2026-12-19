import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseChpAddressId, parseChpCompareHtml, parsePrice } from "../src/lib/chp/parse";
import { normalizeAddressSuggestion } from "../src/lib/chp/address";

const fixtures = path.join(__dirname, "fixtures");

function readFixture(name: string): string {
  return readFileSync(path.join(fixtures, name), "utf8");
}

describe("CHP HTML parser", () => {
  it("parses regular physical rows and skips mobile 1-cell address rows", () => {
    const parsed = parseChpCompareHtml(readFixture("chp-compare-physical.html"));
    expect(parsed.notFound).toBe(false);
    expect(parsed.productName).toContain("חלב");
    expect(parsed.branches).toHaveLength(4);
    expect(parsed.branches[0]).toMatchObject({
      chainName: "רמי לוי",
      branchName: "רמת החייל",
      branchAddress: "דבורה הנביאה 126, תל אביב",
      price: 6.8,
      promoText: null,
    });
    expect(parsed.branches.map((row) => row.branchAddress)).toEqual([
      "דבורה הנביאה 126, תל אביב",
      "בוגרשוב 19, תל אביב",
      "אלנבי 29, תל אביב",
      "נחלת בנימין 37, תל אביב",
    ]);
  });

  it("extracts promo notes from discount buttons and ignores nbsp placeholders", () => {
    const parsed = parseChpCompareHtml(readFixture("chp-compare-promo.html"));
    const rami = parsed.branches.find((row) => row.chainName === "רמי לוי");
    expect(rami?.price).toBe(4);
    expect(rami?.promoPrice).toBe(3);
    expect(rami?.promoText).toMatch(/10 יחידות/);
    expect(parsed.branches.every((row) => row.promoText !== "&nbsp;")).toBe(true);
  });

  it("excludes the separate online-store table", () => {
    const parsed = parseChpCompareHtml(readFixture("chp-compare-promo.html"));
    expect(parsed.branches.some((row) => row.chainName.includes("אינטרנט"))).toBe(false);
    expect(parsed.branches.some((row) => row.branchName.includes("אונליין"))).toBe(false);
    expect(parsed.branches.some((row) => row.branchAddress.startsWith("https://"))).toBe(false);
  });

  it("reads visible text from CHP CSS-obfuscated rows and still skips online stores", () => {
    const parsed = parseChpCompareHtml(readFixture("chp-compare-obfuscated.html"));
    expect(parsed.branches.length).toBeGreaterThan(0);
    expect(parsed.branches[0]).toMatchObject({
      chainName: "רמי לוי",
      branchName: "רמת החייל",
      branchAddress: "דבורה הנביאה 126, תל אביב",
      price: 4,
    });
    expect(parsed.branches[0].promoText).toMatch(/יחידות|ליחידה|מבצע|3\.00/);
    expect(parsed.branches.some((row) => row.chainName.includes("אינטרנט"))).toBe(false);
    expect(parsed.branches.every((row) => !/[\u200B-\u200D]/.test(row.chainName))).toBe(true);
  });

  it("returns no branches for not-found, empty, and malformed HTML", () => {
    expect(parseChpCompareHtml(readFixture("chp-compare-not-found.html"))).toMatchObject({
      notFound: true,
      branches: [],
    });
    expect(parseChpCompareHtml("")).toEqual({
      productName: null,
      notFound: false,
      branches: [],
    });
    expect(parseChpCompareHtml("<div>not a table</div><table><tr><td>x</td></tr></table>").branches).toEqual(
      [],
    );
  });

  it("parses CHP address ids and autocomplete rows without inventing ids", () => {
    expect(parseChpAddressId("5000_9000")).toEqual({ cityId: "5000", streetId: "9000" });
    expect(parseChpAddressId("tel-aviv")).toBeNull();
    expect(
      normalizeAddressSuggestion({ id: "5000_404", label: "דיזנגוף, תל אביב", value: "דיזנגוף, תל אביב" }),
    ).toMatchObject({ cityId: "5000", streetId: "404", label: "דיזנגוף, תל אביב" });
    expect(normalizeAddressSuggestion({ id: "bad", label: "תל אביב" })).toBeNull();
    expect(parsePrice("6.80")).toBe(6.8);
  });
});
