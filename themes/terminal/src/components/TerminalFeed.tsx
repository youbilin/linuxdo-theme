import { Fragment } from 'preact';
import type { LdCategory, LdCurrentUser, LdFeedKind, LdSettings, LdTopicListItem } from '@ld-shared/types/discourse';
import { formatRelativeTime } from '@ld-shared/utils/format';
import { formatSubcategoryLabel } from '@ld-shared/utils/categories';
import { matchesWatchKeywords } from '@ld-shared/features/keyword-highlight';
import { buildTopicUrl } from '@ld-shared/router/routes';
import { TopicUnreadDot } from '@ld-shared/ui/UnreadDot';
import {
  buildFeedFilePath,
  getCommentPrefix,
  getFeedEntryCodeTokens,
  getFeedFooterLines,
  getFeedHeaderLines,
  getFeedShardDivider,
  langFiletype,
  type CodeLang,
  type TerminalVariant,
} from '../codeDisguise';
import { CodeBlockLines, padLineNo, SynTokens } from './CodeLines';

const CLAUDE_MASCOT = ` ▐▛███▜▌\n▝▜█████▛▘\n  ▘▘ ▝▝`;

const FEED_MODES: Array<{ kind: LdFeedKind; label: string }> = [
  { kind: 'latest', label: 'latest' },
  { kind: 'new', label: 'new' },
  { kind: 'unread', label: 'unread' },
  { kind: 'top', label: 'top' },
  { kind: 'bookmarks', label: 'bookmarks' },
];

interface CategoryContextView {
  parentCategory: LdCategory | null;
  subcategories: LdCategory[];
  isSubcategory: boolean;
}

interface TerminalFeedProps {
  variant: TerminalVariant;
  lang: CodeLang;
  codeEmbed: boolean;
  user: LdCurrentUser | null;
  settings: LdSettings;
  feedKind: LdFeedKind;
  activeCategoryId: number | null;
  activeCat: LdCategory | null;
  categoryMap: Map<number, LdCategory>;
  categoryContext: CategoryContextView;
  visibleTopics: LdTopicListItem[];
  readTopicIds: Set<number>;
  selectedIndex: number;
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onSelectIndex: (idx: number) => void;
  onOpenTopic: (topic: LdTopicListItem) => void;
  onPrefetchStart: (topicId: number) => void;
  onPrefetchCancel: () => void;
  onNavigateFeed: (kind: LdFeedKind, categoryId: number | null) => void;
  onLoadMore: () => void;
}

