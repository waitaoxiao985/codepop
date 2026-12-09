import test from 'node:test';
import assert from 'node:assert/strict';

import {
  VALID_TEXT_MOTION_UNITS,
  VALID_TEXT_MOTION_PRESETS,
  validateStoryboard,
} from '../src/schema.mjs';
import {
  normalizeTextMotion,
  renderMotionText,
  renderScene,
} from '../src/web/scenes.mjs';

test('schema validates props.textMotion presets, objects, montage card textMotion, and rejects invalid configs', () => {
  assert.deepEqual([...VALID_TEXT_MOTION_UNITS], ['word', 'line', 'char']);
  assert.deepEqual([...VALID_TEXT_MOTION_PRESETS], ['word-cascade', 'line-mask']);

  const ok = validateStoryboard({
    scenes: [
      { id: 's1', type: 'hook-burst', props: { headline: 'Hello World', textMotion: 'word-cascade' } },
      { id: 's2', type: 'chapter-cover', props: { title: 'Line 1\nLine 2', textMotion: 'line-mask' } },
      {
        id: 's3',
        type: 'bento-cards',
        props: {
          title: 'Staggered Title',
          textMotion: { unit: 'word', stagger: 0.06, delay: 0.05, y: 24, scale: 0.94, rotate: 2, mask: false, maxTotal: 0.6 },
        },
      },
      {
        id: 's4',
        type: 'montage',
        props: {
          textMotion: { unit: 'line', mask: true, duration: 0.28 },
          cards: [{ title: 'A', textMotion: 'word-cascade' }, { title: 'B' }],
        },
      },
    ],
  });
  assert.equal(ok.valid, true, `unexpected errors: ${ok.errors.join('; ')}`);

  for (const [label, scene, expected] of [
    ['unknown preset', { type: 'hook-burst', props: { textMotion: 'bounce-wild' } }, 'textMotion'],
    ['non-object', { type: 'hook-burst', props: { textMotion: 123 } }, 'textMotion'],
    ['invalid unit', { type: 'hook-burst', props: { textMotion: { unit: 'paragraph' } } }, 'textMotion.unit'],
    ['non-boolean mask', { type: 'hook-burst', props: { textMotion: { mask: 'yes' } } }, 'textMotion.mask'],
    ['negative stagger', { type: 'hook-burst', props: { textMotion: { stagger: -0.1 } } }, 'textMotion.stagger'],
    ['zero duration', { type: 'hook-burst', props: { textMotion: { duration: 0 } } }, 'textMotion.duration'],
    ['zero scale', { type: 'hook-burst', props: { textMotion: { scale: 0 } } }, 'textMotion.scale'],
    ['bad card textMotion', { type: 'montage', props: { cards: [{ title: 'X', textMotion: { unit: 'bad' } }] } }, 'cards[0].textMotion.unit'],
  ]) {
    const res = validateStoryboard({ scenes: [scene] });
    assert.equal(res.valid, false, `expected ${label} to fail`);
    assert.ok(res.errors.some((e) => e.includes(expected)), `expected ${label} error mentioning ${expected}, got: ${res.errors.join('; ')}`);
  }
});

test('renderMotionText produces deterministic word-stagger and line-mask reveal frames with maxTotal cap', () => {
  assert.equal(normalizeTextMotion(null), null);
  assert.equal(normalizeTextMotion('line-mask').mask, true);
  assert.equal(normalizeTextMotion('line-mask').unit, 'line');
  assert.equal(normalizeTextMotion('word-cascade').mask, false);
  assert.equal(normalizeTextMotion('word-cascade').unit, 'word');
  // unit: 'line' defaults mask to true unless explicitly false
  assert.equal(normalizeTextMotion({ unit: 'line' }).mask, true);
  assert.equal(normalizeTextMotion({ unit: 'line', mask: false }).mask, false);

  // Word cascade progression across time
  const w0 = renderMotionText({ text: 'Fast Beat Locked', lt: 0.0, textMotion: 'word-cascade' });
  const wMid = renderMotionText({ text: 'Fast Beat Locked', lt: 0.16, textMotion: 'word-cascade' });
  const wDone = renderMotionText({ text: 'Fast Beat Locked', lt: 1.5, textMotion: 'word-cascade' });
  const wDone2 = renderMotionText({ text: 'Fast Beat Locked', lt: 1.5, textMotion: 'word-cascade' });
  assert.equal(wDone, wDone2, 'renderMotionText must be 100% deterministic');
  assert.notEqual(w0, wMid);
  assert.notEqual(wMid, wDone);
  assert.match(wMid, /data-tm-unit="word"/);
  assert.ok(!wMid.includes('NaN') && !wMid.includes('undefined'));

  // Line mask wipe clip-path inset progresses from 100% -> partial -> 0%
  const l0 = renderMotionText({ text: 'First Line\nSecond Line', lt: 0.0, textMotion: { unit: 'line', mask: true, delay: 0.06, stagger: 0.1, duration: 0.3 } });
  const lMid = renderMotionText({ text: 'First Line\nSecond Line', lt: 0.21, textMotion: { unit: 'line', mask: true, delay: 0.06, stagger: 0.1, duration: 0.3 } });
  const lEnd = renderMotionText({ text: 'First Line\nSecond Line', lt: 1.0, textMotion: { unit: 'line', mask: true, delay: 0.06, stagger: 0.1, duration: 0.3 } });
  assert.match(l0, /clip-path:inset\(0 100\.00% 0 0\)/);
  assert.match(lMid, /data-tm-mask="1"/);
  assert.notEqual(lMid, l0);
  assert.match(lEnd, /clip-path:inset\(0 0\.00% 0 0\)/);
  assert.ok(!lMid.includes('NaN') && !lEnd.includes('NaN'));

  // Long headline respects maxTotal so last token settles within maxTotal + duration
  const longText = 'One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve';
  const settled = renderMotionText({ text: longText, lt: 1.0, textMotion: { unit: 'word', mask: true, delay: 0, stagger: 0.2, duration: 0.3, maxTotal: 0.5 } });
  const insetMatches = [...settled.matchAll(/clip-path:inset\(0 ([0-9.]+)% 0 0\)/g)].map((m) => Number(m[1]));
  assert.equal(insetMatches.length, 12);
  assert.ok(insetMatches.every((v) => v === 0), `expected all tokens revealed by 1.0s under maxTotal=0.5, got ${insetMatches.join(',')}`);
});

