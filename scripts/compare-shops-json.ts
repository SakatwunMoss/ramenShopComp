/**
 * 2つの shops.json を比較し、差分サマリを出す。
 *
 * Usage:
 *   npm run compare-shops-json -- a.json b.json
 *   npm run compare-shops-json -- --stale-from=r2.json a.json b.json
 *
 * --stale-from: 「updated_at が最新バッチより古い店」の件数をそのスナップショットについて出す
 */

import { readFileSync } from "node:fs";
import type { AreaCountEntry, ShopsSnapshot } from "../src/lib/shops-snapshot";
import type { Shop } from "../src/lib/types";
import { SHOP_RETENTION_DAYS } from "../src/lib/merge-shops-snapshot";

type Args = {
  paths: string[];
  staleFrom: string | null;
};

function parseArgs(argv: string[]): Args {
  let staleFrom: string | null = null;
  const paths: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith("--stale-from=")) {
      staleFrom = arg.slice("--stale-from=".length) || null;
    } else if (!arg.startsWith("-")) {
      paths.push(arg);
    }
  }
  return { paths, staleFrom };
}

function loadSnapshot(path: string): ShopsSnapshot {
  const raw = readFileSync(path, "utf8");
  const parsed = JSON.parse(raw) as ShopsSnapshot;
  if (!parsed?.shops || !Array.isArray(parsed.shops)) {
    throw new Error(`Invalid snapshot: ${path}`);
  }
  return parsed;
}

function shopKey(shop: Shop): string | null {
  const hp = shop.hotpepper_id?.trim();
  return hp || null;
}

const COMPARE_FIELDS = [
  "name",
  "genre",
  "catch",
  "address",
  "large_area_code",
  "middle_area_code",
  "small_area_code",
  "lat",
  "lng",
  "budget",
  "image_url",
  "shop_url",
  "phone",
  "open_hours",
  "close_days",
  "access",
  "data_source",
] as const;

