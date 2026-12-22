import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const extensionDir = path.join(root, "extension");
const zipPath = path.join(root, "public", "downloads", "grocery-compare-extension.zip");

describe("Chrome extension manifest", () => {
  it("is valid MV3 JSON and references files that exist", () => {
    const raw = readFileSync(path.join(extensionDir, "manifest.json"), "utf8");
    const manifest = JSON.parse(raw) as {
      manifest_version: number;
      name: string;
      permissions: string[];
      host_permissions: string[];
      background: { service_worker: string };
      action: { default_popup: string };
      content_scripts: Array<{ js: string[]; matches: string[] }>;
    };

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe("Grocery Compare — מילוי עגלה בקליק");
    expect(manifest.permissions).toEqual(["storage", "tabs", "scripting", "alarms"]);
    expect(manifest.host_permissions).toEqual(
      expect.arrayContaining([
        "https://grocery-compare-xi-virid.vercel.app/*",
        "http://localhost:3000/*",
        "https://www.carrefour.co.il/*",
        "https://carrefour.co.il/*",
        "https://www.rami-levy.co.il/*",
        "https://rami-levy.co.il/*",
        "https://www.shufersal.co.il/*",
        "https://shufersal.co.il/*",
        "https://www.victoryonline.co.il/*",
        "https://victoryonline.co.il/*",
        "https://shop.hazi-hinam.co.il/*",
        "https://www.mck.co.il/*",
        "https://mck.co.il/*",
      ]),
    );

    const referenced = [
      manifest.background.service_worker,
      manifest.action.default_popup,
      "popup.js",
      "popup.css",
      "filler.js",
      "fill-hash.js",
      "userscript-page.js",
      "userscript-store.js",
      ...manifest.content_scripts.flatMap((script) => script.js),
    ];
    for (const file of referenced) {
      expect(existsSync(path.join(extensionDir, file)), file).toBe(true);
    }
  });

  it("ships a non-empty downloadable zip", () => {
    expect(existsSync(zipPath)).toBe(true);
    expect(statSync(zipPath).size).toBeGreaterThan(0);
  });
});
