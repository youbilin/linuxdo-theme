import { memo } from '@ld-shared/utils/memo';
import type { LdChatMessage, LdCurrentUser } from '@ld-shared/types/discourse';
import { getThemeRuntime, siteUrl } from '@ld-shared/theme/runtime';
import { absolutizePreviewUrl } from '@ld-shared/utils/markdown-preview';
import {
  formatExactTime,
  formatRelativeTime,
  resolveAvatarUrl,
  stripHtml,
} from '@ld-shared/utils/format';
import { IconReply, IconTrash } from '../Icons';
import { ReactionGlyph } from '../ReactionGlyph';

export const QUICK_CHAT_REACTIONS = ['heart', '+1', 'laughing'];
export const CHAT_GROUP_WINDOW_MS = 5 * 60_000;

interface ChatMessageRowProps {
  msg: LdChatMessage;
  isGrouped: boolean;
  meUsername?: string;
  onReact: (msg: LdChatMessage, emoji: string) => void;
  onReply: (msg: LdChatMessage) => void;
  onDelete: (msg: LdChatMessage) => void;
  onOpenProfile: (username: string) => void;
}

/**
 * One message bubble: avatar column, grouped sender meta, cooked body, uploads,
 * hover actions and reaction chips.
 *
 * Memoized on the message identity plus a boolean `isGrouped` and stable
 * callbacks so typing in the composer or polling never rebuilds 600 bubbles.
 */
export const ChatMessageRow = memo(function ChatMessageRow({
  msg,
  isGrouped: grouped,
  meUsername,
  onReact,
  onReply,
  onDelete,
  onOpenProfile,
}: ChatMessageRowProps) {
  const isMine = Boolean(
    meUsername && msg.user.username.toLowerCase() === meUsername.toLowerCase()
  );

  return (
    <div class={`ld-apple-chat-msg ${isMine ? 'is-mine' : 'is-other'} ${grouped ? 'is-grouped' : ''}`}>
      {!isMine && (
        <div class="ld-apple-chat-msg-avatar-col">
          {!grouped && (
            <button
              type="button"
              onClick={() => onOpenProfile(msg.user.username)}
              title={`@${msg.user.username}`}
            >
              <img
                class="ld-apple-avatar"
                src={resolveAvatarUrl(msg.user.avatar_template, 64)}
                alt={msg.user.username}
                width={30}
                height={30}
                loading="lazy"
              />
            </button>
          )}
        </div>
      )}

      <div class="ld-apple-chat-msg-main">
        {!grouped && (
          <div class="ld-apple-chat-msg-meta">
            {!isMine && (
              <button
                type="button"
                class="ld-apple-chat-msg-author"
                onClick={() => onOpenProfile(msg.user.username)}
              >
                {msg.user.name || msg.user.username}
              </button>
            )}
            <span title={formatExactTime(msg.created_at)}>{formatRelativeTime(msg.created_at)}</span>
            {msg.edited && <span>· 已编辑</span>}
          </div>
        )}

        <div class="ld-apple-chat-bubble-wrap">
          <div class={`ld-apple-chat-bubble ${isMine ? 'is-mine' : ''}`}>
            {msg.in_reply_to && (
              <div class="ld-apple-chat-quote">
                <strong>@{msg.in_reply_to.user.username}</strong>
                <span>{stripHtml(msg.in_reply_to.excerpt).slice(0, 64)}</span>
              </div>
            )}

            {(msg.cooked || msg.message) && (
              <div
                class="ld-apple-chat-cooked"
                dangerouslySetInnerHTML={{ __html: msg.cooked || msg.message }}
              />
            )}

            {msg.uploads.length > 0 && (
              <div class="ld-apple-chat-uploads">
                {msg.uploads.map((u) => (
                  <img
                    key={u.id || u.url}
                    src={absolutizePreviewUrl(u.url, getThemeRuntime().siteOrigin) || siteUrl(u.url)}
                    alt={u.original_filename || ''}
                    class="ld-apple-chat-upload-img"
                    loading="lazy"
                  />
                ))}
              </div>
            )}
          </div>

          <div class="ld-apple-chat-hover-actions">
            {QUICK_CHAT_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                class="ld-apple-chat-act-btn"
                title={emoji}
                onClick={() => onReact(msg, emoji)}
              >
                <ReactionGlyph id={emoji} />
              </button>
            ))}
            <button
              type="button"
              class="ld-apple-chat-act-btn"
              title="回复此消息"
              onClick={() => onReply(msg)}
            >
              <IconReply size={12} />
            </button>
            {isMine && (
              <button
                type="button"
                class="ld-apple-chat-act-btn is-danger"
                title="撤回消息"
                onClick={() => onDelete(msg)}
              >
                <IconTrash size={12} />
              </button>
            )}
          </div>
        </div>

        {msg.reactions.length > 0 && (
          <div class={`ld-apple-chat-reactions ${isMine ? 'is-mine' : ''}`}>
            {msg.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                class={`ld-apple-chat-react-chip ${r.reacted ? 'is-reacted' : ''}`}
                onClick={() => onReact(msg, r.emoji)}
              >
                <ReactionGlyph id={r.emoji} />
                <span class="ld-apple-num">{r.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

export function countUnread(channels: Array<{ unread_count?: number }>): number {
  return channels.reduce((acc, ch) => acc + (ch.unread_count || 0), 0);
}

export type { LdCurrentUser };
