export interface ReaderTailProps {
  /** Posts in the stream that are not loaded yet. */
  gapCount: number;
  busy: boolean;
  /** True when remaining stream ids repeatedly returned empty/unavailable. */
  exhausted?: boolean;
  prefix: string;
  onLoadMore: () => void;
  onJumpToBottom: () => void;
}

/**
 * Footer of the reading list.
 *
 * Two actions on purpose: "load the next page" keeps reading where the user is,
 * "go to the end" fetches the tail and jumps — the latter is what a long thread
 * actually needs, because scrolling alone only reaches the loaded page's end.
 */
export function ReaderTail({
  gapCount,
  busy,
  exhausted = false,
  prefix,
  onLoadMore,
  onJumpToBottom,
}: ReaderTailProps) {
  if (gapCount <= 0) return null;
  return (
    <div class={`${prefix}-load-more`}>
      {!exhausted && (
        <button
          type="button"
          class={`${prefix}-btn ${prefix}-btn-secondary`}
          disabled={busy}
          onClick={onLoadMore}
        >
          {busy ? '正在加载后续回复…' : `加载后续回复（剩余 ${gapCount} 楼）`}
        </button>
      )}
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
