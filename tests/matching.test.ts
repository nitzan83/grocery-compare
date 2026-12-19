import { describe, expect, it } from "vitest";
import { isInternalPlu, matchKey, stripLeadingZeros } from "../src/lib/matching";

describe("barcode normalization", () => {
  it("strips whitespace and leading zeros on standard barcodes", () => {
    expect(matchKey(" 7290000060214 ", "shufersal")).toBe("7290000060214");
    expect(matchKey("07290000060214", "rami-levy")).toBe("7290000060214");
    expect(stripLeadingZeros("0001234567890")).toBe("1234567890");
  });

  it("does not merge short internal PLUs across chains", () => {
    expect(isInternalPlu("123")).toBe(true);
    expect(matchKey("123", "shufersal")).toBe("plu:shufersal:123");
    expect(matchKey("123", "wolt")).toBe("plu:wolt:123");
    expect(matchKey("123", "shufersal")).not.toBe(matchKey("123", "wolt"));
  });
});
