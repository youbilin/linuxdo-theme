import { Fragment } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '@ld-shared/types/discourse';
import { useThemeShell } from '@ld-shared/hooks/useThemeShell';
import { formatSubcategoryLabel } from '@ld-shared/utils/categories';
import { svgToDataUrl } from '@ld-shared/runtime/favicon';
import { resolveAvatarUrl, formatRelativeTime } from '@ld-shared/utils/format';
import { classifySpamPost } from '@ld-shared/features/spam-filter';
import { isUserBlocked } from '@ld-shared/features/ban-and-mark';
import { matchesWatchKeywords } from '@ld-shared/features/keyword-highlight';
import { QuickSearch } from '@ld-shared/ui/QuickSearch';
import { SettingsPanel } from '@ld-shared/ui/SettingsPanel';
import { SiteLauncher } from '@ld-shared/ui/SiteLauncher';
import { MarkdownComposer } from '@ld-shared/ui/MarkdownComposer';
import { TopicComposerModal } from '@ld-shared/ui/TopicComposerModal';
import { PollCard } from '@ld-shared/ui/PollCard';
import { UserCardPopover } from '@ld-shared/ui/UserCardPopover';
import { PostActionBar } from '@ld-shared/ui/PostActionBar';
import { NotificationPopover } from '@ld-shared/ui/NotificationPopover';
import { SpamFoldBar } from '@ld-shared/ui/SpamFoldBar';
import { PostGapBar, PostTailLoader } from '@ld-shared/ui/PostGapBar';
import { PostReadDot, TopicUnreadDot } from '@ld-shared/ui/UnreadDot';
import { AutoReadDock } from '@ld-shared/ui/AutoReadDock';
import {
  IconBack,
  IconBell,
  IconClock,
  IconDoc,
  IconFlame,
  IconInbox,
  IconBookOpen,
  IconMore,
  IconPlay,
  IconPlus,
  IconSearch,
  IconStar,
} from '@ld-shared/ui/DisguiseIcons';
import { buildTopicUrl } from '@ld-shared/router/routes';

