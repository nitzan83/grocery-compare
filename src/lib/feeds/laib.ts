import { fetchText } from "./http";
import { classifyFileName, parsePublishedAt, parseStoreIdFromName } from "./filename";
import { isLockedName } from "./decode";
import type { RemoteFile } from "./types";

const BASE = "https://laibcatalog.co.il";

type LaibRow = {
  branchNumber?: string | number;
  fileName?: string;
  fileType?: string;
  fileDate?: string;
  fileSize?: number;
};

export async function listLaibFiles(chainId: string): Promise<RemoteFile[]> {
  const url = `${BASE}/webapi/api/getfiles?edi=${encodeURIComponent(chainId)}`;
  const { text } = await fetchText(url, { timeoutMs: 20000 });
  const rows = JSON.parse(text) as LaibRow[];
  if (!Array.isArray(rows)) {
    throw new Error("Laib listing is not a JSON array");
  }
  const files: RemoteFile[] = [];
  for (const row of rows) {
    const name = (row.fileName ?? "").trim();
    if (!name || isLockedName(name)) continue;
    const kind = classifyFileName(name);
    if (!kind) continue;
    files.push({
      name,
      url: `${BASE}/webapi/${chainId}/${encodeURIComponent(name)}`,
      kind,
      storeId: parseStoreIdFromName(name) ?? (row.branchNumber != null ? String(row.branchNumber) : null),
      publishedAt: row.fileDate ?? parsePublishedAt(name),
      size: row.fileSize,
    });
  }
  return files;
}
