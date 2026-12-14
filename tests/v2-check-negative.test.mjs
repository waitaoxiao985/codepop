import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkFilm, decodePng, pngsVisuallyEqual } from '../src/v2/check.mjs';
import { findBrowserExecutable } from '../src/browser.mjs';
import { makePng } from './helpers/png.mjs';

test('pngsVisuallyEqual handles 3-channel RGB PNGs accurately without stride misalignment', () => {
  const rgbBase = makePng(16, 16, (x, y) => [30 + x * 4, 50 + y * 4, 120], { channels: 3 });
  const decoded = decodePng(rgbBase);
  assert.equal(decoded.channels, 3);
  assert.equal(decoded.data.length, 16 * 16 * 3);

  // Identical 3-channel RGB PNGs
  assert.equal(pngsVisuallyEqual(rgbBase, rgbBase), true);

  // Minor single-pixel compositor noise (+4) within tolerance
  const rgbNoisy = makePng(
    16,
    16,
    (x, y) => [30 + x * 4 + (x === 1 && y === 1 ? 4 : 0), 50 + y * 4, 120],
    { channels: 3 },
  );
  assert.equal(pngsVisuallyEqual(rgbBase, rgbNoisy), true);

  // Large diff on the very last pixel (where hardcoded i += 4 previously produced NaN and false-passed)
  const rgbLastPixelDiff = makePng(
    16,
    16,
    (x, y) => (x === 15 && y === 15 ? [255, 0, 0] : [30 + x * 4, 50 + y * 4, 120]),
    { channels: 3 },
  );
  assert.equal(pngsVisuallyEqual(rgbBase, rgbLastPixelDiff), false, 'must catch large diff on final RGB pixel');

  // Broad visual diff across RGB channels
  const rgbShifted = makePng(16, 16, (x, y) => [30 + y * 4, 50 + x * 4, 200], { channels: 3 });
  assert.equal(pngsVisuallyEqual(rgbBase, rgbShifted), false, 'must catch broad RGB visual change');

  // Cross-channel RGB vs RGBA comparison normalizes to RGBA accurately
  const rgbaSame = makePng(16, 16, (x, y) => [30 + x * 4, 50 + y * 4, 120, 255], { channels: 4 });
  assert.equal(pngsVisuallyEqual(rgbBase, rgbaSame), true, 'opaque RGBA matching RGB should be visually equal');
  const rgbaTransparent = makePng(16, 16, (x, y) => [30 + x * 4, 50 + y * 4, 120, 0], { channels: 4 });
  assert.equal(pngsVisuallyEqual(rgbBase, rgbaTransparent), false, 'transparent RGBA vs opaque RGB must not be equal');
});

async function writeFilm(dir, name, source) {
  const p = path.join(dir, name);
  await fsp.writeFile(p, source, 'utf8');
  return p;
}

const hasCode = (report, code) => report.issues.some((i) => i.code === code);

