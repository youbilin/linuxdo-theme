import { Fragment } from 'preact';
import { useRef } from 'preact/hooks';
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
  { kind: 'latest', label: '全部归档' },
  { kind: 'top', label: '重点周报' },
  { kind: 'unread', label: '未读' },
  { kind: 'bookmarks', label: '已加星' },
];

export function MailEmbeddedApp({ apiOrigin, hostFusion, initialTopic, onExit }: HostMountOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const f = useHostForum({ rootRef, scrollRef, apiOrigin, initialTopic, onExit });

  return (
    <div
      ref={rootRef}
      id="ld-mail-embedded-root"
      data-ld-theme-root=""
      data-ld-topic-id={f.activeTopic?.id || ''}
      data-theme={f.hostTheme}
      class="ld-em-root"
    >
      <div class="ld-em-toolbar" data-ld-part="topbar">
        {f.activeTopic ? (
          <button type="button" class="ld-em-btn" onClick={() => f.setActiveTopic(null)}>
            <IconBack size={13} />
            <span>返回邮件列表</span>
          </button>
        ) : (
          FEEDS.map((item) => (
            <button
              key={item.kind}
              type="button"
              class={`ld-em-btn${f.feed.state.feedKind === item.kind && !f.feed.state.activeCategoryId ? ' is-active' : ''}`}
              onClick={() => f.navigateFeed(item.kind, null)}
            >
              {item.label}
            </button>
          ))
        )}

        <div class="ld-em-tb-right">
          {f.activeTopic && f.reader.detail && (
            <button
              type="button"
              class={`ld-em-btn${f.readLaterIds.has(f.reader.detail.id) ? ' is-active' : ''}`}
              onClick={() =>
                void f.toggleReadLater({
                  id: f.reader.detail!.id,
                  slug: f.reader.detail!.slug,
                  title: f.reader.detail!.title,
                  postsCount: f.reader.detail!.posts_count,
                })
              }
            >
              {f.readLaterIds.has(f.reader.detail.id) ? '已标稍后读' : '稍后阅读'}
            </button>
          )}
          {f.activeTopic && (
            <button
              type="button"
              class={`ld-em-btn${f.settings.onlyOP ? ' is-active' : ''}`}
              onClick={() => f.updateSettings({ onlyOP: !f.settings.onlyOP })}
            >
              仅发件人
            </button>
          )}
          <button
            type="button"
            class={`ld-em-btn${f.autoReader.state.status === 'running' ? ' is-active' : ''}`}
            data-ld-part="autoread-trigger"
            aria-label="自动浏览"
            title="同步收件进度 (Alt+Shift+A)"
            onClick={() => f.autoReader.setPanelOpen((v) => !v)}
          >
            <IconPlay size={12} />
          </button>
          <button
            type="button"
            class="ld-em-btn"
            data-ld-part="spotlight-trigger"
            title="搜索邮件"
            onClick={() => f.setSearchOpen(true)}
          >
            <IconSearch size={13} />
          </button>
          <button
            type="button"
            class="ld-em-btn"
            title="收取"
            onClick={() => (f.activeTopic ? f.reader.reload() : f.feed.reload())}
          >
            <IconRefresh size={13} />
          </button>
          <button type="button" class="ld-em-btn" title="提醒" onClick={() => f.setNotifOpen((v) => !v)}>
            <IconBell size={13} />
          </button>
          <button type="button" class="ld-em-btn" title="设置" onClick={() => f.setSettingsOpen(true)}>
            <IconSettings size={13} />
          </button>
          <button
            type="button"
            class="ld-em-btn"
            aria-label="返回原页面"
            title={`返回企业邮箱 (${hostFusion.bossKeyShortcut})`}
            onClick={onExit}
          >
            <IconClose size={13} />
          </button>
        </div>
      </div>

      {(f.cfPaused || f.sessionError) && (
        <div class="ld-em-warn" role="status">
          <span>收信同步暂停：请先完成上游会话校验（{f.sessionError || 'Cloudflare / 登录'}）。</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button type="button" class="ld-em-btn" onClick={f.openCfVerify}>
              打开验证页
            </button>
            <button type="button" class="ld-em-send" onClick={f.retrySession}>
              重试
            </button>
          </div>
        </div>
      )}

      <div ref={scrollRef} class="ld-em-scroll ld-main-scroll" data-ld-part="sheet-scroll">
        {!f.activeTopic ? (
          <>
            <div class="ld-em-list-head">
              <span />
              <span>发件人</span>
              <span>主题</span>
              <span class="ld-em-meta">往来</span>
              <span class="ld-em-meta">时间</span>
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
                  class={`ld-em-row${isRead ? ' is-read' : ''}`}
                  data-ld-part="topic-row"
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
                  <span style={{ display: 'inline-flex', justifyContent: 'center', alignItems: 'center' }}>
                    <TopicUnreadDot topic={topic} compact />
                  </span>
                  <span class="ld-em-sender">{topic.author?.name || topic.author?.username || '系统'}</span>
                  <a
                    class="ld-em-subj"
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
                  <span class="ld-em-meta">{topic.posts_count} 封</span>
                  <span class="ld-em-meta">
                    {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                  </span>
                </div>
              );
            })}

            {f.feed.hasMore && (
              <div style={{ padding: '14px', textAlign: 'center' }}>
                <button
                  type="button"
                  class="ld-em-btn is-active"
                  disabled={f.feed.loadingMore}
                  onClick={() => void f.feed.loadMore()}
                >
                  {f.feed.loadingMore ? '加载中…' : '加载更早邮件'}
                </button>
              </div>
            )}
          </>
        ) : (
          <div class="ld-em-reader" data-ld-part="sheet-panel" data-ld-topic-owner={f.opUsername}>
            <h1 class="ld-em-subj-h1" data-ld-part="article-title">
              {f.reader.detail?.title || '正在读取邮件…'}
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
                  <article
                    class="ld-em-letter"
                    data-ld-part="post-block"
                    data-post-number={post.post_number}
                    data-post-username={post.username}
                  >
                    {isBanFolded ? (
                      <div class="ld-em-letter-body">
                        <SpamFoldBar
                          username={post.username}
                          postNumber={post.post_number}
                          reason="已拒收发件人"
                          preview="点击展开邮件"
                          onExpand={() => f.setRevealedBanIds((prev) => new Set([...prev, post.id]))}
                        />
                      </div>
                    ) : isSpamFolded ? (
                      <div class="ld-em-letter-body">
                        <SpamFoldBar
                          username={post.username}
                          postNumber={post.post_number}
                          reason={spam.reason}
                          preview={spam.preview}
                          onExpand={() => f.setExpandedSpamIds((prev) => new Set([...prev, post.id]))}
                        />
                      </div>
                    ) : (
                      <>
                        <div class="ld-em-letter-head">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span>发件人：</span>
                            <UserCardPopover
                              username={post.username}
                              displayName={post.name || post.username}
                              avatarTemplate={post.avatar_template}
                              settings={f.settings}
                              onUpdateSettings={f.updateSettings}
                            />
                            <span>&lt;{post.username}@corp.internal&gt;</span>
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <PostReadDot read={post.read} loggedIn={Boolean(f.user)} />
                            <span>
                              #{post.post_number} · {formatRelativeTime(post.created_at)}
                            </span>
                          </span>
                        </div>
                        <div class="ld-em-letter-body">
                          <div
                            class="ld-em-prose"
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
                        </div>
                      </>
                    )}
                  </article>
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
              <div class="ld-em-reply" data-ld-part="reply-dock">
                <MarkdownComposer
                  value={f.replyText}
                  onChange={f.setReplyText}
                  textareaRef={replyTextareaRef}
                  topicId={f.reader.detail.id}
                  sourceLabel="邮件回复"
                  placeholder="快速回复此邮件往来…"
                  minHeight={72}
                  onSubmitShortcut={() => void f.handleSendReply()}
                  onToast={f.pushToast}
                />
                <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    class="ld-em-send"
                    disabled={f.replying || !f.replyText.trim()}
                    onClick={() => void f.handleSendReply()}
                  >
                    {f.replying ? '发送中…' : '回复邮件'}
                  </button>
                </div>
              </div>
            )}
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
        <div class="ld-em-toast-stack">
          {f.toasts.map((t) => (
            <div key={t.id} class="ld-em-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
