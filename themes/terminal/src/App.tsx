import { useEffect, useRef, useState } from 'preact/hooks';
import { useThemeShell } from '@ld-shared/hooks/useThemeShell';
import { svgToDataUrl, usePageDisguise } from '@ld-shared/runtime/favicon';
import { isTypingElement } from '@ld-shared/features/shortcuts';
import { QuickSearch } from '@ld-shared/ui/QuickSearch';
import { SettingsPanel } from '@ld-shared/ui/SettingsPanel';
import { SiteLauncher } from '@ld-shared/ui/SiteLauncher';
import { AutoReadDock } from '@ld-shared/ui/AutoReadDock';
import { TopicComposerModal } from '@ld-shared/ui/TopicComposerModal';
import { NotificationPopover } from '@ld-shared/ui/NotificationPopover';
import { Scope } from '@ld-shared/runtime/scope';
import {
  buildFeedFilePath,
  buildTopicFilePath,
  CODE_LANGS,
  langFiletype,
  type CodeLang,
  type TerminalVariant,
} from './codeDisguise';
import { WorkspaceTree } from './components/WorkspaceTree';
import { TerminalFeed } from './components/TerminalFeed';
import { TerminalReader } from './components/TerminalReader';

const IS_MAC =
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
const SHELL_NAME = IS_MAC ? 'zsh' : 'pwsh';

const TERMINAL_FAVICON = svgToDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#131312"/><rect x="1" y="1" width="30" height="30" rx="6" fill="none" stroke="#3e3d38" stroke-width="1.5"/><path d="M8 11l6 5-6 5" fill="none" stroke="#d97757" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.5 21h7.5" fill="none" stroke="#e8e6dc" stroke-width="2.4" stroke-linecap="round"/></svg>`
);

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

function parseVariant(raw: string): TerminalVariant {
  if (raw === 'codex' || raw === 'nvim') return raw;
  return 'claude';
}

function parseLang(raw: string): CodeLang {
  if (raw === 'rs' || raw === 'py' || raw === 'go') return raw;
  return 'ts';
}

export interface TerminalAppProps {
  onDisableOverride?: () => void;
}

