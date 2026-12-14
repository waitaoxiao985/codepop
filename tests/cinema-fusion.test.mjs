import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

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
  stepFps,
  stepJitter,
} from '../src/web/spring.mjs';
import {
  CINEMA_WORLDS,
  CINEMA_WORLD_NAMES,
  CINEMA_WORLD_DEFAULTS as LOOK_CINEMA_DEFAULTS,
  CINEMA_LOOK,
  resolveCinemaConfig,
  resolveSceneCinemaConfig,
  createLogCamera,
  drawChalkStroke,
  drawCinemaSubtitles,
  drawCinemaMonitorHud,
} from '../src/web/cinema-look.mjs';
import {
  PHYSICS_KIT,
  binomialBigInt,
  formatBigNumber,
  createShatterGlass,
  drawShatterGlass,
  createParticleBox,
  drawParticleBox,
  drawSwirlDiffusion,
  createBlockTower,
  drawBlockTower,
  drawHelixStream,
  drawFormulaHero,
  drawOdometerCounter,
  drawGaussianScan,
  drawCosmosTimeline,
  drawGlobeArc,
  drawScaleWarp,
} from '../src/web/physics-kit.mjs';
import { createBeatGrid, BGM_DEFAULT_BPM } from '../src/web/rhythm.mjs';
import {
  SFX_TYPES,
  resolveNoteFreq,
  applyHushEnvelope,
  renderVibe112,
  synthesizeTrack,
} from '../src/audio/synth.mjs';
import {
  checkAudioTools,
  collectSfxEvents,
  collectHushWindows,
  mixVoiceoversWithDucking,
} from '../src/audio/voiceover.mjs';
import { compositeCrossTransition, drawCanvasCaptionsAndHud, drawVideoPlate } from '../src/web/canvas-scenes.mjs';
import { CUSTOM_KIT, buildCustomSceneContext } from '../src/web/custom-runtime.mjs';
import { checkSeamGate } from '../src/seam-gate.mjs';
import {
  analyzeFloodFrames,
  analyzeHookQuality,
  analyzeStaticHold,
  auditVideo,
  checkSeamGate as auditCheckSeamGate,
  runSubtitleLint,
} from '../src/audit.mjs';
import { computeAudioSignature } from '../src/studio.mjs';
import {
  computeDeterminismTimestamps,
  prepareVideoPlates,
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

test('8 cinema worlds keep single-source defaults consistent between schema.mjs and cinema-look.mjs with warm passthrough', () => {
  const expectedWorlds = [
    'vibe-nocturne', 'vibe-gilded', 'vibe-fable', 'vibe-editorial', 'vibe-ink',
    'vibe-chalk', 'vibe-blueprint', 'vibe-botanical',
  ];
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
  assert.equal(CINEMA_WORLDS['vibe-chalk'].isLight, false);
  assert.equal(CINEMA_WORLDS['vibe-blueprint'].isLight, false);
  assert.equal(CINEMA_WORLDS['vibe-botanical'].isLight, true);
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

test('compositeCrossTransition executes overlayFn strictly once across all 17 transitions and composites dissolve/zoom-through', () => {
  assert.equal(VALID_TRANSITIONS.length, 17);
  assert.ok(VALID_TRANSITIONS.includes('dissolve'));
  assert.ok(VALID_TRANSITIONS.includes('zoom-through'));
  assert.ok(VALID_TRANSITIONS.includes('vector-whip'));
  assert.ok(VALID_TRANSITIONS.includes('zoom-match'));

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

function createRecordingCanvasContext(width = 1920, height = 1080) {
  const ops = [];
  const stateStack = [];
  const state = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    filter: 'none',
    fillStyle: '#000',
    strokeStyle: '#000',
    font: '24px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineDash: [],
  };
  const roundNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(4)) : v);
  const snapStyle = (v) => (v && typeof v === 'object' && v._grad ? { kind: v._grad, stops: v.stops } : v);
  return {
    canvas: { width, height },
    ops,
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get globalCompositeOperation() { return state.globalCompositeOperation; },
    set globalCompositeOperation(v) { state.globalCompositeOperation = v; },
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
    get lineCap() { return state.lineCap; },
    set lineCap(v) { state.lineCap = v; },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(v) { state.lineJoin = v; },
    get shadowColor() { return state.shadowColor; },
    set shadowColor(v) { state.shadowColor = v; },
    get shadowBlur() { return state.shadowBlur; },
    set shadowBlur(v) { state.shadowBlur = v; },
    get shadowOffsetX() { return state.shadowOffsetX; },
    set shadowOffsetX(v) { state.shadowOffsetX = v; },
    get shadowOffsetY() { return state.shadowOffsetY; },
    set shadowOffsetY(v) { state.shadowOffsetY = v; },
    save() { stateStack.push({ ...state, lineDash: [...state.lineDash] }); },
    restore() { Object.assign(state, stateStack.pop() || {}); },
    setTransform() {},
    translate(x, y) { ops.push({ op: 'translate', x: roundNum(x), y: roundNum(y) }); },
    scale(sx, sy) { ops.push({ op: 'scale', sx: roundNum(sx), sy: roundNum(sy ?? sx) }); },
    rotate(a) { ops.push({ op: 'rotate', a: roundNum(a) }); },
    setLineDash(arr) { state.lineDash = Array.isArray(arr) ? arr.map(roundNum) : []; },
    getLineDash() { return state.lineDash; },
    beginPath() { ops.push({ op: 'beginPath' }); },
    closePath() { ops.push({ op: 'closePath' }); },
    clip() { ops.push({ op: 'clip' }); },
    rect(x, y, w, h) { ops.push({ op: 'rect', x: roundNum(x), y: roundNum(y), w: roundNum(w), h: roundNum(h) }); },
    roundRect(x, y, w, h, r) { ops.push({ op: 'roundRect', x: roundNum(x), y: roundNum(y), w: roundNum(w), h: roundNum(h), r: roundNum(r) }); },
    moveTo(x, y) { ops.push({ op: 'moveTo', x: roundNum(x), y: roundNum(y) }); },
    lineTo(x, y) { ops.push({ op: 'lineTo', x: roundNum(x), y: roundNum(y) }); },
    arcTo(x1, y1, x2, y2, r) { ops.push({ op: 'arcTo', x1: roundNum(x1), y1: roundNum(y1), x2: roundNum(x2), y2: roundNum(y2), r: roundNum(r) }); },
    arc(x, y, r, s, e) { ops.push({ op: 'arc', x: roundNum(x), y: roundNum(y), r: roundNum(r), s: roundNum(s), e: roundNum(e) }); },
    ellipse(x, y, rx, ry, rot, s, e) { ops.push({ op: 'ellipse', x: roundNum(x), y: roundNum(y), rx: roundNum(rx), ry: roundNum(ry), rot: roundNum(rot), s: roundNum(s), e: roundNum(e) }); },
    quadraticCurveTo(cpx, cpy, x, y) { ops.push({ op: 'qCurve', cpx: roundNum(cpx), cpy: roundNum(cpy), x: roundNum(x), y: roundNum(y) }); },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) { ops.push({ op: 'bCurve', cp1x: roundNum(cp1x), cp1y: roundNum(cp1y), cp2x: roundNum(cp2x), cp2y: roundNum(cp2y), x: roundNum(x), y: roundNum(y) }); },
    fill() { ops.push({ op: 'fill', fillStyle: snapStyle(state.fillStyle), alpha: roundNum(state.globalAlpha) }); },
    stroke() { ops.push({ op: 'stroke', strokeStyle: snapStyle(state.strokeStyle), lineWidth: roundNum(state.lineWidth), alpha: roundNum(state.globalAlpha) }); },
    fillRect(x, y, w, h) { ops.push({ op: 'fillRect', x: roundNum(x), y: roundNum(y), w: roundNum(w), h: roundNum(h), fillStyle: snapStyle(state.fillStyle), alpha: roundNum(state.globalAlpha) }); },
    strokeRect(x, y, w, h) { ops.push({ op: 'strokeRect', x: roundNum(x), y: roundNum(y), w: roundNum(w), h: roundNum(h), strokeStyle: snapStyle(state.strokeStyle), alpha: roundNum(state.globalAlpha) }); },
    fillText(text, x, y) { ops.push({ op: 'fillText', text: String(text), x: roundNum(x), y: roundNum(y), fillStyle: snapStyle(state.fillStyle), alpha: roundNum(state.globalAlpha), font: state.font, align: state.textAlign }); },
    strokeText(text, x, y) { ops.push({ op: 'strokeText', text: String(text), x: roundNum(x), y: roundNum(y) }); },
    drawImage(img, x, y, w, h) { ops.push({ op: 'drawImage', x: roundNum(x), y: roundNum(y), w: roundNum(w), h: roundNum(h) }); },
    measureText(str) { return { width: String(str || '').length * 14 }; },
    createLinearGradient(x0, y0, x1, y1) {
      const grad = { _grad: 'linear', coords: [roundNum(x0), roundNum(y0), roundNum(x1), roundNum(y1)], stops: [] };
      grad.addColorStop = (off, col) => grad.stops.push([roundNum(off), String(col)]);
      return grad;
    },
    createRadialGradient(x0, y0, r0, x1, y1, r1) {
      const grad = { _grad: 'radial', coords: [roundNum(x0), roundNum(y0), roundNum(r0), roundNum(x1), roundNum(y1), roundNum(r1)], stops: [] };
      grad.addColorStop = (off, col) => grad.stops.push([roundNum(off), String(col)]);
      return grad;
    },
  };
}

test('physics-kit.mjs renders all 7 scientific primitives cleanly with 100% out-of-order timestamp determinism', () => {
  assert.equal(PHYSICS_KIT.FIXED_DT, 1 / 60);
  assert.equal(binomialBigInt(48, 24), 32247603683100n);
  assert.equal(formatBigNumber(32247603683100n), '32,247,603,683,100');
  assert.equal(PHYSICS_KIT.createShatterGlass, createShatterGlass);
  assert.equal(PHYSICS_KIT.drawShatterGlass, drawShatterGlass);
  assert.equal(PHYSICS_KIT.createParticleBox, createParticleBox);
  assert.equal(PHYSICS_KIT.drawParticleBox, drawParticleBox);
  assert.equal(PHYSICS_KIT.drawSwirlDiffusion, drawSwirlDiffusion);
  assert.equal(PHYSICS_KIT.createBlockTower, createBlockTower);
  assert.equal(PHYSICS_KIT.drawBlockTower, drawBlockTower);
  assert.equal(PHYSICS_KIT.drawHelixStream, drawHelixStream);
  assert.equal(PHYSICS_KIT.drawFormulaHero, drawFormulaHero);
  assert.equal(PHYSICS_KIT.drawOdometerCounter, drawOdometerCounter);
  assert.equal(PHYSICS_KIT.drawGaussianScan, drawGaussianScan);
  assert.equal(PHYSICS_KIT.drawCosmosTimeline, drawCosmosTimeline);

  const glassSim = createShatterGlass({ dropDuration: 1.0, rewindStart: 3.0, rewindFailAt: 4.2, duration: 6.0, seed: 7 });
  const boxSim = createParticleBox({ count: 48, dividerOpenAt: 2.0, duration: 8.0, seed: 11 });
  const towerSim = createBlockTower({ layers: 8, collapseAt: 1.5, duration: 6.0, seed: 19 });

  // Verify real diffusion after divider opens: starts 100% left, spreads rightward after dividerOpenAt
  assert.equal(boxSim.leftCounts[0], 48);
  const endLeft = boxSim.leftCounts[boxSim.leftCounts.length - 1];
  assert.ok(endLeft < 40 && endLeft > 8, `expected particles to diffuse across chamber, got leftCount=${endLeft}/48`);

  const renderAllPrimitivesAt = (t, width, height, isLight) => {
    const g = createRecordingCanvasContext(width, height);
    const common = { width, height, isLight };
    drawShatterGlass(g, glassSim, t, common);
    drawParticleBox(g, boxSim, t, { ...common, perspective: true });
    drawSwirlDiffusion(g, width * 0.5, height * 0.48, Math.min(width, height) * 0.2, t, { ...common, progress: Math.min(1, t / 5) });
    drawBlockTower(g, towerSim, t, { ...common, ratioLabel: '1 : 32,247,603,683,100' });
    drawHelixStream(g, width * 0.5, height * 0.48, Math.min(width, height) * 0.22, t, common);
    drawFormulaHero(g, width * 0.5, height * 0.44, t, { ...common, formula: 'S = k_B ln W', subtitle: 'BOLTZMANN ENTROPY', note: '统计力学核心公式' });
    drawOdometerCounter(g, width * 0.5, height * 0.55, Math.round(t * 1e7 + 123456), { ...common, scientific: t > 3 });
    drawGaussianScan(g, width * 0.15, height * 0.35, width * 0.7, height * 0.28, t, { ...common, progress: Math.min(1, t / 4) });
    drawCosmosTimeline(g, width * 0.12, height * 0.42, width * 0.76, t, {
      ...common,
      cards: [
        { title: '低熵起点', metric: '13.8 Gyr', body: '宇宙大爆炸初期高度有序' },
        { title: '生命负熵', metric: 'ΔS < 0', body: '局部建立秩序并排放废热' },
        { title: '热寂终点', metric: 'S_max', body: '一切温差归零' },
      ],
    });
    return g.ops;
  };

  const timestamps = [0.25, 1.35, 2.8, 3.6, 4.9];
  const shuffled = [4.9, 1.35, 3.6, 0.25, 2.8];

  for (const [width, height, isLight] of [
    [1920, 1080, false],
    [1080, 2060, false],
    [1080, 2060, true],
  ]) {
    const forwardMap = new Map();
    for (const t of timestamps) {
      const ops = renderAllPrimitivesAt(t, width, height, isLight);
      assert.ok(ops.length > 200, `expected rich draw commands for ${width}x${height} t=${t}, got ${ops.length}`);
      // Ensure zero NaN values leaked into any command
      const serialized = JSON.stringify(ops);
      assert.ok(!serialized.includes('NaN'), `NaN detected in physics-kit draw ops at ${width}x${height} t=${t}`);
      forwardMap.set(t, serialized);
    }
    for (const t of shuffled) {
      const opsShuffled = JSON.stringify(renderAllPrimitivesAt(t, width, height, isLight));
      assert.equal(opsShuffled, forwardMap.get(t), `out-of-order determinism mismatch at ${width}x${height} isLight=${isLight} t=${t}`);
    }
  }
});

test('scene.world single-scene cross-world switching overrides isLight/bg/halation cleanly while preserving cinema HUD metadata', () => {
  assert.equal(CINEMA_LOOK.resolveSceneCinemaConfig, resolveSceneCinemaConfig);
  assert.equal(CINEMA_WORLDS['vibe-fable'].isLight, true);
  assert.equal(CINEMA_WORLDS['vibe-fable'].bg, '#F5EFE2');

  const meta = {
    aspect: '9:16',
    hudStyle: 'cinema-monitor',
    captionStyle: 'cinema-glass',
    cinema: {
      world: 'vibe-nocturne',
      seriesTag: 'VIBE 熵增特辑',
      monitorHud: true,
    },
  };

  const darkDefault = resolveSceneCinemaConfig(meta, { id: 's1', type: 'custom' });
  assert.equal(darkDefault.worldName, 'vibe-nocturne');
  assert.equal(darkDefault.isLight, false);
  assert.equal(darkDefault.bg, '#010104');
  assert.equal(darkDefault.halation, 0.55);
  assert.equal(darkDefault.seriesTag, 'VIBE 熵增特辑');
  assert.equal(darkDefault.monitorHud, true);

  // Switch scene 2 to warm-cream light world vibe-fable
  const fableOverride = resolveSceneCinemaConfig(meta, { id: 's2', type: 'custom', world: 'vibe-fable' });
  assert.equal(fableOverride.worldName, 'vibe-fable');
  assert.equal(fableOverride.isLight, true);
  assert.equal(fableOverride.bg, '#F5EFE2');
  assert.equal(fableOverride.halation, 0.25);
  assert.equal(fableOverride.seriesTag, 'VIBE 熵增特辑');
  assert.equal(fableOverride.monitorHud, true);
  assert.equal(fableOverride.captionStyle, 'cinema-glass');

  // Switch scene 3 to light paper world vibe-editorial
  const editorialOverride = resolveSceneCinemaConfig(meta, { id: 's3', type: 'custom', world: 'vibe-editorial' });
  assert.equal(editorialOverride.worldName, 'vibe-editorial');
  assert.equal(editorialOverride.isLight, true);
  assert.equal(editorialOverride.bg, '#F4EFE6');
  assert.equal(editorialOverride.halation, 0.12);

  // Schema validation & normalization pass through scene.world, seriesTag & monitorHud
  const validSb = {
    meta: {
      title: 'Cross World Test',
      aspect: '9:16',
      bgm: 'vibe-112',
      hudStyle: 'cinema-monitor',
      captionStyle: 'cinema-glass',
      cinema: { world: 'vibe-nocturne', seriesTag: 'VIBE 知识大赏' },
    },
    scenes: [
      { id: 'act1', type: 'hook-burst', duration: 4, props: { title: 'Dark' } },
      { id: 'act2', type: 'hook-burst', duration: 4, world: 'vibe-fable', props: { title: 'Light' } },
    ],
  };
  const vOk = validateStoryboard(validSb);
  assert.equal(vOk.valid, true, `unexpected schema errors: ${vOk.errors.join('; ')}`);
  const plan = normalizeStoryboard(validSb);
  assert.equal(plan.meta.hudStyle, 'cinema-monitor');
  assert.equal(plan.meta.captionStyle, 'cinema-glass');
  assert.equal(plan.meta.cinema.seriesTag, 'VIBE 知识大赏');
  assert.equal(plan.meta.cinema.monitorHud, true);
  assert.equal(plan.scenes[0].world, undefined);
  assert.equal(plan.scenes[1].world, 'vibe-fable');

  const badWorld = validateStoryboard({
    meta: { cinema: { world: 'vibe-nocturne' } },
    scenes: [{ id: 'bad', type: 'hook-burst', duration: 3, world: 'vibe-invalid', props: { title: 'Bad' } }],
  });
  assert.equal(badWorld.valid, false);
  assert.ok(badWorld.errors.some((e) => e.includes('world')));
});

test('cinema-monitor HUD and cinema-glass adaptive subtitles adapt to dark/light worlds and hold cx=540 center in 9:16', () => {
  assert.equal(CINEMA_LOOK.drawCinemaMonitorHud, drawCinemaMonitorHud);
  const grid = createBeatGrid(112.5, 0);

  // 1. cinema-monitor HUD in dark (vibe-nocturne) and light (vibe-fable) on 9:16 (1080x2060)
  const gHudDark = createRecordingCanvasContext(1080, 2060);
  drawCinemaMonitorHud(gHudDark, {
    width: 1080,
    height: 2060,
    timeSec: 12.8,
    totalDuration: 51.2,
    world: 'vibe-nocturne',
    seriesTag: 'VIBE 知识大赏',
    chapterLabel: '01 破碎',
    beatEnergy: 0.78,
    beatGrid: grid,
    alpha: 1,
  });
  const hudDarkTexts = gHudDark.ops.filter((o) => o.op === 'fillText').map((o) => o.text);
  assert.ok(hudDarkTexts.some((t) => t.includes('VIBE 知识大赏')), 'monitor HUD missing seriesTag');
  assert.ok(hudDarkTexts.some((t) => t.includes('01 破碎')), 'monitor HUD missing chapterLabel');
  assert.ok(hudDarkTexts.some((t) => t.includes('WORLD C · NOCTURNE')), 'monitor HUD missing nocturne world label');
  assert.ok(hudDarkTexts.some((t) => t.includes('BEAT 25/96')), `monitor HUD expected BEAT 25/96, got ${hudDarkTexts.join(' | ')}`);
  // 12 spectrum bars + bottom progress track + progress fill = 14 fillRect ops
  const darkHudRects = gHudDark.ops.filter((o) => o.op === 'fillRect');
  assert.equal(darkHudRects.length, 14, `expected 12 spectrum bars + 2 progress rects, got ${darkHudRects.length}`);

  // Verify 9:16 viewfinder brackets respect top 12% / bottom 22% and stay optically centered around cx=540
  const hudMoveLines = gHudDark.ops.filter((o) => o.op === 'moveTo' || o.op === 'lineTo');
  const minX = Math.min(...hudMoveLines.map((o) => o.x));
  const maxX = Math.max(...hudMoveLines.map((o) => o.x));
  const minY = Math.min(...hudMoveLines.map((o) => o.y));
  const maxY = Math.max(...hudMoveLines.map((o) => o.y));
  assert.ok(Math.abs((minX + maxX) * 0.5 - 540) <= 2, `9:16 viewfinder center ${(minX + maxX) * 0.5} drifted from 540`);
  assert.ok(minY >= 2060 * 0.11, `9:16 viewfinder top ${minY} breached top 12% safe zone`);
  assert.ok(maxY <= 2060 * 0.79, `9:16 viewfinder bottom ${maxY} breached bottom 22% safe zone`);

  // Determinism check for drawCinemaMonitorHud
  const gHudDark2 = createRecordingCanvasContext(1080, 2060);
  drawCinemaMonitorHud(gHudDark2, {
    width: 1080, height: 2060, timeSec: 12.8, totalDuration: 51.2,
    world: 'vibe-nocturne', seriesTag: 'VIBE 知识大赏', chapterLabel: '01 破碎',
    beatEnergy: 0.78, beatGrid: grid, alpha: 1,
  });
  assert.deepEqual(gHudDark.ops, gHudDark2.ops);

  const gHudLight = createRecordingCanvasContext(1920, 1080);
  drawCinemaMonitorHud(gHudLight, {
    width: 1920, height: 1080, timeSec: 12.8, totalDuration: 51.2,
    world: 'vibe-fable', seriesTag: 'VIBE 知识大赏', chapterLabel: '03 咖啡',
    beatEnergy: 0.6, beatGrid: grid, alpha: 1,
  });
  const hudLightTexts = gHudLight.ops.filter((o) => o.op === 'fillText').map((o) => o.text);
  assert.ok(hudLightTexts.some((t) => t.includes('WORLD B · FABLE') && t.includes('BEAT 25/96')));

  // 2. cinema-glass adaptive frosted-glass subtitle box: dark deep-navy vs light warm-cream + 9:16 cx=540
  const cues = [{ start: 0.1, end: 3.1, text: '玻璃碎裂{容易}，倒带却{!不可能}' }];

  const gSubDark = createRecordingCanvasContext(1080, 2060);
  drawCinemaSubtitles(gSubDark, 1.6, cues, 'cinema-glass', { width: 1080, height: 2060, world: 'vibe-nocturne' });
  const darkBoxFill = gSubDark.ops.find((o) => o.op === 'fill' && typeof o.fillStyle === 'string' && o.fillStyle.includes('8,12,22'));
  assert.ok(darkBoxFill, 'dark cinema-glass must render deep navy frosted box rgba(8,12,22,...)');
  const darkProgRect = gSubDark.ops.find((o) => o.op === 'fillRect' && o.fillStyle?.kind === 'linear');
  assert.ok(darkProgRect, 'dark cinema-glass must render linear gradient gold progress bar');
  assert.ok(darkProgRect.fillStyle.stops.some(([, col]) => col.toUpperCase().includes('F8D893')), 'dark cinema-glass progress bar should use amber gold');

  const gSubLight = createRecordingCanvasContext(1080, 2060);
  drawCinemaSubtitles(gSubLight, 1.6, cues, 'cinema-glass', { width: 1080, height: 2060, world: 'vibe-fable' });
  const lightBoxFill = gSubLight.ops.find((o) => o.op === 'fill' && typeof o.fillStyle === 'string' && o.fillStyle.includes('248,244,234'));
  assert.ok(lightBoxFill, 'light cinema-glass must adapt to warm cream frosted box rgba(248,244,234,...)');
  const lightProgRect = gSubLight.ops.find((o) => o.op === 'fillRect' && o.fillStyle?.kind === 'linear');
  assert.ok(lightProgRect, 'light cinema-glass must render linear gradient vermilion progress bar');
  assert.ok(lightProgRect.fillStyle.stops.some(([, col]) => col.toUpperCase().includes('E04A35') || col.toUpperCase().includes('C63D2F')), 'light cinema-glass progress bar should use coral/vermilion');

  // Strict 9:16 optical centering (cx = 540) for both box track and rendered glyphs
  const darkTrackRect = gSubDark.ops.find((o) => o.op === 'fillRect' && typeof o.fillStyle === 'string');
  assert.ok(darkTrackRect, 'dark cinema-glass missing progress track rect');
  const boxCenterX = darkTrackRect.x + darkTrackRect.w * 0.5;
  assert.ok(Math.abs(boxCenterX - 540) <= 1, `9:16 cinema-glass box center ${boxCenterX} must equal 540`);

  const subGlyphs = gSubDark.ops.filter((o) => o.op === 'fillText');
  const glyphXs = subGlyphs.map((o) => o.x);
  const glyphMidX = (Math.min(...glyphXs) + Math.max(...glyphXs)) * 0.5;
  assert.ok(Math.abs(glyphMidX - 540) <= 20, `9:16 cinema-glass glyph midpoint ${glyphMidX} should stay centered around 540`);

  // 3. drawCanvasCaptionsAndHud integrates scene.world + cinema-monitor + cinema-glass
  const gIntegrated = createRecordingCanvasContext(1080, 2060);
  const intPlan = {
    meta: {
      aspect: '9:16',
      hudStyle: 'cinema-monitor',
      captionStyle: 'cinema-glass',
      showWaveform: false,
      showProgress: false,
      cinema: { world: 'vibe-nocturne', seriesTag: 'VIBE 知识大赏', monitorHud: true },
    },
    scenes: [
      { id: 'fable-act', world: 'vibe-fable', duration: 8, subtitles: cues, props: { chapter: '03 咖啡' } },
    ],
    totalDuration: 51.2,
  };
  drawCanvasCaptionsAndHud(gIntegrated, {
    plan: intPlan,
    scene: intPlan.scenes[0],
    index: 0,
    width: 1080,
    height: 2060,
    timeSec: 6.4,
    totalDuration: 51.2,
    lt: 1.6,
    duration: 8,
    beat: 0.72,
    beatEnergy: 0.72,
    beatGrid: grid,
    safe: { u: 1, isPortrait: true, left: 140, right: 140, top: 247, bottom: 453, width: 800, height: 1360, captionTop: 1520 },
  });
  const intTexts = gIntegrated.ops.filter((o) => o.op === 'fillText').map((o) => o.text);
  assert.ok(intTexts.some((t) => t.includes('WORLD B · FABLE')), 'drawCanvasCaptionsAndHud must resolve scene.world=vibe-fable for monitor HUD');
  assert.ok(gIntegrated.ops.some((o) => o.op === 'fill' && typeof o.fillStyle === 'string' && o.fillStyle.includes('248,244,234')), 'drawCanvasCaptionsAndHud must render light cinema-glass box on scene.world=vibe-fable');
});

test('vibe-112 BGM synthesizes 112.5 BPM deterministically with healthy loudness, DC cleanliness, and 30Hz beatEnergy peaks', () => {
  assert.equal(BGM_DEFAULT_BPM['vibe-112'], 112.5);
  const grid = createBeatGrid(112.5, 0);
  assert.ok(Math.abs(grid.beat(96) - 51.2) < 1e-6, '112.5 BPM beat(96) must equal 51.2s');

  const sr = 22050;
  const dur = 10.0;
  const rawA = renderVibe112(dur, sr);
  const rawB = renderVibe112(dur, sr);
  assert.equal(rawA.bpm, 112.5);
  assert.equal(rawA.samples.length, Math.ceil(dur * sr) * 2);
  assert.deepEqual(rawA.samples, rawB.samples, 'renderVibe112 must be 100% deterministic');
  assert.deepEqual(rawA.beatEnergy, rawB.beatEnergy);

  const trackA = synthesizeTrack({ duration: dur, style: 'vibe-112', sampleRate: sr });
  const trackB = synthesizeTrack({ duration: dur, style: 'vibe-112', sampleRate: sr });
  assert.equal(trackA.bpm, 112.5);
  assert.deepEqual(trackA.samples, trackB.samples, 'synthesizeTrack(vibe-112) must be 100% deterministic');

  // Loudness health, no clipping, DC cleanliness
  let peak = 0;
  let sumL = 0;
  let sumR = 0;
  const frames = Math.floor(trackA.samples.length / 2);
  for (let f = 0; f < frames; f += 1) {
    const l = trackA.samples[f * 2];
    const r = trackA.samples[f * 2 + 1];
    assert.ok(Number.isFinite(l) && Number.isFinite(r));
    sumL += l;
    sumR += r;
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > peak) peak = a;
  }
  const dcL = Math.abs(sumL / frames);
  const dcR = Math.abs(sumR / frames);
  const introRms = rmsRange(trackA.samples, 0, Math.floor(4.0 * sr));
  const grooveRms = rmsRange(trackA.samples, Math.floor(4.5 * sr), Math.floor(9.5 * sr));

  assert.ok(peak > 0.35 && peak <= 0.99, `vibe-112 peak out of healthy range: ${peak}`);
  assert.ok(dcL < 0.002 && dcR < 0.002, `vibe-112 DC offset too high: L=${dcL}, R=${dcR}`);
  assert.ok(introRms > 0.04, `vibe-112 intro RMS too quiet: ${introRms}`);
  assert.ok(grooveRms > introRms * 1.15, `vibe-112 groove (${grooveRms.toFixed(4)}) should lift above intro (${introRms.toFixed(4)})`);

  // 30Hz beatEnergy rhythmic peak detection across the groove section (4.5s..9.5s)
  assert.equal(trackA.beatEnergy.length, Math.ceil(dur * 30));
  const grooveEnergy = trackA.beatEnergy.slice(Math.floor(4.5 * 30), Math.floor(9.5 * 30));
  const minE = Math.min(...grooveEnergy);
  const maxE = Math.max(...grooveEnergy);
  assert.ok(maxE >= 0.65, `vibe-112 groove beatEnergy peak too low: ${maxE}`);
  assert.ok(maxE - minE >= 0.35, `vibe-112 groove beatEnergy lacks rhythmic punch (${minE.toFixed(3)}..${maxE.toFixed(3)})`);

  let localPeaks = 0;
  for (let i = 1; i < grooveEnergy.length - 1; i += 1) {
    if (grooveEnergy[i] > grooveEnergy[i - 1] && grooveEnergy[i] >= grooveEnergy[i + 1] && grooveEnergy[i] > minE + (maxE - minE) * 0.45) {
      localPeaks += 1;
    }
  }
  assert.ok(localPeaks >= 6, `expected >= 6 distinct rhythmic peaks in 5s of 112.5 BPM groove, got ${localPeaks}`);
});

