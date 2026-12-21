import { Fragment } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '@ld-shared/types/discourse';
import { useThemeShell } from '@ld-shared/hooks/useThemeShell';
import { svgToDataUrl, usePageDisguise } from '@ld-shared/runtime/favicon';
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
  IconGrid,
  IconHome,
  IconMoon,
  IconPlay,
  IconPlus,
  IconRestore,
  IconBookOpen,
  IconSearch,
  IconSettings,
  IconSun,
} from '@ld-shared/ui/DisguiseIcons';
import { buildTopicUrl } from '@ld-shared/router/routes';

const TENCENT_FAVICON = svgToDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="4" fill="#1E6FFF"/><path d="M5 7h14v2.5H5zm0 4h6v2.5H5zm8 0h6v2.5h-6zM5 15h6v2.5H5zm8 0h6v2.5h-6z" fill="#fff"/></svg>`
);
const OFFICE_FAVICON = svgToDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="3" fill="#217346"/><text x="12" y="17" text-anchor="middle" fill="#fff" font-family="Segoe UI,Arial" font-weight="700" font-size="14">X</text></svg>`
);

const SHEET_TABS: Array<{ kind: LdFeedKind; sheet: string; tip: string }> = [
  { kind: 'latest', sheet: 'Sheet1', tip: '最新数据' },
  { kind: 'top', sheet: 'Sheet2', tip: '热点汇总' },
  { kind: 'unread', sheet: 'Sheet3', tip: '待跟进' },
  { kind: 'new', sheet: 'Sheet4', tip: '新增记录' },
  { kind: 'bookmarks', sheet: 'Sheet5', tip: '收藏归档' },
];

export interface ExcelAppProps {
  onDisableOverride?: () => void;
}

