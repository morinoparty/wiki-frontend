# wiki-frontend

MoripaWiki の閲覧・編集 UI。[TanStack Start](https://tanstack.com/start) で書いたアプリを
Cloudflare Workers で動かします。記事の読み書きは
[hagaki](https://github.com/morinoparty/hagaki) 経由です。

- 配信 URL: <https://wiki.morino.party> (Worker 名 `wiki-frontend`。`https://wiki-frontend.<subdomain>.workers.dev` でも開ける)
- ビルド: [Vite+](https://viteplus.dev/) (`vp`)。`vite` は catalog で Vite+ のコアに差し替えている
- デプロイ: Cloudflare CLI [`cf`](https://developers.cloudflare.com/cf/) (beta)。main への push で GitHub Actions が実行
- コンテンツ: [morinoparty/wiki-content](https://github.com/morinoparty/wiki-content)
  (`https://wiki-content.<subdomain>.workers.dev` から配信)
- Minecraft のアセット: [morinoparty/mc-assets](https://github.com/morinoparty/mc-assets)
  (`https://mc-assets.morinoparty.workers.dev` から配信)

## 構成

```
.
├── cloudflare.config.ts        # Worker 定義 (名前、バインディング、secret)
├── vite.config.ts              # Vite+ (TanStack Start + Cloudflare Vite plugin)
├── panda.config.ts             # Panda CSS (chlorophyll のプリセット)
├── .github/workflows/deploy.yml
└── src/
    ├── routes/                 # ファイルベースのルート (ページと server route)
    ├── router.tsx              # ルーター (routeTree.gen.ts は自動生成)
    ├── server/                 # server function (記事の作成・更新・履歴、データ取得、認証)
    ├── components/
    ├── lib/                    # hagaki client, 認証 (better-auth), env の読み出し
    └── generate-search-index.ts
```

- 公開ページは配信中の wiki-content (`article.json` など) を読みます。
  配信元は `src/lib/content.ts` の `CONTENT_BASE_URL`。
- 編集はダッシュボードから行い、保存すると hagaki が wiki-content へコミットします。
  wiki-content の Actions がデプロイすると公開ページに反映されます。
- エディタに入れた画像はブラウザで AVIF にし、保存時に本文と同じコミットへ入れます
  (詳細は [`src/server/README.md`](src/server/README.md))。
- Minecraft 系コンポーネント (chlorophyll の `MinecraftItem` など) は、`src/components/ui/provider.tsx` の
  `MinecraftProvider` を通して mc-assets のモデル・テクスチャを読みます。配信元は `src/lib/minecraft-assets.ts` の `MINECRAFT_ASSETS_URL`。
- プレイヤーの顔 (`PlayerAvatar`) とスキン (`SkinViewer`) は、同じ `MinecraftProvider` の `config` で
  mc-api (`src/lib/mc-api.ts` の `MC_API_URL`) から読みます。mc-api は morinoparty に参加したことのあるプレイヤーだけを返します。
- `/sitemap.xml` (`src/routes/sitemap[.]xml.ts`) は、配信中の `article.json` と `categories.json` から
  トップ、カテゴリ一覧、ライセンス、各カテゴリ、各記事の URL をリクエスト時に組み立てます。draft と未デプロイの記事は載りません。
  `/robots.txt` (`src/routes/robots[.]txt.ts`) はこの sitemap を指し、`/dashboard` と `/api/` をクロール対象から外します。
  本番・preview・ローカルで origin が変わるため、どちらも URL の origin はリクエストから組み立てます (`src/lib/request-origin.ts`)。
- サイドバーの検索 (`src/components/SearchBox.tsx`) は、ビルド時に作る `public/search-index.json` を FlexSearch で引きます。
  本文は `toSearchText` (`src/lib/searchDocument.ts`) でタグや Markdown の記法を除いてから index に入れます。
- 未ログインで `/dashboard` に来たら、`src/routes/dashboard/route.tsx` の
  `beforeLoad` がサインイン (`/auth/sign-in?redirect=<元のパス>`) へ送ります。
- ログインボタン (サイドバー、記事の「このページを編集」) はサインインページを経由せず、直接 MineAuth へ遷移します。
  ログイン後は押したページ (編集ボタンなら編集ページ) に戻ります。戻り先は `RedirectPathSchema` (`src/server/types.ts`) でサイト内のパスに限ります。
- MineAuth には `openid profile email roles` のスコープを要求します。`roles` は LuckPerms のグループ名の配列で、
  better-auth の user の `roles` に入ります (`src/lib/auth.ts`)。`staff` グループのプレイヤーは記事の編集制限
  (下書きは作成者だけ) を無視できます。詳細は [`src/server/README.md`](src/server/README.md#編集の権限)。
- roles はログインした時点のスナップショットで、セッションの間は更新されません。LuckPerms のグループを
  変えたあとは、ログアウトしてログインし直す必要があります。下書きの作成者は
  リクエストのたびに判定するため、こちらは再ログインしなくても反映されます。

### Worker の env

| 名前 | 種類 | 内容 |
|---|---|---|
| `CLIENT_ID` | var (`cloudflare.config.ts`) | MineAuth の OAuth クライアント ID |
| `AUTH_SECRET` | secret | Better Auth の署名鍵 |
| `SERVER_URL` | secret | サーバー API のベース URL (例: `https://api.morino.party/`)。`<値>servers` の一覧を上から順に試し、OIDC discovery が応答した最初のサーバーを MineAuth の認証サーバーにする |
| `HAGAKI_GITHUB_TOKEN` | secret | wiki-content を読み書きする GitHub トークン |

MineAuth には `https://wiki.morino.party/api/auth/callback/MineAuth`
(ローカルでは `http://localhost:5173/api/auth/callback/MineAuth`) をコールバックとして登録します。

## 初回セットアップ

1. `.env.example` を `.env` にコピーし、値を埋める (`.env` は git 管理外)
   - `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN`: cf CLI 用。Worker には渡りません
   - `AUTH_SECRET` / `SERVER_URL` / `HAGAKI_GITHUB_TOKEN`: Worker secret
2. GitHub Actions の secrets にまとめて登録する

   ```sh
   gh secret set -f .env
   ```

`@morinoparty/chlorophyll-react` と `@morinoparty/hagaki` は npm から入れるため、`.npmrc` の設定やトークンは不要です。
`~/.npmrc` に `@morinoparty:registry=https://npm.pkg.github.com` が残っている場合は、GitHub Packages を読みにいくので削除してください。

## ローカル開発

Node.js 26.12 以上 (`.node-version`) と pnpm 12 (`packageManager`) を使います。

```sh
pnpm install          # prepare で panda codegen も走る
pnpm run dev          # ライセンス一覧と検索 index を作ってから vp dev
```

ビルドは Vite+ (`vp`) で行います (`vite` は vite-plus のコアに alias されている)。
Cloudflare Vite plugin が Worker secret を `.env` から読みます。生成物だけ作り直すときは
`pnpm run generate`、型チェックは `pnpm run typecheck` です。

## デプロイ

main に push するか、main で手動実行すると `.github/workflows/deploy.yml` が
`pnpm run generate` → `vp build` → `cf deploy --prebuilt --mode production` を実行します。
pull request では dry-run まで行います。Worker secret は GitHub secrets から
ファイルを作り、`cf deploy --secrets-file` で渡します。

pull request では、本番に deploy しない Worker Version を
`cf workers versions create --preview-alias` で upload し、
preview の URL を PR にコメントします (push のたびに同じコメントを書き換えます)。

- `https://pr-<番号>-wiki-frontend.<subdomain>.workers.dev` は、その PR の最新の commit を返します。
- `https://<Version ID の先頭 8 桁>-wiki-frontend.<subdomain>.workers.dev` は、その commit の Version に固定されます。
  commit SHA は数字で始まることがあり、英小文字で始める必要がある alias には使えないため、Version の URL を使います。
- preview URL を返すには `cloudflare.config.ts` の `previewUrls: true` が本番に deploy されている必要があります。
- secret は本番の Worker のものを引き継ぎます。そのため、preview から保存した記事も wiki-content にコミットされます。
- MineAuth のコールバックは origin ごとに登録が要ります。preview の origin を登録していなければ、preview ではログインできません。
- fork と Dependabot の PR には repository secrets が渡らないので、preview を作りません。

検索 index は配信中の wiki-content から作ります。取得に失敗したとき、本番 deploy (main への push と main での手動実行)
では build を止め、PR やローカルでは空の index で続けます。

Dependabot の PR は、`.github/workflows/dependabot_auto_merge.yml` が Deploy の成功後に squash マージします。
対象は patch / minor の更新だけで、major の更新は手でマージします。
GITHUB_TOKEN によるマージでは push のワークフローが起動しないため、マージ後に `deploy.yml` を main で手動実行の扱いで起動して本番 deploy します。`.github/workflows` を変える PR (GitHub Actions の更新など) は GITHUB_TOKEN ではマージできないため、手でマージします。

手元から deploy するときは `.env` の `CLOUDFLARE_*` が使われます。

```sh
pnpm run deploy       # generate → vp build → cf deploy --prebuilt --mode production
```

Worker secret を設定・変更するときは、`--secrets-file` に JSON か `.env` 形式の
ファイルを渡します。`.env` をそのまま渡すと `CLOUDFLARE_*` まで Worker に入るので、
secret 3 つだけのファイルを別に作ってください。
