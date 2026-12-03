export interface ReaderStateProps {
  /** Error message to show, or null when this is the empty state. */
  error: string | null;
  topicId: number | null;
  prefix: string;
  onRetry: () => void;
}

/**
 * Shown when a topic has neither content, loading state nor error — or when the
 * fetch failed.
 *
 * Without a branch for this case the reading sheet renders an empty shell, which
 * looks like the theme broke. It also carries the retry action, because the
 * usual cause (a Cloudflare challenge) passes on a second attempt.
 */
export function ReaderState({ error, topicId, prefix, onRetry }: ReaderStateProps) {
  return (
    <div class={`${prefix}-empty`}>
      <div style={{ fontWeight: 600 }}>{error || '话题内容未能加载'}</div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          class={`${prefix}-btn ${prefix}-btn-primary ${prefix}-btn-sm`}
          onClick={onRetry}
        >
          重试
        </button>
        {topicId && (
          <a class={`${prefix}-btn ${prefix}-btn-secondary ${prefix}-btn-sm`} href={`/t/${topicId}`}>
            前往原帖查看
          </a>
        )}
      </div>
    </div>
  );
}
