import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { apiUploadImage } from '../services/discourse-api';
import { getThemeRuntime } from '../theme/runtime';
import {
  addUserStickerPack,
  buildAllEmojiPacks,
  clearRecentEmojis,
  loadRecentEmojis,
  loadUserStickerPacks,
  recordRecentEmoji,
  removeUserStickerPack,
} from '../stickers/registry';
import type { LdEmojiEntry, LdEmojiPack, LdUserStickerPack } from '../stickers/types';

export interface EmojiBarProps {
  /** Called with the picked entry; parent inserts `entry.insertText` at cursor. */
  onSelect: (entry: LdEmojiEntry) => void;
  onClose: () => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
  /** Allow image sticker packs (true for replies/topics/chat; false for Boost). */
  includeStickers?: boolean;
  /** Vertical placement relative to its positioned anchor container. */
  placement?: 'above' | 'below';
  /** Optional pack override (defaults to `runtime.stickerPacks`). */
  stickerPacks?: readonly string[];
}

/** Renders a sticker/emoji thumbnail with ordered multi-mirror fallback resilience. */
function StickerThumb({
  url,
  fallbackUrl,
  fallbackUrls,
  label,
  className,
  fallbackGlyph,
}: {
  url: string;
  fallbackUrl?: string;
  fallbackUrls?: string[];
  label: string;
  className?: string;
  fallbackGlyph?: string;
}) {
  const candidates = useMemo(() => {
    const out: string[] = [];
    const add = (u?: string) => {
      if (u && !out.includes(u)) out.push(u);
    };
    add(url);
    if (fallbackUrls) for (const u of fallbackUrls) add(u);
    add(fallbackUrl);
    return out;
  }, [url, fallbackUrl, fallbackUrls]);

  const key = candidates.join('|');
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [key]);

  const currentSrc = candidates[idx];
  if (!currentSrc) {
    return (
      <span class={className} data-ld-sticker-fallback="">
        {fallbackGlyph || label.slice(0, 4)}
      </span>
    );
  }

  return (
    <img
      class={className}
      src={currentSrc}
      alt={label}
      loading="lazy"
      decoding="async"
      onError={() => setIdx((i) => i + 1)}
    />
  );
}

/**
 * Shared Custom Emoji & Sticker Bar component.
 *
 * Uses strictly prefix-free class suffixes (`-em-*`) so attribute substring
 * selectors in `emoji-bar.css` can never cross-match between container, button,
 * icon, and label nodes.
 */
