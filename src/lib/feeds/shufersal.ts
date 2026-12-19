import { fetchText } from "./http";
import { classifyFileName, parsePublishedAt, parseStoreIdFromName } from "./filename";
import { isLockedName } from "./decode";
import type { RemoteFile } from "./types";

const CAT: Record<string, number> = {
  price: 1,
  pricefull: 2,
  promo: 3,
  promofull: 4,
  stores: 5,
};

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export async function listShufersalFiles(
  storeId: string,
  kind: keyof typeof CAT,
): Promise<RemoteFile[]> {
  const catID = CAT[kind];
  const url = `https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=${catID}&storeId=${encodeURIComponent(storeId)}`;
  const { text } = await fetchText(url, { timeoutMs: 30000 });
  const hrefs = [...text.matchAll(/href="(https:\/\/pricesprodpublic[^"]+)"/g)].map((m) =>
    decodeHtml(m[1]),
  );
  const files: RemoteFile[] = [];
  for (const href of hrefs) {
    const nameMatch = href.match(/\/([^/?]+\.gz)/i);
    const name = nameMatch?.[1] ?? href;
    if (isLockedName(name)) continue;
    const fileKind = classifyFileName(name);
    if (!fileKind) continue;
    files.push({
      name,
      url: href,
      kind: fileKind,
      storeId: parseStoreIdFromName(name),
      publishedAt: parsePublishedAt(name),
    });
  }
  return files;
}
