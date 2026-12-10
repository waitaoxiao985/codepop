import assert from 'node:assert/strict';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  VALID_CINEMA_WORLDS,
  VALID_TRANSITIONS,
  VALID_MUSIC_KEYS,
  CINEMA_WORLD_DEFAULTS as SCHEMA_CINEMA_DEFAULTS,
  validateStoryboard,
  normalizeStoryboard,
  lintScriptSubtitles,
} from '../src/schema.mjs';
import {
  CINEMA_WORLDS,
  CINEMA_WORLD_NAMES,
  CINEMA_WORLD_DEFAULTS as LOOK_CINEMA_DEFAULTS,
  CINEMA_LOOK,
  resolveCinemaConfig,
  createLogCamera,
  drawCinemaSubtitles,
} from '../src/web/cinema-look.mjs';
import { createBeatGrid, BGM_DEFAULT_BPM } from '../src/web/rhythm.mjs';
import {
  SFX_TYPES,
  resolveNoteFreq,
  applyHushEnvelope,
  synthesizeTrack,
} from '../src/audio/synth.mjs';
import {
  collectSfxEvents,
  collectHushWindows,
  mixVoiceoversWithDucking,
} from '../src/audio/voiceover.mjs';
import { compositeCrossTransition } from '../src/web/canvas-scenes.mjs';
import {
  analyzeFloodFrames,
  analyzeHookQuality,
  runSubtitleLint,
} from '../src/audit.mjs';
import { computeAudioSignature } from '../src/studio.mjs';
import {
  computeDeterminismTimestamps,
  seededShuffle,
  verifyDeterminism,
} from '../src/renderer.mjs';
import { findBrowserExecutable } from '../src/browser.mjs';
import { safeRemoveDir } from '../src/utils.mjs';

