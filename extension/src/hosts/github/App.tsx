import { Fragment } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LdCategory, LdFeedKind, LdTopicDetail, LdTopicListItem } from '../../../../shared/types/discourse';
import type { PostStreamGap } from '../../../../shared/utils/post-stream';
import {
  apiCreateReply,
  fetchSiteCategories,
} from '../../../../shared/services/discourse-api';
import {
  isCfChallengeActive,
  subscribeCfChallenge,
} from '../../../../shared/services/http';
import { filterTopicList } from '../../../../shared/services/filters';
import { loadReadMap, markTopicRead } from '../../../../shared/services/storage';
import { useFeedController } from '../../../../shared/hooks/useFeedController';
import { useSettings } from '../../../../shared/hooks/useSettings';
import { useSiteCapabilities } from '../../../../shared/hooks/useSiteCapabilities';
import { useToasts } from '../../../../shared/hooks/useToasts';
import { useTopicPrefetch } from '../../../../shared/hooks/useTopicPrefetch';
import { useTopicReader } from '../../../../shared/hooks/useTopicReader';
import { useFeatureHost } from '../../../../shared/features/host';
import { classifySpamPost } from '../../../../shared/features/spam-filter';
import { isUserBlocked } from '../../../../shared/features/ban-and-mark';
import { matchesWatchKeywords } from '../../../../shared/features/keyword-highlight';
import { enhanceDiscourseProse } from '../../../../shared/utils/rich-render';
import { formatRelativeTime, resolveAvatarUrl } from '../../../../shared/utils/format';
import { QuickSearch } from '../../../../shared/ui/QuickSearch';
import { SettingsPanel } from '../../../../shared/ui/SettingsPanel';
import { MarkdownComposer } from '../../../../shared/ui/MarkdownComposer';
import { PollCard } from '../../../../shared/ui/PollCard';
import { UserCardPopover } from '../../../../shared/ui/UserCardPopover';
import { PostActionBar } from '../../../../shared/ui/PostActionBar';
import { NotificationPopover } from '../../../../shared/ui/NotificationPopover';
import { SpamFoldBar } from '../../../../shared/ui/SpamFoldBar';
import { PostGapBar, PostTailLoader } from '../../../../shared/ui/PostGapBar';
import {
  IconBack,
  IconBell,
  IconRefresh,
  IconSearch,
  IconSettings,
} from '../../../../shared/ui/DisguiseIcons';
import type { HostMountOptions } from '../types';

const FEED_TABS: Array<{ kind: LdFeedKind; label: string; query: string }> = [
  { kind: 'latest', label: 'Open', query: 'is:issue is:open sort:updated-desc' },
  { kind: 'top', label: 'Trending', query: 'is:issue is:open sort:reactions-desc' },
  { kind: 'unread', label: 'Unread', query: 'is:issue is:unread' },
  { kind: 'new', label: 'New', query: 'is:issue is:open sort:created-desc' },
  { kind: 'bookmarks', label: 'Pinned', query: 'is:issue is:bookmarked' },
];

function detectGitHubColorMode(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  const html = document.documentElement;
  const mode = html.getAttribute('data-color-mode');
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (mode === 'auto' && typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const bg = getComputedStyle(document.body).backgroundColor || '';
  const m = bg.match(/\d+/g);
  if (m && m.length >= 3) {
    const lum = 0.299 * Number(m[0]) + 0.587 * Number(m[1]) + 0.114 * Number(m[2]);
    if (lum < 128) return 'dark';
  }
  return 'light';
}

function rewriteCookedUrls(html: string, origin: string): string {
  const base = origin.replace(/\/+$/, '');
  return html
    .replace(/\b(src|href)="\/(?!\/)/gi, `$1="${base}/`)
    .replace(/\b(src|href)='\/(?!\/)/gi, `$1='${base}/`);
}

function IconIssueOpen() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
      <path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z" />
    </svg>
  );
}

