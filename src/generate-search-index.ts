import path from "node:path";
import { writeFile } from "node:fs/promises";
import { getHagakiClient } from "./lib/hagaki";
import { articleImageUrl } from "./lib/content";
import { getAllCategories } from "./lib/getAllCategories";
import { getPostBySlug } from "./lib/getPostBySlug";
import { toSearchText, type PostDocument } from "./lib/searchDocument";
import { postDate } from "./types/wiki";

const baseDir = path.join(process.cwd(), "public");

export const generateSearchIndex = async () => {
  // getAllPosts はネットワークエラーを空配列に丸めるので使わず、失敗を main() まで上げる
  const posts = await getHagakiClient().posts.list({
    sortBy: "updated",
    order: "desc",
  });
  const slugs = posts.map((post) => post.slug);
  const categoryTitles = new Map(
    (await getAllCategories()).map((category) => [category.slug, category.title])
  );
  const searchIndex: PostDocument[] = [];

  for (const slug of slugs) {
    const fileContent = await getPostBySlug(slug);
    if (!fileContent) continue;

    searchIndex.push({
      slug,
      title: fileContent.title,
      description: fileContent.description ?? "",
      category:
        categoryTitles.get(fileContent.category ?? "") ??
        fileContent.category ??
        "",
      date: postDate(fileContent),
      thumbnail: fileContent.thumbnail
        ? articleImageUrl(fileContent.uuid, fileContent.thumbnail.imageId)
        : null,
      content: toSearchText(fileContent.body),
    });
  }

  await writeFile(
    path.join(baseDir, "search-index.json"),
    JSON.stringify(searchIndex)
  );

  // インデックスのファイルサイズ（概算）
  const indexSize = JSON.stringify(searchIndex).length / 1024; // KB単位

  console.log(
    `検索インデックスを生成しました。合計 ${
      searchIndex.length
    } 件の記事をインデックス化しました。（サイズ: 約${indexSize.toFixed(2)}KB）`
  );
};

/**
 * `pnpm run generate:index` (cf build の前) から呼ばれる。
 *
 * 検索 index は配信中の wiki-content から作るので、wiki-content がまだ
 * deploy されていない・落ちているときは取得に失敗する。
 *
 * - 本番 deploy (GitHub Actions の main への push と main での手動実行) では
 *   失敗をそのまま build の失敗にする。
 *   検索が黙って空になった版を出さないため
 * - それ以外 (PR の dry-run、ローカル) では空の index を書いて警告だけ出し、
 *   build は続ける
 */
async function main() {
  try {
    await generateSearchIndex();
  } catch (error) {
    // deploy.yml が本番 deploy する条件 (pull_request 以外で main) と合わせる
    const isProductionDeploy =
      process.env.CI === "true" &&
      process.env.GITHUB_EVENT_NAME !== "pull_request" &&
      process.env.GITHUB_REF === "refs/heads/main";
    if (isProductionDeploy) {
      console.error("::error::検索インデックスを生成できませんでした", error);
      process.exit(1);
    }
    console.warn(
      "::warning::検索インデックスを生成できなかったため、空のインデックスを書き出します",
      error
    );
    await writeFile(path.join(baseDir, "search-index.json"), "[]");
  }
}

await main();
