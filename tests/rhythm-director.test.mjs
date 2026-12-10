import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  VALID_PACES,
  BGM_DEFAULT_BPM,
  PACE_PROFILES,
  validateStoryboard,
  normalizeStoryboard,
  reflowTimeline,
} from '../src/schema.mjs';
import {
  computeMontageSchedule,
  pickMontageSlice,
  snapDurationToBeat,
} from '../src/web/rhythm.mjs';
import { synthesizeTrack } from '../src/audio/synth.mjs';
import { prepareAudioBundle } from '../src/audio/voiceover.mjs';
import { renderScene } from '../src/web/scenes.mjs';

test('rhythm director schema validates meta.bpm, meta.pace, meta.cutOnBeat, meta.beatOffset, scene.beats, and montage cards[].beats|weight', () => {
  assert.deepEqual([...VALID_PACES], ['calm', 'standard', 'rush']);
  assert.equal(BGM_DEFAULT_BPM['pop-128'], 128);
  assert.equal(BGM_DEFAULT_BPM['cyber-120'], 120);
  assert.equal(BGM_DEFAULT_BPM['lofi-88'], 88);
  assert.equal(BGM_DEFAULT_BPM['arcade-136'], 136);
  assert.equal(BGM_DEFAULT_BPM.none, 112.5);
  assert.equal(PACE_PROFILES.calm.snapBeats, 2);
  assert.equal(PACE_PROFILES.standard.snapBeats, 1);
  assert.equal(PACE_PROFILES.rush.snapBeats, 0.5);

  const ok = validateStoryboard({
    meta: { bpm: 120, pace: 'rush', cutOnBeat: true, beatOffset: 0.25, bgm: 'cyber-120' },
    scenes: [
      { id: 's1', type: 'hook-burst', beats: 4 },
      {
        id: 's2',
        type: 'montage',
        props: {
          cards: [
            { title: 'FAST', beats: 1 },
            { title: 'MED', beats: 2 },
            { title: 'HOLD', weight: 4 },
          ],
        },
      },
    ],
  });
  assert.equal(ok.valid, true, `unexpected errors: ${ok.errors.join('; ')}`);

  for (const [label, sb, expectedSubstr] of [
    ['bpm too low', { meta: { bpm: 10 }, scenes: [{ type: 'hook-burst' }] }, 'meta.bpm'],
    ['bpm too high', { meta: { bpm: 400 }, scenes: [{ type: 'hook-burst' }] }, 'meta.bpm'],
    ['invalid pace', { meta: { pace: 'turbo' }, scenes: [{ type: 'hook-burst' }] }, 'meta.pace'],
    ['non-boolean cutOnBeat', { meta: { cutOnBeat: 'yes' }, scenes: [{ type: 'hook-burst' }] }, 'meta.cutOnBeat'],
    ['negative beatOffset', { meta: { beatOffset: -0.1 }, scenes: [{ type: 'hook-burst' }] }, 'meta.beatOffset'],
    ['non-positive scene.beats', { scenes: [{ type: 'hook-burst', beats: 0 }] }, 'scenes[0].beats'],
    ['non-positive card.beats', { scenes: [{ type: 'montage', props: { cards: [{ title: 'A', beats: -1 }] } }] }, 'cards[0].beats'],
    ['non-positive card.weight', { scenes: [{ type: 'montage', props: { cards: [{ title: 'A', weight: 0 }] } }] }, 'cards[0].weight'],
  ]) {
    const res = validateStoryboard(sb);
    assert.equal(res.valid, false, `expected ${label} to fail validation`);
    assert.ok(
      res.errors.some((e) => e.includes(expectedSubstr)),
      `expected ${label} error mentioning "${expectedSubstr}", got: ${res.errors.join('; ')}`,
    );
  }
});

