import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AffiliateProducts } from "@/components/AffiliateProducts";
import { CompareTable } from "@/components/CompareTable";
import {
  comparePagePath,
  MAX_COMPARE,
  parseCompareIds,
} from "@/lib/compare";
import { inferRamenStyleFromShop } from "@/lib/seo-en";
import { isShopsDataAvailable, getShopsByIds } from "@/lib/shops";
import type { Shop } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 比較中店舗の系統が1つに揃うときだけその系統。複数/不明は空＝ランダム */
function resolveCompareAffiliateStyleKeys(shops: Shop[]): string[] {
  const ids = shops
    .map((shop) => inferRamenStyleFromShop(shop)?.id)
    .filter((id): id is NonNullable<typeof id> => id != null);
  const unique = [...new Set(ids)];
  return unique.length === 1 ? [unique[0]!] : [];
}

type PageProps = {
  searchParams: Promise<{ ids?: string | string[] }>;
};

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const ids = parseCompareIds((await searchParams).ids);
  const count = ids.length;

  return {
    title: "店舗比較",
    description:
      count > 0
        ? `選択した${count}店舗をジャンル・予算・営業時間などで横並び比較。`
        : "選択したラーメン店をジャンル・予算・営業時間などで横並び比較。",
    alternates: {
      canonical: comparePagePath(ids),
    },
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function ComparePage({ searchParams }: PageProps) {
  const ids = parseCompareIds((await searchParams).ids);

  if (ids.length === 0 || ids.length > MAX_COMPARE) {
    // /compare 単体や不正 ids は 404 ではなく一覧へ（GSC の Not found 抑制）
    redirect("/");
  }

  const hasShopsData = await isShopsDataAvailable();
  if (!hasShopsData) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="font-[family-name:var(--font-display)] text-3xl tracking-wide sm:text-4xl">
          店舗比較
        </h1>
        <p className="mt-6 border border-line bg-steam/80 px-4 py-6 text-sm leading-relaxed text-ink-muted">
          店舗データ（R2 の shops.json）を読み込めません。週次バッチの実行後に再度お試しください。
        </p>
      </div>
    );
  }

  // 削除済み・不明な id は飛ばす（クエリに混ざっていても 404 にしない）
  const shops = await getShopsByIds(ids);
  if (shops.length === 0) {
    redirect("/");
  }

  const missingCount = ids.length - shops.length;
  const canonicalIds = shops.map((shop) => shop.id);
  if (missingCount > 0 || canonicalIds.join(",") !== ids.join(",")) {
    redirect(comparePagePath(canonicalIds));
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="mb-6">
        <Link
          href="/#shops"
          className="text-sm text-ink-muted transition hover:text-lacquer"
        >
          ← 一覧へ戻る
        </Link>
      </p>

      <header className="mb-8">
        <h1 className="font-[family-name:var(--font-display)] text-3xl tracking-wide sm:text-4xl">
          店舗比較
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {shops.length} 店舗を比較中
        </p>
      </header>

      <CompareTable shops={shops} />

      <AffiliateProducts
        styleKeys={resolveCompareAffiliateStyleKeys(shops)}
        limit={2}
        className="mt-8"
      />

      <p className="mt-6 text-xs text-ink-muted/70">
        ※営業時間・定休日などは変動する場合があります。来店前に各店舗の最新情報をご確認ください。
      </p>
    </div>
  );
}
