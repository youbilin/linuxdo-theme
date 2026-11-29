import { memo } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  LdBoostItem,
  LdCurrentUser,
  LdPostItem,
  LdSiteCapabilities,
} from '@ld-shared/types/discourse';
import {
  buildReactionPickerOptions,
  formatExactTime,
  formatRelativeTime,
  formatTrustLevel,
  getReactionEmoji,
  getReactionLabel,
  resolveAvatarUrl,
} from '@ld-shared/utils/format';
import { enhanceDiscourseProse } from '@ld-shared/utils/rich-render';
import {
  IconBookmark,
  IconClose,
  IconEdit,
  IconReply,
  IconRocket,
  IconSend,
  IconSmile,
} from './Icons';

const BOOST_MAX_LEN = 16;
const BOOST_QUICK_CHIPS = ['+1', '感谢分享', '学到了', '太强了', '👍', '🔥'];

export interface TopicPostCardProps {
  post: LdPostItem;
  isOp: boolean;
  isOpAuthor: boolean;
  isHighlighted: boolean;
  isEditing: boolean;
  editingRaw: string;
  savingEdit: boolean;
  isPickerOpen: boolean;
  isBoostOpen: boolean;
  isReacting: boolean;
  isBoosting: boolean;
  canReply: boolean;
  topicArchived: boolean;
  autoFoldLongCode: boolean;
  user: LdCurrentUser | null;
  capabilities: LdSiteCapabilities;
  onOpenProfile: (username: string) => void;
  onJumpToFloor: (floorNum: number) => void;
  onToggleReaction: (post: LdPostItem, reactionId: string) => void;
  onTogglePicker: (postId: number) => void;
  onToggleBoost: (postId: number) => void;
  onCreateBoost: (post: LdPostItem, raw: string) => Promise<boolean>;
  onDeleteBoost: (post: LdPostItem, boost: LdBoostItem) => void;
  onToggleBookmark: (post: LdPostItem) => void;
  onStartEdit: (post: LdPostItem) => void;
  onChangeEditingRaw: (val: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (post: LdPostItem) => void;
  onReplyToPost: (postNumber: number, username: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

function countBoostLength(text: string): number {
  return Array.from(text).length;
}

export const TopicPostCard = memo(function TopicPostCard({
  post,
  isOp,
  isOpAuthor,
  isHighlighted,
  isEditing,
  editingRaw,
  savingEdit,
  isPickerOpen,
  isBoostOpen,
  isReacting,
  isBoosting,
  canReply,
  topicArchived,
  autoFoldLongCode,
  user,
  capabilities,
  onOpenProfile,
  onJumpToFloor,
  onToggleReaction,
  onTogglePicker,
  onToggleBoost,
  onCreateBoost,
  onDeleteBoost,
  onToggleBookmark,
  onStartEdit,
  onChangeEditingRaw,
  onCancelEdit,
  onSaveEdit,
  onReplyToPost,
  onToast,
}: TopicPostCardProps) {
  const proseRef = useRef<HTMLDivElement>(null);
  const boostInputRef = useRef<HTMLInputElement>(null);
  const [boostText, setBoostText] = useState('');

  // Enhance only THIS post's cooked HTML when its content or fold preference changes
  useEffect(() => {
    const el = proseRef.current;
    if (!el || isEditing) return;
    enhanceDiscourseProse(el, {
      autoFoldLongCode,
      onToast,
    });
  }, [post.cooked, isEditing, autoFoldLongCode, onToast]);

  useEffect(() => {
    if (isBoostOpen) {
      window.setTimeout(() => boostInputRef.current?.focus(), 20);
    } else {
      setBoostText('');
    }
  }, [isBoostOpen]);

  const tl = typeof post.trust_level === 'number' ? formatTrustLevel(post.trust_level) : null;
  const mainId = capabilities.mainReactionId || 'heart';
  const mainEntry = post.reactions.find((r) => r.id === mainId);
  const otherReactions = post.reactions.filter((r) => r.id !== mainId && r.count > 0);
  const mainCount = Math.max(mainEntry?.count || 0, post.like_count || 0);
  const isMainMine = Boolean(post.liked || post.current_user_reaction?.id === mainId);
  const reactionDisabled =
    isReacting ||
    topicArchived ||
    Boolean(post.yours) ||
    Boolean(post.current_user_reaction && !post.can_undo_like);

  const mainTitle = post.yours
    ? '不能给自己点赞'
    : topicArchived
      ? '已归档话题不可互动'
      : isMainMine
        ? post.can_undo_like
          ? '取消赞'
          : '已超过取消赞时限'
        : '赞这条帖子';

  const pickerOptions = buildReactionPickerOptions(capabilities.enabledReactions, mainId);
  const boostLen = countBoostLength(boostText.trim());
  const showBoostBtn = Boolean(
    user && capabilities.boostsEnabled && post.can_boost && !post.yours && !topicArchived
  );

  const submitBoost = async (rawVal?: string) => {
    const text = (rawVal ?? boostText).trim();
    if (!text || isBoosting) return;
    if (countBoostLength(text) > BOOST_MAX_LEN) {
      onToast(`Boost 最多 ${BOOST_MAX_LEN} 个字符`, 'warning');
      return;
    }
    const ok = await onCreateBoost(post, text);
    if (ok) {
      setBoostText('');
    }
  };

  return (
    <article
      data-post-number={post.post_number}
      class={`ld-post-block ${isOp ? 'is-op' : ''} ${isHighlighted ? 'is-highlighted' : ''} ${isPickerOpen || isBoostOpen ? 'is-popover-open' : ''}`}
    >
      <div class="ld-post-head">
        <button
          type="button"
          class="ld-author-line"
          onClick={() => onOpenProfile(post.username)}
        >
          <img
            class="ld-avatar"
            src={resolveAvatarUrl(post.avatar_template, 80)}
            alt={post.username}
            width={36}
            height={36}
            loading="lazy"
          />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span class="ld-author-name">{post.name || post.username}</span>
              {isOpAuthor && <span class="ld-micro-badge is-pin">楼主</span>}
              {tl && <span class={`ld-tl-badge is-${tl.tone}`}>{tl.short}</span>}
              {(post.admin || post.moderator) && (
                <span class="ld-micro-badge is-solved">管理</span>
              )}
            </div>
            <div class="ld-author-sub">
              <span>@{post.username}</span>
              <span title={formatExactTime(post.created_at)}>
                · {formatRelativeTime(post.created_at)}
              </span>
            </div>
          </div>
        </button>

        <span class="ld-floor-num ld-num">#{post.post_number}</span>
      </div>

      {post.reply_to_post_number && (
        <button
          type="button"
          class="ld-reply-ref"
          onClick={() => onJumpToFloor(post.reply_to_post_number || 0)}
        >
          <IconReply size={12} />
          <span>
            回复 #{post.reply_to_post_number}
            {post.reply_to_user?.username ? ` @${post.reply_to_user.username}` : ''}
          </span>
        </button>
      )}

      {isEditing ? (
        <div class="ld-composer-box" style={{ marginBottom: '10px' }}>
          <textarea
            class="ld-composer-textarea"
            rows={6}
            value={editingRaw}
            onInput={(e) => onChangeEditingRaw((e.target as HTMLTextAreaElement).value)}
          />
          <div class="ld-composer-bar">
            <span style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)' }}>
              编辑 #{post.post_number}
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                class="ld-btn ld-btn-ghost ld-btn-sm"
                onClick={onCancelEdit}
              >
                取消
              </button>
              <button
                type="button"
                class="ld-btn ld-btn-primary ld-btn-sm"
                disabled={savingEdit}
                onClick={() => onSaveEdit(post)}
              >
                {savingEdit ? '保存中…' : '保存修改'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          ref={proseRef}
          class="ld-prose"
          dangerouslySetInnerHTML={{ __html: post.cooked }}
        />
      )}

      {/* Discourse Boosts (micro quick-replies attached to post) */}
      {post.boosts.length > 0 && (
        <div class="ld-boosts-row" aria-label="Boost 快捷回复">
          {post.boosts.map((b) => (
            <div key={String(b.id)} class="ld-boost-bubble">
              <button
                type="button"
                class="ld-boost-user"
                title={`@${b.user.username}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (b.user.username) onOpenProfile(b.user.username);
                }}
              >
                <img
                  class="ld-boost-avatar"
                  src={resolveAvatarUrl(b.user.avatar_template, 48)}
                  alt={b.user.username}
                  width={18}
                  height={18}
                  loading="lazy"
                />
              </button>
              <span
                class="ld-boost-content"
                dangerouslySetInnerHTML={{ __html: b.cooked || b.raw || '' }}
              />
              {b.can_delete && (
                <button
                  type="button"
                  class="ld-boost-del"
                  title="删除这条 Boost"
                  aria-label="删除 Boost"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteBoost(post, b);
                  }}
                >
                  <IconClose size={11} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Reactions, Boost Trigger & Post Actions */}
      <div class="ld-post-actions">
        <div class="ld-reactions-row">
          {/* Primary Like (Heart) Button — ALWAYS visible */}
          <button
            type="button"
            class={`ld-react-pill ${isMainMine ? 'is-mine' : ''} ${reactionDisabled ? 'is-disabled' : ''} ${isReacting ? 'is-pending' : ''}`}
            disabled={reactionDisabled}
            onClick={(e) => {
              e.stopPropagation();
              onToggleReaction(post, mainId);
            }}
            title={mainTitle}
          >
            <span>{getReactionEmoji(mainId)}</span>
            {mainCount > 0 && <span class="ld-num">{mainCount}</span>}
          </button>

          {/* Other non-heart reaction pills */}
          {otherReactions.map((r) => {
            const mine = post.current_user_reaction?.id === r.id;
            return (
              <button
                key={r.id}
                type="button"
                class={`ld-react-pill ${mine ? 'is-mine' : ''} ${reactionDisabled ? 'is-disabled' : ''} ${isReacting ? 'is-pending' : ''}`}
                disabled={reactionDisabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReaction(post, r.id);
                }}
                title={post.yours ? '不能回应自己的帖子' : getReactionLabel(r.id)}
              >
                <span>{getReactionEmoji(r.id)}</span>
                <span class="ld-num">{r.count}</span>
              </button>
            );
          })}

          {/* Emoji Reaction Picker Trigger */}
          {capabilities.reactionsEnabled && !post.yours && !topicArchived && (
            <button
              type="button"
              class={`ld-react-pill ${isPickerOpen ? 'is-mine' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePicker(post.id);
              }}
              title="更多表情回应"
              aria-label="更多表情回应"
            >
              <IconSmile size={14} />
            </button>
          )}

          {/* Boost Quick-Reply Trigger */}
          {showBoostBtn && (
            <button
              type="button"
              class={`ld-react-pill ld-boost-trigger ${isBoostOpen ? 'is-mine' : ''}`}
              disabled={isBoosting}
              onClick={(e) => {
                e.stopPropagation();
                onToggleBoost(post.id);
              }}
              title="Boost 快速短回复（最多 16 字）"
            >
              <IconRocket size={13} />
              <span>Boost</span>
            </button>
          )}

          {/* Reaction Picker Popover */}
          {isPickerOpen && (
            <div class="ld-react-picker" onClick={(e) => e.stopPropagation()}>
              {pickerOptions.map((item) => {
                const mine =
                  (item.id === mainId && isMainMine) ||
                  post.current_user_reaction?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    class={`ld-react-opt ${mine ? 'is-mine' : ''}`}
                    title={item.label}
                    onClick={() => onToggleReaction(post, item.id)}
                  >
                    {item.emoji}
                  </button>
                );
              })}
            </div>
          )}

          {/* Boost Quick-Reply Popover */}
          {isBoostOpen && (
            <div class="ld-boost-popover" onClick={(e) => e.stopPropagation()}>
              <div class="ld-boost-input-row">
                <IconRocket size={14} class="ld-boost-icon" />
                <input
                  ref={boostInputRef}
                  class="ld-boost-input"
                  maxLength={32}
                  placeholder="说点什么…（最多 16 字，回车发送）"
                  value={boostText}
                  onInput={(e) => setBoostText((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void submitBoost();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      onToggleBoost(post.id);
                    }
                  }}
                />
                <span class={`ld-boost-counter ld-num ${boostLen > BOOST_MAX_LEN ? 'is-over' : ''}`}>
                  {boostLen}/{BOOST_MAX_LEN}
                </span>
                <button
                  type="button"
                  class="ld-btn ld-btn-primary ld-btn-sm"
                  disabled={isBoosting || boostLen === 0 || boostLen > BOOST_MAX_LEN}
                  onClick={() => void submitBoost()}
                >
                  <IconSend size={12} />
                </button>
              </div>
              <div class="ld-boost-quick-chips">
                {BOOST_QUICK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    class="ld-boost-chip"
                    disabled={isBoosting}
                    onClick={() => void submitBoost(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {post.can_edit && !isEditing && (
            <button
              type="button"
              class="ld-btn ld-btn-ghost ld-btn-sm"
              onClick={() => onStartEdit(post)}
            >
              <IconEdit size={13} />
              编辑
            </button>
          )}
          <button
            type="button"
            class={`ld-btn ld-btn-ghost ld-btn-sm ${post.bookmarked ? 'is-active' : ''}`}
            onClick={() => onToggleBookmark(post)}
          >
            <IconBookmark size={13} filled={post.bookmarked} />
            {post.bookmarked ? '已收藏' : '书签'}
          </button>
          {canReply && (
            <button
              type="button"
              class="ld-btn ld-btn-ghost ld-btn-sm"
              onClick={() => onReplyToPost(post.post_number, post.username)}
            >
              <IconReply size={13} />
              回复
            </button>
          )}
        </div>
      </div>
    </article>
  );
});
