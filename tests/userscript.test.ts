import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const userscriptPath = path.join(root, "public", "downloads", "grocery-compare.user.js");

const REQUIRED_MATCHES = [
  "https://grocery-compare-xi-virid.vercel.app/*",
  "http://localhost:3000/*",
  "https://www.carrefour.co.il/*",
  "https://carrefour.co.il/*",
  "https://*.carrefour.co.il/*",
  "https://www.rami-levy.co.il/*",
  "https://rami-levy.co.il/*",
  "https://*.rami-levy.co.il/*",
  "https://www.shufersal.co.il/*",
  "https://shufersal.co.il/*",
  "https://*.shufersal.co.il/*",
  "https://www.victoryonline.co.il/*",
  "https://victoryonline.co.il/*",
  "https://*.victoryonline.co.il/*",
  "https://shop.hazi-hinam.co.il/*",
  "https://www.hazi-hinam.co.il/*",
  "https://hazi-hinam.co.il/*",
  "https://*.hazi-hinam.co.il/*",
  "https://www.mck.co.il/*",
  "https://mck.co.il/*",
  "https://*.mck.co.il/*",
];

const CHAIN_DOMAINS = [
  "carrefour.co.il",
  "rami-levy.co.il",
  "shufersal.co.il",
  "victoryonline.co.il",
  "hazi-hinam.co.il",
  "mck.co.il",
];

describe("iOS Safari userscript download", () => {
  it("exists, starts with a UserScript header, and lists every required @match", () => {
    expect(existsSync(userscriptPath)).toBe(true);
    const source = readFileSync(userscriptPath, "utf8");
    expect(source.startsWith("// ==UserScript==")).toBe(true);
    expect(source).toContain("@name Grocery Compare — מילוי עגלה בקליק");
    expect(source).toContain("@version 1.1.0");
    expect(source).toContain("@grant none");
    expect(source).toContain("@run-at document-start");
    for (const match of REQUIRED_MATCHES) {
      expect(source).toContain(`@match ${match}`);
    }
    expect(source).toContain("dataset.gcUserscript");
    expect(source).toContain("gc-userscript-ready");
    expect(source).toContain("GC_USERSCRIPT_READY");
    expect(source).toContain("GC_FILL_CART_USERSCRIPT");
    expect(source).toContain("gc_fill");
    expect(source).toContain("gc_pending_fill");
    expect(source).toContain("gcParseFillSearch");
    expect(source).toContain("window.__gcFiller");
    expect(source).toContain("announcePending");
    expect(source).toContain("victory");
    expect(source).toContain("hatzi-hinam");
    expect(source).toContain("mahsanei-hashuk");
    expect(source).toContain("www.victoryonline.co.il");
    expect(source).toContain("shop.hazi-hinam.co.il");
    expect(source).toContain("www.mck.co.il");
    expect(source).toContain("ממלא עגלה:");
  });

  it("covers www, apex, and wildcard hosts for all six chains plus Grocery Compare", () => {
    const source = readFileSync(userscriptPath, "utf8");
    const matches = [...source.matchAll(/^\/\/ @match (.+)$/gm)].map((row) => row[1]);
    expect(matches).toContain("https://grocery-compare-xi-virid.vercel.app/*");
    expect(matches).toContain("http://localhost:3000/*");
    for (const domain of CHAIN_DOMAINS) {
      expect(matches).toContain(`https://www.${domain}/*`);
      expect(matches).toContain(`https://${domain}/*`);
      expect(matches).toContain(`https://*.${domain}/*`);
    }
  });
});
