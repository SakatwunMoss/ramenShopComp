import { shopIdFromHotpepperId } from "./shop-id";
import type { AreaLabel } from "./shops-snapshot";
import type { Shop } from "./types";
import {
  mapHotpepperShopToFields,
  type ShopFieldsFromHotpepper,
} from "./hotpepper/map-shop";
import type { HotpepperShop } from "./hotpepper/types";

/** API に出なくなってから残す最大日数 */
export const SHOP_RETENTION_DAYS = 28;

export type PreviousShopIndex = {
  byHotpepperId: Map<string, Shop>;
};

export function indexPreviousShops(shops: Shop[]): PreviousShopIndex {
  const byHotpepperId = new Map<string, Shop>();
  for (const shop of shops) {
    const hp = shop.hotpepper_id?.trim();
    if (!hp) continue;
    byHotpepperId.set(hp, shop);
  }
  return { byHotpepperId };
}

export function resolveLastSeenAt(shop: Shop): string | null {
  const raw = shop.last_seen_at?.trim() || shop.updated_at?.trim() || null;
  return raw || null;
}

function isWithinRetention(
  lastSeenAt: string,
  nowMs: number,
  retentionDays: number,
): boolean {
  const seenMs = Date.parse(lastSeenAt);
  if (Number.isNaN(seenMs)) return false;
  const maxAgeMs = retentionDays * 24 * 60 * 60 * 1000;
  return nowMs - seenMs <= maxAgeMs;
}

export type MergeShopsResult = {
  shops: Shop[];
  seenCount: number;
  carriedCount: number;
  droppedStaleCount: number;
  newCount: number;
};

/**
 * API で見えた店を upsert し、見えなかった前回店は last_seen_at が retention 内なら残す。
 */
export function mergeShopsWithPrevious(options: {
  apiShops: { shop: HotpepperShop; largeAreaCode: string }[];
  previous: PreviousShopIndex;
  nowIso: string;
  retentionDays?: number;
}): MergeShopsResult {
  const retentionDays = options.retentionDays ?? SHOP_RETENTION_DAYS;
  const nowMs = Date.parse(options.nowIso);
  const byHp = new Map<string, Shop>();
  let newCount = 0;

  for (const { shop, largeAreaCode } of options.apiShops) {
    const fields = mapHotpepperShopToFields(shop, largeAreaCode);
    const prev = options.previous.byHotpepperId.get(fields.hotpepper_id);
    const id = prev?.id ?? shopIdFromHotpepperId(fields.hotpepper_id);
    const created_at = prev?.created_at ?? options.nowIso;
    if (!prev) newCount += 1;

    byHp.set(fields.hotpepper_id, {
      ...fieldsToShop(fields, id, created_at, options.nowIso, options.nowIso),
    });
  }

  const seenCount = byHp.size;
  let carriedCount = 0;
  let droppedStaleCount = 0;

  for (const [hp, prev] of options.previous.byHotpepperId) {
    if (byHp.has(hp)) continue;
    const lastSeen = resolveLastSeenAt(prev);
    if (lastSeen && isWithinRetention(lastSeen, nowMs, retentionDays)) {
      carriedCount += 1;
      byHp.set(hp, {
        ...prev,
        catch: prev.catch ?? null,
        last_seen_at: lastSeen,
      });
    } else {
      droppedStaleCount += 1;
    }
  }

  const shops = [...byHp.values()].sort((a, b) =>
    (b.updated_at ?? "").localeCompare(a.updated_at ?? ""),
  );

  return { shops, seenCount, carriedCount, droppedStaleCount, newCount };
}

function fieldsToShop(
  fields: ShopFieldsFromHotpepper,
  id: string,
  created_at: string,
  updated_at: string,
  last_seen_at: string,
): Shop {
  return {
    id,
    ...fields,
    created_at,
    updated_at,
    last_seen_at,
  };
}

export function buildAreaLabelMap(
  rows: {
    code: string;
    name: string;
    parent_code: string | null;
    level: "large" | "middle";
  }[],
): Record<string, AreaLabel> {
  const map: Record<string, AreaLabel> = {};
  for (const row of rows) {
    const code = row.code?.trim();
    if (!code) continue;
    map[code] = {
      name: row.name,
      parent_code: row.parent_code ?? null,
      level: row.level,
    };
  }
  return map;
}
