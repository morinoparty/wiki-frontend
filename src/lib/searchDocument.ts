import { extractPlainText } from "@morinoparty/hagaki/search";

/** 検索 index (`public/search-index.json`) の 1 件。値はそのまま画面に出せる表示用。 */
export type PostDocument = {
  /** percent-encode 済みの slug (article.json と同じ) */
  slug: string;
  title: string;
  description: string;
  /** カテゴリの表示名 */
  category: string;
  /** 最終更新日時 (ISO 8601)。不明なら空文字 */
  date: string;
  /** サムネイルの URL。未設定なら null */
  thumbnail: string | null;
  /** 記法やタグを除いた本文 */
  content: string;
};

/**
 * 記事本文 (MDX) を検索結果に出せるプレーンテキストにする。
 *
 * タグや記法は hagaki の `extractPlainText` が落とす。ここでは残ったものを取り除く。
 * - GFM を解釈しないために残る、表の罫線 (`| --- |`) とセルの区切り、取り消し線の `~~`
 * - 括弧などに隣接していて、CommonMark が強調とみなさない `**`
 */
export function toSearchText(body: string): string {
  return extractPlainText(body)
    .replace(/^[\s|:-]*-{2,}[\s|:-]*$/gm, "")
    .replace(/~~|[*\\]{2,}/g, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
