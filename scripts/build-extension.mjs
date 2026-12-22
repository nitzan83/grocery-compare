import { mkdirSync, rmSync, existsSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extensionDir = path.join(root, "extension");
const outDir = path.join(root, "public", "downloads");
const zipPath = path.join(outDir, "grocery-compare-extension.zip");
const userscriptPath = path.join(outDir, "grocery-compare.user.js");

if (!existsSync(path.join(extensionDir, "manifest.json"))) {
  throw new Error("extension/manifest.json is missing");
}

mkdirSync(outDir, { recursive: true });
if (existsSync(zipPath)) rmSync(zipPath);

execFileSync("zip", ["-r", "-X", zipPath, "."], {
  cwd: extensionDir,
  stdio: "inherit",
});

const size = statSync(zipPath).size;
if (size <= 0) {
  throw new Error("extension zip is empty");
}

console.log(`Wrote ${path.relative(root, zipPath)} (${size} bytes)`);

const userscriptHeader = `// ==UserScript==
// @name Grocery Compare — מילוי עגלה בקליק
// @namespace https://grocery-compare-xi-virid.vercel.app/
// @version 1.1.0
// @description ממלא את עגלת הקניות בקרפור, רמי לוי, שופרסל, ויקטורי, חצי חינם ומחסני השוק מתוך Grocery Compare. לא מבצע תשלום או שליחת הזמנה.
// @match https://grocery-compare-xi-virid.vercel.app/*
// @match http://localhost:3000/*
// @match http://127.0.0.1:3000/*
// @match https://www.carrefour.co.il/*
// @match https://carrefour.co.il/*
// @match https://*.carrefour.co.il/*
// @match https://www.rami-levy.co.il/*
// @match https://rami-levy.co.il/*
// @match https://*.rami-levy.co.il/*
// @match https://www.shufersal.co.il/*
// @match https://shufersal.co.il/*
// @match https://*.shufersal.co.il/*
// @match https://www.victoryonline.co.il/*
// @match https://victoryonline.co.il/*
// @match https://*.victoryonline.co.il/*
// @match https://shop.hazi-hinam.co.il/*
// @match https://www.hazi-hinam.co.il/*
// @match https://hazi-hinam.co.il/*
// @match https://*.hazi-hinam.co.il/*
// @match https://www.mck.co.il/*
// @match https://mck.co.il/*
// @match https://*.mck.co.il/*
// @grant none
// @run-at document-start
// ==/UserScript==
`;

const userscriptParts = [
  "fill-hash.js",
  "userscript-page.js",
  "filler.js",
  "userscript-store.js",
];

for (const file of userscriptParts) {
  if (!existsSync(path.join(extensionDir, file))) {
    throw new Error(`extension/${file} is missing`);
  }
}

const userscriptBody = userscriptParts
  .map((file) => readFileSync(path.join(extensionDir, file), "utf8").trimEnd())
  .join("\n\n");

writeFileSync(userscriptPath, `${userscriptHeader}\n${userscriptBody}\n`);

const userscriptSize = statSync(userscriptPath).size;
if (userscriptSize <= 0) {
  throw new Error("userscript is empty");
}

console.log(`Wrote ${path.relative(root, userscriptPath)} (${userscriptSize} bytes)`);
