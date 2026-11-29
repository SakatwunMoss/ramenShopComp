/**
 * HotPepper → メモリ集計 → shops.json（D1 なし）
 *
 * Usage:
 *   npm run build-shops-json -- --previous=output/previous-shops.json
 *   npm run build-shops-json -- --previous=... --dry-run
 *   npm run build-shops-json -- --allow-no-previous   # 初回のみ
 *
 * Required env:
 *   HOTPEPPER_API_KEY
 *
 * Output:
 *   output/shops.json（--dry-run 時は書かない）
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { AREA_LABELS } from "../src/lib/area-labels";
import { checkAreaIntegrity } from "../src/lib/area-integrity";
import { computeAreaCounts } from "../src/lib/compute-area-counts";
import {
  fetchAllShopsForLargeArea,
  fetchLargeAreas,
  fetchMiddleAreas,
  HOTPEPPER_SLEEP_MS,
  sleep,
} from "../src/lib/hotpepper/client";
import type { HotpepperShop } from "../src/lib/hotpepper/types";
import {
  applyInferredTags,
  logTagInferenceStats,
} from "../src/lib/inferShopTags";
import {
  buildAreaLabelMap,
  indexPreviousShops,
  mergeShopsWithPrevious,
} from "../src/lib/merge-shops-snapshot";
import { evaluateSnapshotGates } from "../src/lib/shops-snapshot-checks";
import type { AreaLabel, ShopsSnapshot } from "../src/lib/shops-snapshot";
import type { Shop } from "../src/lib/types";

const OUTPUT_DIR = join(process.cwd(), "output");
const DEFAULT_OUTPUT = join(OUTPUT_DIR, "shops.json");

type Args = {
  previousPath: string | null;
  outputPath: string;
  dryRun: boolean;
  allowNoPrevious: boolean;
};

function parseArgs(argv: string[]): Args {
  let previousPath: string | null = null;
  let outputPath = DEFAULT_OUTPUT;
  let dryRun = false;
  let allowNoPrevious = false;

  for (const arg of argv) {
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--allow-no-previous") allowNoPrevious = true;
    else if (arg.startsWith("--previous=")) {
      previousPath = arg.slice("--previous=".length) || null;
    } else if (arg.startsWith("--output=")) {
      outputPath = arg.slice("--output=".length) || DEFAULT_OUTPUT;
    }
  }

  return { previousPath, outputPath, dryRun, allowNoPrevious };
}

function loadPreviousSnapshot(path: string): ShopsSnapshot {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    throw new Error(
      `Failed to read previous snapshot at ${path}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Previous snapshot is not valid JSON (${path}): ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as ShopsSnapshot).shops)
  ) {
    throw new Error(
      `Previous snapshot missing shops array (${path})`,
    );
  }

  return parsed as ShopsSnapshot;
}

async function collectNationwide(
  apiKey: string,
): Promise<{
  apiShops: { shop: HotpepperShop; largeAreaCode: string }[];
  areaLabels: Record<string, AreaLabel>;
}> {
  const largeAreas = await fetchLargeAreas(apiKey);
  console.log(`Large areas: ${largeAreas.length}`);

  const labelRows: {
    code: string;
    name: string;
    parent_code: string | null;
    level: "large" | "middle";
  }[] = [];
  const apiShops: { shop: HotpepperShop; largeAreaCode: string }[] = [];

  for (const area of largeAreas) {
    try {
      labelRows.push({
        code: area.code,
        name: area.name,
        parent_code: null,
        level: "large",
      });

      const middle = await fetchMiddleAreas(apiKey, area.code);
      for (const m of middle) {
        labelRows.push({
          code: m.code,
          name: m.name,
          parent_code: m.large_area?.code ?? area.code,
          level: "middle",
        });
      }
      console.log(`  area labels: large=1 middle=${middle.length}`);
      await sleep(HOTPEPPER_SLEEP_MS);

      const shops = await fetchAllShopsForLargeArea(apiKey, area);
      for (const shop of shops) {
        apiShops.push({ shop, largeAreaCode: area.code });
      }
      await sleep(HOTPEPPER_SLEEP_MS);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `[area-fail] HotPepper fetch failed for large_area=${area.code} (${area.name}): ${detail}`,
      );
    }
  }

  return {
    apiShops,
    areaLabels: buildAreaLabelMap(labelRows),
  };
}

async function main() {
  const apiKey = process.env.HOTPEPPER_API_KEY;
  if (!apiKey) {
    console.error("HOTPEPPER_API_KEY is not set");
    process.exit(1);
  }

  const args = parseArgs(process.argv.slice(2));
  if (args.dryRun) console.log("Running in dry-run mode (no file output)");

  let previousShops: Shop[] = [];
  if (args.previousPath) {
    console.log(`Loading previous snapshot: ${args.previousPath}`);
    const previous = loadPreviousSnapshot(args.previousPath);
    previousShops = previous.shops.map((shop) => ({
      ...shop,
      catch: shop.catch ?? null,
    }));
    console.log(`Previous shops: ${previousShops.length}`);
  } else if (args.allowNoPrevious) {
    console.warn(
      "⚠ --allow-no-previous: building without previous snapshot (IDs will be UUID v5 for all shops)",
    );
  } else {
    console.error(
      "Previous snapshot is required. Pass --previous=path/to/shops.json (or --allow-no-previous for first run only).",
    );
    process.exit(1);
  }

  const nowIso = new Date().toISOString();
  const { apiShops, areaLabels } = await collectNationwide(apiKey);
  console.log(`\nAPI shops fetched: ${apiShops.length}`);

  const merge = mergeShopsWithPrevious({
    apiShops,
    previous: indexPreviousShops(previousShops),
    nowIso,
  });
  console.log(
    `Merge: seen=${merge.seenCount} new=${merge.newCount} carried=${merge.carriedCount} dropped_stale=${merge.droppedStaleCount} total=${merge.shops.length}`,
  );

  const { shops, stats } = applyInferredTags(merge.shops);
  logTagInferenceStats(stats);

  const snapshot: ShopsSnapshot = {
    generated_at: nowIso,
    shops,
    area_counts: computeAreaCounts(shops),
    area_labels: areaLabels,
  };

  const integrityIssues = checkAreaIntegrity(
    snapshot,
    (code) => AREA_LABELS[code],
  );
  if (integrityIssues.length > 0) {
    console.warn(`\n⚠ Area integrity warnings (${integrityIssues.length}):`);
    for (const issue of integrityIssues.slice(0, 30)) {
      console.warn(`  [${issue.kind}] ${issue.message}`);
    }
    if (integrityIssues.length > 30) {
      console.warn(`  ... and ${integrityIssues.length - 30} more`);
    }
  } else {
    console.log("Area integrity check: ok");
  }

  const gates = evaluateSnapshotGates(previousShops, shops);
  for (const message of gates.messages) {
    console.log(`[gate] ${message}`);
  }

  if (args.dryRun) {
    if (!gates.ok) {
      console.error("[gate] FAILED (dry-run; no file written)");
      process.exit(1);
    }
    console.log("Dry-run complete (output skipped)");
    return;
  }

  mkdirSync(dirname(args.outputPath), { recursive: true });
  writeFileSync(args.outputPath, JSON.stringify(snapshot), "utf8");
  console.log(`Wrote ${args.outputPath}`);

  if (!gates.ok) {
    console.error(
      "[gate] FAILED — output written for inspection, but exiting with error so publish must not proceed",
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
