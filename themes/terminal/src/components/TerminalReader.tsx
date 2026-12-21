import { Fragment } from 'preact';
import type {
  LdCategory,
  LdCurrentUser,
  LdPostItem,
  LdSettings,
  LdSiteCapabilities,
  LdTopicDetail,
  ToastMessage,
} from '@ld-shared/types/discourse';
import type { PostStreamGap } from '@ld-shared/utils/post-stream';
import { formatRelativeTime } from '@ld-shared/utils/format';
import { classifySpamPost } from '@ld-shared/features/spam-filter';
import { isUserBlocked } from '@ld-shared/features/ban-and-mark';
import { PollCard } from '@ld-shared/ui/PollCard';
import { SpamFoldBar } from '@ld-shared/ui/SpamFoldBar';
import { PostGapBar, PostTailLoader } from '@ld-shared/ui/PostGapBar';
import { PostReadDot } from '@ld-shared/ui/UnreadDot';
import { UserCardPopover } from '@ld-shared/ui/UserCardPopover';
import { PostActionBar } from '@ld-shared/ui/PostActionBar';
import {
  buildTopicFilePath,
  getCommentPrefix,
  getInterPostCodeLines,
  getTopicFooterLines,
  getTopicHeaderLines,
  getTopicOpSignatureLines,
  type CodeLang,
  type TerminalVariant,
} from '../codeDisguise';
import { CodeBlockLines, padLineNo } from './CodeLines';

interface TerminalReaderProps {
  variant: TerminalVariant;
  lang: CodeLang;
  codeEmbed: boolean;
  showThinking: boolean;
  topicId: number;
  detail: LdTopicDetail | null;
  posts: LdPostItem[];
  activeCat: LdCategory | null;
  opUsername: string;
  user: LdCurrentUser | null;
  settings: LdSettings;
  capabilities: LdSiteCapabilities;
  leadingGap: PostStreamGap | null;
  gapsBeforePostId: Map<number, PostStreamGap>;
  trailingCount: number;
  loadingMore: boolean;
  expandedSpamIds: Set<number>;
  revealedBanIds: Set<number>;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<LdSettings>) => void;
  onToggleCodeEmbed: () => void;
  onExpandGap: (gap: PostStreamGap, edge: 'start' | 'end') => void;
  onJumpFirst: () => void;
  onLoadMore: () => void;
  onPatchPost: (postId: number, patch: Partial<LdPostItem>) => void;
  onReplyTo: (username: string) => void;
  onExpandSpam: (postId: number) => void;
  onRevealBan: (postId: number) => void;
  onToast: (text: string, tone?: ToastMessage['tone']) => void;
}

