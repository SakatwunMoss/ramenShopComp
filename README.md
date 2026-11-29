# 麺くらべ（ramen-compare）

全国のラーメン店をエリア・系統で比較・検索するサイト。Next.js（App Router）+ **Cloudflare R2（店舗 JSON）** + HotPepper API + Cloudflare Workers。

> 掲載データはホットペッパーグルメ掲載店のみが対象です。個人経営の小規模店は網羅できない場合があります。

## 技術スタック

- TypeScript / Next.js (App Router) / Tailwind CSS
- ホスティング: **Cloudflare Workers**（`@opennextjs/cloudflare`）
- 店舗データ: **R2** の `shops.json`（Worker が読み、Server Components で利用）
- データ取得: HotPepper グルメサーチ API
- バッチ: GitHub Actions（週次）+ ローカル `npm run build-shops-json`

## データ流れ

```
HotPepper API
  → GitHub Actions: build-shops-json（メモリ集計・前回 R2 JSON から id/created_at 引継ぎ）
  → R2: shops/pending.json → shops.json + shops/history/YYYY-MM-DD.json
  → Workers: ASSETS_R2 から shops.json を読み込み（Cache API 約1日）
```

- 店舗詳細 URL は `/shops/{id}`。`id` は前回 JSON から `hotpepper_id` で引き継ぐ（新規のみ UUID v5）
- API に出なくなった店は `last_seen_at` 基準で最大28日保持し、その後 JSON から削除（詳細は 404）

## セットアップ

### 1. 依存関係

```bash
npm install
cp .env.local.example .env.local
```

### 2. Cloudflare（R2 / KV）

```bash
npx wrangler login
npx wrangler kv namespace create NEXT_INC_CACHE_KV
npx wrangler r2 bucket create ramen-compare-assets
# wrangler.toml の KV id を更新
```

### 3. 環境変数（`.env.local`）

| 変数 | 用途 |
|------|------|
| `HOTPEPPER_API_KEY` | HotPepper API キー |
| `CLOUDFLARE_ACCOUNT_ID` | アカウント ID（wrangler / Actions） |
| `CLOUDFLARE_API_TOKEN` | Workers / R2 編集権限付き API Token |
| `NEXT_PUBLIC_ADSENSE_CLIENT_ID` | AdSense（任意） |
| `NEXT_PUBLIC_SITE_URL` | 公開URL（canonical / OGP / sitemap 用。本番では必須推奨） |

アプリ本体は Workers の **R2 バインディング**で `shops.json` を読みます（公開キー不要）。

### 4. 店舗 JSON の作成（ローカル）

```bash
# 本番相当の前回スナップショットを使う場合
npx wrangler r2 object get ramen-compare-assets/shops.json \
  --file=output/previous-shops.json --remote

npm run build-shops-json -- --previous=output/previous-shops.json

# ローカル R2 に置く
npx wrangler r2 object put ramen-compare-assets/shops.json \
  --file=output/shops.json --local

# 書き込みなしで API だけ試す
npm run build-shops-json -- --previous=output/previous-shops.json --dry-run

# 初回のみ（前回 JSON が無いとき。通常は使わない）
# npm run build-shops-json -- --allow-no-previous
```

### 5. ローカル開発

```bash
npm run dev
```

`initOpenNextCloudflareForDev` により、ローカルでも R2 バインディングを利用できます。

## SEO・Search Console

### Google Search Console の所有権確認

どちらか一方でサイト所有権を確認します。

**A. HTML メタタグ（手早い）**

