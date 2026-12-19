import { fetchText } from "./http";
import { classifyFileName, parsePublishedAt, parseStoreIdFromName } from "./filename";
import { isLockedName } from "./decode";
import type { RemoteFile } from "./types";

function ymd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export async function listCarrefourFiles(now = new Date()): Promise<RemoteFile[]> {
  const dates = [ymd(now), ymd(new Date(now.getTime() - 86400000))];
  let lastError: Error | null = null;
  for (const day of dates) {
    const pageUrl = `https://prices.carrefour.co.il/${day}/`;
    try {
      const { text } = await fetchText(pageUrl, { timeoutMs: 20000 });
      const files = parseCarrefourListing(text, day);
      if (files.length > 0) return files;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }
  try {
    const { text } = await fetchText("https://prices.carrefour.co.il/", { timeoutMs: 20000 });
    const pathMatch = text.match(/path\s*=\s*['"](\d{8})['"]/);
    const day = pathMatch?.[1] ?? ymd(now);
    const files = parseCarrefourListing(text, day);
    if (files.length > 0) return files;
  } catch (error) {
    lastError = error instanceof Error ? error : new Error(String(error));
  }
  throw lastError ?? new Error("Carrefour listing contained no files");
}

export function parseCarrefourListing(html: string, day: string): RemoteFile[] {
  const files: RemoteFile[] = [];
  const arrayMatch = html.match(/files\s*=\s*(\[[\s\S]*?\])/);
  const names: string[] = [];
  if (arrayMatch) {
    try {
      const parsed = JSON.parse(arrayMatch[1].replace(/'/g, '"')) as unknown;
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (typeof entry === "string") names.push(entry);
        }
      }
    } catch {
      const quoted = [...arrayMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
      names.push(...quoted);
    }
  }
  const hrefs = [...html.matchAll(/href="([^"]+\.gz)"/gi)].map((m) => m[1]);
  for (const href of hrefs) {
    names.push(href.split("/").pop() ?? href);
  }

  const seen = new Set<string>();
  for (const name of names) {
    if (!name || seen.has(name) || isLockedName(name)) continue;
    seen.add(name);
    const kind = classifyFileName(name);
    if (!kind) continue;
    files.push({
      name,
      url: `https://prices.carrefour.co.il/${day}/${name}`,
      kind,
      storeId: parseStoreIdFromName(name),
      publishedAt: parsePublishedAt(name),
    });
  }
  return files;
}
