import { memo } from '@ld-shared/utils/memo';
import { useMemo, useState } from 'preact/hooks';
import type { LdPostItem, LdSiteCapabilities } from '@ld-shared/types/discourse';
import { useSiteCapabilities } from '@ld-shared/hooks/useSiteCapabilities';
import { buildReactionPickerOptions } from '@ld-shared/utils/format';
import { apiToggleReaction } from '@ld-shared/services/discourse-api';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { ReactionGlyph } from './ReactionGlyph';

export interface ReactionBarProps {
  post: LdPostItem;
  /** Optional site capabilities passed from the shell to avoid redundant subscriptions. */
  capabilities?: LdSiteCapabilities;
  /** Patch the post in place after a successful toggle. */
  onPatch: (postId: number, patch: Partial<LdPostItem>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

const ReactionBarInner = memo(function ReactionBarInner({
  post,
  capabilities,
  onPatch,
  onToast,
}: ReactionBarProps & { capabilities: LdSiteCapabilities }) {
  const prefix = getThemeRuntime().classPrefix;
  const [pendingId, setPendingId] = useState<string | null>(null);

  const options = useMemo(
    () => buildReactionPickerOptions(capabilities.enabledReactions, capabilities.mainReactionId),
    [capabilities.enabledReactions, capabilities.mainReactionId]
  );

  const counts = useMemo(
    () => new Map((post.reactions || []).map((r) => [r.id, r.count])),
    [post.reactions]
  );
  const mine = post.current_user_reaction?.id || null;
  const disabled = Boolean(post.yours) || !capabilities.reactionsEnabled || pendingId !== null;

  const toggle = async (id: string) => {
    if (disabled) return;
    setPendingId(id);
    try {
      const patch = await apiToggleReaction(post.id, id, {
        currentlyLiked: mine === id,
        topicId: post.topic_id,
      });
      if (patch) onPatch(post.id, patch);
    } catch (error) {
      onToast(error instanceof Error ? error.message : '操作失败', 'error');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <div class={`${prefix}-reactions`} role="group" aria-label="表情回应">
      {options.map((option) => {
        const count = counts.get(option.id) || 0;
        const isPrimary = option.id === capabilities.mainReactionId;
        if (!isPrimary && count === 0 && mine !== option.id) return null;
        const active = mine === option.id;
        return (
          <button
            key={option.id}
            type="button"
            class={`${prefix}-reaction${active ? ' is-mine' : ''}`}
            disabled={disabled}
            aria-pressed={active}
            aria-label={count > 0 ? `${option.label} (${count})` : option.label}
            title={option.label}
            onClick={() => void toggle(option.id)}
          >
            <ReactionGlyph id={option.id} />
            {count > 0 && <span class={`${prefix}-reaction-count`}>{count}</span>}
          </button>
        );
      })}
    </div>
  );
});

function ReactionBarSubscribed(props: ReactionBarProps) {
  const { capabilities } = useSiteCapabilities();
  return <ReactionBarInner {...props} capabilities={capabilities} />;
}

/**
 * Reaction row for one post.
 *
 * When the caller passes `capabilities`, renders directly without registering a
 * per-post store subscription (avoiding N subscriptions for N posts).
 */
export const ReactionBar = memo(function ReactionBar(props: ReactionBarProps) {
  if (props.capabilities) {
    return <ReactionBarInner {...props} capabilities={props.capabilities} />;
  }
  return <ReactionBarSubscribed {...props} />;
});
