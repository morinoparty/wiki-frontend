import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { Link } from "@tanstack/react-router";
import { Document as FlexSearchDocument, Encoder } from "flexsearch";
import { Search, X } from "lucide-react";
import { Badge, IconButton, Spinner } from "@morinoparty/chlorophyll-react/components";
import { sva } from "styled-system/css";
import { decodeSlug } from "@/lib/decodeSlug";
import type { PostDocument } from "@/lib/searchDocument";

/** 検索するフィールド。先に並べたものほど結果の上に出る */
const SEARCH_FIELDS = ["title", "category", "description", "content"] as const;

/** フィールドごとの最大件数 */
const RESULTS_PER_FIELD = 20;

/** 抜粋で、検索語の前に残す文字数と全体の文字数 */
const EXCERPT_LEAD = 24;
const EXCERPT_LENGTH = 120;

const searchBoxStyles = sva({
  slots: [
    "trigger",
    "backdrop",
    "positioner",
    "content",
    "inputRow",
    "input",
    "close",
    "count",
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
    // サイドバーに置く検索ボタン。押すと画面中央の上寄りに検索ダイアログを開く
    trigger: {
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
      textStyle: "body",
      textAlign: "left",
      cursor: "pointer",
      "& > span": {
        opacity: 0.5,
      },
      _hover: {
        "& > span": {
          opacity: 0.8,
        },
      },
      _focusVisible: {
        outline: "2px solid",
        outlineColor: "border.interactive",
        outlineOffset: "-2px",
      },
    },
    // サイドバー (z-index: 100) より手前に出す
    backdrop: {
      position: "fixed",
      inset: "0",
      zIndex: 1000,
      bg: "black/40",
      backdropFilter: "blur(4px)",
    },
    positioner: {
      position: "fixed",
      inset: "0",
      zIndex: 1001,
      display: "flex",
      alignItems: "flex-start",
      justifyContent: "center",
      px: "16px",
      pt: { base: "10vh", mdDown: "16px" },
    },
    content: {
      display: "flex",
      flexDirection: "column",
      width: "100%",
      maxW: "960px",
      maxH: "80dvh",
      overflow: "hidden",
      bg: "bg.panel",
      borderRadius: "20px",
      boxShadow: "2xl",
      outline: "none",
    },
    inputRow: {
      flexShrink: 0,
      display: "flex",
      alignItems: "center",
      gap: { base: "16px", mdDown: "12px" },
      px: { base: "24px", mdDown: "16px" },
      py: { base: "18px", mdDown: "12px" },
      color: "colorPalette.fg",
    },
    input: {
      flex: 1,
      minWidth: 0,
      textStyle: "body",
      fontSize: "18px",
      outline: "none",
      bg: "transparent",
      color: "colorPalette.fg",
      _placeholder: {
        color: "colorPalette.fg",
        opacity: 0.5,
      },
    },
    // キーボードも余白も使いにくい画面幅でだけ出す
    close: {
      display: { base: "none", lgDown: "inline-flex" },
      flexShrink: 0,
    },
    count: {
      flexShrink: 0,
      px: { base: "24px", mdDown: "16px" },
      py: "10px",
      textStyle: "caption",
      color: "colorPalette.fg.subtle",
      borderTopWidth: "1px",
      borderTopColor: "border.subtle",
    },
    list: {
      listStyle: "none",
      px: { base: "12px", mdDown: "4px" },
      pb: "12px",
      m: 0,
      overflowY: "auto",
      overscrollBehavior: "contain",
    },
    link: {
      display: "grid",
      gridTemplateColumns: { base: "176px 1fr", smDown: "96px 1fr" },
      gap: { base: "20px", smDown: "12px" },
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
      borderRadius: "8px",
      objectFit: "cover",
      bg: "colorPalette.surface.hover",
    },
    text: {
      minWidth: 0,
    },
    title: {
      textStyle: "button",
      fontSize: "16px",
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
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: "8px",
      rowGap: "2px",
      mt: "6px",
      // 狭い画面では日付を途中で折らず、カテゴリの下へ回す
      whiteSpace: "nowrap",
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
      px: "24px",
      pt: "24px",
      pb: "40px",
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

/**
 * 記事検索。ボタンを押すと検索ダイアログを開く。
 *
 * @param compact サイドバーを畳む画面幅で使う、アイコンだけのボタンにする
 */
export const SearchBox = ({ compact = false }: { compact?: boolean }) => {
  const indexRef = useRef<FlexSearchDocument<PostDocument> | null>(null);
  // index には分かち書きした値を入れるので、表示用の元の値は slug で引く
  const postsRef = useRef(new Map<string, PostDocument>());
  const inputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [results, setResults] = useState<PostDocument[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const styles = searchBoxStyles();
  const terms = splitTerms(searchTerm);

  // インデックスの初期化。初めて開いたときに 1 度だけ読み込む
  useEffect(() => {
    if (!isOpen || indexRef.current) return;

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
  }, [isOpen]);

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

  // 上下キーで入力欄と結果のあいだを移動する
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = [
      ...(contentRef.current?.querySelectorAll<HTMLElement>("input, a") ?? []),
    ];
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = items[items.indexOf(document.activeElement as HTMLElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(details) => setIsOpen(details.open)}
      initialFocusEl={() => inputRef.current}
      lazyMount
      unmountOnExit
    >
      {compact ? (
        <Dialog.Trigger asChild>
          <IconButton aria-label="記事を検索">
            <Search />
          </IconButton>
        </Dialog.Trigger>
      ) : (
        <Dialog.Trigger className={styles.trigger}>
          <Search aria-hidden />
          <span>Search...</span>
        </Dialog.Trigger>
      )}
      <Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Positioner className={styles.positioner}>
          <Dialog.Content
            ref={contentRef}
            className={styles.content}
            aria-label="記事を検索"
            onKeyDown={handleKeyDown}
          >
            <div className={styles.inputRow}>
              <Search aria-hidden />
              <input
                ref={inputRef}
                type="search"
                placeholder="記事を検索"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="記事を検索"
                className={styles.input}
              />
              {isLoading && <Spinner size="sm" />}
              <Dialog.CloseTrigger asChild>
                <IconButton size="sm" aria-label="閉じる" className={styles.close}>
                  <X size={16} />
                </IconButton>
              </Dialog.CloseTrigger>
            </div>

            {terms.length > 0 && !isLoading && (
              <>
                <p className={styles.count} role="status">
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
              </>
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
