import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '@ld-shared/types/discourse';
import { useThemeShell } from '@ld-shared/hooks/useThemeShell';
import { svgToDataUrl, usePageDisguise } from '@ld-shared/runtime/favicon';
import { formatRelativeTime } from '@ld-shared/utils/format';
import { formatSubcategoryLabel } from '@ld-shared/utils/categories';
import { classifySpamPost } from '@ld-shared/features/spam-filter';
import { isUserBlocked } from '@ld-shared/features/ban-and-mark';
import { matchesWatchKeywords } from '@ld-shared/features/keyword-highlight';
import { isTypingElement } from '@ld-shared/features/shortcuts';
import { QuickSearch } from '@ld-shared/ui/QuickSearch';
import { SettingsPanel } from '@ld-shared/ui/SettingsPanel';
import { SiteLauncher } from '@ld-shared/ui/SiteLauncher';
import { PollCard } from '@ld-shared/ui/PollCard';
import { SpamFoldBar } from '@ld-shared/ui/SpamFoldBar';
import { PostGapBar, PostTailLoader } from '@ld-shared/ui/PostGapBar';
import { UserCardPopover } from '@ld-shared/ui/UserCardPopover';
import { PostActionBar } from '@ld-shared/ui/PostActionBar';
import { NotificationPopover } from '@ld-shared/ui/NotificationPopover';
import { buildTopicUrl } from '@ld-shared/router/routes';
import { Scope } from '@ld-shared/runtime/scope';

const IS_MAC =
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
const SHELL_NAME = IS_MAC ? 'zsh' : 'pwsh';

const TERMINAL_FAVICON = svgToDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#131312"/><rect x="1" y="1" width="30" height="30" rx="6" fill="none" stroke="#3e3d38" stroke-width="1.5"/><path d="M8 11l6 5-6 5" fill="none" stroke="#d97757" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.5 21h7.5" fill="none" stroke="#e8e6dc" stroke-width="2.4" stroke-linecap="round"/></svg>`
);

const CLAUDE_MASCOT = ` ▐▛███▜▌\n▝▜█████▛▘\n  ▘▘ ▝▝`;

const FEED_MODES: Array<{ kind: LdFeedKind; label: string }> = [
  { kind: 'latest', label: 'latest' },
  { kind: 'new', label: 'new' },
  { kind: 'unread', label: 'unread' },
  { kind: 'top', label: 'top' },
  { kind: 'bookmarks', label: 'bookmarks' },
];

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function extractImageLabel(img: HTMLImageElement): string {
  const alt = (img.alt || '').trim();
  if (alt && !/^image$/i.test(alt)) return alt.slice(0, 42);
  try {
    const pathname = new URL(img.src, location.href).pathname;
    const base = pathname.split('/').filter(Boolean).pop();
    if (base) return decodeURIComponent(base).slice(0, 42);
  } catch {
    /* ignore */
  }
  return 'attachment.png';
}

export interface TerminalAppProps {
  onDisableOverride?: () => void;
}

