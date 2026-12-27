import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Document as FlexSearchDocument, Encoder } from "flexsearch";
import { Search } from "lucide-react";
import { Badge, Spinner } from "@morinoparty/chlorophyll-react/components";
import { css, sva } from "styled-system/css";
import { decodeSlug } from "@/lib/decodeSlug";
import type { PostDocument } from "@/lib/searchDocument";

/** 検索するフィールド。先に並べたものほど結果の上に出る */
const SEARCH_FIELDS = ["title", "category", "description", "content"] as const;

/** フィールドごとの最大件数 */
const RESULTS_PER_FIELD = 20;

/** 抜粋で、検索語の前に残す文字数と全体の文字数 */
const EXCERPT_LEAD = 24;
const EXCERPT_LENGTH = 120;

// 読み込み中スピナーの左余白（見た目そのものは chlorophyll の Spinner が持つ）
const spinnerLayout = css({ ml: "8px" });

const searchBoxStyles = sva({
  slots: [
    "container",
    "searchLabel",
    "searchInput",
    "popover",
    "header",
    "list",
    "link",
    "thumbnail",
    "text",
    "title",
    "excerpt",
    "meta",
    "highlight",
    "empty",
  ],
  base: {
    container: {
      position: "relative",
    },
    searchLabel: {
      display: "flex",
      alignItems: "center",
      gap: "16px",
      width: {
        base: "calc(100% + 42px + 32px)",
        lgDown: "100%",
      },
      pb: {
        base: "24px",
        lgDown: "16px",
      },
      pl: {
        base: "42px",
        lgDown: "0",
      },
      pr: {
        base: "32px",
        lgDown: "0",
      },
      ml: {
        base: "-42px",
        lgDown: "0",
      },
      color: "colorPalette.fg",
      borderBottom: "1px solid",
      borderColor: "border.subtle",
      cursor: "text",
    },
    searchInput: {
      width: "100%",
      textStyle: "body",
      outline: "none",
      color: "colorPalette.fg",
      _placeholder: {
        color: "colorPalette.fg",
        opacity: 0.5,
      },
    },
    popover: {
      position: "absolute",
      top: "100%",
      left: 0,
      mt: "8px",
      zIndex: 40,
      display: "flex",
      flexDirection: "column",
      width: "min(600px, calc(100vw - 84px))",
      maxH: "70vh",
      overflow: "hidden",
      bg: "bg.panel",
      border: "1px solid",
      borderColor: "border.subtle",
      borderRadius: "16px",
      boxShadow: "0 8px 32px rgba(0,0,0,0.12)",
    },
    header: {
      flexShrink: 0,
      px: "20px",
      py: "12px",
      textStyle: "caption",
      color: "colorPalette.fg.subtle",
      borderBottom: "1px solid",
      borderColor: "border.subtle",
    },
    list: {
      listStyle: "none",
      p: "8px",
      m: 0,
      overflowY: "auto",
      overscrollBehavior: "contain",
    },
    link: {
      display: "grid",
      gridTemplateColumns: "112px 1fr",
      gap: "16px",
      alignItems: "start",
      p: "12px",
      borderRadius: "10px",
      outline: "none",
      transition: "background 0.15s",
      _hover: {
        bg: "colorPalette.surface.hover",
      },
      _focusVisible: {
        bg: "colorPalette.surface.hover",
      },
    },
    thumbnail: {
      width: "100%",
      aspectRatio: "16/9",
      borderRadius: "6px",
      objectFit: "cover",
      bg: "colorPalette.surface.hover",
    },
    text: {
      minWidth: 0,
    },
    title: {
      textStyle: "button",
      fontSize: "15px",
      lineHeight: "1.5",
      color: "colorPalette.fg",
    },
    excerpt: {
      mt: "2px",
      fontSize: "13px",
      lineHeight: "1.6",
      color: "colorPalette.fg.subtle",
      lineClamp: 2,
      overflowWrap: "anywhere",
    },
    meta: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      mt: "6px",
      textStyle: "caption",
      color: "colorPalette.fg.subtle",
    },
    highlight: {
      bg: "transparent",
      fontWeight: "bold",
      color: "colorPalette.fg",
      textDecoration: "underline",
      textDecorationThickness: "2px",
      textUnderlineOffset: "3px",
    },
    empty: {
      px: "20px",
      py: "32px",
      textAlign: "center",
      fontSize: "14px",
      color: "colorPalette.fg.subtle",
    },
  },
});

/**
 * FlexSearch は空白や記号で単語を区切るので、日本語と英数字の境目と句読点の後に
 * 空白を入れておく (簡易な分かち書き)。index と検索語の両方に同じ処理をかける。
 */
function tokenizeJapanese(text: string): string {
  return text
    .replace(/([a-zA-Z0-9]+)([ぁ-んァ-ン一-龥])/g, "$1 $2")
    .replace(/([ぁ-んァ-ン一-龥])([a-zA-Z0-9]+)/g, "$1 $2")
    .replace(/([。、！？])/g, "$1 ");
}

/** 入力を空白で区切った検索語にする。 */
function splitTerms(query: string): string[] {
  return query.trim().split(/\s+/).filter(Boolean);
}