test('checkFilm catches objective negative defects on synthetic broken films', { timeout: 240000 }, async (t) => {
  if (!findBrowserExecutable()) {
    t.skip('Chrome/Edge not available');
    return;
  }

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codepop-v2-neg-'));
  try {
    await t.test('MOUNT_ERROR returns structured report with ok=false', async () => {
      const filmPath = await writeFilm(tmpDir, 'mount-err.mjs', `
export const meta = { title: 'mount-err', width: 320, height: 180, fps: 15, duration: 1 };
export function mount() {
  throw new Error('synthetic mount explosion');
}
export function render() {}
`);
      const report = await checkFilm({ filmPath, samples: 2 });
      assert.equal(report.ok, false);
      assert.equal(report.profile, 'technical');
      assert.ok(hasCode(report, 'MOUNT_ERROR'), `expected MOUNT_ERROR, got ${JSON.stringify(report.issues)}`);
    });

    await t.test('JS_ERROR and CONSOLE_ERROR are detected and fail gate', async () => {
      const jsErrFilm = await writeFilm(tmpDir, 'js-err.mjs', `
export const meta = { title: 'js-err', width: 320, height: 180, fps: 15, duration: 1 };
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  ctx.g.fillStyle = '#1b263b';
  ctx.g.fillRect(0, 0, ctx.width, ctx.height);
  ctx.g.fillStyle = '#e0e1dd';
  ctx.g.fillRect(20, 20, 80, 60);
  if (t > 0.2) throw new Error('synthetic render throw');
}
`);
      const jsRep = await checkFilm({ filmPath: jsErrFilm, samples: 3 });
      assert.equal(jsRep.ok, false);
      assert.ok(hasCode(jsRep, 'JS_ERROR'), `expected JS_ERROR, got ${JSON.stringify(jsRep.issues)}`);

      const consoleErrFilm = await writeFilm(tmpDir, 'console-err.mjs', `
export const meta = { title: 'console-err', width: 320, height: 180, fps: 15, duration: 1 };
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  console.error('synthetic console failure');
  ctx.g.fillStyle = '#1b263b';
  ctx.g.fillRect(0, 0, ctx.width, ctx.height);
  ctx.g.fillStyle = '#e0e1dd';
  ctx.g.fillRect(20, 20, 80, 60);
}
`);
      const conRep = await checkFilm({ filmPath: consoleErrFilm, samples: 2 });
      assert.equal(conRep.ok, false);
      assert.ok(hasCode(conRep, 'CONSOLE_ERROR'), `expected CONSOLE_ERROR, got ${JSON.stringify(conRep.issues)}`);
    });

    await t.test('NAN_STYLE, CSS_ANIMATION, TEXT_CLIPPED, and TEXT_OVERFLOW probes trigger', async () => {
      const domDefectsFilm = await writeFilm(tmpDir, 'dom-defects.mjs', `
export const meta = { title: 'dom-defects', width: 320, height: 180, fps: 15, duration: 1 };
export function mount(root) {
  root.style.background = '#101828';
  const styleEl = document.createElement('style');
  styleEl.textContent = '@keyframes badPulse { from { opacity: 0.5; } to { opacity: 1; } } .bad-anim { animation: badPulse 1s linear infinite; }';
  root.appendChild(styleEl);

  const nanEl = document.createElement('div');
  nanEl.setAttribute('style', 'position:absolute; left:10px; top:10px; width:40px; height:40px; background:#38bdf8; transform:translate(NaNpx, 0px);');
  root.appendChild(nanEl);

  const animEl = document.createElement('div');
  animEl.className = 'bad-anim';
  animEl.style.cssText = 'position:absolute; left:60px; top:10px; width:40px; height:40px; background:#f43f5e;';
  root.appendChild(animEl);

  const clipped = document.createElement('div');
  clipped.textContent = 'Extremely long headline text that definitely overflows this tiny fixed box';
  clipped.style.cssText = 'position:absolute; left:10px; top:70px; width:48px; height:18px; overflow:hidden; white-space:nowrap; font:700 20px sans-serif; color:#ffffff;';
  root.appendChild(clipped);

  const outside = document.createElement('div');
  outside.textContent = 'OFFSTAGE TEXT';
  outside.style.cssText = 'position:absolute; left:290px; top:120px; width:160px; height:30px; font:700 20px sans-serif; color:#fbbf24;';
  root.appendChild(outside);
}
export function render() {}
`);
      const rep = await checkFilm({ filmPath: domDefectsFilm, samples: 2 });
      assert.ok(hasCode(rep, 'NAN_STYLE'), `expected NAN_STYLE, got ${JSON.stringify(rep.issues)}`);
      assert.ok(hasCode(rep, 'CSS_ANIMATION'), `expected CSS_ANIMATION, got ${JSON.stringify(rep.issues)}`);
      assert.ok(
        hasCode(rep, 'TEXT_CLIPPED') || hasCode(rep, 'TEXT_OVERFLOW'),
        `expected TEXT_CLIPPED or TEXT_OVERFLOW, got ${JSON.stringify(rep.issues)}`,
      );
      assert.ok(hasCode(rep, 'TEXT_CLIPPED'), `expected TEXT_CLIPPED, got ${JSON.stringify(rep.issues)}`);
      assert.ok(hasCode(rep, 'TEXT_OVERFLOW'), `expected TEXT_OVERFLOW, got ${JSON.stringify(rep.issues)}`);
    });

    await t.test('BLANK_FILM and FLAT_FILM fail the technical gate', async () => {
      const blankFilm = await writeFilm(tmpDir, 'blank.mjs', `
export const meta = { title: 'blank', width: 320, height: 180, fps: 15, duration: 1 };
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  ctx.g.fillStyle = '#000000';
  ctx.g.fillRect(0, 0, ctx.width, ctx.height);
}
`);
      const blankRep = await checkFilm({ filmPath: blankFilm, samples: 2 });
      assert.equal(blankRep.ok, false);
      assert.ok(hasCode(blankRep, 'BLANK_FILM'), `expected BLANK_FILM, got ${JSON.stringify(blankRep.issues)}`);

      const flatFilm = await writeFilm(tmpDir, 'flat.mjs', `
export const meta = { title: 'flat', width: 320, height: 180, fps: 15, duration: 1 };
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  ctx.g.fillStyle = '#336699';
  ctx.g.fillRect(0, 0, ctx.width, ctx.height);
}
`);
      const flatRep = await checkFilm({ filmPath: flatFilm, samples: 2 });
      assert.equal(flatRep.ok, false);
      assert.ok(hasCode(flatRep, 'FLAT_FILM'), `expected FLAT_FILM, got ${JSON.stringify(flatRep.issues)}`);
    });

    await t.test('NONDETERMINISM is caught when det: true', async () => {
      const nondetFilm = await writeFilm(tmpDir, 'nondet.mjs', `
export const meta = { title: 'nondet', width: 320, height: 180, fps: 15, duration: 1 };
let callCount = 0;
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  callCount += 1;
  ctx.g.fillStyle = '#111827';
  ctx.g.fillRect(0, 0, ctx.width, ctx.height);
  ctx.g.fillStyle = callCount % 2 === 0 ? '#ef4444' : '#22c55e';
  ctx.g.fillRect(20 + (callCount * 23) % 180, 30, 90, 90);
}
`);
      const rep = await checkFilm({ filmPath: nondetFilm, samples: 3, det: true });
      assert.equal(rep.ok, false);
      assert.ok(hasCode(rep, 'NONDETERMINISM'), `expected NONDETERMINISM, got ${JSON.stringify(rep.issues)}`);
    });

    await t.test('pure-JS audio gates detect AUDIO_ALL_SILENT and AUDIO_UNDER_LEVEL', async () => {
      const silentAudioFilm = await writeFilm(tmpDir, 'audio-silent.mjs', `
export const meta = { title: 'audio-silent', width: 320, height: 180, fps: 15, duration: 1.2 };
export const audio = {
  tracks: [{ type: 'sfx', sfx: 'pop', start: 0.2, gain: 0.8 }],
  silenceWindows: [[0, 1.2]],
};
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  ctx.g.fillStyle = '#0f172a';
  ctx.g.fillRect(0, 0, ctx.width, ctx.height);
  ctx.g.fillStyle = '#f8fafc';
  ctx.g.fillRect(20, 20, 120, 80);
}
`);
      const silentRep = await checkFilm({ filmPath: silentAudioFilm, samples: 2 });
      assert.ok(hasCode(silentRep, 'AUDIO_ALL_SILENT'), `expected AUDIO_ALL_SILENT, got ${JSON.stringify(silentRep.issues)}`);

      const quietAudioFilm = await writeFilm(tmpDir, 'audio-quiet.mjs', `
export const meta = { title: 'audio-quiet', width: 320, height: 180, fps: 15, duration: 1.2 };
export const audio = {
  tracks: [{ type: 'sfx', sfx: 'pop', start: 0.2, gain: 0.01 }],
};
export function mount(root, ctx) {
  const c = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(c);
  ctx.g = c.getContext('2d');
}
export function render(t, ctx) {
  ctx.g.fillStyle = '#0f172a';
  ctx.g.fillRect(0, 0, ctx.width, ctx.height);
  ctx.g.fillStyle = '#f8fafc';
  ctx.g.fillRect(20, 20, 120, 80);
}
`);
      const quietRep = await checkFilm({ filmPath: quietAudioFilm, samples: 2 });
      assert.ok(hasCode(quietRep, 'AUDIO_UNDER_LEVEL'), `expected AUDIO_UNDER_LEVEL, got ${JSON.stringify(quietRep.issues)}`);
    });
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});