export function App({ onDisableOverride }: TerminalAppProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [promptText, setPromptText] = useState('');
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
    focusReader,
    toggleFocusReader,
    getThemePref,
    setThemePref,
    categories,
    categoryMap,
    categoryHierarchy,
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
    composerOpen,
    setComposerOpen,
    sitesOpen,
    setSitesOpen,
    selectedIndex,
    setSelectedIndex,
    disableTheme,
    autoReader,
    toasts,
    pushToast,
  } = shell;

  const variant = parseVariant(getThemePref<string>('variant', 'claude'));
  const lang = parseLang(getThemePref<string>('codeLang', 'ts'));
  const cliCodeEmbed = getThemePref<boolean>('cliCodeEmbed', false);
  const cliShowTree = getThemePref<boolean>('cliShowTree', false);
  const [nvimCodeEmbed, setNvimCodeEmbed] = useState(true);
  const [nvimShowTree, setNvimShowTree] = useState(true);
  const showThinking = getThemePref<boolean>('showThinkingBlocks', true);
  const expandImagesDefault = getThemePref<boolean>('termExpandImages', false);
  const isClaude = variant === 'claude';
  const isCodex = variant === 'codex';
  const isNvim = variant === 'nvim';
  const codeEmbed = isNvim ? nvimCodeEmbed : cliCodeEmbed;
  const showTree = isNvim ? nvimShowTree : cliShowTree;

  const toggleCodeEmbed = () => {
    const next = !codeEmbed;
    if (isNvim) setNvimCodeEmbed(next);
    else setThemePref('cliCodeEmbed', next);
    pushToast(next ? 'code-embed -> on' : 'code-embed -> off');
  };

  const toggleShowTree = () => {
    const next = !showTree;
    if (isNvim) setNvimShowTree(next);
    else setThemePref('cliShowTree', next);
  };

  const activeCat = feed.state.activeCategoryId ? categoryMap.get(feed.state.activeCategoryId) || null : null;
  const activeFilePath = activeTopic
    ? buildTopicFilePath(activeTopic.id, activeCat?.slug || null, lang)
    : buildFeedFilePath(feed.state.feedKind, activeCat?.slug || null, lang);

  usePageDisguise(
    isNvim
      ? `nvim ${activeFilePath} — ~/workspace/core-runtime`
      : isCodex
        ? `codex — ~/workspace/core-runtime (${SHELL_NAME})`
        : `claude — ~/workspace/core-runtime (${SHELL_NAME})`,
    TERMINAL_FAVICON
  );

  useEffect(() => {
    const scope = new Scope();
    scope.interval(() => setClock(nowHHMM()), 30_000);
    return () => scope.dispose();
  }, []);

  // Collapse inline prose images into clickable CLI asset tokens
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !activeTopic || expandImagesDefault) return;
    const imgs = root.querySelectorAll<HTMLImageElement>(
      '.ld-term-prose img:not(.emoji):not(.emoji-only):not(.avatar):not(.site-icon):not(.onebox-avatar)'
    );
    imgs.forEach((img) => {
      if (img.dataset.termImgBound === '1') return;
      img.dataset.termImgBound = '1';
      img.classList.add('ld-term-img-hidden');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ld-term-img-token';
      const label = extractImageLabel(img);
      btn.textContent = `[asset: ${label} — click to preview]`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const hidden = img.classList.toggle('ld-term-img-hidden');
        btn.textContent = hidden
          ? `[asset: ${label} — click to preview]`
          : `[asset: ${label} — click to collapse]`;
      });
      img.insertAdjacentElement('beforebegin', btn);
    });
  }, [activeTopic, reader.posts, expandImagesDefault, codeEmbed]);

  const cycleLang = () => {
    const idx = CODE_LANGS.findIndex((l) => l.id === lang);
    const next = CODE_LANGS[(idx + 1) % CODE_LANGS.length];
    setThemePref('codeLang', next.id);
    pushToast(`buffer syntax -> ${next.ft}`);
  };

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
      if (e.key === 'b' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        toggleShowTree();
        return;
      }
      if (e.key === 'l' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        cycleLang();
        return;
      }
      if (e.key === 'x' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        toggleCodeEmbed();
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
      if (e.key === '3' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setThemePref('variant', 'nvim');
        return;
      }
      if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && !activeTopic) {
        e.preventDefault();
        if (user) setComposerOpen(true);
        else pushToast('login required before :new', 'warning');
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
    codeEmbed,
    helpOpen,
    isNvim,
    lang,
    openTopic,
    pushToast,
    selectedIndex,
    setSearchOpen,
    setSelectedIndex,
    setThemePref,
    showTree,
    user,
    visibleTopics,
  ]);

  const runSlashCommand = (raw: string): boolean => {
    const cmd = raw.trim().toLowerCase();
    if (!cmd.startsWith('/') && !cmd.startsWith(':')) return false;
    const token = cmd.slice(1).split(/\s+/)[0];
    switch (token) {
      case 'claude':
        setThemePref('variant', 'claude');
        return true;
      case 'codex':
        setThemePref('variant', 'codex');
        return true;
      case 'nvim':
      case 'vim':
        setThemePref('variant', 'nvim');
        return true;
      case 'ts':
      case 'rs':
      case 'py':
      case 'go':
        setThemePref('codeLang', token);
        pushToast(`buffer syntax -> ${langFiletype(token)}`);
        return true;
      case 'tree':
        toggleShowTree();
        return true;
      case 'code':
      case 'embed':
        toggleCodeEmbed();
        return true;
      case 'search':
      case 'find':
        setSearchOpen(true);
        return true;
      case 'cats':
      case 'cat':
        setCatOverlayOpen(true);
        return true;
      case 'sync':
      case 'reload':
        if (activeTopic) reader.reload();
        else void feed.reload();
        return true;
      case 'op':
        updateSettings({ onlyOP: !settings.onlyOP });
        return true;
      case 'back':
      case 'q':
        if (activeTopic) closeTopic();
        return true;
      case 'auto':
      case 'autoread':
        autoReader.setPanelOpen((v) => !v);
        return true;
      case 'new':
        if (user) setComposerOpen(true);
        else pushToast('login required before :new', 'warning');
        return true;
      case 'config':
      case 'set':
        setSettingsOpen(true);
        return true;
      case 'help':
      case 'h':
        setHelpOpen(true);
        return true;
      case 'exit':
      case 'qa':
        disableTheme();
        return true;
      default:
        pushToast(`unknown command: ${raw.trim()} (try /help)`, 'warning');
        return true;
    }
  };

  const submitPrompt = async () => {
    const trimmed = promptText.trim();
    if (!trimmed || replying) return;
    if (runSlashCommand(trimmed)) {
      setPromptText('');
      return;
    }
    if (!activeTopic) {
      setSearchOpen(true);
      setPromptText('');
      return;
    }
    setReplying(true);
    try {
      const ok = await handleCreateReply(trimmed);
      if (ok) setPromptText('');
    } finally {
      setReplying(false);
    }
  };

  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';
  const promptGlyph = isClaude ? '❯' : isCodex ? '›' : ':';
  const showExplorer = showTree && !focusReader;

  return (
    <div
      ref={rootRef}
      id="ld-term-root"
      data-ld-theme-root=""
      data-theme="dark"
      data-ld-topic-id={activeTopic?.id || ''}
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
            aria-selected={isCodex}
            class={`ld-term-tab${isCodex ? ' is-active' : ''}`}
            onClick={() => setThemePref('variant', 'codex')}
          >
            <span class="ld-term-tab-idx">2:</span>
            <span>codex</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isNvim}
            class={`ld-term-tab${isNvim ? ' is-active' : ''}`}
            onClick={() => setThemePref('variant', 'nvim')}
          >
            <span class="ld-term-tab-idx">3:</span>
            <span>nvim</span>
          </button>
        </div>

        <span class="ld-term-crumb" title={isNvim ? activeFilePath : '~/workspace/core-runtime'}>
          {isNvim ? `~/workspace/core-runtime/${activeFilePath}` : '~/workspace/core-runtime'}
        </span>

        <div class="ld-term-win-right">
          {(isNvim || showTree || codeEmbed) && (
            <>
              <button
                type="button"
                class={`ld-term-cmd-btn${showTree ? ' is-active' : ''}`}
                title="Toggle Workspace Explorer (key: b)"
                onClick={toggleShowTree}
              >
                /tree
              </button>
              <button
                type="button"
                class="ld-term-cmd-btn is-active"
                title="Switch Embedded Code Language: TS / Rust / Python / Go (key: l)"
                onClick={cycleLang}
              >
                .{lang}
              </button>
              <button
                type="button"
                class={`ld-term-cmd-btn${codeEmbed ? ' is-active' : ''}`}
                title="Toggle Code-Embedded Post Disguise (key: x)"
                onClick={toggleCodeEmbed}
              >
                /code
              </button>
            </>
          )}
          <button
            type="button"
            class="ld-term-cmd-btn"
            data-ld-part="spotlight-trigger"
            title="Search topics (/)"
            onClick={() => setSearchOpen(true)}
          >
            /rg
          </button>
          <button
            type="button"
            class="ld-term-cmd-btn"
            title="New buffer topic (key: n)"
            onClick={() => (user ? setComposerOpen(true) : pushToast('login required before /new', 'warning'))}
          >
            /new
          </button>
          <button
            type="button"
            class={`ld-term-cmd-btn${autoReader.state.status === 'running' ? ' is-active' : ''}`}
            data-ld-part="autoread-trigger"
            title="自动浏览（当前话题 / 随机话题 · Alt+Shift+A）"
            onClick={() => autoReader.setPanelOpen((v) => !v)}
          >
            /watch
          </button>
          <button
            type="button"
            class={`ld-term-cmd-btn${unreadTotal > 0 ? ' is-active' : ''}`}
            onClick={() => setNotifOpen((v) => !v)}
          >
            /inbox{unreadTotal > 0 ? `(${unreadTotal})` : ''}
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={() => setSettingsOpen(true)}>
            /cfg
          </button>
          <button type="button" class="ld-term-cmd-btn" onClick={disableTheme}>
            /exit
          </button>
        </div>
      </header>

      {/* ── Workspace Split: Explorer Tree + Scrollable Code Buffer ─────── */}
      <div class="ld-term-workspace">
        {showExplorer && (
          <WorkspaceTree
            feedKind={feed.state.feedKind}
            activeCategoryId={feed.state.activeCategoryId}
            activeTopicId={activeTopic?.id ?? null}
            lang={lang}
            categoryHierarchy={categoryHierarchy}
            unreadTotal={unreadTotal}
            onSelectFeed={(k) => navigateFeed(k, null)}
            onSelectCategory={(cid) => navigateFeed('category', cid)}
            onOpenInbox={() => setNotifOpen((v) => !v)}
          />
        )}

        <main ref={scrollRef} class="ld-term-viewport" data-ld-part="sheet-scroll">
          <div class="ld-term-inner">
            {!activeTopic ? (
              <TerminalFeed
                variant={variant}
                lang={lang}
                codeEmbed={codeEmbed}
                user={user}
                settings={settings}
                feedKind={feed.state.feedKind}
                activeCategoryId={feed.state.activeCategoryId}
                activeCat={activeCat}
                categoryMap={categoryMap}
                categoryContext={categoryContext}
                visibleTopics={visibleTopics}
                readTopicIds={readTopicIds}
                selectedIndex={selectedIndex}
                loading={feed.loading}
                hasMore={feed.hasMore}
                loadingMore={feed.loadingMore}
                onSelectIndex={(idx) => setSelectedIndex(idx)}
                onOpenTopic={(topic) => openTopic(topic)}
                onPrefetchStart={(tid) => prefetch.schedule(tid)}
                onPrefetchCancel={() => prefetch.cancel()}
                onNavigateFeed={(k, cid) => navigateFeed(k, cid)}
                onLoadMore={() => void feed.loadMore()}
              />
            ) : (
              <TerminalReader
                variant={variant}
                lang={lang}
                codeEmbed={codeEmbed}
                showThinking={showThinking}
                topicId={activeTopic.id}
                detail={reader.detail}
                posts={reader.posts}
                activeCat={activeCat}
                opUsername={opUsername}
                user={user}
                settings={settings}
                capabilities={capabilities}
                leadingGap={reader.leadingGap}
                gapsBeforePostId={reader.gapsBeforePostId}
                trailingCount={reader.trailingCount}
                loadingMore={reader.loadingMore}
                expandedSpamIds={expandedSpamIds}
                revealedBanIds={revealedBanIds}
                onClose={closeTopic}
                onUpdateSettings={updateSettings}
                onToggleCodeEmbed={toggleCodeEmbed}
                onExpandGap={(g, edge) => void expandGap(g, edge)}
                onJumpFirst={() => void reader.jumpToFloor(1)}
                onLoadMore={() => void reader.loadMore({ manual: true })}
                onPatchPost={reader.patchPost}
                onReplyTo={(uname) => {
                  setPromptText((prev) => `${prev}@${uname} `);
                  window.requestAnimationFrame(() => promptRef.current?.focus());
                }}
                onExpandSpam={(pid) => setExpandedSpamIds((prev) => new Set([...prev, pid]))}
                onRevealBan={(pid) => setRevealedBanIds((prev) => new Set([...prev, pid]))}
                onToast={pushToast}
              />
            )}
          </div>
        </main>
      </div>

      {/* ── Bottom Prompt Input Box & Authentic CLI / Tmux Status Bar ───── */}
      <footer class="ld-term-bottom">
        <div class="ld-term-bottom-inner">
          <div class="ld-term-prompt-box" data-ld-part="reply-dock">
            <span class="ld-term-prompt-glyph">{promptGlyph}</span>
            <textarea
              ref={promptRef}
              class="ld-term-input"
              rows={1}
              placeholder={
                activeTopic
                  ? isNvim
                    ? 'Append review comment or :back / :op / :sync… (Ctrl+Enter)'
                    : isClaude
                      ? `Reply to #${activeTopic.id} or /back /op /new…`
                      : `Follow up on #${activeTopic.id} or /back /op…`
                  : isNvim
                    ? 'Run /search, /ts /rs /py /go, /tree, /claude /codex /nvim, /help…'
                    : isClaude
                      ? 'Try "/search <keyword>" or /new /codex /nvim…'
                      : 'Summarize recent commits or /search /new…'
              }
              value={promptText}
              onInput={(e) => setPromptText((e.target as HTMLTextAreaElement).value)}
              onKeyDown={(e) => {
                const isCmd = promptText.trim().startsWith('/') || promptText.trim().startsWith(':');
                if (
                  ((e.ctrlKey || e.metaKey) && e.key === 'Enter') ||
                  (!activeTopic && e.key === 'Enter' && !e.shiftKey) ||
                  (isCmd && e.key === 'Enter' && !e.shiftKey)
                ) {
                  e.preventDefault();
                  void submitPrompt();
                }
              }}
            />
            {(isNvim || promptText.trim().length > 0) && (
              <button
                type="button"
                class={`ld-term-send-btn${isNvim ? '' : ' is-quiet'}`}
                disabled={replying || !promptText.trim()}
                onClick={() => void submitPrompt()}
              >
                {replying ? '…' : isNvim ? (activeTopic ? 'send ↵' : 'run ↵') : '↵'}
              </button>
            )}
          </div>

          <div class="ld-term-statusbar">
            <span class="ld-term-status-left">
              {isNvim ? (
                <>
                  <span class="ld-term-vim-mode">NORMAL</span>
                  <span>⎇ main*</span>
                  <span>{activeFilePath}</span>
                </>
              ) : isClaude ? (
                <>
                  <span class="ld-term-claude-perm">⏵⏵ bypass permissions on</span>
                  <span class="ld-term-status-dim">(shift+tab to cycle)</span>
                </>
              ) : (
                <>
                  <span>gpt-5.4-codex high</span>
                  <span class="ld-term-status-dim">· 96% left · ~/workspace/core-runtime</span>
                </>
              )}
            </span>
            <span class="ld-term-status-right">
              {isNvim ? (
                <>
                  <span>{langFiletype(lang)}</span> ·{' '}
                  <span>{codeEmbed ? 'embed:on' : 'embed:off'}</span> · <span>utf-8[unix]</span> ·{' '}
                  <span>{clock}</span>
                </>
              ) : isClaude ? (
                <span>Opus 4.6 · 19% context · ? for shortcuts</span>
              ) : (
                <span>? for shortcuts</span>
              )}
            </span>
          </div>
        </div>
      </footer>

      {/* ── Category / Module Picker Overlay ────────────────────────────── */}
      {catOverlayOpen && (
        <div class="ld-term-overlay" onClick={() => setCatOverlayOpen(false)}>
          <div class="ld-term-modal" onClick={(e) => e.stopPropagation()}>
            <div class="ld-term-modal-head">
              <span>{isClaude ? '❯ /modules' : isCodex ? '› select module' : ':Telescope modules'}</span>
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
                * all_modules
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
              <span>Terminal Disguise Keybindings &amp; Commands</span>
              <button type="button" class="ld-term-cmd-btn" onClick={() => setHelpOpen(false)}>
                Esc
              </button>
            </div>
            <div style={{ display: 'grid', gap: '6px', fontSize: '12px' }}>
              <div>1 / 2 / 3 — Switch profile: Claude Code / Codex CLI / Neovim Buffer</div>
              <div>b — Toggle left Workspace Explorer tree · l — Cycle syntax (TS/RS/PY/GO)</div>
              <div>x — Toggle Code-Embedded scaffolding · j / k / Enter — Navigate &amp; open</div>
              <div>/ — Quick search · c — Module filter · Esc — Return to buffer list</div>
              <div>Q / W / E / R — Hide avatars / emoji / images / OP only</div>
              <div>Prompt commands: /ts /rs /py /go /tree /code /claude /codex /nvim /sync /exit</div>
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

      <AutoReadDock autoReader={autoReader} hasActiveTopic={Boolean(activeTopic)} />

      <TopicComposerModal
        open={composerOpen}
        categories={categories}
        defaultCategoryId={feed.state.activeCategoryId}
        dialogTitle=":new buffer"
        titlePlaceholder="buffer title..."
        submitLabel=":wq publish"
        onClose={() => setComposerOpen(false)}
        onCreated={(id) => {
          setComposerOpen(false);
          openTopic({ id });
          void feed.reload();
        }}
        onToast={pushToast}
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
