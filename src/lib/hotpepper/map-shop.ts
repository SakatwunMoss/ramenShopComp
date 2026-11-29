import type { HotpepperShop } from "./types";

/** HotPepper 店舗 → JSON 行の共通フィールド（id / created_at / last_seen_at は呼び出し側で付与） */
export type ShopFieldsFromHotpepper = {
  hotpepper_id: string;
  data_source: string;
  name: string;
  genre: string | null;
  catch: string | null;
  address: string | null;
  large_area_code: string | null;
  middle_area_code: string | null;
  small_area_code: string | null;
  lat: number | null;
  lng: number | null;
  budget: string | null;
  image_url: string | null;
  shop_url: string | null;
  phone: string | null;
  open_hours: string | null;
  close_days: string | null;
  access: string | null;
};

export function mapHotpepperShopToFields(
  shop: HotpepperShop,
  largeAreaCode: string,
): ShopFieldsFromHotpepper {
  const image =
    shop.photo?.pc?.l || shop.photo?.pc?.m || shop.logo_image || null;
  const catchText = shop.catch?.trim() || null;
  return {
    hotpepper_id: shop.id,
    data_source: "hotpepper",
    name: shop.name,
    genre: shop.genre?.name ?? null,
    catch: catchText,
    address: shop.address ?? null,
    large_area_code: shop.large_area?.code ?? largeAreaCode,
    middle_area_code: shop.middle_area?.code ?? null,
    small_area_code: shop.small_area?.code ?? null,
    lat: shop.lat ? Number(shop.lat) : null,
    lng: shop.lng ? Number(shop.lng) : null,
    budget: shop.budget?.name ?? null,
    image_url: image,
    shop_url: shop.urls?.pc ?? null,
    phone: shop.tel ?? null,
    open_hours: shop.open ?? null,
    close_days: shop.close ?? null,
    access: shop.access ?? null,
  };
}
