import { memo } from '@ld-shared/utils/memo';
import type { LdAcceptedAnswer, LdCategory, LdTopicDetail } from '@ld-shared/types/discourse';
import type { LdTopicSummaryResult } from '@ld-shared/services/discourse-api';
import { formatCompactCount, stripHtml } from '@ld-shared/utils/format';
import { IconCheck } from '../Icons';

export interface TopicArticleHeaderProps {
  detail: LdTopicDetail;
  category?: LdCategory;
  acceptedAnswers: LdAcceptedAnswer[];
  summaryOpen: boolean;
  summaryLoading: boolean;
  summaryData: LdTopicSummaryResult | null;
  onClose: () => void;
  onSelectCategory: (catId: number) => void;
  onSelectTag: (slug: string) => void;
  onJumpToFloor: (floor: number) => void;
  onToggleSummary: () => void;
  onCloseSummary: () => void;
}

/**
 * Article hero block at the top of the reading sheet: title, taxonomy chips,
 * accepted-solution pill, AI/best-of summary trigger & expandable summary card.
 */
export const TopicArticleHeader = memo(function TopicArticleHeader({
  detail,
  category,
  acceptedAnswers,
  summaryOpen,
  summaryLoading,
  summaryData,
  onClose,
  onSelectCategory,
  onSelectTag,
  onJumpToFloor,
  onToggleSummary,
  onCloseSummary,
}: TopicArticleHeaderProps) {
  return (
    <>
      <h1 class="ld-apple-article-title" data-ld-part="article-title">
        {detail.title}
      </h1>
      <div class="ld-apple-article-tags">
        {category && (
          <button
            type="button"
            class="ld-apple-cat-pill"
            onClick={() => {
              onClose();
              onSelectCategory(category.id);
            }}
          >
            <span class="ld-apple-cat-dot" style={{ backgroundColor: `#${category.color}` }} />
            {category.name}
          </button>
        )}
        {detail.tags.map((t) => (
          <button
            key={t.slug}
            type="button"
            class="ld-apple-tag-pill"
            onClick={() => {
              onClose();
              onSelectTag(t.slug);
            }}
          >
            #{t.name}
          </button>
        ))}
        {acceptedAnswers.length > 0 && (
          <button
            type="button"
            class="ld-apple-micro-badge is-solved"
            style={{ height: '24px', padding: '0 8px', fontSize: '11.5px', cursor: 'pointer' }}
            onClick={() => onJumpToFloor(acceptedAnswers[0].post_number)}
            title={`跳转到解决方案 #${acceptedAnswers[0].post_number}`}
          >
            <IconCheck size={11} />
            已解决 · #{acceptedAnswers[0].post_number}
          </button>
        )}
        {(detail.has_summary || detail.posts_count >= 15) && (
          <button
            type="button"
            class={`ld-apple-chip-btn ${summaryOpen ? 'is-active' : ''}`}
            style={{ height: '24px', fontSize: '11.5px', padding: '0 8px' }}
            onClick={onToggleSummary}
          >
            ✨ {detail.summarizable ? 'AI 摘要' : '精华摘要'}
          </button>
        )}
        <span
          class="ld-apple-num"
          style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)', marginLeft: 'auto' }}
        >
          {formatCompactCount(detail.views)} 浏览 · {detail.posts_count} 楼 · {detail.like_count} 赞
        </span>
      </div>

      {summaryOpen && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 14px',
            borderRadius: '12px',
            background: 'var(--ld-bg-elevated)',
            border: '0.5px solid var(--ld-border-hairline)',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <strong>✨ {summaryData?.mode === 'ai' ? 'AI 话题总结' : '话题高赞精华楼层'}</strong>
            <button type="button" class="ld-apple-chip-btn" style={{ height: '22px', fontSize: '11px' }} onClick={onCloseSummary}>
              收起
            </button>
          </div>
          {summaryLoading ? (
            <div style={{ color: 'var(--ld-text-secondary)' }}>正在提取话题精华…</div>
          ) : summaryData?.mode === 'ai' && summaryData.text ? (
            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>{summaryData.text}</div>
          ) : summaryData?.posts && summaryData.posts.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {summaryData.posts.slice(0, 8).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  style={{
                    textAlign: 'left',
                    padding: '7px 10px',
                    borderRadius: '8px',
                    background: 'var(--ld-bg-surface)',
                    display: 'flex',
                    gap: '8px',
                    alignItems: 'baseline',
                  }}
                  onClick={() => onJumpToFloor(sp.post_number)}
                >
                  <span class="ld-apple-num" style={{ color: 'var(--ld-accent-ink)', fontWeight: 600, flexShrink: 0 }}>
                    #{sp.post_number}
                  </span>
                  <span style={{ fontWeight: 600, flexShrink: 0 }}>@{sp.username}</span>
                  <span style={{ color: 'var(--ld-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {stripHtml(sp.cooked).slice(0, 100)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div style={{ color: 'var(--ld-text-secondary)' }}>暂无可提取的摘要内容</div>
          )}
        </div>
      )}
    </>
  );
});
