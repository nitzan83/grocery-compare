import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

function pngSize(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath);
  expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
    true,
  );
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("PWA assets", () => {
  it("ships crisp PNG icons at the required sizes", () => {
    expect(pngSize(path.join(root, "public/icons/icon-192.png"))).toEqual({
      width: 192,
      height: 192,
    });
    expect(pngSize(path.join(root, "public/icons/icon-512.png"))).toEqual({
      width: 512,
      height: 512,
    });
    expect(pngSize(path.join(root, "public/icons/apple-touch-icon.png"))).toEqual({
      width: 180,
      height: 180,
    });
    expect(pngSize(path.join(root, "public/icons/icon-maskable-512.png"))).toEqual({
      width: 512,
      height: 512,
    });
  });

  it("keeps API and HTML fetches network-first in the service worker", () => {
    const sw = readFileSync(path.join(root, "public/sw.js"), "utf8");
    expect(sw).toContain('url.pathname.startsWith("/api/")');
    expect(sw).toContain("networkFirstApi");
    expect(sw).toContain("networkFirstHtml");
    expect(sw).toContain("staleWhileRevalidate");
    expect(sw).toContain("/_next/static/");
    expect(sw).toContain("אין חיבור לאינטרנט");
  });
});
