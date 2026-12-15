/* ==========================================================================
   Spam / Water-Post Auto-Collapse Engine (from czm15053/im)
   - Two-layer funnel: short replies (<= spamMaxLength) matching short keywords,
     or exact/substring match against global spam keywords.
   - Safe text stripping (ignores quotes, images, code blocks).
   - Works both as a pure check in Preact renderers and as a DOM collapse module.
   ========================================================================== */

import type { LdSettings } from '../types/discourse';
import type { FeatureModule } from './types';

const STRIP_TAGS_RE = /<[^>]+>/g;
const QUOTE_BLOCK_RE = /<aside\b[^>]*class=["'][^"']*quote[^"']*["'][^>]*>[\s\S]*?<\/aside>/gi;
const CODE_BLOCK_RE = /<(?:pre|code)\b[^>]*>[\s\S]*?<\/(?:pre|code)>/gi;
const WHITESPACE_RE = /[\s\u200b\u00a0.,!?;:'"~`·。，！？；：、…—\-_()（）[\]【】]+/g;

export interface SpamMatchResult {
  isSpam: boolean;
  reason: string;
  preview: string;
}

/** Extracts plain visible reply text, ignoring quoted blocks and code. */
export function extractCleanPostText(cookedHtml: string): string {
  if (!cookedHtml) return '';
  // Posts containing code blocks or real content images are never treated as low-effort spam.
  if (/<(?:pre|img\b(?![^>]*class=["'][^"']*emoji))/i.test(cookedHtml)) {
    return '';
  }
  const stripped = cookedHtml
    .replace(QUOTE_BLOCK_RE, ' ')
    .replace(CODE_BLOCK_RE, ' ')
    .replace(STRIP_TAGS_RE, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped;
}

/** Pure predicate used by both Preact post components and the DOM feature module. */
export function classifySpamPost(
  cookedHtml: string,
  settings: Pick<
    LdSettings,
    'spamFilterEnabled' | 'spamMaxLength' | 'spamShortKeywords' | 'spamGlobalKeywords'
  >,
  postNumber = 2
): SpamMatchResult {
  if (!settings.spamFilterEnabled || postNumber <= 1) {
    return { isSpam: false, reason: '', preview: '' };
  }
  const text = extractCleanPostText(cookedHtml);
  if (!text) return { isSpam: false, reason: '', preview: '' };

  const normalized = text.replace(WHITESPACE_RE, '').toLowerCase();
  if (!normalized) return { isSpam: false, reason: '', preview: '' };

  const maxLen = Math.max(1, settings.spamMaxLength || 12);

  for (const kw of settings.spamGlobalKeywords || []) {
    const clean = kw.replace(WHITESPACE_RE, '').toLowerCase();
    if (!clean) continue;
    if (normalized === clean || (normalized.length <= maxLen + 8 && normalized.includes(clean))) {
      return { isSpam: true, reason: `水贴词「${kw}」`, preview: text.slice(0, 48) };
    }
  }

  if (normalized.length <= maxLen) {
    for (const kw of settings.spamShortKeywords || []) {
      const clean = kw.replace(WHITESPACE_RE, '').toLowerCase();
      if (!clean) continue;
      if (normalized.includes(clean)) {
        return { isSpam: true, reason: `短回复「${kw}」`, preview: text.slice(0, 48) };
      }
    }
  }

  return { isSpam: false, reason: '', preview: '' };
}

const SPAM_STYLE = `
[data-ld-spam-collapsed="1"] [data-ld-part="post-body"],
[data-ld-spam-collapsed="1"] .cooked {
  display: none !important;
}
[data-ld-spam-bar] {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  margin: 4px 0;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.4;
  background: rgba(128, 128, 128, 0.1);
  color: inherit;
  opacity: 0.8;
  cursor: pointer;
  user-select: none;
}
[data-ld-spam-bar]:hover {
  opacity: 1;
}
`;

export const spamFilterFeature: FeatureModule = {
  id: 'spam-filter',
  signature(settings) {
    if (!settings.spamFilterEnabled) return null;
    return JSON.stringify([
      settings.spamMaxLength,
      settings.spamShortKeywords,
      settings.spamGlobalKeywords,
    ]);
  },
  mount(ctx) {
    const { scope, adapter, getSettings, reportCount } = ctx;
    // Only DOM-collapse on native surface; Preact shells handle spam collapse declaratively via SpamFoldBar.
    if (adapter.surface === 'preact') return;

    scope.style('feat-spam-filter', SPAM_STYLE);
    const expanded = new WeakSet<Element>();
    const processed = new WeakSet<Element>();

    const scan = (root: Element) => {
      const settings = getSettings();
      let collapsedCount = 0;
      const posts = root.querySelectorAll(adapter.postSelector);
      posts.forEach((post) => {
        if (expanded.has(post)) return;
        const postNum = adapter.getPostNumber(post);
        const body = post.querySelector(adapter.postBodySelector);
        if (!body) return;
        if (processed.has(post)) {
          if (post.getAttribute('data-ld-spam-collapsed') === '1') collapsedCount += 1;
          return;
        }
        processed.add(post);
        const res = classifySpamPost(body.innerHTML, settings, postNum);
        if (!res.isSpam) return;

        post.setAttribute('data-ld-spam-collapsed', '1');
        collapsedCount += 1;

        const bar = document.createElement('div');
        bar.setAttribute('data-ld-spam-bar', '1');
        bar.setAttribute('data-ld-feat-own', '1');
        bar.setAttribute('role', 'button');
        bar.tabIndex = 0;
        bar.textContent = `🛡️ 已折叠水贴（${res.reason}）：${res.preview} — 点击展开`;
        const expand = () => {
          expanded.add(post);
          post.removeAttribute('data-ld-spam-collapsed');
          bar.remove();
          reportCount({ collapsedSpam: Math.max(0, collapsedCount - 1) });
        };
        bar.addEventListener('click', expand);
        bar.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            expand();
          }
        });
        body.parentNode?.insertBefore(bar, body);
      });
      reportCount({ collapsedSpam: collapsedCount });
    };

    scope.add(() => {
      ctx.root.querySelectorAll('[data-ld-spam-collapsed="1"]').forEach((el) => {
        el.removeAttribute('data-ld-spam-collapsed');
      });
      ctx.root.querySelectorAll('[data-ld-spam-bar]').forEach((el) => el.remove());
      reportCount({ collapsedSpam: 0 });
    });

    return { scan };
  },
};
