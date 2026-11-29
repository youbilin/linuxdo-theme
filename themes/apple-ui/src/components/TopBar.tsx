import { memo } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdSettings,
  LdUnreadCounts,
  LdUserProfile,
} from '@ld-shared/types/discourse';
import {
  formatCompactCount,
  formatReadDuration,
  formatTrustLevel,
  resolveAvatarUrl,
} from '@ld-shared/utils/format';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { fetchUserProfile } from '@ld-shared/services/discourse-api';
import {
  IconAward,
  IconBell,
  IconBookmark,
  IconChevronDown,
  IconCoins,
  IconExternal,
  IconFlame,
  IconMessage,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSun,
  IconUser,
} from './Icons';

interface TopBarProps {
  user: LdCurrentUser | null;
  categories: LdCategory[];
  settings: LdSettings;
  resolvedTheme: 'light' | 'dark';
  feedKind: LdFeedKind;
  activeCategoryId: number | null;
  unreadCounts: LdUnreadCounts;
  chatUnreadCount: number;
  onSelectFeed: (kind: LdFeedKind, categoryId?: number | null) => void;
  onOpenSpotlight: () => void;
  onOpenComposer: () => void;
  onOpenChat: () => void;
  onOpenInbox: () => void;
  onOpenEcosystem: (tab: 'credit' | 'connect') => void;
  onOpenProfile: (username: string) => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onDisableTheme: () => void;
}

