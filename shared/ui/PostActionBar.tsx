/* ==========================================================================
   PostActionBar — Unified Full Discourse Interactions (Zero Emoji Clutter)
   - Main like + Discourse Reactions picker (`discourse-reactions`)
   - Boosts inline chips + quick boost composer (`discourse-boosts`)
   - Bookmark toggle (`apiCreateBookmark` / `apiDeleteBookmark`)
   - Accepted Solution badge + Reply trigger
   ========================================================================== */

import { useState } from 'preact/hooks';
import type { LdPostItem, LdSiteCapabilities } from '../types/discourse';
import {
  apiCreateBookmark,
  apiCreateBoost,
  apiDeleteBookmark,
  apiDeleteBoost,
  apiToggleReaction,
} from '../services/discourse-posts-api';
import { IconBookmark, IconHeart, IconReply, IconRocket } from './DisguiseIcons';

const REACTION_LABELS: Record<string, string> = {
  heart: '♥',
  '+1': '+1',
  laughing: 'HA',
  open_mouth: 'WOW',
  clap: 'CLAP',
  confetti_ball: 'TADA',
  hugs: 'HUG',
  thinking: 'HMM',
};

export interface PostActionBarProps {
  post: LdPostItem;
  capabilities?: LdSiteCapabilities;
  canInteract?: boolean;
  subtle?: boolean;
  rewriteHtml?: (html: string) => string;
  onPatch: (postId: number, patch: Partial<LdPostItem>) => void;
  onReply: (post: LdPostItem) => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function PostActionBar({
  post,
  capabilities,
  canInteract = true,
  subtle = false,
  rewriteHtml,
  onPatch,
  onReply,
  onToast,
}: PostActionBarProps) {
  const [reactOpen, setReactOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const [boostText, setBoostText] = useState('');
  const [busy, setBusy] = useState(false);

  const mainReactionId = capabilities?.mainReactionId || 'heart';
  const enabledReactions = capabilities?.enabledReactions?.length
    ? capabilities.enabledReactions.slice(0, 8)
    : ['heart', '+1', 'clap', 'laughing', 'thinking'];

  const toggleReaction = async (reactionId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const patch = await apiToggleReaction(post.id, reactionId, {
        currentlyLiked: reactionId === mainReactionId ? post.liked : undefined,
        topicId: post.topic_id,
      });
      if (patch) {
        onPatch(post.id, patch);
      } else if (reactionId === mainReactionId) {
        onPatch(post.id, {
          liked: !post.liked,
          like_count: Math.max(0, post.like_count + (post.liked ? -1 : 1)),
        });
      }
      setReactOpen(false);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleBookmark = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (post.bookmarked && post.bookmark_id) {
        await apiDeleteBookmark(post.bookmark_id);
        onPatch(post.id, { bookmarked: false, bookmark_id: null });
        onToast?.('已移除书签', 'default');
      } else {
        const res = await apiCreateBookmark(post.id);
        onPatch(post.id, { bookmarked: true, bookmark_id: res?.id ?? null });
        onToast?.('已加入书签', 'success');
      }
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '书签操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitBoost = async () => {
    const raw = boostText.trim();
    if (!raw || busy) return;
    setBusy(true);
    try {
      const created = await apiCreateBoost(post.id, raw, post.topic_id);
      if (created) {
        onPatch(post.id, { boosts: [...(post.boosts || []), created] });
      }
      setBoostText('');
      setBoostOpen(false);
      onToast?.('快捷短评已发送', 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '发送失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-ld-post-bar="1" data-subtle={subtle ? '1' : '0'}>
      {post.accepted_answer && (
        <span data-ld-solution-pill="1" data-ld-part="solution-badge">
          ✓ 解决方案
        </span>
      )}

      {post.reactions?.length > 0 && (
        <span data-ld-reaction-chips="1">
          {post.reactions.map((r) => {
            const active = post.current_user_reaction?.id === r.id;
            return (
              <button
                key={r.id}
                type="button"
                data-ld-reaction-chip="1"
                data-active={active ? '1' : '0'}
                title={r.id}
                onClick={() => void toggleReaction(r.id)}
              >
                {REACTION_LABELS[r.id] || r.id} {r.count}
              </button>
            );
          })}
        </span>
      )}

      <div data-ld-post-bar-acts="1">
        <button
          type="button"
          data-ld-bar-btn="1"
          data-active={post.liked ? '1' : '0'}
          title="赞同"
          onClick={() => void toggleReaction(mainReactionId)}
        >
          <IconHeart size={13} filled={post.liked} />
          {post.like_count > 0 && <span>{post.like_count}</span>}
        </button>

        {capabilities?.reactionsEnabled && canInteract && (
          <button
            type="button"
            data-ld-bar-btn="1"
            title="更多回应"
            onClick={() => setReactOpen((v) => !v)}
          >
            +
          </button>
        )}

        {canInteract && (
          <button
            type="button"
            data-ld-bar-btn="1"
            data-active={post.bookmarked ? '1' : '0'}
            title={post.bookmarked ? '取消书签' : '添加书签'}
            onClick={() => void toggleBookmark()}
          >
            <IconBookmark size={13} filled={post.bookmarked} />
          </button>
        )}

        {canInteract && capabilities?.boostsEnabled && (
          <button
            type="button"
            data-ld-bar-btn="1"
            title="快捷短评 (Boost)"
            onClick={() => setBoostOpen((v) => !v)}
          >
            <IconRocket size={13} />
          </button>
        )}

        {canInteract && (
          <button
            type="button"
            data-ld-bar-btn="1"
            title="引用回复"
            onClick={() => onReply(post)}
          >
            <IconReply size={13} />
          </button>
        )}
      </div>

      {reactOpen && (
        <div data-ld-react-pop="1">
          {enabledReactions.map((id) => (
            <button
              key={id}
              type="button"
              data-ld-reaction-chip="1"
              onClick={() => void toggleReaction(id)}
            >
              {REACTION_LABELS[id] || id}
            </button>
          ))}
        </div>
      )}

      {boostOpen && (
        <div data-ld-boost-form="1">
          <input
            type="text"
            maxLength={100}
            placeholder="输入短评，回车发送…"
            value={boostText}
            onInput={(e) => setBoostText((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void submitBoost();
              }
              if (e.key === 'Escape') setBoostOpen(false);
            }}
          />
          <button type="button" disabled={busy || !boostText.trim()} onClick={() => void submitBoost()}>
            发送
          </button>
        </div>
      )}

      {post.boosts?.length > 0 && (
        <div data-ld-boost-list="1">
          {post.boosts.map((b) => (
            <div key={String(b.id)} data-ld-boost-item="1">
              <strong>@{b.user.username}</strong>
              <span dangerouslySetInnerHTML={{ __html: rewriteHtml ? rewriteHtml(b.cooked) : b.cooked }} />
              {b.can_delete && (
                <button
                  type="button"
                  title="撤回"
                  onClick={async () => {
                    try {
                      await apiDeleteBoost(b.id, post.topic_id);
                      onPatch(post.id, {
                        boosts: post.boosts.filter((x) => x.id !== b.id),
                      });
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