export function App({ onDisableOverride }: ExcelAppProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [hoveredRow, setHoveredRow] = useState<{ idx: number; title: string } | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: string }>({
    row: 1,
    col: 'D',
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [expandedSpamIds, setExpandedSpamIds] = useState<Set<number>>(() => new Set());
  const [revealedBanIds, setRevealedBanIds] = useState<Set<number>>(() => new Set());

  const shell = useThemeShell({
    rootRef,
    scrollRef,
    disableDefaultDisguise: true,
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

  const excelSkin = getThemePref<string>('excelSkin', 'tencent');
  const excelTitle = getThemePref<string>('excelTitle', '工作簿1');
  const showRowIndex = getThemePref<boolean>('excelShowRowIndex', true);
  const metaLeading = getThemePref<boolean>('excelMetaLeading', true);
  const metaCol = getThemePref<boolean>('excelMetaCol', true);
  const boostAsAnnotation = getThemePref<boolean>('boostAsAnnotation', false);

  const activeTitle =
    excelSkin === 'office' ? `${excelTitle}.xlsx - Excel` : `${excelTitle} - 腾讯文档`;
  const activeFavicon = excelSkin === 'office' ? OFFICE_FAVICON : TENCENT_FAVICON;
  usePageDisguise(activeTitle, activeFavicon);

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
      id="ld-excel-root"
      data-ld-theme-root=""
      data-ld-topic-id={activeTopic?.id || ''}
      data-theme={resolvedTheme}
      data-skin={excelSkin}
      class="ld-excel-root"
    >
      {/* ── Authentic Tencent Docs / MS Excel Top Chrome ──────────────── */}
      <header class="ld-excel-chrome" data-ld-part="topbar">
        <div class="ld-excel-titlebar">
          <span class="ld-excel-app-badge" aria-hidden="true">
            {excelSkin === 'office' ? 'X' : '表'}
          </span>
          <button
            type="button"
            class="ld-excel-icon-btn"
            title="返回工作簿首页"
            onClick={() => navigateFeed('latest', null)}
          >
            <IconHome size={14} />
          </button>
          <span
            class="ld-excel-book-title"
            title="点击返回首页"
            onClick={() => navigateFeed('latest', null)}
          >
            {excelTitle}
            {excelSkin === 'office' ? '.xlsx' : ''}
          </span>
          <span class="ld-excel-saved-hint">已自动保存</span>

          <div class="ld-excel-tb-right">
            <button
              type="button"
              class="ld-excel-skin-btn"
              onClick={() => setThemePref('excelSkin', excelSkin === 'office' ? 'tencent' : 'office')}
            >
              {excelSkin === 'office' ? '腾讯文档' : 'Excel'}
            </button>
            <button
              type="button"
              class={`ld-excel-icon-btn${focusReader ? ' is-active' : ''}`}
              title={focusReader ? '退出专注阅读 (Ctrl+Alt+R)' : '专注阅读模式 (Ctrl+Alt+R)'}
              aria-label="切换专注阅读模式"
              aria-pressed={focusReader}
              onClick={toggleFocusReader}
            >
              <IconBookOpen size={14} />
            </button>
            <button
              type="button"
              class={`ld-excel-icon-btn${autoReader.state.status === 'running' ? ' is-active' : ''}`}
              data-ld-part="autoread-trigger"
              title="同步工作表进度 (Alt+Shift+A)"
              aria-label="自动浏览"
              aria-pressed={autoReader.state.panelOpen}
              onClick={() => autoReader.setPanelOpen((v) => !v)}
            >
              <IconPlay size={14} />
            </button>
            <button
              type="button"
              class="ld-excel-icon-btn"
              title="消息通知"
              aria-label="消息通知"
              onClick={() => setNotifOpen((v) => !v)}
            >
              <IconBell size={14} />
              {unreadTotal > 0 && <span class="ld-excel-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
            </button>
            <button
              type="button"
              class="ld-excel-icon-btn"
              title="切换明暗"
              aria-label="切换明暗"
              onClick={toggleThemeMode}
            >
              {resolvedTheme === 'dark' ? <IconSun size={14} /> : <IconMoon size={14} />}
            </button>
            <button
              type="button"
              class="ld-excel-icon-btn"
              title="选项设置"
              aria-label="选项设置"
              onClick={() => setSettingsOpen(true)}
            >
              <IconSettings size={14} />
            </button>
            <button
              type="button"
              class="ld-excel-icon-btn"
              title="切换原视图"
              aria-label="切换原视图"
              onClick={disableTheme}
            >
              <IconRestore size={14} />
            </button>
          </div>
        </div>

        {excelSkin === 'office' && (
          <div class="ld-excel-ribbon-tabs">
            <button type="button" class="ld-excel-rtab" onClick={() => setSettingsOpen(true)}>
              文件
            </button>
            <button type="button" class="ld-excel-rtab is-active">
              开始
            </button>
            <button type="button" class="ld-excel-rtab" onClick={() => setSearchOpen(true)}>
              查找
            </button>
            <button type="button" class="ld-excel-rtab" onClick={() => setSitesOpen(true)}>
              数据
            </button>
            <button type="button" class="ld-excel-rtab" onClick={() => feed.reload()}>
              刷新
            </button>
          </div>
        )}

        <div class="ld-excel-toolbar">
          <button
            type="button"
            class="ld-excel-tool"
            title="新增工作表记录"
            onClick={() => (user ? setComposerOpen(true) : pushToast('请先登录 LINUX DO 账号', 'warning'))}
          >
            <IconPlus size={12} />
            <span>新增行</span>
          </button>
          <button
            type="button"
            class="ld-excel-tool"
            data-ld-part="spotlight-trigger"
            onClick={() => setSearchOpen(true)}
          >
            <IconSearch size={13} />
            <span>查找</span>
          </button>
          <button type="button" class="ld-excel-tool" onClick={() => setSitesOpen(true)}>
            <IconGrid size={13} />
            <span>数据源</span>
          </button>
          <span class="ld-excel-vsep" />
          <button
            type="button"
            class={`ld-excel-tool${metaLeading ? ' is-active' : ''}`}
            onClick={() => setThemePref('excelMetaLeading', !metaLeading)}
          >
            数值前置
          </button>
          <button
            type="button"
            class={`ld-excel-tool${showRowIndex ? ' is-active' : ''}`}
            onClick={() => setThemePref('excelShowRowIndex', !showRowIndex)}
          >
            行号
          </button>
          <button
            type="button"
            class={`ld-excel-tool${metaCol ? ' is-active' : ''}`}
            onClick={() => setThemePref('excelMetaCol', !metaCol)}
          >
            分类列
          </button>
          <button
            type="button"
            class={`ld-excel-tool${boostAsAnnotation ? ' is-active' : ''}`}
            onClick={() => setThemePref('boostAsAnnotation', !boostAsAnnotation)}
          >
            批注样式
          </button>
          <span class="ld-excel-vsep" />
          <button
            type="button"
            class={`ld-excel-tool${settings.onlyOP ? ' is-active' : ''}`}
            title="仅筛选文档主作者"
            onClick={() => updateSettings({ onlyOP: !settings.onlyOP })}
          >
            筛选作者
          </button>
          <button
            type="button"
            class={`ld-excel-tool${settings.hidePostImages ? ' is-active' : ''}`}
            title="隐藏单元格图片"
            onClick={() => updateSettings({ hidePostImages: !settings.hidePostImages })}
          >
            纯文本
          </button>
          <button
            type="button"
            class={`ld-excel-tool${settings.spamFilterEnabled ? ' is-active' : ''}`}
            title="折叠冗余短行"
            onClick={() => updateSettings({ spamFilterEnabled: !settings.spamFilterEnabled })}
          >
            去噪筛选
          </button>
        </div>

        {/* Formula Bar: A1 + fx Breadcrumb */}
        <div class="ld-excel-formulabar">
          <div class="ld-excel-cell-ref">
            {activeTopic
              ? `B${reader.posts.length || 1}`
              : hoveredRow
                ? `${metaLeading ? 'D' : 'A'}${hoveredRow.idx}`
                : `${selectedCell.col}${selectedCell.row}`}
          </div>
          <div class="ld-excel-fx-badge">fx</div>
          <div class="ld-excel-fx-path">
            <button
              type="button"
              class="ld-excel-fx-link"
              onClick={() => navigateFeed('latest', null)}
            >
              {excelTitle}
            </button>
            {categoryContext.parentCategory && (
              <>
                <span>›</span>
                <button
                  type="button"
                  class="ld-excel-fx-link"
                  onClick={() => navigateFeed('category', categoryContext.parentCategory!.id)}
                >
                  {categoryContext.parentCategory.name}
                </button>
                {categoryContext.subcategories.length > 0 && (
                  <select
                    aria-label="细选分类等级"
                    style={{
                      fontSize: '11.5px',
                      height: '20px',
                      padding: '0 4px',
                      border: '1px solid var(--ex-border, #d0d7de)',
                      background: 'var(--ex-surface, #fff)',
                      color: 'inherit',
                      borderRadius: '2px',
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
              </>
            )}
            {activeTopic && reader.detail && (
              <>
                <span>›</span>
                <span>{reader.detail.title}</span>
              </>
            )}
            {!activeTopic && hoveredRow && (
              <>
                <span>›</span>
                <span>{hoveredRow.title}</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── Spreadsheet Grid Body ─────────────────────────────────────── */}
      <main
        ref={scrollRef}
        class="ld-excel-grid-scroll ld-main-scroll"
        data-ld-scroller=""
        data-ld-part="sheet-scroll"
      >
        {!activeTopic ? (
          <>
            <table class="ld-excel-table">
              <thead>
                <tr class="ld-excel-letters">
                  {showRowIndex && <th class="ld-excel-corner" />}
                  {metaLeading && (
                    <>
                      <th style={{ width: '74px' }}>A</th>
                      <th style={{ width: '68px' }}>B</th>
                      <th style={{ width: '60px' }}>C</th>
                    </>
                  )}
                  <th>{metaLeading ? 'D' : 'A'}</th>
                  {metaCol && <th style={{ width: '116px' }}>{metaLeading ? 'E' : 'B'}</th>}
                  {!metaLeading && (
                    <>
                      <th style={{ width: '60px' }}>{metaCol ? 'C' : 'B'}</th>
                      <th style={{ width: '68px' }}>{metaCol ? 'D' : 'C'}</th>
                      <th style={{ width: '74px' }}>{metaCol ? 'E' : 'D'}</th>
                    </>
                  )}
                </tr>
                <tr class="ld-excel-colnames">
                  {showRowIndex && <th class="ld-excel-rownum">#</th>}
                  {metaLeading && (
                    <>
                      <th>更新</th>
                      <th>计数</th>
                      <th>记录</th>
                    </>
                  )}
                  <th>条目名称</th>
                  {metaCol && <th>分组</th>}
                  {!metaLeading && (
                    <>
                      <th>记录</th>
                      <th>计数</th>
                      <th>更新</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {visibleTopics.map((topic, idx) => {
                  const isRead = readTopicIds.has(topic.id);
                  const cat = categoryMap.get(topic.category_id);
                  const watchHit =
                    settings.watchHighlightEnabled &&
                    matchesWatchKeywords(topic.title, settings.watchKeywords);
                  return (
                    <tr
                      key={topic.id}
                      class={`ld-excel-row${isRead ? ' is-read' : ''}${hoveredRow?.idx === idx + 1 ? ' is-selected' : ''}`}
                      data-ld-part="topic-row"
                      data-ld-author={topic.author?.username || ''}
                      data-ld-watch-hit={watchHit ? '1' : undefined}
                      onMouseEnter={() => {
                        setHoveredRow({ idx: idx + 1, title: topic.title });
                        prefetch.schedule(topic.id);
                      }}
                      onMouseLeave={() => prefetch.cancel()}
                      onClick={() => openTopic(topic)}
                    >
                      {showRowIndex && <td class="ld-excel-rownum">{idx + 1}</td>}
                      {metaLeading && (
                        <>
                          <td class="ld-excel-num-cell">
                            {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                          </td>
                          <td class="ld-excel-num-cell">{topic.views}</td>
                          <td class="ld-excel-num-cell">{Math.max(0, topic.posts_count - 1)}</td>
                        </>
                      )}
                      <td>
                        <TopicUnreadDot topic={topic} />
                        <a
                          class="ld-excel-title-link"
                          data-ld-part="topic-title"
                          href={buildTopicUrl(topic.slug, topic.id)}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openTopic(topic);
                          }}
                        >
                          {topic.pinned ? '[置顶] ' : ''}
                          {topic.title}
                        </a>
                      </td>
                      {metaCol && (
                        <td>
                          {cat && <span class="ld-excel-cat-pill">{cat.name}</span>}
                        </td>
                      )}
                      {!metaLeading && (
                        <>
                          <td class="ld-excel-num-cell">{Math.max(0, topic.posts_count - 1)}</td>
                          <td class="ld-excel-num-cell">{topic.views}</td>
                          <td class="ld-excel-num-cell">
                            {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
                {Array.from({ length: Math.max(0, 34 - visibleTopics.length) }, (_, i) => {
                  const rowNum = visibleTopics.length + i + 1;
                  const cols = [
                    ...(metaLeading ? ['A', 'B', 'C'] : []),
                    metaLeading ? 'D' : 'A',
                    ...(metaCol ? [metaLeading ? 'E' : 'B'] : []),
                    ...(!metaLeading ? (metaCol ? ['C', 'D', 'E'] : ['B', 'C', 'D']) : []),
                  ];
                  return (
                    <tr key={`empty-${rowNum}`} class="ld-excel-row ld-excel-empty-row">
                      {showRowIndex && <td class="ld-excel-rownum">{rowNum}</td>}
                      {cols.map((col) => {
                        const active = !hoveredRow && selectedCell.row === rowNum && selectedCell.col === col;
                        return (
                          <td
                            key={col}
                            class={active ? 'ld-excel-cell-selected' : undefined}
                            onClick={() => {
                              setHoveredRow(null);
                              setSelectedCell({ row: rowNum, col });
                            }}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {feed.hasMore && (
              <button
                type="button"
                class="ld-excel-load-more"
                disabled={feed.loadingMore}
                onClick={() => void feed.loadMore()}
              >
                {feed.loadingMore ? '加载中…' : '追加更多数据行'}
              </button>
            )}
          </>
        ) : (
          <section data-ld-part="sheet-panel" data-ld-topic-owner={opUsername}>
            <table class="ld-excel-table">
              <thead>
                <tr class="ld-excel-letters">
                  {showRowIndex && <th class="ld-excel-corner" />}
                  <th style={{ width: '170px' }}>A</th>
                  <th>B</th>
                </tr>
                <tr class="ld-excel-colnames">
                  {showRowIndex && <th class="ld-excel-rownum">#</th>}
                  <th>责任人</th>
                  <th>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span data-ld-part="article-title">
                        {reader.detail?.title || '加载中…'}
                      </span>
                      <button type="button" class="ld-excel-tool" onClick={closeTopic}>
                        <IconBack size={12} />
                        <span>返回工作表</span>
                      </button>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {reader.leadingGap && (
                  <tr>
                    <td colSpan={showRowIndex ? 3 : 2}>
                      <PostGapBar
                        gap={reader.leadingGap}
                        isLeading
                        loading={reader.loadingMore}
                        onExpand={(g, edge) => void expandGap(g, edge)}
                        onJumpFirst={() => void reader.jumpToFloor(1)}
                      />
                    </td>
                  </tr>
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
                        <tr>
                          <td colSpan={showRowIndex ? 3 : 2}>
                            <PostGapBar
                              gap={gapBefore}
                              loading={reader.loadingMore}
                              onExpand={(g, edge) => void expandGap(g, edge)}
                            />
                          </td>
                        </tr>
                      )}
                      <tr
                        data-ld-part="post-block"
                        data-post-number={post.post_number}
                        data-post-username={post.username}
                      >
                      {showRowIndex && <td class="ld-excel-rownum">{post.post_number}</td>}
                      <td class="ld-excel-user-cell">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                          <UserCardPopover
                            username={post.username}
                            displayName={post.name || post.username}
                            avatarTemplate={post.avatar_template}
                            settings={settings}
                            onUpdateSettings={updateSettings}
                          />
                          {isOp && <span class="ld-excel-op-tag">OP</span>}
                        </div>
                        <div class="ld-excel-user-sub">
                          @{post.username} · {formatRelativeTime(post.created_at)}
                        </div>
                      </td>
                      <td>
                        {isBanFolded ? (
                          <SpamFoldBar
                            username={post.username}
                            postNumber={post.post_number}
                            reason="已屏蔽用户"
                            preview="点击展开单元格"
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
                            <div
                              class="ld-excel-prose"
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
                            {boostAsAnnotation && post.boosts?.length > 0 && (
                              <div class="ld-excel-boost-note">
                                {post.boosts.map((b) => (
                                  <div key={String(b.id)}>
                                    <strong>@{b.user.username}:</strong>{' '}
                                    <span dangerouslySetInnerHTML={{ __html: b.cooked }} />
                                  </div>
                                ))}
                              </div>
                            )}
                            <PostActionBar
                              post={boostAsAnnotation ? { ...post, boosts: [] } : post}
                              capabilities={capabilities}
                              canInteract={Boolean(user)}
                              subtle
                              onPatch={reader.patchPost}
                              onReply={(p) => setReplyText((prev) => `${prev}@${p.username} `)}
                              onToast={pushToast}
                            />
                          </>
                        )}
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>

            <PostTailLoader
              trailingCount={reader.trailingCount}
              loading={reader.loadingMore}
              paused={reader.autoLoadPaused}
              onLoadMore={() => void reader.loadMore({ manual: true })}
              onLoadTail={() => void reader.loadTail()}
            />

            {user && reader.detail?.can_create_post && (
              <div class="ld-excel-reply-wrap" data-ld-part="reply-dock">
                <MarkdownComposer
                  value={replyText}
                  onChange={setReplyText}
                  textareaRef={replyTextareaRef}
                  topicId={reader.detail.id}
                  sourceLabel="表格追加记录"
                  placeholder="在表格末尾追加新记录…"
                  onSubmitShortcut={() => void handleSendReply()}
                  onToast={pushToast}
                />
                <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    class="ld-excel-tool is-active"
                    disabled={replying || !replyText.trim()}
                    onClick={() => void handleSendReply()}
                  >
                    {replying ? '写入中…' : '确认写入'}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* ── Authentic Bottom Sheet Tabs + Floor/Zoom Slider ───────────── */}
      <footer class="ld-excel-footer">
        {SHEET_TABS.map((t) => (
          <button
            key={t.kind}
            type="button"
            title={t.tip}
            class={`ld-excel-sheet-tab${!activeTopic && feed.state.feedKind === t.kind ? ' is-active' : ''}`}
            onClick={() => navigateFeed(t.kind, null)}
          >
            {t.sheet}
          </button>
        ))}

        <div class="ld-excel-status-right">
          <span>就绪</span>
          <span>
            {activeTopic && reader.detail
              ? `${reader.posts.length}/${reader.detail.highest_post_number}`
              : `计数: ${visibleTopics.length}`}
          </span>
          {activeTopic && reader.detail && (
            <input
              type="range"
              class="ld-excel-zoom-slider"
              title="拖动跳转行号"
              min={1}
              max={Math.max(1, reader.detail.highest_post_number)}
              value={reader.posts.length}
              onChange={(e) => void reader.jumpToFloor(Number((e.target as HTMLInputElement).value))}
            />
          )}
          <button
            type="button"
            class="ld-excel-tool"
            style={{ height: '20px', fontSize: '11px' }}
            onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            100%
          </button>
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
        dialogTitle="新增记录"
        titlePlaceholder="输入条目名称…"
        submitLabel="写入工作表"
        onClose={() => setComposerOpen(false)}
        onCreated={(id) => {
          setComposerOpen(false);
          openTopic({ id });
          void feed.reload();
        }}
        onToast={pushToast}
      />

      {toasts.length > 0 && (
        <div class="ld-excel-toast-stack">
          {toasts.map((t) => (
            <div key={t.id} class="ld-excel-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