test('SFX-only default (bgm: none), --no-bgm strip, 4 physical foley SFX, auto-cut foley, and silent 112.5 BPM visual clock', () => {
  // 1. Default schema uses bgm: 'none' and 112.5 BPM silent visual beat clock
  const defPlan = normalizeStoryboard({
    meta: { title: 'Pure SFX Default' },
    scenes: [
      { id: 's1', type: 'hook-burst', duration: 3, props: { title: 'A' } },
      { id: 's2', type: 'cta-finale', duration: 3, transition: 'dissolve', props: { title: 'B' } },
    ],
  });
  assert.equal(defPlan.meta.bgm, 'none');
  assert.equal(defPlan.meta.bpm, 112.5);

  // 2. noBgm override strips both built-in BGM and external bgmFile
  const stripped = normalizeStoryboard({
    meta: { title: 'Strip Me', bgm: 'vibe-112', bgmFile: './fake.mp3' },
    scenes: [{ id: 's1', type: 'hook-burst', duration: 3, props: { title: 'A' } }],
  }, { noBgm: true });
  assert.equal(stripped.meta.bgm, 'none');
  assert.equal(stripped.meta.bgmFile, undefined);

  // 3. Pure SFX-only synthesis: zero synthetic music, crisp physical foley & cut foley, active 112.5 BPM silent visual beat clock
  const sr = 22050;
  const pure = synthesizeTrack({
    duration: 4.0,
    style: 'none',
    cuts: [2.5],
    sfxEvents: [
      { time: 0.4, type: 'shatter', gain: 0.85 },
      { time: 1.1, type: 'rewind', gain: 0.8 },
      { time: 1.8, type: 'clatter', gain: 0.85 },
      { time: 3.2, type: 'spark', gain: 0.8 },
    ],
    sampleRate: sr,
  });
  assert.equal(pure.bpm, 112.5);
  assert.equal(rmsRange(pure.samples, 0, Math.floor(0.35 * sr)), 0, 'SFX-only track must be digitally silent before first SFX');
  assert.ok(rmsRange(pure.samples, Math.floor(0.4 * sr), Math.floor(0.85 * sr)) > 0.02, 'shatter foley silent');
  assert.ok(rmsRange(pure.samples, Math.floor(1.1 * sr), Math.floor(1.6 * sr)) > 0.02, 'rewind foley silent');
  assert.ok(rmsRange(pure.samples, Math.floor(1.8 * sr), Math.floor(2.3 * sr)) > 0.02, 'clatter foley silent');
  assert.ok(rmsRange(pure.samples, Math.floor(2.34 * sr), Math.floor(2.7 * sr)) > 0.015, 'auto-cut foley missing in bgm:none');
  assert.ok(rmsRange(pure.samples, Math.floor(3.2 * sr), Math.floor(3.6 * sr)) > 0.015, 'spark foley silent');
  // Silent visual beat clock keeps beatEnergy alive even in silent audio window [0..0.35s]
  assert.ok(Math.max(...pure.beatEnergy.slice(0, 10)) > 0.5, 'silent visual beat clock should pulse at t=0');
});