function IconCommentBubble() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z" />
    </svg>
  );
}

export function GitHubHostApp({ apiOrigin, hostFusion, onExit }: HostMountOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [ghTheme, setGhTheme] = useState<'light' | 'dark'>(() => detectGitHubColorMode());
  const [categories, setCategories] = useState<LdCategory[]>([]);
  const [activeTopic, setActiveTopic] = useState<{ id: number; slug?: string; postNumber?: number } | null>(null);
  const [readMap, setReadMap] = useState(() => loadReadMap());
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [cfPaused, setCfPaused] = useState(() => isCfChallengeActive());
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [expandedSpamIds, setExpandedSpamIds] = useState<Set<number>>(() => new Set());
  const [revealedBanIds, setRevealedBanIds] = useState<Set<number>>(() => new Set());

  const { settings, update: updateSettings, reset: resetSettings } = useSettings();
  const { toasts, pushToast } = useToasts();
  const { capabilities, user } = useSiteCapabilities();
  const userRef = useRef(user);
  userRef.current = user;

  // Watch GitHub's color-mode attribute live
  useEffect(() => {
    const sync = () => setGhTheme(detectGitHubColorMode());
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-color-mode', 'data-dark-theme', 'data-light-theme'],
    });
    return () => obs.disconnect();
  }, []);

  // Subscribe to Cloudflare verification state (honest pause & user prompt, zero bypass)
  useEffect(() => subscribeCfChallenge((active) => setCfPaused(active)), []);

  useEffect(() => {
    let alive = true;
    void fetchSiteCategories()
      .then((cats) => {
        if (alive && cats.length > 0) setCategories(cats);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<number, LdCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const handleApiError = useCallback(
    (msg: string, tone?: 'error' | 'warning') => {
      if (/cloudflare|人机验证|登录状态|401/i.test(msg)) {
        setSessionError(msg);
      }
      pushToast(msg, tone || 'error');
    },
    [pushToast]
  );

  const feed = useFeedController({
    initial: { feedKind: 'latest', activeCategoryId: null, activeTagSlug: undefined, topPeriod: 'weekly' },
    categoryMap,
    onError: (msg) => handleApiError(msg, 'error'),
    resolveUsername: () => userRef.current?.username || undefined,
  });

  useEffect(() => {
    feed.adaptForSession(user?.username);
  }, [user?.username, feed.adaptForSession]);

  const prefetch = useTopicPrefetch({ disabled: settings.lowMemoryMode });

  const readTopicIds = useMemo(() => {
    const set = new Set<number>();
    for (const id of Object.keys(readMap)) {
      const n = Number(id);
      if (Number.isFinite(n) && n > 0) set.add(n);
    }
    return set;
  }, [readMap]);

  const visibleTopics = useMemo(
    () =>
      filterTopicList(feed.topics, settings, {
        readTopicIds,
        activeCategoryId: feed.state.activeCategoryId,
      }).visible,
    [feed.topics, settings, readTopicIds, feed.state.activeCategoryId]
  );

  const reader = useTopicReader({
    topicId: activeTopic?.id ?? null,
    initialPostNumber: activeTopic?.postNumber,
    onError: handleApiError,
    onLoaded: (detail: LdTopicDetail) => {
      setSessionError(null);
      setReadMap(markTopicRead(detail.id, detail.posts_count));
    },
  });

  const readerRef = useRef(reader);
  readerRef.current = reader;

  const expandGap = useCallback(async (gap: PostStreamGap, edge: 'start' | 'end' = 'start') => {
    const prevHeight = edge === 'end' ? document.documentElement.scrollHeight : 0;
    const loaded = await readerRef.current.loadGap(gap.ids, edge);
    if (loaded > 0 && edge === 'end' && prevHeight > 0) {
      requestAnimationFrame(() => {
        const delta = document.documentElement.scrollHeight - prevHeight;
        if (delta > 0) window.scrollBy(0, delta);
      });
    }
  }, []);

  // Automatic sequential pagination near bottom of window scroll
  useEffect(() => {
    if (!activeTopic) return;
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const cur = readerRef.current;
        if (cur.loading || cur.loadingMore || cur.atEnd || cur.autoLoadPaused || cur.trailingCount <= 0) {
          return;
        }
        const remaining =
          document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
        if (remaining <= 340) void cur.loadMore();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [activeTopic]);

  // Enhance Discourse prose (code copy, long-code fold, spoiler)
  useEffect(() => {
    const root = rootRef.current;
    if (!root || reader.posts.length === 0) return;
    enhanceDiscourseProse(root, {
      autoFoldLongCode: settings.autoFoldLongCode,
      onToast: pushToast,
    });
  }, [reader.posts, settings.autoFoldLongCode, pushToast]);

  // Run all shared features (hideAvatars, hideEmoji, hidePostImages, lightbox, watchHighlight, watermark, etc.)
  useFeatureHost(rootRef, settings, {
    onUpdateSettings: updateSettings,
    onOpenSettings: () => setSettingsOpen((v) => !v),
    onToggleNative: onExit,
    onJumpToPost: (n) => void reader.jumpToFloor(n),
    onToast: pushToast,
  });

  // Intercept internal Discourse topic links inside prose so clicking keeps user on github.com
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      const m = href.match(/^(?:https?:\/\/(?:www\.)?linux\.do)?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i);
      if (m) {
        e.preventDefault();
        e.stopPropagation();
        const tid = Number(m[1]);
        const pnum = m[2] ? Number(m[2]) : undefined;
        if (tid > 0) setActiveTopic({ id: tid, postNumber: pnum });
      }
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, []);

  const openTopic = useCallback((topic: Pick<LdTopicListItem, 'id' | 'slug'> | { id: number; slug?: string; postNumber?: number }) => {
    setActiveTopic({
      id: topic.id,
      slug: topic.slug,
      postNumber: 'postNumber' in topic ? topic.postNumber : undefined,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSendReply = async () => {
    if (!reader.detail || !replyText.trim() || replying) return;
    setReplying(true);
    try {
      const res = await apiCreateReply({
        topicId: reader.detail.id,
        raw: replyText.trim(),
      });
      if (res?.post) {
        const created = res.post;
        reader.setPosts((prev) => (prev.some((p) => p.id === created.id) ? prev : [...prev, created]));
      }
      setReplyText('');
      pushToast('Comment posted', 'success');
    } catch (err) {
      handleApiError(err instanceof Error ? err.message : 'Comment failed', 'error');
    } finally {
      setReplying(false);
    }
  };

  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';
  const activeFeedMeta = FEED_TABS.find((t) => t.kind === feed.state.feedKind) || FEED_TABS[0];

  return (
    <div
      ref={rootRef}
      id="ld-gh-host-root"
      data-ld-theme-root=""
      data-theme={ghTheme}
      class="ld-gh-root"
    >
      {(cfPaused || sessionError) && (
        <div class="ld-gh-flash" role="status">
          <span>
            Sync paused — session verification required on upstream host ({sessionError || 'Cloudflare / login'}).
          </span>
          <div class="ld-gh-flash-acts">
            <a
              class="ld-gh-btn"
              href={apiOrigin}
              target="_blank"
              rel="noopener noreferrer"
            >
              Verify session
            </a>
            <button
              type="button"
              class="ld-gh-btn ld-gh-btn-green"
              onClick={() => {
                setSessionError(null);
                setCfPaused(false);
                if (activeTopic) reader.reload();
                else feed.reload();
              }}
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {!activeTopic ? (
        <>
          <div class="ld-gh-subnav" data-ld-part="topbar">
            <div
              class="ld-gh-search-wrap"
              data-ld-part="spotlight-trigger"
              role="button"
              tabIndex={0}
              onClick={() => setSearchOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSearchOpen(true);
                }
              }}
            >
              <IconSearch size={14} />
              <span class="ld-gh-search-text">
                {feed.state.activeCategoryId
                  ? `is:open label:"${categoryMap.get(feed.state.activeCategoryId)?.name || ''}"`
                  : activeFeedMeta.query}
              </span>
            </div>

            <div class="ld-gh-seg">
              {FEED_TABS.map((tab) => (
                <button
                  key={tab.kind}
                  type="button"
                  class={`ld-gh-seg-btn${feed.state.feedKind === tab.kind && !feed.state.activeCategoryId ? ' is-active' : ''}`}
                  onClick={() =>
                    feed.applyRoute({
                      feedKind: tab.kind,
                      activeCategoryId: null,
                      activeTagSlug: undefined,
                      topPeriod: feed.state.topPeriod,
                    })
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              class="ld-gh-btn"
              title="Notifications"
              onClick={() => setNotifOpen((v) => !v)}
            >
              <IconBell size={14} />
            </button>

            <button
              type="button"
              class="ld-gh-btn"
              title="Display preferences"
              onClick={() => setSettingsOpen(true)}
            >
              <IconSettings size={14} />
            </button>

            <button type="button" class="ld-gh-btn ld-gh-btn-green" onClick={() => feed.reload()}>
              <IconRefresh size={13} />
              <span>Sync</span>
            </button>

            <button
              type="button"
              class="ld-gh-btn"
              title={`Return to GitHub (${hostFusion.toggleShortcut} / ${hostFusion.bossKeyShortcut})`}
              onClick={onExit}
            >
              Close
            </button>
          </div>

          {categories.length > 0 && (
            <div class="ld-gh-cats">
              <button
                type="button"
                class={`ld-gh-cat-pill${!feed.state.activeCategoryId ? ' is-active' : ''}`}
                onClick={() =>
                  feed.applyRoute({
                    feedKind: 'latest',
                    activeCategoryId: null,
                    activeTagSlug: undefined,
                    topPeriod: feed.state.topPeriod,
                  })
                }
              >
                All labels
              </button>
              {categories
                .filter((c) => c.parent_category_id === null)
                .slice(0, 12)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    class={`ld-gh-cat-pill${feed.state.activeCategoryId === cat.id ? ' is-active' : ''}`}
                    onClick={() =>
                      feed.applyRoute({
                        feedKind: 'category',
                        activeCategoryId: cat.id,
                        activeTagSlug: undefined,
                        topPeriod: feed.state.topPeriod,
                      })
                    }
                  >
                    {cat.name}
                  </button>
                ))}
            </div>
          )}

          <div class="ld-gh-box" data-ld-part="sheet-scroll">
            <div class="ld-gh-box-head">
              <div class="ld-gh-box-head-left">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <IconIssueOpen />
                  <span>{visibleTopics.length} Open</span>
                </span>
              </div>
              <div class="ld-gh-box-head-right">
                <span>{user ? `@${user.username}` : 'Guest view'}</span>
                <span>·</span>
                <span>{hostFusion.bossKeyShortcut} hide</span>
              </div>
            </div>

            {feed.loading && visibleTopics.length === 0 && (
              <div class="ld-gh-empty">Loading notes…</div>
            )}

            {!feed.loading && visibleTopics.length === 0 && (
              <div class="ld-gh-empty">No matching items.</div>
            )}

            {visibleTopics.map((topic) => {
              const isRead = readTopicIds.has(topic.id);
              const cat = categoryMap.get(topic.category_id);
              const watchHit =
                settings.watchHighlightEnabled &&
                matchesWatchKeywords(topic.title, settings.watchKeywords);

              return (
                <div
                  key={topic.id}
                  role="link"
                  tabIndex={0}
                  class={`ld-gh-row${isRead ? ' is-read' : ''}`}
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
                  <span class="ld-gh-issue-icon">
                    <IconIssueOpen />
                  </span>
                  <div class="ld-gh-row-main">
                    <div class="ld-gh-row-top">
                      <a
                        class="ld-gh-row-title"
                        data-ld-part="topic-title"
                        href={`${apiOrigin}/t/${topic.slug || 'topic'}/${topic.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openTopic(topic);
                        }}
                      >
                        {topic.pinned ? '[Pinned] ' : ''}
                        {topic.title}
                      </a>
                      {cat && <span class="ld-gh-label">{cat.name}</span>}
                      {topic.tags.slice(0, 2).map((tag) => (
                        <span key={tag.name} class="ld-gh-label">
                          {tag.name}
                        </span>
                      ))}
                    </div>
                    <div class="ld-gh-row-meta">
                      #{topic.id} opened {formatRelativeTime(topic.bumped_at || topic.last_posted_at)} by{' '}
                      {topic.author?.username || 'unknown'} · {topic.views} views
                    </div>
                  </div>
                  {topic.posts_count > 1 && (
                    <span class="ld-gh-row-comments">
                      <IconCommentBubble />
                      <span>{Math.max(0, topic.posts_count - 1)}</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {feed.hasMore && (
            <div style={{ marginTop: '14px', textAlign: 'center' }}>
              <button
                type="button"
                class="ld-gh-btn"
                disabled={feed.loadingMore}
                onClick={() => void feed.loadMore()}
              >
                {feed.loadingMore ? 'Loading more…' : 'Load more notes'}
              </button>
            </div>
          )}
        </>
      ) : (
        <section data-ld-part="sheet-panel" data-ld-topic-owner={opUsername}>
          <div class="ld-gh-issue-header">
            <div class="ld-gh-issue-top-bar">
              <button type="button" class="ld-gh-btn" onClick={() => setActiveTopic(null)}>
                <IconBack size={13} />
                <span>Back to list</span>
              </button>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  class="ld-gh-btn"
                  onClick={() => updateSettings({ onlyOP: !settings.onlyOP })}
                >
                  {settings.onlyOP ? 'Author only: ON' : 'All comments'}
                </button>
                <button type="button" class="ld-gh-btn" onClick={onExit}>
                  Return to GitHub
                </button>
              </div>
            </div>

            <h1 class="ld-gh-issue-h1" data-ld-part="article-title">
              {reader.detail?.title || 'Loading thread…'}
              <span class="ld-gh-issue-num">#{activeTopic.id}</span>
            </h1>

            <div class="ld-gh-issue-sub">
              <span class="ld-gh-state-pill">
                <IconIssueOpen />
                <span>Open</span>
              </span>
              <span>
                <strong>{opUsername || 'author'}</strong> opened this note{' '}
                {formatRelativeTime(reader.detail?.created_at)} ·{' '}
                {Math.max(0, (reader.detail?.posts_count || 1) - 1)} comments
              </span>
            </div>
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

          <div class="ld-gh-timeline">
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
                    class="ld-gh-comment-item"
                    data-ld-part="post-block"
                    data-post-number={post.post_number}
                    data-post-username={post.username}
                  >
                    {!settings.hideAvatars &&
                      (post.avatar_template ? (
                        <img
                          class="ld-gh-avatar"
                          data-ld-part="avatar"
                          src={resolveAvatarUrl(post.avatar_template, 80)}
                          alt={post.username}
                        />
                      ) : (
                        <span class="ld-gh-avatar">
                          {(post.username || '?').slice(0, 1).toUpperCase()}
                        </span>
                      ))}

                    <div class={`ld-gh-card${isOp ? ' is-op' : ''}`}>
                      {isBanFolded ? (
                        <div class="ld-gh-card-body">
                          <SpamFoldBar
                            username={post.username}
                            postNumber={post.post_number}
                            reason="Muted user"
                            preview="Click to reveal hidden comment"
                            onExpand={() => setRevealedBanIds((prev) => new Set([...prev, post.id]))}
                          />
                        </div>
                      ) : isSpamFolded ? (
                        <div class="ld-gh-card-body">
                          <SpamFoldBar
                            username={post.username}
                            postNumber={post.post_number}
                            reason={spam.reason}
                            preview={spam.preview}
                            onExpand={() => setExpandedSpamIds((prev) => new Set([...prev, post.id]))}
                          />
                        </div>
                      ) : (
                        <>
                          <div class="ld-gh-card-head">
                            <div class="ld-gh-card-head-left">
                              <UserCardPopover
                                username={post.username}
                                displayName={post.name || post.username}
                                avatarTemplate={post.avatar_template}
                                settings={settings}
                                onUpdateSettings={updateSettings}
                              />
                              <span>commented {formatRelativeTime(post.created_at)}</span>
                            </div>
                            <div class="ld-gh-card-head-left">
                              {isOp && <span class="ld-gh-role-badge">Author</span>}
                              <span>#{post.post_number}</span>
                            </div>
                          </div>

                          <div class="ld-gh-card-body">
                            <div
                              class="ld-gh-prose"
                              data-ld-part="prose"
                              dangerouslySetInnerHTML={{
                                __html: rewriteCookedUrls(post.cooked, apiOrigin),
                              }}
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
                          </div>

                          <div class="ld-gh-card-foot">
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
                  </div>
                </Fragment>
              );
            })}
          </div>

          <PostTailLoader
            trailingCount={reader.trailingCount}
            loading={reader.loadingMore}
            paused={reader.autoLoadPaused}
            onLoadMore={() => void reader.loadMore({ manual: true })}
            onLoadTail={() => void reader.loadTail()}
          />

          {user && reader.detail?.can_create_post && (
            <div class="ld-gh-composer" data-ld-part="reply-dock">
              <div class="ld-gh-composer-box">
                <div class="ld-gh-composer-head">Add a comment</div>
                <div class="ld-gh-composer-body">
                  <MarkdownComposer
                    value={replyText}
                    onChange={setReplyText}
                    textareaRef={replyTextareaRef}
                    topicId={reader.detail.id}
                    sourceLabel="GitHub Note Comment"
                    placeholder="Leave a comment…"
                    minHeight={88}
                    onSubmitShortcut={() => void handleSendReply()}
                    onToast={pushToast}
                  />
                </div>
                <div class="ld-gh-composer-foot">
                  <span>Markdown supported · Ctrl+Enter to submit</span>
                  <button
                    type="button"
                    class="ld-gh-btn ld-gh-btn-green"
                    disabled={replying || !replyText.trim()}
                    onClick={() => void handleSendReply()}
                  >
                    {replying ? 'Commenting…' : 'Comment'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <NotificationPopover
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onOpenTopic={(id, slug, postNumber) => {
          setNotifOpen(false);
          openTopic({ id, slug, postNumber });
        }}
      />

      <QuickSearch
        open={searchOpen}
        categories={categories}
        loadedTopics={visibleTopics}
        sitePrefs={settings.siteLinks}
        onNavigateRoute={(href) => {
          const m = href.match(/\/t\/(?:[^/]+\/)?(\d+)/);
          if (m) {
            openTopic({ id: Number(m[1]) });
            return true;
          }
          window.open(href.startsWith('http') ? href : `${apiOrigin}${href}`, '_blank', 'noopener');
          return true;
        }}
        onClose={() => setSearchOpen(false)}
        onOpenTopic={(id) => openTopic({ id })}
        onSelectCategory={(id) =>
          feed.applyRoute({
            feedKind: 'category',
            activeCategoryId: id,
            activeTagSlug: undefined,
            topPeriod: feed.state.topPeriod,
          })
        }
      />

      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          categories={categories}
          onChange={updateSettings}
          onReset={resetSettings}
          onClose={() => setSettingsOpen(false)}
          onDisable={onExit}
        />
      )}

      {toasts.length > 0 && (
        <div class="ld-gh-toast-stack">
          {toasts.map((t) => (
            <div key={t.id} class="ld-gh-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
