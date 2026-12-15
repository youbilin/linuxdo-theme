/* ==========================================================================
   PostGapBar & PostTailLoader — Complete Topic Stream Pagination UI
   - Renders leading gaps (when deep-linked past #1) and middle skipped gaps
     (after jumping to a floor or tail) so NO replies can ever become unreachable.
   - Sequential "Load More" always calls `loadMore({ manual: true })` (next batch
     in order), with an optional secondary "Jump to End" button when >20 remain.
   ========================================================================== */

import type { PostStreamGap } from '../utils/post-stream';

export interface PostGapBarProps {
  gap: PostStreamGap;
  isLeading?: boolean;
  loading?: boolean;
  onExpand: (gap: PostStreamGap, edge: 'start' | 'end') => void;
  onJumpFirst?: () => void;
}

export function PostGapBar({
  gap,
  isLeading = false,
  loading = false,
  onExpand,
  onJumpFirst,
}: PostGapBarProps) {
  const count = gap.ids.length;
  if (count <= 0) return null;
  const step = Math.min(20, count);

  return (
    <div data-ld-post-gap="1" data-ld-part="post-gap">
      <span data-ld-post-gap-label="1">
        {isLeading ? `前面还有 ${count} 条历史记录未展开` : `此处省略了 ${count} 条记录`}
      </span>
      <div data-ld-post-gap-acts="1">
        {isLeading ? (
          <>
            <button
              type="button"
              data-ld-gap-btn="1"
              disabled={loading}
              onClick={() => onExpand(gap, 'end')}
            >
              {loading ? '加载中…' : `向上展开 ${step} 条`}
            </button>
            {onJumpFirst && count > step && (
              <button
                type="button"
                data-ld-gap-btn="1"
                disabled={loading}
                onClick={onJumpFirst}
              >
                回到首条
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              data-ld-gap-btn="1"
              disabled={loading}
              onClick={() => onExpand(gap, 'start')}
            >
              {loading ? '加载中…' : `展开后续 ${step} 条`}
            </button>
            {count > step && (
              <button
                type="button"
                data-ld-gap-btn="1"
                disabled={loading}
                onClick={() => onExpand(gap, 'end')}
              >
                从下方展开 {step} 条
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export interface PostTailLoaderProps {
  trailingCount: number;
  loading?: boolean;
  paused?: boolean;
  loadLabel?: string;
  tailLabel?: string;
  onLoadMore: () => void;
  onLoadTail?: () => void;
}

export function PostTailLoader({
  trailingCount,
  loading = false,
  paused = false,
  loadLabel,
  tailLabel = '直达末尾',
  onLoadMore,
  onLoadTail,
}: PostTailLoaderProps) {
  if (trailingCount <= 0) return null;
  const step = Math.min(20, trailingCount);
  const label =
    loadLabel ||
    (paused
      ? `自动续载已暂停 · 点击继续加载 ${step} 条（剩余 ${trailingCount} 条）`
      : `加载更多（每次 ${step} 条，剩余 ${trailingCount} 条）`);

  return (
    <div data-ld-tail-loader="1" data-ld-part="post-tail-loader">
      <button
        type="button"
        data-ld-tail-btn="primary"
        disabled={loading}
        onClick={onLoadMore}
      >
        {loading ? '加载中…' : label}
      </button>
      {onLoadTail && trailingCount > 20 && (
        <button
          type="button"
          data-ld-tail-btn="secondary"
          disabled={loading}
          onClick={onLoadTail}
        >
          {tailLabel}
        </button>
      )}
    </div>
  );
}
