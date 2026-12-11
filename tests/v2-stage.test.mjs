import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { validateFilmModule, resolveMeta, loadFilmModule, DEFAULT_META } from '../src/v2/film-loader.mjs';
import * as sdk from '../src/v2/sdk/index.mjs';
import { computeSheetTimestamps } from '../src/renderer.mjs';

// --- film-loader contract ---

test('validateFilmModule accepts mount+render and rejects missing exports', () => {
  const ok = { mount() {}, render() {} };
  assert.equal(validateFilmModule(ok, 'a.mjs'), ok);
  assert.throws(() => validateFilmModule({ render() {} }, 'a.mjs'), /mount/);
  assert.throws(() => validateFilmModule({ mount() {} }, 'a.mjs'), /render/);
  assert.throws(() => validateFilmModule(null, 'a.mjs'), /module object/);
});

test('resolveMeta applies defaults, film meta, and CLI overrides', () => {
  assert.deepEqual(resolveMeta({}, {}), { ...DEFAULT_META, duration: null, title: '<film>' });
  const mod = { meta: { width: 1080, height: 2060, fps: 30, duration: 12, title: 'T' } };
  const m = resolveMeta(mod, {}, 'x.mjs');
  assert.equal(m.width, 1080); assert.equal(m.height, 2060); assert.equal(m.duration, 12); assert.equal(m.title, 'T');
  const o = resolveMeta(mod, { width: 1920, duration: 20 }, 'x.mjs');
  assert.equal(o.width, 1920); assert.equal(o.duration, 20); assert.equal(o.height, 2060);
});

