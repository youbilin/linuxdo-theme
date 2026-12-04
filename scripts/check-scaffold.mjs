#!/usr/bin/env node
/**
 * Scaffold self-test: proves `npm run theme:create` still produces a theme that
 * passes the architecture contract, typechecks, builds, and rejects bad inputs
 * without touching disk.
 *
 *   node scripts/check-scaffold.mjs
 *   node scripts/check-scaffold.mjs --keep     # keep the generated theme
 *
 * The generated theme is written to `themes/scaffold-probe`, exercised end
 * to end, then removed. Nothing else in the repo is touched.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, themesRoot } from './themes.mjs';
import { runChecks } from './check-architecture.mjs';

const PROBE_ID = 'scaffold-probe';
const PROBE_DIR = join(themesRoot, PROBE_ID);
const MULTI_ID = 'scaffold-multi-probe';
const MULTI_DIR = join(themesRoot, MULTI_ID);
const DRY_ID = 'scaffold-dry-probe';
const DRY_DIR = join(themesRoot, DRY_ID);
const CREATE_SCRIPT = join(repoRoot, 'scripts', 'create-theme.mjs');
const keep = process.argv.includes('--keep');

function run(command, args, label) {
  const result = spawnSync(command, args, { cwd: repoRoot, encoding: 'utf8' });
  const ok = !result.error && (result.status ?? 1) === 0;
  return {
    label,
    ok,
    output: `${result.stdout || ''}${result.stderr || ''}`.trim().split('\n').slice(-6).join('\n'),
  };
}

function cleanup() {
  if (existsSync(DRY_DIR)) rmSync(DRY_DIR, { recursive: true, force: true });
  if (keep) return;
  if (existsSync(PROBE_DIR)) rmSync(PROBE_DIR, { recursive: true, force: true });
  if (existsSync(MULTI_DIR)) rmSync(MULTI_DIR, { recursive: true, force: true });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    cleanup();
    process.exit(130);
  });
}

const steps = [];
let created = false;

try {
  cleanup();

  // 1. CLI validation & dry-run (must never touch disk)
  const dryRun = run(
    process.execPath,
    [CREATE_SCRIPT, DRY_ID, 'Dry Probe', '--prefix=ld-dry', '--author=tester', '--dry-run'],
    'dry-run writes nothing'
  );
  const dryUntouched = dryRun.ok && !existsSync(DRY_DIR);
  steps.push({
    label: 'dry-run writes nothing',
    ok: dryUntouched,
    output: dryUntouched ? '' : dryRun.output || 'dry-run 写入了目录',
  });

  const invalidCases = [
    ['123-bad', 'Bad Id'],
    ['shared', 'Reserved Id'],
    ['bad-name', 'Has\\Backslash'],
    ['bad-flag', 'Unknown Flag', '--nonexistent-flag'],
  ];
  const badRejected = invalidCases.every((caseArgs) => {
    const res = run(process.execPath, [CREATE_SCRIPT, ...caseArgs, '--quiet'], 'reject');
    return !res.ok && !existsSync(join(themesRoot, caseArgs[0]));
  });
  steps.push({
    label: 'invalid inputs rejected cleanly',
    ok: badRejected,
    output: badRejected ? '' : '非法参数未被拒绝或残留了目录',
  });

  // 2. Real scaffold generation
  const scaffold = run(
    process.execPath,
    [CREATE_SCRIPT, PROBE_ID, 'Scaffold Probe', '--author=scaffold-bot', '--quiet'],
    'theme:create'
  );
  steps.push(scaffold);
  created = scaffold.ok;

  if (created) {
    const manifestPath = join(PROBE_DIR, 'theme.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const expectedPrefix = `ld-${PROBE_ID}`;
    const substitutionOk =
      manifest.id === PROBE_ID &&
      manifest.author === 'scaffold-bot' &&
      manifest.runtime?.classPrefix === expectedPrefix &&
      manifest.runtime?.mountId === `${expectedPrefix}-host` &&
      manifest.runtime?.storagePrefix === `ld_${PROBE_ID.replace(/-/g, '_')}` &&
      manifest.dist === `dist/linuxdo-${PROBE_ID}.user.js`;
    steps.push({
      label: 'placeholder substitution',
      ok: substitutionOk,
      output: substitutionOk ? '' : `theme.json 未正确替换占位符: ${JSON.stringify(manifest.runtime)}`,
    });

    // Rejecting a duplicate id is part of the contract too.
    const duplicate = run(
      process.execPath,
      [CREATE_SCRIPT, PROBE_ID, 'again', '--quiet'],
      'duplicate id rejected'
    );
    steps.push({ label: 'duplicate id rejected', ok: !duplicate.ok, output: duplicate.ok ? '重复创建没有被拒绝' : '' });

    steps.push(run(process.execPath, [join(repoRoot, 'scripts', 'typecheck-all.mjs'), `--theme=${PROBE_ID}`], 'typecheck'));
    steps.push(
      run(
        process.execPath,
        [join(repoRoot, 'scripts', 'build-all.mjs'), `--theme=${PROBE_ID}`, '--skip-typecheck'],
        'build'
      )
    );

    const report = runChecks({ themeIds: [PROBE_ID] });
    const probeFailures = report.failures.filter((line) => line.includes(PROBE_ID) || line.includes('templates/theme'));
    steps.push({
      label: 'architecture contract',
      ok: probeFailures.length === 0,
      output: probeFailures.join('\n'),
    });

    const distPath = join(PROBE_DIR, manifest.dist);
    const banner = existsSync(distPath) ? readFileSync(distPath, 'utf8').slice(0, 4000) : '';
    const bannerOk =
      new RegExp(`@name\\s+linuxdo-${PROBE_ID}\\b`).test(banner) &&
      /@version\s+0\.1\.0\b/.test(banner) &&
      /@match\s+https:\/\/linux\.do\/\*/.test(banner) &&
      /@exclude\s+https:\/\/linux\.do\/login\*/.test(banner) &&
      /@run-at\s+document-start\b/.test(banner);
    steps.push({
      label: 'userscript banner',
      ok: bannerOk,
      output: bannerOk ? '' : '产物缺少 @name / @version / @match / @exclude / @run-at 油猴元数据',
    });

    // A scaffold that typechecks but ships a mount the SDK rejects is worse than
    // one that fails to build. Assert the runtime contract statically: the two
    // DOM markers, the storage namespace call, and the settings panel wiring.
    const appPath = join(PROBE_DIR, 'src', 'App.tsx');
    const appText = existsSync(appPath) ? readFileSync(appPath, 'utf8') : '';
    const mainPath = join(PROBE_DIR, 'src', 'main.tsx');
    const mainText = existsSync(mainPath) ? readFileSync(mainPath, 'utf8') : '';
    const wiring = [
      ['data-ld-theme-root', appText],
      ['data-ld-scroller', appText],
      ['configureStorageNamespace', mainText],
      ['injectThemeStyles', mainText],
      ['useSettings', appText],
      ['SettingsPanel', appText],
      ['SiteLauncher', appText],
      ['QuickSearch', appText],
      ['useTopicPrefetch', appText],
      ['filterTopicList', appText],
    ];
    const missing = wiring.filter(([token, source]) => !source.includes(token)).map(([token]) => token);
    steps.push({
      label: 'runtime wiring',
      ok: missing.length === 0,
      output: missing.length === 0 ? '' : `缺少: ${missing.join(', ')}`,
    });

    const bundleText = existsSync(distPath) ? readFileSync(distPath, 'utf8') : '';
    const bundled = [
      ['settings-tab', bundleText],
      ['modal-card', bundleText],
      ['data-ld-theme-root', bundleText],
      ['data-ld-scroller', bundleText],
      ['[class*=-settings-row]', bundleText],
      ['post-block', bundleText],
      ['jump-bar', bundleText],
      ['settings-group', bundleText],
      ['site-launcher', bundleText],
      ['credit.linux.do', bundleText],
      ['cdk.linux.do', bundleText],
    ];
    const unbundled = bundled.filter(([token, source]) => !source.includes(token)).map(([token]) => token);
    steps.push({
      label: 'bundle carries the shell',
      ok: unbundled.length === 0,
      output: unbundled.length === 0 ? '' : `产物缺少: ${unbundled.join(', ')}`,
    });
  }

  // 3. Multi-dimensional scaffold combination (preset + layout + density + accent + features=all)
  const multi = run(
    process.execPath,
    [
      CREATE_SCRIPT,
      MULTI_ID,
      'Multi Dim Probe',
      '--preset=editorial',
      '--layout=split',
      '--density=compact',
      '--accent=emerald',
      '--motion=snappy',
      '--font-scale=lg',
      '--features=all',
      '--quiet',
    ],
    'multi-dimensional theme:create'
  );
  steps.push(multi);
  if (multi.ok) {
    const multiManifest = JSON.parse(readFileSync(join(MULTI_DIR, 'theme.json'), 'utf8'));
    const multiOk =
      multiManifest.runtime?.preset === 'editorial' &&
      multiManifest.runtime?.defaults?.layoutMode === 'split' &&
      multiManifest.runtime?.defaults?.readerMode === 'split' &&
      multiManifest.runtime?.defaults?.density === 'compact' &&
      multiManifest.runtime?.defaults?.accentPreset === 'emerald' &&
      multiManifest.runtime?.defaults?.motionProfile === 'snappy' &&
      multiManifest.runtime?.defaults?.fontScale === 'lg' &&
      Array.isArray(multiManifest.userscript?.connect) &&
      multiManifest.userscript.connect.includes('credit.linux.do');
    steps.push({
      label: 'multi-dimensional manifest',
      ok: multiOk,
      output: multiOk ? '' : `多维配置异常: ${JSON.stringify(multiManifest.runtime)}`,
    });
    const multiReport = runChecks({ themeIds: [MULTI_ID] });
    const multiFailures = multiReport.failures.filter((line) => line.includes(MULTI_ID));
    steps.push({
      label: 'multi-dimensional architecture contract',
      ok: multiFailures.length === 0,
      output: multiFailures.join('\n'),
    });
    steps.push(
      run(
        process.execPath,
        [join(repoRoot, 'scripts', 'build-all.mjs'), `--theme=${MULTI_ID}`, '--skip-typecheck'],
        'multi-dimensional build'
      )
    );
  }

  const failed = steps.filter((step) => !step.ok);
  for (const step of steps) {
    console.log(`${step.ok ? 'ok  ' : 'FAIL'}  ${step.label}`);
    if (!step.ok && step.output) console.log(`      ${step.output.replace(/\n/g, '\n      ')}`);
  }
  console.log(`\n[check-scaffold] ${steps.length - failed.length}/${steps.length} 通过`);
  process.exitCode = failed.length === 0 ? 0 : 1;
} finally {
  cleanup();
}
