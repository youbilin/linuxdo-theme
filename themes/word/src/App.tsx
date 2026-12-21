import { Fragment } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { useThemeShell } from '@ld-shared/hooks/useThemeShell';
import { svgToDataUrl } from '@ld-shared/runtime/favicon';
import { formatRelativeTime } from '@ld-shared/utils/format';
import { formatSubcategoryLabel } from '@ld-shared/utils/categories';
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
  IconHome,
  IconMoon,
  IconPlay,
  IconPlus,
  IconPrint,
  IconRestore,
  IconSearch,
  IconBookOpen,
  IconSettings,
  IconSidebar,
  IconSun,
} from '@ld-shared/ui/DisguiseIcons';
import { buildTopicUrl } from '@ld-shared/router/routes';

const WORD_FAVICON_URL = svgToDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="3" fill="#185ABD"/><text x="12" y="17" text-anchor="middle" fill="#fff" font-family="Segoe UI,Arial" font-weight="700" font-size="14">W</text></svg>`
);

const RIBBON_TABS = ['文件', '开始', '插入', '绘图', '设计', '布局', '引用', '审阅', '视图'];

export interface WordAppProps {
  onDisableOverride?: () => void;
}

export function App({ onDisableOverride }: WordAppProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [activeTab, setActiveTab] = useState('开始');
  const [notifOpen, setNotifOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [expandedSpamIds, setExpandedSpamIds] = useState<Set<number>>(() => new Set());
  const [revealedBanIds, setRevealedBanIds] = useState<Set<number>>(() => new Set());

  const shell = useThemeShell({
    rootRef,
    scrollRef,
    customTitle: '项目需求评审文档.docx - Word',
    customFavicon: WORD_FAVICON_URL,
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

  const showNavPane = getThemePref<boolean>('showNavPane', false);
  const docSuffix = getThemePref<string>('docTitleSuffix', '.docx - Word');
  const docTitle = `${reader.detail?.title || '项目需求评审文档'}${docSuffix}`;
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
      id="ld-word-root"
      data-ld-theme-root=""
      data-ld-topic-id={activeTopic?.id || ''}
      data-theme={resolvedTheme}
      class="ld-word-root"
    >
      {/* ── Authentic Word Titlebar + Tabs + Grouped Ribbon ───────────── */}
      <header class="ld-word-shell" data-ld-part="topbar">
        <div class="ld-word-titlebar">
          <div class="ld-word-tb-left">
            <span class="ld-word-mark" aria-hidden="true">W</span>
            <button
              type="button"
              class="ld-word-qa-btn"
              title="返回文档目录"
              onClick={() => navigateFeed('latest', null)}
            >
              <IconHome size={13} />
            </button>
            <button type="button" class="ld-word-qa-btn" title="后退" onClick={() => history.back()}>
              <IconBack size={13} />
            </button>
            <span class="ld-word-autosave">
              <span>自动保存</span>
              <span class="ld-word-pill-sw" aria-hidden="true" />
            </span>
          </div>

          <div class="ld-word-tb-center">
            <span class="ld-word-doc-title">{docTitle}</span>
          </div>

          <div class="ld-word-tb-right">
            <button
              type="button"
              class={`ld-word-tb-btn${focusReader ? ' is-active' : ''}`}
              title={focusReader ? '退出阅读视图 (Ctrl+Alt+R)' : '阅读视图 (Ctrl+Alt+R)'}
              aria-label="切换阅读视图"
              aria-pressed={focusReader}
              onClick={toggleFocusReader}
            >
              <IconBookOpen size={14} />
            </button>
            <button
              type="button"
              class={`ld-word-tb-btn${autoReader.state.status === 'running' ? ' is-active' : ''}`}
              data-ld-part="autoread-trigger"
              title="同步阅读进度 (Alt+Shift+A)"
              aria-label="自动浏览"
              aria-pressed={autoReader.state.panelOpen}
              onClick={() => autoReader.setPanelOpen((v) => !v)}
            >
              <IconPlay size={14} />
            </button>
            <button
              type="button"
              class="ld-word-tb-btn"
              title="通知"
              aria-label="通知"
              onClick={() => setNotifOpen((v) => !v)}
            >
              <IconBell size={14} />
              {unreadTotal > 0 && <span class="ld-word-tb-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
            </button>
            <button
              type="button"
              class="ld-word-tb-btn"
              title="切换深色/浅色主题"
              aria-label="切换明暗主题"
              onClick={toggleThemeMode}
            >
              {resolvedTheme === 'dark' ? <IconSun size={14} /> : <IconMoon size={14} />}
            </button>
            <button
              type="button"
              class="ld-word-tb-btn"
              title="Word 选项"
              aria-label="Word 选项"
              onClick={() => setSettingsOpen(true)}
            >
              <IconSettings size={14} />
            </button>
            <button
              type="button"
              class="ld-word-tb-btn"
              title="临时切换原视图"
              aria-label="临时切换原视图"
              onClick={disableTheme}
            >
              <IconRestore size={14} />
            </button>
          </div>
        </div>

        <nav class="ld-word-tabs" aria-label="Word 功能区选项卡">
          {RIBBON_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              class={`ld-word-tab${tab === '文件' ? ' is-file' : ''}${activeTab === tab ? ' is-active' : ''}`}
              onClick={() => {
                if (tab === '文件') setSettingsOpen(true);
                else setActiveTab(tab);
              }}
            >
              {tab}
            </button>
          ))}
        </nav>

        <div class="ld-word-ribbon">
          <div class="ld-word-group">
            <div class="ld-word-group-row">
              <button
                type="button"
                class="ld-word-cmd is-wide"
                title="新建文档"
                onClick={() => (user ? setComposerOpen(true) : pushToast('请先登录 LINUX DO 账号', 'warning'))}
              >
                <IconPlus size={15} />
                <span>新建</span>
              </button>
              <button
                type="button"
                class="ld-word-cmd is-wide"
                title="复制当前文档链接"
                onClick={() => {
                  void navigator.clipboard?.writeText(location.href);
                  pushToast('已复制文档链接');
                }}
              >
                <span class="ld-word-glyph">📋</span>
                <span>复制</span>
              </button>
              <button
                type="button"
                class={`ld-word-cmd is-wide${showNavPane ? ' is-active' : ''}`}
                onClick={() => setThemePref('showNavPane', !showNavPane)}
              >
                <IconSidebar size={16} />
                <span>导航窗格</span>
              </button>
            </div>
            <div class="ld-word-group-caption">剪贴板与窗格</div>
          </div>

          <div class="ld-word-group">
            <div class="ld-word-group-row">
              <button
                type="button"
                class={`ld-word-cmd is-wide${!activeTopic && feed.state.feedKind === 'latest' ? ' is-active' : ''}`}
                onClick={() => navigateFeed('latest', null)}
              >
                <span class="ld-word-glyph">¶</span>
                <span>正文</span>
              </button>
              <button
                type="button"
                class={`ld-word-cmd is-wide${!activeTopic && feed.state.feedKind === 'unread' ? ' is-active' : ''}`}
                onClick={() => navigateFeed('unread', null)}
              >
                <span class="ld-word-glyph">Δ</span>
                <span>修订</span>
              </button>
              <button
                type="button"
                class={`ld-word-cmd is-wide${!activeTopic && feed.state.feedKind === 'top' ? ' is-active' : ''}`}
                onClick={() => navigateFeed('top', null)}
              >
                <span class="ld-word-glyph">★</span>
                <span>重点</span>
              </button>
              <button
                type="button"
                class={`ld-word-cmd is-wide${!activeTopic && feed.state.feedKind === 'bookmarks' ? ' is-active' : ''}`}
                onClick={() => navigateFeed('bookmarks', null)}
              >
                <span class="ld-word-glyph">§</span>
                <span>书签</span>
              </button>
            </div>
            <div class="ld-word-group-caption">文档样式</div>
          </div>

          <div class="ld-word-group">
            <div class="ld-word-group-row">
              <select class="ld-word-select" aria-label="字体" defaultValue="等线">
                <option value="等线">等线 (正文)</option>
                <option value="微软雅黑">微软雅黑</option>
                <option value="宋体">宋体</option>
              </select>
              <select
                class="ld-word-select"
                aria-label="字号"
                value={String(settings.fontSizeOffset)}
                onChange={(e) =>
                  updateSettings({ fontSizeOffset: Number((e.target as HTMLSelectElement).value) })
                }
              >
                <option value="-2">五号</option>
                <option value="0">小四</option>
                <option value="2">四号</option>
                <option value="4">三号</option>
              </select>
              <button
                type="button"
                class={`ld-word-cmd${settings.onlyOP ? ' is-active' : ''}`}
                title="仅显示文档原作者段落"
                onClick={() => updateSettings({ onlyOP: !settings.onlyOP })}
              >
                <span class="ld-word-glyph">B</span>
              </button>
              <button
                type="button"
                class={`ld-word-cmd${settings.hidePostImages ? ' is-active' : ''}`}
                title="纯文本模式（折叠图片）"
                onClick={() => updateSettings({ hidePostImages: !settings.hidePostImages })}
              >
                <span class="ld-word-glyph" style={{ fontStyle: 'italic' }}>I</span>
              </button>
              <button
                type="button"
                class={`ld-word-cmd${settings.spamFilterEnabled ? ' is-active' : ''}`}
                title="折叠简短批注"
                onClick={() => updateSettings({ spamFilterEnabled: !settings.spamFilterEnabled })}
              >
                <span class="ld-word-glyph" style={{ textDecoration: 'underline' }}>U</span>
              </button>
            </div>
            <div class="ld-word-group-caption">字体与段落</div>
          </div>

          <div class="ld-word-group">
            <div class="ld-word-group-row">
              <button
                type="button"
                class="ld-word-cmd is-wide"
                data-ld-part="spotlight-trigger"
                onClick={() => setSearchOpen(true)}
              >
                <IconSearch size={15} />
                <span>查找</span>
              </button>
              <button type="button" class="ld-word-cmd is-wide" onClick={() => setSitesOpen(true)}>
                <span class="ld-word-glyph">§</span>
                <span>参考链接</span>
              </button>
              <button type="button" class="ld-word-cmd is-wide" onClick={() => window.print()}>
                <IconPrint size={15} />
                <span>打印</span>
              </button>
            </div>
            <div class="ld-word-group-caption">编辑与输出</div>
          </div>
        </div>
      </header>

      {/* ── Workspace: Nav Pane + Gray Canvas + 980px White Paper ─────── */}
      <div class="ld-word-workspace">
        {showNavPane && (
          <aside class="ld-word-navpane" data-ld-part="sidebar" aria-label="Word 章节导航窗格">
            <h2 class="ld-word-nav-title">导航</h2>
            <div class="ld-word-nav-sec">1. 文档视图</div>
            {(
              [
                ['latest', '1.1 最新文档'],
                ['unread', '1.2 未读修订'],
                ['new', '1.3 新建草案'],
                ['top', '1.4 重点归档'],
                ['bookmarks', '1.5 书签集合'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                class={`ld-word-nav-item${!activeTopic && feed.state.feedKind === k && !feed.state.activeCategoryId ? ' is-active' : ''}`}
                onClick={() => navigateFeed(k, null)}
              >
                {label}
              </button>
            ))}

            <div class="ld-word-nav-sec">2. 章节目录</div>
            {categories
              .filter((c) => c.parent_category_id === null)
              .slice(0, 18)
              .map((cat, idx) => (
                <button
                  key={cat.id}
                  type="button"
                  class={`ld-word-nav-item${!activeTopic && categoryContext.parentCategory?.id === cat.id ? ' is-active' : ''}`}
                  onClick={() => navigateFeed('category', cat.id)}
                >
                  2.{idx + 1} {cat.name}
                </button>
              ))}
          </aside>
        )}

        <main
          ref={scrollRef}
          class="ld-word-canvas ld-main-scroll"
          data-ld-scroller=""
          data-ld-part="sheet-scroll"
        >
          {!activeTopic ? (
            <div class="ld-word-paper">
              <div class="ld-word-list-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <strong>
                    {categoryContext.parentCategory ? categoryContext.parentCategory.name : '目录'}
                  </strong>
                  {categoryContext.parentCategory && categoryContext.subcategories.length > 0 && (
                    <select
                      aria-label="细选分类等级"
                      style={{
                        fontSize: '12px',
                        padding: '2px 6px',
                        borderRadius: '3px',
                        border: '1px solid var(--wd-border, #d1d5db)',
                        background: 'var(--wd-paper, #fff)',
                        color: 'inherit',
                      }}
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
                <span class="ld-word-row-stats">{visibleTopics.length} 节</span>
              </div>

              {feed.loading && visibleTopics.length === 0 && (
                <p class="ld-word-row-stats">正在加载文档目录…</p>
              )}

              {visibleTopics.map((topic) => {
                const watchHit =
                  settings.watchHighlightEnabled &&
                  matchesWatchKeywords(topic.title, settings.watchKeywords);
                return (
                  <div
                    key={topic.id}
                    role="link"
                    tabIndex={0}
                    class="ld-word-list-row"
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
                    <TopicUnreadDot topic={topic} />
                    <a
                      class="ld-word-row-title"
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
                    <span class="ld-word-row-stats">
                      {Math.max(0, topic.posts_count - 1)} · {topic.views} ·{' '}
                      {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                    </span>
                  </div>
                );
              })}

              {feed.hasMore && (
                <button
                  type="button"
                  class="ld-word-load-more"
                  disabled={feed.loadingMore}
                  onClick={() => void feed.loadMore()}
                >
                  {feed.loadingMore ? '加载中…' : '加载后续章节'}
                </button>
              )}
            </div>
          ) : (
            <section
              class="ld-word-paper"
              data-ld-part="sheet-panel"
              data-ld-topic-owner={opUsername}
            >
              <div class="ld-word-list-header">
                <button type="button" class="ld-word-cmd" onClick={closeTopic}>
                  <IconBack size={13} />
                  <span>返回目录</span>
                </button>
                <span class="ld-word-row-stats">
                  {reader.detail ? `共 ${reader.detail.posts_count} 段落` : '加载中…'}
                </span>
              </div>

              {reader.detail && (
                <>
                  <h1 class="ld-word-h1" data-ld-part="article-title">
                    {reader.detail.title}
                  </h1>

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
                          class="ld-word-para"
                          data-ld-part="post-block"
                          data-post-number={post.post_number}
                          data-post-username={post.username}
                        >
                        {isBanFolded ? (
                          <SpamFoldBar
                            username={post.username}
                            postNumber={post.post_number}
                            reason="已屏蔽用户"
                            preview="点击展开段落"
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
                            <div class="ld-word-para-meta">
                              <UserCardPopover
                                username={post.username}
                                displayName={post.name || post.username}
                                avatarTemplate={post.avatar_template}
                                settings={settings}
                                onUpdateSettings={updateSettings}
                              />
                              <span>§{post.post_number}</span>
                              <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                              {isOp && <span>[主笔]</span>}
                              <span>{formatRelativeTime(post.created_at)}</span>
                            </div>
                            <div
                              class="ld-word-prose"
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
                            <div class="ld-word-para-foot">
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
                    <div class="ld-word-reply-box" data-ld-part="reply-dock">
                      <MarkdownComposer
                        value={replyText}
                        onChange={setReplyText}
                        textareaRef={replyTextareaRef}
                        topicId={reader.detail.id}
                        sourceLabel="Word 文档批注"
                        placeholder="在文档末尾继续撰写…"
                        onSubmitShortcut={() => void handleSendReply()}
                        onToast={pushToast}
                      />
                      <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          class="ld-word-load-more"
                          style={{ margin: 0 }}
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
            </section>
          )}
        </main>
      </div>

      {/* ── Authentic 24px Word Bottom Status Bar ─────────────────────── */}
      <footer class="ld-word-statusbar">
        <span>
          {activeTopic && reader.detail
            ? `第 ${reader.posts.length} 段，共 ${reader.detail.highest_post_number} 段`
            : `第 1 页，共 ${Math.max(1, Math.ceil(visibleTopics.length / 20))} 页`}
        </span>
        <span>中文(中国)</span>
        <button
          type="button"
          class="ld-word-sb-btn"
          onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          回到页首
        </button>

        <div class="ld-word-sb-right">
          {activeTopic && reader.detail && (
            <>
              <span>定位</span>
              <input
                type="range"
                class="ld-word-zoom-slider"
                min={1}
                max={Math.max(1, reader.detail.highest_post_number)}
                value={reader.posts.length}
                onChange={(e) => void reader.jumpToFloor(Number((e.target as HTMLInputElement).value))}
              />
            </>
          )}
          <span>100%</span>
        </div>
      </footer>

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
        dialogTitle="新建文档"
        titlePlaceholder="输入文档标题…"
        submitLabel="保存文档"
        onClose={() => setComposerOpen(false)}
        onCreated={(id) => {
          setComposerOpen(false);
          openTopic({ id });
          void feed.reload();
        }}
        onToast={pushToast}
      />

      {toasts.length > 0 && (
        <div class="ld-word-toast-stack">
          {toasts.map((t) => (
            <div key={t.id} class="ld-word-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
