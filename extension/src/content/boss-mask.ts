/* ==========================================================================
   Multi-Persona Realistic Boss Screen
   - `auto` resolves by active theme:
       * `terminal` -> realistic CI/Vitest build console
       * `excel`    -> realistic operations schedule spreadsheet
       * everything else (`native`, `apple-ui`, `lark`, `word`, `wecom`)
                    -> universal cloud-doc work summary (for all professions!)
   - Users can also pin `doc` / `sheet` / `terminal` / `blank` in Panel -> Hosts.
   - Zero mention of boss keys, shortcuts, or hidden extensions anywhere.
   ========================================================================== */

import type { BossMaskStyle, ExtensionThemeId } from '../types';

export interface BossMaskOptions {
  style: BossMaskStyle;
  activeTheme: ExtensionThemeId;
  isDark: boolean;
}

function resolveMaskPreset(
  style: BossMaskStyle,
  activeTheme: ExtensionThemeId
): 'doc' | 'sheet' | 'terminal' | 'blank' {
  if (style === 'doc' || style === 'sheet' || style === 'terminal' || style === 'blank') {
    return style;
  }
  if (activeTheme === 'terminal') return 'terminal';
  if (activeTheme === 'excel') return 'sheet';
  return 'doc';
}

function renderDocMask(mask: HTMLElement, isDark: boolean): void {
  const desk = isDark ? '#141518' : '#f5f6f8';
  const paper = isDark ? '#1c1d21' : '#ffffff';
  const header = isDark ? '#18191d' : '#ffffff';
  const border = isDark ? '#2e3038' : '#e5e7eb';
  const text = isDark ? '#eceef2' : '#1f2329';
  const muted = isDark ? '#989ea8' : '#646a73';
  const accent = isDark ? '#4c8dff' : '#3370ff';
  const calloutBg = isDark ? 'rgba(76, 141, 255, 0.1)' : '#f5f8ff';
  const calloutBorder = isDark ? 'rgba(76, 141, 255, 0.25)' : '#d6e4ff';
  const badgeBg = isDark ? 'rgba(16, 185, 129, 0.16)' : '#ecfdf5';
  const badgeFg = isDark ? '#34d399' : '#059669';

  mask.style.cssText =
    `position:fixed;inset:0;z-index:2147483647;background:${desk};color:${text};` +
    `display:flex;flex-direction:column;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif;` +
    `font-size:14px;line-height:1.65;user-select:none;`;

  mask.innerHTML = `
    <div style="height:48px;display:flex;align-items:center;justify-content:space-between;padding:0 24px;background:${header};border-bottom:1px solid ${border};font-size:13px;">
      <div style="display:flex;align-items:center;gap:8px;color:${muted};">
        <span style="width:20px;height:20px;border-radius:5px;background:${accent};color:#fff;display:grid;place-items:center;font-weight:700;font-size:11px;">W</span>
        <span>工作空间</span>
        <span>/</span>
        <span>季度推进</span>
        <span>/</span>
        <strong style="color:${text};font-weight:600;">项目进度周报</strong>
      </div>
      <div style="display:flex;align-items:center;gap:12px;font-size:12px;color:${muted};">
        <span style="padding:2px 8px;border-radius:999px;background:${badgeBg};color:${badgeFg};font-weight:600;">已保存至云端</span>
        <span>协同编辑中</span>
      </div>
    </div>

    <div style="flex:1;overflow:auto;padding:28px 20px 56px;">
      <div style="max-width:820px;margin:0 auto;padding:42px 52px;background:${paper};border:1px solid ${border};border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,${isDark ? '0.28' : '0.04'});">
        <h1 style="margin:0 0 14px;font-size:24px;font-weight:700;line-height:1.35;">重点项目进度周报与下周待办清单</h1>
        <div style="padding:10px 14px;margin-bottom:22px;border-radius:6px;background:${calloutBg};border:1px solid ${calloutBorder};font-size:12.5px;color:${muted};display:flex;flex-wrap:wrap;gap:16px;">
          <span>状态：<strong style="color:${text};">正常推进</strong></span>
          <span>周期：<strong style="color:${text};">本周例行更新</strong></span>
          <span>可见范围：<strong style="color:${text};">部门内部共享</strong></span>
        </div>

        <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;">一、本周核心事项完成情况</h2>
        <ul style="margin:0 0 22px;padding-left:20px;display:grid;gap:6px;">
          <li>完成季度核心流程梳理与跨部门需求评审会议纪要归档，确认关键节点排期。</li>
          <li>推进日常运营数据复盘报表核对，异常波动项已定位并同步相关负责同事跟进。</li>
          <li>整理并更新新版业务操作手册与常见问题指引，减少重复沟通成本。</li>
        </ul>

        <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;">二、协同跟进事项表</h2>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:22px;">
          <thead>
            <tr style="background:${desk};color:${muted};text-align:left;">
              <th style="padding:8px 10px;border:1px solid ${border};font-weight:600;">事项名称</th>
              <th style="padding:8px 10px;border:1px solid ${border};font-weight:600;width:110px;">优先级</th>
              <th style="padding:8px 10px;border:1px solid ${border};font-weight:600;width:110px;">当前状态</th>
              <th style="padding:8px 10px;border:1px solid ${border};font-weight:600;width:130px;">目标节点</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="padding:8px 10px;border:1px solid ${border};">季度预算执行情况复盘与资料汇总</td>
              <td style="padding:8px 10px;border:1px solid ${border};">P1</td>
              <td style="padding:8px 10px;border:1px solid ${border};color:${badgeFg};font-weight:500;">推进中</td>
              <td style="padding:8px 10px;border:1px solid ${border};color:${muted};">本周五 18:00</td>
            </tr>
            <tr>
              <td style="padding:8px 10px;border:1px solid ${border};">跨团队协作接口规范与文档对齐</td>
              <td style="padding:8px 10px;border:1px solid ${border};">P1</td>
              <td style="padding:8px 10px;border:1px solid ${border};color:${accent};font-weight:500;">待确认</td>
              <td style="padding:8px 10px;border:1px solid ${border};color:${muted};">下周二 14:00</td>
            </tr>
            <tr>
              <td style="padding:8px 10px;border:1px solid ${border};">例行月度复盘材料初稿撰写</td>
              <td style="padding:8px 10px;border:1px solid ${border};">P2</td>
              <td style="padding:8px 10px;border:1px solid ${border};color:${muted};">按计划</td>
              <td style="padding:8px 10px;border:1px solid ${border};color:${muted};">下周四 17:00</td>
            </tr>
          </tbody>
        </table>

        <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;">三、下周重点计划</h2>
        <ol style="margin:0;padding-left:20px;display:grid;gap:6px;color:${muted};">
          <li>组织专项对齐会，落实上下游排期依赖与交付验收标准。</li>
          <li>汇总各模块指标周报，形成阶段性复盘结论与优化建议。</li>
        </ol>
      </div>
    </div>
  `;
}

