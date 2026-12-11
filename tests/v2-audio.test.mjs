import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  parseSubtitles, splitWords, estimateCues, estimateSpeechDuration,
  duckEnvelope, buildAudioTimeline,
} from '../src/v2/audio-timeline.mjs';
import { activeCue, activeWord, wordProgress } from '../src/v2/sdk/rhythm.mjs';
import { writeWav } from '../src/audio/synth.mjs';

const VTT = `WEBVTT

00:00:00.000 --> 00:00:01.200
你好 世界

00:00:01.200 --> 00:00:02.400
第二 句
`;
const SRT = `1
00:00:00,000 --> 00:00:01,000
hello world

2
00:00:01,000 --> 00:00:02,000
second line
`;

const silentTools = { ffmpeg: null, edgeTts: null };

function toneWav(dir, name, sec = 0.5, amp = 0.2, freq = 440, sr = 44100) {
  const n = Math.floor(sec * sr);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = Math.sin((i / sr) * freq * Math.PI * 2) * amp;
  const fp = path.join(dir, name);
  writeWav(fp, s, 1, sr);
  return fp;
}
function rms(samples, from, to, sr) {
  const a = Math.floor(from * sr), b = Math.min(samples.length / 2, Math.floor(to * sr));
  let sum = 0, n = 0;
  for (let i = a; i < b; i++) { const v = (samples[i * 2] + samples[i * 2 + 1]) * 0.5; sum += v * v; n++; }
  return n ? Math.sqrt(sum / n) : 0;
}

test('parseSubtitles handles VTT and SRT with word-level timings', () => {
  const v = parseSubtitles(VTT);
  assert.equal(v.length, 2);
  assert.equal(v[0].start, 0); assert.ok(Math.abs(v[0].end - 1.2) < 1e-9);
  assert.equal(v[0].text, '你好 世界');
  assert.equal(v[0].words.length, 4);
  const s = parseSubtitles(SRT);
  assert.equal(s.length, 2);
  assert.equal(s[0].text, 'hello world');
  assert.deepEqual(s[0].words.map((w) => w.text), ['hello', 'world']);
  assert.ok(s[1].start >= 1);
});

test('activeCue / activeWord / wordProgress locate the right span', () => {
  const cues = parseSubtitles(SRT);
  assert.equal(activeCue(cues, 0.5), cues[0]);
  assert.equal(activeCue(cues, 1.5), cues[1]);
  assert.equal(activeCue(cues, 5), null);
  assert.equal(activeWord(cues, 0.25).text, 'hello');
  assert.equal(activeWord(cues, 0.75).text, 'world');
  const wp = wordProgress(cues, 0.25);
  assert.ok(wp > 0 && wp < 1);
  assert.equal(wordProgress(cues, 5), 0);
});

test('splitWords separates CJK chars and latin words; estimateCues covers the span', () => {
  assert.deepEqual(splitWords('你好 world'), ['你', '好', 'world']);
  const est = estimateCues('你好世界', 2, 1);
  assert.equal(est.length, 1);
  assert.equal(est[0].start, 1); assert.equal(est[0].end, 3);
  assert.equal(est[0].words.length, 4);
  assert.ok(estimateSpeechDuration('你好世界') > 0.5);
});

test('duckEnvelope is 1 outside speech and ducked inside', () => {
  const sr = 1000;
  const env = duckEnvelope([{ start: 1, end: 2 }], 3000, sr, -10);
  assert.ok(Math.abs(env[0] - 1) < 1e-6);
  assert.ok(Math.abs(env[1500] - Math.pow(10, -10 / 20)) < 1e-3);
  assert.ok(Math.abs(env[2900] - 1) < 1e-6);
});

test('buildAudioTimeline degrades voiceover to silence + estimated cues (no edge-tts)', async () => {
  const tl = await buildAudioTimeline({
    audio: { tracks: [{ type: 'voiceover', text: '你好世界', start: 0 }] },
    meta: { duration: 'auto' }, tools: silentTools, tmpDir: os.tmpdir(),
  });
  assert.ok(tl.duration > 0.5);
  assert.ok(tl.cues.length >= 1);
  assert.equal(tl.cues[0].text, '你好世界');
  assert.ok(tl.cues[0].words.length === 4);
  // silent: mix is all zeros
  assert.ok(tl.samples.every((v) => v === 0));
  assert.ok(tl.audioLevel.every((v) => v === 0));
});

test('buildAudioTimeline places a local file track and derives auto duration', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-aud-'));
  try {
    const wav = toneWav(dir, 'music.wav', 0.5);
    const tl = await buildAudioTimeline({
      audio: { tracks: [{ type: 'file', src: wav, start: 1, gain: 1 }] },
      meta: { duration: 'auto' }, tools: silentTools, tmpDir: dir,
    });
    assert.ok(Math.abs(tl.duration - 1.65) < 0.05);
    assert.ok(rms(tl.samples, 0, 0.9, tl.sampleRate) < 1e-6);
    assert.ok(rms(tl.samples, 1.1, 1.4, tl.sampleRate) > 0.05);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('buildAudioTimeline synthesizes a built-in sfx track', async () => {
  const tl = await buildAudioTimeline({
    audio: { tracks: [{ type: 'sfx', sfx: 'tick', start: 0, duration: 0.5 }] },
    meta: { duration: 'auto' }, tools: silentTools, tmpDir: os.tmpdir(),
  });
  assert.ok(tl.samples.some((v) => Math.abs(v) > 1e-4));
  assert.ok(tl.audioLevel.some((v) => v > 0));
});

test('file track duckOnVoDb reduces level during voiceover', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-duck-'));
  try {
    const vo = toneWav(dir, 'vo.wav', 1.0, 0.2, 300);
    const music = toneWav(dir, 'music.wav', 2.0, 0.2, 440);
    // Both mixes contain the same voiceover; only the music gain differs (ducked vs not).
    const plain = await buildAudioTimeline({
      audio: { tracks: [
        { type: 'voiceover', src: vo, start: 0 },
        { type: 'file', src: music, start: 0, gain: 1 },
      ] },
      meta: { duration: 2 }, tools: silentTools, tmpDir: dir,
    });
    const ducked = await buildAudioTimeline({
      audio: { tracks: [
        { type: 'voiceover', src: vo, start: 0 },
        { type: 'file', src: music, start: 0, gain: 1, duckOnVoDb: -12 },
      ] },
      meta: { duration: 2 }, tools: silentTools, tmpDir: dir,
    });
    const a = rms(plain.samples, 0.3, 0.7, plain.sampleRate);
    const b = rms(ducked.samples, 0.3, 0.7, ducked.sampleRate);
    assert.ok(b < a * 0.9, `ducked ${b} should be below un-ducked ${a}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('numeric meta.duration overrides auto derivation', async () => {
  const tl = await buildAudioTimeline({
    audio: { tracks: [{ type: 'voiceover', text: '你好', start: 0 }] },
    meta: { duration: 5 }, tools: silentTools, tmpDir: os.tmpdir(),
  });
  assert.equal(tl.duration, 5);
  assert.equal(tl.samples.length, 5 * tl.sampleRate * 2);
});