test('1) 8 cinema worlds (vibe-chalk/vibe-blueprint/vibe-botanical) + stepFps/stepJitter/drawChalkStroke 12fps determinism', () => {
  // Exact single-source defaults for the 3 newly added worlds
  const expectedNew = {
    'vibe-chalk': { captionStyle: 'cinema-serif', halation: 0.10, grain: 0.055, vignette: 0.42, warm: 0.10, isLight: false, bg: '#121C18', hudLabel: 'WORLD F · CHALK' },
    'vibe-blueprint': { captionStyle: 'cinema-glass', halation: 0.26, grain: 0.03, vignette: 0.36, warm: 0.05, isLight: false, bg: '#0A1D37', hudLabel: 'WORLD G · BLUEPRINT' },
    'vibe-botanical': { captionStyle: 'cinema-glass', halation: 0.08, grain: 0.032, vignette: 0.24, warm: 0.28, isLight: true, bg: '#EFE4CE', hudLabel: 'WORLD H · BOTANICAL' },
  };
  const grid = createBeatGrid(112.5, 0);
  for (const [world, spec] of Object.entries(expectedNew)) {
    assert.ok(VALID_CINEMA_WORLDS.includes(world));
    assert.ok(CINEMA_WORLD_NAMES.includes(world));
    assert.equal(CINEMA_WORLDS[world].isLight, spec.isLight);
    assert.equal(CINEMA_WORLDS[world].bg, spec.bg);
    for (const k of ['captionStyle', 'halation', 'grain', 'vignette', 'warm']) {
      assert.equal(SCHEMA_CINEMA_DEFAULTS[world][k], spec[k], `schema ${world}.${k}`);
      assert.equal(LOOK_CINEMA_DEFAULTS[world][k], spec[k], `look ${world}.${k}`);
    }
    const gHud = createRecordingCanvasContext(1080, 2060);
    drawCinemaMonitorHud(gHud, {
      width: 1080, height: 2060, timeSec: 4.0, totalDuration: 30,
      world, seriesTag: 'VIBE', chapterLabel: '01', beatEnergy: 0.5, beatGrid: grid, alpha: 1,
    });
    const texts = gHud.ops.filter((o) => o.op === 'fillText').map((o) => o.text);
    assert.ok(texts.some((t) => t.includes(spec.hudLabel)), `${world} HUD missing ${spec.hudLabel} (got: ${texts.join(' | ')})`);
  }

  // On-Twos 12fps stepFps + stepJitter determinism & ctx.kit passthrough
  assert.equal(CUSTOM_KIT.stepFps, stepFps);
  assert.equal(CUSTOM_KIT.stepJitter, stepJitter);
  assert.equal(CINEMA_LOOK.drawChalkStroke, drawChalkStroke);

  // Within same 1/12s bucket [0.00..0.0833s), stepFps and stepJitter remain strictly identical
  assert.equal(stepFps(0.01, 12), stepFps(0.07, 12));
  assert.equal(stepFps(-0.5, 12), 0);
  assert.notEqual(stepFps(0.01, 12), stepFps(0.10, 12));
  assert.deepEqual(stepJitter(0.01, 12, 7, 2.5), stepJitter(0.07, 12, 7, 2.5));
  const jA = stepJitter(0.02, 12, 7, 2.5);
  const jB = stepJitter(0.12, 12, 7, 2.5);
  assert.notDeepEqual(jA, jB, 'adjacent 12fps frames should boil deterministically');
  for (const j of [jA, jB]) {
    assert.ok(Math.abs(j.dx) <= 2.5 && Math.abs(j.dy) <= 2.5 && Math.abs(j.rot) <= 2.5);
  }

  // drawChalkStroke produces identical ops inside the same 12fps bucket and distinct boiled strokes on next step
  const pts = [[120, 420], [360, 380], [640, 460], [920, 360]];
  const renderChalkAt = (t) => {
    const g = createRecordingCanvasContext(1080, 2060);
    drawChalkStroke(g, pts, { progress: 0.85, color: '#F2EFE4', width: 4, t, fps: 12, seed: 13 });
    return JSON.stringify(g.ops);
  };
  const chalk1 = renderChalkAt(0.02);
  const chalk1SameBucket = renderChalkAt(0.06);
  const chalk2NextBucket = renderChalkAt(0.11);
  assert.ok(chalk1.length > 100 && !chalk1.includes('NaN'));
  assert.equal(chalk1, chalk1SameBucket, 'drawChalkStroke must hold steady within the same 12fps step');
  assert.notEqual(chalk1, chalk2NextBucket, 'drawChalkStroke must step-boil on the next 12fps frame');
  assert.equal(renderChalkAt(0.11), chalk2NextBucket, 'drawChalkStroke must be 100% deterministic');
});

