import test from 'node:test';
import assert from 'node:assert/strict';
import { Scope } from '../shared/runtime/scope';
import { classifySpamPost } from '../shared/features/spam-filter';
import {
  addUserMark,
  getUserMarks,
  isUserBlocked,
  markFgFor,
  removeUserMark,
  toggleBlockedUser,
} from '../shared/features/ban-and-mark';
import { buildWatchKeywordRegex, matchesWatchKeywords } from '../shared/features/keyword-highlight';
import { compileKeywordRules, matchCompiledRule } from '../shared/features/keyword-filter';
import { buildDisplayOptimizeCss } from '../shared/features/display-optimize';
import { buildWatermarkDataUrl } from '../shared/features/watermark';
import { QuoteJumpStack } from '../shared/features/quote-jump';
import { PREACT_DOM_ADAPTER } from '../shared/runtime/dom-adapter';
import {
  configureStorageBackend,
  DEFAULT_SETTINGS,
  loadSettings,
  normalizeSettingsObject,
  resetSettingsPreserveLists,
  saveSettings,
} from '../shared/services/storage';
import { mountFeatureHost } from '../shared/features/host';
import type { FeatureModule } from '../shared/features/types';

test('Scope disposes child scopes and callbacks in reverse LIFO order idempotently', () => {
  const order: string[] = [];
  const root = new Scope();
  root.add(() => order.push('root-1'));
  const child = root.child();
  child.add(() => order.push('child-1'));
  child.add(() => order.push('child-2'));
  root.add(() => order.push('root-2'));

  root.dispose();
  root.dispose(); // idempotent

  assert.equal(root.disposed, true);
  assert.equal(child.disposed, true);
  assert.deepEqual(order, ['child-2', 'child-1', 'root-2', 'root-1']);
});

test('classifySpamPost collapses short/global water posts while protecting OP and code/image posts', () => {
  const cfg = {
    spamFilterEnabled: true,
    spamMaxLength: 12,
    spamShortKeywords: ['谢', 'mark', '666'],
    spamGlobalKeywords: ['感谢大佬分享'],
  };

  assert.equal(classifySpamPost('<p>感谢大佬分享</p>', cfg, 1).isSpam, false, 'OP post #1 exempt');
  assert.equal(classifySpamPost('<p>感谢大佬分享</p>', cfg, 2).isSpam, true);
  assert.equal(classifySpamPost('<p>666 支持</p>', cfg, 3).isSpam, true);
  assert.equal(
    classifySpamPost('<p>感谢大佬分享</p><pre><code>const x = 1;</code></pre>', cfg, 4).isSpam,
    false,
    'code posts exempt'
  );
  assert.equal(
    classifySpamPost('<p>谢 <img src="https://example.com/a.png" /></p>', cfg, 5).isSpam,
    false,
    'image posts exempt'
  );
  assert.equal(
    classifySpamPost('<p>这是一段很长很认真的技术分析和复现步骤说明，谢谢大家。</p>', cfg, 6).isSpam,
    false
  );
});

test('ban-and-mark helpers manage blacklist, colorful tags, and contrast foreground', () => {
  let s = { ...DEFAULT_SETTINGS };
  assert.equal(isUserBlocked('Alice', s), false);
  s = { ...s, ...toggleBlockedUser(s, 'Alice') };
  assert.equal(isUserBlocked('alice', s), true);
  s = { ...s, ...toggleBlockedUser(s, 'ALICE') };
  assert.equal(isUserBlocked('alice', s), false);

  s = { ...s, ...addUserMark(s, 'Bob', '大佬', '#ffffff') };
  assert.equal(getUserMarks('bob', s).length, 1);
  assert.equal(markFgFor('#ffffff'), '#111827');
  assert.equal(markFgFor('#111827'), '#ffffff');

  s = { ...s, ...removeUserMark(s, 'bob', '大佬') };
  assert.equal(getUserMarks('bob', s).length, 0);
});

test('watch keywords & keyword filter rules guard ReDoS and match case-insensitively', () => {
  assert.equal(matchesWatchKeywords('Linux DO 优惠活动', ['linux']), true);
  assert.equal(matchesWatchKeywords('普通讨论', ['linux']), false);
  const re = buildWatchKeywordRegex(['AI', 'Linux.do']);
  assert.ok(re && re.test('Welcome to linux.do'));

  const compiled = compileKeywordRules([
    { id: '1', pattern: '(a+)+$', target: 'content', isRegex: true, enabled: true },
    { id: '2', pattern: '推广', target: 'content', isRegex: false, enabled: true },
  ]);
  assert.equal(compiled.length, 1, 'ReDoS regex rejected');
  assert.equal(matchCompiledRule(compiled[0], '这里是推广内容'), true);
});