function renderSheetMask(mask: HTMLElement, isDark: boolean): void {
  const bg = isDark ? '#1e1e1e' : '#ffffff';
  const header = isDark ? '#28282a' : '#f3f4f6';
  const border = isDark ? '#38383b' : '#e0e2e4';
  const text = isDark ? '#dcdfe4' : '#1f2329';
  const muted = isDark ? '#989da6' : '#646a73';
  const accent = isDark ? '#3b82f6' : '#1e6fff';

  const rows: Array<[string, string, string, string, string]> = [
    ['101', '季度预算执行与费用核对', '进行中', '高', '本周五'],
    ['102', '重点项目里程碑排期总表', '已确认', '高', '下周二'],
    ['103', '跨部门协作资源需求清单', '待审批', '中', '下周三'],
    ['104', '月度运营核心指标复盘', '进行中', '高', '下周四'],
    ['105', '供应商合作协议与台账更新', '已完成', '中', '已归档'],
    ['106', '新季度工作计划与风险预案', '草拟中', '中', '月底前'],
  ];

  const filledRowsHtml = rows
    .map(
      (r, idx) =>
        `<tr>
          <td style="width:44px;text-align:center;background:${header};color:${muted};border:1px solid ${border};font-family:Consolas,monospace;font-size:11.5px;">${idx + 1}</td>
          <td style="padding:5px 10px;border:1px solid ${border};font-family:Consolas,monospace;color:${muted};">${r[0]}</td>
          <td style="padding:5px 10px;border:1px solid ${border};">${r[1]}</td>
          <td style="padding:5px 10px;border:1px solid ${border};color:${accent};">${r[2]}</td>
          <td style="padding:5px 10px;border:1px solid ${border};color:${muted};">${r[3]}</td>
          <td style="padding:5px 10px;border:1px solid ${border};color:${muted};">${r[4]}</td>
        </tr>`
    )
    .join('');

  const emptyRowsHtml = Array.from({ length: 28 }, (_, i) => {
    const n = rows.length + i + 1;
    return `<tr>
      <td style="width:44px;height:28px;text-align:center;background:${header};color:${muted};border:1px solid ${border};font-family:Consolas,monospace;font-size:11.5px;">${n}</td>
      <td style="border:1px solid ${border};"></td>
      <td style="border:1px solid ${border};"></td>
      <td style="border:1px solid ${border};"></td>
      <td style="border:1px solid ${border};"></td>
      <td style="border:1px solid ${border};"></td>
    </tr>`;
  }).join('');

  mask.style.cssText =
    `position:fixed;inset:0;z-index:2147483647;background:${bg};color:${text};` +
    `display:flex;flex-direction:column;font-family:-apple-system,"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif;` +
    `font-size:13px;user-select:none;`;

  mask.innerHTML = `
    <div style="height:36px;display:flex;align-items:center;justify-content:space-between;padding:0 14px;background:${header};border-bottom:1px solid ${border};font-size:12.5px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="width:20px;height:20px;border-radius:3px;background:${accent};color:#fff;display:grid;place-items:center;font-weight:700;font-size:11px;">表</span>
        <strong style="font-weight:600;">项目排期与执行总表.xlsx</strong>
        <span style="color:${muted};font-size:11.5px;">已自动保存</span>
      </div>
      <span style="color:${muted};font-size:11.5px;">Sheet1 · 共 ${rows.length} 条记录</span>
    </div>
    <div style="height:26px;display:flex;align-items:center;border-bottom:1px solid ${border};font-size:12px;">
      <span style="width:52px;height:100%;display:grid;place-items:center;border-right:1px solid ${border};color:${muted};font-family:Consolas,monospace;">B1</span>
      <span style="width:32px;height:100%;display:grid;place-items:center;border-right:1px solid ${border};color:${muted};font-style:italic;font-family:Georgia,serif;">fx</span>
      <span style="padding:0 10px;color:${text};">季度预算执行与费用核对</span>
    </div>
    <div style="flex:1;overflow:auto;">
      <table style="width:100%;border-collapse:collapse;table-layout:fixed;">
        <thead>
          <tr style="background:${header};color:${muted};font-family:Consolas,monospace;font-size:11px;">
            <th style="width:44px;height:22px;border:1px solid ${border};"></th>
            <th style="width:90px;border:1px solid ${border};">A</th>
            <th style="border:1px solid ${border};">B</th>
            <th style="width:110px;border:1px solid ${border};">C</th>
            <th style="width:90px;border:1px solid ${border};">D</th>
            <th style="width:110px;border:1px solid ${border};">E</th>
          </tr>
          <tr style="background:${bg};color:${muted};font-size:12px;text-align:left;">
            <th style="text-align:center;background:${header};border:1px solid ${border};">#</th>
            <th style="padding:5px 10px;border:1px solid ${border};">编号</th>
            <th style="padding:5px 10px;border:1px solid ${border};">事项名称</th>
            <th style="padding:5px 10px;border:1px solid ${border};">进度状态</th>
            <th style="padding:5px 10px;border:1px solid ${border};">优先级</th>
            <th style="padding:5px 10px;border:1px solid ${border};">目标节点</th>
          </tr>
        </thead>
        <tbody>${filledRowsHtml}${emptyRowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderTerminalMask(mask: HTMLElement, isDark: boolean): void {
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

function renderBlankMask(mask: HTMLElement, isDark: boolean): void {
  const bg = isDark ? '#121316' : '#ffffff';
  mask.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${bg};`;
  mask.innerHTML = '';
}

export function renderBossMaskContent(mask: HTMLElement, opts: BossMaskOptions): void {
  const preset = resolveMaskPreset(opts.style, opts.activeTheme);
  if (preset === 'terminal') {
    renderTerminalMask(mask, opts.isDark);
  } else if (preset === 'sheet') {
    renderSheetMask(mask, opts.isDark);
  } else if (preset === 'blank') {
    renderBlankMask(mask, opts.isDark);
  } else {
    renderDocMask(mask, opts.isDark);
  }
}