test('2) vector-whip & zoom-match transitions (overlayFn once + momentum) and Seam Gate checkSeamGate rules + ledger', () => {
  const prevCanvas = { id: 'prev', width: 1920, height: 1080 };
  const currCanvas = { id: 'curr', width: 1920, height: 1080 };

  // Verify overlayFn called strictly once across p=0.25 (outgoing whip), p=0.5 (mid-motion peak cut), p=0.75 (incoming brake)
  for (const tr of ['vector-whip', 'zoom-match']) {
    for (const dir of (tr === 'vector-whip' ? ['left', 'right', 'up', 'down'] : ['in', 'out'])) {
      for (const p of [0.25, 0.5, 0.75]) {
        const g = createMock2dContext();
        let calls = 0;
        compositeCrossTransition(g, prevCanvas, currCanvas, 1920, 1080, tr, p, { direction: dir, durationSec: 0.48 }, () => {
          calls += 1;
        });
        assert.equal(calls, 1, `${tr}(${dir}) at p=${p} called overlayFn ${calls} times`);
        assert.ok(g.ops.some((o) => o.op === 'drawImage'), `${tr}(${dir}) at p=${p} drew no canvas`);
      }
    }
  }

  // vector-whip: p < 0.5 draws prev whipping out; p >= 0.5 draws curr whipping in
  const gWhipOut = createMock2dContext();
  compositeCrossTransition(gWhipOut, prevCanvas, currCanvas, 1920, 1080, 'vector-whip', 0.25, { direction: 'left' });
  assert.ok(gWhipOut.ops.filter((o) => o.op === 'drawImage').every((o) => o.img.id === 'prev'));
  const gWhipIn = createMock2dContext();
  compositeCrossTransition(gWhipIn, prevCanvas, currCanvas, 1920, 1080, 'vector-whip', 0.75, { direction: 'left' });
  assert.ok(gWhipIn.ops.filter((o) => o.op === 'drawImage').every((o) => o.img.id === 'curr'));

  // zoom-match: direction 'in' scales prev > 1 and curr < 1; direction 'out' scales prev < 1 and curr > 1
  const gZoomIn = createMock2dContext();
  compositeCrossTransition(gZoomIn, prevCanvas, currCanvas, 1920, 1080, 'zoom-match', 0.5, { direction: 'in' });
  const zoomInPrev = gZoomIn.ops.find((o) => o.op === 'drawImage' && o.img.id === 'prev');
  const zoomInCurr = gZoomIn.ops.find((o) => o.op === 'drawImage' && o.img.id === 'curr');
  assert.ok(zoomInPrev && zoomInPrev.scaleX > 1.0, 'zoom-match(in) prev must zoom in (>1)');
  assert.ok(zoomInCurr && zoomInCurr.scaleX < 1.0, 'zoom-match(in) curr must emerge from <1');

  const gZoomOut = createMock2dContext();
  compositeCrossTransition(gZoomOut, prevCanvas, currCanvas, 1920, 1080, 'zoom-match', 0.5, { direction: 'out' });
  const zoomOutPrev = gZoomOut.ops.find((o) => o.op === 'drawImage' && o.img.id === 'prev');
  const zoomOutCurr = gZoomOut.ops.find((o) => o.op === 'drawImage' && o.img.id === 'curr');
  assert.ok(zoomOutPrev && zoomOutPrev.scaleX < 1.0, 'zoom-match(out) prev must zoom out (<1)');
  assert.ok(zoomOutCurr && zoomOutCurr.scaleX > 1.0, 'zoom-match(out) curr must arrive from >1');

  // Seam Gate: clean cinema plan passes with 100/100 and accurate vector ledger
  const cleanPlan = normalizeStoryboard({
    meta: { cinema: { world: 'vibe-nocturne' } },
    scenes: [
      { id: 'act1', type: 'custom', duration: 5, props: { module: './a.mjs' } },
      { id: 'act2', type: 'custom', world: 'vibe-fable', duration: 5, transition: 'vector-whip', transitionOptions: { axis: 'x', direction: 'left' }, props: { module: './b.mjs' } },
      { id: 'act3', type: 'custom', world: 'vibe-fable', duration: 5, transition: 'zoom-match', transitionOptions: { axis: 'z', direction: 'in' }, props: { module: './c.mjs' } },
    ],
  });
  const cleanSeam = checkSeamGate(cleanPlan);
  assert.equal(cleanSeam.passed, true);
  assert.equal(cleanSeam.score, 100);
  assert.deepEqual(cleanSeam.issues, []);
  assert.equal(cleanSeam.ledger.length, 2);
  assert.deepEqual(cleanSeam.ledger[0], {
    index: 0, fromId: 'act1', toId: 'act2', transition: 'vector-whip',
    axis: 'x', direction: 'left', cutSec: 5, worldChange: true,
  });
  assert.deepEqual(cleanSeam.ledger[1], {
    index: 1, fromId: 'act2', toId: 'act3', transition: 'zoom-match',
    axis: 'z', direction: 'in', cutSec: 10, worldChange: false,
  });

  // Seam Gate: catches SEAM_Z_REVERSAL, SEAM_AXIS_FLIP, SEAM_MONOTONY, SEAM_CINEMA_ABRUPT, SEAM_STATIC_HOLD, SEAM_DENSE_HEADLINE
  const badPlan = normalizeStoryboard({
    meta: { cinema: { world: 'vibe-nocturne' } },
    scenes: [
      { id: 's1', type: 'hook-burst', duration: 5.0, props: { title: '这是一条非常非常长且超过十二个字的大标题' } },
      { id: 's2', type: 'custom', duration: 3, transition: 'zoom-match', transitionOptions: { direction: 'in' }, props: { module: './a.mjs' } },
      { id: 's3', type: 'custom', duration: 3, transition: 'zoom-match', transitionOptions: { direction: 'out' }, props: { module: './b.mjs' } },
      { id: 's4', type: 'custom', duration: 3, transition: 'vector-whip', transitionOptions: { direction: 'left' }, props: { module: './c.mjs' } },
      { id: 's5', type: 'custom', duration: 3, transition: 'vector-whip', transitionOptions: { direction: 'right' }, props: { module: './d.mjs' } },
      { id: 's6', type: 'custom', duration: 3, transition: 'pop-zoom', props: { module: './e.mjs' } },
      { id: 's7', type: 'custom', duration: 3, transition: 'pop-zoom', props: { module: './f.mjs' } },
      { id: 's8', type: 'custom', duration: 3, transition: 'pop-zoom', props: { module: './g.mjs' } },
    ],
  });
  const badSeam = checkSeamGate(badPlan);
  const codes = new Set(badSeam.issues.map((i) => i.code));
  assert.ok(codes.has('SEAM_Z_REVERSAL'), `missing SEAM_Z_REVERSAL in ${[...codes]}`);
  assert.ok(codes.has('SEAM_AXIS_FLIP'), `missing SEAM_AXIS_FLIP in ${[...codes]}`);
  assert.ok(codes.has('SEAM_MONOTONY'), `missing SEAM_MONOTONY in ${[...codes]}`);
  assert.ok(codes.has('SEAM_CINEMA_ABRUPT'), `missing SEAM_CINEMA_ABRUPT in ${[...codes]}`);
  assert.ok(codes.has('SEAM_STATIC_HOLD'), `missing SEAM_STATIC_HOLD in ${[...codes]}`);
  assert.ok(codes.has('SEAM_DENSE_HEADLINE'), `missing SEAM_DENSE_HEADLINE in ${[...codes]}`);
  assert.equal(badSeam.ledger.length, 7);
  assert.ok(badSeam.score < 70 && badSeam.passed === false);
});

