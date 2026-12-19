import { fetchText } from "./http";
import { classifyFileName, parsePublishedAt, parseStoreIdFromName } from "./filename";
import { isLockedName } from "./decode";
import type { RemoteFile } from "./types";

const INDEX = "https://wm-gateway.wolt.com/isr-prices/public/v1/index.html";
const BASE = "https://wm-gateway.wolt.com/isr-prices/public/v1";

export async function listWoltFiles(): Promise<RemoteFile[]> {
  const index = await fetchText(INDEX, { timeoutMs: 20000 });
  const dates = [...index.text.matchAll(/href="(\d{4}-\d{2}-\d{2}\.html)"/g)].map((m) => m[1]);
  if (dates.length === 0) throw new Error("Wolt index contained no dates");
  const latest = dates[0];
  const day = await fetchText(`${BASE}/${latest}`, { timeoutMs: 20000 });
  const hrefs = [...day.text.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const files: RemoteFile[] = [];
  for (const href of hrefs) {
    const name = href.split("/").pop() ?? href;
    if (isLockedName(name)) continue;
    const kind = classifyFileName(name);
    if (!kind) continue;
    const url = href.startsWith("http") ? href : `${BASE}/${href.replace(/^\.\//, "")}`;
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
