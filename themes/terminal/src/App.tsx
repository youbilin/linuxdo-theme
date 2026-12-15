import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '@ld-shared/types/discourse';
import { useThemeShell } from '@ld-shared/hooks/useThemeShell';
import { svgToDataUrl, usePageDisguise } from '@ld-shared/runtime/favicon';
import { formatRelativeTime } from '@ld-shared/utils/format';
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
import { IconRefresh, IconSearch, IconSettings } from '@ld-shared/ui/DisguiseIcons';
import { buildTopicUrl } from '@ld-shared/router/routes';
import { Scope } from '@ld-shared/runtime/scope';

const IS_MAC = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
const SHELL_NAME = IS_MAC ? 'zsh' : 'pwsh';

const TERMINAL_FAVICON = svgToDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#18181c"/><rect x="1" y="1" width="30" height="30" rx="6" fill="none" stroke="#393944" stroke-width="1.5"/><path d="M8 11l6 5-6 5" fill="none" stroke="#b2b9f9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.5 21h7.5" fill="none" stroke="#d97757" stroke-width="2.4" stroke-linecap="round"/></svg>`
);

const CLAUDE_MASCOT = ` ▐▛███▜▌\n▝▜█████▛▘\n  ▘▘ ▝▝`;
const CODEX_MASCOT = `╭───────╮\n│  >_   │\n╰───────╯`;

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
  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';

  const pageTitle = variant === 'codex' ? `codex — ${SHELL_NAME}` : `claude — ${SHELL_NAME}`;
  usePageDisguise(pageTitle, TERMINAL_FAVICON);

  // Visibility-aware 15s clock via Scope (zero idle background timer wakeups)
  useEffect(() => {
    const scope = new Scope();
    scope.interval(() => setClock(nowHHMM()), 15_000, { pauseWhenHidden: true });
    return () => scope.dispose();
  }, []);

  // Terminal-specific inline image collapse: replace giant inline images with
  // clickable monospace tokens `[img: filename.png — click to preview]`
  useEffect(() => {
    const host = scrollRef.current;
    if (!host || !activeTopic) return;
    const imgs = host.querySelectorAll<HTMLImageElement>(
      '.ld-term-prose img:not(.emoji):not(.avatar)'
    );
    imgs.forEach((img) => {
      if (img.dataset.termImgBound === '1') {
        const btn = img.previousElementSibling as HTMLButtonElement | null;
        if (btn?.dataset.termImgBtn === '1') {
          const label = btn.dataset.termImgLabel || 'attachment.png';
          if (expandImagesDefault) {
            img.classList.remove('ld-term-img-collapsed');
            img.classList.add('ld-term-img-expanded');
            btn.textContent = `[img: ${label} — hide]`;
          } else {
            img.classList.add('ld-term-img-collapsed');
            img.classList.remove('ld-term-img-expanded');
            btn.textContent = `[img: ${label} — click to preview]`;
          }
        }
        return;
      }

      img.dataset.termImgBound = '1';
      const label = extractImageLabel(img);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ld-term-img-token';
      btn.dataset.termImgBtn = '1';
      btn.dataset.termImgLabel = label;

      const setExpanded = (expanded: boolean) => {
        if (expanded) {
          img.classList.remove('ld-term-img-collapsed');
          img.classList.add('ld-term-img-expanded');
          btn.textContent = `[img: ${label} — hide]`;
        } else {
          img.classList.add('ld-term-img-collapsed');
          img.classList.remove('ld-term-img-expanded');
          btn.textContent = `[img: ${label} — click to preview]`;
        }
      };

      setExpanded(expandImagesDefault);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setExpanded(img.classList.contains('ld-term-img-collapsed'));
      });
      img.parentNode?.insertBefore(btn, img);
    });
  }, [activeTopic, reader.posts, expandImagesDefault]);

  // Authentic Terminal TUI keyboard navigation (j/k, Enter, Esc, /, ?)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingElement(e.target)) return;
      if (e.key === 'Escape') {
        if (catOverlayOpen) setCatOverlayOpen(false);
        else if (helpOpen) setHelpOpen(false);
        else if (notifOpen) setNotifOpen(false);
        else if (activeTopic) closeTopic();
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setCatOverlayOpen((v) => !v);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }
      if (!activeTopic && visibleTopics.length > 0) {
        if (e.key === 'j' || e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex((i) => Math.min(visibleTopics.length - 1, i + 1));
        } else if (e.key === 'k' || e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex((i) => Math.max(0, i - 1));
        } else if (e.key === 'Enter' && selectedIndex >= 0 && visibleTopics[selectedIndex]) {
          e.preventDefault();
          openTopic(visibleTopics[selectedIndex]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTopic, catOverlayOpen, closeTopic, helpOpen, notifOpen, openTopic, selectedIndex, setSelectedIndex, visibleTopics]);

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
      id="ld-term-root"
      data-ld-theme-root=""
      data-theme="dark"
      data-variant={variant}
      class="ld-term-root"
    >
      {/* ── Terminal Window Titlebar ──────────────────────────────────── */}
      <header class="ld-term-winbar" data-ld-part="topbar">
        {IS_MAC && (
          <span class="ld-term-dots" aria-hidden="true">
            <span class="ld-term-dot ld-term-dot-r" />
            <span class="ld-term-dot ld-term-dot-y" />
            <span class="ld-term-dot ld-term-dot-g" />
          </span>
        )}

        <div class="ld-term-tabs">
          <button
            type="button"
            class={`ld-term-tab${variant === 'claude' ? ' is-active' : ''}`}
            onClick={() => setThemePref('variant', 'claude')}
          >
            claude
          </button>
          <button
            type="button"
            class={`ld-term-tab${variant === 'codex' ? ' is-active' : ''}`}
            onClick={() => setThemePref('variant', 'codex')}
          >
            codex
          </button>
        </div>

        <span class="ld-term-crumb">
          ~/workspace/{feed.state.activeCategoryId ? categoryMap.get(feed.state.activeCategoryId)?.slug : feed.state.feedKind}
          {activeTopic ? `/session-${activeTopic.id}` : ''}
        </span>

        <div class="ld-term-win-right">
          <button
            type="button"
            class="ld-term-cmd-btn"
            data-ld-part="spotlight-trigger"
            onClick={() => setSearchOpen(true)}
          >
            <IconSearch size={12} />
            <span>^K</span>
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={() => setCatOverlayOpen(true)}>
            /scope
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={() => setSitesOpen(true)}>
            remotes
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={() => setSettingsOpen(true)}>
            <IconSettings size={12} />
            <span>config</span>
          </button>
          {!IS_MAC && (
            <span class="ld-term-winctrls" aria-hidden="true">
              <span class="ld-term-winctrl">
                <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" stroke-width="1.2">
                  <line x1="1.5" y1="5" x2="8.5" y2="5" />
                </svg>
              </span>
              <span class="ld-term-winctrl">
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.1">
                  <rect x="2" y="2" width="6" height="6" />
                </svg>
              </span>
              <span class="ld-term-winctrl">
                <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" stroke-width="1.2">
                  <line x1="2" y1="2" x2="8" y2="8" />
                  <line x1="8" y1="2" x2="2" y2="8" />
                </svg>
              </span>
            </span>
          )}
        </div>
      </header>

      {/* ── Main Terminal Viewport ────────────────────────────────────── */}
      <main
        ref={scrollRef}
        class="ld-term-body ld-main-scroll"
        data-ld-scroller=""
        data-ld-part="sheet-scroll"
      >
        <div class="ld-term-inner">
          {!activeTopic ? (
            <>
              <div class="ld-term-splash">
                <div class="ld-term-splash-left">
                  <pre class="ld-term-mascot" aria-hidden="true">
                    {variant === 'claude' ? CLAUDE_MASCOT : CODEX_MASCOT}
                  </pre>
                  <div>
                    <div class="ld-term-splash-brand">
                      {variant === 'claude' ? 'Claude Code' : 'OpenAI Codex CLI'}
                      <span class="ld-term-splash-brand-ver">
                        {variant === 'claude' ? 'v2.1.14' : 'v0.42.0'}
                      </span>
                    </div>
                    <div class="ld-term-splash-meta">
                      {variant === 'claude'
                        ? `Opus 4 · ~/workspace · ${SHELL_NAME} · @${user?.username || 'local'}`
                        : `gpt-5-codex · approval: on-request · ~/workspace`}
                    </div>
                  </div>
                </div>
                <div class="ld-term-splash-right">
                  <div>j/k move · Enter attach · / scope · ^K search · ? keys</div>
                  <div>
                    sessions: {visibleTopics.length} · inbox: {unreadTotal}
                  </div>
                </div>
              </div>

              <div class="ld-term-feed-bar">
                <span class="ld-term-feed-prompt">$ ls --view</span>
                {FEED_MODES.map((m) => (
                  <button
                    key={m.kind}
                    type="button"
                    class={`ld-term-tab${feed.state.feedKind === m.kind && !feed.state.activeCategoryId ? ' is-active' : ''}`}
                    onClick={() => navigateFeed(m.kind, null)}
                  >
                    {m.label}
                  </button>
                ))}
                <button type="button" class="ld-term-tab" onClick={() => feed.reload()}>
                  <IconRefresh size={12} />
                  <span>sync</span>
                </button>
              </div>

              {visibleTopics.map((topic, idx) => {
                const isRead = readTopicIds.has(topic.id);
                const watchHit =
                  settings.watchHighlightEnabled &&
                  matchesWatchKeywords(topic.title, settings.watchKeywords);
                return (
                  <div
                    key={topic.id}
                    role="link"
                    tabIndex={0}
                    class={`ld-term-row${isRead ? ' is-read' : ''}${selectedIndex === idx ? ' is-selected' : ''}`}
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
                    <span class="ld-term-dot-status">{isRead ? '○' : '●'}</span>
                    <a
                      class="ld-term-row-title"
                      data-ld-part="topic-title"
                      href={buildTopicUrl(topic.slug, topic.id)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openTopic(topic);
                      }}
                    >
                      {topic.pinned && <span class="ld-term-pin">[pin]</span>}
                      {topic.title}
                    </a>
                    <span class="ld-term-dim">@{topic.author?.username || 'anon'}</span>
                    <span class="ld-term-dim">{Math.max(0, topic.posts_count - 1)}t</span>
                    <span class="ld-term-dim">
                      {formatRelativeTime(topic.bumped_at || topic.last_posted_at)}
                    </span>
                  </div>
                );
              })}

              {feed.hasMore && (
                <div style={{ marginTop: '14px' }}>
                  <button
                    type="button"
                    class="ld-term-cmd-btn"
                    disabled={feed.loadingMore}
                    onClick={() => void feed.loadMore()}
                  >
                    {feed.loadingMore ? 'fetching next page…' : '$ fetch --next-page'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <section data-ld-part="sheet-panel" data-ld-topic-owner={opUsername}>
              <div class="ld-term-topic-head">
                <div class="ld-term-topic-bar">
                  <button type="button" class="ld-term-cmd-btn" onClick={closeTopic}>
                    cd .. (Esc)
                  </button>
                  <span class="ld-term-splash-meta">
                    session #{activeTopic.id} · {reader.detail?.posts_count || 0} turns
                  </span>
                </div>
                <h1 class="ld-term-topic-title" data-ld-part="article-title">
                  {reader.detail?.title || 'Attaching session…'}
                </h1>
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
                      class="ld-term-turn"
                      data-is-op={isOp ? '1' : '0'}
                      data-ld-part="post-block"
                      data-post-number={post.post_number}
                      data-post-username={post.username}
                    >
                    {isBanFolded ? (
                      <SpamFoldBar
                        username={post.username}
                        postNumber={post.post_number}
                        reason="muted"
                        preview="muted turn collapsed"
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
                      <>
                        <div class="ld-term-tool-line">
                          <span class="ld-term-tool-bullet">●</span>
                          <span class="ld-term-tool-fn">
                            {isOp ? 'UserPrompt' : 'AssistantTurn'}(#{post.post_number},
                          </span>
                          <UserCardPopover
                            username={post.username}
                            displayName={`@${post.username}`}
                            avatarTemplate={post.avatar_template}
                            settings={settings}
                            onUpdateSettings={updateSettings}
                          />
                          <span class="ld-term-tool-fn">)</span>
                          <span class="ld-term-splash-meta">{formatRelativeTime(post.created_at)}</span>
                        </div>

                        {showThinking && (
                          <details class="ld-term-thinking">
                            <summary>Thinking · read turn #{post.post_number}</summary>
                            <div>
                              trace: session/{post.topic_id}#{post.post_number} · score: {post.like_count}
                            </div>
                          </details>
                        )}

                        <div
                          class="ld-term-prose"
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
                loadLabel={`$ stream --next ${Math.min(20, reader.trailingCount)} (${reader.trailingCount} remaining)`}
                tailLabel="$ tail --end"
                onLoadMore={() => void reader.loadMore({ manual: true })}
                onLoadTail={() => void reader.loadTail()}
              />
            </section>
          )}
        </div>
      </main>

      {/* ── Bottom CLI Prompt Composer (Topic View) ───────────────────── */}
      {activeTopic && user && reader.detail?.can_create_post && (
        <div class="ld-term-prompt-bar" data-ld-part="reply-dock">
          <span class="ld-term-prompt-sigil">&gt;</span>
          <textarea
            class="ld-term-prompt-input"
            rows={1}
            placeholder="Write message (Enter send, Shift+Enter newline, Esc clear)…"
            value={replyText}
            onInput={(e) => setReplyText((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendReply();
              } else if (e.key === 'Escape') {
                setReplyText('');
              }
            }}
          />
          <button
            type="button"
            class="ld-term-cmd-btn"
            disabled={replying || !replyText.trim()}
            onClick={() => void handleSendReply()}
          >
            {replying ? 'sending…' : 'send'}
          </button>
        </div>
      )}

      {/* ── Bottom TUI Status Bar ─────────────────────────────────────── */}
      <footer class="ld-term-statusbar">
        <span class="ld-term-mode-badge">{variant === 'codex' ? 'CODEX' : 'CLAUDE'}</span>
        <span>
          [#]{' '}
          {activeTopic && reader.detail
            ? `${reader.posts.length}/${reader.detail.highest_post_number}`
            : `${visibleTopics.length} sessions`}
        </span>
        {activeTopic && (
          <button
            type="button"
            class={`ld-term-sb-btn${expandImagesDefault ? ' is-active' : ''}`}
            onClick={() => setThemePref('termExpandImages', !expandImagesDefault)}
            title="Toggle inline media display"
          >
            img:{expandImagesDefault ? 'inline' : 'folded'}
          </button>
        )}
        {activeTopic && (
          <button
            type="button"
            class={`ld-term-sb-btn${settings.onlyOP ? ' is-active' : ''}`}
            onClick={() => updateSettings({ onlyOP: !settings.onlyOP })}
          >
            author:{settings.onlyOP ? 'only' : 'all'}
          </button>
        )}
        <button
          type="button"
          class={`ld-term-sb-btn${unreadTotal > 0 ? ' ld-term-sb-unread' : ''}`}
          onClick={() => setNotifOpen((v) => !v)}
        >
          inbox:{unreadTotal}
        </button>

        <div class="ld-term-sb-right">
          {activeTopic && (
            <button
              type="button"
              class="ld-term-sb-btn"
              onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              :top
            </button>
          )}
          <button type="button" class="ld-term-sb-btn" onClick={() => setHelpOpen(true)}>
            ? keys
          </button>
          <button type="button" class="ld-term-sb-btn" onClick={disableTheme}>
            :exit
          </button>
          <span>{clock}</span>
        </div>
      </footer>

      {catOverlayOpen && (
        <div class="ld-term-overlay" onClick={() => setCatOverlayOpen(false)}>
          <div class="ld-term-modal" onClick={(e) => e.stopPropagation()}>
            <strong>/ Select Scope</strong>
            <div class="ld-term-cat-grid">
              {categories
                .filter((c) => c.parent_category_id === null)
                .slice(0, 24)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    class="ld-term-cmd-btn"
                    onClick={() => {
                      navigateFeed('category', cat.id);
                      setCatOverlayOpen(false);
                    }}
                  >
                    {cat.name}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {helpOpen && (
        <div class="ld-term-overlay" onClick={() => setHelpOpen(false)}>
          <div class="ld-term-modal" onClick={(e) => e.stopPropagation()}>
            <strong>Terminal TUI Keybindings</strong>
            <p>j / k · Up / Down : Move cursor</p>
            <p>Enter : Attach session</p>
            <p>Esc : Return / close overlay</p>
            <p>/ : Scope selector</p>
            <p>Ctrl+K / Cmd+K : Global search</p>
            <p>Q / W / E / R / S : Avatars / Emoji / Media / Author-only / Config</p>
          </div>
        </div>
      )}

      <NotificationPopover
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onOpenTopic={(id, slug, postNumber) => {
          setNotifOpen(false);
          openTopic({ id, slug, postNumber });
        }}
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

      {toasts.length > 0 && (
        <div class="ld-term-toast-stack">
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