function rmsRange(stereo, startFrame, endFrame) {
  let sumSq = 0;
  let count = 0;
  const maxFrame = Math.floor(stereo.length / 2);
  const s = Math.max(0, startFrame);
  const e = Math.min(maxFrame, endFrame);
  for (let f = s; f < e; f++) {
    const l = stereo[f * 2];
    const r = stereo[f * 2 + 1];
    sumSq += 0.5 * (l * l + r * r);
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

function createMock2dContext() {
  const ops = [];
  const stateStack = [];
  const state = {
    globalAlpha: 1,
    filter: 'none',
    fillStyle: '#000',
    strokeStyle: '#000',
    font: '24px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    scaleX: 1,
    scaleY: 1,
  };
  return {
    ops,
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get filter() { return state.filter; },
    set filter(v) { state.filter = v; },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get font() { return state.font; },
    set font(v) { state.font = v; },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = v; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(v) { state.textBaseline = v; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = v; },
    get shadowColor() { return state.shadowColor; },
    set shadowColor(v) { state.shadowColor = v; },
    get shadowBlur() { return state.shadowBlur; },
    set shadowBlur(v) { state.shadowBlur = v; },
    get shadowOffsetY() { return state.shadowOffsetY; },
    set shadowOffsetY(v) { state.shadowOffsetY = v; },
    save() { stateStack.push({ ...state }); },
    restore() { Object.assign(state, stateStack.pop() || {}); },
    translate() {},
    scale(sx, sy) { state.scaleX *= sx; state.scaleY *= (sy ?? sx); },
    beginPath() {},
    rect() {},
    arc() {},
    clip() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fillRect(x, y, w, h) { ops.push({ op: 'fillRect', x, y, w, h, alpha: state.globalAlpha }); },
    fillText(text, x, y) { ops.push({ op: 'fillText', text, x, y, alpha: state.globalAlpha, font: state.font }); },
    strokeText(text, x, y) { ops.push({ op: 'strokeText', text, x, y }); },
    drawImage(img, x, y, w, h) {
      ops.push({ op: 'drawImage', img, x, y, w, h, alpha: state.globalAlpha, filter: state.filter, scaleX: state.scaleX, scaleY: state.scaleY });
    },
    measureText(str) { return { width: String(str || '').length * 16 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
  };
}

function makeRgbFrames(width, height, frameSpecs) {
  const frameBytes = width * height * 3;
  const buf = Buffer.alloc(frameBytes * frameSpecs.length);
  frameSpecs.forEach((paintPixel, f) => {
    const base = f * frameBytes;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [r, g, b] = paintPixel(x, y, f);
        const off = base + (y * width + x) * 3;
        buf[off] = r;
        buf[off + 1] = g;
        buf[off + 2] = b;
      }
    }
  });
  return buf;
}

test('5 cinema worlds keep single-source defaults consistent between schema.mjs and cinema-look.mjs with warm passthrough', () => {
  const expectedWorlds = ['vibe-nocturne', 'vibe-gilded', 'vibe-fable', 'vibe-editorial', 'vibe-ink'];
  assert.deepEqual([...VALID_CINEMA_WORLDS], expectedWorlds);
  assert.deepEqual([...CINEMA_WORLD_NAMES], expectedWorlds);

  for (const world of expectedWorlds) {
    const sDef = SCHEMA_CINEMA_DEFAULTS[world];
    const lDef = LOOK_CINEMA_DEFAULTS[world];
    assert.ok(sDef, `schema.mjs missing defaults for ${world}`);
    assert.ok(lDef, `cinema-look.mjs missing defaults for ${world}`);
    for (const key of ['captionStyle', 'halation', 'grain', 'vignette', 'warm']) {
      assert.equal(sDef[key], lDef[key], `${world}.${key} diverged (${sDef[key]} vs ${lDef[key]})`);
    }

    const cfg = resolveCinemaConfig({ world });
    assert.equal(cfg.worldName, world);
    assert.equal(cfg.halation, sDef.halation);
    assert.equal(cfg.grain, sDef.grain);
    assert.equal(cfg.vignette, sDef.vignette);
    assert.equal(cfg.warm, sDef.warm);
    assert.equal(cfg.captionStyle, sDef.captionStyle);
  }

  assert.equal(CINEMA_WORLDS['vibe-editorial'].isLight, true);
  assert.equal(CINEMA_WORLDS['vibe-ink'].isLight, true);
  assert.equal(resolveCinemaConfig({ world: 'vibe-ink', mode: 'dark' }).isLight, false);
  assert.equal(resolveCinemaConfig({ world: 'vibe-nocturne', enabled: false }), null);

  const raw = {
    meta: {
      title: 'Warm Passthrough',
      cinema: { world: 'vibe-editorial', warm: 0.72, halation: 0.2 },
    },
    scenes: [{ type: 'hook-burst', duration: 3, props: { title: 'Test' } }],
  };
  const v = validateStoryboard(raw);
  assert.equal(v.valid, true, `unexpected errors: ${v.errors.join('; ')}`);
  const plan = normalizeStoryboard(raw);
  assert.equal(plan.meta.cinema.world, 'vibe-editorial');
  assert.equal(plan.meta.cinema.warm, 0.72);
  assert.equal(plan.meta.cinema.halation, 0.2);
  assert.equal(plan.meta.cinema.grain, SCHEMA_CINEMA_DEFAULTS['vibe-editorial'].grain);

  const badWarm = validateStoryboard({
    meta: { cinema: { world: 'vibe-gilded', warm: 1.5 } },
    scenes: [{ type: 'hook-burst', duration: 3, props: { title: 'Bad' } }],
  });
  assert.equal(badWarm.valid, false);
  assert.ok(badWarm.errors.some((e) => e.includes('meta.cinema.warm')));
});

test('createLogCamera obeys exponential scale & 1/s focus weighting across 16:9 and 9:16 layouts', () => {
  const s0 = 1e-4;
  const s1 = 1e8;
  const x0 = 10;
  const y0 = -20;
  const x1 = 420;
  const y1 = 180;

  const cam16 = createLogCamera({ s0, s1, x0, y0, x1, y1, width: 1920, height: 1080 });
  const cam9 = createLogCamera({ s0, s1, x0, y0, x1, y1, width: 1080, height: 2060 });

  assert.equal(CINEMA_LOOK.createLogCamera, createLogCamera);

  const st0 = cam16.eval(0);
  const stMid = cam16.eval(0.5);
  const st1 = cam16.eval(1);

  assert.ok(Math.abs(st0.s - s0) / s0 < 1e-9);
  assert.ok(Math.abs(st1.s - s1) / s1 < 1e-9);
  const expectedMidS = Math.sqrt(s0 * s1);
  assert.ok(Math.abs(stMid.s - expectedMidS) / expectedMidS < 1e-9, `mid scale ${stMid.s} != geometric mean ${expectedMidS}`);

  // Verify exact 1/s focus weighting formula
  const inv0 = 1 / s0;
  const inv1 = 1 / s1;
  const expectedWeight = ((1 / stMid.s) - inv0) / (inv1 - inv0);
  const expectedX = x0 + (x1 - x0) * expectedWeight;
  const expectedY = y0 + (y1 - y0) * expectedWeight;
  assert.ok(Math.abs(stMid.x - expectedX) < 1e-9);
  assert.ok(Math.abs(stMid.y - expectedY) < 1e-9);

  // Projecting current focus point lands exactly at viewport center in both 16:9 and 9:16
  const p16 = cam16.project(stMid.x, stMid.y, stMid);
  assert.ok(Math.abs(p16.x - 960) < 1e-6 && Math.abs(p16.y - 540) < 1e-6);
  const st9Mid = cam9.eval(0.5);
  const p9 = cam9.project(st9Mid.x, st9Mid.y, st9Mid);
  assert.ok(Math.abs(p9.x - 540) < 1e-6 && Math.abs(p9.y - 1030) < 1e-6);
  assert.equal(cam9.screenScale(0.5), st9Mid.s);

  // Portrait 9:16 Douyin safe-zone subtitle placement check (y in ~70%-82% band, x shifted clear of right 14%)
  const mockPortrait = createMock2dContext();
  drawCinemaSubtitles(
    mockPortrait,
    1.0,
    [{ start: 0.2, end: 2.5, text: '对折四十二次抵达月球', en: '42 folds reach the Moon' }],
    'cinema-bilingual',
    { width: 1080, height: 2060, world: 'vibe-nocturne' },
  );
  const textOps = mockPortrait.ops.filter((o) => o.op === 'fillText');
  assert.ok(textOps.length > 0, 'portrait drawCinemaSubtitles should draw glyphs');
  for (const op of textOps) {
    assert.ok(op.y > 2060 * 0.65 && op.y < 2060 * 0.85, `portrait subtitle y=${op.y} outside safe band`);
    assert.ok(op.x >= 1080 * 0.10 && op.x <= 1080 * 0.88, `portrait subtitle x=${op.x} breached symmetric Douyin safe zone`);
  }
  const xs = textOps.map((o) => o.x);
  const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
  assert.ok(Math.abs(midX - 540) <= 30, `portrait subtitle midpoint ${midX.toFixed(1)} should stay optically centered around 540`);
});

test('createBeatGrid, atBeat/atBar, snapSubtitlesToBeat, and lintScriptSubtitles enforce rhythm and readability', () => {
  assert.equal(BGM_DEFAULT_BPM['ambient-drone'], 60);
  const grid = createBeatGrid(120, 0.25);
  assert.equal(grid.beatSec, 0.5);
  assert.equal(grid.barSec, 2.0);
  assert.equal(grid.beat(0), 0.25);
  assert.equal(grid.beat(3), 1.75);
  assert.equal(grid.bar(2), 4.25);
  assert.equal(grid.half(1), 1.25);
  assert.equal(grid.e8(1), 0.5);
  assert.equal(grid.snap(1.13, 0.5), 1.25);
  assert.equal(grid.snap(1.13, 'bar'), 0.25);
  assert.ok(Math.abs(grid.phase(0.5) - 0.5) < 1e-6);

  const plan = normalizeStoryboard({
    meta: {
      aspect: '16:9',
      bpm: 120,
      beatOffset: 0,
      musicKey: 'F',
      snapSubtitlesToBeat: true,
      cinema: { world: 'vibe-nocturne' },
    },
    scenes: [
      {
        id: 's1',
        type: 'hook-burst',
        duration: 6,
        props: { title: 'Beat' },
        sfx: [
          { atBeat: 2, type: 'bell', note: 'F5' },
          { atBar: 1, type: 'page', rotate: true },
        ],
        subtitles: [
          { start: 0.13, end: 2.0, text: '零点一毫米的纸' },
          { start: 2.38, end: 4.5, text: '对折四十二次' },
        ],
      },
    ],
  });

  const sfx = plan.scenes[0].sfx;
  assert.equal(sfx[0].time, 1.0);
  assert.equal(sfx[1].time, 2.0);
  // Half-beat grid at 120 BPM is 0.25s steps: 0.13 -> 0.25, 2.38 -> 2.5
  assert.equal(plan.scenes[0].subtitles[0].start, 0.25);
  assert.equal(plan.scenes[0].subtitles[1].start, 2.5);

  // Lint catches all 4 issues: line length, reading speed >5.5 chars/s, gap <0.2s, em-dash >3
  const badLint = lintScriptSubtitles({
    meta: { aspect: '9:16', cinema: 'vibe-gilded' },
    scenes: [
      {
        id: 'dense',
        duration: 8,
        subtitles: [
          { start: 0.0, end: 1.0, text: '这一行字幕在竖屏模式下超过十四个汉字一定会触发超长和超速告警——一——二' },
          { start: 1.05, end: 3.0, text: '间隔过短——三——四' },
        ],
      },
    ],
  });
  assert.ok(badLint.warnings.some((w) => w.includes('[subtitle-length]')));
  assert.ok(badLint.warnings.some((w) => w.includes('[subtitle-speed]')));
  assert.ok(badLint.warnings.some((w) => w.includes('[subtitle-gap]')));
  assert.ok(badLint.warnings.some((w) => w.includes('[subtitle-emdash]')));
  assert.ok(badLint.stats.maxCharsPerSec > 5.5);
  assert.equal(badLint.stats.emDashCount, 4);

  const cleanLint = lintScriptSubtitles({
    meta: { aspect: '16:9', cinema: 'vibe-nocturne' },
    scenes: [
      {
        id: 'clean',
        duration: 6,
        subtitles: [
          { start: 0.2, end: 2.7, text: '一张纸厚度只有零点一毫米' },
          { start: 3.1, end: 5.6, text: '对折四十二次直抵月球' },
        ],
      },
    ],
  });
  assert.deepEqual(cleanLint.warnings, []);
});

test('SFX rotate determinism, in-key instruments, tactile foley, exact 0.0 hush, and -10dB voiceover ducking', () => {
  const sr = 22050;

  // In-key note frequency resolution
  assert.ok(Math.abs(resolveNoteFreq('A4', 'F') - 440) < 0.01);
  assert.ok(Math.abs(resolveNoteFreq('F4', 'F') - 349.23) < 0.2);
  assert.ok(VALID_MUSIC_KEYS.includes('F') && VALID_MUSIC_KEYS.includes('Dm'));

  // rotate: true varies repeated hits deterministically; rotate: false repeats identically
  const rotA = synthesizeTrack({
    duration: 2.0,
    style: 'none',
    musicKey: 'F',
    sfxEvents: [
      { time: 0.1, type: 'page', gain: 0.85, rotate: true },
      { time: 1.0, type: 'page', gain: 0.85, rotate: true },
    ],
    sampleRate: sr,
  });
  const rotB = synthesizeTrack({
    duration: 2.0,
    style: 'none',
    musicKey: 'F',
    sfxEvents: [
      { time: 0.1, type: 'page', gain: 0.85, rotate: true },
      { time: 1.0, type: 'page', gain: 0.85, rotate: true },
    ],
    sampleRate: sr,
  });
  assert.deepEqual(rotA.samples, rotB.samples, 'rotate:true must be 100% deterministic across runs');

  const hit1Start = Math.floor(0.1 * sr) * 2;
  const hit2Start = Math.floor(1.0 * sr) * 2;
  const cmpLen = Math.floor(0.25 * sr) * 2;
  let rotDiff = 0;
  for (let i = 0; i < cmpLen; i++) rotDiff += Math.abs(rotA.samples[hit1Start + i] - rotA.samples[hit2Start + i]);
  assert.ok(rotDiff > 5, 'rotate:true must differentiate consecutive identical SFX hits');

  const fixed = synthesizeTrack({
    duration: 2.0,
    style: 'none',
    sfxEvents: [
      { time: 0.1, type: 'gear', gain: 0.85, rotate: false },
      { time: 1.0, type: 'gear', gain: 0.85, rotate: false },
    ],
    sampleRate: sr,
  });
  let fixedDiff = 0;
  for (let i = 0; i < cmpLen; i++) fixedDiff += Math.abs(fixed.samples[hit1Start + i] - fixed.samples[hit2Start + i]);
  assert.ok(fixedDiff < 1e-4, `rotate:false hits should match identically (diff=${fixedDiff})`);

  // In-key instruments + tactile foley all produce audible waveforms
  for (const type of ['bell', 'pluck', 'soft-piano', 'page', 'gear', 'drop', 'sub-drop']) {
    assert.ok(SFX_TYPES.includes(type), `missing SFX type ${type}`);
    const out = synthesizeTrack({
      duration: 1.2,
      style: 'none',
      musicKey: 'F',
      sfxEvents: [{ time: 0.1, type, gain: 0.9 }],
      sampleRate: sr,
    });
    assert.ok(rmsRange(out.samples, Math.floor(0.1 * sr), Math.floor(0.9 * sr)) > 0.01, `${type} was silent`);
  }

  // Hush envelope produces exact digital 0.0 silence inside window even with full BGM
  const plan = normalizeStoryboard({
    meta: { bgm: 'pop-128', musicKey: 'F' },
    scenes: [
      {
        id: 'hush-scene',
        type: 'hook-burst',
        duration: 5.0,
        props: { title: 'Silence' },
        hush: { timeSec: 1.5, durationSec: 2.2 },
      },
    ],
  });
  const sfxEvents = collectSfxEvents(plan);
  const hushWindows = collectHushWindows(plan, sfxEvents);
  assert.equal(hushWindows.length, 1);
  assert.equal(hushWindows[0].start, 1.5);
  assert.equal(hushWindows[0].durationSec, 2.2);

  const trackWithHush = synthesizeTrack({
    duration: 5.0,
    style: 'pop-128',
    sfxEvents,
    hushWindows,
    sampleRate: sr,
  });
  // Inside interior of hush window (after 0.12s fade-out, before 0.25s fade-in): exact 0.0
  const quietStart = Math.floor(1.7 * sr);
  const quietEnd = Math.floor(3.4 * sr);
  let maxAbsInHush = 0;
  for (let f = quietStart; f < quietEnd; f++) {
    maxAbsInHush = Math.max(maxAbsInHush, Math.abs(trackWithHush.samples[f * 2]), Math.abs(trackWithHush.samples[f * 2 + 1]));
  }
  assert.equal(maxAbsInHush, 0, `hush interior must be exact digital 0.0 (got ${maxAbsInHush})`);
  assert.ok(rmsRange(trackWithHush.samples, Math.floor(0.3 * sr), Math.floor(1.2 * sr)) > 0.04, 'BGM before hush should remain audible');

  // Direct applyHushEnvelope test
  const tone = new Float32Array(sr * 2 * 2);
  tone.fill(0.5);
  applyHushEnvelope(tone, [{ start: 0.4, durationSec: 1.0 }], sr);
  assert.equal(tone[Math.floor(0.9 * sr) * 2], 0);

  // Voiceover -10 dB smart ducking + intra-clip pause rebound + hush compatibility
  const durSec = 6.0;
  const totalFrames = Math.floor(durSec * sr);
  const bgmTone = new Float32Array(totalFrames * 2);
  for (let f = 0; f < totalFrames; f++) {
    const v = 0.4 * Math.sin((2 * Math.PI * 220 * f) / sr);
    bgmTone[f * 2] = v;
    bgmTone[f * 2 + 1] = v;
  }
  // Speech clip: 0.0..1.2s speech, 1.2..2.2s pause (silence inside clip), 2.2..3.0s speech
  const clipFrames = Math.floor(3.0 * sr);
  const voMono = new Float32Array(clipFrames);
  for (let f = 0; f < clipFrames; f++) {
    const t = f / sr;
    if (t < 1.2 || t >= 2.2) voMono[f] = 0.25 * Math.sin((2 * Math.PI * 1500 * f) / sr);
  }
  const clipsMap = new Map([['vo1', { samples: voMono, channels: 1, sampleRate: sr }]]);
  const mixed = mixVoiceoversWithDucking(
    bgmTone,
    [{ id: 'vo1', start: 0.5 }],
    clipsMap,
    sr,
    { hushWindows: [{ start: 4.5, durationSec: 1.0 }] },
  );

  // Extract BGM level during speech by subtracting VO contribution (VO starts at scene.start + 0.15 = 0.65s)
  const bgmOnlyDuringSpeech = new Float32Array(mixed.length);
  bgmOnlyDuringSpeech.set(mixed);
  const voStartFrame = Math.floor(0.65 * sr);
  // VO is mixed with gain 1.0 (or normalized) — measure idle vs pause vs hush directly, plus speech-only BGM via lowpass/difference
  const idleRms = rmsRange(mixed, Math.floor(0.05 * sr), Math.floor(0.45 * sr));
  const pauseRms = rmsRange(mixed, Math.floor(2.3 * sr), Math.floor(2.7 * sr)); // inside 1.2..2.2s pause => 1.85..2.85s
  const hushRms = rmsRange(mixed, Math.floor(4.7 * sr), Math.floor(5.2 * sr));
  const pauseDb = 20 * Math.log10(pauseRms / idleRms);
  assert.ok(pauseDb < -5.5 && pauseDb > -8.5, `pause rebound should sit near -7 dB (got ${pauseDb.toFixed(2)} dB)`);
  assert.equal(hushRms, 0, 'hush window inside ducking mix must remain exact 0.0');

  // Measure active speech BGM attenuation in linear range (avoiding tanh saturation skew)
  const linearVo = new Float32Array(clipFrames);
  for (let f = 0; f < clipFrames; f++) {
    const t = f / sr;
    if (t < 1.2 || t >= 2.2) linearVo[f] = 0.06 * Math.sin((2 * Math.PI * 1500 * f) / sr);
  }
  const linearClips = new Map([['vo1', { samples: linearVo, channels: 1, sampleRate: sr }]]);
  const dcBgm = new Float32Array(totalFrames * 2).fill(0.1);
  const mixedDc = mixVoiceoversWithDucking(dcBgm, [{ id: 'vo1', start: 0.5 }], linearClips, sr);
  // Compare idle DC level vs speech-ducked DC mean (1500Hz sine cancels over integer cycles)
  const idleStart = Math.floor(0.05 * sr);
  const idleEnd = Math.floor(0.4 * sr);
  let idleSum = 0;
  for (let f = idleStart; f < idleEnd; f++) idleSum += mixedDc[f * 2];
  const avgIdleBgm = idleSum / (idleEnd - idleStart);

  const measStart = Math.floor(1.0 * sr);
  const measEnd = Math.floor(1.5 * sr);
  let dcSum = 0;
  for (let f = measStart; f < measEnd; f++) dcSum += mixedDc[f * 2];
  const avgDuckedBgm = dcSum / (measEnd - measStart);
  const speechDuckDb = 20 * Math.log10(avgDuckedBgm / avgIdleBgm);
  assert.ok(speechDuckDb <= -9.5 && speechDuckDb >= -10.5, `speech ducking should be ~-10 dB (got ${speechDuckDb.toFixed(2)} dB)`);
});

test('compositeCrossTransition executes overlayFn strictly once across all 15 transitions and composites dissolve/zoom-through', () => {
  assert.equal(VALID_TRANSITIONS.length, 15);
  assert.ok(VALID_TRANSITIONS.includes('dissolve'));
  assert.ok(VALID_TRANSITIONS.includes('zoom-through'));

  const prevCanvas = { id: 'prev', width: 1920, height: 1080 };
  const currCanvas = { id: 'curr', width: 1920, height: 1080 };

  for (const tr of VALID_TRANSITIONS) {
    const g = createMock2dContext();
    let overlayCalls = 0;
    compositeCrossTransition(g, prevCanvas, currCanvas, 1920, 1080, tr, 0.5, { durationSec: 0.55 }, () => {
      overlayCalls += 1;
    });
    assert.equal(overlayCalls, 1, `transition "${tr}" invoked overlayFn ${overlayCalls} times (expected 1)`);
  }

  // Dissolve at u=0.5 draws both prevCanvas and currCanvas
  const gDissolve = createMock2dContext();
  compositeCrossTransition(gDissolve, prevCanvas, currCanvas, 1920, 1080, 'dissolve', 0.5, { durationSec: 0.6 });
  const dissolveDraws = gDissolve.ops.filter((o) => o.op === 'drawImage');
  assert.equal(dissolveDraws.length, 2);
  assert.equal(dissolveDraws[0].img.id, 'prev');
  assert.equal(dissolveDraws[1].img.id, 'curr');
  assert.ok(dissolveDraws[1].alpha > 0.4 && dissolveDraws[1].alpha < 0.6);

  // Zoom-through at u=0.5 draws both prevCanvas (fading/zooming out) and currCanvas (emerging)
  const gZoom = createMock2dContext();
  compositeCrossTransition(gZoom, prevCanvas, currCanvas, 1920, 1080, 'zoom-through', 0.5, { scale: 1.4, blurPx: 8 });
  const zoomDraws = gZoom.ops.filter((o) => o.op === 'drawImage');
  assert.equal(zoomDraws.length, 2);
  assert.equal(zoomDraws[0].img.id, 'prev');
  assert.equal(zoomDraws[1].img.id, 'curr');
  assert.ok(zoomDraws[0].scaleX > 1.0, 'zoom-through prevCanvas must scale > 1.0');
  assert.ok(zoomDraws[1].scaleX < 1.0, 'zoom-through currCanvas must start < 1.0');
});

test('src/audit.mjs analyzeFloodFrames, analyzeHookQuality, and runSubtitleLint enforce Anti-Slop thresholds', () => {
  const w = 32;
  const h = 32;

  // Dark world with 8% saturated crimson pixels (>6% dark threshold) triggers FLOOD
  const darkFloodBuf = makeRgbFrames(w, h, [
    (x, y) => (y * w + x < Math.floor(w * h * 0.08) ? [230, 30, 40] : [8, 10, 16]),
  ]);
  const darkRes = analyzeFloodFrames(darkFloodBuf, w, h, 2);
  assert.equal(darkRes.floodFrames.length, 1);
  assert.equal(darkRes.floodFrames[0].lightBg, false);

  // Light paper world (meanLuma >= 145) with 8% saturated pixels (<=10% paper threshold) passes; 14% triggers FLOOD
  const paperBuf = makeRgbFrames(w, h, [
    (x, y) => (y * w + x < Math.floor(w * h * 0.08) ? [200, 40, 35] : [244, 239, 230]),
    (x, y) => (y * w + x < Math.floor(w * h * 0.14) ? [200, 40, 35] : [244, 239, 230]),
  ]);
  const paperRes = analyzeFloodFrames(paperBuf, w, h, 2);
  assert.equal(paperRes.floodFrames.length, 1);
  assert.equal(paperRes.floodFrames[0].frame, 1);
  assert.equal(paperRes.floodFrames[0].lightBg, true);

  // Hook quality: dead black static opening triggers HOOK_DARK_OR_EMPTY + HOOK_SPARSE_STRUCTURE + HOOK_STATIC
  const deadBuf = makeRgbFrames(w, h, [
    () => [2, 2, 3],
    () => [2, 2, 3],
    () => [2, 2, 3],
    () => [2, 2, 3],
  ]);
  const deadHook = analyzeHookQuality(deadBuf, w, h, 2);
  const deadCodes = new Set(deadHook.hookIssues.map((i) => i.code));
  assert.ok(deadCodes.has('HOOK_DARK_OR_EMPTY'));
  assert.ok(deadCodes.has('HOOK_SPARSE_STRUCTURE'));
  assert.ok(deadCodes.has('HOOK_STATIC'));

  // Hook quality: rich high-contrast moving visual from frame 0 passes cleanly
  const vividBuf = makeRgbFrames(w, h, [0, 1, 2, 3, 4, 5].map((f) => (x, y) => {
    const band = ((x + f * 3) ^ (y + f * 2)) & 4;
    return band ? [230, 195, 120] : [18, 22, 34];
  }));
  const vividHook = analyzeHookQuality(vividBuf, w, h, 2);
  assert.deepEqual(vividHook.hookIssues, []);

  // runSubtitleLint bridges schema.mjs lintScriptSubtitles
  const lint = runSubtitleLint({
    meta: { aspect: '9:16' },
    scenes: [{ id: 's1', duration: 2, subtitles: [{ start: 0, end: 0.5, text: '瞬间闪过太多文字一定超速' }] }],
  });
  assert.ok(lint.warnings.length > 0);
  assert.ok(lint.stats.maxCharsPerSec > 5.5);
});

test('studio.mjs computeAudioSignature invalidates on bgmFile, musicKey, and hush changes', async () => {
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-sig-'));
  try {
    const bgmPath = path.join(tmpDir, 'bed.wav');
    await fsPromises.writeFile(bgmPath, Buffer.alloc(128, 1));

    const makePlan = (overrides = {}) => normalizeStoryboard({
      meta: {
        bgm: 'pop-128',
        bgmFile: 'bed.wav',
        musicKey: 'F',
        ...overrides.meta,
      },
      scenes: [
        {
          id: 'sc1',
          type: 'hook-burst',
          duration: 4,
          props: { title: 'Sig' },
          ...(overrides.scene || {}),
        },
      ],
    }, { baseDir: tmpDir });

    const sigBase = computeAudioSignature(makePlan(), tmpDir);
    const sigSame = computeAudioSignature(makePlan(), tmpDir);
    assert.equal(sigBase, sigSame);

    const sigKeyChanged = computeAudioSignature(makePlan({ meta: { musicKey: 'Dm' } }), tmpDir);
    assert.notEqual(sigBase, sigKeyChanged, 'musicKey change must invalidate audio signature');

    const sigHushChanged = computeAudioSignature(makePlan({ scene: { hush: { timeSec: 1, durationSec: 2 } } }), tmpDir);
    assert.notEqual(sigBase, sigHushChanged, 'scene.hush change must invalidate audio signature');

    const sigBgmPathChanged = computeAudioSignature(makePlan({ meta: { bgmFile: 'other.wav' } }), tmpDir);
    assert.notEqual(sigBase, sigBgmPathChanged, 'bgmFile path change must invalidate audio signature');

    // Mutating the underlying bgmFile size/mtime also invalidates signature
    await fsPromises.writeFile(bgmPath, Buffer.alloc(512, 2));
    const sigBgmMutated = computeAudioSignature(makePlan(), tmpDir);
    assert.notEqual(sigBase, sigBgmMutated, 'bgmFile content/size change must invalidate audio signature');
  } finally {
    await safeRemoveDir(tmpDir);
  }
});

test('verifyDeterminism (--det) passes end-to-end with byte-identical shuffled renders', async (t) => {
  try {
    findBrowserExecutable();
  } catch {
    t.skip('No local Chromium/Edge executable available for verifyDeterminism E2E test');
    return;
  }

  const rawStoryboard = {
    meta: {
      title: 'Det E2E',
      aspect: '16:9',
      fps: 30,
      bgm: 'none',
      cinema: { world: 'vibe-nocturne' },
      showProgress: false,
      showWaveform: false,
    },
    scenes: [
      {
        id: 'det-1',
        type: 'hook-burst',
        duration: 2.0,
        transition: 'none',
        props: { title: 'DETERMINISTIC', subtitle: 'Frame hash check' },
        subtitles: [{ start: 0.2, end: 1.8, text: '确定性渲染校验' }],
      },
      {
        id: 'det-2',
        type: 'hook-burst',
        duration: 2.0,
        transition: 'dissolve',
        transitionOptions: { durationSec: 0.5 },
        props: { title: 'CROSS DISSOLVE', subtitle: 'Pure function of time' },
      },
    ],
  };

  const plan = normalizeStoryboard(rawStoryboard);
  const ts = computeDeterminismTimestamps(plan, 6);
  assert.ok(ts.length >= 4 && ts.length <= 6);
  assert.deepEqual(seededShuffle([0, 1, 2, 3, 4], 42), seededShuffle([0, 1, 2, 3, 4], 42));

  const report = await verifyDeterminism({
    rawStoryboard,
    engine: 'webcodecs',
    sampleCount: 4,
    silent: true,
  });
  assert.equal(report.ok, true);
  assert.equal(report.matched, report.total);
  assert.equal(report.diffs.length, 0);
  assert.ok(report.total >= 4);
});
