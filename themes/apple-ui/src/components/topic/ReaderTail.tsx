export interface ReaderTailProps {
  /** Reachable posts remaining strictly AFTER the last loaded post. */
  trailingCount: number;
  /** Skipped posts omitted in earlier leading/middle gaps (not trailing). */
  skippedCount?: number;
  /** Highest floor number currently loaded. */
  lastLoadedFloor?: number;
  busy: boolean;
  /** True when remaining tail stream ids repeatedly returned empty/unavailable. */
  exhausted?: boolean;
  /** True when scroll auto-load paused after a transient error or rate limit. */
  autoLoadPaused?: boolean;
  prefix: string;
  onLoadMore: () => void;
  onJumpToBottom: () => void;
}

/**
 * Footer of the reading list.
 *
 * Strictly reflects *trailing* posts after the last loaded floor: once the
 * real bottom of the topic is loaded (e.g. after clicking "到底部"), this shows
 * a calm end-of-thread marker instead of claiming skipped earlier floors are
 * "more replies below".
 */
export function ReaderTail({
  trailingCount,
  skippedCount = 0,
  lastLoadedFloor = 0,
  busy,
  exhausted = false,
  autoLoadPaused = false,
  prefix,
  onLoadMore,
  onJumpToBottom,
}: ReaderTailProps) {
  if (trailingCount <= 0 || exhausted) {
    if (lastLoadedFloor <= 0) return null;
    return (
      <div class={`${prefix}-reader-end ${prefix}-num`} data-ld-part="reader-end">
        <span>已到达最后一楼（#{lastLoadedFloor}）</span>
        {skippedCount > 0 && (
          <span class={`${prefix}-reader-end-sub`}>
            · 前面已跳过 {skippedCount} 楼（可向上按需展开）
          </span>
        )}
      </div>
    );
  }

  return (
    <div class={`${prefix}-load-more`} data-ld-part="reader-tail">
      <button
        type="button"
        class={`${prefix}-btn ${prefix}-btn-secondary`}
        disabled={busy}
        onClick={onLoadMore}
      >
        {busy
          ? '正在加载后续回复…'
          : autoLoadPaused
            ? `继续加载后续回复（剩余 ${trailingCount} 楼）`
            : `加载后续回复（剩余 ${trailingCount} 楼）`}
      </button>
      <button
        type="button"
        class={`${prefix}-btn ${prefix}-btn-secondary`}
        disabled={busy}
        onClick={onJumpToBottom}
      >
        直接到底部
      </button>
    </div>
  );
}
