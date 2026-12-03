import { memo } from 'preact/compat';
import type { LdChatChannel } from '@ld-shared/types/discourse';
import { formatRelativeTime, resolveAvatarUrl, stripHtml } from '@ld-shared/utils/format';
import { IconMessage } from '../Icons';

export interface ChatChannelListProps {
  mode: 'my' | 'browse';
  loadingChannels: boolean;
  loadingBrowse: boolean;
  activeChannelId: number | null;
  dmChannels: LdChatChannel[];
  publicChannels: LdChatChannel[];
  browseChannels: LdChatChannel[];
  joinedPublicIds: Set<number>;
  meUsername?: string;
  onSelect: (channelId: number) => void;
  onJoin: (channel: LdChatChannel) => void;
}

export function getDmPartner(channel: LdChatChannel, meUsername?: string) {
  if (channel.chatable_type !== 'DirectMessage') return null;
  const me = (meUsername || '').toLowerCase();
  return (
    channel.dm_users.find((u) => u.username.toLowerCase() !== me) || channel.dm_users[0] || null
  );
}

export function getChannelDisplayName(channel: LdChatChannel, meUsername?: string): string {
  const partner = getDmPartner(channel, meUsername);
  if (partner) return partner.name || partner.username;
  return channel.unicode_title || channel.title || `频道 #${channel.id}`;
}

function previewOf(channel: LdChatChannel, fallback = ''): string {
  if (!channel.last_message) return fallback;
  return stripHtml(channel.last_message.cooked || channel.last_message.message).slice(0, 42);
}

const Skeletons = ({ count, height }: { count: number; height: number }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px' }}>
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} class="ld-apple-skel" style={{ height: `${height}px`, borderRadius: '12px' }} />
    ))}
  </div>
);

/**
 * Sidebar body: my DM/public channels, or the discoverable-channel list.
 *
 * `previewOf` runs `stripHtml` on every render, so the list is memoized and the
 * parent passes only plain values / stable callbacks.
 */
export const ChatChannelList = memo(function ChatChannelList({
  mode,
  loadingChannels,
  loadingBrowse,
  activeChannelId,
  dmChannels,
  publicChannels,
  browseChannels,
  joinedPublicIds,
  meUsername,
  onSelect,
  onJoin,
}: ChatChannelListProps) {
  if (mode === 'my') {
    if (loadingChannels && dmChannels.length === 0 && publicChannels.length === 0) {
      return <Skeletons count={6} height={52} />;
    }
    return (
      <>
        <div class="ld-apple-chat-section-label">私聊会话 ({dmChannels.length})</div>
        {dmChannels.length === 0 ? (
          <div class="ld-apple-chat-side-empty">暂无私聊，点击右上角 + 或去对方主页发起</div>
        ) : (
          dmChannels.map((ch) => {
            const partner = getDmPartner(ch, meUsername);
            const name = getChannelDisplayName(ch, meUsername);
            return (
              <button
                key={ch.id}
                type="button"
                class={`ld-apple-chat-item ${activeChannelId === ch.id ? 'is-active' : ''}`}
                data-ld-part="chat-item"
                onClick={() => onSelect(ch.id)}
              >
                <img
                  class="ld-apple-avatar"
                  src={resolveAvatarUrl(partner?.avatar_template, 72)}
                  alt={name}
                  width={36}
                  height={36}
                  loading="lazy"
                />
                <div class="ld-apple-chat-item-body">
                  <div class="ld-apple-chat-item-top">
                    <span class="ld-apple-chat-item-name">{name}</span>
                    {ch.last_message?.created_at && (
                      <span class="ld-apple-chat-item-time">
                        {formatRelativeTime(ch.last_message.created_at)}
                      </span>
                    )}
                  </div>
                  <div class="ld-apple-chat-item-sub">
                    <span class="ld-apple-chat-item-preview">
                      {previewOf(ch, `@${partner?.username || ''}`)}
                    </span>
                    {ch.unread_count > 0 && (
                      <span class="ld-apple-chat-unread-pill ld-apple-num">
                        {ch.unread_count > 99 ? '99+' : ch.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}

        <div class="ld-apple-chat-section-label" style={{ marginTop: '10px' }}>
          公开频道 ({publicChannels.length})
        </div>
        {publicChannels.length === 0 ? (
          <div class="ld-apple-chat-side-empty">暂未加入公开频道，可切换「发现频道」浏览</div>
        ) : (
          publicChannels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              class={`ld-apple-chat-item ${activeChannelId === ch.id ? 'is-active' : ''}`}
              data-ld-part="chat-item"
              onClick={() => onSelect(ch.id)}
            >
              <span
                class="ld-apple-chat-ch-badge"
                style={{
                  backgroundColor: ch.category_color
                    ? `#${ch.category_color}22`
                    : 'var(--ld-accent-soft)',
                  color: ch.category_color ? `#${ch.category_color}` : 'var(--ld-accent)',
                }}
              >
                #
              </span>
              <div class="ld-apple-chat-item-body">
                <div class="ld-apple-chat-item-top">
                  <span class="ld-apple-chat-item-name">{ch.unicode_title || ch.title}</span>
                  {ch.last_message?.created_at && (
                    <span class="ld-apple-chat-item-time">
                      {formatRelativeTime(ch.last_message.created_at)}
                    </span>
                  )}
                </div>
                <div class="ld-apple-chat-item-sub">
                  <span class="ld-apple-chat-item-preview">
                    {previewOf(ch, ch.description || `${ch.memberships_count} 位成员`)}
                  </span>
                  {ch.unread_count > 0 && (
                    <span class="ld-apple-chat-unread-pill ld-apple-num">
                      {ch.unread_count > 99 ? '99+' : ch.unread_count}
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))
        )}
      </>
    );
  }

  if (loadingBrowse) return <Skeletons count={5} height={58} />;
  if (browseChannels.length === 0) {
    return <div class="ld-apple-chat-side-empty">暂无可加入的公开频道</div>;
  }

  return (
    <>
      {browseChannels.map((ch) => {
        const joined = joinedPublicIds.has(ch.id) || ch.following;
        return (
          <div key={ch.id} class="ld-apple-chat-browse-card">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  class="ld-apple-cat-dot"
                  style={{ backgroundColor: `#${ch.category_color || '0071e3'}` }}
                />
                <strong style={{ fontSize: '13.5px' }}>{ch.unicode_title || ch.title}</strong>
              </div>
              {ch.description && (
                <div class="ld-apple-chat-item-preview" style={{ marginTop: '3px' }}>
                  {ch.description}
                </div>
              )}
              <div style={{ fontSize: '11px', color: 'var(--ld-text-tertiary)', marginTop: '3px' }}>
                {ch.memberships_count} 人已加入
              </div>
            </div>
            {joined ? (
              <button
                type="button"
                class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm"
                onClick={() => onSelect(ch.id)}
              >
                进入
              </button>
            ) : (
              <button
                type="button"
                class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
                onClick={() => onJoin(ch)}
              >
                加入
              </button>
            )}
          </div>
        );
      })}
    </>
  );
});

export function EmptyStage() {
  return (
    <div class="ld-apple-chat-empty-stage">
      <IconMessage size={32} />
      <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--ld-text-primary)' }}>
        选择一个私聊或频道开始聊天
      </div>
      <div style={{ fontSize: '13px', color: 'var(--ld-text-tertiary)' }}>
        你也可以在任意用户主页点击「Chat」直接发起实时私聊
      </div>
    </div>
  );
}