test('cutOnBeat defaults to false for legacy storyboards and activates only when cutOnBeat, pace, or scene.beats is specified', () => {
  const legacy = normalizeStoryboard({
    meta: { bgm: 'cyber-120' },
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 2.3 },
      { id: 'b', type: 'cta-finale' },
    ],
  });
  assert.equal(legacy.meta.bpm, 120);
  assert.equal(legacy.meta.cutOnBeat, false);
  assert.equal(legacy.scenes[0].duration, 2.3);
  assert.equal(legacy.scenes[1].duration, 3.5);
  assert.deepEqual(legacy.cuts, [2.3]);

  // Explicit cutOnBeat: true snaps to 1 beat (0.5s at 120 BPM) and gives default 6 beats (3.0s)
  const snapped = normalizeStoryboard({
    meta: { bgm: 'cyber-120', cutOnBeat: true },
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 2.3 },
      { id: 'b', type: 'cta-finale' },
    ],
  });
  assert.equal(snapped.meta.cutOnBeat, true);
  assert.equal(snapped.scenes[0].duration, 2.5);
  assert.equal(snapped.scenes[1].duration, 3.0);
  assert.deepEqual(snapped.cuts, [2.5]);

  // Explicit pace activates beat snapping with calm (2 beats = 1.0s, default 8 beats = 4.0s)
  const calm = normalizeStoryboard({
    meta: { bpm: 120, pace: 'calm' },
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 2.3 },
      { id: 'b', type: 'cta-finale' },
    ],
  });
  assert.equal(calm.meta.cutOnBeat, true);
  assert.equal(calm.scenes[0].duration, 2.0);
  assert.equal(calm.scenes[1].duration, 4.0);

  // Rush snaps to 0.5 beats (0.25s at 120 BPM), default 4 beats (2.0s)
  const rush = normalizeStoryboard({
    meta: { bpm: 120, pace: 'rush' },
    scenes: [
      { id: 'a', type: 'hook-burst', duration: 1.18 },
      { id: 'b', type: 'cta-finale' },
    ],
  });
  assert.equal(rush.scenes[0].duration, 1.25);
  assert.equal(rush.scenes[1].duration, 2.0);

  // Explicit cutOnBeat: false overrides pace auto-snapping for handwritten durations
  const paceNoSnap = normalizeStoryboard({
    meta: { bpm: 120, pace: 'rush', cutOnBeat: false },
    scenes: [{ id: 'a', type: 'hook-burst', duration: 2.37 }],
  });
  assert.equal(paceNoSnap.meta.cutOnBeat, false);
  assert.equal(paceNoSnap.scenes[0].duration, 2.37);
});

test('scene.beats, montage cards[].beats auto-sum, and beatOffset align cuts cleanly', () => {
  const plan = normalizeStoryboard({
    meta: { bpm: 120, cutOnBeat: true, beatOffset: 0.25 },
    scenes: [
      { id: 's1', type: 'hook-burst', duration: 2.2 }, // snaps to 0.25 + 4*0.5 = 2.25
      { id: 's2', type: 'bento-cards', beats: 3, duration: 99 }, // scene.beats wins -> 1.5s
      {
        id: 's3',
        type: 'montage',
        props: {
          cards: [
            { title: 'A', beats: 1 },
            { title: 'B', beats: 1 },
            { title: 'C', beats: 4 },
          ],
        },
      }, // auto-sums to 6 beats -> 3.0s
    ],
  });

  assert.equal(plan.scenes[0].duration, 2.25);
  assert.equal(plan.scenes[1].duration, 1.5);
  assert.equal(plan.scenes[1].beats, 3);
  assert.equal(plan.scenes[2].duration, 3.0);
  assert.deepEqual(plan.cuts, [2.25, 3.75]);
  assert.equal(plan.totalDuration, 6.75);
  assert.equal(snapDurationToBeat(0.05, { bpm: 120, pace: 'standard' }), 0.5);
});

