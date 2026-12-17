import { memo } from '@ld-shared/utils/memo';
import type { LdCategory, LdPostItem, LdSettings, LdTopicDetail } from '@ld-shared/types/discourse';
import { buildTopicMarkdown, downloadMarkdown } from '@ld-shared/utils/export-md';
import {
  IconBookmark,
  IconBookOpen,
  IconChevronDown,
  IconChevronUp,
  IconClose,
  IconDownload,
  IconExpand,
  IconExternal,
  IconPlay,
  IconSearch,
} from '../Icons';

export interface TopicSheetHeaderProps {
  detail: LdTopicDetail | null;
  posts: LdPostItem[];
  opPost?: LdPostItem;
  category?: LdCategory;
  settings: LdSettings;
  stickyTitle: boolean;
  searchOpen: boolean;
  onlyOp: boolean;
  focusReader: boolean;
  autoReadRunning?: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  progressRef: { current: HTMLDivElement | null };
  onClose: () => void;
  onPrevTopic: () => void;
  onNextTopic: () => void;
  onToggleSearch: () => void;
  onToggleOnlyOp: () => void;
  onToggleFocusReader: () => void;
  onToggleAutoRead?: () => void;
  onToggleBookmark: (post: LdPostItem) => void;
  onToggleExpand: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/**
 * Reading-sheet toolbar: navigation, sticky title, and the action cluster
 * (search, OP-only, bookmark, export, width, open-native).
 *
 * Extracted from TopicSheet so the sheet file only owns data flow; every prop
 * here is a value or a stable callback, so memo actually holds.
 */
export const TopicSheetHeader = memo(function TopicSheetHeader({
  detail,
  posts,
  opPost,
  category,
  settings,
  stickyTitle,
  searchOpen,
  onlyOp,
  focusReader,
  autoReadRunning = false,
  hasPrev,
  hasNext,
  progressRef,
  onClose,
  onPrevTopic,
  onNextTopic,
  onToggleSearch,
  onToggleOnlyOp,
  onToggleFocusReader,
  onToggleAutoRead,
  onToggleBookmark,
  onToggleExpand,
  onToast,
}: TopicSheetHeaderProps) {
  return (
    <div class="ld-apple-sheet-header" data-ld-part="sheet-header">
      <div class="ld-apple-sheet-header-left">
        <button type="button" class="ld-apple-icon-btn" onClick={onClose} title="关闭 (Esc)" aria-label="关闭话题">
          <IconClose size={17} />
        </button>
        <button
          type="button"
          class="ld-apple-icon-btn"
          disabled={!hasPrev}
          onClick={onPrevTopic}
          title="上一篇 ([)"
          aria-label="上一篇话题"
        >
          <IconChevronUp size={16} />
        </button>
        <button
          type="button"
          class="ld-apple-icon-btn"
          disabled={!hasNext}
          onClick={onNextTopic}
          title="下一篇 (])"
          aria-label="下一篇话题"
        >
          <IconChevronDown size={16} />
        </button>
      </div>

      <div
        class={`ld-apple-sheet-header-title ${stickyTitle ? 'is-visible' : ''}`}
        aria-hidden={!stickyTitle}
      >
        {detail?.title || ''}
      </div>

      <div class="ld-apple-sheet-header-right">
        <button
          type="button"
          class={`ld-apple-icon-btn ${searchOpen ? 'is-active' : ''}`}
          onClick={onToggleSearch}
          title="帖内搜索或跳转楼层 (F)"
          aria-label="帖内搜索"
        >
          <IconSearch size={15} />
        </button>
        <button
          type="button"
          class={`ld-apple-chip-btn ${onlyOp ? 'is-active' : ''}`}
          onClick={onToggleOnlyOp}
          title="只看楼主发言"
        >
          只看楼主
        </button>
        {opPost && (
          <button
            type="button"
            class={`ld-apple-icon-btn ${opPost.bookmarked ? 'is-active' : ''}`}
            onClick={() => onToggleBookmark(opPost)}
            title={opPost.bookmarked ? '取消书签' : '收藏到书签'}
            aria-label={opPost.bookmarked ? '取消书签' : '收藏到书签'}
          >
            <IconBookmark size={15} filled={opPost.bookmarked} />
          </button>
        )}
        {detail && (
          <button
            type="button"
            class="ld-apple-icon-btn"
            onClick={() => {
              const md = buildTopicMarkdown(detail, posts, settings.defaultMdExportMode, category);
              downloadMarkdown(detail.title, md);
              onToast('已导出 Markdown 文件', 'success');
            }}
            title="导出 Markdown (S)"
            aria-label="导出 Markdown"
          >
            <IconDownload size={15} />
          </button>
        )}
        {onToggleAutoRead && (
          <button
            type="button"
            class={`ld-apple-chip-btn ${autoReadRunning ? 'is-active' : ''}`}
            data-ld-part="autoread-trigger"
            onClick={onToggleAutoRead}
            title={autoReadRunning ? '自动浏览运行中 (Alt+Shift+A)' : '自动浏览（当前话题 / 随机话题 · Alt+Shift+A）'}
            aria-label="自动浏览"
            aria-pressed={autoReadRunning}
          >
            <IconPlay size={12} />
            <span>自动浏览</span>
          </button>
        )}
        <button
          type="button"
          class={`ld-apple-icon-btn ${focusReader ? 'is-active' : ''}`}
          onClick={onToggleFocusReader}
          title={focusReader ? '退出专注阅读模式 (Ctrl+Alt+R)' : '专注阅读模式 (Ctrl+Alt+R)'}
          aria-label="切换专注阅读模式"
          aria-pressed={focusReader}
        >
          <IconBookOpen size={15} />
        </button>
        <button
          type="button"
          class={`ld-apple-icon-btn ${settings.topicSheetExpanded ? 'is-active' : ''}`}
          onClick={onToggleExpand}
          title="切换阅读宽幅 (W)"
          aria-label="切换阅读宽幅"
        >
          <IconExpand size={15} />
        </button>
        {detail && (
          <a
            class="ld-apple-icon-btn"
            href={`/t/${detail.slug}/${detail.id}`}
            target="_blank"
            rel="noopener noreferrer"
            title="新标签页打开原帖"
            aria-label="新标签页打开原帖"
          >
            <IconExternal size={15} />
          </a>
        )}
      </div>

      <div ref={progressRef} class="ld-apple-progress-line" />
    </div>
  );
});

export interface InPostSearchProps {
  open: boolean;
  term: string;
  inputRef: { current: HTMLInputElement | null };
  onChange: (value: string) => void;
  onJump: (floor: number) => void;
  onClose: () => void;
}

const FLOOR_RE = /^#?(\d+)$/;

export const InPostSearch = memo(function InPostSearch({
  open,
  term,
  inputRef,
  onChange,
  onJump,
  onClose,
}: InPostSearchProps) {
  if (!open) return null;
  const match = FLOOR_RE.exec(term.trim());
  return (
    <div class="ld-apple-inpost-search">
      <IconSearch size={14} />
      <input
        ref={inputRef}
        class="ld-apple-input"
        style={{ flex: 1, height: '30px' }}
        placeholder="输入关键词筛选楼层，或输入 #楼层号（如 #25）回车直达…"
        aria-label="帖内搜索或楼层跳转"
        value={term}
        onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && match) {
            e.preventDefault();
            onJump(parseInt(match[1], 10));
          }
        }}
      />
      {match && (
        <button
          type="button"
          class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
          onClick={() => onJump(parseInt(match[1], 10))}
        >
          跳转
        </button>
      )}
      <button
        type="button"
        class="ld-apple-icon-btn"
        style={{ width: '28px', height: '28px' }}
        onClick={onClose}
        aria-label="关闭帖内搜索"
      >
        <IconClose size={14} />
      </button>
    </div>
  );
});