export const TopBar = memo(function TopBar({
  user,
  categories,
  settings,
  resolvedTheme,
  feedKind,
  activeCategoryId,
  unreadCounts,
  chatUnreadCount,
  onSelectFeed,
  onOpenSpotlight,
  onOpenComposer,
  onOpenChat,
  onOpenInbox,
  onOpenEcosystem,
  onOpenProfile,
  onOpenSettings,
  onToggleTheme,
  onDisableTheme,
}: TopBarProps) {
  const runtime = getThemeRuntime();
  const [megaOpen, setMegaOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [myProfile, setMyProfile] = useState<LdUserProfile | null>(null);
  const megaBtnRef = useRef<HTMLButtonElement>(null);
  const accountBtnRef = useRef<HTMLButtonElement>(null);
  const [megaPos, setMegaPos] = useState<{ top: number; left: number }>({ top: 62, left: 200 });
  const [accountPos, setAccountPos] = useState<{ top: number; right: number }>({ top: 62, right: 16 });

  const categoryMap = useMemo(() => {
    const map = new Map<number, LdCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const pinnedCategories = useMemo(
    () =>
      settings.pinnedCategoryIds
        .map((id) => categoryMap.get(id))
        .filter((c): c is LdCategory => Boolean(c)),
    [settings.pinnedCategoryIds, categoryMap]
  );

  const categoryTree = useMemo(() => {
    const parents = categories
      .filter((c) => c.parent_category_id === null)
      .sort((a, b) => b.topic_count - a.topic_count);
    const childrenByParent = new Map<number, LdCategory[]>();
    for (const c of categories) {
      if (c.parent_category_id !== null) {
        const arr = childrenByParent.get(c.parent_category_id) || [];
        arr.push(c);
        childrenByParent.set(c.parent_category_id, arr);
      }
    }
    return parents.map((p) => ({
      parent: p,
      children: (childrenByParent.get(p.id) || []).sort((a, b) => b.topic_count - a.topic_count),
    }));
  }, [categories]);

  useEffect(() => {
    if (!megaOpen && !accountOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMegaOpen(false);
        setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [megaOpen, accountOpen]);

  useEffect(() => {
    if (!accountOpen || !user || myProfile?.username === user.username) return;
    void fetchUserProfile(user.username)
      .then((p) => setMyProfile(p))
      .catch(() => {});
  }, [accountOpen, user, myProfile?.username]);

  const toggleMega = () => {
    setAccountOpen(false);
    setMegaOpen((prev) => {
      if (!prev && megaBtnRef.current) {
        const rect = megaBtnRef.current.getBoundingClientRect();
        const width = Math.min(560, window.innerWidth - 24);
        const left = Math.max(12, Math.min(rect.left - width / 2 + rect.width / 2, window.innerWidth - width - 12));
        setMegaPos({ top: rect.bottom + 8, left });
      }
      return !prev;
    });
  };

  const toggleAccount = () => {
    setMegaOpen(false);
    setAccountOpen((prev) => {
      if (!prev && accountBtnRef.current) {
        const rect = accountBtnRef.current.getBoundingClientRect();
        setAccountPos({ top: rect.bottom + 8, right: Math.max(12, window.innerWidth - rect.right) });
      }
      return !prev;
    });
  };

  const tl = user ? formatTrustLevel(user.trust_level) : null;
  const activeCatObj = activeCategoryId ? categoryMap.get(activeCategoryId) : null;
  const isUnpinnedCategoryActive =
    feedKind === 'category' &&
    activeCategoryId !== null &&
    !pinnedCategories.some((c) => c.id === activeCategoryId);

  return (
    <>
      <div role="banner" class="ld-topbar">
        <div class="ld-topbar-left">
          <button
            type="button"
            class="ld-brand"
            title={`返回 ${runtime.brand.name} 最新话题`}
            onClick={() => onSelectFeed('latest', null)}
          >
            <img
              class="ld-brand-logo"
              src={runtime.brand.logoSmall}
              alt={runtime.brand.name}
              width={26}
              height={26}
            />
            <span class="ld-brand-text">{runtime.brand.name}</span>
          </button>
        </div>

        <nav class="ld-nav-center" aria-label="主导航">
          <div class="ld-seg-wrap">
            <button
              type="button"
              class={`ld-seg-item ${feedKind === 'latest' ? 'is-active' : ''}`}
              onClick={() => onSelectFeed('latest', null)}
            >
              最新
            </button>
            <button
              type="button"
              class={`ld-seg-item ${feedKind === 'top' ? 'is-active' : ''}`}
              onClick={() => onSelectFeed('top', null)}
            >
              <IconFlame size={13} />
              热门
            </button>
            {pinnedCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                class={`ld-seg-item ${feedKind === 'category' && activeCategoryId === cat.id ? 'is-active' : ''}`}
                onClick={() => onSelectFeed('category', cat.id)}
              >
                <span class="ld-cat-dot" style={{ backgroundColor: `#${cat.color}` }} />
                {cat.name}
              </button>
            ))}
          </div>

          <button
            ref={megaBtnRef}
            type="button"
            class={`ld-more-btn ${megaOpen || isUnpinnedCategoryActive || feedKind === 'bookmarks' ? 'is-active' : ''}`}
            onClick={toggleMega}
            title="全部版块与书签"
          >
            <span>{isUnpinnedCategoryActive && activeCatObj ? activeCatObj.name : feedKind === 'bookmarks' ? '书签' : '版块'}</span>
            <IconChevronDown size={13} />
          </button>
        </nav>

        <div class="ld-topbar-right">
          <button
            type="button"
            class="ld-search-pill"
            onClick={onOpenSpotlight}
            title="全局搜索 (⌘K 或 /)"
          >
            <IconSearch size={14} />
            <span>搜索</span>
            <span class="ld-kbd">⌘K</span>
          </button>

          {user && (
            <button
              type="button"
              class="ld-chip-btn"
              style={{ height: '32px', padding: '0 10px', gap: '5px' }}
              onClick={() => onOpenEcosystem('credit')}
              title="LDC 积分钱包与转账 (credit.linux.do)"
            >
              <IconCoins size={14} />
              <span>LDC</span>
            </button>
          )}

          {user && user.can_create_topic && (
            <button
              type="button"
              class="ld-icon-btn is-primary"
              onClick={onOpenComposer}
              title="发布新话题"
              aria-label="发布新话题"
            >
              <IconPlus size={17} />
            </button>
          )}

          {user && (
            <button
              type="button"
              class="ld-icon-btn"
              onClick={onOpenChat}
              title="实时聊天 (Chat)"
              aria-label="实时聊天"
            >
              <IconMessage size={16} />
              {chatUnreadCount > 0 && (
                <span class="ld-badge-dot ld-num">
                  {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                </span>
              )}
            </button>
          )}

          {user && (
            <button
              type="button"
              class="ld-icon-btn"
              onClick={onOpenInbox}
              title="通知与私信"
              aria-label="通知与私信"
            >
              <IconBell size={16} />
              {unreadCounts.all > 0 && (
                <span class="ld-badge-dot ld-num">
                  {unreadCounts.all > 99 ? '99+' : unreadCounts.all}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            class="ld-icon-btn"
            onClick={onToggleTheme}
            title={resolvedTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}
            aria-label="切换明暗主题"
          >
            {resolvedTheme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
          </button>

          <button
            type="button"
            class="ld-icon-btn"
            onClick={onOpenSettings}
            title="偏好设置"
            aria-label="偏好设置"
          >
            <IconSettings size={16} />
          </button>

          {user ? (
            <button
              ref={accountBtnRef}
              type="button"
              class="ld-user-pill"
              onClick={toggleAccount}
              title={`@${user.username}`}
            >
              <img
                class="ld-avatar"
                src={resolveAvatarUrl(user.avatar_template, 64)}
                alt={user.username}
                width={26}
                height={26}
              />
              {settings.showTopBarTrustLevel && tl && (
                <span
                  class={`ld-tl-badge is-${tl.tone}`}
                  title="查看社区等级升级进度 (connect.linux.do)"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAccountOpen(false);
                    onOpenEcosystem('connect');
                  }}
                >
                  {tl.short}
                </span>
              )}
            </button>
          ) : (
            <a class="ld-btn ld-btn-primary ld-btn-sm" href="/login">
              登录
            </a>
          )}
        </div>
      </div>

      {/* Category Mega Menu Popover */}
      {megaOpen && (
        <>
          <div class="ld-popover-backdrop" onClick={() => setMegaOpen(false)} />
          <div
            class="ld-popover ld-mega-popover"
            style={{ top: `${megaPos.top}px`, left: `${megaPos.left}px` }}
          >
            {user && (
              <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
                <button
                  type="button"
                  class={`ld-chip-btn ${feedKind === 'bookmarks' ? 'is-active' : ''}`}
                  onClick={() => {
                    setMegaOpen(false);
                    onSelectFeed('bookmarks', null);
                  }}
                >
                  <IconBookmark size={13} />
                  我的书签
                </button>
                <button
                  type="button"
                  class="ld-chip-btn"
                  onClick={() => {
                    setMegaOpen(false);
                    onOpenChat();
                  }}
                >
                  <IconMessage size={13} />
                  实时聊天
                </button>
              </div>
            )}

            <div class="ld-mega-grid">
              {categoryTree.map(({ parent, children }) => (
                <div
                  key={parent.id}
                  class={`ld-mega-cat ${feedKind === 'category' && activeCategoryId === parent.id ? 'is-active' : ''}`}
                >
                  <button
                    type="button"
                    class="ld-mega-cat-head"
                    onClick={() => {
                      setMegaOpen(false);
                      onSelectFeed('category', parent.id);
                    }}
                  >
                    <span class="ld-cat-dot" style={{ backgroundColor: `#${parent.color}` }} />
                    <span>{parent.name}</span>
                    {parent.topic_count > 0 && (
                      <span
                        class="ld-num"
                        style={{
                          marginLeft: 'auto',
                          fontSize: '11px',
                          fontWeight: 500,
                          color: 'var(--ld-text-tertiary)',
                        }}
                      >
                        {formatCompactCount(parent.topic_count)}
                      </span>
                    )}
                  </button>
                  {parent.description_text && (
                    <div class="ld-mega-cat-desc">{parent.description_text}</div>
                  )}
                  {children.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                      {children.slice(0, 6).map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          class={`ld-tag-pill ${feedKind === 'category' && activeCategoryId === sub.id ? 'is-active' : ''}`}
                          onClick={() => {
                            setMegaOpen(false);
                            onSelectFeed('category', sub.id);
                          }}
                        >
                          {sub.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Account Popover */}
      {accountOpen && user && (
        <>
          <div class="ld-popover-backdrop" onClick={() => setAccountOpen(false)} />
          <div
            class="ld-popover ld-account-popover"
            role="menu"
            aria-label="账号菜单"
            style={{ top: `${accountPos.top}px`, right: `${accountPos.right}px`, width: '276px' }}
          >
            <div class="ld-account-head">
              <img
                class="ld-avatar"
                src={resolveAvatarUrl(user.avatar_template, 96)}
                alt={user.username}
                width={42}
                height={42}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <strong
                    style={{
                      fontSize: '14.5px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {user.name || user.username}
                  </strong>
                  {tl && <span class={`ld-tl-badge is-${tl.tone}`}>{tl.short}</span>}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)' }}>
                  @{user.username}
                </div>
              </div>
            </div>

            {myProfile?.summary && (
              <div class="ld-account-stats">
                <div class="ld-mini-stat">
                  <strong class="ld-num">{myProfile.summary.days_visited}</strong>
                  <span>访问天数</span>
                </div>
                <div class="ld-mini-stat">
                  <strong class="ld-num">{formatCompactCount(myProfile.summary.posts_read_count)}</strong>
                  <span>已读帖</span>
                </div>
                <div class="ld-mini-stat">
                  <strong class="ld-num">{formatReadDuration(myProfile.summary.time_read)}</strong>
                  <span>阅读时长</span>
                </div>
              </div>
            )}

            <button
              type="button"
              class="ld-menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenEcosystem('connect');
              }}
            >
              <span class="ld-menu-item-left">
                <IconAward size={15} />
                社区等级进度 (Connect)
              </span>
              {tl && <span class={`ld-tl-badge is-${tl.tone}`}>{tl.short}</span>}
            </button>

            <button
              type="button"
              class="ld-menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenEcosystem('credit');
              }}
            >
              <span class="ld-menu-item-left">
                <IconCoins size={15} />
                LDC 积分与转账 (Credit)
              </span>
            </button>

            <button
              type="button"
              class="ld-menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenProfile(user.username);
              }}
            >
              <span class="ld-menu-item-left">
                <IconUser size={15} />
                我的个人主页
              </span>
            </button>

            <button
              type="button"
              class="ld-menu-item"
              onClick={() => {
                setAccountOpen(false);
                onSelectFeed('bookmarks', null);
              }}
            >
              <span class="ld-menu-item-left">
                <IconBookmark size={15} />
                我的书签
              </span>
            </button>

            <a class="ld-menu-item" href="/my/preferences">
              <span class="ld-menu-item-left">
                <IconSettings size={15} />
                原生账号偏好
              </span>
              <IconExternal size={13} />
            </a>

            <div class="ld-menu-divider" />

            <button
              type="button"
              class="ld-menu-item is-danger"
              onClick={() => {
                setAccountOpen(false);
                onDisableTheme();
              }}
            >
              <span>切回原版 Discourse</span>
              <span class="ld-kbd">Alt+Shift+O</span>
            </button>
          </div>
        </>
      )}
    </>
  );
});
