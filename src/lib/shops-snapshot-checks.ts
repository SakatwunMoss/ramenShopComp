import type { Shop } from "./types";

export type SnapshotGateResult = {
  ok: boolean;
  previousCount: number;
  nextCount: number;
  countRatio: number | null;
  /** 前回にも存在する hotpepper_id のうち id が一致した割合（0–1） */
  idMatchRatio: number | null;
  overlappingPrevious: number;
  idMatches: number;
  messages: string[];
};

const MIN_COUNT_RATIO = 0.9;
const MIN_ID_MATCH_RATIO = 0.99;

/**
 * 本番反映ゲート（件数 90% 以上・既存店の id 一致 99% 以上）。
 * previous が空のときは件数チェックのみスキップし、id 一致は N/A。
 */
export function evaluateSnapshotGates(
  previousShops: Shop[],
  nextShops: Shop[],
): SnapshotGateResult {
  const messages: string[] = [];
  const previousCount = previousShops.length;
  const nextCount = nextShops.length;

  const previousByHp = new Map<string, Shop>();
  for (const shop of previousShops) {
    const hp = shop.hotpepper_id?.trim();
    if (hp) previousByHp.set(hp, shop);
  }

  const nextByHp = new Map<string, Shop>();
  for (const shop of nextShops) {
    const hp = shop.hotpepper_id?.trim();
    if (hp) nextByHp.set(hp, shop);
  }

  let countRatio: number | null = null;
  let countOk = true;
  if (previousCount > 0) {
    countRatio = nextCount / previousCount;
    const pct = `${(countRatio * 100).toFixed(2)}%`;
    if (countRatio < MIN_COUNT_RATIO) {
      countOk = false;
      messages.push(
        `FAIL count ratio: next=${nextCount} previous=${previousCount} ratio=${pct} (need >= ${MIN_COUNT_RATIO * 100}%)`,
      );
    } else {
      messages.push(
        `OK count ratio: next=${nextCount} previous=${previousCount} ratio=${pct}`,
      );
    }
  } else {
    messages.push(
      `SKIP count ratio: no previous shops (next=${nextCount})`,
    );
  }

  let overlappingPrevious = 0;
  let idMatches = 0;
  for (const [hp, prev] of previousByHp) {
    const next = nextByHp.get(hp);
    if (!next) continue;
    overlappingPrevious += 1;
    if (next.id === prev.id) idMatches += 1;
  }

  let idMatchRatio: number | null = null;
  let idOk = true;
  if (overlappingPrevious > 0) {
    idMatchRatio = idMatches / overlappingPrevious;
    const pct = `${(idMatchRatio * 100).toFixed(2)}%`;
    if (idMatchRatio < MIN_ID_MATCH_RATIO) {
      idOk = false;
      messages.push(
        `FAIL id match: matched=${idMatches}/${overlappingPrevious} ratio=${pct} (need >= ${MIN_ID_MATCH_RATIO * 100}%)`,
      );
    } else {
      messages.push(
        `OK id match: matched=${idMatches}/${overlappingPrevious} ratio=${pct}`,
      );
    }
  } else {
    messages.push("SKIP id match: no overlapping hotpepper_id");
  }

  return {
    ok: countOk && idOk,
    previousCount,
    nextCount,
    countRatio,
    idMatchRatio,
    overlappingPrevious,
    idMatches,
    messages,
  };
}
