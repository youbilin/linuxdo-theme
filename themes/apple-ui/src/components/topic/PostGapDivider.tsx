import { memo } from '@ld-shared/utils/memo';
import type { PostStreamGap } from '@ld-shared/utils/post-stream';

export interface PostGapDividerProps {
  prefix: string;
  gap: PostStreamGap;
  busy: boolean;
  onExpand: (ids: readonly number[], edge: 'start' | 'end') => void;
  onJumpToTop?: () => void;
}

/**
 * Unobtrusive on-demand divider for skipped floor ranges (after jumping to the
 * bottom, jumping to a middle floor, or deep-linking past #1).
 *
 * Strictly click-driven — never auto-loads on scroll — so reading near the
 * bottom never triggers background requests for earlier skipped floors.
 */
export const PostGapDivider = memo(function PostGapDivider({
  prefix,
  gap,
  busy,
  onExpand,
  onJumpToTop,
}: PostGapDividerProps) {
  const count = gap.ids.length;
  if (count <= 0) return null;

  const singleStep = count <= 20;
  const label = gap.isLeading
    ? `前面已省略 ${count} 楼`
    : gap.afterPostNumber
      ? `已跳过 ${count} 楼（#${gap.afterPostNumber + 1} ~ #${gap.beforePostNumber - 1}）`
      : `已跳过 ${count} 楼`;

  return (
    <div class={`${prefix}-gap-divider`} data-ld-part="post-gap" role="region" aria-label={label}>
      <span class={`${prefix}-gap-line`} aria-hidden="true" />
      <div class={`${prefix}-gap-pill`}>
        <span class={`${prefix}-gap-label ${prefix}-num`}>{label}</span>
        <div class={`${prefix}-gap-actions`}>
          {singleStep ? (
            <button
              type="button"
              class={`${prefix}-gap-btn`}
              disabled={busy}
              onClick={() => onExpand(gap.ids, gap.isLeading ? 'end' : 'start')}
            >
              {busy ? '加载中…' : `展开 ${count} 楼`}
            </button>
          ) : gap.isLeading ? (
            <>
              <button
                type="button"
                class={`${prefix}-gap-btn`}
                disabled={busy}
                onClick={() => onExpand(gap.ids, 'end')}
              >
                {busy ? '加载中…' : '加载上文 20 楼'}
              </button>
              {onJumpToTop && (
                <button
                  type="button"
                  class={`${prefix}-gap-btn`}
                  disabled={busy}
                  onClick={onJumpToTop}
                >
                  回到 #1
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                class={`${prefix}-gap-btn`}
                disabled={busy}
                onClick={() => onExpand(gap.ids, 'start')}
              >
                向下 20 楼
              </button>
              <button
                type="button"
                class={`${prefix}-gap-btn`}
                disabled={busy}
                onClick={() => onExpand(gap.ids, 'end')}
              >
                向上 20 楼
              </button>
            </>
          )}
        </div>
      </div>
      <span class={`${prefix}-gap-line`} aria-hidden="true" />
    </div>
  );
});
