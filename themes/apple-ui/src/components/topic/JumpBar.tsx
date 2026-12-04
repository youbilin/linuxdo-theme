import { memo } from '@ld-shared/utils/memo';
import { useRef, useState } from 'preact/hooks';
import { IconArrowDownToLine, IconArrowUpToLine } from '../Icons';

export interface JumpBarProps {
  /** Floor currently visible near the top of the reading viewport. */
  currentFloor: number;
  /** Floors currently mounted in the DOM. */
  loadedCount: number;
  /** Total posts in the stream (or `posts_count` before the stream arrives). */
  totalCount: number;
  /** Posts in the stream that are not loaded yet. */
  gapCount: number;
  /** Highest floor in the topic; the upper bound for scrubbing & floor input. */
  maxFloor: number;
  busy: boolean;
  /** True when ReplyDock sits directly beneath this bar. */
  hasReplyDock: boolean;
  onJumpToTop: () => void;
  onJumpToFloor: (floor: number) => void;
  onJumpToBottom: () => void;
  /** Class prefix of the owning theme (from `getThemeRuntime()`). */
  prefix: string;
}

/**
 * Apple-native docked floor navigation strip.
 *
 * Lives in the sheet's flex flow directly above `ReplyDock` instead of floating
 * over post content: zero ResizeObserver / interval polling, zero overlap with
 * post actions or the reply send button at any viewport width.
 */
export const JumpBar = memo(function JumpBar({
  currentFloor,
  loadedCount,
  totalCount,
  gapCount,
  maxFloor,
  busy,
  hasReplyDock,
  onJumpToTop,
  onJumpToFloor,
  onJumpToBottom,
  prefix,
}: JumpBarProps) {
  const [value, setValue] = useState('');
  const [scrubFloor, setScrubFloor] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const safeMax = Math.max(1, maxFloor || totalCount || 1);
  const safeCurrent = Math.max(1, Math.min(safeMax, currentFloor || 1));
  const displayFloor = scrubFloor ?? safeCurrent;
  const pct = safeMax > 1 ? Math.max(0, Math.min(100, ((displayFloor - 1) / (safeMax - 1)) * 100)) : 100;

  const floorFromClientX = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return safeCurrent;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return safeCurrent;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.max(1, Math.min(safeMax, Math.round(1 + ratio * (safeMax - 1))));
  };

  const handleScrubDown = (e: PointerEvent) => {
    if (safeMax <= 1 || busy) return;
    e.preventDefault();
    const target = e.currentTarget as HTMLDivElement;
    target.setPointerCapture?.(e.pointerId);
    setScrubFloor(floorFromClientX(e.clientX));
  };

  const handleScrubMove = (e: PointerEvent) => {
    if (scrubFloor === null) return;
    setScrubFloor(floorFromClientX(e.clientX));
  };

  const handleScrubUp = (e: PointerEvent) => {
    if (scrubFloor === null) return;
    const floor = floorFromClientX(e.clientX);
    setScrubFloor(null);
    if (floor <= 1) onJumpToTop();
    else if (floor >= safeMax) onJumpToBottom();
    else onJumpToFloor(floor);
  };

  const handleScrubKey = (e: KeyboardEvent) => {
    if (safeMax <= 1 || busy) return;
    const step = Math.max(1, Math.round(safeMax * 0.05));
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onJumpToFloor(Math.min(safeMax, safeCurrent + step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onJumpToFloor(Math.max(1, safeCurrent - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onJumpToTop();
    } else if (e.key === 'End') {
      e.preventDefault();
      onJumpToBottom();
    }
  };

  return (
    <div
      class={`${prefix}-sheet-jumpbar${hasReplyDock ? '' : ' is-standalone'}`}
      data-ld-part="jump-bar"
      role="group"
      aria-label="话题楼层导航"
    >
      <div class={`${prefix}-jump-left`}>
        <span
          class={`${prefix}-jump-progress ${prefix}-num`}
          data-ld-part="jump-progress"
          title={`当前 #${displayFloor} 楼 · 已加载 ${loadedCount} / ${totalCount} 楼`}
        >
          #{displayFloor}
          <span class={`${prefix}-jump-total`}> / {safeMax}</span>
        </span>

        {safeMax > 1 && (
          <div
            class={`${prefix}-jump-scrubber${scrubFloor !== null ? ' is-dragging' : ''}`}
            role="slider"
            tabIndex={0}
            aria-label="拖动跳转到指定楼层"
            aria-valuemin={1}
            aria-valuemax={safeMax}
            aria-valuenow={displayFloor}
            aria-valuetext={`第 ${displayFloor} 楼，共 ${safeMax} 楼`}
            onPointerDown={handleScrubDown}
            onPointerMove={handleScrubMove}
            onPointerUp={handleScrubUp}
            onPointerCancel={() => setScrubFloor(null)}
            onKeyDown={handleScrubKey}
          >
            <div ref={trackRef} class={`${prefix}-jump-track`}>
              <div class={`${prefix}-jump-fill`} style={{ width: `${pct}%` }} />
              <div class={`${prefix}-jump-thumb`} style={{ left: `${pct}%` }} />
              {scrubFloor !== null && (
                <div
                  class={`${prefix}-jump-scrub-tip ${prefix}-num`}
                  style={{ left: `${pct}%` }}
                  aria-hidden="true"
                >
                  #{scrubFloor}
                </div>
              )}
            </div>
          </div>
        )}

        {gapCount > 0 && (
          <span
            class={`${prefix}-jump-meta ${prefix}-num`}
            title={`话题共 ${totalCount} 条有效回复，当前已载入 ${loadedCount} 条`}
          >
            已载 {loadedCount}
          </span>
        )}
      </div>

      <div class={`${prefix}-jump-right`}>
        <form
          class={`${prefix}-jump-form`}
          onSubmit={(e) => {
            e.preventDefault();
            const floor = Number(value);
            setValue('');
            inputRef.current?.blur();
            if (Number.isFinite(floor) && floor >= 1) onJumpToFloor(Math.floor(floor));
          }}
        >
          <label class={`${prefix}-jump-field`}>
            <span class={`${prefix}-jump-hash`} aria-hidden="true">#</span>
            <input
              ref={inputRef}
              class={`${prefix}-jump-input ${prefix}-num`}
              type="number"
              min={1}
              max={safeMax}
              placeholder="跳楼"
              aria-label="输入楼层号并回车跳转"
              value={value}
              onInput={(e) => setValue((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setValue('');
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
          </label>
        </form>

        <div class={`${prefix}-jump-seg`}>
          <button
            type="button"
            class={`${prefix}-jump-action`}
            disabled={busy || safeCurrent <= 1}
            onClick={onJumpToTop}
            title="回到顶部 (#1)"
            aria-label="回到顶部"
          >
            <IconArrowUpToLine size={13} />
          </button>
          <span class={`${prefix}-jump-divider`} aria-hidden="true" />
          <button
            type="button"
            class={`${prefix}-jump-action is-bottom`}
            disabled={busy}
            onClick={onJumpToBottom}
            title={`跳到最后一楼 (#${safeMax})`}
          >
            <IconArrowDownToLine size={13} />
            <span>{busy ? '加载中…' : '到底部'}</span>
          </button>
        </div>
      </div>
    </div>
  );
});
