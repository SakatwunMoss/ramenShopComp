import { matchesRamenScope } from "./shop-filters";
import type { AreaCountEntry, ShopsSnapshot } from "./shops-snapshot";
import type { Shop } from "./types";

/** 店舗配列からエリア別件数（ramen / all）を集計する */
export function computeAreaCounts(shops: Shop[]): ShopsSnapshot["area_counts"] {
  const large: Record<string, AreaCountEntry> = {};
  const middle: Record<string, Record<string, AreaCountEntry>> = {};

  for (const shop of shops) {
    const largeCode = shop.large_area_code?.trim();
    const middleCode = shop.middle_area_code?.trim();

    if (largeCode) {
      const entry = (large[largeCode] ??= { ramen: 0, all: 0 });
      entry.all += 1;
      if (matchesRamenScope(shop, true)) entry.ramen += 1;
    }

    if (largeCode && middleCode) {
      const byLarge = (middle[largeCode] ??= {});
      const entry = (byLarge[middleCode] ??= { ramen: 0, all: 0 });
      entry.all += 1;
      if (matchesRamenScope(shop, true)) entry.ramen += 1;
    }
  }

  return { large, middle };
}
