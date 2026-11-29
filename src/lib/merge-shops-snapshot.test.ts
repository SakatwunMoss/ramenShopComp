import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HotpepperShop } from "./hotpepper/types";
import {
  indexPreviousShops,
  mergeShopsWithPrevious,
} from "./merge-shops-snapshot";
import { shopIdFromHotpepperId } from "./shop-id";
import type { Shop } from "./types";

function prevShop(partial: Partial<Shop> & { hotpepper_id: string }): Shop {
  return {
    id: partial.id ?? "prev-uuid",
    hotpepper_id: partial.hotpepper_id,
    data_source: "hotpepper",
    name: partial.name ?? "旧店",
    genre: "ラーメン",
    catch: null,
    address: null,
    large_area_code: "Z011",
    middle_area_code: "Y005",
    small_area_code: null,
    lat: null,
    lng: null,
    budget: null,
    image_url: null,
    shop_url: null,
    phone: null,
    open_hours: null,
    close_days: null,
    access: null,
    created_at: partial.created_at ?? "2026-01-01T00:00:00.000Z",
    updated_at: partial.updated_at ?? "2026-01-01T00:00:00.000Z",
    last_seen_at: partial.last_seen_at,
  };
}

function apiShop(id: string, name: string): HotpepperShop {
  return { id, name, genre: { name: "ラーメン" } };
}

describe("mergeShopsWithPrevious", () => {
  it("keeps previous id and created_at for known shops", () => {
    const previous = indexPreviousShops([
      prevShop({
        hotpepper_id: "HP1",
        id: "keep-me",
        created_at: "2025-06-01T00:00:00.000Z",
      }),
    ]);
    const nowIso = "2026-11-29T00:00:00.000Z";
    const result = mergeShopsWithPrevious({
      apiShops: [{ shop: apiShop("HP1", "新名称"), largeAreaCode: "Z011" }],
      previous,
      nowIso,
    });
    assert.equal(result.shops.length, 1);
    assert.equal(result.shops[0]?.id, "keep-me");
    assert.equal(result.shops[0]?.created_at, "2025-06-01T00:00:00.000Z");
    assert.equal(result.shops[0]?.name, "新名称");
    assert.equal(result.shops[0]?.last_seen_at, nowIso);
  });

  it("assigns uuid v5 for brand new shops", () => {
    const result = mergeShopsWithPrevious({
      apiShops: [{ shop: apiShop("HP_NEW", "新規"), largeAreaCode: "Z011" }],
      previous: indexPreviousShops([]),
      nowIso: "2026-11-29T00:00:00.000Z",
    });
    assert.equal(result.shops[0]?.id, shopIdFromHotpepperId("HP_NEW"));
    assert.equal(result.newCount, 1);
  });

  it("drops shops whose last_seen_at is older than retention", () => {
    const previous = indexPreviousShops([
      prevShop({
        hotpepper_id: "OLD",
        updated_at: "2026-01-01T00:00:00.000Z",
        last_seen_at: "2026-01-01T00:00:00.000Z",
      }),
    ]);
    const result = mergeShopsWithPrevious({
      apiShops: [],
      previous,
      nowIso: "2026-11-29T00:00:00.000Z",
      retentionDays: 28,
    });
    assert.equal(result.shops.length, 0);
    assert.equal(result.droppedStaleCount, 1);
  });

  it("carries shops within retention when missing from API", () => {
    const previous = indexPreviousShops([
      prevShop({
        hotpepper_id: "RECENT",
        updated_at: "2026-11-20T00:00:00.000Z",
        last_seen_at: "2026-11-20T00:00:00.000Z",
      }),
    ]);
    const result = mergeShopsWithPrevious({
      apiShops: [],
      previous,
      nowIso: "2026-11-29T00:00:00.000Z",
      retentionDays: 28,
    });
    assert.equal(result.carriedCount, 1);
    assert.equal(result.shops[0]?.hotpepper_id, "RECENT");
  });
});
