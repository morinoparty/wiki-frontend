import type {
  CategoryOptionEnumValue,
  EditorSummary,
  CategoryOptionField,
  PostOptionValues,
  GetAllPostsOptions as HagakiGetAllPostsOptions,
  WikiCategory as HagakiCategory,
  WikiPost as HagakiPost,
  WikiPostDetail as HagakiPostDetail,
  WikiThumbnail,
} from "@morinoparty/hagaki";

export type {
  CategoryOptionEnumValue,
  CategoryOptionField,
  PostOptionValues,
  WikiThumbnail,
};

/**
 * 記事一件の編集者一人分の集計。wiki-content の生成物
 * (`article.json` の `editors`) が正で、履歴をユーザーごとに畳んだもの。
 * `userId` は better-auth の `session.user.id` と同じ値。
 */
export type ArticleEditor = EditorSummary;

// 生成物 (article.json) 由来のフィールド。hagaki の WikiPost には無い。
type GeneratedMetadata = {
  editors?: ArticleEditor[];
};

// 投稿データの型定義。カテゴリ固有の値 (enum の選択など) は hagaki 側の
// `option` (frontmatter の `option.<key>`) に入る
export type WikiPost = HagakiPost & GeneratedMetadata;

/**
 * frontmatter の YAML から読める値。hagaki は未知のキーを `extra` に
 * `unknown` で持つが、server function の戻り値はシリアライズ可能な型で
 * なければならないので、YAML が表せる値に絞る。
 */
export type FrontmatterValue =
  | string
  | number
  | boolean
  | null
  | Date
  | FrontmatterValue[]
  | { [key: string]: FrontmatterValue };

// 詳細取得時（bodyあり）。`editor` は frontmatter の編集者リスト
// (better-auth の user.id の配列)。空・未設定ならログイン済みの全員が編集できる。
// `extra` は hagaki が知らない frontmatter のキー (保存時にそのまま書き戻される)
export type WikiPostDetail = Omit<HagakiPostDetail, "extra"> & {
  extra?: Record<string, FrontmatterValue>;
};

/**
 * hagaki の記事詳細を、server function で返せる {@link WikiPostDetail} にする。
 * `extra` の値は frontmatter の YAML をパースしたものなので、
 * {@link FrontmatterValue} の範囲に収まる。
 */
export function toWikiPostDetail(post: HagakiPostDetail): WikiPostDetail;
export function toWikiPostDetail(
  post: HagakiPostDetail | null
): WikiPostDetail | null;
export function toWikiPostDetail(
  post: HagakiPostDetail | null
): WikiPostDetail | null {
  return post as WikiPostDetail | null;
}

export type GetAllPostsOptions = HagakiGetAllPostsOptions;

export type WikiCategory = HagakiCategory;

/** 記事の表示用日時。生成物が無い記事では空文字。 */
export function postDate(post: Pick<WikiPost, "updated" | "created">): string {
  return post.updated ?? post.created ?? "";
}
