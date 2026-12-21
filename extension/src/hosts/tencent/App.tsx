import { Fragment } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '../../../../shared/types/discourse';
import { formatRelativeTime } from '../../../../shared/utils/format';
import { classifySpamPost } from '../../../../shared/features/spam-filter';
import { isUserBlocked } from '../../../../shared/features/ban-and-mark';
import { matchesWatchKeywords } from '../../../../shared/features/keyword-highlight';
import { QuickSearch } from '../../../../shared/ui/QuickSearch';
import { SettingsPanel } from '../../../../shared/ui/SettingsPanel';
import { MarkdownComposer } from '../../../../shared/ui/MarkdownComposer';
import { PollCard } from '../../../../shared/ui/PollCard';
import { UserCardPopover } from '../../../../shared/ui/UserCardPopover';
import { PostActionBar } from '../../../../shared/ui/PostActionBar';
import { NotificationPopover } from '../../../../shared/ui/NotificationPopover';
import { SpamFoldBar } from '../../../../shared/ui/SpamFoldBar';
import { PostGapBar, PostTailLoader } from '../../../../shared/ui/PostGapBar';
import { PostReadDot, TopicUnreadDot } from '../../../../shared/ui/UnreadDot';
import { AutoReadDock } from '../../../../shared/ui/AutoReadDock';
import {
  IconBack,
  IconBell,
  IconClose,
  IconPlay,
  IconRefresh,
  IconSearch,
  IconSettings,
} from '../../../../shared/ui/DisguiseIcons';
import { rewriteCookedUrls, useHostForum } from '../common/useHostForum';
import type { HostMountOptions } from '../types';

const FEEDS: Array<{ kind: LdFeedKind; label: string }> = [
  { kind: 'latest', label: '最新' },
  { kind: 'top', label: '热门' },
  { kind: 'unread', label: '未读' },
  { kind: 'bookmarks', label: '收藏' },
];

