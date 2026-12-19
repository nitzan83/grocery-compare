import { mkdirSync, rmSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extensionDir = path.join(root, "extension");
const outDir = path.join(root, "public", "downloads");
const zipPath = path.join(outDir, "grocery-compare-extension.zip");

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