test('3) physics-kit.mjs drawGlobeArc (Shanghai->San Francisco Haversine + 16:9/9:16 determinism) and drawScaleWarp', () => {
  assert.equal(PHYSICS_KIT.drawGlobeArc, drawGlobeArc);
  assert.equal(PHYSICS_KIT.drawScaleWarp, drawScaleWarp);

  // Verify real Great-Circle Haversine distance for default Shanghai -> San Francisco (~9,890 km)
  const gInfo = createRecordingCanvasContext(1920, 1080);
  const telemetry = drawGlobeArc(gInfo, 960, 520, 320, 2.0, {
    duration: 4.0,
    width: 1920,
    height: 1080,
    durationLabel: '0.07 s',
  });
  assert.ok(telemetry.distanceKm >= 9800 && telemetry.distanceKm <= 9950, `unexpected SH->SF distanceKm=${telemetry.distanceKm}`);
  assert.ok(telemetry.durationSec > 0.025 && telemetry.durationSec < 0.04, `unexpected light latency ${telemetry.durationSec}`);
  assert.ok(Math.abs(telemetry.progress - 0.5) < 1e-6);
  const infoTexts = gInfo.ops.filter((o) => o.op === 'fillText').map((o) => o.text);
  assert.ok(infoTexts.some((t) => t.includes('0.07 s')), 'drawGlobeArc should render custom durationLabel');

  // Verify drawScaleWarp logarithmic exp10 telemetry from nano (-9) to Earth orbit (7)
  const gWarpMid = createRecordingCanvasContext(1080, 2060);
  const warpMid = drawScaleWarp(gWarpMid, 540, 960, 1080, 2060, 2.5, {
    duration: 5.0,
    fromExp: -9,
    toExp: 7,
  });
  assert.ok(Math.abs(warpMid.exp10 - (-1)) < 0.5, `expected mid exp10 near -1, got ${warpMid.exp10}`);
  assert.ok(typeof warpMid.siLabel === 'string' && warpMid.siLabel.length > 0);
  assert.ok(warpMid.nearestStop && typeof warpMid.nearestStop.label === 'string');

  // Out-of-order timestamp determinism across 16:9 & 9:16 and dark/light worlds
  const renderMacroAt = (t, width, height, isLight) => {
    const g = createRecordingCanvasContext(width, height);
    drawGlobeArc(g, width * 0.5, height * 0.46, Math.min(width, height) * 0.28, t, {
      width, height, isLight, duration: 5.0,
    });
    drawScaleWarp(g, width * 0.5, height * 0.48, width, height, t, {
      isLight, duration: 5.0, fromExp: -9, toExp: 7,
    });
    return JSON.stringify(g.ops);
  };

  const forwardTs = [0.2, 1.4, 2.5, 3.8, 4.9];
  const shuffledTs = [4.9, 1.4, 3.8, 0.2, 2.5];
  for (const [w, h, isLight] of [[1920, 1080, false], [1080, 2060, false], [1080, 2060, true]]) {
    const snap = new Map();
    for (const t of forwardTs) {
      const out = renderMacroAt(t, w, h, isLight);
      assert.ok(out.length > 500 && !out.includes('NaN'), `invalid ops at ${w}x${h} t=${t}`);
      snap.set(t, out);
    }
    for (const t of shuffledTs) {
      assert.equal(renderMacroAt(t, w, h, isLight), snap.get(t), `macro determinism drift at ${w}x${h} isLight=${isLight} t=${t}`);
    }
  }
});

