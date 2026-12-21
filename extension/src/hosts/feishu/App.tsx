import { Fragment } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '../../../../shared/types/discourse';
import { formatRelativeTime, resolveAvatarUrl } from '../../../../shared/utils/format';
import { formatSubcategoryLabel } from '../../../../shared/utils/categories';
import { classifySpamPost } from '../../../../shared/features/spam-filter';
import { isUserBlocked } from '../../../../shared/features/ban-and-mark';
import { matchesWatchKeywords } from '../../../../shared/features/keyword-highlight';
import { QuickSearch } from '../../../../shared/ui/QuickSearch';
import { SettingsPanel } from '../../../../shared/ui/SettingsPanel';
import { MarkdownComposer } from '../../../../shared/ui/MarkdownComposer';
import { TopicComposerModal } from '../../../../shared/ui/TopicComposerModal';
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
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSettings,
} from '../../../../shared/ui/DisguiseIcons';
import { rewriteCookedUrls, useHostForum } from '../common/useHostForum';
import type { HostMountOptions } from '../types';

const FEEDS: Array<{ kind: LdFeedKind; label: string }> = [
  { kind: 'latest', label: '最近访问' },
  { kind: 'top', label: '热门文档' },
  { kind: 'unread', label: '未读更新' },
  { kind: 'bookmarks', label: '我的收藏' },
];