export function TerminalFeed({
  variant,
  lang,
  codeEmbed,
  user,
  settings,
  feedKind,
  activeCategoryId,
  activeCat,
  categoryMap,
  categoryContext,
  visibleTopics,
  readTopicIds,
  selectedIndex,
  loading,
  hasMore,
  loadingMore,
  onSelectIndex,
  onOpenTopic,
  onPrefetchStart,
  onPrefetchCancel,
  onNavigateFeed,
  onLoadMore,
}: TerminalFeedProps) {
  const isClaude = variant === 'claude';
  const isCodex = variant === 'codex';
  const isNvim = variant === 'nvim';
  const promptGlyph = isClaude ? '❯' : isCodex ? '›' : ':';
  const filePath = buildFeedFilePath(feedKind, activeCat?.slug || null, lang);
  const cmt = getCommentPrefix(lang);
  const headerLines = getFeedHeaderLines(filePath, lang, visibleTopics.length);

  let cursorLine = headerLines.length + 1;

  return (
    <>
      {/* ── Authentic Shell Invocation Line (Neovim / Code-Embed only) ─── */}
      {(isNvim || codeEmbed) && (
        <div class="ld-term-shell-cmd" aria-hidden="true">
          <span class="ld-term-shell-host">{user?.username || 'dev'}@mbp</span>
          <span class="ld-term-shell-sep">:</span>
          <span class="ld-term-shell-dir">~/workspace/core-runtime</span>
          <span class="ld-term-shell-git"> (main*)</span>
          <span class="ld-term-shell-sep"> $ </span>
          <span class="ld-term-shell-bin">
            {isClaude
              ? `claude --resume ${activeCat ? activeCat.slug : feedKind}`
              : isCodex
                ? `codex --full-auto --inspect ${filePath}`
                : `nvim -R ${filePath}`}
          </span>
        </div>
      )}

      {/* ── Authentic CLI / Buffer Header Box (.ld-term-splash) ───────── */}
      {isClaude && (
        <section class="ld-term-splash" aria-label="Claude Code CLI Banner">
          <span class="ld-term-splash-title">Claude Code v2.1.42</span>
          <div class="ld-term-splash-grid">
            <div class="ld-term-splash-left">
              <div class="ld-term-welcome-line">
                Welcome back, {user?.username || 'developer'}!
              </div>
              <pre class="ld-term-mascot">{CLAUDE_MASCOT}</pre>
              <div class="ld-term-meta-line">Opus 4.6 · Claude Max</div>
              <div class="ld-term-meta-line">~/workspace/core-runtime</div>
            </div>
            <div class="ld-term-splash-right">
              <div class="ld-term-tip-head">Tips for getting started</div>
              <div class="ld-term-tip-row">
                Run <code>/new</code> to create a thread, <code>/search</code> to grep topics
              </div>
              <div class="ld-term-tip-row">
                Press <code>j</code>/<code>k</code> + <code>Enter</code> to open, <code>1</code>/
                <code>2</code>/<code>3</code> to switch CLI
              </div>
              <div class="ld-term-splash-divider" aria-hidden="true" />
              <div class="ld-term-tip-head">Recent activity</div>
              <div class="ld-term-tip-row">
                {visibleTopics.length} sessions · scope: {activeCat ? activeCat.name : feedKind}
              </div>
              {visibleTopics.slice(0, 2).map((t) => (
                <div key={t.id} class="ld-term-tip-row ld-term-tip-recent">
                  <span>{formatRelativeTime(t.bumped_at || t.last_posted_at)}</span>
                  <span class="ld-term-tip-recent-title">{t.title}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {isCodex && (
        <>
          <section class="ld-term-splash ld-term-codex-box" aria-label="OpenAI Codex CLI Banner">
            <div class="ld-term-codex-head">
              <span class="ld-term-codex-brand">&gt;_</span>
              <strong>OpenAI Codex</strong>
              <span class="ld-term-codex-ver">(v0.114.0)</span>
            </div>
            <div class="ld-term-codex-rows">
              <div class="ld-term-codex-row">
                <span class="ld-term-codex-k">model:</span>
                <span>
                  gpt-5.4-codex high <span class="ld-term-codex-hint"> /model to change</span>
                </span>
              </div>
              <div class="ld-term-codex-row">
                <span class="ld-term-codex-k">directory:</span>
                <span>~/workspace/core-runtime</span>
              </div>
            </div>
          </section>
          <div class="ld-term-codex-tip">
            Tip: Use <code>/new</code> to start a thread, <code>/search</code> to filter, or{' '}
            <code>1</code>/<code>2</code>/<code>3</code> to switch CLI.
          </div>
        </>
      )}

      {isNvim && (
        <section class="ld-term-splash ld-term-nvim-bar" aria-label="Neovim Buffer Header">
          <span class="ld-term-nvim-buf is-active">
            {filePath} [RO]
          </span>
          <span class="ld-term-nvim-buf">runtime/protocol.d.ts</span>
          <span class="ld-term-nvim-meta">
            {langFiletype(lang)} · utf-8 · LF · {visibleTopics.length} symbols
          </span>
        </section>
      )}

      {/* ── Interactive CLI Feed Selector ─────────────────────────────── */}
      <div class="ld-term-feedbar">
        <span class="ld-term-feed-prompt">
          {codeEmbed ? (isNvim ? ':e --scope' : `${promptGlyph} /scope`) : isClaude ? 'Resume Session' : '› Threads'}
        </span>
        {FEED_MODES.map((m) => (
          <button
            key={m.kind}
            type="button"
            class={`ld-term-feed-btn${
              feedKind === m.kind && !activeCategoryId ? ' is-active' : ''
            }`}
            onClick={() => onNavigateFeed(m.kind, null)}
          >
            {codeEmbed ? `--${m.label}` : m.label}
          </button>
        ))}
        {categoryContext.parentCategory && (
          <>
            <button
              type="button"
              class="ld-term-feed-btn is-active"
              onClick={() => onNavigateFeed('latest', null)}
            >
              #{categoryContext.parentCategory.name} ×
            </button>
            {categoryContext.subcategories.length > 0 && (
              <>
                <button
                  type="button"
                  class={`ld-term-feed-btn${!categoryContext.isSubcategory ? ' is-active' : ''}`}
                  onClick={() => onNavigateFeed('category', categoryContext.parentCategory!.id)}
                >
                  --all
                </button>
                {categoryContext.subcategories.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    class={`ld-term-feed-btn${activeCategoryId === sub.id ? ' is-active' : ''}`}
                    onClick={() => onNavigateFeed('category', sub.id)}
                  >
                    {codeEmbed ? `--${formatSubcategoryLabel(sub, categoryContext.parentCategory)}` : formatSubcategoryLabel(sub, categoryContext.parentCategory)}
                  </button>
                ))}
              </>
            )}
          </>
        )}
        <span class="ld-term-feed-hint">
          {codeEmbed ? 'j/k · Enter · b tree · l lang · ?' : isClaude ? 'j/k · Enter · c modules · ?' : 'j/k · Enter · ?'}
        </span>
      </div>

      {loading && visibleTopics.length === 0 && (
        <div class="ld-term-meta-line" style={{ padding: '12px 0' }}>
          {isClaude
            ? `✻ Reading ${filePath}…`
            : isCodex
              ? `⠋ Scanning symbols in ${filePath}…`
              : `Loading buffer ${filePath}…`}
        </div>
      )}

      {/* ── Code-Embedded Topic Buffer OR Plain CLI List ──────────────── */}
      {codeEmbed ? (
        <div class="ld-term-buffer">
          {!isNvim && (
            <div class="ld-term-tool-call" aria-hidden="true">
              <span class="ld-term-bullet">{isClaude ? '●' : '•'}</span>
              <span class="ld-term-turn-tool">
                {isClaude ? `Read(${filePath})` : `Ran bat -n ${filePath}`}
              </span>
              <span class="ld-term-turn-meta">
                {visibleTopics.length * 2 + headerLines.length + 5} lines
              </span>
            </div>
          )}

          <CodeBlockLines lines={headerLines} />

          <div class="ld-term-list">
            {visibleTopics.map((topic, idx) => {
              const cat = topic.category_id ? categoryMap.get(topic.category_id) : undefined;
              const isSelected = idx === selectedIndex;
              const isRead = readTopicIds.has(topic.id);
              const watchHit =
                settings.watchHighlightEnabled &&
                matchesWatchKeywords(topic.title, settings.watchKeywords);

              const dividerLines =
                idx > 0 && idx % 6 === 0
                  ? getFeedShardDivider(cursorLine++, Math.floor(idx / 6), lang)
                  : null;
              const commentLineNo = cursorLine++;
              const codeLineNo = cursorLine++;
              const relTime = formatRelativeTime(topic.bumped_at || topic.last_posted_at);
              const author = topic.author?.username || 'anon';
              const turns = Math.max(0, topic.posts_count - 1);
              const codeTokens = getFeedEntryCodeTokens(
                topic.id,
                author,
                turns,
                topic.views,
                relTime,
                lang
              );

              return (
                <Fragment key={topic.id}>
                  {dividerLines && <CodeBlockLines lines={dividerLines} />}
                  <div
                    role="button"
                    tabIndex={0}
                    class={`ld-term-code-row${isSelected ? ' is-selected' : ''}${isRead ? ' is-read' : ''}`}
                    data-ld-part="topic-row"
                    data-ld-author={author}
                    data-ld-watch-hit={watchHit ? '1' : undefined}
                    onClick={() => onOpenTopic(topic)}
                    onMouseEnter={() => {
                      onSelectIndex(idx);
                      onPrefetchStart(topic.id);
                    }}
                    onMouseLeave={onPrefetchCancel}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenTopic(topic);
                      }
                    }}
                  >
                    {/* Embedded Post Title Line (inside doc/inline comment) */}
                    <div class="ld-term-code-line ld-term-topic-cmt-line">
                      <span class="ld-term-gutter">{padLineNo(commentLineNo)}</span>
                      <span class="ld-term-diff-sig ld-term-cursor-sig" aria-hidden="true">
                        {isSelected ? promptGlyph : ' '}
                      </span>
                      <div class="ld-term-topic-cmt-body">
                        <span class="ld-term-syn-cmt" aria-hidden="true">
                          {'  '}
                          {cmt.inline}{' '}
                        </span>
                        <TopicUnreadDot topic={topic} />
                        <a
                          class="ld-term-row-title"
                          data-ld-part="topic-title"
                          href={buildTopicUrl(topic.slug || 'topic', topic.id)}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onOpenTopic(topic);
                          }}
                        >
                          {topic.pinned ? '[PIN] ' : ''}
                          {topic.title}
                        </a>
                        {cat && <span class="ld-term-tag">@{cat.name}</span>}
                        <span class="ld-term-row-time">{relTime}</span>
                      </div>
                    </div>

                    {/* Accompanying Dimmed Real Code Statement Line */}
                    <div class="ld-term-code-line ld-term-topic-src-line" aria-hidden="true">
                      <span class="ld-term-gutter">{padLineNo(codeLineNo)}</span>
                      <span class="ld-term-diff-sig">{idx % 5 === 0 ? '+' : ' '}</span>
                      <span class="ld-term-code-src">
                        <SynTokens tokens={codeTokens} />
                      </span>
                    </div>
                  </div>
                </Fragment>
              );
            })}
          </div>

          <CodeBlockLines lines={getFeedFooterLines(cursorLine, lang)} />
        </div>
      ) : (
        <div class="ld-term-list">
          {visibleTopics.map((topic, idx) => {
            const cat = topic.category_id ? categoryMap.get(topic.category_id) : undefined;
            const isSelected = idx === selectedIndex;
            const isRead = readTopicIds.has(topic.id);
            const relTime = formatRelativeTime(topic.bumped_at || topic.last_posted_at);
            const turns = Math.max(0, topic.posts_count - 1);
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
                onClick={() => onOpenTopic(topic)}
                onMouseEnter={() => {
                  onSelectIndex(idx);
                  onPrefetchStart(topic.id);
                }}
                onMouseLeave={onPrefetchCancel}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenTopic(topic);
                  }
                }}
              >
                <span class="ld-term-cursor" aria-hidden="true">
                  {isSelected ? promptGlyph : ' '}
                </span>
                <div class="ld-term-row-main">
                  <div class="ld-term-row-top">
                    <TopicUnreadDot topic={topic} />
                    <a
                      class="ld-term-row-title"
                      data-ld-part="topic-title"
                      href={buildTopicUrl(topic.slug || 'topic', topic.id)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenTopic(topic);
                      }}
                    >
                      {topic.pinned ? '[pinned] ' : ''}
                      {topic.title}
                    </a>
                    {cat && <span class="ld-term-tag">· {cat.name}</span>}
                  </div>
                  <div class="ld-term-row-sub">
                    <span>{relTime}</span>
                    <span>· {turns} messages</span>
                    <span>· @{topic.author?.username || 'anon'}</span>
                    <span>· #{topic.id}</span>
                  </div>
                </div>
                <div class="ld-term-row-right">
                  <span>{topic.views} views</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div style={{ marginTop: '12px' }}>
          <button
            type="button"
            class="ld-term-cmd-btn"
            style={{ borderColor: 'var(--tt-border)' }}
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore
              ? '✻ loading older sessions…'
              : codeEmbed
                ? `${promptGlyph} load more symbols`
                : `${promptGlyph} load older sessions`}
          </button>
        </div>
      )}
    </>
  );
}