1. [Google Search Console](https://search.google.com/search-console) でプロパティを追加（URL プレフィックス）
2. 「HTML タグ」を選び、表示された `content` 値を控える
3. `src/app/layout.tsx` の `generateMetadata` に次を追加してデプロイする

```ts
verification: {
  google: "Search Console で発行されたコード",
},
```

4. Search Console で「確認」を押す

**B. DNS レコード（ドメイン単位・推奨）**

1. Search Console で「ドメイン」プロパティを追加
2. 表示された TXT レコードを DNS に追加
3. 反映後に確認

### サイトマップの送信

1. 本番で `https://あなたのドメイン/sitemap.xml` が開けることを確認
2. Search Console →「サイトマップ」→ `sitemap.xml` を送信
3. サイトマップは `/sitemap.xml`（単一ファイル）

本番では必ず `NEXT_PUBLIC_SITE_URL` を設定し、sitemap / robots / canonical の絶対 URL を正しいドメインにしてください。

### Lighthouse セルフチェック

デプロイ後（または `npm run preview` 後）に Chrome DevTools の Lighthouse で確認します。

1. シークレットウィンドウで対象 URL を開く（拡張機能の影響を避ける）
2. DevTools → Lighthouse → Categories で **Performance / SEO / Best Practices** を選択
3. モバイル・デスクトップそれぞれで実行
4. 特に確認したいページ例
   - トップ `/`
   - エリア LP `/areas/Z011`
   - 店舗詳細 `/shops/{id}`
5. SEO で canonical・メタ description・クロール可能なリンクが警告になっていないか確認
6. Performance で LCP（ヒーロー画像・店舗画像）と CLS を確認

## 画像・フォントについて（Cloudflare Workers）

`next/image` を利用していますが、Workers 環境では Vercel 向けの標準 Image Optimization が使えません。現状は `images.unoptimized: true` でレイアウト（width/height）による CLS 抑制のみ行い、配信は元 URL（HotPepper / 静的ファイル）のままです。

本番で最適化する場合は [OpenNext のガイド](https://opennext.js.org/cloudflare/howtos/image) に従い、`wrangler.toml` に Cloudflare Images の `IMAGES` バインディングを追加して `unoptimized` を外してください。

フォントは `@fontsource/shippori-mincho` / `@fontsource/zen-kaku-gothic-new` でセルフホストしています（ビルド成果物に同梱し、ランタイムの Google Fonts リクエストは発生しません）。日本語フォントは `next/font/google` だと数千分割ファイルの取得に失敗しやすいため、fontsource 方式を採用しています。

## Cloudflare Workers デプロイ

```bash
npm run preview
npm run deploy
```

## GitHub Actions

| Workflow | トリガー | 内容 |
|----------|----------|------|
| `deploy.yml` | `main` への push / 手動 | OpenNext ビルド → Cloudflare Workers デプロイ |
| `sync-shops.yml` | 週1回 / 手動 | HotPepper → `shops.json` を R2 に公開 |

必要な Secrets:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`（Workers + R2）
- `HOTPEPPER_API_KEY`（店舗同期用）
- `NEXT_PUBLIC_ADSENSE_CLIENT_ID`（任意・デプロイ時）
- `YAHOO_CLIENT_ID` など（アフィリエイト任意）

`sync-shops.yml` は `concurrency.group: sync-shops` で二重実行を防ぎます。`--allow-no-previous` は workflow には含めません（ローカル初回用）。

## ディレクトリ構成（要点）

```
src/app/                      # ページ（App Router）
  areas/                      # エリア別 LP
  shops/[id]/                # 店舗詳細
  sitemap.ts / robots.ts
src/lib/                      # 型 / 店舗クエリ / HotPepper / SEO
scripts/build-shops-json.ts   # HotPepper → shops.json
scripts/compare-shops-json.ts # スナップショット比較
wrangler.toml                 # Workers + KV + R2
```

## 本番切替・手作業チェックリスト（D1 廃止）

コード上の D1 依存は削除済みです。**Cloudflare 上の D1 データベース自体は、新しい週次バッチが本番で 2 回成功するまで削除しないでください**（切り戻し用）。

### A. 初回（この PR マージ後すぐ）

1. GitHub Actions → **Sync HotPepper shops** → **Run workflow**（`dry_run: false`）
2. ジョブ成功を確認。ログに `[gate] OK count ratio` / `OK id match` が出ていること
3. R2 を確認:
   - `shops.json` が更新されている
   - `shops/pending.json` がある
   - `shops/history/YYYY-MM-DD.json` がある
4. サイト確認:
   - トップ・エリア LP が表示される
   - 既存の `/shops/{id}` が開ける
   - 削除済み id（28日超で落ちた店）は **404**
   - `/compare?ids=有効,削除済み` は有効店だけにリダイレクトされエラーにならない
5. `sitemap.xml` に削除済み id が含まれないこと

### B. Secrets の整理

- **すぐ削除してよい**: 使わなくなったトークン権限の見直しのみ
- **`CLOUDFLARE_D1_DATABASE_ID`**: バッチが本番で **2 回連続成功したあと** に GitHub Secrets から削除
- `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` / `HOTPEPPER_API_KEY` は引き続き必要

### C. Cloudflare D1 の削除（条件付き）

実行条件:

1. 新 `sync-shops.yml` が本番で **2 回成功**している
2. R2 の `shops/history/` に少なくとも 2 日分ある
3. サイト表示・店舗 URL に問題がない

```bash
# 一覧で database_id を確認
npx wrangler d1 list

# 削除（不可逆。上記条件を満たしてから）
npx wrangler d1 delete ramen-compare
```

ダッシュボードから削除しても構いません。

## 注意

- ぐるなび API は使用しません
- AdSense はレイアウト上のプレースホルダのみ
- `/compare` はクエリ依存のため `robots.txt` と meta robots で noindex