export function App({ onDisableOverride }: TerminalAppProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [catOverlayOpen, setCatOverlayOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [clock, setClock] = useState(() => nowHHMM());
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
    getThemePref,
    setThemePref,
    categories,
    categoryMap,
    categoryContext,
    capabilities,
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
    sitesOpen,
    setSitesOpen,
    selectedIndex,
    setSelectedIndex,
    disableTheme,
    toasts,
    pushToast,
  } = shell;

  const variant = getThemePref<string>('variant', 'claude') === 'codex' ? 'codex' : 'claude';
  const showThinking = getThemePref<boolean>('showThinkingBlocks', true);
  const expandImagesDefault = getThemePref<boolean>('termExpandImages', false);
  const isClaude = variant === 'claude';

  usePageDisguise(
    isClaude
      ? `claude — ~/workspace/linuxdo-theme (${SHELL_NAME})`
      : `codex — ~/workspace/linuxdo-theme (${SHELL_NAME})`,
    TERMINAL_FAVICON
  );

  useEffect(() => {
    const scope = new Scope();
    scope.interval(() => setClock(nowHHMM()), 30_000);
    return () => scope.dispose();
  }, []);

  // Collapse inline prose images into clickable CLI tokens `[img: filename — click to preview]`
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !activeTopic || expandImagesDefault) return;
    const imgs = root.querySelectorAll<HTMLImageElement>(
      '.ld-term-prose img:not(.emoji):not(.avatar)'
    );
    imgs.forEach((img) => {
      if (img.dataset.termImgBound === '1') return;
      img.dataset.termImgBound = '1';
      img.classList.add('ld-term-img-hidden');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ld-term-img-token';
      const label = extractImageLabel(img);
      btn.textContent = `[img: ${label} — click to preview]`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const hidden = img.classList.toggle('ld-term-img-hidden');
        btn.textContent = hidden
          ? `[img: ${label} — click to preview]`
          : `[img: ${label} — click to collapse]`;
      });
      img.insertAdjacentElement('beforebegin', btn);
    });
  }, [activeTopic, reader.posts, expandImagesDefault]);

  // Vim-style terminal keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingElement(e.target)) return;
      if (e.key === 'Escape') {
        if (helpOpen) setHelpOpen(false);
        else if (catOverlayOpen) setCatOverlayOpen(false);
        else if (activeTopic) closeTopic();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key === 'c' && !activeTopic) {
        e.preventDefault();
        setCatOverlayOpen((v) => !v);
        return;
      }
      if (e.key === '1' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setThemePref('variant', 'claude');
        return;
      }
      if (e.key === '2' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setThemePref('variant', 'codex');
        return;
      }
      if (!activeTopic && visibleTopics.length > 0) {
        if (e.key === 'j' || e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex((i) => Math.min(visibleTopics.length - 1, i + 1));
        } else if (e.key === 'k' || e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex((i) => Math.max(0, i - 1));
        } else if (e.key === 'Enter') {
          const item = visibleTopics[selectedIndex];
          if (item) openTopic(item);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTopic,
    catOverlayOpen,
    closeTopic,
    helpOpen,
    openTopic,
    selectedIndex,
    setSearchOpen,
    setSelectedIndex,
    setThemePref,
    visibleTopics,
  ]);

  const submitReply = async () => {
    if (!replyText.trim() || replying) return;
    setReplying(true);
    try {
      const ok = await handleCreateReply(replyText.trim());
      if (ok) setReplyText('');
    } finally {
      setReplying(false);
    }
  };

  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';
  const activeCat = feed.state.activeCategoryId ? categoryMap.get(feed.state.activeCategoryId) : null;
  const promptGlyph = isClaude ? '❯' : '›';

  return (
    <div
      ref={rootRef}
      id="ld-term-root"
      data-ld-theme-root=""
      data-variant={variant}
      class="ld-term-root"
    >
      {/* ── Native Terminal Window Tab Bar ─────────────────────────────── */}
      <header class="ld-term-winbar" data-ld-part="topbar">
        <span class="ld-term-dots" aria-hidden="true">
          <span class="ld-term-dot ld-term-dot-r" />
          <span class="ld-term-dot ld-term-dot-y" />
          <span class="ld-term-dot ld-term-dot-g" />
        </span>

        <div class="ld-term-tabs" role="tablist" aria-label="Terminal CLI Profile">
          <button
            type="button"
            role="tab"
            aria-selected={isClaude}
            class={`ld-term-tab${isClaude ? ' is-active' : ''}`}
            onClick={() => setThemePref('variant', 'claude')}
          >
            <span class="ld-term-tab-idx">1:</span>
            <span>claude</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isClaude}
            class={`ld-term-tab${!isClaude ? ' is-active' : ''}`}
            onClick={() => setThemePref('variant', 'codex')}
          >
            <span class="ld-term-tab-idx">2:</span>
            <span>codex</span>
          </button>
        </div>

        <span class="ld-term-crumb">
          ~/workspace/linuxdo-theme{activeCat ? `/${activeCat.slug}` : ''}
          {activeTopic ? ` · #${activeTopic.id}` : ''}
        </span>

        <div class="ld-term-win-right">
          <button
            type="button"
            class="ld-term-cmd-btn"
            data-ld-part="spotlight-trigger"
            onClick={() => setSearchOpen(true)}
          >
            /search
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={() => setCatOverlayOpen(true)}>
            /cats
          </button>
          <button
            type="button"
            class="ld-term-cmd-btn"
            onClick={() => (activeTopic ? reader.reload() : feed.reload())}
          >
            /sync
          </button>
          <button
            type="button"
            class={`ld-term-cmd-btn${unreadTotal > 0 ? ' is-active' : ''}`}
            onClick={() => setNotifOpen((v) => !v)}
          >
            /inbox{unreadTotal > 0 ? `(${unreadTotal})` : ''}
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={() => setSettingsOpen(true)}>
            /config
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={disableTheme}>
            /exit
          </button>
        </div>
      </header>

      {/* ── Main Scrollable Terminal Buffer ────────────────────────────── */}
      <main ref={scrollRef} class="ld-term-viewport" data-ld-part="sheet-scroll">
        <div class="ld-term-inner">
          {!activeTopic ? (
            <>
              {isClaude ? (
                /* ── Authentic Claude Code v2 Welcome Box ─────────────── */
                <section class="ld-term-splash" aria-label="Claude Code CLI Banner">
                  <span class="ld-term-splash-title">Claude Code v2.1.42</span>
                  <div class="ld-term-splash-grid">
                    <div class="ld-term-splash-left">
                      <div class="ld-term-welcome-line">
                        Welcome back, {user?.username || 'developer'}!
                      </div>
                      <pre class="ld-term-mascot">{CLAUDE_MASCOT}</pre>
                      <div class="ld-term-meta-line">Opus 4.6 · Claude Max</div>
                      <div class="ld-term-meta-line">~/workspace/linuxdo-theme</div>
                    </div>
                    <div class="ld-term-splash-right">
                      <div class="ld-term-tip-head">Tips for getting started</div>
                      <div class="ld-term-tip-row">
                        Press <code>j</code>/<code>k</code> + <code>Enter</code> to resume any session
                      </div>
                      <div class="ld-term-tip-row">
                        Press <code>/</code> to search, <code>c</code> for categories, <code>1</code>/<code>2</code> to switch CLI
                      </div>
                      <div class="ld-term-tip-head" style={{ marginTop: '4px' }}>
                        Session feed
                      </div>
                      <div class="ld-term-tip-row">
                        {visibleTopics.length} active threads loaded · {activeCat ? activeCat.name : feed.state.feedKind}
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                /* ── Authentic OpenAI Codex CLI Header Box ────────────── */
                <section class="ld-term-splash ld-term-codex-box" aria-label="OpenAI Codex CLI Banner">
                  <div class="ld-term-codex-head">
                    <span>&gt;_ OpenAI Codex (v0.28.0)</span>
                    <span class="ld-term-status-green">● connected</span>
                  </div>
                  <div class="ld-term-codex-kv">
                    <span>
                      model: <strong>gpt-5.3-codex</strong>
                    </span>
                    <span>
                      approval: <strong>full-auto</strong>
                    </span>
                    <span>
                      directory: <strong>~/workspace/linuxdo-theme</strong>
                    </span>
                    <span>
                      user: <strong>@{user?.username || 'dev'}</strong>
                    </span>
                  </div>
                </section>
              )}

              {/* ── Interactive CLI Feed Selector ──────────────────────── */}
              <div class="ld-term-feedbar">
                <span class="ld-term-feed-prompt">
                  {isClaude ? '❯ /resume' : '› codex resume --scope'}
                </span>
                {FEED_MODES.map((m) => (
                  <button
                    key={m.kind}
                    type="button"
                    class={`ld-term-feed-btn${
                      feed.state.feedKind === m.kind && !feed.state.activeCategoryId ? ' is-active' : ''
                    }`}
                    onClick={() => navigateFeed(m.kind, null)}
                  >
                    --{m.label}
                  </button>
                ))}
                {categoryContext.parentCategory && (
                  <>
                    <button
                      type="button"
                      class="ld-term-feed-btn is-active"
                      onClick={() => navigateFeed('latest', null)}
                    >
                      #{categoryContext.parentCategory.name} ×
                    </button>
                    {categoryContext.subcategories.length > 0 && (
                      <>
                        <button
                          type="button"
                          class={`ld-term-feed-btn${!categoryContext.isSubcategory ? ' is-active' : ''}`}
                          onClick={() => navigateFeed('category', categoryContext.parentCategory!.id)}
                        >
                          --all
                        </button>
                        {categoryContext.subcategories.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            class={`ld-term-feed-btn${feed.state.activeCategoryId === sub.id ? ' is-active' : ''}`}
                            onClick={() => navigateFeed('category', sub.id)}
                          >
                            --{formatSubcategoryLabel(sub, categoryContext.parentCategory)}
                          </button>
                        ))}
                      </>
                    )}
                  </>
                )}
                <span class="ld-term-feed-hint">j/k move · Enter open · ? help</span>
              </div>

              {feed.loading && visibleTopics.length === 0 && (
                <div class="ld-term-meta-line">
                  {isClaude ? '✻ Loading sessions…' : '⠋ Fetching threads from workspace…'}
                </div>
              )}

              {/* ── Session List Rows ─────────────────────────────────── */}
              <div class="ld-term-list">
                {visibleTopics.map((topic, idx) => {
                  const cat = topic.category_id ? categoryMap.get(topic.category_id) : undefined;
                  const isSelected = idx === selectedIndex;
                  const isRead = readTopicIds.has(topic.id);
                  const watchHit =
                    settings.watchHighlightEnabled &&
                    matchesWatchKeywords(topic.title, settings.watchKeywords);
                  return (
                    <div
                      key={topic.id}
                      role="button"
                      tabIndex={0}
                      class={`ld-term-row${isSelected ? ' is-selected' : ''}${isRead ? ' is-read' : ''}`}
                      data-ld-part="topic-row"
                      data-ld-author={topic.author?.username || ''}
                      data-ld-watch-hit={watchHit ? '1' : undefined}
                      onClick={() => openTopic(topic)}
                      onMouseEnter={() => {
                        setSelectedIndex(idx);
                        prefetch.schedule(topic.id);
                      }}
                      onMouseLeave={() => prefetch.cancel()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openTopic(topic);
                        }
                      }}
                    >
                      <span class="ld-term-cursor" aria-hidden="true">
                        {isSelected ? promptGlyph : ' '}
                      </span>
                      <div class="ld-term-row-main">
                        <div class="ld-term-row-top">
                          <a
                            class="ld-term-row-title"
                            data-ld-part="topic-title"
                            href={buildTopicUrl(topic.slug || 'topic', topic.id)}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              openTopic(topic);
                            }}
                          >
                            {topic.pinned ? '[pinned] ' : ''}
                            {topic.title}
                          </a>
                          {cat && <span class="ld-term-tag">[{cat.name}]</span>}
                        </div>
                        <div class="ld-term-row-sub">
                          <span>#{topic.id}</span>
                          <span>@{topic.author?.username || 'anon'}</span>
                          <span>{Math.max(0, topic.posts_count - 1)} turns</span>
                          <span>{topic.views} reads</span>
                        </div>
                      </div>
                      <div class="ld-term-row-right">
                        <span>{formatRelativeTime(topic.bumped_at || topic.last_posted_at)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {feed.hasMore && (
                <div style={{ marginTop: '14px' }}>
                  <button
                    type="button"
                    class="ld-term-cmd-btn"
                    style={{ borderColor: 'var(--tt-border)' }}
                    disabled={feed.loadingMore}
                    onClick={() => void feed.loadMore()}
                  >
                    {feed.loadingMore ? '✻ loading more…' : `${promptGlyph} load more sessions`}
                  </button>
                </div>
              )}
            </>
          ) : (
            /* ── Authentic Agent Conversation Transcript (Topic View) ─── */
            <section data-ld-part="sheet-panel" data-ld-topic-owner={opUsername}>
              <div class="ld-term-thread-bar">
                <button
                  type="button"
                  class="ld-term-cmd-btn"
                  style={{ borderColor: 'var(--tt-border)' }}
                  onClick={closeTopic}
                >
                  ← Esc · sessions
                </button>
                <span class="ld-term-meta-line">
                  session #{activeTopic.id} · {reader.detail?.posts_count || reader.posts.length} msgs ·{' '}
                  {reader.detail?.views || 0} reads
                </span>
                <button
                  type="button"
                  class={`ld-term-cmd-btn${settings.onlyOP ? ' is-active' : ''}`}
                  onClick={() => updateSettings({ onlyOP: !settings.onlyOP })}
                >
                  {settings.onlyOP ? '--only-op=true' : '--only-op=false'}
                </button>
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

                if (post.post_number === 1) {
                  return (
                    <Fragment key={post.id}>
                      <div
                        class="ld-term-user-prompt"
                        data-ld-part="post-block"
                        data-post-number={post.post_number}
                        data-post-username={post.username}
                        data-ld-is-op="1"
                      >
                        <h1 class="ld-term-user-h1" data-ld-part="article-title">
                          <span class="ld-term-bullet">{promptGlyph}</span>
                          <span>{reader.detail?.title || 'Loading session…'}</span>
                        </h1>
                        <div class="ld-term-turn-head" style={{ marginBottom: '8px' }}>
                          {!isClaude && <span class="ld-term-pill ld-term-pill-user">user</span>}
                          <UserCardPopover
                            username={post.username}
                            displayName={post.name || post.username}
                            avatarTemplate={post.avatar_template}
                            settings={settings}
                            onUpdateSettings={updateSettings}
                          />
                          <span class="ld-term-turn-meta">
                            #1 · {formatRelativeTime(post.created_at)}
                          </span>
                        </div>
                        <div
                          class="ld-term-prose cooked"
                          dangerouslySetInnerHTML={{ __html: post.cooked }}
                        />
                        {post.polls && post.polls.length > 0 && (
                          <div style={{ marginTop: '8px' }}>
                            {post.polls.map((poll) => (
                              <PollCard key={poll.name} postId={post.id} poll={poll} onToast={pushToast} />
                            ))}
                          </div>
                        )}
                        <div style={{ marginTop: '8px' }}>
                          <PostActionBar
                            post={post}
                            capabilities={capabilities}
                            onPatch={reader.patchPost}
                            onReply={() => setReplyText((prev) => `${prev}@${post.username} `)}
                            onToast={pushToast}
                          />
                        </div>
                      </div>
                    </Fragment>
                  );
                }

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
                        reason="已屏蔽用户"
                        preview=""
                        onExpand={() =>
                          setRevealedBanIds((prev) => new Set([...prev, post.id]))
                        }
                      />
                    ) : isSpamFolded ? (
                      <SpamFoldBar
                        username={post.username}
                        postNumber={post.post_number}
                        reason={spam.reason || '短水回复'}
                        preview={spam.preview}
                        onExpand={() =>
                          setExpandedSpamIds((prev) => new Set([...prev, post.id]))
                        }
                      />
                    ) : (
                      <article
                        class="ld-term-turn"
                        data-ld-part="post-block"
                        data-post-number={post.post_number}
                        data-post-username={post.username}
                        data-ld-is-op={isOp ? '1' : undefined}
                      >
                        {showThinking && post.post_number % 4 === 0 && (
                          <div class="ld-term-thinking">
                            {isClaude
                              ? `✻ Thought for ${(post.post_number % 5) + 1}s`
                              : `• reasoning (${(post.post_number % 5) + 1}s)`}
                          </div>
                        )}
                        <div class="ld-term-turn-head">
                          {isClaude ? (
                            <>
                              <span class="ld-term-bullet">●</span>
                              <span class="ld-term-turn-tool">
                                {isOp ? 'Update' : 'Read'}(
                                <UserCardPopover
                                  username={post.username}
                                  displayName={post.name || post.username}
                                  avatarTemplate={post.avatar_template}
                                  settings={settings}
                                  onUpdateSettings={updateSettings}
                                />
                                )
                              </span>
                            </>
                          ) : (
                            <>
                              <span class={`ld-term-pill${isOp ? ' ld-term-pill-user' : ''}`}>
                                {isOp ? 'user' : 'codex'}
                              </span>
                              <UserCardPopover
                                username={post.username}
                                displayName={post.name || post.username}
                                avatarTemplate={post.avatar_template}
                                settings={settings}
                                onUpdateSettings={updateSettings}
                              />
                            </>
                          )}
                          <span class="ld-term-turn-meta">
                            #{post.post_number} · {formatRelativeTime(post.created_at)}
                          </span>
                        </div>

                        <div class="ld-term-turn-body">
                          {isClaude && (
                            <span class="ld-term-tree" aria-hidden="true">
                              ⎿
                            </span>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              class="ld-term-prose cooked"
                              dangerouslySetInnerHTML={{ __html: post.cooked }}
                            />
                            {post.polls && post.polls.length > 0 && (
                              <div style={{ marginTop: '6px' }}>
                                {post.polls.map((poll) => (
                                  <PollCard
                                    key={poll.name}
                                    postId={post.id}
                                    poll={poll}
                                    onToast={pushToast}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div class="ld-term-actions">
                          <PostActionBar
                            post={post}
                            capabilities={capabilities}
                            onPatch={reader.patchPost}
                            onReply={() => setReplyText((prev) => `${prev}@${post.username} `)}
                            onToast={pushToast}
                          />
                        </div>
                      </article>
                    )}
                  </Fragment>
                );
              })}

              <PostTailLoader
                trailingCount={reader.trailingCount}
                loading={reader.loadingMore}
                onLoadMore={() => void reader.loadMore({ manual: true })}
              />
            </section>
          )}
        </div>
      </main>

      {/* ── Bottom Prompt Input Box & Authentic CLI Status Bar ─────────── */}
      <footer class="ld-term-bottom">
        <div class="ld-term-bottom-inner">
          {activeTopic && (
            <div class="ld-term-prompt-box" data-ld-part="reply-dock">
              <span class="ld-term-prompt-glyph">{promptGlyph}</span>
              <textarea
                class="ld-term-input"
                rows={1}
                placeholder={
                  isClaude
                    ? 'Reply to thread… (Ctrl+Enter to send)'
                    : 'Ask Codex to post a reply… (Ctrl+Enter to send)'
                }
                value={replyText}
                onInput={(e) => setReplyText((e.target as HTMLTextAreaElement).value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void submitReply();
                  }
                }}
              />
              <button
                type="button"
                class="ld-term-send-btn"
                disabled={replying || !replyText.trim()}
                onClick={() => void submitReply()}
              >
                {replying ? 'sending…' : 'send ↵'}
              </button>
            </div>
          )}

          <div class="ld-term-statusbar">
            <span>
              {isClaude ? (
                <>
                  <span class="ld-term-status-accent">⏵⏵ bypass permissions on</span> ·{' '}
                  {activeTopic ? 'Esc to return' : 'j/k navigate · Enter open'}
                </>
              ) : (
                <>
                  <span class="ld-term-status-green">codex</span> · gpt-5.3-codex · full-auto · ?
                  shortcuts
                </>
              )}
            </span>
            <span>
              {isClaude ? 'Opus 4.6 · 38k/200k (19%)' : '100% context left'} · {clock}
            </span>
          </div>
        </div>
      </footer>

      {/* ── Category Picker Overlay ────────────────────────────────────── */}
      {catOverlayOpen && (
        <div class="ld-term-overlay" onClick={() => setCatOverlayOpen(false)}>
          <div class="ld-term-modal" onClick={(e) => e.stopPropagation()}>
            <div class="ld-term-modal-head">
              <span>{isClaude ? '❯ /categories' : '› select category'}</span>
              <button
                type="button"
                class="ld-term-cmd-btn"
                onClick={() => setCatOverlayOpen(false)}
              >
                Esc
              </button>
            </div>
            <div class="ld-term-cat-grid">
              <button
                type="button"
                class={`ld-term-cat-item${!feed.state.activeCategoryId ? ' is-active' : ''}`}
                onClick={() => {
                  navigateFeed('latest', null);
                  setCatOverlayOpen(false);
                }}
              >
                * all
              </button>
              {categories
                .filter((c) => c.parent_category_id === null)
                .slice(0, 24)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    class={`ld-term-cat-item${
                      feed.state.activeCategoryId === c.id ? ' is-active' : ''
                    }`}
                    onClick={() => {
                      navigateFeed('category', c.id);
                      setCatOverlayOpen(false);
                    }}
                  >
                    #{c.name}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Keyboard Shortcuts Help Modal ──────────────────────────────── */}
      {helpOpen && (
        <div class="ld-term-overlay" onClick={() => setHelpOpen(false)}>
          <div class="ld-term-modal" onClick={(e) => e.stopPropagation()}>
            <div class="ld-term-modal-head">
              <span>{isClaude ? 'Claude Code Keybindings' : 'Codex CLI Keybindings'}</span>
              <button type="button" class="ld-term-cmd-btn" onClick={() => setHelpOpen(false)}>
                Esc
              </button>
            </div>
            <div style={{ display: 'grid', gap: '6px', fontSize: '12px' }}>
              <div>1 / 2 — Switch between Claude Code and Codex CLI</div>
              <div>j / k / ↑ / ↓ — Move session cursor</div>
              <div>Enter — Open selected thread</div>
              <div>/ — Quick search · c — Category filter · Esc — Back</div>
              <div>Q / W / E / R — Hide avatars / emoji / images / OP only</div>
            </div>
          </div>
        </div>
      )}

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
        onOpenTopic={(id) => {
          setSearchOpen(false);
          openTopic({ id });
        }}
        onSelectCategory={(id) => {
          setSearchOpen(false);
          navigateFeed('category', id);
        }}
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

      <NotificationPopover
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onOpenTopic={(tid, slug, postNum) => {
          setNotifOpen(false);
          openTopic({ id: tid, slug, postNumber: postNum });
        }}
      />

      {toasts.length > 0 && (
        <div class="ld-term-toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} class="ld-term-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
