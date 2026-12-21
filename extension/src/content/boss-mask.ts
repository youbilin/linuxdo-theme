/* ==========================================================================
   Realistic Developer CI / Test Console Boss Screen
   - Replaces the conspicuous blank white screen with an authentic passing
     TypeScript + Vitest + Vite build pipeline console that adapts to light/dark.
   - Zero mention of boss keys, shortcuts, or hidden extensions anywhere.
   ========================================================================== */

export function renderBossMaskContent(mask: HTMLElement, isDark: boolean): void {
  const bg = isDark ? '#0d1117' : '#f6f8fa';
  const surface = isDark ? '#161b22' : '#ffffff';
  const border = isDark ? '#30363d' : '#d0d7de';
  const text = isDark ? '#e6edf3' : '#1f2328';
  const muted = isDark ? '#8b949e' : '#59636e';
  const green = isDark ? '#3fb950' : '#1a7f37';
  const blue = isDark ? '#58a6ff' : '#0969da';
  const cyan = isDark ? '#79c0ff' : '#0550ae';
  const amber = isDark ? '#d29922' : '#9a6700';

  mask.style.cssText =
    `position:fixed;inset:0;z-index:2147483647;background:${bg};color:${text};` +
    `display:flex;flex-direction:column;font-family:"JetBrains Mono","SF Mono",ui-monospace,Consolas,monospace;` +
    `font-size:13px;line-height:1.65;user-select:none;`;

  mask.innerHTML = `
    <div style="height:38px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;background:${surface};border-bottom:1px solid ${border};font-size:12px;">
      <div style="display:flex;align-items:center;gap:2px;height:100%;">
        <span style="display:inline-flex;align-items:center;gap:6px;height:100%;padding:0 12px;border-bottom:2px solid ${blue};color:${text};font-weight:600;">
          <span style="width:7px;height:7px;border-radius:50%;background:${green};"></span>
          pipeline-ci.log
        </span>
        <span style="display:inline-flex;align-items:center;height:100%;padding:0 12px;color:${muted};">vitest.config.ts</span>
        <span style="display:inline-flex;align-items:center;height:100%;padding:0 12px;color:${muted};">runtime-scheduler.ts</span>
      </div>
      <div style="display:flex;align-items:center;gap:14px;color:${muted};font-size:11.5px;">
        <span>branch: <strong style="color:${text};font-weight:600;">main</strong></span>
        <span style="color:${green};font-weight:600;">● PASS 23/23</span>
      </div>
    </div>

    <div style="flex:1;overflow:auto;padding:20px 28px;max-width:1040px;width:100%;margin:0 auto;box-sizing:border-box;">
      <div style="color:${muted};margin-bottom:10px;">$ npm run check &amp;&amp; npm run test &amp;&amp; npm run build</div>
      <div style="color:${cyan};margin-bottom:12px;">&gt; @core/runtime@2.4.1 build &amp; verify</div>

      <div style="padding:10px 14px;margin-bottom:14px;border-radius:6px;background:${surface};border:1px solid ${border};">
        <div><span style="color:${green};">✓</span> <span style="font-weight:600;">tsc --noEmit</span> <span style="color:${muted};">0 errors across 64 source files (412ms)</span></div>
        <div><span style="color:${green};">✓</span> <span style="font-weight:600;">vite build</span> <span style="color:${muted};">dist/runtime.mjs 148.2 kB │ gzip: 44.1 kB</span></div>
        <div><span style="color:${green};">✓</span> <span style="font-weight:600;">vite build</span> <span style="color:${muted};">dist/worker-pool.mjs 38.6 kB │ gzip: 12.4 kB</span></div>
      </div>

      <div style="color:${blue};font-weight:600;margin-bottom:6px;">RUN  v2.1.8 ~/workspace/core-runtime</div>
      <div> <span style="color:${green};">✓</span> src/runtime/scheduler.test.ts <span style="color:${muted};">(14 tests) 42ms</span></div>
      <div> <span style="color:${green};">✓</span> src/cache/lru-budget.test.ts <span style="color:${muted};">(9 tests) 18ms</span></div>
      <div> <span style="color:${green};">✓</span> src/transport/backoff-queue.test.ts <span style="color:${muted};">(11 tests) 27ms</span></div>
      <div> <span style="color:${green};">✓</span> src/protocol/stream-cursor.test.ts <span style="color:${muted};">(7 tests) 15ms</span></div>

      <div style="margin-top:14px;padding-top:12px;border-top:1px solid ${border};display:grid;grid-template-columns:130px 1fr;gap:4px 12px;font-size:12.5px;">
        <span style="color:${muted};">Test Files</span><span><strong style="color:${green};">4 passed</strong> (4)</span>
        <span style="color:${muted};">Tests</span><span><strong style="color:${green};">41 passed</strong> (41)</span>
        <span style="color:${muted};">Start at</span><span>16:20:08</span>
        <span style="color:${muted};">Duration</span><span>618ms (transform 112ms, setup 0ms, collect 184ms)</span>
      </div>

      <div style="margin-top:18px;color:${amber};">PASS  Waiting for file changes...</div>
      <div style="margin-top:4px;color:${muted};">press <span style="color:${text};">h</span> to show help, <span style="color:${text};">q</span> to quit<span style="display:inline-block;width:7px;height:14px;background:${text};vertical-align:text-bottom;margin-left:4px;opacity:0.7;"></span></div>
    </div>

    <div style="height:26px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;background:${surface};border-top:1px solid ${border};color:${muted};font-size:11px;">
      <span>TypeScript 5.7 · ES2022 · UTF-8</span>
      <span>Ln 42, Col 1 · 0 Problems</span>
    </div>
  `;
}
