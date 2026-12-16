// Skill self-bootstrap: locate engine, wrapper passthrough, install stamp/update, pipeline plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { locateEngine, cacheEngineDir } from '../skills/codepop/scripts/bootstrap.mjs';
import { planPipeline } from '../skills/codepop/scripts/pipeline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'codepop.mjs');
const SKILL = path.join(ROOT, 'skills', 'codepop');

test('bootstrap locates the in-repo engine and VERSION matches package.json', async () => {
  const engine = await locateEngine({ env: { ...process.env, CODEPOP_HOME: '' } });
  assert.equal(engine.source, 'repo');
  assert.equal(engine.cliPath, CLI);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(SKILL, 'VERSION'), 'utf8').trim(), pkg.version);
  assert.equal(engine.version, pkg.version);
});

test('bootstrap honors CODEPOP_HOME and rejects a bad one', async () => {
  const engine = await locateEngine({ env: { ...process.env, CODEPOP_HOME: ROOT } });
  assert.equal(engine.source, 'CODEPOP_HOME');
  await assert.rejects(
    () => locateEngine({ env: { ...process.env, CODEPOP_HOME: '/nonexistent-codepop' } }),
    /CODEPOP_HOME/,
  );
  assert.equal(cacheEngineDir({ CODEPOP_CACHE: '/tmp/x' }), path.resolve('/tmp/x'));
});

test('wrapper forwards CLI args without PATH install', () => {
  const res = spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'codepop.mjs'), '--version'], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /^\d+\.\d+\.\d+/);
});

test('install-skill stamps version, skips when current, updates when stale', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-skill-'));
  const target = path.join(dir, 'skills');
  const run = () => spawnSync(process.execPath, [CLI, 'install-skill', '--target', target], { encoding: 'utf8' });

  const first = run();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /\[INSTALLED\]/);
  const stampPath = path.join(target, 'codepop', '.codepop-skill.json');
  const stamp = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
  assert.equal(stamp.name, 'codepop');
  assert.ok(fs.existsSync(path.join(target, 'codepop', 'scripts', 'bootstrap.mjs')));
  assert.ok(fs.existsSync(path.join(target, 'codepop', 'references', 'qa-playbook.md')));
  const origin = JSON.parse(fs.readFileSync(path.join(target, 'codepop', '.codepop-origin.json'), 'utf8'));
  assert.equal(origin.engineDir, ROOT);

  const second = run();
  assert.match(second.stdout, /\[SKIP\].*already installed/);

  fs.writeFileSync(stampPath, JSON.stringify({ name: 'codepop', version: '0.0.1' }));
  const third = run();
  assert.match(third.stdout, /\[UPDATED\].*v0\.0\.1 -> /);
  assert.notEqual(JSON.parse(fs.readFileSync(stampPath, 'utf8')).version, '0.0.1');
});

test('pipeline plan is check -> render -> audit with profile passthrough', () => {
  const { steps, out } = planPipeline({
    film: 'examples/v2/one-line/film.mjs', quality: 'delivery',
    auditProfile: 'douyin-knowledge', allowRanges: '1-1.2',
  });
  assert.deepEqual(steps.map((s) => s.name), ['check', 'render', 'audit']);
  assert.ok(steps[0].args.includes('--det'));
  assert.ok(steps[1].args.join(' ').includes('--audit-profile douyin-knowledge'));
  assert.ok(steps[2].args.join(' ').includes('--allow-ranges 1-1.2'));
  assert.ok(out.endsWith('.mp4'));

  const dry = spawnSync(process.execPath, [
    path.join(SKILL, 'scripts', 'pipeline.mjs'),
    path.join(ROOT, 'examples/v2/one-line/film.mjs'), '--dry-run',
  ], { encoding: 'utf8' });
  assert.equal(dry.status, 0, dry.stderr);
  const summary = JSON.parse(dry.stdout);
  assert.equal(summary.dryRun, true);
  assert.equal(summary.steps.length, 3);
});
