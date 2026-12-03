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

/**
 * Reaction row for one post.
 *
 * Three things are easy to get wrong and are handled here instead of per theme:
 *   1. the enabled set comes from `useSiteCapabilities()`, never a hardcoded list;
 *   2. custom emoji render as images through `ReactionGlyph`;
 *   3. the server is authoritative — the optimistic count is replaced by the
 *      patch `apiToggleReaction` returns.
 */
export function ReactionBar({ post, capabilities: propCaps, onPatch, onToast }: ReactionBarProps) {
  const prefix = getThemeRuntime().classPrefix;
  const fallback = useSiteCapabilities();
  const capabilities = propCaps || fallback.capabilities;
  const [pendingId, setPendingId] = useState<string | null>(null);

  const options = useMemo(
    () => buildReactionPickerOptions(capabilities.enabledReactions, capabilities.mainReactionId),
    [capabilities.enabledReactions, capabilities.mainReactionId]
  );

  const counts = new Map((post.reactions || []).map((r) => [r.id, r.count]));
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
}
