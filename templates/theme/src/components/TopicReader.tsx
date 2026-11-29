import { useEffect, useState } from 'preact/hooks';
import type { LdTopicDetail } from '@ld-shared/types/discourse';
import { fetchTopicDetail, isAbortError } from '@ld-shared/services/discourse-api';
import { buildTopicUrl } from '@ld-shared/router/routes';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import { getThemeRuntime } from '@ld-shared/theme/runtime';

interface TopicReaderProps {
  topicId: number | null;
  onClose: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/**
 * Reading surface: title + cooked post HTML, scrollable, Esc to close.
 * `cooked` is already sanitized server-side by Discourse; do not re-inject it
 * anywhere else.
 *
 * Extend with reactions / bookmarks / reply dock by calling the matching
 * `api*` helpers from `@ld-shared/services/discourse-api`.
 */
export function TopicReader({ topicId, onClose, onToast }: TopicReaderProps) {
  const prefix = getThemeRuntime().classPrefix;
  const panelRef = useFocusTrap<HTMLElement>(Boolean(topicId), { initialFocus: '[data-autofocus]' });
  const [detail, setDetail] = useState<LdTopicDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!topicId) {
      setDetail(null);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    void fetchTopicDetail(topicId, { signal: ctrl.signal })
      .then((d) => {
        if (!ctrl.signal.aborted) setDetail(d);
      })
      .catch((err) => {
        if (ctrl.signal.aborted || isAbortError(err)) return;
        const message = err instanceof Error ? err.message : '加载话题失败';
        setError(message);
        onToast(message, 'error');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [topicId, onToast]);

  useEffect(() => {
    if (!topicId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [topicId, onClose]);

  if (!topicId) return null;

  return (
    <div class={`${prefix}-reader-layer`} role="presentation" onClick={onClose}>
      <section
        ref={panelRef}
        class={`${prefix}-reader`}
        role="dialog"
        aria-modal="true"
        aria-label={detail?.title || '话题阅读'}
        onClick={(e) => e.stopPropagation()}
      >
        <header class={`${prefix}-reader-head`}>
          <button
            type="button"
            class={`${prefix}-icon-btn`}
            data-autofocus
            onClick={onClose}
            aria-label="关闭话题"
          >
            ✕
          </button>
          <span>{detail?.title || '加载中…'}</span>
          {detail && (
            <a
              class={`${prefix}-reader-link`}
              href={buildTopicUrl(detail.slug, detail.id)}
              target="_blank"
              rel="noreferrer"
            >
              原帖
            </a>
          )}
        </header>

        <div class={`${prefix}-reader-body`}>
          {loading && !detail && <div class={`${prefix}-state`}>正在加载话题…</div>}
          {error && !loading && (
            <div class={`${prefix}-state`} role="alert">
              {error}
            </div>
          )}
          {detail && (
            <article>
              <h1 class={`${prefix}-reader-title`}>{detail.title}</h1>
              <p class={`${prefix}-reader-meta`}>
                {detail.posts_count} 楼 · {detail.views} 浏览 · {detail.like_count} 赞
              </p>
              {detail.posts.map((post) => (
                <div key={post.id} class={`${prefix}-post`}>
                  <div class={`${prefix}-post-author`}>
                    @{post.username}
                    <span>#{post.post_number}</span>
                  </div>
                  <div class={`${prefix}-prose`} dangerouslySetInnerHTML={{ __html: post.cooked }} />
                </div>
              ))}
            </article>
          )}
        </div>
      </section>
    </div>
  );
}