export function FeishuEmbeddedApp({ apiOrigin, hostFusion, initialTopic, onExit }: HostMountOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  const f = useHostForum({ rootRef, scrollRef, apiOrigin, initialTopic, onExit });

  return (
    <div
      ref={rootRef}
      id="ld-feishu-embedded-root"
      data-ld-theme-root=""
      data-ld-topic-id={f.activeTopic?.id || ''}
      data-theme={f.hostTheme}
      class="ld-ef-root"
    >
      {/* ── Single-Row Compact Filter Strip (No Duplicate Topbar!) ─────── */}
      <div class="ld-ef-bar" data-ld-part="topbar">
        {f.activeTopic ? (
          <button type="button" class="ld-ef-icon-btn" onClick={() => f.setActiveTopic(null)}>
            <IconBack size={14} />
            <span>返回列表</span>
          </button>
        ) : (
          FEEDS.map((item) => (
            <button
              key={item.kind}
              type="button"
              class={`ld-ef-tab${f.feed.state.feedKind === item.kind && !f.feed.state.activeCategoryId ? ' is-active' : ''}`}
              onClick={() => f.navigateFeed(item.kind, null)}
            >
              {item.label}
            </button>
          ))
        )}

        {!f.activeTopic && f.categories.length > 0 && (
          <>
            <select
              class="ld-ef-cat-select"
              aria-label="知识库分类"
              value={f.categoryContext.parentCategory?.id ?? ''}
              onChange={(e) => {
                const v = Number((e.target as HTMLSelectElement).value);
                if (v > 0) f.navigateFeed('category', v);
                else f.navigateFeed('latest', null);
              }}
            >
              <option value="">全部知识库</option>
              {f.categories
                .filter((c) => c.parent_category_id === null)
                .slice(0, 18)
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
            </select>
            {f.categoryContext.parentCategory && f.categoryContext.subcategories.length > 0 && (
              <select
                class="ld-ef-cat-select"
                aria-label="细选分类等级"
                value={f.feed.state.activeCategoryId ?? f.categoryContext.parentCategory.id}
                onChange={(e) => {
                  const v = Number((e.target as HTMLSelectElement).value);
                  if (v > 0) f.navigateFeed('category', v);
                }}
              >
                <option value={f.categoryContext.parentCategory.id}>全部等级</option>
                {f.categoryContext.subcategories.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {formatSubcategoryLabel(sub, f.categoryContext.parentCategory)}
                  </option>
                ))}
              </select>
            )}
          </>
        )}

        <div class="ld-ef-bar-right">
          {f.user && (
            <button
              type="button"
              class="ld-ef-tab is-active"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              onClick={() => setComposerOpen(true)}
            >
              <IconPlus size={12} />
              <span>新建</span>
            </button>
          )}
          {f.activeTopic && f.reader.detail && (
            <button
              type="button"
              class={`ld-ef-tab${f.readLaterIds.has(f.reader.detail.id) ? ' is-active' : ''}`}
              onClick={() =>
                void f.toggleReadLater({
                  id: f.reader.detail!.id,
                  slug: f.reader.detail!.slug,
                  title: f.reader.detail!.title,
                  postsCount: f.reader.detail!.posts_count,
                })
              }
            >
              {f.readLaterIds.has(f.reader.detail.id) ? '已存稍后读' : '稍后阅读'}
            </button>
          )}
          {f.activeTopic && (
            <button
              type="button"
              class={`ld-ef-tab${f.settings.onlyOP ? ' is-active' : ''}`}
              onClick={() => f.updateSettings({ onlyOP: !f.settings.onlyOP })}
            >
              仅主作者
            </button>
          )}
          <button
            type="button"
            class={`ld-ef-icon-btn${f.autoReader.state.status === 'running' ? ' is-active' : ''}`}
            data-ld-part="autoread-trigger"
            aria-label="自动浏览"
            title="同步阅读节奏 (Alt+Shift+A)"
            onClick={() => f.autoReader.setPanelOpen((v) => !v)}
          >
            <IconPlay size={12} />
          </button>
          <button
            type="button"
            class="ld-ef-icon-btn"
            data-ld-part="spotlight-trigger"
            title="搜索"
            onClick={() => f.setSearchOpen(true)}
          >
            <IconSearch size={14} />
          </button>
          <button
            type="button"
            class="ld-ef-icon-btn"
            title="同步"
            onClick={() => (f.activeTopic ? f.reader.reload() : f.feed.reload())}
          >
            <IconRefresh size={14} />
          </button>
          <button
            type="button"
            class="ld-ef-icon-btn"
            title="通知"
            onClick={() => f.setNotifOpen((v) => !v)}
          >
            <IconBell size={14} />
          </button>
          <button
            type="button"
            class="ld-ef-icon-btn"
            title="偏好设置"
            onClick={() => f.setSettingsOpen(true)}
          >
            <IconSettings size={14} />
          </button>
          <button
            type="button"
            class="ld-ef-icon-btn"
            aria-label="返回原页面"
            title={`返回飞书页面 (${hostFusion.bossKeyShortcut})`}
            onClick={onExit}
          >
            <IconClose size={14} />
          </button>
        </div>
      </div>

      {(f.cfPaused || f.sessionError) && (
        <div class="ld-ef-warn" role="status">
          <span>同步已暂停：请先在上游站点完成会话校验（{f.sessionError || 'Cloudflare / 登录'}）。</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" class="ld-ef-icon-btn" onClick={f.openCfVerify}>
              打开过盾验证页
            </button>
            <button type="button" class="ld-ef-primary-btn" onClick={f.retrySession}>
              重试
            </button>
          </div>
        </div>
      )}

      <div ref={scrollRef} class="ld-ef-scroll ld-main-scroll" data-ld-part="sheet-scroll">
        {!f.activeTopic ? (
          <>
            <div class="ld-ef-table-head">
              <span>文档标题</span>
              <span>所有者</span>
              <span class="ld-ef-num">记录</span>
              <span class="ld-ef-num">阅读</span>
              <span class="ld-ef-num">最近修改</span>
            </div>

            {f.visibleTopics.map((topic) => {
              const isRead = f.readTopicIds.has(topic.id);
              const watchHit =
                f.settings.watchHighlightEnabled &&
                matchesWatchKeywords(topic.title, f.settings.watchKeywords);
              return (
                <div
                  key={topic.id}
                  role="link"
                  tabIndex={0}
                  class={`ld-ef-row${isRead ? ' is-read' : ''}`}
                  data-ld-part="topic-row"
                  data-ld-author={topic.author?.username || ''}
                  data-ld-watch-hit={watchHit ? '1' : undefined}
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
                  <div class="ld-ef-row-name">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" style={{ flexShrink: 0 }}>
                      <path
                        d="M2.5 2.5a1 1 0 0 1 1-1h12.865a5.24 5.24 0 0 1 3.631 1.447A4.848 4.848 0 0 1 21.5 6.441V21.5a1 1 0 0 1-1 1H7.635a5.24 5.24 0 0 1-3.63-1.447A4.849 4.849 0 0 1 2.5 17.559V2.5Z"
                        fill="#336DF4"
                      />
                      <path
                        d="M7 8.7a.7.7 0 0 1 .7-.7h8.6a.7.7 0 1 1 0 1.4H7.7a.7.7 0 0 1-.7-.7Zm0 3.4a.7.7 0 0 1 .7-.7h8.6a.7.7 0 1 1 0 1.4H7.7a.7.7 0 0 1-.7-.7Zm0 3.4a.7.7 0 0 1 .7-.7h4.6a.7.7 0 1 1 0 1.4H7.7a.7.7 0 0 1-.7-.7Z"
                        fill="#fff"
                      />
                    </svg>
                    <TopicUnreadDot topic={topic} />
                    <a
                      class="ld-ef-row-title"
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
                    {topic.tags.slice(0, 2).map((t) => (
                      <span key={t.name} class="ld-ef-tag">
                        {t.name}
                      </span>
                    ))}
                  </div>
                  <span class="ld-ef-cell ld-ef-owner-cell">
                    {!f.settings.hideAvatars &&
                      (topic.author?.avatar_template ? (
                        <img
                          class="ld-ef-owner-ava"
                          data-ld-part="avatar"
                          src={resolveAvatarUrl(topic.author.avatar_template, 48)}
                          alt={topic.author.username}
                        />
                      ) : (
                        <span class="ld-ef-owner-ava ld-ef-owner-ava-fb">
                          {(topic.author?.name || topic.author?.username || '?').slice(0, 1).toUpperCase()}
                        </span>
                      ))}
                    <span class="ld-ef-owner-name">
                      {topic.author?.name || topic.author?.username || '-'}
                    </span>
                  </span>
                  <span class="ld-ef-cell ld-ef-num">{Math.max(0, topic.posts_count - 1)}</span>
                  <span class="ld-ef-cell ld-ef-num">{topic.views}</span>
                  <span class="ld-ef-cell ld-ef-num">
                    {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                  </span>
                </div>
              );
            })}

            {f.feed.hasMore && (
              <div style={{ marginTop: '14px', textAlign: 'center' }}>
                <button
                  type="button"
                  class="ld-ef-icon-btn"
                  disabled={f.feed.loadingMore}
                  onClick={() => void f.feed.loadMore()}
                >
                  {f.feed.loadingMore ? '加载中…' : '加载更多文档'}
                </button>
              </div>
            )}
          </>
        ) : (
          <article class="ld-ef-doc" data-ld-part="sheet-panel" data-ld-topic-owner={f.opUsername}>
            <h1 class="ld-ef-doc-h1" data-ld-part="article-title">
              {f.reader.detail?.title || '正在打开文档…'}
            </h1>

            {f.reader.detail && (
              <div class="ld-ef-callout">
                <span>所有者：{f.opUsername}</span>
                <span>协作记录：{f.reader.detail.posts_count}</span>
                <span>阅读：{f.reader.detail.views}</span>
                <span>更新于：{formatRelativeTime(f.reader.detail.last_posted_at)}</span>
              </div>
            )}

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
                    class="ld-ef-post"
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
                        <div class="ld-ef-post-meta">
                          <UserCardPopover
                            username={post.username}
                            displayName={post.name || post.username}
                            avatarTemplate={post.avatar_template}
                            settings={f.settings}
                            onUpdateSettings={f.updateSettings}
                          />
                          <span>#{post.post_number}</span>
                          <PostReadDot read={post.read} loggedIn={Boolean(f.user)} />
                          {isOp && <span class="ld-ef-op-badge">所有者</span>}
                          <span>· {formatRelativeTime(post.created_at)}</span>
                        </div>
                        <div
                          class="ld-ef-prose"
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
                        <div class="ld-ef-post-foot">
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
                        </div>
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

            {f.user && f.reader.detail?.can_create_post && (
              <div class="ld-ef-reply" data-ld-part="reply-dock">
                <MarkdownComposer
                  value={f.replyText}
                  onChange={f.setReplyText}
                  textareaRef={replyTextareaRef}
                  topicId={f.reader.detail.id}
                  sourceLabel="云文档批注"
                  placeholder="添加批注…"
                  onSubmitShortcut={() => void f.handleSendReply()}
                  onToast={f.pushToast}
                />
                <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    class="ld-ef-primary-btn"
                    disabled={f.replying || !f.replyText.trim()}
                    onClick={() => void f.handleSendReply()}
                  >
                    {f.replying ? '提交中…' : '发布批注'}
                  </button>
                </div>
              </div>
            )}
          </article>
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

      <TopicComposerModal
        open={composerOpen}
        categories={f.categories}
        defaultCategoryId={f.feed.state.activeCategoryId}
        dialogTitle="新建云文档"
        titlePlaceholder="输入云文档标题…"
        submitLabel="保存文档"
        onClose={() => setComposerOpen(false)}
        onCreated={(id) => {
          setComposerOpen(false);
          f.openTopic({ id });
          void f.feed.reload();
        }}
        onToast={f.pushToast}
      />

      {f.toasts.length > 0 && (
        <div class="ld-ef-toast-stack">
          {f.toasts.map((t) => (
            <div key={t.id} class="ld-ef-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