test('reflowTimeline snaps VO-stretched scenes upward to beat grid when beat-locked, never clipping VO', () => {
  // 120 BPM standard: 1 beat = 0.5s
  const plan = normalizeStoryboard({
    meta: { bpm: 120, pace: 'standard', cutOnBeat: true },
    scenes: [
      { id: 's1', type: 'hook-burst', beats: 4 }, // 2.0s
      { id: 's2', type: 'bento-cards', beats: 6 }, // 3.0s
      { id: 's3', type: 'cta-finale', beats: 4 }, // 2.0s
    ],
  });

  // s1 VO = 2.15s -> required = 2.60s -> ceil to 0.5s beat = 3.0s
  // s2 VO = 2.20s -> required = 2.65s <= 3.0s -> keeps 3.0s
  // s3 VO = 1.60s -> required = 2.05s -> ceil to 0.5s beat = 2.5s
  const reflowed = reflowTimeline(plan, { s1: 2.15, s2: 2.2, s3: 1.6 });
  assert.equal(reflowed.scenes[0].duration, 3.0);
  assert.equal(reflowed.scenes[1].duration, 3.0);
  assert.equal(reflowed.scenes[2].duration, 2.5);
  assert.deepEqual(reflowed.cuts, [3.0, 6.0]);
  for (const sc of reflowed.scenes) {
    assert.ok(sc.duration >= sc.voDuration + 0.45 - 1e-9, `${sc.id} clipped voiceover`);
  }

  // Also test scene.beats alone (cutOnBeat: false) still snaps upward on beat for that scene
  const mixed = normalizeStoryboard({
    meta: { bpm: 120 },
    scenes: [
      { id: 'beatScene', type: 'hook-burst', beats: 4 }, // 2.0s
      { id: 'freeScene', type: 'cta-finale', duration: 2.0 },
    ],
  });
  const reflowedMixed = reflowTimeline(mixed, { beatScene: 1.7, freeScene: 1.7 });
  // required = 2.15 -> beatScene snaps ceil to 2.5 (0.5s beat), freeScene snaps ceil to 2.25 (0.25s legacy step)
  assert.equal(reflowedMixed.scenes[0].duration, 2.5);
  assert.equal(reflowedMixed.scenes[1].duration, 2.25);
});

