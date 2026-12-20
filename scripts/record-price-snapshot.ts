import path from "node:path";
import {
  recordCurrentPriceSnapshot,
  seedHistoryFromGit,
  toJerusalemDate,
} from "../src/lib/price-history";

function hasFlag(flag: string): boolean {
  return process.argv.slice(2).includes(flag);
}

function main() {
  const repoDir = process.cwd();
  const dataDir = path.join(repoDir, "data");
  const seed = hasFlag("--seed-from-git");

  if (seed) {
    const index = seedHistoryFromGit({ repoDir, dataDir });
    console.log(
      `Seeded ${index.snapshots.length} real daily snapshot(s) from git: ${index.snapshots
        .map((row) => `${row.date} (${row.source})`)
        .join(", ")}`,
    );
    if (!hasFlag("--record-current")) return;
  }

  const snapshot = recordCurrentPriceSnapshot(dataDir, "live-prices");
  console.log(
    `Recorded real snapshot ${snapshot.date} from prices updatedAt ${snapshot.pricesUpdatedAt} (${toJerusalemDate(snapshot.pricesUpdatedAt)} Asia/Jerusalem)`,
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
