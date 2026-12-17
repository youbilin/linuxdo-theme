import { memo } from '@ld-shared/utils/memo';
import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  LdAcceptedAnswer,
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
  getReactionLabel,
  resolveAvatarUrl,
} from '@ld-shared/utils/format';
import { enhanceDiscourseProse } from '@ld-shared/utils/rich-render';
import { escapeHtml } from '@ld-shared/utils/html';
import { topicUrl } from '@ld-shared/theme/runtime';
import { ReactionGlyph } from './ReactionGlyph';
import { PollCard } from '@ld-shared/ui/PollCard';
import { PostReadDot } from '@ld-shared/ui/UnreadDot';
import { PostMarkdownEditor } from './topic/PostMarkdownEditor';
import { SolutionBox } from './topic/SolutionBox';
import {
  IconBookmark,
  IconCheck,
  IconClose,
  IconEdit,
  IconReply,
  IconRocket,
  IconSend,
  IconSmile,
} from './Icons';

const BOOST_MAX_LEN = 16;
const BOOST_MAX_EMOJIS = 5;
const BOOST_QUICK_CHIPS = ['+1', '感谢分享', '学到了', '太强了', '👍', '🔥'];
const SHORTCODE_RE = /:([a-z0-9_+-]+):/gi;

type GraphemeSegmenter = { segment: (s: string) => Iterable<unknown> };
let cachedSegmenter: GraphemeSegmenter | null | undefined;

function getSegmenter(): GraphemeSegmenter | null {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  const Seg = (
    Intl as unknown as {
      Segmenter?: new (l?: string, o?: { granularity: string }) => GraphemeSegmenter;
    }
  ).Segmenter;
  cachedSegmenter = typeof Seg === 'function' ? new Seg(undefined, { granularity: 'grapheme' }) : null;
  return cachedSegmenter;
}

function countGraphemes(text: string): number {
  if (!text) return 0;
  const seg = getSegmenter();
  if (seg) {
    let count = 0;
    for (const _ of seg.segment(text)) count += 1;
    return count;
  }
  return Array.from(text).length;
}

/** Matches Discourse's boost-editor counting: each `:shortcode:` counts as 1 unit. */
function countBoostMetrics(text: string): { length: number; emojiCount: number } {
  if (!text) return { length: 0, emojiCount: 0 };
  let emojiCount = 0;
  const normalized = text.replace(SHORTCODE_RE, () => {
    emojiCount += 1;
    return 'X';
  });
  return { length: countGraphemes(normalized), emojiCount };
}

