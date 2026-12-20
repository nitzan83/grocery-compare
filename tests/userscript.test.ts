import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const userscriptPath = path.join(root, "public", "downloads", "grocery-compare.user.js");

const REQUIRED_MATCHES = [
  "https://grocery-compare-xi-virid.vercel.app/*",
  "https://www.carrefour.co.il/*",
  "https://www.rami-levy.co.il/*",
  "https://www.shufersal.co.il/*",
  "https://www.victoryonline.co.il/*",
  "https://victoryonline.co.il/*",
  "https://shop.hazi-hinam.co.il/*",
  "https://www.mck.co.il/*",
];

describe("iOS Safari userscript download", () => {
  it("exists, starts with a UserScript header, and lists every required @match", () => {
    expect(existsSync(userscriptPath)).toBe(true);
    const source = readFileSync(userscriptPath, "utf8");
    expect(source.startsWith("// ==UserScript==")).toBe(true);
    expect(source).toContain("@name Grocery Compare — מילוי עגלה בקליק");
    expect(source).toContain("@version 0.1.0");
    expect(source).toContain("@grant none");
    expect(source).toContain("@run-at document-idle");
    for (const match of REQUIRED_MATCHES) {
      expect(source).toContain(`@match ${match}`);
    }
    expect(source).toContain("GC_USERSCRIPT_READY");
    expect(source).toContain("GC_FILL_CART_USERSCRIPT");
    expect(source).toContain("gc_fill");
    expect(source).toContain("window.__gcFiller");
    expect(source).toContain("victory");
    expect(source).toContain("hatzi-hinam");
    expect(source).toContain("mahsanei-hashuk");
    expect(source).toContain("www.victoryonline.co.il");
    expect(source).toContain("shop.hazi-hinam.co.il");
    expect(source).toContain("www.mck.co.il");
  });
});