function norm(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function analyzeStale(snapshot: ShopsSnapshot, label: string): void {
  const shops = snapshot.shops;
  const generatedAt = snapshot.generated_at
    ? Date.parse(snapshot.generated_at)
    : NaN;

  const updatedTimes = shops
    .map((s) => Date.parse(s.updated_at))
    .filter((n) => !Number.isNaN(n));
  const maxUpdated = updatedTimes.length ? Math.max(...updatedTimes) : NaN;

  // 同一バッチ内の upsert 幅を見て、それより十分古いものを「APIに出なかった」とみなす
  const batchAnchor = !Number.isNaN(maxUpdated)
    ? maxUpdated
    : generatedAt;
  const sameBatchSkewMs = 6 * 60 * 60 * 1000; // 6h
  const cutoff = batchAnchor - sameBatchSkewMs;

  const notSeenInLatest = shops.filter((s) => {
    const t = Date.parse(s.updated_at);
    if (Number.isNaN(t) || Number.isNaN(cutoff)) return false;
    return t < cutoff;
  });

  const nowMs = Date.now();
  const retentionMs = SHOP_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const olderThan28d = notSeenInLatest.filter((s) => {
    const t = Date.parse(s.updated_at);
    return !Number.isNaN(t) && nowMs - t > retentionMs;
  });

  console.log(`\n=== Stale analysis: ${label} ===`);
  console.log(`generated_at: ${snapshot.generated_at ?? "(none)"}`);
  console.log(
    `max(updated_at): ${Number.isNaN(maxUpdated) ? "(none)" : new Date(maxUpdated).toISOString()}`,
  );
  console.log(`total shops: ${shops.length}`);
  console.log(
    `not seen in latest batch (updated_at < max-6h): ${notSeenInLatest.length}`,
  );
  console.log(
    `of those, updated_at older than ${SHOP_RETENTION_DAYS} days: ${olderThan28d.length}`,
  );
}

function diffAreaCounts(
  a: ShopsSnapshot["area_counts"],
  b: ShopsSnapshot["area_counts"],
): { largeDiffs: number; middleDiffs: number } {
  const largeKeys = new Set([
    ...Object.keys(a.large ?? {}),
    ...Object.keys(b.large ?? {}),
  ]);
  let largeDiffs = 0;
  for (const key of largeKeys) {
    const left = a.large?.[key] as AreaCountEntry | undefined;
    const right = b.large?.[key] as AreaCountEntry | undefined;
    if (
      (left?.all ?? 0) !== (right?.all ?? 0) ||
      (left?.ramen ?? 0) !== (right?.ramen ?? 0)
    ) {
      largeDiffs += 1;
    }
  }

  const middleOuter = new Set([
    ...Object.keys(a.middle ?? {}),
    ...Object.keys(b.middle ?? {}),
  ]);
  let middleDiffs = 0;
  for (const large of middleOuter) {
    const leftMap = a.middle?.[large] ?? {};
    const rightMap = b.middle?.[large] ?? {};
    const keys = new Set([...Object.keys(leftMap), ...Object.keys(rightMap)]);
    for (const mid of keys) {
      const left = leftMap[mid];
      const right = rightMap[mid];
      if (
        (left?.all ?? 0) !== (right?.all ?? 0) ||
        (left?.ramen ?? 0) !== (right?.ramen ?? 0)
      ) {
        middleDiffs += 1;
      }
    }
  }

  return { largeDiffs, middleDiffs };
}

function compareSnapshots(
  labelA: string,
  a: ShopsSnapshot,
  labelB: string,
  b: ShopsSnapshot,
): void {
  const mapA = new Map<string, Shop>();
  const mapB = new Map<string, Shop>();
  for (const shop of a.shops) {
    const key = shopKey(shop);
    if (key) mapA.set(key, shop);
  }
  for (const shop of b.shops) {
    const key = shopKey(shop);
    if (key) mapB.set(key, shop);
  }

  const onlyA: string[] = [];
  const onlyB: string[] = [];
  for (const key of mapA.keys()) {
    if (!mapB.has(key)) onlyA.push(key);
  }
  for (const key of mapB.keys()) {
    if (!mapA.has(key)) onlyB.push(key);
  }

  let overlap = 0;
  let idMatch = 0;
  let createdMatch = 0;
  let fieldDiffShops = 0;
  const fieldDiffCounts: Record<string, number> = {};
  for (const field of COMPARE_FIELDS) fieldDiffCounts[field] = 0;

  for (const [key, shopA] of mapA) {
    const shopB = mapB.get(key);
    if (!shopB) continue;
    overlap += 1;
    if (shopA.id === shopB.id) idMatch += 1;
    if (shopA.created_at === shopB.created_at) createdMatch += 1;

    let shopHasDiff = false;
    for (const field of COMPARE_FIELDS) {
      if (norm(shopA[field]) !== norm(shopB[field])) {
        fieldDiffCounts[field] = (fieldDiffCounts[field] ?? 0) + 1;
        shopHasDiff = true;
      }
    }
    if (shopHasDiff) fieldDiffShops += 1;
  }

  const areaDiff = diffAreaCounts(a.area_counts, b.area_counts);

  console.log(`\n=== Compare: ${labelA} vs ${labelB} ===`);
  console.log(`counts: ${labelA}=${a.shops.length} ${labelB}=${b.shops.length}`);
  console.log(`only in ${labelA}: ${onlyA.length}`);
  console.log(`only in ${labelB}: ${onlyB.length}`);
  if (onlyA.length && onlyA.length <= 20) {
    console.log(`  sample onlyA: ${onlyA.join(", ")}`);
  } else if (onlyA.length) {
    console.log(`  sample onlyA: ${onlyA.slice(0, 10).join(", ")} ...`);
  }
  if (onlyB.length && onlyB.length <= 20) {
    console.log(`  sample onlyB: ${onlyB.join(", ")}`);
  } else if (onlyB.length) {
    console.log(`  sample onlyB: ${onlyB.slice(0, 10).join(", ")} ...`);
  }
  console.log(`overlap (hotpepper_id): ${overlap}`);
  console.log(
    `id match: ${idMatch}/${overlap} (${overlap ? ((100 * idMatch) / overlap).toFixed(2) : "n/a"}%)`,
  );
  console.log(
    `created_at match: ${createdMatch}/${overlap} (${overlap ? ((100 * createdMatch) / overlap).toFixed(2) : "n/a"}%)`,
  );
  console.log(`shops with other field diffs: ${fieldDiffShops}`);
  const fieldParts = Object.entries(fieldDiffCounts)
    .filter(([, n]) => n > 0)
    .sort((x, y) => y[1] - x[1])
    .map(([f, n]) => `${f}=${n}`);
  console.log(
    `field diff counts: ${fieldParts.length ? fieldParts.join(" ") : "(none)"}`,
  );
  console.log(
    `area_counts diffs: large=${areaDiff.largeDiffs} middle=${areaDiff.middleDiffs}`,
  );
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.staleFrom) {
    analyzeStale(loadSnapshot(args.staleFrom), args.staleFrom);
  }

  if (args.paths.length === 0 && args.staleFrom) {
    return;
  }

  if (args.paths.length !== 2) {
    console.error(
      "Usage: npm run compare-shops-json -- [--stale-from=r2.json] a.json b.json",
    );
    process.exit(1);
  }

  const [pathA, pathB] = args.paths;
  const a = loadSnapshot(pathA!);
  const b = loadSnapshot(pathB!);
  compareSnapshots(pathA!, a, pathB!, b);
}

main();
