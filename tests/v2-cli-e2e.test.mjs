import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findBrowserExecutable } from '../src/browser.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = path.join(ROOT, 'bin', 'codepop.mjs');

function runCli(args, { cwd = ROOT, timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error(`CLI timed out after ${timeoutMs}ms: codepop ${args.join(' ')}`));
      else resolve({ code, stdout, stderr });
    });
  });
}

test('CLI init creates v2 film.mjs + brief.md by default and legacy JSON with --legacy', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codepop-cli-init-'));
  try {
    // 1. v2 default init into a target directory
    const v2Dir = path.join(tmpDir, 'my-v2-film');
    const resV2 = await runCli(['init', v2Dir, '--aspect', '16:9'], { cwd: tmpDir });
    assert.equal(resV2.code, 0, `init v2 failed:\n${resV2.stdout}\n${resV2.stderr}`);
    const filmFile = path.join(v2Dir, 'film.mjs');
    const briefFile = path.join(v2Dir, 'brief.md');
    assert.equal(fs.existsSync(filmFile), true, 'expected film.mjs to be created');
    assert.equal(fs.existsSync(briefFile), true, 'expected brief.md to be created');
    const filmSrc = await fsp.readFile(filmFile, 'utf8');
    assert.match(filmSrc, /from\s+['"]codepop['"]/);
    assert.match(filmSrc, /export const meta\s*=/);
    assert.match(filmSrc, /export function mount\s*\(/);
    assert.match(filmSrc, /export function render\s*\(/);

    // 2. --legacy creates v1 storyboard JSON
    const legacyPath = path.join(tmpDir, 'legacy-plan.json');
    const resLegacy = await runCli(['init', legacyPath, '--legacy', '--aspect', '9:16'], { cwd: tmpDir });
    assert.equal(resLegacy.code, 0, `init --legacy failed:\n${resLegacy.stdout}\n${resLegacy.stderr}`);
    assert.equal(fs.existsSync(legacyPath), true, 'expected legacy storyboard JSON to be created');
    const plan = JSON.parse(await fsp.readFile(legacyPath, 'utf8'));
    assert.equal(plan.meta?.aspect, '9:16');
    assert.ok(Array.isArray(plan.scenes) && plan.scenes.length > 0);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test('CLI render rejects v1-only flags and unknown flags on v2 .mjs films', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codepop-cli-flags-'));
  try {
    const filmPath = path.join(tmpDir, 'film.mjs');
    await fsp.writeFile(filmPath, [
      'export const meta = { title: "flag-test", width: 320, height: 180, fps: 10, duration: 1 };',
      'export function mount(root, ctx) { const c = ctx.createCanvas(ctx.width, ctx.height); root.appendChild(c); ctx.g = c.getContext("2d"); }',
      'export function render(t, ctx) { ctx.g.fillStyle = "#123456"; ctx.g.fillRect(0, 0, ctx.width, ctx.height); }',
    ].join('\n'), 'utf8');

    const v1Flag = await runCli(['render', filmPath, '--theme', 'cyber-neon'], { cwd: tmpDir });
    assert.equal(v1Flag.code, 1, 'v1-only --theme flag must be rejected on v2 film');
    assert.match(v1Flag.stderr, /--theme.*legacy v1/i);

    const unknownFlag = await runCli(['render', filmPath, '--does-not-exist', '1'], { cwd: tmpDir });
    assert.equal(unknownFlag.code, 1, 'unknown flag must be rejected on v2 film');
    assert.match(unknownFlag.stderr, /Unknown flag --does-not-exist/i);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test('CLI validate, styleframe, and check --json end-to-end on external os.tmpdir() film importing codepop', { timeout: 180000 }, async (t) => {
  if (!findBrowserExecutable()) {
    t.skip('Chrome/Edge not available');
    return;
  }

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codepop-cli-e2e-'));
  try {
    // External film importing 'codepop' bare specifier
    const goodFilm = path.join(tmpDir, 'good-film.mjs');
    await fsp.writeFile(goodFilm, `
import { clamp, easeOutCubic } from 'codepop';
export const meta = { title: 'ext-e2e', width: 320, height: 180, fps: 15, duration: 1.5 };
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  const { g, width: W, height: H, duration } = ctx;
  const p = easeOutCubic(clamp(t / duration, 0, 1));
  g.fillStyle = '#111827';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#38BDF8';
  g.fillRect(20 + p * 140, 40, 100, 90);
  g.fillStyle = '#F8FAFC';
  g.fillRect(20, 150, Math.max(10, W * p - 40), 12);
}
`, 'utf8');

    // 1. validate <film.mjs> delegates to check and exits 0
    const valRes = await runCli(['validate', goodFilm, '--samples', '2'], { cwd: tmpDir });
    assert.equal(valRes.code, 0, `validate <film.mjs> failed:\n${valRes.stdout}\n${valRes.stderr}`);
    assert.match(valRes.stdout, /delegating "validate" to "codepop check"|No technical issues/i);

    // 2. styleframe on external film importing 'codepop'
    const sfOut = path.join(tmpDir, 'sf-out');
    const sfRes = await runCli(['styleframe', goodFilm, '--count', '2', '--out', sfOut], { cwd: tmpDir });
    assert.equal(sfRes.code, 0, `styleframe failed:\n${sfRes.stdout}\n${sfRes.stderr}`);
    const pngs = (await fsp.readdir(sfOut)).filter((f) => f.endsWith('.png'));
    assert.equal(pngs.length, 2, `expected 2 PNG styleframes, got ${pngs.join(', ')}`);

    // 3. check --json exits 0 on healthy film
    const chkGood = await runCli(['check', goodFilm, '--samples', '2', '--json'], { cwd: tmpDir });
    assert.equal(chkGood.code, 0, `check --json good failed:\n${chkGood.stdout}\n${chkGood.stderr}`);
    const goodReport = JSON.parse(chkGood.stdout);
    assert.equal(goodReport.ok, true);
    assert.equal(goodReport.data.summary.errors, 0);

    // 4. check --json exits 1 on broken film and still outputs valid JSON
    const badFilm = path.join(tmpDir, 'bad-film.mjs');
    await fsp.writeFile(badFilm, `
export const meta = { title: 'broken-e2e', width: 320, height: 180, fps: 15, duration: 1 };
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render() {
  throw new Error('intentional e2e render failure');
}
`, 'utf8');

    const chkBad = await runCli(['check', badFilm, '--samples', '2', '--json'], { cwd: tmpDir });
    assert.equal(chkBad.code, 1, 'check --json must exit 1 on a broken film');
    const badReport = JSON.parse(chkBad.stdout);
    assert.equal(badReport.ok, false);
    assert.ok(badReport.data.issues.some((i) => i.code === 'JS_ERROR'), `expected JS_ERROR in ${JSON.stringify(badReport.data.issues)}`);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});
