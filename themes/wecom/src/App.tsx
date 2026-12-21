import { Fragment } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '@ld-shared/types/discourse';
import { useThemeShell } from '@ld-shared/hooks/useThemeShell';
import { formatSubcategoryLabel } from '@ld-shared/utils/categories';
import { svgToDataUrl } from '@ld-shared/runtime/favicon';
import { formatRelativeTime, resolveAvatarUrl } from '@ld-shared/utils/format';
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
  IconBell,
  IconCalendar,
  IconDoc,
  IconEyeOff,
  IconFlame,
  IconFolder,
  IconGrid,
  IconMail,
  IconMessage,
  IconMoon,
  IconPlay,
  IconPlus,
  IconRestore,
  IconSearch,
  IconSettings,
  IconShield,
  IconBookOpen,
  IconStar,
  IconSun,
  IconUsers,
} from '@ld-shared/ui/DisguiseIcons';
import { buildTopicUrl } from '@ld-shared/router/routes';

const WECOM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="a" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse"><stop stop-color="#4096ff"/><stop offset="1" stop-color="#1769d2"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="url(#a)"/><path fill="#fff" d="M11 27.5C11 18.94 18.84 12 28.5 12S46 18.94 46 27.5 38.16 43 28.5 43c-2.13 0-4.17-.34-6.06-.95L14 47l2.48-7.16C13.1 36.91 11 32.55 11 27.5Z"/><path fill="#19c878" stroke="#fff" stroke-width="2.5" d="M34 37.5C34 30.6 40.27 25 48 25s14 5.6 14 12.5S55.73 50 48 50c-1.55 0-3.04-.23-4.43-.65L37 53l1.84-5.23C35.87 45.39 34 41.73 34 37.5Z"/></svg>`;
const WECOM_FAVICON_URL = svgToDataUrl(WECOM_SVG);

const DISGUISE_GROUPS = [
  '架构评审群',
  '研发周报同步',
  'Q4 交付项目组',
  '线上值班群',
  '需求排期沟通',
  '基础设施运维',
  '前端工程化讨论',
  '后端性能排查',
];

const AVATAR_COLORS = ['#1A87FF', '#2F88FF', '#F3A23A', '#8B6CFF', '#00C56C', '#FF9F0A'];

export interface WeComAppProps {
  onDisableOverride?: () => void;
}

