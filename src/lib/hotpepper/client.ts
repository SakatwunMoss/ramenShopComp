import type {
  GourmetResponse,
  HotpepperShop,
  LargeArea,
  LargeAreaResponse,
  MiddleArea,
  MiddleAreaResponse,
} from "./types";

export const GOURMET_URL =
  "https://webservice.recruit.co.jp/hotpepper/gourmet/v1/";
export const LARGE_AREA_URL =
  "https://webservice.recruit.co.jp/hotpepper/large_area/v1/";
export const MIDDLE_AREA_URL =
  "https://webservice.recruit.co.jp/hotpepper/middle_area/v1/";

export const HOTPEPPER_KEYWORD = "ラーメン";
export const HOTPEPPER_PAGE_SIZE = 100;
export const HOTPEPPER_SLEEP_MS = 200;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

async function fetchJson<T>(url: URL): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url.toString()}`);
  }
  return (await res.json()) as T;
}

export async function fetchLargeAreas(apiKey: string): Promise<LargeArea[]> {
  const url = new URL(LARGE_AREA_URL);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("format", "json");
  const data = await fetchJson<LargeAreaResponse>(url);
  if (data.results.error?.length) {
    throw new Error(
      `large_area API error: ${data.results.error.map((e) => e.message).join(", ")}`,
    );
  }
  return asArray(data.results.large_area);
}

export async function fetchMiddleAreas(
  apiKey: string,
  largeAreaCode: string,
): Promise<MiddleArea[]> {
  const url = new URL(MIDDLE_AREA_URL);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("format", "json");
  url.searchParams.set("large_area", largeAreaCode);
  const data = await fetchJson<MiddleAreaResponse>(url);
  if (data.results.error?.length) {
    throw new Error(
      `middle_area API error: ${data.results.error.map((e) => e.message).join(", ")}`,
    );
  }
  return asArray(data.results.middle_area);
}

export async function fetchShopsPage(
  apiKey: string,
  largeAreaCode: string,
  start: number,
): Promise<{ available: number; shops: HotpepperShop[] }> {
  const url = new URL(GOURMET_URL);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("format", "json");
  url.searchParams.set("keyword", HOTPEPPER_KEYWORD);
  url.searchParams.set("large_area", largeAreaCode);
  url.searchParams.set("count", String(HOTPEPPER_PAGE_SIZE));
  url.searchParams.set("start", String(start));

  const data = await fetchJson<GourmetResponse>(url);
  if (data.results.error?.length) {
    throw new Error(
      `gourmet API error: ${data.results.error.map((e) => e.message).join(", ")}`,
    );
  }

  return {
    available: Number(data.results.results_available),
    shops: asArray(data.results.shop),
  };
}

/** 1大エリアの店舗を全ページ取得する（失敗時は throw） */
export async function fetchAllShopsForLargeArea(
  apiKey: string,
  largeArea: LargeArea,
): Promise<HotpepperShop[]> {
  console.log(`\n▶ ${largeArea.name} (${largeArea.code})`);
  let start = 1;
  let available = Infinity;
  const all: HotpepperShop[] = [];

  while (start <= available) {
    const page = await fetchShopsPage(apiKey, largeArea.code, start);
    available = page.available;
    console.log(
      `  start=${start} fetched=${page.shops.length} available=${available}`,
    );
    all.push(...page.shops);
    if (page.shops.length === 0) break;
    start += HOTPEPPER_PAGE_SIZE;
    if (start > available) break;
    await sleep(HOTPEPPER_SLEEP_MS);
  }

  return all;
}
