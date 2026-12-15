/* ==========================================================================
   Keyword Filter Module (DOM layer complementing shared/services/filters.ts)
   - Enforces `content` & `both` keyword rules on post bodies in both Preact
     and Native surfaces, plus `title`/`author`/`tag`/`both` on Native rows.
   - Strictly honors `target`: `title`-only rules never hide post bodies, and
     `content`-only rules never hide topic list rows.
   ========================================================================== */

import type { KeywordFilterRule } from '../types/discourse';
import type { FeatureModule } from './types';

interface CompiledDomRule {
  target: KeywordFilterRule['target'];
  re?: RegExp;
  needle?: string;
}

export function compileKeywordRules(rules: KeywordFilterRule[]): CompiledDomRule[] {
  const out: CompiledDomRule[] = [];
  for (const r of rules || []) {
    if (!r.enabled || !r.pattern?.trim()) continue;
    const pat = r.pattern.trim();
    if (r.isRegex) {
      if (/\([^)]*[+*][^)]*\)[+*{]/.test(pat)) continue;
      try {
        out.push({ target: r.target, re: new RegExp(pat, 'i') });
      } catch {
        /* ignore invalid regex */
      }
    } else {
      out.push({ target: r.target, needle: pat.toLowerCase() });
    }
  }
  return out;
}

export function matchCompiledRule(rule: CompiledDomRule, text: string): boolean {
  if (!text) return false;
  if (rule.re) return rule.re.test(text);
  return rule.needle ? text.toLowerCase().includes(rule.needle) : false;
}

export const keywordFilterFeature: FeatureModule = {
  id: 'keyword-filter',
  signature(settings) {
    const active = (settings.keywordFilters || []).filter((r) => r.enabled && r.pattern.trim());
    if (active.length === 0) return null;
    return JSON.stringify(active);
  },
  mount(ctx) {
    const { scope, adapter, getSettings, reportCount } = ctx;
    const compiled = compileKeywordRules(getSettings().keywordFilters || []);
    if (compiled.length === 0) return;

    scope.style(
      'feat-keyword-filter',
      `[data-ld-kw-hidden="1"] { display: none !important; }`
    );

    const listRules = compiled.filter((r) => r.target !== 'content');
    const postRules = compiled.filter((r) => r.target === 'content' || r.target === 'both');

    const scan = (root: Element) => {
      let hiddenTopics = 0;
      let hiddenPosts = 0;

      // Native list filtering (Preact themes filter topics at the data layer via filterTopicList)
      if (adapter.surface === 'native' && listRules.length > 0) {
        root.querySelectorAll(adapter.topicRowSelector).forEach((row) => {
          const title = (row.querySelector(adapter.topicTitleSelector)?.textContent || '').trim();
          const author = adapter.getAuthorUsername(row);
          const text = `${title} ${author}`;
          const hit = listRules.some((r) =>
            matchCompiledRule(r, r.target === 'author' ? author : r.target === 'title' ? title : text)
          );
          if (hit) {
            row.setAttribute('data-ld-kw-hidden', '1');
            hiddenTopics += 1;
          } else if (row.hasAttribute('data-ld-kw-hidden')) {
            row.removeAttribute('data-ld-kw-hidden');
          }
        });
      }

      // Post body filtering (`content` / `both` rules)
      if (postRules.length > 0) {
        root.querySelectorAll(adapter.postSelector).forEach((post) => {
          if (adapter.getPostNumber(post) <= 1) return;
          const bodyText = (post.querySelector(adapter.postBodySelector)?.textContent || '').trim();
          const hit = postRules.some((r) => matchCompiledRule(r, bodyText));
          if (hit) {
            post.setAttribute('data-ld-kw-hidden', '1');
            hiddenPosts += 1;
          } else if (post.hasAttribute('data-ld-kw-hidden')) {
            post.removeAttribute('data-ld-kw-hidden');
          }
        });
      }

      reportCount({ hiddenTopics, hiddenPosts });
    };

    scope.add(() => {
      ctx.root.querySelectorAll('[data-ld-kw-hidden]').forEach((el) => {
        el.removeAttribute('data-ld-kw-hidden');
      });
      reportCount({ hiddenTopics: 0, hiddenPosts: 0 });
    });

    return { scan };
  },
};
