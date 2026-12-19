import { fetchText, HttpError } from "./http";
import { classifyFileName, parsePublishedAt, parseStoreIdFromName } from "./filename";
import { isLockedName } from "./decode";
import type { RemoteFile } from "./types";

const PAGE = "https://shop.hazi-hinam.co.il/Prices";

export async function listHaziFiles(): Promise<RemoteFile[]> {
  const { text, status } = await fetchText(PAGE, { timeoutMs: 20000 });
  if (text.includes("Just a moment") || text.includes("cf-browser-verification")) {
    throw new HttpError(`Hatzi Hinam Prices page blocked (HTTP ${status})`, status);
  }
  const hrefs = [...text.matchAll(/href="([^"]+)"/gi)].map((m) => m[1]);
  const files: RemoteFile[] = [];
  for (const href of hrefs) {
    const name = href.split("/").pop() ?? href;
    if (!/\.(gz|xml)$/i.test(name) || isLockedName(name)) continue;
    const kind = classifyFileName(name);
    if (!kind) continue;
    const url = href.startsWith("http")
      ? href
      : new URL(href, PAGE).toString();
    files.push({
      name,
      url,
      kind,
      storeId: parseStoreIdFromName(name),
      publishedAt: parsePublishedAt(name),
    });
  }
  return files;
}
