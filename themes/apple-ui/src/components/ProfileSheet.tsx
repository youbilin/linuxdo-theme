import { useEffect, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type {
  LdCurrentUser,
  LdUserActionItem,
  LdUserProfile,
} from '@ld-shared/types/discourse';
import { fetchUserActions, fetchUserProfile } from '@ld-shared/services/discourse-api';
import {
  formatCompactCount,
  formatReadDuration,
  formatRelativeTime,
  formatTrustLevel,
  resolveAvatarUrl,
  stripHtml,
} from '@ld-shared/utils/format';
import { IconClose, IconCoins, IconExternal, IconMessage, IconSend } from './Icons';

interface ProfileSheetProps {
  username: string;
  currentUser: LdCurrentUser | null;
  onClose: () => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onStartChat: (username: string) => void;
  onSendMessage: (username: string) => void;
  onTransferLdc: (username: string) => void;
}

export function ProfileSheet({
  username,
  currentUser,
  onClose,
  onOpenTopic,
  onStartChat,
  onSendMessage,
  onTransferLdc,
}: ProfileSheetProps) {
  const [profile, setProfile] = useState<LdUserProfile | null>(null);
  const [tab, setTab] = useState<'topics' | 'replies'>('topics');
  const [actions, setActions] = useState<LdUserActionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingList, setLoadingList] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void fetchUserProfile(username)
      .then((p) => {
        if (alive) setProfile(p);
      })
      .catch(() => {
        if (alive) setProfile(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [username]);

  useEffect(() => {
    let alive = true;
    setLoadingList(true);
    void fetchUserActions(username, tab === 'topics' ? 4 : 5)
      .then((list) => {
        if (alive) setActions(list);
      })
      .catch(() => {
        if (alive) setActions([]);
      })
      .finally(() => {
        if (alive) setLoadingList(false);
      });
    return () => {
      alive = false;
    };
  }, [username, tab]);

  const tl = profile ? formatTrustLevel(profile.trust_level) : null;
  const isSelf = currentUser?.username.toLowerCase() === username.toLowerCase();

  const panelRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: '.ld-apple-icon-btn' });

  return (
    <div class="ld-apple-sheet-layer is-open">
      <div class="ld-apple-sheet-scrim" onClick={onClose} />
      <div ref={panelRef} class="ld-apple-sheet-panel is-medium" role="dialog" aria-modal="true" aria-label={`@${username} 主页`}>
        <div class="ld-apple-sheet-header">
          <div class="ld-apple-sheet-header-left">
            <button type="button" class="ld-apple-icon-btn" onClick={onClose} aria-label="关闭">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px' }}>@{username}</strong>
          </div>
          <div class="ld-apple-sheet-header-right">
            {currentUser && !isSelf && (
              <>
                <button
                  type="button"
                  class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm"
                  onClick={() => {
                    onClose();
                    onTransferLdc(username);
                  }}
                >
                  <IconCoins size={13} />
                  转账 LDC
                </button>
                <button
                  type="button"
                  class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm"
                  onClick={() => {
                    onClose();
                    onSendMessage(username);
                  }}
                >
                  <IconSend size={13} />
                  发私信
                </button>
                <button
                  type="button"
                  class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
                  onClick={() => {
                    onClose();
                    onStartChat(username);
                  }}
                  title={`与 @${username} 实时私聊 (Chat)`}
                >
                  <IconMessage size={13} />
                  聊天
                </button>
              </>
            )}
            <a
              class="ld-apple-icon-btn"
              href={`/u/${encodeURIComponent(username)}`}
              target="_blank"
              rel="noopener noreferrer"
              title="打开原版个人主页"
            >
              <IconExternal size={15} />
            </a>
          </div>
        </div>

        <div class="ld-apple-sheet-scroll" style={{ padding: '20px 22px 32px' }}>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div class="ld-apple-skel" style={{ height: '84px', borderRadius: '16px' }} />
              <div class="ld-apple-skel" style={{ height: '68px', borderRadius: '14px' }} />
            </div>
          ) : !profile ? (
            <div class="ld-apple-empty">无法加载该用户资料（可能已隐藏或受权限限制）</div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
                <img
                  class="ld-apple-avatar"
                  src={resolveAvatarUrl(profile.avatar_template, 144)}
                  alt={profile.username}
                  width={64}
                  height={64}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 700 }}>
                      {profile.name || profile.username}
                    </h2>
                    {tl && <span class={`ld-apple-tl-badge is-${tl.tone}`}>{tl.label}</span>}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--ld-text-tertiary)', marginTop: '2px' }}>
                    @{profile.username}
                    {profile.title ? ` · ${profile.title}` : ''}
                    {profile.location ? ` · ${profile.location}` : ''}
                  </div>
                </div>
              </div>

              {profile.bio_cooked && (
                <div
                  class="ld-apple-prose"
                  style={{
                    fontSize: '13.5px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    background: 'var(--ld-bg-elevated)',
                    marginBottom: '16px',
                  }}
                  dangerouslySetInnerHTML={{ __html: profile.bio_cooked }}
                />
              )}

              {profile.summary && (
                <div class="ld-apple-profile-stats">
                  <div class="ld-apple-mini-stat">
                    <strong class="ld-apple-num">{profile.summary.days_visited}</strong>
                    <span>访问天数</span>
                  </div>
                  <div class="ld-apple-mini-stat">
                    <strong class="ld-apple-num">{formatCompactCount(profile.summary.posts_read_count)}</strong>
                    <span>已读帖</span>
                  </div>
                  <div class="ld-apple-mini-stat">
                    <strong class="ld-apple-num">{formatCompactCount(profile.summary.likes_received)}</strong>
                    <span>获赞</span>
                  </div>
                  <div class="ld-apple-mini-stat">
                    <strong class="ld-apple-num">{formatReadDuration(profile.summary.time_read)}</strong>
                    <span>阅读时长</span>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
                <button
                  type="button"
                  class={`ld-apple-chip-btn ${tab === 'topics' ? 'is-active' : ''}`}
                  onClick={() => setTab('topics')}
                >
                  发布话题 ({profile.summary?.topic_count ?? 0})
                </button>
                <button
                  type="button"
                  class={`ld-apple-chip-btn ${tab === 'replies' ? 'is-active' : ''}`}
                  onClick={() => setTab('replies')}
                >
                  最近回复 ({profile.summary?.post_count ?? 0})
                </button>
              </div>

              {loadingList ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} class="ld-apple-skel" style={{ height: '58px', borderRadius: '12px' }} />
                  ))}
                </div>
              ) : (
                <div class="ld-apple-grouped-list">
                  {actions.length === 0 ? (
                    <div class="ld-apple-empty">暂无公开记录</div>
                  ) : (
                    actions.map((a, idx) => (
                      <div
                        key={`${a.topic_id}-${a.post_number}-${idx}`}
                        class="ld-apple-topic-row"
                        onClick={() => {
                          onClose();
                          onOpenTopic(a.topic_id, a.post_number);
                        }}
                      >
                        <div class="ld-apple-topic-body">
                          <div class="ld-apple-topic-title-row">
                            <span class="ld-apple-topic-title" style={{ fontSize: '14px' }}>
                              {a.title}
                            </span>
                            {a.post_number > 1 && (
                              <span class="ld-apple-micro-badge is-pin">#{a.post_number}</span>
                            )}
                          </div>
                          {a.excerpt && (
                            <div
                              style={{
                                fontSize: '12.5px',
                                color: 'var(--ld-text-secondary)',
                                marginBottom: '4px',
                              }}
                            >
                              {stripHtml(a.excerpt).slice(0, 110)}
                            </div>
                          )}
                          <div class="ld-apple-topic-meta">
                            <span>{formatRelativeTime(a.created_at)}</span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