test('4) motionBlur & videoPlate schema validation (incl. traversal guard) and prepareVideoPlates (static PNG + ffmpeg 0.5s MP4)', async () => {
  // Schema validation: meta.motionBlur & scene.motionBlur (boolean & object)
  const mbValid = validateStoryboard({
    meta: { motionBlur: true },
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 2, motionBlur: { enabled: true, samples: 7, shutterAngle: 240, transitionsOnly: false }, props: { title: 'MB' } },
      { id: 'b', type: 'hook-burst', duration: 2, videoPlate: { src: 'assets/plate.png', opacity: 0.35, blurPx: 3, fit: 'cover', vignette: 0.4 }, props: { title: 'VP' } },
    ],
  });
  assert.equal(mbValid.valid, true, `unexpected schema errors: ${mbValid.errors.join('; ')}`);

  const normMb = normalizeStoryboard({
    meta: { motionBlur: true },
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 2, videoPlate: 'assets/bg.png', props: { title: 'A' } },
    ],
  }, { baseDir: process.cwd() });
  assert.deepEqual(normMb.meta.motionBlur, { enabled: true, samples: 5, shutterAngle: 180, transitionsOnly: true });
  assert.equal(normMb.scenes[0].videoPlate.src, 'assets/bg.png');
  assert.equal(normMb.scenes[0].videoPlate.fit, 'cover');

  // Reject out-of-range motionBlur and path traversal videoPlate
  const badMb = validateStoryboard({
    meta: { motionBlur: { enabled: true, samples: 99, shutterAngle: 10 } },
    scenes: [
      { id: 'x', type: 'hook-burst', duration: 2, videoPlate: '../secret.mp4', props: { title: 'Bad' } },
      { id: 'y', type: 'hook-burst', duration: 2, videoPlate: { src: '/etc/passwd', fit: 'stretch' }, props: { title: 'Bad2' } },
    ],
  });
  assert.equal(badMb.valid, false);
  assert.ok(badMb.errors.some((e) => e.includes('samples')));
  assert.ok(badMb.errors.some((e) => e.includes('shutterAngle')));
  assert.ok(badMb.errors.some((e) => e.includes('videoPlate')));

  // Real prepareVideoPlates test with static 1x1 PNG + ffmpeg-generated 0.5s MP4
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-plate-qa-'));
  const workTemp = path.join(tmpDir, 'work');
  await fsPromises.mkdir(workTemp, { recursive: true });
  try {
    // Minimal valid 1x1 PNG
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const pngPath = path.join(tmpDir, 'plate.png');
    await fsPromises.writeFile(pngPath, Buffer.from(pngBase64, 'base64'));

    const tools = checkAudioTools();
    const mp4Path = path.join(tmpDir, 'clip.mp4');
    let hasMp4 = false;
    if (tools?.ffmpeg) {
      await execFileAsync(tools.ffmpeg, [
        '-y', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=10:duration=0.5',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4Path,
      ], { windowsHide: true });
      hasMp4 = true;
    }

    const plan = normalizeStoryboard({
      meta: { aspect: '16:9', fps: 10 },
      scenes: [
        { id: 'img-scene', type: 'hook-burst', duration: 1.0, videoPlate: { src: 'plate.png', opacity: 0.4, fit: 'cover', vignette: 0.3 }, props: { title: 'Img' } },
        ...(hasMp4 ? [{ id: 'vid-scene', type: 'hook-burst', duration: 0.5, videoPlate: { src: 'clip.mp4', startSec: 0, opacity: 0.5, blurPx: 2, fit: 'contain' }, props: { title: 'Vid' } }] : []),
      ],
    }, { baseDir: tmpDir });

    const prep = await prepareVideoPlates(plan, { tempDir: workTemp, baseDir: tmpDir, ffmpegBin: tools?.ffmpeg || null });
    assert.equal(prep.count, hasMp4 ? 2 : 1);

    const imgRt = plan.scenes[0]._videoPlateRuntime;
    assert.equal(imgRt.kind, 'image');
    assert.equal(imgRt.baseUrl, '/assets/plate.png');
    assert.equal(imgRt.width, 1);
    assert.equal(imgRt.height, 1);

    // buildCustomSceneContext passes through _videoPlateRuntime
    const customCtx = buildCustomSceneContext({ scene: plan.scenes[0], meta: plan.meta });
    assert.equal(customCtx.videoPlate, imgRt);

    if (hasMp4) {
      const vidRt = plan.scenes[1]._videoPlateRuntime;
      assert.equal(vidRt.kind, 'sequence');
      assert.equal(vidRt.baseUrl, '/__plates__/vid-scene/');
      assert.ok(vidRt.frameCount >= 4 && vidRt.frameCount <= 7, `expected ~5 extracted frames for 0.5s@10fps, got ${vidRt.frameCount}`);
      assert.equal(vidRt.width, 160);
      assert.equal(vidRt.height, 90);
      const firstFrameStat = await fsPromises.stat(path.join(workTemp, 'video-plates', 'vid-scene', 'f_00000.jpg'));
      assert.ok(firstFrameStat.size > 200);
    }

    // Traversal attack rejected by prepareVideoPlates
    await assert.rejects(
      () => prepareVideoPlates({
        meta: { fps: 10, width: 160, height: 90 },
        scenes: [{ id: 'evil', duration: 1, videoPlate: { src: '../outside.png' } }],
      }, { tempDir: workTemp, baseDir: tmpDir }),
      /outside project directory|not found/i,
    );

    // drawVideoPlate renders safely for both cover and contain modes (and skips incomplete images)
    const gPlate = createMock2dContext();
    drawVideoPlate(gPlate, { complete: false, naturalWidth: 160, naturalHeight: 90 }, 1920, 1080, { fit: 'cover' });
    assert.equal(gPlate.ops.length, 0, 'incomplete image must be skipped');

    drawVideoPlate(gPlate, { complete: true, naturalWidth: 160, naturalHeight: 90 }, 1920, 1080, {
      fit: 'cover', opacity: 0.45, blurPx: 4, brightness: 0.9, contrast: 1.1, vignette: 0.3,
    });
    const plateDraw = gPlate.ops.find((o) => o.op === 'drawImage');
    assert.ok(plateDraw, 'drawVideoPlate must emit drawImage');
    assert.ok(Math.abs(plateDraw.alpha - 0.45) < 1e-6);
    assert.ok(plateDraw.filter.includes('blur(') && plateDraw.filter.includes('brightness(') && plateDraw.filter.includes('contrast('));
    assert.ok(gPlate.ops.some((o) => o.op === 'fillRect'), 'vignette > 0 should overlay vignette fillRect');

    const gContain = createMock2dContext();
    drawVideoPlate(gContain, { complete: true, naturalWidth: 160, naturalHeight: 90 }, 1080, 2060, { fit: 'contain', opacity: 0.6 });
    const containDraw = gContain.ops.find((o) => o.op === 'drawImage');
    assert.ok(containDraw && containDraw.w <= 1080 + 1e-6 && containDraw.h < 2060);
  } finally {
    await safeRemoveDir(tmpDir);
  }
});

