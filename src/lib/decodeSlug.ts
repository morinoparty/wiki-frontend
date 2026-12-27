/**
 * percent-encode 済みの slug (article.json の形) を復号する。
 * パスパラメータはルーターが encode し直すので、`Link` にはこの値を渡す。
 */
export function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}
