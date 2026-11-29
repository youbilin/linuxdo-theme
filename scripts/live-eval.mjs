#!/usr/bin/env node
/**
 * CDP one-shot: evaluate an expression in the logged-in linux.do tab and print
 * the JSON result. Detaches without killing the user's browser.
 *
 *   node scripts/live-eval.mjs "document.title"
 *   node scripts/live-eval.mjs --file=probe.js
 *   node scripts/live-eval.mjs --url=https://linux.do/latest "location.pathname"
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const globalModules = resolve(process.env.APPDATA || '', 'npm', 'node_modules');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const expression = flag('file', '')
  ? readFileSync(flag('file'), 'utf8')
  : args.filter((a) => !a.startsWith('--')).join(' ');

if (!expression.trim()) {
  console.error('用法: node scripts/live-eval.mjs "<js expression>"');
  process.exit(1);
}

function loadPlaywright() {
  for (const candidate of [
    globalModules + '/@playwright/cli/node_modules/playwright',
    globalModules + '/playwright',
    resolve(repoRoot, 'node_modules/playwright'),
  ]) {
    try {
      return createRequire(candidate + '/')('playwright');
    } catch {
      /* next */
    }
  }
  throw new Error('找不到 playwright');
}

const { chromium } = loadPlaywright();
const browser = await chromium.connectOverCDP(flag('cdp', 'http://localhost:9222'));
try {
  const context = browser.contexts()[0];
  const page = context.pages().find((p) => p.url().startsWith('https://linux.do'));
  if (!page) throw new Error('没有 linux.do 页面，先打开并登录');
  if (flag('url', '')) await page.goto(flag('url'), { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(`(async () => (${expression}))()`);
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
} finally {
  // `close()` on a CDP-attached browser would terminate it; detaching is enough.
  await browser.close().catch(() => {});
  process.exit(0);
}