export function EmojiBar({
  onSelect,
  onClose,
  onToast,
  includeStickers = true,
  placement = 'above',
  stickerPacks,
}: EmojiBarProps) {
  const prefix = getThemeRuntime().classPrefix;
  const c = (name: string) => `${prefix}-em-${name}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    []
  );

  const [userPacks, setUserPacks] = useState<LdUserStickerPack[]>(() =>
    includeStickers ? loadUserStickerPacks() : []
  );
  const [recent, setRecent] = useState<LdEmojiEntry[]>(() => loadRecentEmojis());
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [packName, setPackName] = useState('');
  const [urlLines, setUrlLines] = useState('');
  const [uploadingFiles, setUploadingFiles] = useState(false);

  const packs: LdEmojiPack[] = useMemo(
    () =>
      buildAllEmojiPacks({
        includeStickers,
        stickerPacks,
        userPacks,
        recent,
      }),
    [includeStickers, stickerPacks, userPacks, recent]
  );

  // Default to the first built-in sticker pack (e.g. `噜噜18`) when available.
  const defaultPackId = useMemo(() => {
    const builtin = packs.find((p) => p.kind === 'builtin-sticker');
    if (builtin) return builtin.id;
    const nonRecent = packs.find((p) => p.kind !== 'recent');
    return nonRecent?.id || packs[0]?.id || '';
  }, [packs]);

  const [activePackId, setActivePackId] = useState<string>(defaultPackId);

  useEffect(() => {
    if (!packs.some((p) => p.id === activePackId)) {
      setActivePackId(defaultPackId);
    }
  }, [packs, activePackId, defaultPackId]);

  // Keep the active tab comfortably scrolled into view when switching packs.
  useEffect(() => {
    const bar = tabsRef.current;
    if (!bar) return;
    const activeEl = bar.querySelector<HTMLElement>('[aria-selected="true"]');
    activeEl?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  }, [activePackId]);

  // Dismiss on outside mousedown or Escape (stop Escape from closing parent sheet).
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (rootRef.current?.contains(target)) return;
      if (target.closest('[data-ld-emoji-trigger]')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  const activePack = packs.find((p) => p.id === activePackId) || packs[0];

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activePack?.items || [];
    const seen = new Set<string>();
    const hits: LdEmojiEntry[] = [];
    for (const pack of packs) {
      if (pack.kind === 'recent') continue;
      for (const item of pack.items) {
        if (seen.has(item.id)) continue;
        if (
          item.label.toLowerCase().includes(q) ||
          item.insertText.toLowerCase().includes(q) ||
          pack.name.toLowerCase().includes(q)
        ) {
          seen.add(item.id);
          hits.push(item);
        }
      }
    }
    return hits.slice(0, 120);
  }, [query, activePack, packs]);

  // Separate large stickers (4-col 64px) from inline emojis (7-col 24px) so
  // mixed views (`最近` & global search) never overflow or misalign rows.
  const { stickerItems, inlineItems } = useMemo(() => {
    const stickers: LdEmojiEntry[] = [];
    const inlines: LdEmojiEntry[] = [];
    for (const item of visibleItems) {
      if (item.kind === 'sticker') stickers.push(item);
      else inlines.push(item);
    }
    return { stickerItems: stickers, inlineItems: inlines };
  }, [visibleItems]);

  const isRecentTab = !query.trim() && activePack?.kind === 'recent';
  const isMixed = stickerItems.length > 0 && inlineItems.length > 0;

  const handlePick = (entry: LdEmojiEntry) => {
    setRecent(recordRecentEmoji(entry));
    onSelect(entry);
  };

  const handleCreateFromUrls = () => {
    const name = packName.trim() || '自定义表情';
    const urls = urlLines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^https?:\/\/|^upload:\/\//i.test(line));
    if (urls.length === 0) {
      onToast?.('请至少输入 1 条有效图片链接（https:// 或 upload://）', 'warning');
      return;
    }
    const next = addUserStickerPack({
      name,
      displaySize: 120,
      items: urls.map((url, idx) => ({
        label: `${name}-${String(idx + 1).padStart(2, '0')}`,
        url,
      })),
    });
    setUserPacks(next);
    setActivePackId(`custom:${next[0].id}`);
    setPackName('');
    setUrlLines('');
    setCreating(false);
    onToast?.(`已添加自定义表情组「${name}」（${urls.length} 张）`, 'success');
  };

  const handleUploadPackFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    setUploadingFiles(true);
    try {
      const uploaded: Array<{ label: string; url: string }> = [];
      const baseName = packName.trim() || '我的表情';
      for (let i = 0; i < files.length; i += 1) {
        const res = await apiUploadImage(files[i]);
        if (!mountedRef.current) return;
        const url = res.url || res.short_url || '';
        if (url) {
          const stem = files[i].name.replace(/\.[^.]+$/, '') || `${baseName}-${i + 1}`;
          uploaded.push({ label: stem, url });
        }
      }
      if (!mountedRef.current) return;
      if (uploaded.length === 0) {
        onToast?.('没有成功上传任何图片', 'error');
        return;
      }
      const next = addUserStickerPack({
        name: baseName,
        displaySize: 120,
        items: uploaded,
      });
      setUserPacks(next);
      setActivePackId(`custom:${next[0].id}`);
      setPackName('');
      setUrlLines('');
      setCreating(false);
      onToast?.(`已上传并创建「${baseName}」（${uploaded.length} 张）`, 'success');
    } catch (err) {
      if (mountedRef.current) {
        onToast?.(err instanceof Error ? err.message : '上传自定义表情失败', 'error');
      }
    } finally {
      if (mountedRef.current) setUploadingFiles(false);
    }
  };

  const handleDeletePack = (pack: LdEmojiPack) => {
    const next = removeUserStickerPack(pack.id);
    setUserPacks(next);
    onToast?.(`已移除表情组「${pack.name}」`, 'default');
  };

  const scrollTabsBy = (delta: number) => {
    tabsRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const renderCell = (item: LdEmojiEntry) => {
    const asSticker = item.kind === 'sticker';
    return (
      <button
        key={item.id}
        type="button"
        class={`${prefix}-emoji-cell${asSticker ? ' is-sticker' : ''}`}
        title={item.label}
        aria-label={item.label}
        onClick={() => handlePick(item)}
      >
        {item.kind === 'unicode' ? (
          <span class={c('glyph')}>{item.glyph}</span>
        ) : (
          <StickerThumb
            url={item.url || ''}
            fallbackUrl={item.fallbackUrl}
            fallbackUrls={item.fallbackUrls}
            label={item.label}
            className={asSticker ? `${prefix}-sticker-img` : c('simg')}
          />
        )}
      </button>
    );
  };

  return (
    <div
      ref={rootRef}
      class={`${prefix}-emoji-popover${placement === 'below' ? ' is-below' : ''}`}
      data-ld-part="emoji-bar"
      role="dialog"
      aria-label="表情与贴纸栏"
      onClick={(e) => e.stopPropagation()}
    >
      <div class={c('hdr')}>
        <input
          type="search"
          class={c('srch')}
          placeholder={creating ? '新建自定义表情组…' : `搜索表情（${activePack?.name || '全部'}）…`}
          value={query}
          disabled={creating}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
        {includeStickers && (
          <button
            type="button"
            class={`${c('hbtn')}${creating ? ' is-active' : ''}`}
            onClick={() => setCreating((v) => !v)}
            title={creating ? '返回表情列表' : '添加自定义表情组'}
          >
            {creating ? '返回' : '+ 自定义'}
          </button>
        )}
      </div>

      {creating ? (
        <div class={c('cbox')}>
          <input
            type="text"
            class={c('cin')}
            placeholder="表情组名称（例如：猫猫动图）"
            value={packName}
            onInput={(e) => setPackName((e.target as HTMLInputElement).value)}
          />
          <textarea
            class={c('cta')}
            rows={4}
            placeholder={'粘贴图片/GIF 链接（每行一条 https://...）\n或点击下方按钮直接上传本地表情图片'}
            value={urlLines}
            onInput={(e) => setUrlLines((e.target as HTMLTextAreaElement).value)}
          />
          <div class={c('cact')}>
            <input
              ref={uploadRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                void handleUploadPackFiles((e.target as HTMLInputElement).files);
                (e.target as HTMLInputElement).value = '';
              }}
            />
            <button
              type="button"
              class={c('hbtn')}
              disabled={uploadingFiles}
              onClick={() => uploadRef.current?.click()}
            >
              {uploadingFiles ? '上传中…' : '上传本地图片'}
            </button>
            <button
              type="button"
              class={`${c('hbtn')} is-primary`}
              disabled={uploadingFiles || !urlLines.trim()}
              onClick={handleCreateFromUrls}
            >
              保存链接组
            </button>
          </div>
        </div>
      ) : (
        <div class={`${prefix}-emoji-body`}>
          {visibleItems.length === 0 ? (
            <div class={c('empty')}>未找到匹配的表情</div>
          ) : (
            <div class={c('stack')}>
              {isRecentTab && (
                <div class={c('shdr')}>
                  <span>最近使用（{visibleItems.length}）</span>
                  <button
                    type="button"
                    class={c('clr')}
                    onClick={() => {
                      setRecent(clearRecentEmojis());
                      onToast?.('已清空最近使用表情', 'default');
                    }}
                  >
                    清空
                  </button>
                </div>
              )}

              {inlineItems.length > 0 && (
                <div class={c('grp')}>
                  {isMixed && (
                    <div class={c('gtitle')}>{query.trim() ? '匹配表情' : '常用与站点表情'}</div>
                  )}
                  <div class={c('grid')}>{inlineItems.map(renderCell)}</div>
                </div>
              )}

              {stickerItems.length > 0 && (
                <div class={c('grp')}>
                  {isMixed && (
                    <div class={c('gtitle')}>{query.trim() ? '匹配贴纸' : '大表情贴纸'}</div>
                  )}
                  <div class={`${c('grid')} is-sticker`}>{stickerItems.map(renderCell)}</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div class={c('tbar')}>
        <button
          type="button"
          class={c('tarr')}
          aria-label="向左滚动表情组"
          title="向左滚动"
          onClick={() => scrollTabsBy(-150)}
        >
          ‹
        </button>
        <div
          ref={tabsRef}
          class={c('tscroll')}
          role="tablist"
          aria-label="表情分组"
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.preventDefault();
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
        >
          {packs.map((pack) => {
            const active = !creating && activePack?.id === pack.id;
            return (
              <div key={pack.id} class={c('twrap')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  class={`${c('tbtn')}${active ? ' is-active' : ''}`}
                  title={`${pack.name}（${pack.items.length}）`}
                  onClick={() => {
                    setCreating(false);
                    setQuery('');
                    setActivePackId(pack.id);
                  }}
                >
                  {pack.iconUrl ? (
                    <StickerThumb
                      url={pack.iconUrl}
                      fallbackUrl={pack.iconFallbackUrl}
                      fallbackUrls={pack.iconFallbackUrls}
                      label={pack.name}
                      fallbackGlyph="🖼"
                      className={`${prefix}-emoji-tab-icon`}
                    />
                  ) : (
                    <span class={c('tgly')}>{pack.iconGlyph || '☺'}</span>
                  )}
                  <span class={c('tname')}>{pack.name}</span>
                </button>
                {pack.editable && (
                  <button
                    type="button"
                    class={c('tdel')}
                    title={`删除表情组「${pack.name}」`}
                    aria-label={`删除 ${pack.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeletePack(pack);
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          class={c('tarr')}
          aria-label="向右滚动表情组"
          title="向右滚动"
          onClick={() => scrollTabsBy(150)}
        >
          ›
        </button>
      </div>
    </div>
  );
}
