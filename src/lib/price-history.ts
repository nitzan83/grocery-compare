import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import path from "node:path";
import type { StorePricesFile } from "./catalog-types";
import {
  HISTORY_DIR_NAME,
  MAX_DAILY_SNAPSHOTS,
  compactPricesFromStoreFile,
  snapshotFromPricesFile,
  snapshotStats,
  toJerusalemDate,
  type PriceHistoryIndex,
  type PriceSnapshot,
} from "./price-history-shared";

export * from "./price-history-shared";

const DEFAULT_DATA_DIR = path.join(process.cwd(), "data");

let cachedHistory: { stamp: string; snapshots: PriceSnapshot[] } | null = null;

export function historyDir(dataDir = DEFAULT_DATA_DIR): string {
  return path.join(dataDir, HISTORY_DIR_NAME);
}

function indexPath(dataDir: string): string {
  return path.join(historyDir(dataDir), "index.json");
}

function snapshotFileName(date: string): string {
  return `${date}.json.gz`;
}

export function readHistoryIndex(dataDir = DEFAULT_DATA_DIR): PriceHistoryIndex {
  const filePath = indexPath(dataDir);
  if (!existsSync(filePath)) return { updatedAt: "", snapshots: [] };
  return JSON.parse(readFileSync(filePath, "utf8")) as PriceHistoryIndex;
}

function readSnapshotFile(dataDir: string, fileName: string): PriceSnapshot | null {
  const filePath = path.join(historyDir(dataDir), fileName);
  if (!existsSync(filePath)) return null;
  const raw = gunzipSync(readFileSync(filePath)).toString("utf8");
  return JSON.parse(raw) as PriceSnapshot;
}

export function loadPriceSnapshots(dataDir = DEFAULT_DATA_DIR): PriceSnapshot[] {
  const index = readHistoryIndex(dataDir);
  const stamp = `${index.updatedAt}|${index.snapshots.map((row) => row.date).join(",")}`;
  if (dataDir === DEFAULT_DATA_DIR && cachedHistory?.stamp === stamp) {
    return cachedHistory.snapshots;
  }
  const snapshots = index.snapshots
    .map((entry) => readSnapshotFile(dataDir, entry.file))
    .filter((snapshot): snapshot is PriceSnapshot => Boolean(snapshot))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (dataDir === DEFAULT_DATA_DIR) {
    cachedHistory = { stamp, snapshots };
  }
  return snapshots;
}

export function clearPriceHistoryCache() {
  cachedHistory = null;
}

function writeSnapshot(dataDir: string, snapshot: PriceSnapshot) {
  const dir = historyDir(dataDir);
  mkdirSync(dir, { recursive: true });
  const fileName = snapshotFileName(snapshot.date);
  writeFileSync(
    path.join(dir, fileName),
    gzipSync(Buffer.from(JSON.stringify(snapshot), "utf8"), { level: 9 }),
  );
}

function writeIndex(dataDir: string, snapshots: PriceSnapshot[]) {
  const dir = historyDir(dataDir);
  mkdirSync(dir, { recursive: true });
  const ordered = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const kept = ordered.slice(-MAX_DAILY_SNAPSHOTS);
  const keepDates = new Set(kept.map((snapshot) => snapshot.date));
  for (const fileName of readdirSync(dir)) {
    if (!fileName.endsWith(".json.gz")) continue;
    const date = fileName.replace(/\.json\.gz$/, "");
    if (!keepDates.has(date)) unlinkSync(path.join(dir, fileName));
  }
  const index: PriceHistoryIndex = {
    updatedAt: new Date().toISOString(),
    snapshots: kept.map((snapshot) => {
      const stats = snapshotStats(snapshot.prices);
      return {
        date: snapshot.date,
        file: snapshotFileName(snapshot.date),
        source: snapshot.source,
        pricesUpdatedAt: snapshot.pricesUpdatedAt,
        barcodeCount: stats.barcodeCount,
        storeCount: stats.storeCount,
      };
    }),
  };
  writeFileSync(indexPath(dataDir), JSON.stringify(index, null, 2) + "\n");
  if (dataDir === DEFAULT_DATA_DIR) clearPriceHistoryCache();
  return index;
}

export function upsertDailySnapshot(
  snapshot: PriceSnapshot,
  dataDir = DEFAULT_DATA_DIR,
): PriceHistoryIndex {
  const existing = loadPriceSnapshots(dataDir).filter((row) => row.date !== snapshot.date);
  writeSnapshot(dataDir, snapshot);
  return writeIndex(dataDir, [...existing, snapshot]);
}

export function readCurrentPricesFile(dataDir = DEFAULT_DATA_DIR): StorePricesFile {
  const filePath = path.join(dataDir, "prices.json.gz");
  if (!existsSync(filePath)) {
    throw new Error("data/prices.json.gz is missing; cannot record a price snapshot");
  }
  return JSON.parse(gunzipSync(readFileSync(filePath)).toString("utf8")) as StorePricesFile;
}

export function recordCurrentPriceSnapshot(
  dataDir = DEFAULT_DATA_DIR,
  source = "live-prices",
): PriceSnapshot {
  const file = readCurrentPricesFile(dataDir);
  const snapshot = snapshotFromPricesFile(file, source);
  if (Object.keys(snapshot.prices).length === 0) {
    throw new Error("Current prices file has no real item prices to snapshot");
  }
  upsertDailySnapshot(snapshot, dataDir);
  return snapshot;
}

function gitOutput(args: string[], cwd: string): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

export function listPriceDataCommits(repoDir = process.cwd()): Array<{
  sha: string;
  committedAt: string;
}> {
  const raw = gitOutput(
    ["log", "--reverse", "--format=%H %cI", "--", "data/prices.json.gz"],
    repoDir,
  );
  if (!raw) return [];
  return raw.split("\n").map((line) => {
    const [sha, committedAt] = line.split(" ");
    return { sha, committedAt };
  });
}

export function readPricesFileFromGit(sha: string, repoDir = process.cwd()): StorePricesFile {
  const buffer = execFileSync("git", ["show", `${sha}:data/prices.json.gz`], {
    cwd: repoDir,
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(gunzipSync(buffer).toString("utf8")) as StorePricesFile;
}

export function seedHistoryFromGit(options?: {
  repoDir?: string;
  dataDir?: string;
}): PriceHistoryIndex {
  const repoDir = options?.repoDir ?? process.cwd();
  const dataDir = options?.dataDir ?? path.join(repoDir, "data");
  const commits = listPriceDataCommits(repoDir);
  if (commits.length === 0) {
    throw new Error("No git commits found for data/prices.json.gz; refusing to invent history");
  }

  const byDate = new Map<string, PriceSnapshot>();
  for (const commit of commits) {
    const file = readPricesFileFromGit(commit.sha, repoDir);
    if (!file.updatedAt || !file.prices || Object.keys(file.prices).length === 0) {
      continue;
    }
    const date = toJerusalemDate(commit.committedAt);
    const snapshot: PriceSnapshot = {
      date,
      recordedAt: commit.committedAt,
      source: `git:${commit.sha.slice(0, 7)}`,
      pricesUpdatedAt: file.updatedAt,
      prices: compactPricesFromStoreFile(file),
    };
    byDate.set(date, snapshot);
  }

  const snapshots = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (snapshots.length === 0) {
    throw new Error("Git history contained no real price snapshots");
  }
  mkdirSync(historyDir(dataDir), { recursive: true });
  for (const snapshot of snapshots) writeSnapshot(dataDir, snapshot);
  return writeIndex(dataDir, snapshots);
}