test('loadFilmModule imports a real film module and resolves meta/baseDir', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-film-'));
  const film = path.join(dir, 'film.mjs');
  fs.writeFileSync(film, `export const meta = { width: 1280, height: 720, fps: 24, duration: 4, title: 'unit' };\nexport function mount(root, ctx) { root.dataset.mounted = '1'; }\nexport function render(t, ctx, state) { state.last = t; }\n`);
  try {
    const loaded = await loadFilmModule(film);
    assert.equal(typeof loaded.module.mount, 'function');
    assert.equal(typeof loaded.module.render, 'function');
    assert.equal(loaded.meta.width, 1280);
    assert.equal(loaded.meta.duration, 4);
    assert.equal(loaded.baseDir, dir);
    const root = { dataset: {} }; const state = {};
    loaded.module.mount(root, {}); loaded.module.render(1.5, {}, state);
    assert.equal(root.dataset.mounted, '1'); assert.equal(state.last, 1.5);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- SDK determinism & math ---

test('SDK exposes the neutral atomic surface (no worlds/HUD)', () => {
  for (const name of ['clamp', 'lerp', 'spring', 'easeOutCubic', 'stepFps', 'seededRandom', 'createRng', 'createLogCamera', 'safeArea', 'fitFontSize', 'applyHalation', 'applyFilmGrainAndVignette', 'drawPaperTexture', 'drawChalkStroke', 'createBeatGrid']) {
    assert.equal(typeof sdk[name], 'function', `missing sdk.${name}`);
  }
  assert.equal(sdk.CINEMA_WORLDS, undefined);
});

test('seededRandom and createRng are reproducible', () => {
  assert.equal(sdk.seededRandom(42), sdk.seededRandom(42));
  assert.notEqual(sdk.seededRandom(42), sdk.seededRandom(43));
  const a = sdk.createRng(7); const b = sdk.createRng(7);
  const seqA = Array.from({ length: 8 }, () => a());
  const seqB = Array.from({ length: 8 }, () => b());
  assert.deepEqual(seqA, seqB);
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
});

test('spring settles to 1 and is deterministic; stepFps quantizes to 12fps', () => {
  assert.equal(sdk.spring(-1), 0);
  assert.ok(Math.abs(sdk.spring(5) - 1) < 1e-3);
  assert.equal(sdk.spring(0.3, { stiffness: 240, damping: 16 }), sdk.spring(0.3, { stiffness: 240, damping: 16 }));
  assert.equal(sdk.stepFps(0.19, 12), Math.floor(0.19 * 12) / 12);
  assert.equal(sdk.stepFps(0.19, 12), sdk.stepFps(0.191, 12));
});

test('createLogCamera spans magnitudes monotonically with 1/s focus weighting', () => {
  const cam = sdk.createLogCamera({ s0: 1, s1: 1000, x0: 0, y0: 0, x1: 100, y1: 0, width: 1920, height: 1080 });
  assert.ok(Math.abs(cam.eval(0).s - 1) < 1e-9);
  assert.ok(Math.abs(cam.eval(1).s - 1000) < 1e-6);
  let prev = cam.eval(0).s;
  for (let k = 0.1; k <= 1.0001; k += 0.1) {
    const s = cam.eval(k).s;
    assert.ok(s >= prev - 1e-9, 'scale must be monotonic');
    prev = s;
  }
  const p = cam.project(0, 0, 0);
  assert.equal(p.x, 960); assert.equal(p.y, 540);
});

test('rhythm beat grid math is exact and bias-free', () => {
  const grid = sdk.createBeatGrid(120, 0);
  assert.equal(grid.beatSec, 0.5);
  assert.equal(grid.barSec, 2);
  assert.equal(grid.bar(2), 4);
  assert.equal(grid.beatIndex(4.0), 8);
  assert.equal(grid.barIndex(4.0), 2);
  const anyBpm = sdk.createBeatGrid(90);
  assert.ok(Math.abs(anyBpm.beatSec - 60 / 90) < 1e-3);
});

test('layout safeArea honors platform physics and fitFontSize stays within bounds', () => {
  const z = sdk.safeArea({ width: 1080, height: 2060, platform: 'douyin-9x16' });
  assert.equal(z.top, Math.round(2060 * 0.12));
  assert.equal(z.bottom, Math.round(2060 * 0.22));
  assert.equal(z.right, Math.round(1080 * 0.14));
  assert.ok(z.w > 0 && z.h > 0);
  assert.deepEqual(sdk.opticalCenter(1920, 1080), { cx: 960, cy: 540 });
  const fakeCtx = { font: '', measureText: (s) => ({ width: s.length * 10 }) };
  const px = sdk.fitFontSize(fakeCtx, 'hello', 100, { max: 200, min: 8 });
  assert.ok(px >= 8 && px <= 200);
  assert.ok(fakeCtx.measureText('hello').width >= 0);
});

// --- optics determinism with a stub 2D context (no real canvas needed) ---

function stubCtx() {
  const calls = [];
  const rec = (name) => (...args) => { calls.push([name, ...args]); };
  return {
    calls,
    save: rec('save'), restore: rec('restore'),
    beginPath: rec('beginPath'), moveTo: rec('moveTo'), lineTo: rec('lineTo'),
    quadraticCurveTo: rec('quadraticCurveTo'), stroke: rec('stroke'),
    arc: rec('arc'), fill: rec('fill'),
    setTransform: rec('setTransform'), drawImage: rec('drawImage'),
    clearRect: rec('clearRect'), fillRect: rec('fillRect'),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    lineCap: '', lineJoin: '', strokeStyle: '', fillStyle: '', lineWidth: 0,
    globalAlpha: 1, globalCompositeOperation: '', filter: '',
  };
}

test('drawChalkStroke is a deterministic pure function of (t, seed)', () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 40 }, { x: 220, y: 10 }];
  const g1 = stubCtx(); const g2 = stubCtx();
  sdk.drawChalkStroke(g1, pts, { progress: 0.6, t: 1.0, seed: 5 });
  sdk.drawChalkStroke(g2, pts, { progress: 0.6, t: 1.0, seed: 5 });
  assert.deepEqual(g1.calls, g2.calls);
  assert.ok(g1.calls.length > 0);
  const g3 = stubCtx();
  sdk.drawChalkStroke(g3, pts, { progress: 0.6, t: 1.0, seed: 6 });
  assert.notDeepEqual(g1.calls, g3.calls);
});

// --- sheet timestamp math (shared with v1) ---

test('computeSheetTimestamps produces bounded, rounded timestamps', () => {
  const ts = computeSheetTimestamps(4, 10);
  assert.equal(ts.length, 4);
  for (const t of ts) assert.ok(t >= 0 && t < 10);
  const arr = computeSheetTimestamps([0, 2.5, 9.9], 10);
  assert.deepEqual(arr, [0, 2.5, 9.9]);
  assert.throws(() => computeSheetTimestamps(0, 10), /Invalid sheet/);
});