/** 検索語に一致した部分を `<mark>` で包む。 */
function Highlight({ text, terms, className }: {
  text: string;
  terms: string[];
  className?: string;
}) {
  if (terms.length === 0) return text;
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // キャプチャ付きの split なので、奇数番目が一致した部分になる
  return text
    .split(new RegExp(`(${escaped.join("|")})`, "gi"))
    .map((segment, index) =>
      index % 2 === 1 ? (
        <mark key={index} className={className}>
          {segment}
        </mark>
      ) : (
        segment
      )
    );
}

/** 本文から検索語のまわりを抜き出す。本文に無ければ説明文 (無ければ本文の冒頭) を使う。 */
function excerptOf(post: PostDocument, terms: string[]): string {
  const content = post.content.toLowerCase();
  const positions = terms
    .map((term) => content.indexOf(term.toLowerCase()))
    .filter((position) => position >= 0);
  if (positions.length === 0 && post.description) return post.description;

  const from =
    positions.length === 0 ? 0 : Math.max(0, Math.min(...positions) - EXCERPT_LEAD);
  const end = from + EXCERPT_LENGTH;
  return (
    (from > 0 ? "…" : "") +
    post.content.slice(from, end) +
    (end < post.content.length ? "…" : "")
  );
}

/** ISO 8601 の日時を日本語の日付にする。 */
function formatDate(date: string): string {
  return new Date(date).toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export const SearchBox = () => {
  const indexRef = useRef<FlexSearchDocument<PostDocument> | null>(null);
  // index には分かち書きした値を入れるので、表示用の元の値は slug で引く
  const postsRef = useRef(new Map<string, PostDocument>());
  const containerRef = useRef<HTMLDivElement>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [results, setResults] = useState<PostDocument[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const styles = searchBoxStyles();
  const terms = splitTerms(searchTerm);

  // インデックスの初期化
  useEffect(() => {
    async function initializeSearchIndex() {
      try {
        const index = new FlexSearchDocument<PostDocument>({
          preset: "match",
          tokenize: "reverse",
          // 既定では連続する同じ文字が 1 文字に縮められ、無関係な記事に一致する
          encoder: new Encoder({ dedupe: false }),
          document: { id: "slug", index: [...SEARCH_FIELDS] },
        });
        const res = await fetch("/search-index.json");
        const posts = (await res.json()) as PostDocument[];
        for (const post of posts) {
          index.add({
            ...post,
            title: tokenizeJapanese(post.title),
            description: tokenizeJapanese(post.description),
            content: tokenizeJapanese(post.content),
          });
          postsRef.current.set(post.slug, post);
        }
        indexRef.current = index;
      } catch (error) {
        console.error("検索インデックスの初期化に失敗しました:", error);
      }
      setIsLoading(false);
    }

    void initializeSearchIndex();
  }, []);

  // 検索処理
  useEffect(() => {
    const index = indexRef.current;
    if (searchTerm.trim() === "" || !index) {
      setResults([]);
      return;
    }
    const query = tokenizeJapanese(searchTerm);
    const slugs = new Set(
      SEARCH_FIELDS.flatMap((field) =>
        index
          .search(query, { index: field, limit: RESULTS_PER_FIELD })
          .flatMap(({ result }) => result.map(String))
      )
    );
    setResults(
      [...slugs].flatMap((slug) => postsRef.current.get(slug) ?? [])
    );
  }, [searchTerm, isLoading]);

  // 検索ボックスの外へフォーカスが移ったら閉じる
  const handleBlur = (event: FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
  };

  // Esc で閉じ、上下キーで入力欄と結果のあいだを移動する
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      setIsOpen(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = [
      ...(containerRef.current?.querySelectorAll<HTMLElement>("input, a") ?? []),
    ];
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = items[items.indexOf(document.activeElement as HTMLElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div
      ref={containerRef}
      className={styles.container}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    >
      <label className={styles.searchLabel}>
        <Search />
        <input
          type="search"
          placeholder="Search..."
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          aria-label="記事を検索"
          className={styles.searchInput}
        />
        {isLoading && <Spinner size="sm" className={spinnerLayout} />}
      </label>

      {isOpen && terms.length > 0 && !isLoading && (
        // tabIndex: 余白やスクロールバーを押しても、フォーカスが外へ出て閉じないようにする
        <div className={styles.popover} tabIndex={-1}>
          <p className={styles.header} role="status">
            {results.length} 件の記事
          </p>
          {results.length === 0 ? (
            <p className={styles.empty}>
              「{searchTerm.trim()}」に一致する記事はありません
            </p>
          ) : (
            <ul className={styles.list}>
              {results.map((post) => (
                <li key={post.slug}>
                  <Link
                    to="/$postId"
                    params={{ postId: decodeSlug(post.slug) }}
                    className={styles.link}
                    onClick={() => setIsOpen(false)}
                  >
                    <img
                      className={styles.thumbnail}
                      src={post.thumbnail ?? "/assets/placeholder.svg"}
                      alt=""
                      loading="lazy"
                    />
                    <div className={styles.text}>
                      <h3 className={styles.title}>
                        <Highlight
                          text={post.title}
                          terms={terms}
                          className={styles.highlight}
                        />
                      </h3>
                      <p className={styles.excerpt}>
                        <Highlight
                          text={excerptOf(post, terms)}
                          terms={terms}
                          className={styles.highlight}
                        />
                      </p>
                      <div className={styles.meta}>
                        {post.category && (
                          <Badge variant="outline" size="sm">
                            {post.category}
                          </Badge>
                        )}
                        {post.date && <time dateTime={post.date}>{formatDate(post.date)}</time>}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
