import { Fragment } from 'preact';
import { useRef } from 'preact/hooks';
import type { LdFeedKind } from '../../../../shared/types/discourse';
import { formatRelativeTime, resolveAvatarUrl } from '../../../../shared/utils/format';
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
  { kind: 'latest', label: '全部消息' },
  { kind: 'top', label: '精华' },
  { kind: 'unread', label: '未读' },
  { kind: 'bookmarks', label: '收藏' },
];

export function ChatEmbeddedApp({ apiOrigin, hostFusion, variant, initialTopic, onExit }: HostMountOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const brand = variant === 'dingtalk' ? 'dingtalk' : 'feishu';

  const f = useHostForum({ rootRef, scrollRef, apiOrigin, initialTopic, onExit });

  return (
    <div
      ref={rootRef}
      id="ld-chat-embedded-root"
      data-ld-theme-root=""
      data-ld-topic-id={f.activeTopic?.id || ''}
      data-theme={f.hostTheme}
      data-brand={brand}
      class="ld-ec-root"
    >
      <header class="ld-ec-head" data-ld-part="topbar">
        {f.activeTopic && (
          <button type="button" class="ld-ec-btn" onClick={() => f.setActiveTopic(null)}>
            <IconBack size={14} />
          </button>
        )}
        <span class="ld-ec-title" data-ld-part={f.activeTopic ? 'article-title' : undefined}>
          {f.activeTopic
            ? f.reader.detail?.title || '同步消息中…'
            : hostFusion.chatGroupLabel || '研发周报同步群'}
        </span>
        <div class="ld-ec-head-right">
          {f.activeTopic && f.reader.detail && (
            <button
              type="button"
              class={`ld-ec-btn${f.readLaterIds.has(f.reader.detail.id) ? ' is-active' : ''}`}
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
              class={`ld-ec-btn${f.settings.onlyOP ? ' is-active' : ''}`}
              onClick={() => f.updateSettings({ onlyOP: !f.settings.onlyOP })}
            >
              仅群主
            </button>
          )}
          <button
            type="button"
            class="ld-ec-btn"
            data-ld-part="spotlight-trigger"
            title="搜索记录"
            onClick={() => f.setSearchOpen(true)}
          >
            <IconSearch size={14} />
          </button>
          <button
            type="button"
            class={`ld-ec-btn${f.autoReader.state.status === 'running' ? ' is-active' : ''}`}
            data-ld-part="autoread-trigger"
            aria-label="自动浏览"
            title="同步会话进度 (Alt+Shift+A)"
            onClick={() => f.autoReader.setPanelOpen((v) => !v)}
          >
            <IconPlay size={12} />
          </button>
          <button
            type="button"
            class="ld-ec-btn"
            title="刷新"
            onClick={() => (f.activeTopic ? f.reader.reload() : f.feed.reload())}
          >
            <IconRefresh size={14} />
          </button>
          <button type="button" class="ld-ec-btn" title="通知" onClick={() => f.setNotifOpen((v) => !v)}>
            <IconBell size={14} />
          </button>
          <button type="button" class="ld-ec-btn" title="设置" onClick={() => f.setSettingsOpen(true)}>
            <IconSettings size={14} />
          </button>
          <button
            type="button"
            class="ld-ec-btn"
            aria-label="返回原页面"
            title={`返回会话列表 (${hostFusion.bossKeyShortcut})`}
            onClick={onExit}
          >
            <IconClose size={14} />
          </button>
        </div>
      </header>

      {!f.activeTopic && (
        <div class="ld-ec-pill-bar">
          {FEEDS.map((item) => (
            <button
              key={item.kind}
              type="button"
              class={`ld-ec-btn${f.feed.state.feedKind === item.kind && !f.feed.state.activeCategoryId ? ' is-active' : ''}`}
              onClick={() => f.navigateFeed(item.kind, null)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {(f.cfPaused || f.sessionError) && (
        <div class="ld-ec-warn" role="status">
          <span>消息同步暂停：请前往上游完成会话校验（{f.sessionError || 'Cloudflare / 登录'}）。</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button type="button" class="ld-ec-btn" onClick={f.openCfVerify}>
              打开验证页
            </button>
            <button type="button" class="ld-ec-btn is-active" onClick={f.retrySession}>
              重试
            </button>
          </div>
        </div>
      )}

      <div
        ref={scrollRef}
        class="ld-ec-scroll ld-main-scroll"
        data-ld-part={f.activeTopic ? 'sheet-panel' : 'sheet-scroll'}
        data-ld-topic-owner={f.opUsername}
      >
        {!f.activeTopic ? (
          <>
            {f.visibleTopics.map((topic) => {
              const watchHit =
                f.settings.watchHighlightEnabled &&
                matchesWatchKeywords(topic.title, f.settings.watchKeywords);
              return (
                <div
                  key={topic.id}
                  role="link"
                  tabIndex={0}
                  class={`ld-ec-topic-card${f.readTopicIds.has(topic.id) ? ' is-read' : ''}`}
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
                  {!f.settings.hideAvatars &&
                    (topic.author?.avatar_template ? (
                      <img
                        class="ld-ec-ava"
                        data-ld-part="avatar"
                        src={resolveAvatarUrl(topic.author.avatar_template, 64)}
                        alt={topic.author.username}
                      />
                    ) : (
                      <span class="ld-ec-ava">
                        {(topic.author?.username || '群').slice(0, 1).toUpperCase()}
                      </span>
                    ))}
                  <div class="ld-ec-topic-main">
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      <TopicUnreadDot topic={topic} />
                      <a
                        class="ld-ec-topic-title"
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
                    </div>
                    <div class="ld-ec-topic-meta">
                      {topic.author?.name || topic.author?.username || '成员'} ·{' '}
                      {Math.max(0, topic.posts_count - 1)} 条讨论 ·{' '}
                      {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                    </div>
                  </div>
                </div>
              );
            })}

            {f.feed.hasMore && (
              <div style={{ textAlign: 'center' }}>
                <button
                  type="button"
                  class="ld-ec-btn is-active"
                  disabled={f.feed.loadingMore}
                  onClick={() => void f.feed.loadMore()}
                >
                  {f.feed.loadingMore ? '加载中…' : '查看更多话题消息'}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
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
              const isMine = Boolean(f.user && post.username === f.user.username);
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
                  {isBanFolded ? (
                    <SpamFoldBar
                      username={post.username}
                      postNumber={post.post_number}
                      reason="已屏蔽成员"
                      preview="点击展开消息"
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
                    <div
                      class={`ld-ec-msg${isMine ? ' is-mine' : ''}`}
                      data-ld-part="post-block"
                      data-post-number={post.post_number}
                      data-post-username={post.username}
                    >
                      {!f.settings.hideAvatars &&
                        (post.avatar_template ? (
                          <img
                            class="ld-ec-ava"
                            data-ld-part="avatar"
                            src={resolveAvatarUrl(post.avatar_template, 64)}
                            alt={post.username}
                          />
                        ) : (
                          <span class="ld-ec-ava">{post.username.slice(0, 1).toUpperCase()}</span>
                        ))}
                      <div class="ld-ec-msg-col">
                        <div class="ld-ec-msg-meta">
                          <UserCardPopover
                            username={post.username}
                            displayName={post.name || post.username}
                            avatarTemplate={post.avatar_template}
                            settings={f.settings}
                            onUpdateSettings={f.updateSettings}
                          />
                          {isOp && <span>[发起人]</span>}
                          <span>#{post.post_number}</span>
                          <PostReadDot read={post.read} loggedIn={Boolean(f.user)} />
                          <span>{formatRelativeTime(post.created_at)}</span>
                        </div>
                        <div
                          class="ld-ec-bubble"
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
                    </div>
                  )}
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

      {f.activeTopic && f.user && f.reader.detail?.can_create_post && (
        <div class="ld-ec-composer" data-ld-part="reply-dock">
          <MarkdownComposer
            value={f.replyText}
            onChange={f.setReplyText}
            textareaRef={replyTextareaRef}
            topicId={f.reader.detail.id}
            sourceLabel="群聊回复"
            placeholder="输入消息…"
            minHeight={56}
            onSubmitShortcut={() => void f.handleSendReply()}
            onToast={f.pushToast}
          />
          <div class="ld-ec-composer-foot">
            <span>Ctrl + Enter 发送</span>
            <button
              type="button"
              class="ld-ec-send"
              disabled={f.replying || !f.replyText.trim()}
              onClick={() => void f.handleSendReply()}
            >
              {f.replying ? '发送中…' : '发送'}
            </button>
          </div>
        </div>
      )}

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
        <div class="ld-ec-toast-stack">
          {f.toasts.map((t) => (
            <div key={t.id} class="ld-ec-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
