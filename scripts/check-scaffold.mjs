#!/usr/bin/env node
/**
 * Scaffold self-test: proves `npm run theme:create` still produces a theme that
 * passes the architecture contract, typechecks and builds.
 *
 *   node scripts/check-scaffold.mjs
 *   node scripts/check-scaffold.mjs --keep     # keep the generated theme
 *
 * The generated theme is written to `themes/__scaffold_probe__`, exercised end
 * to end, then removed. Nothing else in the repo is touched.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, themesRoot } from './themes.mjs';
import { runChecks } from './check-architecture.mjs';

const PROBE_ID = 'scaffold-probe';
const PROBE_DIR = join(themesRoot, PROBE_ID);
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
  if (keep) return;
  if (existsSync(PROBE_DIR)) rmSync(PROBE_DIR, { recursive: true, force: true });
}

const steps = [];
let created = false;

try {
  cleanup();

  const scaffold = run(
    process.execPath,
    [join(repoRoot, 'scripts', 'create-theme.mjs'), PROBE_ID, 'Scaffold Probe', '--quiet'],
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
      manifest.runtime?.classPrefix === expectedPrefix &&
      manifest.runtime?.mountId === `${expectedPrefix}-host` &&
      manifest.dist === `dist/linuxdo-${PROBE_ID}.user.js`;
    steps.push({
      label: 'placeholder substitution',
      ok: substitutionOk,
      output: substitutionOk ? '' : `theme.json 未正确替换占位符: ${JSON.stringify(manifest.runtime)}`,
    });

    // Rejecting a duplicate id is part of the contract too.
    const duplicate = run(
      process.execPath,
      [join(repoRoot, 'scripts', 'create-theme.mjs'), PROBE_ID, 'again', '--quiet'],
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

    const report = runChecks();
    const probeFailures = report.failures.filter((line) => line.includes(PROBE_ID));
    steps.push({
      label: 'architecture contract',
      ok: probeFailures.length === 0,
      output: probeFailures.join('\n'),
    });

    const distPath = join(PROBE_DIR, manifest.dist);
    const banner = existsSync(distPath) ? readFileSync(distPath, 'utf8').slice(0, 4000) : '';
    const bannerOk = banner.includes(`@name         linuxdo-${PROBE_ID}`) && banner.includes('@match        https://linux.do/*');
    steps.push({
      label: 'userscript banner',
      ok: bannerOk,
      output: bannerOk ? '' : '产物缺少 @name / @match 油猴元数据',
    });
  }

  const failed = steps.filter((step) => !step.ok);
  for (const step of steps) {
    console.log(`${step.ok ? 'ok  ' : 'FAIL'}  ${step.label}`);
    if (!step.ok && step.output) console.log(`      ${step.output.replace(/\n/g, '\n      ')}`);
  }
  console.log(`\n[check-scaffold] ${steps.length - failed.length}/${steps.length} 通过`);
  process.exitCode = failed.length === 0 ? 0 : 1;
} finally {
  if (!keep) cleanup();
}