const LARK_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
<path d="m12.924 12.803.23-.227 1.334-1.319a7.777 7.777 0 0 1 2.837-1.64A13.177 13.177 0 0 0 14.825 4.6a1.2 1.2 0 0 0-.94-.448h-9.65c-.173 0-.246.224-.107.325a28.23 28.23 0 0 1 8 9.098l.796-.772Z" fill="#00D6B9"/>
<path d="M9.097 21.299a13.258 13.258 0 0 0 11.82-7.247 5.312 5.312 0 0 1-3.36 2.13c-3.9 0-7.75-2.6-15.86-8.18a.18.18 0 0 0-.312.123l.006 9.21c0 .4.199.779.533 1a13.177 13.177 0 0 0 7.173 1.964Z" fill="#3370FF"/>
<path d="M23.732 9.295a7.55 7.55 0 0 0-5.634-.426c-1.8.52-3.45 1.88-5.95 4.35a13.286 13.286 0 0 1-2.748 1.946c2.8 1.3 5.7 1.95 7.95 1.45a5.36 5.36 0 0 0 3.1-2.55l1.166-2.325a7.39 7.39 0 0 1 2.116-2.445Z" fill="#133C9A"/>
</svg>`;
const LARK_FAVICON_URL = svgToDataUrl(LARK_FAVICON_SVG);

const FEED_NAV: Array<{ kind: LdFeedKind; label: string }> = [
  { kind: 'latest', label: '最近访问' },
  { kind: 'top', label: '热门文档' },
  { kind: 'new', label: '新建文档' },
  { kind: 'unread', label: '未读更新' },
  { kind: 'bookmarks', label: '我的收藏' },
];

function renderFeedIcon(kind: LdFeedKind) {
  if (kind === 'latest') return <IconClock size={15} />;
  if (kind === 'top') return <IconFlame size={15} />;
  if (kind === 'new') return <IconDoc size={15} />;
  if (kind === 'unread') return <IconInbox size={15} />;
  return <IconStar size={15} />;
}

export interface LarkAppProps {
  onDisableOverride?: () => void;
}

export function App({ onDisableOverride }: LarkAppProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [timelineHover, setTimelineHover] = useState(false);
  const [expandedSpamIds, setExpandedSpamIds] = useState<Set<number>>(() => new Set());
  const [revealedBanIds, setRevealedBanIds] = useState<Set<number>>(() => new Set());

  const shell = useThemeShell({
    rootRef,
    scrollRef,
    customTitle: '云文档 - 飞书云文档',
    customFavicon: LARK_FAVICON_URL,
    onDisableOverride,
  });

  const {
    settings,
    updateSettings,
    resetSettings,
    resolvedTheme,
    toggleThemeMode,
    focusReader,
    toggleFocusReader,
    getThemePref,
    setThemePref,
    capabilities,
    categories,
    categoryMap,
    categoryContext,
    user,
    unreadTotal,
    feed,
    visibleTopics,
    readTopicIds,
    prefetch,
    activeTopic,
    reader,
    expandGap,
    handleCreateReply,
    navigateFeed,
    openTopic,
    closeTopic,
    settingsOpen,
    setSettingsOpen,
    searchOpen,
    setSearchOpen,
    composerOpen,
    setComposerOpen,
    sitesOpen,
    setSitesOpen,
    disableTheme,
    autoReader,
    toasts,
    pushToast,
  } = shell;

  const docMode = getThemePref<string>('docMode', 'document');
  const isDocMode = docMode !== 'classic';
  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';

  const handleSendReply = async () => {
    if (!reader.detail || !replyText.trim() || replying) return;
    setReplying(true);
    try {
      const ok = await handleCreateReply(replyText);
      if (ok) setReplyText('');
    } finally {
      setReplying(false);
    }
  };

  return (
    <div
      ref={rootRef}
      id="ld-lark-root"
      data-ld-theme-root=""
      data-ld-topic-id={activeTopic?.id || ''}
      data-theme={resolvedTheme}
      class="ld-lark-root"
      onClick={() => {
        if (menuOpen) setMenuOpen(false);
      }}
    >
      {/* ── Authentic 56px Feishu Cloud Docs Header ───────────────────── */}
      <header class="ld-lark-topbar" data-ld-part="topbar">
        <button
          type="button"
          class="ld-lark-brand"
          onClick={() => navigateFeed('latest', null)}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
            <path d="m12.924 12.803.23-.227 1.334-1.319a7.777 7.777 0 0 1 2.837-1.64A13.177 13.177 0 0 0 14.825 4.6a1.2 1.2 0 0 0-.94-.448h-9.65c-.173 0-.246.224-.107.325a28.23 28.23 0 0 1 8 9.098l.796-.772Z" fill="#00D6B9" />
            <path d="M9.097 21.299a13.258 13.258 0 0 0 11.82-7.247 5.312 5.312 0 0 1-3.36 2.13c-3.9 0-7.75-2.6-15.86-8.18a.18.18 0 0 0-.312.123l.006 9.21c0 .4.199.779.533 1a13.177 13.177 0 0 0 7.173 1.964Z" fill="#3370FF" />
            <path d="M23.732 9.295a7.55 7.55 0 0 0-5.634-.426c-1.8.52-3.45 1.88-5.95 4.35a13.286 13.286 0 0 1-2.748 1.946c2.8 1.3 5.7 1.95 7.95 1.45a5.36 5.36 0 0 0 3.1-2.55l1.166-2.325a7.39 7.39 0 0 1 2.116-2.445Z" fill="#133C9A" />
          </svg>
          <span>飞书云文档</span>
        </button>

        <button
          type="button"
          class="ld-lark-search-trigger"
          data-ld-part="spotlight-trigger"
          onClick={() => setSearchOpen(true)}
        >
          <IconSearch size={14} />
          <span>搜索云文档、知识库或协作者</span>
        </button>

        <div class="ld-lark-topbar-right" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            class="ld-lark-icon-btn"
            title="新建云文档"
            aria-label="新建云文档"
            onClick={() => (user ? setComposerOpen(true) : pushToast('请先登录 LINUX DO 账号', 'warning'))}
          >
            <IconPlus size={15} />
          </button>
          <button
            type="button"
            class="ld-lark-share-btn"
            onClick={() => {
              if (activeTopic) {
                void navigator.clipboard?.writeText(location.href);
                pushToast('文档链接已复制');
              } else {
                feed.reload();
                pushToast('文档列表已同步');
              }
            }}
          >
            {activeTopic ? '分享' : '同步'}
          </button>

          <button
            type="button"
            class={`ld-lark-icon-btn${autoReader.state.status === 'running' ? ' is-active' : ''}`}
            data-ld-part="autoread-trigger"
            aria-label="自动浏览"
            aria-pressed={autoReader.state.panelOpen}
            title="同步阅读进度 (Alt+Shift+A)"
            onClick={() => autoReader.setPanelOpen((v) => !v)}
          >
            <IconPlay size={15} />
          </button>

          <button
            type="button"
            class={`ld-lark-icon-btn${focusReader ? ' is-active' : ''}`}
            aria-label="切换专注阅读模式"
            aria-pressed={focusReader}
            title={focusReader ? '退出专注阅读 (Ctrl+Alt+R)' : '专注阅读模式 (Ctrl+Alt+R)'}
            onClick={toggleFocusReader}
          >
            <IconBookOpen size={16} />
          </button>

          <button
            type="button"
            class="ld-lark-icon-btn"
            aria-label="通知"
            title="消息通知"
            onClick={() => setNotifOpen((v) => !v)}
          >
            <IconBell size={16} />
            {unreadTotal > 0 && <span class="ld-lark-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
          </button>

          <button
            type="button"
            class="ld-lark-icon-btn"
            aria-label="更多文档选项"
            title="更多"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <IconMore size={16} />
          </button>

          {user?.avatar_template && !settings.hideAvatars ? (
            <img
              class="ld-lark-user-chip"
              data-ld-part="avatar"
              src={resolveAvatarUrl(user.avatar_template, 64)}
              alt={user.username}
            />
          ) : (
            <span class="ld-lark-user-chip">{(user?.username || 'D').slice(0, 1).toUpperCase()}</span>
          )}

          {menuOpen && (
            <div class="ld-lark-menu-pop" role="menu">
              <button
                type="button"
                class="ld-lark-menu-item"
                onClick={() => {
                  setThemePref('docMode', isDocMode ? 'classic' : 'document');
                  setMenuOpen(false);
                }}
              >
                <span>阅读排版</span>
                <span>{isDocMode ? '文档视图' : '经典视图'}</span>
              </button>
              <button
                type="button"
                class="ld-lark-menu-item"
                onClick={() => {
                  toggleThemeMode();
                  setMenuOpen(false);
                }}
              >
                <span>外观模式</span>
                <span>{resolvedTheme === 'dark' ? '浅色' : '深色'}</span>
              </button>
              <button
                type="button"
                class="ld-lark-menu-item"
                onClick={() => {
                  updateSettings({ onlyOP: !settings.onlyOP });
                  setMenuOpen(false);
                }}
              >
                <span>仅看文档所有者</span>
                <span>{settings.onlyOP ? '开' : '关'}</span>
              </button>
              <button
                type="button"
                class="ld-lark-menu-item"
                onClick={() => {
                  updateSettings({ spamFilterEnabled: !settings.spamFilterEnabled });
                  setMenuOpen(false);
                }}
              >
                <span>折叠简短批注</span>
                <span>{settings.spamFilterEnabled ? '开' : '关'}</span>
              </button>
              <button
                type="button"
                class="ld-lark-menu-item"
                onClick={() => {
                  setSitesOpen(true);
                  setMenuOpen(false);
                }}
              >
                <span>常用工作台链接</span>
              </button>
              <div class="ld-lark-menu-sep" />
              <button
                type="button"
                class="ld-lark-menu-item"
                onClick={() => {
                  setSettingsOpen(true);
                  setMenuOpen(false);
                }}
              >
                <span>偏好设置</span>
              </button>
              <button
                type="button"
                class="ld-lark-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  disableTheme();
                }}
              >
                <span>切换原始视图</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ── Main Workspace ────────────────────────────────────────────── */}
      <div class="ld-lark-body">
        <aside class="ld-lark-sidebar" data-ld-part="sidebar" aria-label="云文档空间">
          <div class="ld-lark-side-section">
            <div class="ld-lark-side-heading">我的空间</div>
            {FEED_NAV.map((item) => (
              <button
                key={item.kind}
                type="button"
                class={`ld-lark-side-item${!activeTopic && feed.state.feedKind === item.kind && !feed.state.activeCategoryId ? ' is-active' : ''}`}
                onClick={() => navigateFeed(item.kind, null)}
              >
                {renderFeedIcon(item.kind)}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div class="ld-lark-side-section">
            <div class="ld-lark-side-heading">共享知识库</div>
            {categories
              .filter((c) => c.parent_category_id === null)
              .slice(0, 16)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  class={`ld-lark-side-item${!activeTopic && categoryContext.parentCategory?.id === cat.id ? ' is-active' : ''}`}
                  onClick={() => navigateFeed('category', cat.id)}
                >
                  <span class="ld-lark-cat-dot" style={{ backgroundColor: `#${cat.color}` }} />
                  <span>{cat.name}</span>
                </button>
              ))}
          </div>
        </aside>

        <main
          ref={scrollRef}
          class="ld-lark-main ld-main-scroll"
          data-ld-scroller=""
          data-ld-part="sheet-scroll"
        >
          {!activeTopic ? (
            <div class="ld-lark-table-wrap">
              <div class="ld-lark-table-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h1 class="ld-lark-table-title">
                    {categoryContext.parentCategory
                      ? categoryContext.parentCategory.name
                      : FEED_NAV.find((x) => x.kind === feed.state.feedKind)?.label || '最近访问'}
                  </h1>
                  {categoryContext.parentCategory && categoryContext.subcategories.length > 0 && (
                    <select
                      class="ld-lark-select"
                      aria-label="细选分类等级"
                      value={feed.state.activeCategoryId ?? categoryContext.parentCategory.id}
                      onChange={(e) => {
                        const v = Number((e.target as HTMLSelectElement).value);
                        if (v > 0) navigateFeed('category', v);
                      }}
                    >
                      <option value={categoryContext.parentCategory.id}>全部等级</option>
                      {categoryContext.subcategories.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {formatSubcategoryLabel(sub, categoryContext.parentCategory)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <span class="ld-lark-doc-cell">{visibleTopics.length} 项文档</span>
              </div>

              <div class="ld-lark-table-head">
                <span>文档标题</span>
                <span class="ld-lark-hide-sm">所有者</span>
                <span class="ld-lark-doc-num ld-lark-hide-sm">评论</span>
                <span class="ld-lark-doc-num ld-lark-hide-sm">阅读</span>
                <span class="ld-lark-doc-num">最近修改</span>
              </div>

              {feed.loading && visibleTopics.length === 0 && (
                <p class="ld-lark-doc-cell" style={{ padding: '24px 14px' }}>
                  正在同步云文档列表…
                </p>
              )}

              {visibleTopics.map((topic) => {
                const isRead = readTopicIds.has(topic.id);
                const watchHit =
                  settings.watchHighlightEnabled &&
                  matchesWatchKeywords(topic.title, settings.watchKeywords);
                return (
                  <div
                    key={topic.id}
                    role="link"
                    tabIndex={0}
                    class={`ld-lark-doc-row${isRead ? ' is-read' : ''}`}
                    data-ld-part="topic-row"
                    data-ld-author={topic.author?.username || ''}
                    data-ld-watch-hit={watchHit ? '1' : undefined}
                    onClick={() => openTopic(topic)}
                    onMouseEnter={() => prefetch.schedule(topic.id)}
                    onMouseLeave={() => prefetch.cancel()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openTopic(topic);
                      }
                    }}
                  >
                    <div class="ld-lark-doc-name">
                      <span class="ld-lark-doc-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                          <path d="M2.5 2.5a1 1 0 0 1 1-1h12.865a5.24 5.24 0 0 1 3.631 1.447A4.848 4.848 0 0 1 21.5 6.441V21.5a1 1 0 0 1-1 1H7.635a5.24 5.24 0 0 1-3.63-1.447A4.849 4.849 0 0 1 2.5 17.559V2.5Z" fill="#336DF4" />
                          <path d="M7 8.7a.7.7 0 0 1 .7-.7h8.6a.7.7 0 1 1 0 1.4H7.7a.7.7 0 0 1-.7-.7Zm0 3.4a.7.7 0 0 1 .7-.7h8.6a.7.7 0 1 1 0 1.4H7.7a.7.7 0 0 1-.7-.7Zm0 3.4a.7.7 0 0 1 .7-.7h4.6a.7.7 0 1 1 0 1.4H7.7a.7.7 0 0 1-.7-.7Z" fill="#fff" />
                        </svg>
                      </span>
                      <TopicUnreadDot topic={topic} />
                      {topic.pinned && <span class="ld-lark-pin-pill">置顶</span>}
                      <a
                        class="ld-lark-doc-title"
                        data-ld-part="topic-title"
                        href={buildTopicUrl(topic.slug, topic.id)}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openTopic(topic);
                        }}
                      >
                        {topic.title}
                      </a>
                      {topic.tags.length > 0 && (
                        <span class="ld-lark-doc-tags ld-lark-hide-sm">
                          {topic.tags.slice(0, 2).map((t) => (
                            <span key={t.name} class="ld-lark-doc-tag">
                              {t.name}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                    <span class="ld-lark-doc-cell ld-lark-hide-sm">
                      {topic.author?.name || topic.author?.username || '-'}
                    </span>
                    <span class="ld-lark-doc-cell ld-lark-doc-num ld-lark-hide-sm">
                      {Math.max(0, topic.posts_count - 1)}
                    </span>
                    <span class="ld-lark-doc-cell ld-lark-doc-num ld-lark-hide-sm">
                      {topic.views}
                    </span>
                    <span class="ld-lark-doc-cell ld-lark-doc-num">
                      {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                    </span>
                  </div>
                );
              })}

              {feed.hasMore && (
                <button
                  type="button"
                  class="ld-lark-load-more"
                  disabled={feed.loadingMore}
                  onClick={() => void feed.loadMore()}
                >
                  {feed.loadingMore ? '同步中…' : '加载更多文档'}
                </button>
              )}
            </div>
          ) : (
            <section
              class="ld-lark-doc-sheet"
              data-ld-part="sheet-panel"
              data-ld-topic-owner={opUsername}
            >
              <article class="ld-lark-doc-page">
                <div class="ld-lark-doc-crumb">
                  <button type="button" onClick={closeTopic}>
                    <IconBack size={13} />
                    <span>云文档</span>
                  </button>
                  <span>/</span>
                  <span>
                    {reader.detail
                      ? categoryMap.get(reader.detail.category_id)?.name || '知识库文档'
                      : '加载中…'}
                  </span>
                </div>

                {reader.loading && !reader.detail && <p class="ld-lark-doc-cell">正在打开云文档…</p>}

                {reader.detail && (
                  <>
                    <h1 class="ld-lark-doc-h1" data-ld-part="article-title">
                      {reader.detail.title}
                    </h1>

                    {/* Authentic starwingcc V2 yellow owner callout block */}
                    <div class="ld-lark-callout">
                      <span>
                        所有者：
                        <strong>
                          <UserCardPopover
                            username={opUsername}
                            settings={settings}
                            onUpdateSettings={updateSettings}
                          />
                        </strong>
                      </span>
                      <span>协作记录：{reader.detail.posts_count}</span>
                      <span>阅读：{reader.detail.views}</span>
                      <span>更新于：{formatRelativeTime(reader.detail.last_posted_at)}</span>
                    </div>

                    {reader.leadingGap && (
                      <PostGapBar
                        gap={reader.leadingGap}
                        isLeading
                        loading={reader.loadingMore}
                        onExpand={(g, edge) => void expandGap(g, edge)}
                        onJumpFirst={() => void reader.jumpToFloor(1)}
                      />
                    )}

                    {reader.posts.map((post) => {
                      const gapBefore = reader.gapsBeforePostId.get(post.id);
                      const isOp = post.username === opUsername;
                      if (settings.onlyOP && !isOp) return null;
                      const blocked = isUserBlocked(post.username, settings);
                      if (blocked && settings.banMode === 'remove') return null;

                      const spam = classifySpamPost(post.cooked, settings, post.post_number);
                      const isSpamFolded = spam.isSpam && !expandedSpamIds.has(post.id);
                      const isBanFolded = blocked && !revealedBanIds.has(post.id);

                      return (
                        <Fragment key={post.id}>
                          {gapBefore && (
                            <PostGapBar
                              gap={gapBefore}
                              loading={reader.loadingMore}
                              onExpand={(g, edge) => void expandGap(g, edge)}
                            />
                          )}
                          <div
                            class={`ld-lark-post${isDocMode ? ' is-doc-mode' : ' is-classic'}`}
                            data-ld-part="post-block"
                            data-post-number={post.post_number}
                            data-post-username={post.username}
                          >
                          {isBanFolded ? (
                            <SpamFoldBar
                              username={post.username}
                              postNumber={post.post_number}
                              reason="已屏蔽用户"
                              preview="点击展开"
                              onExpand={() =>
                                setRevealedBanIds((prev) => new Set([...prev, post.id]))
                              }
                            />
                          ) : isSpamFolded ? (
                            <SpamFoldBar
                              username={post.username}
                              postNumber={post.post_number}
                              reason={spam.reason}
                              preview={spam.preview}
                              onExpand={() =>
                                setExpandedSpamIds((prev) => new Set([...prev, post.id]))
                              }
                            />
                          ) : (
                            <>
                              <div class="ld-lark-post-head">
                                {!isDocMode && !settings.hideAvatars && (
                                  <img
                                    class="ld-lark-post-avatar"
                                    data-ld-part="avatar"
                                    src={resolveAvatarUrl(post.avatar_template, 48)}
                                    alt={post.username}
                                  />
                                )}
                                <UserCardPopover
                                  username={post.username}
                                  displayName={post.name || post.username}
                                  avatarTemplate={post.avatar_template}
                                  settings={settings}
                                  onUpdateSettings={updateSettings}
                                />
                                <span>#{post.post_number}</span>
                                <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                                {isOp && <span class="ld-lark-post-op">所有者</span>}
                                <span>· {formatRelativeTime(post.created_at)}</span>
                              </div>
                              <div
                                class="ld-lark-prose"
                                data-ld-part="prose"
                                dangerouslySetInnerHTML={{ __html: post.cooked }}
                              />
                              {settings.pollsEnabled &&
                                post.polls?.map((poll) => (
                                  <PollCard
                                    key={poll.name}
                                    postId={post.id}
                                    poll={poll}
                                    initialVotes={post.polls_votes?.[poll.name]}
                                    onToast={pushToast}
                                  />
                                ))}
                              <div class="ld-lark-post-bar-wrap">
                                <PostActionBar
                                  post={post}
                                  capabilities={capabilities}
                                  canInteract={Boolean(user)}
                                  subtle
                                  onPatch={reader.patchPost}
                                  onReply={(p) => setReplyText((prev) => `${prev}@${p.username} `)}
                                  onToast={pushToast}
                                />
                              </div>
                            </>
                          )}
                        </div>
                        </Fragment>
                      );
                    })}

                    <PostTailLoader
                      trailingCount={reader.trailingCount}
                      loading={reader.loadingMore}
                      paused={reader.autoLoadPaused}
                      onLoadMore={() => void reader.loadMore({ manual: true })}
                      onLoadTail={() => void reader.loadTail()}
                    />

                    {user && reader.detail.can_create_post && (
                      <div class="ld-lark-reply-box" data-ld-part="reply-dock">
                        <MarkdownComposer
                          value={replyText}
                          onChange={setReplyText}
                          textareaRef={replyTextareaRef}
                          topicId={reader.detail.id}
                          sourceLabel="云文档批注"
                          placeholder="在文档末尾添加批注…"
                          onSubmitShortcut={() => void handleSendReply()}
                          onToast={pushToast}
                        />
                        <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            class="ld-lark-share-btn"
                            disabled={replying || !replyText.trim()}
                            onClick={() => void handleSendReply()}
                          >
                            {replying ? '保存中…' : '提交批注'}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </article>

              {/* Subtle Bottom-Right Hover Outline / Progress Chip (No conspicuous script pills) */}
              {reader.detail && (
                <div
                  class="ld-lark-v2-corner"
                  onMouseEnter={() => setTimelineHover(true)}
                  onMouseLeave={() => setTimelineHover(false)}
                >
                  {timelineHover && (
                    <div class="ld-lark-v2-timeline">
                      <div>
                        章节进度：{reader.posts.length} / {reader.detail.highest_post_number}
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={Math.max(1, reader.detail.highest_post_number)}
                        value={reader.posts.length}
                        onChange={(e) => void reader.jumpToFloor(Number((e.target as HTMLInputElement).value))}
                      />
                      <button
                        type="button"
                        class="ld-lark-menu-item"
                        onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                      >
                        回到文档顶部
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    class="ld-lark-mode-pill"
                    onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                    title="回到顶部"
                  >
                    § {reader.posts.length} / {reader.detail.highest_post_number}
                  </button>
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      <NotificationPopover
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onOpenTopic={(id, slug, postNumber) => openTopic({ id, slug, postNumber })}
      />

      <SiteLauncher
        open={sitesOpen}
        prefs={settings.siteLinks}
        anchorPos={null}
        onNavigateRoute={(href) => {
          location.assign(href);
          return true;
        }}
        onClose={() => setSitesOpen(false)}
        onChangePrefs={(siteLinks) => updateSettings({ siteLinks })}
        onToast={pushToast}
      />

      <QuickSearch
        open={searchOpen}
        categories={categories}
        loadedTopics={visibleTopics}
        sitePrefs={settings.siteLinks}
        onNavigateRoute={(href) => {
          location.assign(href);
          return true;
        }}
        onClose={() => setSearchOpen(false)}
        onOpenTopic={(id) => openTopic({ id })}
        onSelectCategory={(id) => navigateFeed('category', id)}
      />

      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          categories={categories}
          onChange={updateSettings}
          onReset={resetSettings}
          onClose={() => setSettingsOpen(false)}
          onDisable={disableTheme}
        />
      )}

      <AutoReadDock autoReader={autoReader} hasActiveTopic={Boolean(activeTopic)} />

      <TopicComposerModal
        open={composerOpen}
        categories={categories}
        defaultCategoryId={feed.state.activeCategoryId}
        dialogTitle="新建云文档"
        titlePlaceholder="输入云文档标题…"
        submitLabel="创建并保存"
        onClose={() => setComposerOpen(false)}
        onCreated={(id) => {
          setComposerOpen(false);
          openTopic({ id });
          void feed.reload();
        }}
        onToast={pushToast}
      />

      {toasts.length > 0 && (
        <div class="ld-lark-toast-stack">
          {toasts.map((t) => (
            <div key={t.id} class="ld-lark-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
