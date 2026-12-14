import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  parseSubtitles, formatSrt, splitWords, estimateCues, estimateSpeechDuration,
  duckEnvelope, measureIntegratedLufs, buildAudioTimeline,
} from '../src/v2/audio-timeline.mjs';
import { activeCue, activeWord, wordProgress } from '../src/v2/sdk/rhythm.mjs';
import { readWav, writeWav, writeStereoWav } from '../src/audio/synth.mjs';
import { getTtsCacheKey } from '../src/audio/voiceover.mjs';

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

test('clean default mix has zero tanh coloration below 0.98 and soft-clips above 0.98', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-clean-'));
  try {
    const sr = 16000;
    const amp = 0.25;
    const wav = toneWav(dir, 'sine.wav', 0.5, amp, 440, sr);
    const tl = await buildAudioTimeline({
      audio: { tracks: [{ type: 'file', src: wav, start: 0, gain: 1 }] },
      meta: { duration: 0.5 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    // Expect peak to equal amp (within 16-bit PCM quantization ~1/32768), NOT tanh(0.25*1.05)*0.95 (~0.244)
    let peak = 0;
    for (let i = 0; i < tl.samples.length; i++) peak = Math.max(peak, Math.abs(tl.samples[i]));
    assert.ok(Math.abs(peak - amp) < 1e-3, `expected uncolored peak ~${amp}, got ${peak}`);
    assert.equal(tl.stats.clippedSamples, 0);
    assert.ok(Math.abs(tl.stats.preLimiterPeak - amp) < 1e-3);

    // Hot signal (> 1.0) gets transparently soft-clipped strictly below 1.0 while recording preLimiterPeak
    const hot = await buildAudioTimeline({
      audio: { tracks: [{ type: 'file', src: wav, start: 0, gain: 6 }] }, // peak ~1.5
      meta: { duration: 0.5 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    let hotPeak = 0;
    for (let i = 0; i < hot.samples.length; i++) hotPeak = Math.max(hotPeak, Math.abs(hot.samples[i]));
    assert.ok(hot.stats.preLimiterPeak > 1.4, `expected preLimiterPeak > 1.4, got ${hot.stats.preLimiterPeak}`);
    assert.ok(hotPeak > 0.98 && hotPeak < 1.0, `expected soft-clipped peak in (0.98, 1.0), got ${hotPeak}`);
    assert.ok(hot.stats.clippedSamples > 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('audio.master supports gainDb, targetLufs, and truePeakDb ceiling', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-master-'));
  try {
    const sr = 44100;
    const wav = toneWav(dir, 'tone.wav', 1.0, 0.1, 1000, sr);

    // 1) gainDb: +6 dB roughly doubles amplitude (~0.2)
    const gained = await buildAudioTimeline({
      audio: {
        tracks: [{ type: 'file', src: wav, start: 0, gain: 1 }],
        master: { gainDb: 6 },
      },
      meta: { duration: 1.0 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    let gainedPeak = 0;
    for (let i = 0; i < gained.samples.length; i++) gainedPeak = Math.max(gainedPeak, Math.abs(gained.samples[i]));
    const expectedGain = 0.1 * Math.pow(10, 6 / 20);
    assert.ok(Math.abs(gainedPeak - expectedGain) < 2e-3, `expected peak ~${expectedGain}, got ${gainedPeak}`);

    // 2) targetLufs: normalize quiet 1 kHz tone to -16 LUFS
    const norm = await buildAudioTimeline({
      audio: {
        tracks: [{ type: 'file', src: wav, start: 0, gain: 1 }],
        master: { targetLufs: -16, truePeakDb: -1.5 },
      },
      meta: { duration: 1.0 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    const measured = measureIntegratedLufs(norm.samples, sr, 2);
    assert.ok(Math.abs(measured - (-16)) < 0.35, `expected LUFS ~ -16, got ${measured}`);
    assert.ok(Math.abs(norm.stats.lufs - measured) < 1e-6);

    // 3) truePeakDb ceiling: pushing +24 dB must stay strictly below -3 dBFS
    const limited = await buildAudioTimeline({
      audio: {
        tracks: [{ type: 'file', src: wav, start: 0, gain: 1 }],
        master: { gainDb: 24, truePeakDb: -3 },
      },
      meta: { duration: 1.0 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    const ceiling = Math.pow(10, -3 / 20);
    let limPeak = 0;
    for (let i = 0; i < limited.samples.length; i++) limPeak = Math.max(limPeak, Math.abs(limited.samples[i]));
    assert.ok(limPeak <= ceiling + 1e-6, `expected peak <= ${ceiling}, got ${limPeak}`);
    assert.ok(limited.stats.peakDbfs <= -3 + 0.05);
    assert.ok(limited.stats.preLimiterPeak > ceiling);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('silenceWindows exact digital zeroing applies AFTER mastering', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-sil-'));
  try {
    const sr = 16000;
    const wav = toneWav(dir, 'full.wav', 2.0, 0.3, 440, sr);
    const tl = await buildAudioTimeline({
      audio: {
        tracks: [{ type: 'file', src: wav, start: 0, gain: 1 }],
        master: { targetLufs: -14, truePeakDb: -1.5 },
        silenceWindows: [[0.5, 1.2]],
      },
      meta: { duration: 2.0 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    // Every single sample inside [0.5, 1.2] must be exact 0.0
    const f0 = Math.floor(0.5 * sr);
    const f1 = Math.ceil(1.2 * sr);
    for (let f = f0; f < f1; f++) {
      assert.equal(tl.samples[f * 2], 0, `L sample at frame ${f} not zero`);
      assert.equal(tl.samples[f * 2 + 1], 0, `R sample at frame ${f} not zero`);
    }
    // Every audioLevel bin inside [0.5, 1.2] must be exact 0
    for (let b = Math.floor(0.5 * 30); b < Math.ceil(1.2 * 30); b++) {
      assert.equal(tl.audioLevel[b], 0, `audioLevel[${b}] not zero`);
    }
    // Outside silence window must still be mastered & audible
    assert.ok(rms(tl.samples, 0.1, 0.4, sr) > 0.05);
    assert.ok(rms(tl.samples, 1.4, 1.8, sr) > 0.05);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('O(N) duckEnvelope matches brute-force pairwise min across overlapping/unsorted windows', () => {
  const sr = 1000;
  const totalFrames = 4000;
  const duckDb = -12;
  const attack = 0.06;
  const release = 0.14;
  // Unsorted, overlapping, and closely-spaced windows whose attack/release ramps overlap
  const windows = [
    { start: 2.1, end: 2.5 },
    { start: 0.4, end: 1.0 },
    { start: 0.8, end: 1.2 },
    { start: 1.3, end: 1.6 },
    { start: 2.55, end: 2.8 },
  ];
  const fast = duckEnvelope(windows, totalFrames, sr, duckDb, attack, release);

  // Reference O(N*M) formula
  const duck = Math.pow(10, duckDb / 20);
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { const u = clamp(t); return u * u * (3 - 2 * u); };
  for (let f = 0; f < totalFrames; f++) {
    const t = f / sr;
    let g = 1;
    for (const w of windows) {
      if (t < w.start - attack || t > w.end + release) continue;
      let target = duck;
      if (t < w.start) target = lerp(1, duck, smooth((t - (w.start - attack)) / attack));
      else if (t > w.end) target = lerp(1, duck, smooth(1 - (t - w.end) / release));
      g = Math.min(g, target);
    }
    assert.ok(Math.abs(fast[f] - g) < 1e-6, `mismatch at frame ${f}: fast=${fast[f]} ref=${g}`);
  }
});

test('file track supports offset, fadeIn, fadeOut, and loop', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-fileopts-'));
  try {
    const sr = 16000;
    // Create a 1.0s file: first 0.5s silent, second 0.5s 0.4-amplitude tone
    const samples = new Float32Array(sr);
    for (let i = sr / 2; i < sr; i++) samples[i] = Math.sin((i / sr) * 440 * Math.PI * 2) * 0.4;
    const halfWav = path.join(dir, 'half.wav');
    writeWav(halfWav, samples, 1, sr);

    // offset: 0.5 -> skips the silent half so audio plays immediately at t=0
    const offTl = await buildAudioTimeline({
      audio: { tracks: [{ type: 'file', src: halfWav, start: 0, offset: 0.5, fadeIn: 0.1, fadeOut: 0.1 }] },
      meta: { duration: 0.5 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    assert.equal(offTl.samples[0], 0); // fadeIn starts at 0
    assert.ok(rms(offTl.samples, 0.0, 0.03, sr) < rms(offTl.samples, 0.2, 0.3, sr) * 0.5, 'fadeIn should ramp up');
    assert.ok(rms(offTl.samples, 0.47, 0.5, sr) < rms(offTl.samples, 0.2, 0.3, sr) * 0.5, 'fadeOut should ramp down');

    // loop: true -> 0.25s clip loops across full 1.0s timeline
    const shortWav = toneWav(dir, 'short.wav', 0.25, 0.3, 440, sr);
    const loopTl = await buildAudioTimeline({
      audio: { tracks: [{ type: 'file', src: shortWav, start: 0, loop: true }] },
      meta: { duration: 1.0 }, tools: silentTools, sampleRate: sr, tmpDir: dir,
    });
    assert.ok(rms(loopTl.samples, 0.05, 0.2, sr) > 0.15);
    assert.ok(rms(loopTl.samples, 0.8, 0.95, sr) > 0.15, 'looped track should stay audible at 0.8-0.95s');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('parseSubtitles keeps numeric-only caption lines and strips VTT inline tags', () => {
  const srtNumeric = `1
00:00:00,000 --> 00:00:01,000
2026

2
00:00:01,000 --> 00:00:02,000
42
`;
  const parsedSrt = parseSubtitles(srtNumeric);
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[0].text, '2026');
  assert.equal(parsedSrt[1].text, '42');

  const vttTagged = `WEBVTT

NOTE this is a comment
00:00:99.000 --> 00:01:00.000

00:00:00.000 --> 00:00:01.500
<c>Hello</c> <00:00:00.500><b>world</b> <c.highlight>2026</c>
`;
  const parsedVtt = parseSubtitles(vttTagged);
  assert.equal(parsedVtt.length, 1);
  assert.equal(parsedVtt[0].text, 'Hello world 2026');
});

test('formatSrt produces valid SRT timestamps and round-trips through parseSubtitles', () => {
  const cues = [
    { start: 0, end: 1.25, text: 'First line' },
    { start: 3661.5, end: 3663.005, text: 'Over one hour' },
  ];
  const srt = formatSrt(cues);
  assert.ok(srt.includes('1\n00:00:00,000 --> 00:00:01,250\nFirst line'));
  assert.ok(srt.includes('2\n01:01:01,500 --> 01:01:03,005\nOver one hour'));
  const round = parseSubtitles(srt);
  assert.equal(round.length, 2);
  assert.equal(round[0].text, 'First line');
  assert.ok(Math.abs(round[1].start - 3661.5) < 1e-3);
  assert.ok(Math.abs(round[1].end - 3663.005) < 1e-3);
});

test('TTS disk cache hit avoids edge-tts and degradation emits structured warning', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-ttscache-'));
  try {
    const sr = 16000;
    const text = 'Cached voice line';
    const voice = 'zh-CN-XiaoxiaoNeural';
    const rate = '+0%';
    const key = getTtsCacheKey({ text, voice, rate, wordsInCue: 1 });
    // Pre-populate cache with a deterministic WAV + VTT
    const cachedWavPath = path.join(dir, `${key}-${sr}.wav`);
    const cachedVttPath = path.join(dir, `${key}.vtt`);
    toneWav(dir, `${key}-${sr}.wav`, 0.4, 0.25, 320, sr);
    fs.writeFileSync(cachedVttPath, 'WEBVTT\n\n00:00:00.000 --> 00:00:00.400\nCached voice line\n', 'utf8');
    assert.ok(fs.existsSync(cachedWavPath));

    // Even with silentTools (no edge-tts), cached line hits disk cache and produces real audio!
    const tl = await buildAudioTimeline({
      audio: {
        tracks: [
          { type: 'voiceover', text, voice, rate, start: 0 },
          { type: 'voiceover', text: 'Uncached line', voice, rate, start: 0.5 },
        ],
      },
      meta: { duration: 'auto' },
      tools: silentTools,
      sampleRate: sr,
      cacheDir: dir,
    });
    assert.ok(rms(tl.samples, 0.05, 0.35, sr) > 0.1, 'cached TTS track should have audio');
    assert.equal(tl.warnings.length, 1);
    assert.equal(tl.warnings[0].code, 'AUDIO_SILENT_DEGRADED');
    assert.equal(tl.warnings[0].trackIndex, 1);
    assert.equal(tl.warnings[0].text, 'Uncached line');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('buildAudioTimeline cleans up scratchDir with zero leaked codepop-v2-audio-* dirs', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-leakcheck-'));
  try {
    const wav = toneWav(parent, 'clip.wav', 0.25, 0.2, 440, 16000);
    const tl = await buildAudioTimeline({
      audio: { tracks: [{ type: 'file', src: wav, start: 0 }] },
      meta: { duration: 0.25 },
      tools: silentTools,
      sampleRate: 16000,
      tmpDir: parent,
    });
    assert.equal(typeof tl.cleanup, 'function');
    tl.cleanup();
    const leaked = fs.readdirSync(parent).filter((name) => name.startsWith('codepop-v2-audio-'));
    assert.deepEqual(leaked, []);
  } finally { fs.rmSync(parent, { recursive: true, force: true }); }
});

test('streaming writeStereoWav round-trips > 64KB buffer accurately', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-wavstream-'));
  try {
    const sr = 44100;
    const frames = 50000; // 100,000 samples = 200 KB (> 3 x 64 KB chunks)
    const stereo = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i++) {
      stereo[i * 2] = Math.sin(i * 0.03) * 0.5;
      stereo[i * 2 + 1] = Math.cos(i * 0.05) * 0.4;
    }
    const fp = path.join(dir, 'big.wav');
    writeStereoWav(fp, stereo, sr);
    const back = readWav(fp);
    assert.equal(back.channels, 2);
    assert.equal(back.sampleRate, sr);
    assert.equal(back.samples.length, stereo.length);
    for (let i = 0; i < stereo.length; i += 997) {
      assert.ok(Math.abs(back.samples[i] - stereo[i]) < 1e-4);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