export function TerminalReader({
  variant,
  lang,
  codeEmbed,
  showThinking,
  topicId,
  detail,
  posts,
  activeCat,
  opUsername,
  user,
  settings,
  capabilities,
  leadingGap,
  gapsBeforePostId,
  trailingCount,
  loadingMore,
  expandedSpamIds,
  revealedBanIds,
  onClose,
  onUpdateSettings,
  onToggleCodeEmbed,
  onExpandGap,
  onJumpFirst,
  onLoadMore,
  onPatchPost,
  onReplyTo,
  onExpandSpam,
  onRevealBan,
  onToast,
}: TerminalReaderProps) {
  const isClaude = variant === 'claude';
  const isCodex = variant === 'codex';
  const isNvim = variant === 'nvim';
  const promptGlyph = isClaude ? '❯' : isCodex ? '›' : ':';
  const filePath = buildTopicFilePath(topicId, activeCat?.slug || null, lang);
  const cmt = getCommentPrefix(lang);
  const headerLines = getTopicHeaderLines(filePath, topicId, lang);

  let lineCursor = headerLines.length + 1;

  return (
    <section data-ld-part="sheet-panel" data-ld-topic-owner={opUsername}>
      <div class="ld-term-thread-bar">
        <div class="ld-term-thread-left">
          <button
            type="button"
            class="ld-term-cmd-btn"
            style={{ borderColor: 'var(--tt-border)' }}
            onClick={onClose}
          >
            ← Esc
          </button>
          <span class="ld-term-file-badge">
            {codeEmbed || isNvim
              ? filePath
              : isClaude
                ? `Resume #${topicId} · ${detail?.posts_count || posts.length} messages`
                : `session #${topicId} · ${detail?.posts_count || posts.length} turns`}
          </span>
        </div>
        <div class="ld-term-thread-right">
          {(codeEmbed || isNvim) && (
            <>
              <span class="ld-term-meta-line">
                #{topicId} · {detail?.posts_count || posts.length} turns · {detail?.views || 0} reads
              </span>
              <button
                type="button"
                class={`ld-term-cmd-btn${codeEmbed ? ' is-active' : ''}`}
                title="Toggle Code-Embedded Disguise (key: x)"
                onClick={onToggleCodeEmbed}
              >
                {codeEmbed ? '--embed=code' : '--embed=off'}
              </button>
            </>
          )}
          <button
            type="button"
            class={`ld-term-cmd-btn${settings.onlyOP ? ' is-active' : ''}`}
            onClick={() => onUpdateSettings({ onlyOP: !settings.onlyOP })}
          >
            {settings.onlyOP ? '--only-op' : '--all-turns'}
          </button>
        </div>
      </div>

      {codeEmbed && !isNvim && (
        <div class="ld-term-tool-call" aria-hidden="true">
          <span class="ld-term-bullet">{isClaude ? '●' : '•'}</span>
          <span class="ld-term-turn-tool">
            {isClaude ? `Read(${filePath})` : `Edited ${filePath} (+${posts.length * 4} -2)`}
          </span>
          <span class="ld-term-turn-meta">
            {isClaude ? 'utf-8 · LF' : `@@ -1,6 +1,${posts.length * 6 + 10} @@`}
          </span>
        </div>
      )}

      {codeEmbed && <CodeBlockLines lines={headerLines} />}

      {leadingGap && (
        <PostGapBar
          gap={leadingGap}
          isLeading
          loading={loadingMore}
          onExpand={(g, edge) => onExpandGap(g, edge)}
          onJumpFirst={onJumpFirst}
        />
      )}

      {posts.map((post) => {
        const gapBefore = gapsBeforePostId.get(post.id);
        const isOp = post.username === opUsername;
        if (settings.onlyOP && !isOp) return null;
        const blocked = isUserBlocked(post.username, settings);
        if (blocked && settings.banMode === 'remove') return null;
        const spam = classifySpamPost(post.cooked, settings, post.post_number);
        const isSpamFolded = spam.isSpam && !expandedSpamIds.has(post.id);
        const isBanFolded = blocked && !revealedBanIds.has(post.id);

        if (post.post_number === 1) {
          const openLine = lineCursor++;
          const titleLine = lineCursor++;
          const metaLine = lineCursor++;
          const bodyLine = lineCursor++;
          const closeLine = lineCursor++;
          const sigLines = getTopicOpSignatureLines(lineCursor, topicId, post.username, lang);
          lineCursor += sigLines.length;

          return (
            <Fragment key={post.id}>
              {codeEmbed ? (
                <div
                  class="ld-term-code-op"
                  data-ld-part="post-block"
                  data-post-number={post.post_number}
                  data-post-username={post.username}
                  data-ld-is-op="1"
                >
                  <div class="ld-term-code-line" aria-hidden="true">
                    <span class="ld-term-gutter">{padLineNo(openLine)}</span>
                    <span class="ld-term-diff-sig"> </span>
                    <span class="ld-term-code-src ld-term-syn-cmt">{cmt.blockOpen}</span>
                  </div>

                  <div class="ld-term-code-line ld-term-op-title-row">
                    <span class="ld-term-gutter">{padLineNo(titleLine)}</span>
                    <span class="ld-term-diff-sig"> </span>
                    <h1 class="ld-term-code-h1" data-ld-part="article-title">
                      <span class="ld-term-syn-cmt" aria-hidden="true">
                        {` ${cmt.blockLine} `}
                      </span>
                      <span class="ld-term-syn-kw" aria-hidden="true">
                        @title{' '}
                      </span>
                      <span>{detail?.title || 'Loading buffer…'}</span>
                    </h1>
                  </div>

                  <div class="ld-term-code-line ld-term-op-meta-row">
                    <span class="ld-term-gutter">{padLineNo(metaLine)}</span>
                    <span class="ld-term-diff-sig"> </span>
                    <div class="ld-term-code-meta">
                      <span class="ld-term-syn-cmt" aria-hidden="true">
                        {` ${cmt.blockLine} `}
                      </span>
                      <span class="ld-term-syn-kw" aria-hidden="true">
                        @author
                      </span>
                      <UserCardPopover
                        username={post.username}
                        displayName={post.name || post.username}
                        avatarTemplate={post.avatar_template}
                        settings={settings}
                        onUpdateSettings={onUpdateSettings}
                      />
                      <span class="ld-term-syn-cmt">
                        #1 · {formatRelativeTime(post.created_at)}
                      </span>
                      <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                    </div>
                  </div>

                  <div class="ld-term-code-post-body">
                    <span class="ld-term-gutter">{padLineNo(bodyLine)}</span>
                    <span class="ld-term-diff-sig"> </span>
                    <span class="ld-term-cmt-rail" aria-hidden="true">
                      {cmt.blockLine}
                    </span>
                    <div class="ld-term-post-col">
                      <div
                        class="ld-term-prose cooked"
                        data-ld-part="prose"
                        dangerouslySetInnerHTML={{ __html: post.cooked }}
                      />
                      {post.polls && post.polls.length > 0 && (
                        <div style={{ marginTop: '8px' }}>
                          {post.polls.map((poll) => (
                            <PollCard key={poll.name} postId={post.id} poll={poll} onToast={onToast} />
                          ))}
                        </div>
                      )}
                      <div class="ld-term-code-lens">
                        <PostActionBar
                          post={post}
                          capabilities={capabilities}
                          onPatch={onPatchPost}
                          onReply={() => onReplyTo(post.username)}
                          onToast={onToast}
                        />
                      </div>
                    </div>
                  </div>

                  <div class="ld-term-code-line" aria-hidden="true">
                    <span class="ld-term-gutter">{padLineNo(closeLine)}</span>
                    <span class="ld-term-diff-sig"> </span>
                    <span class="ld-term-code-src ld-term-syn-cmt">{` ${cmt.blockClose}`}</span>
                  </div>

                  <CodeBlockLines lines={sigLines} />
                </div>
              ) : (
                <div
                  class="ld-term-user-prompt"
                  data-ld-part="post-block"
                  data-post-number={post.post_number}
                  data-post-username={post.username}
                  data-ld-is-op="1"
                >
                  <div class="ld-term-user-top">
                    <span class="ld-term-user-glyph" aria-hidden="true">
                      {promptGlyph}
                    </span>
                    <h1 class="ld-term-user-h1" data-ld-part="article-title">
                      {detail?.title || 'Loading session…'}
                    </h1>
                    <div class="ld-term-turn-meta">
                      <UserCardPopover
                        username={post.username}
                        displayName={post.name || post.username}
                        avatarTemplate={post.avatar_template}
                        settings={settings}
                        onUpdateSettings={onUpdateSettings}
                      />
                      <span>
                        #1 · {formatRelativeTime(post.created_at)}
                      </span>
                      <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                    </div>
                  </div>
                  <div class="ld-term-user-body">
                    <div
                      class="ld-term-prose cooked"
                      data-ld-part="prose"
                      dangerouslySetInnerHTML={{ __html: post.cooked }}
                    />
                    {post.polls && post.polls.length > 0 && (
                      <div style={{ marginTop: '8px' }}>
                        {post.polls.map((poll) => (
                          <PollCard key={poll.name} postId={post.id} poll={poll} onToast={onToast} />
                        ))}
                      </div>
                    )}
                    <div class="ld-term-actions">
                      <PostActionBar
                        post={post}
                        capabilities={capabilities}
                        onPatch={onPatchPost}
                        onReply={() => onReplyTo(post.username)}
                        onToast={onToast}
                      />
                    </div>
                  </div>
                </div>
              )}
            </Fragment>
          );
        }

        // ── Replies (#2, #3, ...) ──────────────────────────────────────
        const showHunk = codeEmbed && !isNvim && post.post_number % 4 === 1;
        const headLineNo = lineCursor++;
        const bodyLineNo = lineCursor++;
        const closeLineNo = lineCursor++;
        const afterLines = codeEmbed
          ? getInterPostCodeLines(lineCursor, post.post_number, post.username, lang, !isNvim)
          : [];
        lineCursor += afterLines.length;

        return (
          <Fragment key={post.id}>
            {gapBefore && (
              <PostGapBar
                gap={gapBefore}
                loading={loadingMore}
                onExpand={(g, edge) => onExpandGap(g, edge)}
              />
            )}
            {isBanFolded ? (
              <SpamFoldBar
                username={post.username}
                postNumber={post.post_number}
                reason="已屏蔽用户"
                preview=""
                onExpand={() => onRevealBan(post.id)}
              />
            ) : isSpamFolded ? (
              <SpamFoldBar
                username={post.username}
                postNumber={post.post_number}
                reason={spam.reason || '短水回复'}
                preview={spam.preview}
                onExpand={() => onExpandSpam(post.id)}
              />
            ) : codeEmbed ? (
              <article
                class="ld-term-code-turn"
                data-ld-part="post-block"
                data-post-number={post.post_number}
                data-post-username={post.username}
                data-ld-is-op={isOp ? '1' : undefined}
              >
                {showThinking && post.post_number % 5 === 0 && !isNvim && (
                  <div class="ld-term-thinking" aria-hidden="true">
                    {isClaude
                      ? `✻ Thought for ${(post.post_number % 4) + 2}s`
                      : `• reasoning (${(post.post_number % 4) + 2}s)`}
                  </div>
                )}

                {showHunk && (
                  <div class="ld-term-diff-hunk" aria-hidden="true">
                    {isClaude ? (
                      <>
                        <span class="ld-term-bullet">●</span>{' '}
                        <span class="ld-term-turn-tool">Edit({filePath})</span>
                        <span class="ld-term-turn-meta">
                          +{(post.post_number % 4) + 2} -1 lines
                        </span>
                      </>
                    ) : (
                      <span class="ld-term-syn-type">
                        @@ -{headLineNo},4 +{headLineNo},8 @@ handle_session_{topicId}
                      </span>
                    )}
                  </div>
                )}

                <div class={`ld-term-code-line ld-term-reply-head${isOp ? ' is-op' : ''}`}>
                  <span class="ld-term-gutter">{padLineNo(headLineNo)}</span>
                  <span class="ld-term-diff-sig">{isOp ? '+' : ' '}</span>
                  <div class="ld-term-code-meta">
                    <span class="ld-term-syn-cmt" aria-hidden="true">
                      {'  '}
                      {cmt.blockOpen} {isOp ? '@op' : '@note'}#{post.post_number}
                    </span>
                    <UserCardPopover
                      username={post.username}
                      displayName={post.name || post.username}
                      avatarTemplate={post.avatar_template}
                      settings={settings}
                      onUpdateSettings={onUpdateSettings}
                    />
                    <span class="ld-term-syn-cmt">· {formatRelativeTime(post.created_at)}</span>
                    <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                  </div>
                </div>

                <div class="ld-term-code-post-body ld-term-code-reply-body">
                  <span class="ld-term-gutter">{padLineNo(bodyLineNo)}</span>
                  <span class="ld-term-diff-sig">{isOp ? '+' : ' '}</span>
                  <span class="ld-term-cmt-rail ld-term-cmt-rail-indent" aria-hidden="true">
                    {cmt.blockLine}
                  </span>
                  <div class="ld-term-post-col">
                    <div
                      class="ld-term-prose cooked"
                      data-ld-part="prose"
                      dangerouslySetInnerHTML={{ __html: post.cooked }}
                    />
                    {post.polls && post.polls.length > 0 && (
                      <div style={{ marginTop: '6px' }}>
                        {post.polls.map((poll) => (
                          <PollCard
                            key={poll.name}
                            postId={post.id}
                            poll={poll}
                            onToast={onToast}
                          />
                        ))}
                      </div>
                    )}
                    <div class="ld-term-code-lens">
                      <PostActionBar
                        post={post}
                        capabilities={capabilities}
                        onPatch={onPatchPost}
                        onReply={() => onReplyTo(post.username)}
                        onToast={onToast}
                      />
                    </div>
                  </div>
                </div>

                <div class="ld-term-code-line" aria-hidden="true">
                  <span class="ld-term-gutter">{padLineNo(closeLineNo)}</span>
                  <span class="ld-term-diff-sig"> </span>
                  <span class="ld-term-code-src ld-term-syn-cmt">{`  ${cmt.blockClose}`}</span>
                </div>

                <CodeBlockLines lines={afterLines} />
              </article>
            ) : isOp ? (
              <article
                class="ld-term-user-prompt ld-term-user-followup"
                data-ld-part="post-block"
                data-post-number={post.post_number}
                data-post-username={post.username}
                data-ld-is-op="1"
              >
                <div class="ld-term-user-top">
                  <span class="ld-term-user-glyph" aria-hidden="true">
                    {promptGlyph}
                  </span>
                  <UserCardPopover
                    username={post.username}
                    displayName={post.name || post.username}
                    avatarTemplate={post.avatar_template}
                    settings={settings}
                    onUpdateSettings={onUpdateSettings}
                  />
                  <div class="ld-term-turn-meta">
                    <span>
                      #{post.post_number} · {formatRelativeTime(post.created_at)}
                    </span>
                    <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                  </div>
                </div>
                <div class="ld-term-user-body">
                  <div
                    class="ld-term-prose cooked"
                    data-ld-part="prose"
                    dangerouslySetInnerHTML={{ __html: post.cooked }}
                  />
                  {post.polls && post.polls.length > 0 && (
                    <div style={{ marginTop: '6px' }}>
                      {post.polls.map((poll) => (
                        <PollCard
                          key={poll.name}
                          postId={post.id}
                          poll={poll}
                          onToast={onToast}
                        />
                      ))}
                    </div>
                  )}
                  <div class="ld-term-actions">
                    <PostActionBar
                      post={post}
                      capabilities={capabilities}
                      onPatch={onPatchPost}
                      onReply={() => onReplyTo(post.username)}
                      onToast={onToast}
                    />
                  </div>
                </div>
              </article>
            ) : (
              <article
                class="ld-term-turn"
                data-ld-part="post-block"
                data-post-number={post.post_number}
                data-post-username={post.username}
              >
                {showThinking && (post.post_number === 2 || post.post_number % 4 === 0) && (
                  isClaude ? (
                    <div class="ld-term-thinking">
                      ✻ Brewed for {(post.post_number % 4) + 2}s
                    </div>
                  ) : isCodex ? (
                    <div class="ld-term-codex-trace" aria-hidden="true">
                      <div>
                        <span class="ld-term-bullet">•</span>{' '}
                        <span class="ld-term-trace-verb">Explored</span>
                      </div>
                      <div class="ld-term-trace-sub">
                        <span class="ld-term-tree">└</span> Read thread/#{topicId} (@{post.username})
                      </div>
                    </div>
                  ) : null
                )}
                <div class="ld-term-turn-head">
                  <span class="ld-term-bullet" aria-hidden="true">
                    {isClaude ? '●' : '•'}
                  </span>
                  <UserCardPopover
                    username={post.username}
                    displayName={post.name || post.username}
                    avatarTemplate={post.avatar_template}
                    settings={settings}
                    onUpdateSettings={onUpdateSettings}
                  />
                  <div class="ld-term-turn-meta">
                    <span>
                      #{post.post_number} · {formatRelativeTime(post.created_at)}
                    </span>
                    <PostReadDot read={post.read} loggedIn={Boolean(user)} />
                  </div>
                </div>

                <div class="ld-term-turn-body">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      class="ld-term-prose cooked"
                      data-ld-part="prose"
                      dangerouslySetInnerHTML={{ __html: post.cooked }}
                    />
                    {post.polls && post.polls.length > 0 && (
                      <div style={{ marginTop: '6px' }}>
                        {post.polls.map((poll) => (
                          <PollCard
                            key={poll.name}
                            postId={post.id}
                            poll={poll}
                            onToast={onToast}
                          />
                        ))}
                      </div>
                    )}
                    <div class="ld-term-actions">
                      <PostActionBar
                        post={post}
                        capabilities={capabilities}
                        onPatch={onPatchPost}
                        onReply={() => onReplyTo(post.username)}
                        onToast={onToast}
                      />
                    </div>
                  </div>
                </div>
              </article>
            )}
          </Fragment>
        );
      })}

      {codeEmbed && posts.length > 0 && (
        <CodeBlockLines lines={getTopicFooterLines(lineCursor, topicId, lang)} />
      )}

      <PostTailLoader
        trailingCount={trailingCount}
        loading={loadingMore}
        onLoadMore={onLoadMore}
      />
    </section>
  );
}
