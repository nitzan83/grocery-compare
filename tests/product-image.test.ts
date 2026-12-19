import { describe, expect, it } from "vitest";
import { imageBarcode, productImageUrls } from "../src/lib/product-image";

describe("product image fallback URLs", () => {
  it("strips non-digits and builds the Rami Levy then Pricez chain", () => {
    expect(imageBarcode(" 729-0000066318 ")).toBe("7290000066318");
    expect(productImageUrls("7290000066318")).toEqual([
      "https://img.rami-levy.co.il/product/7290000066318/small.jpg",
      "https://m.pricez.co.il/ProductPictures/200x/7290000066318.jpg",
    ]);
  });

  it("skips remote URLs when the barcode is empty or has no digits", () => {
    expect(productImageUrls("")).toEqual([]);
    expect(productImageUrls("   ")).toEqual([]);
    expect(productImageUrls("abc-xyz")).toEqual([]);
  });
});