test('synthesizeTrack and prepareAudioBundle honor custom meta.bpm in BGM synthesis', async () => {
  const sr = 22050;
  const slow = synthesizeTrack({ duration: 3.0, style: 'pop-128', bpm: 90, sampleRate: sr });
  const fast = synthesizeTrack({ duration: 3.0, style: 'pop-128', bpm: 150, sampleRate: sr });
  assert.equal(slow.bpm, 90);
  assert.equal(fast.bpm, 150);

  let diffSq = 0;
  for (let i = 0; i < slow.samples.length; i += 8) {
    const d = slow.samples[i] - fast.samples[i];
    diffSq += d * d;
  }
  const diffRms = Math.sqrt(diffSq / (slow.samples.length / 8));
  assert.ok(diffRms > 0.05, `expected audible tempo difference between 90 and 150 BPM (diffRms=${diffRms})`);

  // bgm: 'none' defaults to silent visual beat clock 112.5 BPM; bpm: 0 disables silent clock; explicit bpm passes through
  assert.equal(synthesizeTrack({ duration: 1.0, style: 'none', sampleRate: sr }).bpm, 112.5);
  assert.equal(synthesizeTrack({ duration: 1.0, style: 'none', bpm: 0, sampleRate: sr }).bpm, 0);
  assert.equal(synthesizeTrack({ duration: 1.0, style: 'none', bpm: 108, sampleRate: sr }).bpm, 108);

  const plan = normalizeStoryboard({
    meta: { bgm: 'cyber-120', bpm: 100, cutOnBeat: true },
    scenes: [
      { id: 'a', type: 'hook-burst', beats: 4 }, // 2.4s at 100 BPM
      { id: 'b', type: 'cta-finale', beats: 4 }, // 2.4s at 100 BPM
    ],
  });
  assert.equal(plan.scenes[0].duration, 2.4);
  assert.equal(plan.totalDuration, 4.8);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-rhythm-audio-'));
  try {
    const bundle = await prepareAudioBundle(plan, { outDir: tmpDir, enableVo: false, reflowTimeline, sampleRate: sr });
    assert.equal(bundle.bpm, 100);
    assert.equal(bundle.plan.totalDuration, 4.8);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('computeMontageSchedule and renderScene montage honor cards[].beats, cards[].weight, VO scaling, and pace breathing density', () => {
  // 1. Explicit weights [0.6, 1.0, 1.6] over 3.2s -> exact 0.6s, 1.0s, 1.6s
  const weightedCards = [
    { title: 'QUICK-HIT', weight: 0.6, kind: 'poster' },
    { title: 'BUILD-UP', weight: 1.0, kind: 'neon' },
    { title: 'BIG-HOLD', weight: 1.6, kind: 'film' },
  ];
  const sched = computeMontageSchedule(weightedCards, 3.2);
  assert.equal(sched.length, 3);
  assert.equal(sched[0].start, 0);
  assert.equal(sched[0].end, 0.6);
  assert.equal(sched[1].start, 0.6);
  assert.equal(sched[1].end, 1.6);
  assert.equal(sched[2].start, 1.6);
  assert.equal(sched[2].end, 3.2);

  assert.equal(pickMontageSlice(sched, 0.2).index, 0);
  assert.equal(pickMontageSlice(sched, 0.65).index, 1);
  assert.equal(pickMontageSlice(sched, 1.65).index, 2);

  // 2. Proportional scaling when VO stretches 3.2s -> 6.4s
  const stretched = computeMontageSchedule(weightedCards, 6.4);
  assert.equal(stretched[0].duration, 1.2);
  assert.equal(stretched[1].duration, 2.0);
  assert.equal(stretched[2].duration, 3.2);

  // 3. Pace-driven breathing density when cards omit beats/weight
  const plainCards = [{ title: 'C1' }, { title: 'C2' }, { title: 'C3' }];
  const legacySched = computeMontageSchedule(plainCards, 3.0);
  assert.equal(legacySched[0].duration, 1.0);
  assert.equal(legacySched[1].duration, 1.0);
  assert.equal(legacySched[2].duration, 1.0);

  const pacedSched = computeMontageSchedule(plainCards, 3.2, { pace: 'standard' });
  assert.ok(pacedSched[0].duration < pacedSched[1].duration && pacedSched[1].duration < pacedSched[2].duration);
  assert.equal(pacedSched[0].duration, 0.6);
  assert.equal(pacedSched[1].duration, 1.0);
  assert.equal(pacedSched[2].duration, 1.6);

  // 4. renderScene produces deterministic card selection matching weighted slices
  const scene = { id: 'm1', type: 'montage', duration: 3.2, props: { cards: weightedCards } };
  const htmlA = renderScene({ scene, lt: 0.3, duration: 3.2, width: 1080, height: 2060, theme: 'cyber-neon' });
  const htmlB = renderScene({ scene, lt: 1.0, duration: 3.2, width: 1080, height: 2060, theme: 'cyber-neon' });
  const htmlC = renderScene({ scene, lt: 2.2, duration: 3.2, width: 1080, height: 2060, theme: 'cyber-neon' });
  const htmlC2 = renderScene({ scene, lt: 2.2, duration: 3.2, width: 1080, height: 2060, theme: 'cyber-neon' });
  assert.ok(htmlA.includes('QUICK-HIT') && !htmlA.includes('BIG-HOLD'));
  assert.ok(htmlB.includes('BUILD-UP') && !htmlB.includes('QUICK-HIT'));
  assert.ok(htmlC.includes('BIG-HOLD') && !htmlC.includes('BUILD-UP'));
  assert.equal(htmlC, htmlC2);
});