export interface TopicPostCardProps {
  post: LdPostItem;
  isOp: boolean;
  isOpAuthor: boolean;
  isSolution?: boolean;
  /** Topic accepted solutions attached right inside OP (#1), matching native Discourse. */
  acceptedAnswers?: LdAcceptedAnswer[];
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
  pollsEnabled?: boolean;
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
  onToggleSolution?: (post: LdPostItem) => void;
  onStartEdit: (post: LdPostItem) => void;
  onChangeEditingRaw: (val: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (post: LdPostItem) => void;
  onReplyToPost: (postNumber: number, username: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export const TopicPostCard = memo(function TopicPostCard({
  post,
  isOp,
  isOpAuthor,
  isSolution = false,
  acceptedAnswers,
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
  pollsEnabled = true,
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
  onToggleSolution,
  onStartEdit,
  onChangeEditingRaw,
  onCancelEdit,
  onSaveEdit,
  onReplyToPost,
  onToast,
}: TopicPostCardProps) {
  const proseRef = useRef<HTMLDivElement>(null);
  const actionsRowRef = useRef<HTMLDivElement>(null);
  const boostInputRef = useRef<HTMLInputElement>(null);
  const boostComposingRef = useRef(false);
  const [boostText, setBoostText] = useState('');
  const [popoverBelow, setPopoverBelow] = useState(false);

  // Enhance only THIS post's cooked HTML when its content or fold preference changes.
  // Clear `ldProseDone` so inline edits re-enhance updated code blocks, spoilers & images.
  useEffect(() => {
    const el = proseRef.current;
    if (!el || isEditing) return;
    delete el.dataset.ldProseDone;
    enhanceDiscourseProse(el, {
      autoFoldLongCode,
      hideRawPolls: Boolean(pollsEnabled && post.polls?.length),
      onToast,
    });
  }, [post.cooked, post.polls, isEditing, autoFoldLongCode, pollsEnabled, onToast]);

  // Flip reaction/boost popovers downward when the row sits near the top of the
  // reading scroll viewport so the popover is never clipped by the sticky header.
  useEffect(() => {
    if (!isBoostOpen && !isPickerOpen) {
      setPopoverBelow(false);
      return;
    }
    const row = actionsRowRef.current;
    if (!row) return;
    const scroller = row.closest('[data-ld-part="sheet-scroll"]');
    const rowTop = row.getBoundingClientRect().top;
    const containerTop = scroller ? scroller.getBoundingClientRect().top : 56;
    setPopoverBelow(rowTop - containerTop < 170);
  }, [isBoostOpen, isPickerOpen]);

  useEffect(() => {
    if (isBoostOpen) {
      const timer = window.setTimeout(() => boostInputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
    boostComposingRef.current = false;
    setBoostText('');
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

  // Only compute picker options & boost grapheme counts when their popover is actually open.
  const pickerOptions = isPickerOpen
    ? buildReactionPickerOptions(capabilities.enabledReactions, mainId)
    : [];
  const boostMetrics =
    isBoostOpen && boostText
      ? countBoostMetrics(boostText.trim())
      : { length: 0, emojiCount: 0 };
  const boostLen = boostMetrics.length;
  const boostOverLimit = boostLen > BOOST_MAX_LEN || boostMetrics.emojiCount > BOOST_MAX_EMOJIS;
  const showBoostBtn = Boolean(
    user && capabilities.boostsEnabled && post.can_boost && !topicArchived
  );

  const submitBoost = async (rawVal?: string) => {
    const text = (rawVal ?? boostText).trim();
    if (!text || isBoosting) return;
    const metrics = countBoostMetrics(text);
    if (metrics.length > BOOST_MAX_LEN) {
      onToast(`Boost 最多 ${BOOST_MAX_LEN} 个字符`, 'warning');
      return;
    }
    if (metrics.emojiCount > BOOST_MAX_EMOJIS) {
      onToast(`Boost 最多包含 ${BOOST_MAX_EMOJIS} 个表情`, 'warning');
      return;
    }
    const ok = await onCreateBoost(post, text);
    if (ok) {
      setBoostText('');
    }
  };

  const opSolutions = isOp && acceptedAnswers ? acceptedAnswers.filter((a) => a.post_number !== 1) : [];

  return (
    <article
      data-post-number={post.post_number}
      data-post-username={post.username}
      class={`ld-apple-post-block ${isOp ? 'is-op' : ''} ${isSolution ? 'is-solution' : ''} ${isHighlighted ? 'is-highlighted' : ''} ${isPickerOpen || isBoostOpen ? 'is-popover-open' : ''}`}
      data-ld-part="post-block"
    >
      <div class="ld-apple-post-head">
        <button
          type="button"
          class="ld-apple-author-line"
          onClick={() => onOpenProfile(post.username)}
        >
          <img
            class="ld-apple-avatar"
            src={resolveAvatarUrl(post.avatar_template, 80)}
            alt={post.username}
            width={36}
            height={36}
            loading="lazy"
            decoding="async"
          />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span class="ld-apple-author-name">{post.name || post.username}</span>
              {isOpAuthor && <span class="ld-apple-micro-badge is-pin">楼主</span>}
              {isSolution && (
                <span class="ld-apple-micro-badge is-solved" data-ld-part="solution-badge">
                  <IconCheck size={11} />
                  解决方案
                </span>
              )}
              {tl && <span class={`ld-apple-tl-badge is-${tl.tone}`}>{tl.short}</span>}
              {(post.admin || post.moderator) && (
                <span class="ld-apple-micro-badge is-solved">管理</span>
              )}
            </div>
            <div class="ld-apple-author-sub">
              <span>@{post.username}</span>
              <span title={formatExactTime(post.created_at)}>
                · {formatRelativeTime(post.created_at)}
              </span>
            </div>
          </div>
        </button>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <PostReadDot read={post.read} loggedIn={Boolean(user)} />
          <button
            type="button"
            class="ld-apple-floor-num ld-apple-num"
            title={`复制 #${post.post_number} 楼直链`}
            onClick={async () => {
              const link = `${topicUrl(null, post.topic_id)}/${post.post_number}`;
              try {
                await navigator.clipboard.writeText(link);
                onToast(`已复制 #${post.post_number} 楼链接`, 'success');
              } catch {
                onToast('复制链接失败', 'error');
              }
            }}
          >
            #{post.post_number}
          </button>
        </div>
      </div>

      {post.reply_to_post_number && (
        <button
          type="button"
          class="ld-apple-reply-ref"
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
        <PostMarkdownEditor
          postNumber={post.post_number}
          topicId={post.topic_id}
          value={editingRaw}
          saving={savingEdit}
          onChange={onChangeEditingRaw}
          onCancel={onCancelEdit}
          onSave={() => onSaveEdit(post)}
          onToast={onToast}
        />
      ) : (
        <div
          ref={proseRef}
          class="ld-apple-prose"
          data-ld-part="prose"
          dangerouslySetInnerHTML={{ __html: post.cooked }}
        />
      )}

      {!isEditing &&
        pollsEnabled &&
        post.polls?.map((poll) => (
          <PollCard
            key={poll.name}
            postId={post.id}
            poll={poll}
            initialVotes={post.polls_votes?.[poll.name]}
            onToast={onToast}
          />
        ))}

      {/* Accepted Solution Card attached right beneath OP (#1), matching native Discourse */}
      {opSolutions.length > 0 && (
        <SolutionBox
          answers={opSolutions}
          onJumpToFloor={onJumpToFloor}
          onOpenProfile={onOpenProfile}
        />
      )}

      {/* Discourse Boosts (micro quick-replies attached to post) */}
      {post.boosts.length > 0 && (
        <div class="ld-apple-boosts-row" aria-label="Boost 快捷回复">
          {post.boosts.map((b) => {
            // Discourse returns `can_delete: null` on topic load until lazily fetched;
            // allow the boost author (or staff) to withdraw their own boost directly.
            const canDeleteBoost =
              b.can_delete === true ||
              (b.can_delete === undefined &&
                Boolean(
                  user &&
                    (b.user.id === user.id ||
                      (b.user.username && b.user.username === user.username) ||
                      user.admin ||
                      user.moderator)
                ));
            const safeBoostHtml = b.cooked || (b.raw ? `<p>${escapeHtml(b.raw)}</p>` : '');
            return (
              <div key={String(b.id)} class="ld-apple-boost-bubble">
                <button
                  type="button"
                  class="ld-apple-boost-user"
                  title={`@${b.user.username}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (b.user.username) onOpenProfile(b.user.username);
                  }}
                >
                  <img
                    class="ld-apple-boost-avatar"
                    src={resolveAvatarUrl(b.user.avatar_template, 48)}
                    alt={b.user.username}
                    width={18}
                    height={18}
                    loading="lazy"
                  />
                </button>
                <span
                  class="ld-apple-boost-content"
                  dangerouslySetInnerHTML={{ __html: safeBoostHtml }}
                />
                {canDeleteBoost && (
                  <button
                    type="button"
                    class="ld-apple-boost-del"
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
            );
          })}
        </div>
      )}

      {/* Reactions, Boost Trigger & Post Actions */}
      <div class="ld-apple-post-actions">
        <div ref={actionsRowRef} class="ld-apple-reactions-row">
          {/* Primary Like (Heart) Button — ALWAYS visible */}
          <button
            type="button"
            class={`ld-apple-react-pill ${isMainMine ? 'is-mine' : ''} ${reactionDisabled ? 'is-disabled' : ''} ${isReacting ? 'is-pending' : ''}`}
            disabled={reactionDisabled}
            onClick={(e) => {
              e.stopPropagation();
              onToggleReaction(post, mainId);
            }}
            title={mainTitle}
          >
            <ReactionGlyph id={mainId} />
            {mainCount > 0 && <span class="ld-apple-num">{mainCount}</span>}
          </button>

          {/* Other non-heart reaction pills */}
          {otherReactions.map((r) => {
            const mine = post.current_user_reaction?.id === r.id;
            return (
              <button
                key={r.id}
                type="button"
                class={`ld-apple-react-pill ${mine ? 'is-mine' : ''} ${reactionDisabled ? 'is-disabled' : ''} ${isReacting ? 'is-pending' : ''}`}
                disabled={reactionDisabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReaction(post, r.id);
                }}
                title={post.yours ? '不能回应自己的帖子' : getReactionLabel(r.id)}
              >
                <ReactionGlyph id={r.id} />
                <span class="ld-apple-num">{r.count}</span>
              </button>
            );
          })}

          {/* Emoji Reaction Picker Trigger */}
          {capabilities.reactionsEnabled && !post.yours && !topicArchived && (
            <button
              type="button"
              class={`ld-apple-react-pill ${isPickerOpen ? 'is-mine' : ''}`}
              data-ld-keep-popover=""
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
              class={`ld-apple-react-pill ld-apple-boost-trigger ${isBoostOpen ? 'is-mine' : ''}`}
              data-ld-keep-popover=""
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
            <div
              class={`ld-apple-react-picker${popoverBelow ? ' is-below' : ''}`}
              onClick={(e) => e.stopPropagation()}
            >
              {pickerOptions.map((item) => {
                const mine =
                  (item.id === mainId && isMainMine) ||
                  post.current_user_reaction?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    class={`ld-apple-react-opt ${mine ? 'is-mine' : ''}`}
                    title={item.label}
                    onClick={() => onToggleReaction(post, item.id)}
                  >
                    <ReactionGlyph id={item.id} />
                  </button>
                );
              })}
            </div>
          )}

          {/* Boost Quick-Reply Popover */}
          {isBoostOpen && (
            <div
              class={`ld-apple-boost-popover${popoverBelow ? ' is-below' : ''}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div class="ld-apple-boost-input-row">
                <IconRocket size={14} class="ld-apple-boost-icon" />
                <input
                  ref={boostInputRef}
                  class="ld-apple-boost-input"
                  maxLength={96}
                  placeholder="说点什么…（最多 16 字，回车发送）"
                  value={boostText}
                  onCompositionStart={() => {
                    boostComposingRef.current = true;
                  }}
                  onCompositionEnd={() => {
                    boostComposingRef.current = false;
                  }}
                  onInput={(e) => setBoostText((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.isComposing || boostComposingRef.current || e.keyCode === 229) return;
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
                <span class={`ld-apple-boost-counter ld-apple-num ${boostOverLimit ? 'is-over' : ''}`}>
                  {boostLen}/{BOOST_MAX_LEN}
                </span>
                <button
                  type="button"
                  class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
                  disabled={isBoosting || boostLen === 0 || boostOverLimit}
                  onClick={() => void submitBoost()}
                >
                  <IconSend size={12} />
                </button>
              </div>
              <div class="ld-apple-boost-quick-chips">
                {BOOST_QUICK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    class="ld-apple-boost-chip"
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
          {user && !topicArchived && onToggleSolution && (post.can_accept_answer || post.can_unaccept_answer) && (
            <button
              type="button"
              class={`ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm ${isSolution ? 'is-solution-active' : ''}`}
              onClick={() => onToggleSolution(post)}
              title={isSolution ? '取消解决方案标记' : '采纳为解决方案'}
            >
              <IconCheck size={13} />
              {isSolution ? '已解决' : '解决方案'}
            </button>
          )}
          {post.can_edit && !isEditing && (
            <button
              type="button"
              class="ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm"
              onClick={() => onStartEdit(post)}
            >
              <IconEdit size={13} />
              编辑
            </button>
          )}
          <button
            type="button"
            class={`ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm ${post.bookmarked ? 'is-active' : ''}`}
            onClick={() => onToggleBookmark(post)}
          >
            <IconBookmark size={13} filled={post.bookmarked} />
            {post.bookmarked ? '已收藏' : '书签'}
          </button>
          {canReply && (
            <button
              type="button"
              class="ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm"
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