test('buildDisplayOptimizeCss emits scoped CSS for moyu display flags & sliders', () => {
  const css = buildDisplayOptimizeCss(
    {
      ...DEFAULT_SETTINGS,
      hideAvatars: true,
      hideUserTitles: true,
      fontSizeOffset: 2,
      imageMaxWidth: 480,
      highlightOP: true,
      opHighlightColor: '#ff5500',
    },
    PREACT_DOM_ADAPTER
  );
  assert.match(css, /display:\s*none !important/);
  assert.match(css, /calc\(15px \+ 2px\)/);
  assert.match(css, /480px/);
  assert.match(css, /#ff5500/);
});

test('buildWatermarkDataUrl escapes XML safely and QuoteJumpStack stays bounded', () => {
  const url = buildWatermarkDataUrl('a < b & "c"', 200, 0.1);
  assert.ok(url.startsWith('url("data:image/svg+xml,'));
  assert.ok(url.includes('%26lt%3B'));

  const stack = new QuoteJumpStack();
  for (let i = 1; i <= 25; i += 1) stack.push({ postNumber: i, scrollTop: i * 10 });
  assert.equal(stack.size, 20);
  assert.equal(stack.pop()?.postNumber, 25);
});

test('resetSettingsPreserveLists preserves user lists and custom StorageBackend works', () => {
  const store = new Map<string, unknown>();
  configureStorageBackend({
    get: <T,>(k: string, fb: T) => (store.has(k) ? (store.get(k) as T) : fb),
    set: <T,>(k: string, v: T) => {
      store.set(k, v);
    },
  });

  const customized = normalizeSettingsObject({
    hideAvatars: true,
    fontSizeOffset: 99, // should clamp to 4
    blockedUsersLocal: ['spammer'],
    watchKeywords: ['claude'],
    userMarks: { alice: [{ text: 'VIP', color: '#2563eb' }] },
  });
  assert.equal(customized.fontSizeOffset, 4);
  saveSettings(customized);
  assert.equal(loadSettings().hideAvatars, true);

  const reset = resetSettingsPreserveLists(customized);
  assert.equal(reset.hideAvatars, false);
  assert.deepEqual(reset.blockedUsersLocal, ['spammer']);
  assert.deepEqual(reset.watchKeywords, ['claude']);
  assert.equal(reset.userMarks.alice?.[0]?.text, 'VIP');

  configureStorageBackend(null);
});

test('FeatureHost reconciles strictly by signature without churning untouched modules', () => {
  let mountA = 0;
  let disposeA = 0;
  let mountB = 0;
  let disposeB = 0;

  const modA: FeatureModule = {
    id: 'display-optimize',
    signature: (s) => (s.hideAvatars ? 'avatars:on' : null),
    mount(ctx) {
      mountA += 1;
      ctx.scope.add(() => {
        disposeA += 1;
      });
    },
  };
  const modB: FeatureModule = {
    id: 'watermark',
    signature: (s) => (s.watermarkEnabled ? s.watermarkText : null),
    mount(ctx) {
      mountB += 1;
      ctx.scope.add(() => {
        disposeB += 1;
      });
    },
  };

  const fakeRoot = {} as Element;
  const host = mountFeatureHost({
    root: fakeRoot,
    initialSettings: { ...DEFAULT_SETTINGS, hideAvatars: true, watermarkEnabled: false },
    modules: [modA, modB],
  });

  assert.equal(mountA, 1);
  assert.equal(mountB, 0);

  // Toggling watermark MUST NOT tear down or remount modA
  host.reconcile({ ...DEFAULT_SETTINGS, hideAvatars: true, watermarkEnabled: true, watermarkText: 'W1' });
  assert.equal(mountA, 1);
  assert.equal(disposeA, 0);
  assert.equal(mountB, 1);

  // Changing watermark text remounts ONLY modB
  host.reconcile({ ...DEFAULT_SETTINGS, hideAvatars: true, watermarkEnabled: true, watermarkText: 'W2' });
  assert.equal(mountA, 1);
  assert.equal(disposeA, 0);
  assert.equal(disposeB, 1);
  assert.equal(mountB, 2);

  // Disposing host tears down both cleanly
  host.dispose();
  assert.equal(disposeA, 1);
  assert.equal(disposeB, 2);
});

import {
  formatSubcategoryLabel,
  groupCategoriesHierarchy,
  resolveActiveCategoryContext,
} from '../shared/utils/categories.ts';

test('category hierarchy groups level subcategories and defaults parent to all levels', () => {
  const cats = [
    { id: 4, name: '开发调优', slug: 'develop', color: '0088CC', text_color: 'FFFFFF', parent_category_id: null, description_text: '', topic_count: 100, read_restricted: false, uploaded_logo: null },
    { id: 43, name: '开发调优, Lv3', slug: 'develop-lv3', color: '0088CC', text_color: 'FFFFFF', parent_category_id: 4, description_text: '', topic_count: 10, read_restricted: false, uploaded_logo: null },
    { id: 41, name: '开发调优, Lv1', slug: 'develop-lv1', color: '0088CC', text_color: 'FFFFFF', parent_category_id: 4, description_text: '', topic_count: 40, read_restricted: false, uploaded_logo: null },
    { id: 42, name: '开发调优, Lv2', slug: 'develop-lv2', color: '0088CC', text_color: 'FFFFFF', parent_category_id: 4, description_text: '', topic_count: 20, read_restricted: false, uploaded_logo: null },
  ];
  const h = groupCategoriesHierarchy(cats);
  const map = new Map(cats.map((c) => [c.id, c]));
  assert.equal(h.parents.length, 1);
  assert.deepEqual(
    (h.childrenByParent.get(4) || []).map((c) => formatSubcategoryLabel(c, h.parents[0])),
    ['Lv1', 'Lv2', 'Lv3']
  );

  const parentCtx = resolveActiveCategoryContext(4, h, map);
  assert.equal(parentCtx.isSubcategory, false);
  assert.equal(parentCtx.parentCategory?.id, 4);
  assert.equal(parentCtx.subcategories.length, 3);

  const childCtx = resolveActiveCategoryContext(41, h, map);
  assert.equal(childCtx.isSubcategory, true);
  assert.equal(childCtx.parentCategory?.id, 4);
  assert.equal(childCtx.activeCategory?.id, 41);
});
