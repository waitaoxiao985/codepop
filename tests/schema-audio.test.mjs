import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ASPECT_PRESETS,
  VALID_SCENE_TYPES,
  VALID_TRANSITIONS,
  VALID_THEMES,
  VALID_STYLES,
  VALID_BG_PATTERNS,
  VALID_CAPTION_STYLES,
  VALID_HUD_STYLES,
  VALID_SCENE_LAYOUTS,
  VALID_TEMPLATES,
  DEFAULT_STYLE_BY_THEME,
  VALID_BGMS,
  VALID_BGM_STYLES,
  VALID_SFX_TYPES,
  validateStoryboard,
  normalizeStoryboard,
  reflowTimeline,
  loadStoryboardFile,
} from '../src/schema.mjs';
import {
  BGM_STYLES,
  SFX_TYPES,
  writeWav,
  readWav,
  computeBeatEnergy,
  synthesizeTrack,
} from '../src/audio/synth.mjs';
import { checkAudioTools, collectSfxEvents, prepareAudioBundle } from '../src/audio/voiceover.mjs';
import { formatSrt } from '../src/renderer.mjs';
import {
  TEMPLATE_NAMES,
  analyzeRepo,
  pickTemplate,
  generateStoryboardFromRepo,
} from '../src/from-repo.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function rmsOf(samples, startFrame = 0, endFrame = samples.length / 2, channels = 2) {
  const s = Math.max(0, Math.floor(startFrame));
  const e = Math.min(Math.floor(samples.length / channels), Math.floor(endFrame));
  let sumSq = 0;
  let count = 0;
  for (let f = s; f < e; f += 1) {
    for (let c = 0; c < channels; c += 1) {
      const v = samples[f * channels + c];
      sumSq += v * v;
      count += 1;
    }
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

function zeroCrossingRate(samples, startFrame, endFrame, channels = 2) {
  const s = Math.max(0, Math.floor(startFrame));
  const e = Math.min(Math.floor(samples.length / channels), Math.floor(endFrame));
  let crossings = 0;
  let prev = 0;
  let n = 0;
  for (let f = s; f < e; f += 1) {
    const v = samples[f * channels];
    if (n > 0 && ((prev >= 0 && v < 0) || (prev < 0 && v >= 0))) {
      crossings += 1;
    }
    prev = v;
    n += 1;
  }
  return n > 1 ? crossings / (n - 1) : 0;
}

test('schema constants match v1.1 presets, 19 scenes, 10 transitions, styles, layouts, templates, 5 themes, 5 BGMs, and 9 SFX types', () => {
  assert.deepEqual(ASPECT_PRESETS['9:16'], { width: 1080, height: 2060 });
  assert.deepEqual(ASPECT_PRESETS['16:9'], { width: 1920, height: 1080 });
  assert.deepEqual(ASPECT_PRESETS['1:1'], { width: 1080, height: 1080 });
  assert.deepEqual(
    [...VALID_SCENE_TYPES],
    [
      'hook-burst',
      'chat-clash',
      'terminal-pop',
      'vector-flow',
      'bento-cards',
      'before-after',
      'counter-surge',
      'media-stage',
      'kinetic-quote',
      'cta-finale',
      'code-diff',
      'timeline-steps',
      'comparison-table',
      'file-tree-tour',
      'device-mockup',
      'code-spotlight',
      'leaderboard-race',
      'chapter-cover',
      'montage',
      'custom',
    ],
  );
  assert.equal(VALID_SCENE_TYPES.length, 20);
  assert.deepEqual([...VALID_THEMES], ['candy-pop', 'cyber-neon', 'chalk-3b1b', 'studio-light', 'sunset-arcade']);
  assert.deepEqual([...VALID_STYLES], ['kinetic-neon', 'swiss-editorial', 'neo-brutal', 'retro-crt', 'keynote-aurora']);
  assert.deepEqual([...VALID_BG_PATTERNS], ['grid', 'dots', 'aurora', 'scanlines', 'blueprint', 'clean']);
  assert.deepEqual([...VALID_CAPTION_STYLES], ['pill', 'subtitle-bar', 'editorial', 'sticker', 'terminal', 'cinema-serif', 'cinema-gilded', 'cinema-bilingual', 'cinema-glass']);
  assert.deepEqual([...VALID_HUD_STYLES], ['pill', 'minimal', 'editorial', 'terminal', 'cinema-monitor']);
  assert.deepEqual([...VALID_SCENE_LAYOUTS], ['center', 'split-left', 'split-right', 'editorial']);
  assert.deepEqual([...VALID_TEMPLATES], ['auto', 'launch-reel', 'deep-dive', 'release-notes', 'benchmark-battle', 'quick-tip']);
  for (const theme of VALID_THEMES) {
    assert.ok(VALID_STYLES.includes(DEFAULT_STYLE_BY_THEME[theme]), `missing default style for ${theme}`);
  }
  assert.deepEqual([...VALID_BGMS], ['pop-128', 'cyber-120', 'lofi-88', 'arcade-136', 'ambient-drone', 'vibe-112', 'none']);
  assert.deepEqual([...VALID_BGM_STYLES], [...VALID_BGMS]);
  assert.deepEqual([...VALID_BGMS], [...BGM_STYLES]);
  assert.deepEqual([...VALID_SFX_TYPES], [...SFX_TYPES]);
  assert.equal(VALID_TRANSITIONS.length, 17);
  assert.deepEqual(
    [...VALID_TRANSITIONS].sort(),
    [
      'pop-zoom', 'glitch', 'flash-drop', 'wipe-slide', 'none', 'iris-circle',
      'curtain-split', 'blur-morph', 'flash', 'flash-burst',
      'whip-pan', 'zoom-blur', 'mask-wipe', 'dissolve', 'zoom-through',
      'vector-whip', 'zoom-match',
    ].sort(),
  );
});

test('validateStoryboard accepts montage with two cards and rejects missing or empty cards', () => {
  const ok = validateStoryboard({
    meta: { theme: 'candy-pop' },
    scenes: [{
      type: 'montage',
      duration: 4,
      props: {
        cards: [
          { title: 'Card A', desc: 'First beat', tag: '01', icon: 'sparkle' },
          { title: 'Card B', desc: 'Second beat', tag: '02', icon: 'rocket' },
        ],
      },
    }],
  });
  assert.equal(ok.valid, true, `unexpected errors: ${ok.errors.join('; ')}`);
  assert.deepEqual(ok.errors, []);

  for (const [label, scene] of [
    ['missing props', { type: 'montage', duration: 3 }],
    ['missing cards', { type: 'montage', duration: 3, props: {} }],
    ['empty cards', { type: 'montage', duration: 3, props: { cards: [] } }],
    ['non-array cards', { type: 'montage', duration: 3, props: { cards: 'nope' } }],
  ]) {
    const res = validateStoryboard({ scenes: [scene] });
    assert.equal(res.valid, false, `expected ${label} to be invalid`);
    assert.ok(
      res.errors.some((e) => e.includes('props.cards') && e.includes('non-empty array')),
      `expected cards error for ${label}, got: ${res.errors.join('; ')}`,
    );
  }
});

test('validateStoryboard accepts flash, flash-burst, editorial & vector-law transitions while rejecting unknown names', () => {
  for (const transition of ['flash', 'flash-burst', 'whip-pan', 'zoom-blur', 'mask-wipe', 'vector-whip', 'zoom-match']) {
    const res = validateStoryboard({
      meta: { theme: 'candy-pop' },
      scenes: [{ type: 'hook-burst', duration: 2, transition }],
    });
    assert.equal(res.valid, true, `expected ${transition} to be valid: ${res.errors.join('; ')}`);
    assert.deepEqual(res.errors, []);
  }

  const badRes = validateStoryboard({
    meta: { theme: 'candy-pop' },
    scenes: [{ type: 'hook-burst', duration: 2, transition: 'nope' }],
  });
  assert.equal(badRes.valid, false);
  assert.ok(badRes.errors.some((e) => e.includes('transition') && e.includes('nope')));
});

test('validateStoryboard catches schema, style, layout & SFX violations and accepts mixed timed SFX + v1.1 fields', () => {
  assert.equal(validateStoryboard(null).valid, false);
  assert.equal(validateStoryboard({}).valid, false);
  assert.equal(validateStoryboard({ scenes: [] }).valid, false);

  const invalidRes = validateStoryboard({
    meta: {
      aspect: '4:3',
      fps: -10,
      theme: 'neon-unknown',
      style: 'bad-style',
      bgPattern: 'bad-pattern',
      captionStyle: 'bad-caption',
      hudStyle: 'bad-hud',
      bgm: 'dubstep',
      showCaptions: 'yes',
    },
    scenes: [
      { id: 'dup', type: 'unknown-type', duration: -1, transition: 'spin', layout: 'diagonal', sfx: ['invalid-sfx', { type: 'bogus', time: -2 }] },
      { id: 'dup', type: 'hook-burst', props: 'not-an-object', caption: 123 },
    ],
  });
  assert.equal(invalidRes.valid, false);
  assert.ok(invalidRes.errors.length >= 15, `expected >= 15 errors, got ${invalidRes.errors.length}`);

  for (const [field, badMeta] of [
    ['meta.style', { style: 'bogus-style' }],
    ['meta.bgPattern', { bgPattern: 'bogus-bg' }],
    ['meta.captionStyle', { captionStyle: 'bogus-caption' }],
    ['meta.hudStyle', { hudStyle: 'bogus-hud' }],
  ]) {
    const res = validateStoryboard({ meta: badMeta, scenes: [{ type: 'hook-burst', duration: 2 }] });
    assert.equal(res.valid, false, `expected invalid ${field}`);
    assert.ok(res.errors.some((e) => e.includes(field)), `expected error naming ${field}, got: ${res.errors.join('; ')}`);
  }

  const badLayoutRes = validateStoryboard({
    meta: { theme: 'candy-pop' },
    scenes: [{ type: 'hook-burst', layout: 'diagonal', duration: 2 }],
  });
  assert.equal(badLayoutRes.valid, false);
  assert.ok(badLayoutRes.errors.some((e) => e.includes('layout')));

  const validRes = validateStoryboard({
    meta: {
      title: 'Test v1.1',
      aspect: '9:16',
      fps: 30,
      theme: 'sunset-arcade',
      style: 'neo-brutal',
      bgPattern: 'dots',
      captionStyle: 'sticker',
      hudStyle: 'pill',
      bgm: 'arcade-136',
    },
    scenes: [
      { id: 'intro', type: 'hook-burst', layout: 'center', duration: 3, sfx: ['pop', { time: 1.2, type: 'sparkle', gain: 0.8 }] },
      { id: 'diff', type: 'code-diff', layout: 'split-left', duration: 4, transition: 'iris-circle', sfx: [{ time: 1.8, type: 'ding', gain: 0.7 }] },
      { id: 'table', type: 'comparison-table', layout: 'split-right', duration: 4, transition: 'curtain-split' },
      { id: 'cover', type: 'chapter-cover', layout: 'editorial', duration: 2, transition: 'blur-morph', caption: false },
    ],
  });
  assert.equal(validRes.valid, true, `unexpected errors: ${validRes.errors.join('; ')}`);
  assert.deepEqual(validRes.errors, []);
});

test('normalizeStoryboard applies defaults, CLI overrides (incl. style), theme-based default styles, and contiguous timeline math', () => {
  const raw = {
    meta: { title: 'Demo Story' },
    scenes: [
      { type: 'hook-burst', duration: 3, voiceover: 'Hello CodePop!' },
      { id: 'second', type: 'code-diff', layout: 'split-left', duration: 4.5, voiceover: 'Running now', caption: false },
      { type: 'timeline-steps', layout: 'editorial' },
    ],
  };

  const plan = normalizeStoryboard(raw, {
    baseDir: ROOT_DIR,
    aspect: '16:9',
    fps: 30,
    theme: 'sunset-arcade',
    bgm: 'arcade-136',
  });

  assert.equal(plan.meta.title, 'Demo Story');
  assert.equal(plan.meta.aspect, '16:9');
  assert.equal(plan.meta.width, 1920);
  assert.equal(plan.meta.height, 1080);
  assert.equal(plan.meta.fps, 30);
  assert.equal(plan.meta.theme, 'sunset-arcade');
  assert.equal(plan.meta.style, DEFAULT_STYLE_BY_THEME['sunset-arcade']);
  assert.equal(plan.meta.bgm, 'arcade-136');
  assert.equal(plan.meta.voice, 'zh-CN-YunxiNeural');
  assert.equal(plan.meta.voiceRate, '+16%');
  assert.equal(plan.meta.showCaptions, true);
  assert.equal(plan.meta.showWaveform, true);
  assert.equal(plan.meta.showProgress, true);

  assert.equal(plan.scenes.length, 3);
  assert.equal(plan.scenes[0].id, 'scene-01');
  assert.equal(plan.scenes[0].layout, 'center');
  assert.equal(plan.scenes[0].caption, 'Hello CodePop!');
  assert.equal(plan.scenes[0].transition, 'none');
  assert.equal(plan.scenes[0].start, 0);
  assert.equal(plan.scenes[0].end, 3);

  assert.equal(plan.scenes[1].id, 'second');
  assert.equal(plan.scenes[1].layout, 'split-left');
  assert.equal(plan.scenes[1].caption, '');
  assert.equal(plan.scenes[1].transition, 'pop-zoom');
  assert.equal(plan.scenes[1].start, 3);
  assert.equal(plan.scenes[1].end, 7.5);

  assert.equal(plan.scenes[2].layout, 'editorial');
  assert.equal(plan.scenes[2].duration, 3.5);
  assert.equal(plan.scenes[2].start, 7.5);
  assert.equal(plan.scenes[2].end, 11);
  assert.equal(plan.totalDuration, 11);
  assert.deepEqual(plan.cuts, [3, 7.5]);

  for (const theme of VALID_THEMES) {
    const themed = normalizeStoryboard({ meta: { theme }, scenes: [{ type: 'hook-burst', duration: 2 }] });
    assert.equal(themed.meta.style, DEFAULT_STYLE_BY_THEME[theme]);
  }

  const overridden = normalizeStoryboard(
    {
      meta: {
        theme: 'chalk-3b1b',
        style: 'swiss-editorial',
        bgPattern: 'blueprint',
        captionStyle: 'editorial',
        hudStyle: 'minimal',
      },
      scenes: [{ type: 'chapter-cover', duration: 2 }],
    },
    { style: 'retro-crt' },
  );
  assert.equal(overridden.meta.style, 'retro-crt');
  assert.equal(overridden.meta.bgPattern, 'blueprint');
  assert.equal(overridden.meta.captionStyle, 'editorial');
  assert.equal(overridden.meta.hudStyle, 'minimal');
});

test('reflowTimeline expands scenes cleanly to fit voiceover in 0.25s steps (object & Map)', () => {
  const basePlan = normalizeStoryboard({
    scenes: [
      { id: 's1', type: 'hook-burst', duration: 3.0 },
      { id: 's2', type: 'bento-cards', duration: 4.0 },
      { id: 's3', type: 'cta-finale', duration: 3.5 },
    ],
  });

  const reflowedObj = reflowTimeline(basePlan, { s1: 3.2, s2: 2.8, s3: 3.55 });
  assert.equal(reflowedObj.scenes[0].duration, 3.75);
  assert.equal(reflowedObj.scenes[0].start, 0);
  assert.equal(reflowedObj.scenes[0].end, 3.75);
  assert.equal(reflowedObj.scenes[0].voDuration, 3.2);

  assert.equal(reflowedObj.scenes[1].duration, 4.0);
  assert.equal(reflowedObj.scenes[1].start, 3.75);
  assert.equal(reflowedObj.scenes[1].end, 7.75);

  assert.equal(reflowedObj.scenes[2].duration, 4.0);
  assert.equal(reflowedObj.scenes[2].start, 7.75);
  assert.equal(reflowedObj.scenes[2].end, 11.75);
  assert.equal(reflowedObj.totalDuration, 11.75);
  assert.deepEqual(reflowedObj.cuts, [3.75, 7.75]);

  const reflowedMap = reflowTimeline(
    basePlan,
    new Map([
      ['s1', 3.2],
      ['s2', 2.8],
      ['s3', 3.55],
    ]),
  );
  assert.deepEqual(reflowedMap.cuts, reflowedObj.cuts);
  assert.equal(reflowedMap.totalDuration, reflowedObj.totalDuration);
});

test('loadStoryboardFile loads all 3 bundled examples, BOM JSON, and ESM .mjs storyboards', async () => {
  const douyinPlan = await loadStoryboardFile(path.join(ROOT_DIR, 'examples', 'agent-continue-douyin.json'));
  assert.equal(douyinPlan.meta.aspect, '9:16');
  assert.equal(douyinPlan.meta.width, 1080);
  assert.equal(douyinPlan.meta.height, 2060);
  assert.ok(douyinPlan.scenes.length >= 8);

  const showcasePlan = await loadStoryboardFile(path.join(ROOT_DIR, 'examples', 'codepop-showcase.json'));
  assert.equal(showcasePlan.meta.aspect, '16:9');
  assert.equal(showcasePlan.meta.width, 1920);
  assert.equal(showcasePlan.meta.height, 1080);
  assert.ok(showcasePlan.scenes.some((s) => s.type === 'code-diff'));
  assert.ok(showcasePlan.scenes.some((s) => s.type === 'timeline-steps'));

  const explainerPlan = await loadStoryboardFile(path.join(ROOT_DIR, 'examples', 'code-explainer-3b1b.json'));
  assert.equal(explainerPlan.meta.aspect, '16:9');
  assert.equal(explainerPlan.meta.theme, 'chalk-3b1b');
  assert.equal(explainerPlan.meta.bgm, 'lofi-88');
  assert.ok(explainerPlan.scenes.length >= 6);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-schema-test-'));
  try {
    const bomPath = path.join(tmpDir, 'bom.json');
    await fs.writeFile(
      bomPath,
      `\uFEFF${JSON.stringify({ meta: { title: 'BOM' }, scenes: [{ type: 'hook-burst', duration: 2 }] })}`,
      'utf8',
    );
    const bomPlan = await loadStoryboardFile(bomPath);
    assert.equal(bomPlan.meta.title, 'BOM');

    const mjsPath = path.join(tmpDir, 'story.mjs');
    await fs.writeFile(
      mjsPath,
      `export default { meta: { title: 'ESM Story', aspect: '1:1' }, scenes: [{ type: 'kinetic-quote', duration: 2.5 }] };\n`,
      'utf8',
    );
    const mjsPlan = await loadStoryboardFile(mjsPath);
    assert.equal(mjsPlan.meta.title, 'ESM Story');
    assert.equal(mjsPlan.meta.width, 1080);
    assert.equal(mjsPlan.meta.height, 1080);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('writeWav and readWav perform accurate 16-bit PCM roundtrip (stereo and mono)', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-wav-test-'));
  try {
    const sr = 44100;
    const frames = 2205;
    const stereoIn = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i += 1) {
      const t = i / sr;
      stereoIn[i * 2] = Math.sin(2 * Math.PI * 440 * t) * 0.75;
      stereoIn[i * 2 + 1] = Math.cos(2 * Math.PI * 660 * t) * 0.5;
    }
    stereoIn[0] = 1.5;
    stereoIn[1] = -1.5;
    stereoIn[2] = Number.NaN;

    const stereoPath = path.join(tmpDir, 'stereo.wav');
    writeWav(stereoPath, stereoIn, 2, sr);
    const stereoOut = readWav(stereoPath);

    assert.equal(stereoOut.channels, 2);
    assert.equal(stereoOut.sampleRate, sr);
    assert.equal(stereoOut.samples.length, stereoIn.length);
    assert.ok(Math.abs(stereoOut.duration - frames / sr) < 1e-6);
    assert.ok(stereoOut.samples[0] > 0.999);
    assert.ok(stereoOut.samples[1] <= -0.999);
    assert.equal(stereoOut.samples[2], 0);

    let maxErr = 0;
    for (let i = 4; i < stereoIn.length; i += 1) {
      maxErr = Math.max(maxErr, Math.abs(stereoIn[i] - stereoOut.samples[i]));
    }
    assert.ok(maxErr < 1e-4, `stereo roundtrip max error ${maxErr} exceeded 1e-4`);

    const monoIn = new Float32Array(1000);
    for (let i = 0; i < monoIn.length; i += 1) {
      monoIn[i] = Math.sin(2 * Math.PI * 300 * (i / 22050)) * 0.6;
    }
    const monoPath = path.join(tmpDir, 'mono.wav');
    writeWav(monoPath, monoIn, 1, 22050);
    const monoOut = readWav(monoPath);
    assert.equal(monoOut.channels, 1);
    assert.equal(monoOut.sampleRate, 22050);
    assert.equal(monoOut.samples.length, 1000);

    const badPath = path.join(tmpDir, 'bad.wav');
    await fs.writeFile(badPath, Buffer.from('not-a-wav'));
    assert.throws(() => readWav(badPath), /Invalid WAV/);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('synthesizeTrack renders all BGM styles (including arcade-136 and vibe-112) with DC-clean stereo and 30Hz beatEnergy', () => {
  const expectedBpm = {
    'pop-128': 128,
    'cyber-120': 120,
    'lofi-88': 88,
    'arcade-136': 136,
    'ambient-drone': 60,
    'vibe-112': 112.5,
    none: 112.5,
  };
  const duration = 6.0;
  const sr = 22050;

  for (const style of BGM_STYLES) {
    const res = synthesizeTrack({
      duration,
      style,
      cuts: [2.0],
      sfxEvents: [],
      sampleRate: sr,
    });

    assert.equal(res.channels, 2);
    assert.equal(res.sampleRate, sr);
    assert.equal(res.bpm, expectedBpm[style]);
    assert.ok(res.samples instanceof Float32Array);
    assert.equal(res.samples.length, Math.ceil(duration * sr) * 2);

    let peak = 0;
    let sum = 0;
    for (let i = 0; i < res.samples.length; i += 1) {
      const v = res.samples[i];
      assert.ok(Number.isFinite(v), `non-finite sample in ${style} at ${i}`);
      sum += v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    const dcOffset = Math.abs(sum / res.samples.length);
    assert.ok(peak <= 1.0, `peak ${peak} exceeded 1.0 in ${style}`);
    assert.ok(dcOffset < 0.01, `DC offset too high in ${style}: ${dcOffset}`);

    assert.ok(Array.isArray(res.beatEnergy));
    assert.equal(res.beatEnergy.length, Math.ceil(duration * 30));
    let minE = 1;
    let maxE = 0;
    for (const e of res.beatEnergy) {
      assert.ok(Number.isFinite(e) && e >= 0 && e <= 1, `beatEnergy out of [0,1]: ${e}`);
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
    }

    const rms = rmsOf(res.samples);
    if (style === 'none') {
      // Pure SFX-only mode: digital silence before cut, crisp auto-cut foley around t=2.0, silent 112.5 BPM visual clock active
      const preCutRms = rmsOf(res.samples, 0, Math.floor(1.5 * sr));
      assert.equal(preCutRms, 0, 'none mode must have zero synthetic music outside SFX/cuts');
      assert.ok(rms > 0.005, 'none mode should still emit crisp cut transition foley');
      assert.ok(maxE > 0.5 && maxE - minE > 0.15, 'none mode should drive silent visual beatEnergy clock');
    } else {
      assert.ok(rms > 0.05, `${style} RMS too quiet: ${rms}`);
      assert.ok(maxE > 0.5 && maxE - minE > 0.15, `${style} beatEnergy lacks rhythmic dynamics (${minE}..${maxE})`);
    }
  }
});

test('all 23 SFX types (22 audible + hush silence control) behave deterministically when BGM style is none', () => {
  const sr = 22050;
  const duration = 1.2;
  const signatures = new Map();

  for (const type of SFX_TYPES) {
    const res = synthesizeTrack({
      duration,
      style: 'none',
      sfxEvents: [{ time: 0.1, type, gain: 0.9 }],
      sampleRate: sr,
    });

    const preRms = rmsOf(res.samples, 0, Math.floor(0.08 * sr));
    const activeRms = rmsOf(res.samples, Math.floor(0.1 * sr), Math.floor(0.95 * sr));
    const zcr = zeroCrossingRate(res.samples, Math.floor(0.1 * sr), Math.floor(0.45 * sr));

    assert.equal(preRms, 0, `${type} leaked audio before start time`);
    if (type === 'hush') {
      assert.equal(activeRms, 0, `hush control event must be digitally silent (RMS=${activeRms})`);
    } else {
      assert.ok(activeRms > 0.01, `${type} SFX was silent (RMS=${activeRms})`);
      for (const [otherType, otherSamples] of signatures.entries()) {
        if (otherType === 'hush') continue;
        let diffSq = 0;
        for (let i = 0; i < res.samples.length; i += 4) {
          const d = res.samples[i] - otherSamples[i];
          diffSq += d * d;
        }
        const diffRms = Math.sqrt(diffSq / (res.samples.length / 4));
        assert.ok(diffRms > 0.015, `SFX "${type}" and "${otherType}" are too similar (diffRms=${diffRms})`);
      }
    }
    signatures.set(type, res.samples);
    assert.ok(Number.isFinite(zcr));
  }

  assert.equal(signatures.size, 23);
  const directEnergy = computeBeatEnergy(signatures.get('sub-drop'), duration, sr, 2, 30);
  assert.equal(directEnergy.length, Math.ceil(duration * 30));
  assert.ok(Math.max(...directEnergy) > 0.5);
});

test('collectSfxEvents supports mixed timed SFX and smart scene-aware auto-SFX enrichment', () => {
  const plan = normalizeStoryboard({
    meta: { title: 'SFX Plan', bgm: 'arcade-136' },
    scenes: [
      {
        id: 'term',
        type: 'terminal-pop',
        duration: 4.0,
        sfx: [],
        props: { command: '/continue' },
      },
      {
        id: 'diff',
        type: 'code-diff',
        duration: 4.0,
        sfx: ['whoosh', { time: 2.1, type: 'sparkle', gain: 0.85 }],
        props: { beforeLines: ['a'], afterLines: ['b'] },
      },
      {
        id: 'steps',
        type: 'timeline-steps',
        duration: 4.0,
        sfx: [],
        props: { steps: [{ title: '1' }, { title: '2' }, { title: '3' }] },
      },
    ],
  });

  const events = collectSfxEvents(plan);
  assert.ok(events.some((e) => e.type === 'click' && e.time < 4.0), 'terminal-pop should auto-add typing clicks');
  assert.ok(
    events.some((e) => e.type === 'sparkle' && Math.abs(e.time - 6.1) < 0.05 && e.gain === 0.85),
    'explicit timed SFX offset from scene.start (4.0 + 2.1 = 6.1) must be honored',
  );
  assert.ok(
    events.some((e) => e.type === 'pop' && e.time >= 8.0 && e.time <= 12.0),
    'timeline-steps without explicit timed accents should auto-enrich milestone pops',
  );
});

test('formatSrt generates valid SRT subtitle cues aligned with scene timeline', () => {
  const plan = normalizeStoryboard({
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 2.5, caption: 'First line!' },
      { id: 'b', type: 'code-diff', duration: 3.75, voiceover: 'Fallback to voiceover', caption: false },
      { id: 'c', type: 'cta-finale', duration: 61.125, caption: 'Over one minute' },
    ],
  });

  const srt = formatSrt(plan);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:02,500\nFirst line!/);
  assert.match(srt, /2\n00:00:02,500 --> 00:00:06,250\nFallback to voiceover/);
  assert.match(srt, /3\n00:00:06,250 --> 00:01:07,375\nOver one minute/);
});

test('analyzeRepo and generateStoryboardFromRepo produce valid, leak-free storyboards across all 5 templates (en/zh/auto)', () => {
  const info = analyzeRepo(ROOT_DIR);
  assert.equal(info.name, '@waitaoxiao985/codepop');
  assert.equal(info.zeroDeps, true);
  assert.equal(info.license, 'MIT');
  assert.ok(info.binCommands.includes('codepop'));

  assert.deepEqual(
    [...TEMPLATE_NAMES],
    ['launch-reel', 'deep-dive', 'release-notes', 'benchmark-battle', 'quick-tip'],
  );
  const picked = pickTemplate(info);
  assert.ok(TEMPLATE_NAMES.includes(picked), `pickTemplate returned invalid template: ${picked}`);

  for (const lang of ['en', 'zh', 'auto']) {
    const sb = generateStoryboardFromRepo(ROOT_DIR, {
      aspect: lang === 'en' ? '16:9' : '9:16',
      theme: 'sunset-arcade',
      bgm: 'arcade-136',
      lang,
    });
    const validation = validateStoryboard(sb);
    assert.equal(validation.valid, true, `from-repo (${lang}) failed validation: ${validation.errors.join('; ')}`);
    assert.ok(sb.scenes.length >= 3 && sb.scenes.length <= 10, `unexpected scene count ${sb.scenes.length}`);
    assert.equal(sb.meta.theme, 'sunset-arcade');
    assert.equal(sb.meta.bgm, 'arcade-136');

    const serialized = JSON.stringify(sb);
    assert.ok(!/gho_|ghp_|github_pat_|C:\\Users\\/i.test(serialized), 'from-repo leaked private path or token');
  }

  const templateSequences = new Set();
  for (const template of TEMPLATE_NAMES) {
    const sb = generateStoryboardFromRepo(ROOT_DIR, {
      aspect: '16:9',
      lang: 'en',
      template,
    });
    const validation = validateStoryboard(sb);
    assert.equal(validation.valid, true, `template "${template}" failed validation: ${validation.errors.join('; ')}`);
    assert.ok(VALID_STYLES.includes(sb.meta.style), `template "${template}" missing valid meta.style (got ${sb.meta.style})`);

    const seq = sb.scenes.map((s) => s.type).join('>');
    templateSequences.add(seq);

    const serialized = JSON.stringify(sb);
    assert.ok(!/gho_|ghp_|github_pat_|C:\\Users\\/i.test(serialized), `template "${template}" leaked private path or token`);
  }
  assert.equal(templateSequences.size, 5, 'all 5 from-repo templates must produce distinct scene-type sequences');

  const quickTip = generateStoryboardFromRepo(ROOT_DIR, { template: 'quick-tip' });
  assert.equal(validateStoryboard(quickTip).valid, true);
  assert.ok(quickTip.scenes.length >= 1 && quickTip.scenes.length <= 4, `quick-tip must have <= 4 scenes (got ${quickTip.scenes.length})`);

  const styled = generateStoryboardFromRepo(ROOT_DIR, { template: 'launch-reel', style: 'retro-crt' });
  assert.equal(validateStoryboard(styled).valid, true);
  assert.equal(styled.meta.style, 'retro-crt');
});

test('prepareAudioBundle writes valid stereo WAV with arcade-136 BGM + SFX and returns metadata', async () => {
  const tools = checkAudioTools();
  assert.ok('ffmpeg' in tools && 'edgeTts' in tools);

  const plan = normalizeStoryboard({
    meta: { title: 'Audio Bundle Smoke', bgm: 'arcade-136' },
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 2.0, sfx: ['pop', { time: 0.9, type: 'sparkle', gain: 0.8 }], voiceover: 'Hello' },
      { id: 'b', type: 'cta-finale', duration: 2.0, transition: 'flash-drop', sfx: ['ding'] },
    ],
  });

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-bundle-test-'));
  try {
    const bundle = await prepareAudioBundle(plan, {
      outDir: tmpDir,
      enableVo: false,
      reflowTimeline,
      sampleRate: 22050,
    });

    assert.equal(bundle.bpm, 136);
    assert.equal(bundle.plan.totalDuration, 4.0);
    assert.equal(bundle.beatEnergy.length, Math.ceil(4.0 * 30));
    assert.equal(bundle.voSummary.enabled, false);
    assert.equal(bundle.voSummary.generated, 0);

    const wav = readWav(bundle.wavPath);
    assert.equal(wav.channels, 2);
    assert.equal(wav.sampleRate, 22050);
    assert.ok(Math.abs(wav.duration - 4.0) < 0.02);
    assert.ok(rmsOf(wav.samples) > 0.05);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
