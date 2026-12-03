#!/usr/bin/env node
/**
 * CDP one-shot: evaluate an expression in the logged-in linux.do tab and print
 * the JSON result. Detaches without killing the user's browser.
 *
 *   node scripts/live-eval.mjs "document.title"
 *   node scripts/live-eval.mjs --file=probe.js
 *   node scripts/live-eval.mjs --url=https://linux.do/latest "location.pathname"
 */
import { readFileSync } from 'node:fs';
import { loadPlaywright, parseArgs } from './lib/harness.mjs';

const args = parseArgs();
const expression = args.one('file', '')
  ? readFileSync(args.one('file'), 'utf8')
  : args.raw.filter((a) => !a.startsWith('--')).join(' ');

if (!expression.trim()) {
  console.error('用法: node scripts/live-eval.mjs "<js expression>"');
  process.exit(1);
}

const { chromium } = loadPlaywright();
const browser = await chromium.connectOverCDP(args.one('cdp', process.env.LINUXDO_CDP || 'http://localhost:9222'));
try {
  const context = browser.contexts()[0];
  const page = context.pages().find((p) => p.url().startsWith('https://linux.do'));
  if (!page) throw new Error('没有 linux.do 页面，先打开并登录');
  if (args.one('url', '')) await page.goto(args.one('url'), { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(`(async () => (${expression}))()`);
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
} finally {
  // `close()` on a CDP-attached browser would terminate it; detaching is enough.
  await browser.close().catch(() => {});
  process.exit(0);
}
