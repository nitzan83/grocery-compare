import path from "node:path";
import { parseSyncArgs } from "../src/lib/feeds/local";
import { runSync } from "../src/lib/feeds/sync";

async function main() {
  const { localFeedsDir } = parseSyncArgs(process.argv.slice(2));
  const resolvedLocalFeeds = localFeedsDir
    ? path.resolve(process.cwd(), localFeedsDir)
    : null;
  if (resolvedLocalFeeds) {
    console.log(`Using local feeds from ${resolvedLocalFeeds}`);
  }
  const statuses = await runSync({ localFeedsDir: resolvedLocalFeeds });
  const ok = statuses.filter((row) => row.ok);
  const failed = statuses.filter((row) => !row.ok);
  console.log(`\nSynced ${ok.length}/${statuses.length} chains`);
  for (const row of statuses) {
    if (row.ok) {
      console.log(`  ${row.storeId}: ${row.itemCount} items, ${row.promoCount} promos`);
    } else {
      console.log(`  ${row.storeId}: FAILED ${row.httpStatus ?? ""} ${row.error}`);
    }
  }
  if (ok.length === 0) {
    process.exitCode = 1;
  }
  if (failed.length > 0) {
    console.log("Some chains failed; status recorded in data/sync-status.json");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
