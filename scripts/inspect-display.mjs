#!/usr/bin/env node
/**
 * Explains why an element's computed `display` differs from the declaration.
 *
 * Uses the DevTools CSS domain (`CSS.getMatchedStylesForNode`) so the answer
 * comes from Blink's own cascade, not from re-implementing selector matching in
 * the page.
 *
 *   node scripts/inspect-display.mjs "img[class*='-reaction-img']"
 *   node scripts/inspect-display.mjs --cdp=http://localhost:9222 ".ld-react-pill"
 */
import { loadPlaywright, parseArgs } from './lib/harness.mjs';

const args = parseArgs();
const selector = args.raw.filter((a) => !a.startsWith('--')).join(' ').trim();
if (!selector) {
  console.error('用法: node scripts/inspect-display.mjs "<css selector>"');
  process.exit(1);
}

const { chromium } = loadPlaywright();
const browser = await chromium.connectOverCDP(args.one('cdp', process.env.LINUXDO_CDP || 'http://localhost:9222'));

try {
  const context = browser.contexts()[0];
  const page = context.pages().find((p) => p.url().startsWith('https://linux.do'));
  if (!page) throw new Error('没有 linux.do 页面');

  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');

  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
  if (!nodeId) throw new Error(`选择器没匹配到元素: ${selector}`);

  const matched = await cdp.send('CSS.getMatchedStylesForNode', { nodeId });
  const computed = await cdp.send('CSS.getComputedStyleForNode', { nodeId });

  const displayRules = [];
  for (const entry of matched.matchedCSSRules || []) {
    const rule = entry.rule;
    const props = (rule.style?.cssProperties || []).filter(
      (p) => p.name === 'display' && !p.disabled
    );
    if (props.length === 0) continue;
    displayRules.push({
      selector: rule.selectorList?.text,
      origin: rule.origin,
      display: props.map((p) => `${p.value}${p.important ? ' !important' : ''}`).join(', '),
      media: (rule.media || []).map((m) => m.text).join(' '),
      source: rule.origin === 'regular'
        ? (rule.styleSheetId ? `sheet:${rule.styleSheetId}` : null)
        : rule.origin,
    });
  }

  // The CSS domain reports nothing when the sheet lives in a userscript-injected
  // <style> the inspector has not been attached to. Fall back to walking the
  // document's own stylesheets, which is what the browser actually applies.
  const pageRules = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return [];
    const out = [];
    const visit = (rules, source) => {
      for (const rule of rules) {
        if (rule.cssRules) {
          visit(rule.cssRules, source);
          continue;
        }
        const style = rule.style;
        if (!rule.selectorText || !style?.getPropertyValue('display')) continue;
        let matches = false;
        try {
          matches = el.matches(rule.selectorText);
        } catch {
          continue;
        }
        if (!matches) continue;
        out.push({
          selector: rule.selectorText,
          display: `${style.getPropertyValue('display')}${style.getPropertyPriority('display') ? ' !important' : ''}`,
          source,
        });
      }
    };
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      visit(rules, sheet.ownerNode?.id || sheet.href || '(inline)');
    }
    return out;
  }, selector);

  const inline = (matched.inlineStyle?.cssProperties || [])
    .filter((p) => p.name === 'display' && !p.disabled)
    .map((p) => `${p.value}${p.important ? ' !important' : ''}`);

  // The decisive test: is the element a flex/grid item? Blockification applies
  // to those, and turns `inline-block` into `block` in the computed value.
  const probe = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const parent = el.parentElement;
    const parentDisplay = parent ? getComputedStyle(parent).display : null;
    const isFlexOrGridItem =
      parentDisplay === 'flex' || parentDisplay === 'inline-flex' ||
      parentDisplay === 'grid' || parentDisplay === 'inline-grid';
    return {
      computed: getComputedStyle(el).display,
      parentTag: parent?.tagName || null,
      parentDisplay,
      isFlexOrGridItem,
      declaredClass: el.className,
    };
  }, selector);

  const report = {
    selector,
    computed: Object.fromEntries(
      (computed.computedStyle || [])
        .filter((p) => ['display', 'width', 'height'].includes(p.name))
        .map((p) => [p.name, p.value])
    ),
    matchedDisplayRules: displayRules,
    pageDisplayRules: pageRules,
    inlineDisplay: inline,
    elementContext: probe,
    verdict: null,
  };

  // Explain the difference using the CSS Display spec rules that Blink applies.
  const declared = [
    ...displayRules.map((r) => r.display),
    ...pageRules.map((r) => r.display),
    ...inline,
  ].join(' ');
  if (probe?.isFlexOrGridItem && /inline-block/.test(declared) && probe.computed === 'block') {
    report.verdict =
      '块化（blockification，CSS Display §2.7）：flex/grid 子项的 display 计算值被强制块化，inline-block → block。' +
      '声明本身完全生效，getComputedStyle 返回的是块化后的值，不是样式冲突或层叠问题。';
  } else if (!declared.trim()) {
    report.verdict = '没有任何规则声明 display，取元素默认值。';
  } else {
    report.verdict = '声明值与计算值不一致，需要检查层叠优先级。';
  }

  console.log(JSON.stringify(report, null, 2));
  await browser.close().catch(() => {});
  process.exit(0);
} catch (error) {
  // Report the failure instead of exiting silently through `finally`.
  console.error(`[inspect-display] ${error instanceof Error ? error.message : String(error)}`);
  await browser.close().catch(() => {});
  process.exit(1);
}