test('5) audit.mjs links seamGate and STATIC_OVER_3S static-hold alerts (unit + real ffmpeg auditVideo)', async (t) => {
  assert.equal(auditCheckSeamGate, checkSeamGate);

  // Unit check: analyzeStaticHold detects >3s static RGB24 run at 2fps (8 identical frames => 4.0s)
  const w = 16;
  const h = 16;
  const staticBuf = makeRgbFrames(w, h, Array.from({ length: 8 }, () => () => [42, 68, 96]));
  const holdRes = analyzeStaticHold(staticBuf, w, h, 2, { maxStaticSec: 3.0 });
  assert.equal(holdRes.staticSegments.length, 1);
  assert.ok(holdRes.staticSegments[0].duration >= 3.5);
  assert.ok(holdRes.maxStaticHoldSec >= 3.5);

  // Active moving frames produce zero STATIC_OVER_3S segments
  const movingBuf = makeRgbFrames(w, h, Array.from({ length: 8 }, (_, f) => (x, y) => [
    (x * 7 + f * 31) & 255,
    (y * 11 + f * 19) & 255,
    (f * 43) & 255,
  ]));
  const movingHold = analyzeStaticHold(movingBuf, w, h, 2, { maxStaticSec: 3.0 });
  assert.deepEqual(movingHold.staticSegments, []);

  // Integration check with real ffmpeg: 3.8s static MP4 + Seam Gate violating storyboard triggers both STATIC_OVER_3S and SEAM_GATE
  const tools = checkAudioTools();
  if (!tools?.ffmpeg) { t.skip('ffmpeg not installed'); return; }

  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-audit-seam-'));
  try {
    const mp4Path = path.join(tmpDir, 'static.mp4');
    await execFileAsync(tools.ffmpeg, [
      '-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=#223344:s=160x90:r=10:d=3.8',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4Path,
    ], { windowsHide: true });

    const scriptObj = normalizeStoryboard({
      meta: { cinema: { world: 'vibe-nocturne' } },
      scenes: [
        { id: 'a', type: 'custom', duration: 1.9, props: { module: './a.mjs' } },
        { id: 'b', type: 'custom', duration: 1.9, transition: 'zoom-match', transitionOptions: { direction: 'in' }, props: { module: './b.mjs' } },
        { id: 'c', type: 'custom', duration: 1.9, transition: 'zoom-match', transitionOptions: { direction: 'out' }, props: { module: './c.mjs' } },
      ],
    });
    const report = await auditVideo(mp4Path, { script: scriptObj, ffmpegBin: tools.ffmpeg });
    assert.ok(report.seamGate, 'auditVideo with script must attach seamGate');
    assert.ok(report.seamGate.issues.some((i) => i.code === 'SEAM_Z_REVERSAL'));
    assert.ok(report.issues.some((i) => i.code === 'SEAM_GATE'), 'auditVideo must surface SEAM_GATE issue');
    assert.ok(report.staticOver3sSegments.length >= 1, 'auditVideo must report staticOver3sSegments');
    assert.ok(report.issues.some((i) => i.code === 'STATIC_OVER_3S'), 'auditVideo must surface STATIC_OVER_3S issue');
  } finally {
    await safeRemoveDir(tmpDir);
  }
});
