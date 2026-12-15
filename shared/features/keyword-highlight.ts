/* ==========================================================================
   Watch Keyword Highlighting (from czm15053/im)
   - Highlights watched keywords in topic titles & post bodies with safe
     TreeWalker text-node wrapping (skips code/pre/script/style/inputs).
   - Bounded mark budget (400 marks/page) to prevent jank on massive threads.
   - Cleanly unwraps all `<mark data-ld-watch-mark>` back into merged text
     nodes on disable or keyword change.
   ========================================================================== */

import type { FeatureModule } from './types';

const MAX_MARKS_PER_SCAN = 400;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'MARK', 'SVG']);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildWatchKeywordRegex(keywords: string[]): RegExp | null {
  const clean = keywords
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 60)
    .sort((a, b) => b.length - a.length);
  if (clean.length === 0) return null;
  try {
    return new RegExp(`(${clean.map(escapeRegExp).join('|')})`, 'gi');
  } catch {
    return null;
  }
}

/** Pure helper for Preact topic rows: returns true when a title hits any watch keyword. */
export function matchesWatchKeywords(text: string, keywords: string[]): boolean {
  if (!text || !keywords.length) return false;
  const lower = text.toLowerCase();
  return keywords.some((kw) => {
    const clean = kw.trim().toLowerCase();
    return clean.length > 0 && lower.includes(clean);
  });
}

function unwrapAllMarks(root: Element): void {
  root.querySelectorAll('mark[data-ld-watch-mark]').forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    const text = document.createTextNode(mark.textContent || '');
    parent.replaceChild(text, mark);
    parent.normalize();
  });
  root.querySelectorAll('[data-ld-watch-hit]').forEach((el) => {
    el.removeAttribute('data-ld-watch-hit');
  });
}

const HIGHLIGHT_STYLE = `
mark[data-ld-watch-mark] {
  background: rgba(250, 204, 21, 0.36);
  color: inherit;
  padding: 0 2px;
  border-radius: 3px;
  box-decoration-break: clone;
}
[data-ld-watch-hit="1"] {
  box-shadow: inset 3px 0 0 #f59e0b !important;
}
`;

export const keywordHighlightFeature: FeatureModule = {
  id: 'keyword-highlight',
  signature(settings) {
    if (!settings.watchHighlightEnabled || !settings.watchKeywords?.length) return null;
    return JSON.stringify(settings.watchKeywords);
  },
  mount(ctx) {
    const { scope, adapter, getSettings, reportCount } = ctx;
    const regex = buildWatchKeywordRegex(getSettings().watchKeywords || []);
    if (!regex) return;

    scope.style('feat-watch-highlight', HIGHLIGHT_STYLE);
    const processed = new WeakSet<Element>();
    let totalMarks = 0;

    const highlightElement = (container: Element): boolean => {
      if (processed.has(container) || totalMarks >= MAX_MARKS_PER_SCAN) return false;
      processed.add(container);

      const textNodes: Text[] = [];
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let cur = walker.nextNode();
      while (cur) {
        textNodes.push(cur as Text);
        cur = walker.nextNode();
      }

      let hit = false;
      for (const node of textNodes) {
        if (totalMarks >= MAX_MARKS_PER_SCAN) break;
        const val = node.nodeValue || '';
        regex.lastIndex = 0;
        if (!regex.test(val)) continue;
        regex.lastIndex = 0;

        const frag = document.createDocumentFragment();
        let lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(val)) !== null && totalMarks < MAX_MARKS_PER_SCAN) {
          if (match.index > lastIndex) {
            frag.appendChild(document.createTextNode(val.slice(lastIndex, match.index)));
          }
          const mark = document.createElement('mark');
          mark.setAttribute('data-ld-watch-mark', '1');
          mark.setAttribute('data-ld-feat-own', '1');
          mark.textContent = match[0];
          frag.appendChild(mark);
          totalMarks += 1;
          hit = true;
          lastIndex = match.index + match[0].length;
          if (match[0].length === 0) break;
        }
        if (lastIndex < val.length) {
          frag.appendChild(document.createTextNode(val.slice(lastIndex)));
        }
        node.parentNode?.replaceChild(frag, node);
      }
      return hit;
    };

    const scan = (root: Element) => {
      root.querySelectorAll(adapter.topicRowSelector).forEach((row) => {
        const titleEl = row.querySelector(adapter.topicTitleSelector) || row;
        if (highlightElement(titleEl)) {
          row.setAttribute('data-ld-watch-hit', '1');
        }
      });
      root.querySelectorAll(adapter.postBodySelector).forEach((body) => {
        highlightElement(body);
      });
      reportCount({ highlightedMarks: totalMarks });
    };

    scope.add(() => {
      unwrapAllMarks(ctx.root);
      reportCount({ highlightedMarks: 0 });
    });

    return { scan };
  },
};
