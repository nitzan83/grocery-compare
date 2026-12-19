import type { RemoteFile } from "./types";
import { sameStoreId } from "./filename";

export function latestFile(
  files: RemoteFile[],
  kind: RemoteFile["kind"],
  storeIds: string[],
): RemoteFile | null {
  const candidates = files.filter((file) => {
    if (file.kind !== kind) return false;
    if (storeIds.length === 0) return true;
    return storeIds.some((id) => sameStoreId(file.storeId, id));
  });
  candidates.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return candidates[0] ?? null;
}

export function pickPreferredStoreFile(
  files: RemoteFile[],
  kind: RemoteFile["kind"],
  preferredStoreIds: string[],
): RemoteFile | null {
  for (const storeId of preferredStoreIds) {
    const match = latestFile(files, kind, [storeId]);
    if (match) return match;
  }
  return latestFile(files, kind, preferredStoreIds);
}