test('props.textMotion integrates deterministically across hook-burst, bento-cards, chapter-cover, kinetic-quote, and montage', () => {
  const cases = [
    {
      name: 'hook-burst word-cascade',
      scene: { id: 'h', type: 'hook-burst', duration: 3, props: { headline: 'Ship **Fast** Now', textMotion: { unit: 'word', stagger: 0.05, y: 20, scale: 0.92, rotate: 2 } } },
      lt: 0.22,
      expectRe: /data-tm-unit="word"/,
    },
    {
      name: 'bento-cards header line-mask',
      scene: { id: 'b', type: 'bento-cards', duration: 3, props: { title: 'Editorial Header\nLine Two', textMotion: 'line-mask', cards: [{ title: 'A', desc: 'B' }] } },
      lt: 0.22,
      expectRe: /data-tm-unit="line" data-tm-mask="1"/,
    },
    {
      name: 'chapter-cover line-mask',
      scene: { id: 'c', type: 'chapter-cover', duration: 2, props: { chapter: '01', title: 'Architecture\nDeep Dive', textMotion: 'line-mask' } },
      lt: 0.25,
      expectRe: /data-tm-unit="line" data-tm-mask="1"/,
    },
    {
      name: 'kinetic-quote word-cascade',
      scene: { id: 'q', type: 'kinetic-quote', duration: 3, props: { phrases: ['Cut On Beat', 'Zero Dependencies'], textMotion: 'word-cascade' } },
      lt: 0.3,
      expectRe: /data-tm-unit="word"/,
    },
    {
      name: 'montage cardLt reset per card',
      scene: {
        id: 'm',
        type: 'montage',
        duration: 3.0,
        props: {
          textMotion: { unit: 'line', mask: true, delay: 0, duration: 0.3 },
          cards: [
            { title: 'CARD-ONE', beats: 2 },
            { title: 'CARD-TWO', beats: 4 },
          ],
        },
      },
      lt: 1.05, // 0.05s into CARD-TWO (starts at 1.0s) -> partially clipped
      expectRe: /CARD-TWO/,
    },
  ];

  for (const tc of cases) {
    const html1 = renderScene({ scene: tc.scene, lt: tc.lt, duration: tc.scene.duration, width: 1080, height: 1920, theme: 'studio-light', styleConfig: { style: 'keynote-aurora' } });
    const html2 = renderScene({ scene: tc.scene, lt: tc.lt, duration: tc.scene.duration, width: 1080, height: 1920, theme: 'studio-light', styleConfig: { style: 'keynote-aurora' } });
    assert.equal(html1, html2, `${tc.name} must be deterministic`);
    assert.match(html1, tc.expectRe, `${tc.name} missing expected markup`);
    assert.ok(!html1.includes('NaN') && !html1.includes('undefined'), `${tc.name} produced NaN/undefined`);
  }

  // Verify montage card 2 restarts its mask reveal at card start (lt=1.05 -> partial inset > 0 and < 100)
  const montageScene = cases[4].scene;
  const earlyCard2 = renderScene({ scene: montageScene, lt: 1.05, duration: 3.0, width: 1080, height: 1920, theme: 'cyber-neon' });
  const lateCard2 = renderScene({ scene: montageScene, lt: 1.6, duration: 3.0, width: 1080, height: 1920, theme: 'cyber-neon' });
  const earlyInset = Number(earlyCard2.match(/clip-path:inset\(0 ([0-9.]+)% 0 0\)/)?.[1]);
  const lateInset = Number(lateCard2.match(/clip-path:inset\(0 ([0-9.]+)% 0 0\)/)?.[1]);
  assert.ok(earlyInset > 10 && earlyInset < 95, `expected mid-wipe inset at cardLt=0.05s, got ${earlyInset}`);
  assert.equal(lateInset, 0, `expected fully revealed inset at cardLt=0.6s, got ${lateInset}`);
});