export function App({ onDisableOverride }: WeComAppProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [railWidth, setRailWidth] = useState(162);
  const [listWidth, setListWidth] = useState(304);
  const [catDrawerOpen, setCatDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [expandedSpamIds, setExpandedSpamIds] = useState<Set<number>>(() => new Set());
  const [revealedBanIds, setRevealedBanIds] = useState<Set<number>>(() => new Set());

  const shell = useThemeShell({
    rootRef,
    scrollRef: chatScrollRef,
    customTitle: '企业微信',
    customFavicon: WECOM_FAVICON_URL,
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
    categoryContext,
    user,
    unreadTotal,
    feed,
    visibleTopics,
    prefetch,
    activeTopic,
    reader,
    expandGap,
    handleCreateReply,
    navigateFeed,
    openTopic,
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

  const orgName = getThemePref<string>('orgName', '企业微信');
  const disguise = getThemePref<boolean>('privacyDisguise', false);
  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';

  const startDrag = (kind: 'rail' | 'list', startX: number) => {
    const startW = kind === 'rail' ? railWidth : listWidth;
    const minW = kind === 'rail' ? 72 : 230;
    const maxW = kind === 'rail' ? 240 : 460;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(maxW, Math.max(minW, startW + (ev.clientX - startX)));
      if (kind === 'rail') setRailWidth(next);
      else setListWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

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
      id="ld-wecom-root"
      data-ld-theme-root=""
      data-ld-topic-id={activeTopic?.id || ''}
      data-theme={resolvedTheme}
      class="ld-wecom-root"
    >
      {/* ── Column 1: Resizable WeCom 5.x Left Rail ───────────────────── */}
      <aside
        class="ld-wecom-rail"
        style={{ width: `${railWidth}px` }}
        data-ld-part="sidebar"
        aria-label="企业微信主导航"
      >
        <div class="ld-wecom-rail-head">
          <img class="ld-wecom-rail-logo" src={WECOM_FAVICON_URL} alt="WeCom" />
          <span class="ld-wecom-rail-org">{orgName}</span>
        </div>

        <nav class="ld-wecom-rail-nav">
          <button
            type="button"
            class={`ld-wecom-rail-item${feed.state.feedKind === 'latest' && !feed.state.activeCategoryId ? ' is-active' : ''}`}
            onClick={() => navigateFeed('latest', null)}
          >
            <IconMessage size={16} />
            <span class="ld-wecom-rail-label">消息</span>
            {unreadTotal > 0 && <span class="ld-wecom-rail-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
          </button>
          <button
            type="button"
            class={`ld-wecom-rail-item${catDrawerOpen ? ' is-active' : ''}`}
            onClick={() => setCatDrawerOpen((v) => !v)}
          >
            <IconFolder size={16} />
            <span class="ld-wecom-rail-label">部门分组</span>
          </button>
          <button
            type="button"
            class={`ld-wecom-rail-item${feed.state.feedKind === 'top' ? ' is-active' : ''}`}
            onClick={() => navigateFeed('top', null)}
          >
            <IconFlame size={16} />
            <span class="ld-wecom-rail-label">热点议题</span>
          </button>
          <button
            type="button"
            class={`ld-wecom-rail-item${feed.state.feedKind === 'unread' ? ' is-active' : ''}`}
            onClick={() => navigateFeed('unread', null)}
          >
            <IconBell size={16} />
            <span class="ld-wecom-rail-label">未读会话</span>
          </button>
          <button
            type="button"
            class={`ld-wecom-rail-item${feed.state.feedKind === 'bookmarks' ? ' is-active' : ''}`}
            onClick={() => navigateFeed('bookmarks', null)}
          >
            <IconStar size={16} />
            <span class="ld-wecom-rail-label">收藏夹</span>
          </button>

          <div class="ld-wecom-rail-sep" />
          <button type="button" class="ld-wecom-rail-item" onClick={() => setSearchOpen(true)}>
            <IconDoc size={16} />
            <span class="ld-wecom-rail-label">文档</span>
          </button>
          <button type="button" class="ld-wecom-rail-item" onClick={() => setSitesOpen(true)}>
            <IconGrid size={16} />
            <span class="ld-wecom-rail-label">工作台</span>
          </button>
          <button type="button" class="ld-wecom-rail-item" onClick={() => setNotifOpen((v) => !v)}>
            <IconMail size={16} />
            <span class="ld-wecom-rail-label">邮件与通知</span>
          </button>
          <button type="button" class="ld-wecom-rail-item" onClick={() => navigateFeed('new', null)}>
            <IconCalendar size={16} />
            <span class="ld-wecom-rail-label">日程</span>
          </button>
          <button type="button" class="ld-wecom-rail-item" onClick={() => setCatDrawerOpen((v) => !v)}>
            <IconUsers size={16} />
            <span class="ld-wecom-rail-label">通讯录</span>
          </button>
        </nav>

        <div class="ld-wecom-rail-bottom">
          <button type="button" class="ld-wecom-rail-item" onClick={toggleThemeMode}>
            {resolvedTheme === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
            <span class="ld-wecom-rail-label">{resolvedTheme === 'dark' ? '浅色外观' : '深色外观'}</span>
          </button>
          <button type="button" class="ld-wecom-rail-item" onClick={() => setSettingsOpen(true)}>
            <IconSettings size={15} />
            <span class="ld-wecom-rail-label">设置</span>
          </button>
        </div>
      </aside>

      <div
        class="ld-wecom-resizer"
        title="拖拽调整导航栏宽度"
        onMouseDown={(e) => {
          e.preventDefault();
          startDrag('rail', e.clientX);
        }}
      />

      {/* ── Optional Category Drawer ──────────────────────────────────── */}
      {catDrawerOpen && (
        <aside class="ld-wecom-cat-drawer" aria-label="组织分组">
          <div class="ld-wecom-cat-head">群组分类</div>
          {categories
            .filter((c) => c.parent_category_id === null)
            .slice(0, 20)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                class={`ld-wecom-rail-item${categoryContext.parentCategory?.id === cat.id ? ' is-active' : ''}`}
                onClick={() => {
                  navigateFeed('category', cat.id);
                  setCatDrawerOpen(false);
                }}
              >
                <IconFolder size={14} />
                <span>{cat.name}</span>
              </button>
            ))}
        </aside>
      )}

      {/* ── Column 2: Resizable Session List ──────────────────────────── */}
      <section
        class="ld-wecom-list-col"
        style={{ width: `${listWidth}px` }}
        aria-label="会话列表"
      >
        <div class="ld-wecom-list-top">
          <div class="ld-wecom-search-row">
            <button
              type="button"
              class="ld-wecom-search-btn"
              data-ld-part="spotlight-trigger"
              onClick={() => setSearchOpen(true)}
            >
              <IconSearch size={13} />
              <span>搜索</span>
            </button>
            <button
              type="button"
              class="ld-wecom-mini-btn"
              title="发起新讨论"
              aria-label="发起新讨论"
              onClick={() => (user ? setComposerOpen(true) : pushToast('请先登录 LINUX DO 账号', 'warning'))}
            >
              <IconPlus size={14} />
            </button>
            <button
              type="button"
              class={`ld-wecom-mini-btn${disguise ? ' is-active' : ''}`}
              title="隐私伪装模式（工作群名 + 文字头像）"
              aria-label="切换隐私伪装模式"
              onClick={() => setThemePref('privacyDisguise', !disguise)}
            >
              <IconEyeOff size={14} />
            </button>
          </div>
          <div class="ld-wecom-chips">
            {(
              [
                ['latest', '全部'],
                ['unread', '未读'],
                ['new', '新增'],
                ['top', '重点'],
              ] as Array<[LdFeedKind, string]>
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                class={`ld-wecom-chip${feed.state.feedKind === kind && !feed.state.activeCategoryId ? ' is-active' : ''}`}
                onClick={() => navigateFeed(kind, null)}
              >
                {label}
              </button>
            ))}
          </div>
          {categoryContext.parentCategory && categoryContext.subcategories.length > 0 && (
            <div class="ld-wecom-chips" style={{ marginTop: '4px' }}>
              <button
                type="button"
                class={`ld-wecom-chip${!categoryContext.isSubcategory ? ' is-active' : ''}`}
                onClick={() => navigateFeed('category', categoryContext.parentCategory!.id)}
              >
                {categoryContext.parentCategory.name}·全部
              </button>
              {categoryContext.subcategories.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  class={`ld-wecom-chip${feed.state.activeCategoryId === sub.id ? ' is-active' : ''}`}
                  onClick={() => navigateFeed('category', sub.id)}
                >
                  {formatSubcategoryLabel(sub, categoryContext.parentCategory)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div class="ld-wecom-sessions ld-main-scroll" data-ld-scroller="">
          {visibleTopics.map((topic, idx) => {
            const isActive = activeTopic?.id === topic.id;
            const fakeName = DISGUISE_GROUPS[topic.id % DISGUISE_GROUPS.length];
            const color = AVATAR_COLORS[idx % AVATAR_COLORS.length];
            const watchHit =
              settings.watchHighlightEnabled &&
              matchesWatchKeywords(topic.title, settings.watchKeywords);

            return (
              <div
                key={topic.id}
                role="link"
                tabIndex={0}
                class={`ld-wecom-session${isActive ? ' is-active' : ''}`}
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
                {disguise || settings.hideAvatars || !topic.author?.avatar_template ? (
                  <span class="ld-wecom-avatar" style={{ backgroundColor: color }}>
                    {(disguise ? fakeName : topic.author?.username || '群').slice(0, 1).toUpperCase()}
                  </span>
                ) : (
                  <img
                    class="ld-wecom-avatar"
                    data-ld-part="avatar"
                    src={resolveAvatarUrl(topic.author.avatar_template, 64)}
                    alt={topic.author.username}
                  />
                )}
                <div class="ld-wecom-sess-body">
                  <div class="ld-wecom-sess-top">
                    <TopicUnreadDot topic={topic} compact />
                    <a
                      class="ld-wecom-sess-title"
                      data-ld-part="topic-title"
                      href={buildTopicUrl(topic.slug, topic.id)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openTopic(topic);
                      }}
                    >
                      {disguise ? `${fakeName} (${topic.posts_count})` : topic.title}
                    </a>
                    <span class="ld-wecom-sess-time">
                      {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                    </span>
                  </div>
                  <div class="ld-wecom-sess-sub">
                    {disguise
                      ? topic.title
                      : `${topic.author?.username || ''}：${Math.max(0, topic.posts_count - 1)} 条消息`}
                  </div>
                </div>
              </div>
            );
          })}

          {feed.hasMore && (
            <button
              type="button"
              class="ld-wecom-load-more"
              disabled={feed.loadingMore}
              onClick={() => void feed.loadMore()}
            >
              {feed.loadingMore ? '加载中…' : '加载更多会话'}
            </button>
          )}
        </div>
      </section>

      <div
        class="ld-wecom-resizer"
        title="拖拽调整会话列表宽度"
        onMouseDown={(e) => {
          e.preventDefault();
          startDrag('list', e.clientX);
        }}
      />

      {/* ── Column 3: Chat Detail Area ────────────────────────────────── */}
      <main
        class="ld-wecom-chat-col"
        data-ld-part="sheet-panel"
        data-ld-topic-owner={opUsername}
      >
        <header class="ld-wecom-chat-header" data-ld-part="topbar">
          <h1 class="ld-wecom-chat-title" data-ld-part="article-title">
            {reader.detail
              ? `${disguise ? DISGUISE_GROUPS[reader.detail.id % DISGUISE_GROUPS.length] : reader.detail.title} (${reader.detail.posts_count})`
              : orgName}
          </h1>
          <div class="ld-wecom-chat-tools">
            <button
              type="button"
              class={`ld-wecom-mini-btn${autoReader.state.status === 'running' ? ' is-active' : ''}`}
              data-ld-part="autoread-trigger"
              title="同步会话进度 (Alt+Shift+A)"
              aria-label="自动浏览"
              aria-pressed={autoReader.state.panelOpen}
              onClick={() => autoReader.setPanelOpen((v) => !v)}
            >
              <IconPlay size={13} />
            </button>
            <button
              type="button"
              class={`ld-wecom-mini-btn${focusReader ? ' is-active' : ''}`}
              title={focusReader ? '退出专注阅读 (Ctrl+Alt+R)' : '专注阅读模式 (Ctrl+Alt+R)'}
              aria-label="切换专注阅读模式"
              aria-pressed={focusReader}
              onClick={toggleFocusReader}
            >
              <IconBookOpen size={14} />
            </button>
            <button
              type="button"
              class={`ld-wecom-mini-btn${settings.spamFilterEnabled ? ' is-active' : ''}`}
              title="折叠冗余短消息"
              aria-label="折叠冗余短消息"
              onClick={() => updateSettings({ spamFilterEnabled: !settings.spamFilterEnabled })}
            >
              <IconShield size={14} />
            </button>
            <button
              type="button"
              class={`ld-wecom-mini-btn${settings.onlyOP ? ' is-active' : ''}`}
              title="仅看群主发言"
              onClick={() => updateSettings({ onlyOP: !settings.onlyOP })}
            >
              仅群主
            </button>
            <button
              type="button"
              class="ld-wecom-mini-btn"
              title="切换原始视图"
              aria-label="切换原始视图"
              onClick={disableTheme}
            >
              <IconRestore size={14} />
            </button>
          </div>
        </header>

        <div ref={chatScrollRef} class="ld-wecom-chat-body" data-ld-part="sheet-scroll">
          {!activeTopic && (
            <div class="ld-wecom-empty">
              <p>{orgName}</p>
            </div>
          )}

          {activeTopic && reader.loading && !reader.detail && (
            <div class="ld-wecom-empty">正在同步聊天记录…</div>
          )}

          {reader.detail && reader.leadingGap && (
            <PostGapBar
              gap={reader.leadingGap}
              isLeading
              loading={reader.loadingMore}
              onExpand={(g, edge) => void expandGap(g, edge)}
              onJumpFirst={() => void reader.jumpToFloor(1)}
            />
          )}

          {reader.detail &&
            reader.posts.map((post) => {
              const gapBefore = reader.gapsBeforePostId.get(post.id);
              const isOp = post.username === opUsername;
              const isMine = Boolean(user && post.username === user.username);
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
                  {isBanFolded ? (
                    <SpamFoldBar
                      username={post.username}
                      postNumber={post.post_number}
                      reason="已屏蔽成员"
                      preview="点击查看"
                      onExpand={() => setRevealedBanIds((prev) => new Set([...prev, post.id]))}
                    />
                  ) : isSpamFolded ? (
                    <SpamFoldBar
                      username={post.username}
                      postNumber={post.post_number}
                      reason={spam.reason}
                      preview={spam.preview}
                      onExpand={() => setExpandedSpamIds((prev) => new Set([...prev, post.id]))}
                    />
                  ) : (
                    <div
                      class={`ld-wecom-msg${isMine ? ' is-mine' : ''}`}
                      data-ld-part="post-block"
                      data-post-number={post.post_number}
                      data-post-username={post.username}
                    >
                  {!settings.hideAvatars && (
                    <img
                      class="ld-wecom-msg-avatar"
                      data-ld-part="avatar"
                      src={resolveAvatarUrl(post.avatar_template, 64)}
                      alt={post.username}
                    />
                  )}
                  <div class="ld-wecom-msg-col">
                    <div class="ld-wecom-msg-meta">
                      <UserCardPopover
                        username={post.username}
                        displayName={post.name || post.username}
                        avatarTemplate={post.avatar_template}
                        settings={settings}
                        onUpdateSettings={updateSettings}
                      />
                      {isOp && <span>[群主]</span>}
                      <span>#{post.post_number}</span>
                      <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                      <span>{formatRelativeTime(post.created_at)}</span>
                    </div>
                    <div
                      class="ld-wecom-bubble"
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
                </div>
                )}
                </Fragment>
              );
            })}

          {reader.detail && (
            <PostTailLoader
              trailingCount={reader.trailingCount}
              loading={reader.loadingMore}
              paused={reader.autoLoadPaused}
              onLoadMore={() => void reader.loadMore({ manual: true })}
              onLoadTail={() => void reader.loadTail()}
            />
          )}
        </div>

        {user && reader.detail?.can_create_post && (
          <div class="ld-wecom-composer" data-ld-part="reply-dock">
            <MarkdownComposer
              value={replyText}
              onChange={setReplyText}
              textareaRef={replyTextareaRef}
              topicId={reader.detail.id}
              sourceLabel="企业微信消息"
              placeholder="输入消息…"
              minHeight={64}
              onSubmitShortcut={() => void handleSendReply()}
              onToast={pushToast}
            />
            <div class="ld-wecom-composer-foot">
              <span class="ld-wecom-composer-hint">Ctrl + Enter 发送</span>
              <button
                type="button"
                class="ld-wecom-send-btn"
                disabled={replying || !replyText.trim()}
                onClick={() => void handleSendReply()}
              >
                {replying ? '发送中…' : '发送'}
              </button>
            </div>
          </div>
        )}
      </main>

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
        dialogTitle="发起新讨论"
        titlePlaceholder="输入讨论主题…"
        submitLabel="发布"
        onClose={() => setComposerOpen(false)}
        onCreated={(id) => {
          setComposerOpen(false);
          openTopic({ id });
          void feed.reload();
        }}
        onToast={pushToast}
      />

      {toasts.length > 0 && (
        <div class="ld-wecom-toast-stack">
          {toasts.map((t) => (
            <div key={t.id} class="ld-wecom-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