export function TencentEmbeddedApp({ apiOrigin, hostFusion, variant, initialTopic, onExit }: HostMountOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [hoveredRow, setHoveredRow] = useState<number>(1);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: 'A' | 'B' | 'C' | 'D' | 'E' }>({
    row: 1,
    col: 'D',
  });
  const mode = variant === 'doc' ? 'doc' : 'sheet';

  const f = useHostForum({ rootRef, scrollRef, apiOrigin, initialTopic, onExit });

  return (
    <div
      ref={rootRef}
      id="ld-tencent-embedded-root"
      data-ld-theme-root=""
      data-ld-topic-id={f.activeTopic?.id || ''}
      data-theme={f.hostTheme}
      data-mode={mode}
      class="ld-et-root"
    >
      {/* ── Compact Formula / Filter Strip (Zero Duplicate Topbar/Ribbon!) ── */}
      <div class="ld-et-fxbar" data-ld-part="topbar">
        <span class="ld-et-cell-ref">
          {mode === 'doc' ? '§' : f.activeTopic ? `B${f.reader.posts.length || 1}` : `${selectedCell.col}${selectedCell.row}`}
        </span>
        <span class="ld-et-fx">{mode === 'doc' ? '¶' : 'fx'}</span>
        <div class="ld-et-fx-tools">
          {f.activeTopic ? (
            <button type="button" class="ld-et-btn" onClick={() => f.setActiveTopic(null)}>
              <IconBack size={12} />
              <span>{mode === 'doc' ? '返回目录' : '返回工作表'}</span>
            </button>
          ) : (
            FEEDS.map((item) => (
              <button
                key={item.kind}
                type="button"
                class={`ld-et-btn${f.feed.state.feedKind === item.kind && !f.feed.state.activeCategoryId ? ' is-active' : ''}`}
                onClick={() => f.navigateFeed(item.kind, null)}
              >
                {item.label}
              </button>
            ))
          )}
          {f.activeTopic && f.reader.detail && (
            <button
              type="button"
              class={`ld-et-btn${f.readLaterIds.has(f.reader.detail.id) ? ' is-active' : ''}`}
              onClick={() =>
                void f.toggleReadLater({
                  id: f.reader.detail!.id,
                  slug: f.reader.detail!.slug,
                  title: f.reader.detail!.title,
                  postsCount: f.reader.detail!.posts_count,
                })
              }
            >
              {f.readLaterIds.has(f.reader.detail.id) ? '已存' : '稍后读'}
            </button>
          )}
          {f.activeTopic && (
            <button
              type="button"
              class={`ld-et-btn${f.settings.onlyOP ? ' is-active' : ''}`}
              onClick={() => f.updateSettings({ onlyOP: !f.settings.onlyOP })}
            >
              筛选作者
            </button>
          )}
        </div>

        <div class="ld-et-fx-right">
          <button
            type="button"
            class={`ld-et-btn${f.autoReader.state.status === 'running' ? ' is-active' : ''}`}
            data-ld-part="autoread-trigger"
            aria-label="自动浏览"
            title="同步工作表进度 (Alt+Shift+A)"
            onClick={() => f.autoReader.setPanelOpen((v) => !v)}
          >
            <IconPlay size={12} />
          </button>
          <button
            type="button"
            class="ld-et-btn"
            data-ld-part="spotlight-trigger"
            title="查找"
            onClick={() => f.setSearchOpen(true)}
          >
            <IconSearch size={12} />
          </button>
          <button
            type="button"
            class="ld-et-btn"
            title="刷新"
            onClick={() => (f.activeTopic ? f.reader.reload() : f.feed.reload())}
          >
            <IconRefresh size={12} />
          </button>
          <button type="button" class="ld-et-btn" title="通知" onClick={() => f.setNotifOpen((v) => !v)}>
            <IconBell size={12} />
          </button>
          <button
            type="button"
            class="ld-et-btn"
            title="设置"
            onClick={() => f.setSettingsOpen(true)}
          >
            <IconSettings size={12} />
          </button>
          <button
            type="button"
            class="ld-et-btn"
            aria-label="返回原页面"
            title={`恢复真实腾讯文档 (${hostFusion.bossKeyShortcut})`}
            onClick={onExit}
          >
            <IconClose size={13} />
          </button>
        </div>
      </div>

      {(f.cfPaused || f.sessionError) && (
        <div class="ld-et-warn" role="status">
          <span>数据同步暂停：请前往上游站点完成验证（{f.sessionError || 'Cloudflare / 登录'}）。</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button type="button" class="ld-et-btn" onClick={f.openCfVerify}>
              打开验证页
            </button>
            <button type="button" class="ld-et-btn is-active" onClick={f.retrySession}>
              重试
            </button>
          </div>
        </div>
      )}

      <div ref={scrollRef} class="ld-et-scroll ld-main-scroll" data-ld-part="sheet-scroll">
        {mode === 'doc' ? (
          /* ── Word / Tencent Doc Frameless A4 Paper Canvas ─────────────── */
          <div class="ld-et-paper" data-ld-part="sheet-panel" data-ld-topic-owner={f.opUsername}>
            {!f.activeTopic ? (
              <>
                <h1 class="ld-et-paper-h1">目录</h1>
                {f.visibleTopics.map((topic) => (
                  <div
                    key={topic.id}
                    role="link"
                    tabIndex={0}
                    class={`ld-et-doc-row${f.readTopicIds.has(topic.id) ? ' is-read' : ''}`}
                    data-ld-part="topic-row"
                    onClick={() => f.openTopic(topic)}
                    onMouseEnter={() => f.prefetch.schedule(topic.id)}
                    onMouseLeave={() => f.prefetch.cancel()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        f.openTopic(topic);
                      }
                    }}
                  >
                    <TopicUnreadDot topic={topic} />
                    <a
                      class="ld-et-title"
                      data-ld-part="topic-title"
                      href={`${apiOrigin}/t/${topic.slug || 'topic'}/${topic.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        f.openTopic(topic);
                      }}
                    >
                      {topic.title}
                    </a>
                    <span class="ld-et-num" style={{ flexShrink: 0, fontSize: '12px' }}>
                      {Math.max(0, topic.posts_count - 1)} · {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                    </span>
                  </div>
                ))}
              </>
            ) : (
              <>
                <h1 class="ld-et-paper-h1" data-ld-part="article-title">
                  {f.reader.detail?.title || '加载中…'}
                </h1>
                {f.reader.leadingGap && (
                  <PostGapBar
                    gap={f.reader.leadingGap}
                    isLeading
                    loading={f.reader.loadingMore}
                    onExpand={(g, edge) => void f.expandGap(g, edge)}
                    onJumpFirst={() => void f.reader.jumpToFloor(1)}
                  />
                )}
                {f.reader.posts.map((post) => {
                  const gapBefore = f.reader.gapsBeforePostId.get(post.id);
                  const isOp = post.username === f.opUsername;
                  if (f.settings.onlyOP && !isOp) return null;
                  const blocked = isUserBlocked(post.username, f.settings);
                  if (blocked && f.settings.banMode === 'remove') return null;
                  const spam = classifySpamPost(post.cooked, f.settings, post.post_number);
                  const isSpamFolded = spam.isSpam && !f.expandedSpamIds.has(post.id);
                  const isBanFolded = blocked && !f.revealedBanIds.has(post.id);
                  return (
                    <Fragment key={post.id}>
                      {gapBefore && (
                        <PostGapBar
                          gap={gapBefore}
                          loading={f.reader.loadingMore}
                          onExpand={(g, edge) => void f.expandGap(g, edge)}
                        />
                      )}
                      <div
                        class="ld-et-doc-para"
                        data-ld-part="post-block"
                        data-post-number={post.post_number}
                        data-post-username={post.username}
                      >
                        {isBanFolded ? (
                          <SpamFoldBar
                            username={post.username}
                            postNumber={post.post_number}
                            reason="已屏蔽"
                            preview="点击展开"
                            onExpand={() => f.setRevealedBanIds((prev) => new Set([...prev, post.id]))}
                          />
                        ) : isSpamFolded ? (
                          <SpamFoldBar
                            username={post.username}
                            postNumber={post.post_number}
                            reason={spam.reason}
                            preview={spam.preview}
                            onExpand={() => f.setExpandedSpamIds((prev) => new Set([...prev, post.id]))}
                          />
                        ) : (
                          <>
                            <div class="ld-et-doc-meta">
                              <UserCardPopover
                                username={post.username}
                                displayName={post.name || post.username}
                                avatarTemplate={post.avatar_template}
                                settings={f.settings}
                                onUpdateSettings={f.updateSettings}
                              />
                              <span>§{post.post_number}</span>
                              <PostReadDot read={post.read} loggedIn={Boolean(f.user)} />
                              {isOp && <span>[主笔]</span>}
                              <span>{formatRelativeTime(post.created_at)}</span>
                            </div>
                            <div
                              class="ld-et-prose"
                              data-ld-part="prose"
                              dangerouslySetInnerHTML={{ __html: rewriteCookedUrls(post.cooked, apiOrigin) }}
                            />
                            {f.settings.pollsEnabled &&
                              post.polls?.map((poll) => (
                                <PollCard
                                  key={poll.name}
                                  postId={post.id}
                                  poll={poll}
                                  initialVotes={post.polls_votes?.[poll.name]}
                                  rewriteHtml={(h) => rewriteCookedUrls(h, apiOrigin)}
                                  onToast={f.pushToast}
                                />
                              ))}
                            <PostActionBar
                              post={post}
                              capabilities={f.capabilities}
                              canInteract={Boolean(f.user)}
                              subtle
                              rewriteHtml={(h) => rewriteCookedUrls(h, apiOrigin)}
                              onPatch={f.reader.patchPost}
                              onReply={(p) => f.setReplyText((prev) => `${prev}@${p.username} `)}
                              onToast={f.pushToast}
                            />
                          </>
                        )}
                      </div>
                    </Fragment>
                  );
                })}
                <PostTailLoader
                  trailingCount={f.reader.trailingCount}
                  loading={f.reader.loadingMore}
                  paused={f.reader.autoLoadPaused}
                  onLoadMore={() => void f.reader.loadMore({ manual: true })}
                  onLoadTail={() => void f.reader.loadTail()}
                />
              </>
            )}
          </div>
        ) : !f.activeTopic ? (
          /* ── Excel / Tencent Sheet Frameless Grid (List View) ─────────── */
          <table class="ld-et-table">
            <thead>
              <tr class="ld-et-letters">
                <th class="ld-et-rownum" />
                <th style={{ width: '74px' }}>A</th>
                <th style={{ width: '66px' }}>B</th>
                <th style={{ width: '58px' }}>C</th>
                <th>D</th>
                <th style={{ width: '110px' }}>E</th>
              </tr>
              <tr class="ld-et-colnames">
                <th class="ld-et-rownum">#</th>
                <th>更新</th>
                <th>计数</th>
                <th>记录</th>
                <th>条目名称</th>
                <th>分组</th>
              </tr>
            </thead>
            <tbody>
              {f.visibleTopics.map((topic, idx) => {
                const cat = f.categoryMap.get(topic.category_id);
                const watchHit =
                  f.settings.watchHighlightEnabled &&
                  matchesWatchKeywords(topic.title, f.settings.watchKeywords);
                return (
                  <tr
                    key={topic.id}
                    class={`ld-et-row${f.readTopicIds.has(topic.id) ? ' is-read' : ''}`}
                    data-ld-part="topic-row"
                    data-ld-watch-hit={watchHit ? '1' : undefined}
                    onMouseEnter={() => {
                      setHoveredRow(idx + 1);
                      f.prefetch.schedule(topic.id);
                    }}
                    onMouseLeave={() => f.prefetch.cancel()}
                    onClick={() => f.openTopic(topic)}
                  >
                    <td class="ld-et-rownum">{idx + 1}</td>
                    <td class="ld-et-num">{formatRelativeTime(topic.bumped_at || topic.last_posted_at)}</td>
                    <td class="ld-et-num">{topic.views}</td>
                    <td class="ld-et-num">{Math.max(0, topic.posts_count - 1)}</td>
                    <td>
                      <TopicUnreadDot topic={topic} />
                      <a
                        class="ld-et-title"
                        data-ld-part="topic-title"
                        href={`${apiOrigin}/t/${topic.slug || 'topic'}/${topic.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          f.openTopic(topic);
                        }}
                      >
                        {topic.pinned ? '[置顶] ' : ''}
                        {topic.title}
                      </a>
                    </td>
                    <td>{cat && <span class="ld-et-pill">{cat.name}</span>}</td>
                  </tr>
                );
              })}
              {Array.from({ length: Math.max(0, 32 - f.visibleTopics.length) }, (_, i) => {
                const rowNum = f.visibleTopics.length + i + 1;
                return (
                  <tr key={`empty-${rowNum}`} class="ld-et-empty-row">
                    <td class="ld-et-rownum">{rowNum}</td>
                    {(['A', 'B', 'C', 'D', 'E'] as const).map((col) => {
                      const active = selectedCell.row === rowNum && selectedCell.col === col;
                      return (
                        <td
                          key={col}
                          class={active ? 'ld-et-cell-active' : undefined}
                          onClick={() => {
                            setHoveredRow(rowNum);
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
        ) : (
          /* ── Excel / Tencent Sheet Frameless Grid (Topic View) ────────── */
          <section data-ld-part="sheet-panel" data-ld-topic-owner={f.opUsername}>
            <table class="ld-et-table">
              <thead>
                <tr class="ld-et-letters">
                  <th class="ld-et-rownum" />
                  <th style={{ width: '164px' }}>A</th>
                  <th>B</th>
                </tr>
                <tr class="ld-et-colnames">
                  <th class="ld-et-rownum">#</th>
                  <th>责任人</th>
                  <th data-ld-part="article-title">{f.reader.detail?.title || '加载中…'}</th>
                </tr>
              </thead>
              <tbody>
                {f.reader.leadingGap && (
                  <tr>
                    <td colSpan={3}>
                      <PostGapBar
                        gap={f.reader.leadingGap}
                        isLeading
                        loading={f.reader.loadingMore}
                        onExpand={(g, edge) => void f.expandGap(g, edge)}
                        onJumpFirst={() => void f.reader.jumpToFloor(1)}
                      />
                    </td>
                  </tr>
                )}
                {f.reader.posts.map((post) => {
                  const gapBefore = f.reader.gapsBeforePostId.get(post.id);
                  const isOp = post.username === f.opUsername;
                  if (f.settings.onlyOP && !isOp) return null;
                  const blocked = isUserBlocked(post.username, f.settings);
                  if (blocked && f.settings.banMode === 'remove') return null;
                  const spam = classifySpamPost(post.cooked, f.settings, post.post_number);
                  const isSpamFolded = spam.isSpam && !f.expandedSpamIds.has(post.id);
                  const isBanFolded = blocked && !f.revealedBanIds.has(post.id);

                  return (
                    <Fragment key={post.id}>
                      {gapBefore && (
                        <tr>
                          <td colSpan={3}>
                            <PostGapBar
                              gap={gapBefore}
                              loading={f.reader.loadingMore}
                              onExpand={(g, edge) => void f.expandGap(g, edge)}
                            />
                          </td>
                        </tr>
                      )}
                      <tr
                        data-ld-part="post-block"
                        data-post-number={post.post_number}
                        data-post-username={post.username}
                      >
                        <td class="ld-et-rownum">{post.post_number}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <PostReadDot read={post.read} loggedIn={Boolean(f.user)} />
                            <UserCardPopover
                              username={post.username}
                              displayName={post.name || post.username}
                              avatarTemplate={post.avatar_template}
                              settings={f.settings}
                              onUpdateSettings={f.updateSettings}
                            />
                          </div>
                          <div style={{ fontSize: '11px', opacity: 0.65 }}>
                            {formatRelativeTime(post.created_at)}
                          </div>
                        </td>
                        <td>
                          {isBanFolded ? (
                            <SpamFoldBar
                              username={post.username}
                              postNumber={post.post_number}
                              reason="已屏蔽"
                              preview="点击展开"
                              onExpand={() => f.setRevealedBanIds((prev) => new Set([...prev, post.id]))}
                            />
                          ) : isSpamFolded ? (
                            <SpamFoldBar
                              username={post.username}
                              postNumber={post.post_number}
                              reason={spam.reason}
                              preview={spam.preview}
                              onExpand={() => f.setExpandedSpamIds((prev) => new Set([...prev, post.id]))}
                            />
                          ) : (
                            <>
                              <div
                                class="ld-et-prose"
                                data-ld-part="prose"
                                dangerouslySetInnerHTML={{ __html: rewriteCookedUrls(post.cooked, apiOrigin) }}
                              />
                              {f.settings.pollsEnabled &&
                                post.polls?.map((poll) => (
                                  <PollCard
                                    key={poll.name}
                                    postId={post.id}
                                    poll={poll}
                                    initialVotes={post.polls_votes?.[poll.name]}
                                    rewriteHtml={(h) => rewriteCookedUrls(h, apiOrigin)}
                                    onToast={f.pushToast}
                                  />
                                ))}
                              <PostActionBar
                                post={post}
                                capabilities={f.capabilities}
                                canInteract={Boolean(f.user)}
                                subtle
                                rewriteHtml={(h) => rewriteCookedUrls(h, apiOrigin)}
                                onPatch={f.reader.patchPost}
                                onReply={(p) => f.setReplyText((prev) => `${prev}@${p.username} `)}
                                onToast={f.pushToast}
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
              trailingCount={f.reader.trailingCount}
              loading={f.reader.loadingMore}
              paused={f.reader.autoLoadPaused}
              onLoadMore={() => void f.reader.loadMore({ manual: true })}
              onLoadTail={() => void f.reader.loadTail()}
            />
          </section>
        )}

        {f.activeTopic && f.user && f.reader.detail?.can_create_post && (
          <div class="ld-et-reply" data-ld-part="reply-dock">
            <MarkdownComposer
              value={f.replyText}
              onChange={f.setReplyText}
              textareaRef={replyTextareaRef}
              topicId={f.reader.detail.id}
              sourceLabel="表格批注"
              placeholder="追加新行记录…"
              minHeight={68}
              onSubmitShortcut={() => void f.handleSendReply()}
              onToast={f.pushToast}
            />
            <div style={{ marginTop: '6px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                class="ld-et-btn is-active"
                disabled={f.replying || !f.replyText.trim()}
                onClick={() => void f.handleSendReply()}
              >
                {f.replying ? '写入中…' : '追加记录'}
              </button>
            </div>
          </div>
        )}
      </div>

      <NotificationPopover
        open={f.notifOpen}
        onClose={() => f.setNotifOpen(false)}
        onOpenTopic={(id, slug, postNumber) => {
          f.setNotifOpen(false);
          f.openTopic({ id, slug, postNumber });
        }}
      />
      <QuickSearch
        open={f.searchOpen}
        categories={f.categories}
        loadedTopics={f.visibleTopics}
        sitePrefs={f.settings.siteLinks}
        onNavigateRoute={(href) => {
          const m = href.match(/\/t\/(?:[^/]+\/)?(\d+)/);
          if (m) {
            f.openTopic({ id: Number(m[1]) });
            return true;
          }
          window.open(href.startsWith('http') ? href : `${apiOrigin}${href}`, '_blank', 'noopener');
          return true;
        }}
        onClose={() => f.setSearchOpen(false)}
        onOpenTopic={(id) => f.openTopic({ id })}
        onSelectCategory={(id) => f.navigateFeed('category', id)}
      />
      {f.settingsOpen && (
        <SettingsPanel
          settings={f.settings}
          categories={f.categories}
          onChange={f.updateSettings}
          onReset={f.resetSettings}
          onClose={() => f.setSettingsOpen(false)}
          onDisable={onExit}
        />
      )}
      <AutoReadDock autoReader={f.autoReader} hasActiveTopic={Boolean(f.activeTopic)} />
      {f.toasts.length > 0 && (
        <div class="ld-et-toast-stack">
          {f.toasts.map((t) => (
            <div key={t.id} class="ld-et-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
