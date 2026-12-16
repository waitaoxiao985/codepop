// CodePop v2 — Audio-First multi-track timeline.
// A film may export `audio = { tracks: [...], master?: { gainDb?, targetLufs?, truePeakDb? }, silenceWindows?: [[a,b], ...] }`.
// Tracks are placed at arbitrary times:
//   voiceover: { type:'voiceover', text, start?, voice?, rate?, pitch?, gain?, src?, wordsInCue?, noCache? }
//              -> edge-tts --write-subtitles (SHA-256 disk cached + 3x retry + 3-worker pool) yields word/sentence cues;
//                 degrades to silence + estimated cues + structured warning when edge-tts is unavailable.
//   file:      { type:'file', src, start?, end?, duration?, offset?, loop?, fadeIn?, fadeOut?, gain?, duckOnVoDb? }
//   sfx:       { type:'sfx', sfx?|src, start?, gain?, duration?, note?, key?, rotate? }
// `meta.duration: 'auto'` derives total length from the tracks. No fixed BPM / bgm bias.
// Mixing is linear float (transparent soft-clip only above 0.98 by default, or declarative `audio.master`);
// `silenceWindows` are exact-zeroed after mastering.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readWav, writeWav, computeBeatEnergy, renderSfxEventsInto, SFX_TYPES } from '../audio/synth.mjs';
import { checkAudioTools, synthesizeVoiceoverTrack } from '../audio/voiceover.mjs';
import { loadCuesFile } from './audio/cues-parser.mjs';

const execFileAsync = promisify(execFile);
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { const u = clamp(t); return u * u * (3 - 2 * u); };
const dbToGain = (db) => Math.pow(10, (Number(db) || 0) / 20);

function parseTs(s) {
  const parts = String(s).trim().replace(',', '.').split(':').map(Number);
  let sec = 0;
  for (const p of parts) sec = sec * 60 + (Number.isFinite(p) ? p : 0);
  return sec;
}

function stripVttTags(line) {
  return String(line || '')
    .replace(/<\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}>/g, '')
    .replace(/<\/?(?:c|b|i|u|v|ruby|rt|lang)(?:[.\s][^>]*)?>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split text into word tokens: CJK per character, latin per whitespace word. */
export function splitWords(text) {
  const m = String(text || '').match(/[一-鿿]|[A-Za-z0-9]+|[^\s一-鿿A-Za-z0-9]/g);
  return m ? m.filter((s) => s.trim().length > 0) : [];
}

function distributeWords(text, start, end) {
  const toks = splitWords(text);
  const n = toks.length || 1;
  const step = (end - start) / n;
  return toks.map((tok, i) => ({ start: start + i * step, end: start + (i + 1) * step, text: tok }));
}

/** Parse VTT or SRT into sentence cues, each with approximate word-level timings. */
export function parseSubtitles(text) {
  const lines = String(text || '').split(/\r?\n/);
  const cues = [];
  let pending = null;
  let inNote = false;

  const flush = () => {
    if (pending && pending.text) {
      pending.words = distributeWords(pending.text, pending.start, pending.end);
      cues.push(pending);
    }
    pending = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!pending) {
      if (inNote) {
        if (line === '') inNote = false;
        continue;
      }
      if (/^NOTE(?:\s|$)/i.test(line)) {
        inNote = true;
        continue;
      }
      if (line.includes('-->')) {
        const [a, b] = line.split('-->').map((s) => s.trim().split(/\s+/)[0]);
        pending = { start: parseTs(a), end: parseTs(b), text: '' };
      }
    } else if (line === '') {
      flush();
    } else if (/^\d+$/.test(line) && i + 1 < lines.length && lines[i + 1].includes('-->')) {
      // SRT sequence number directly preceding next cue timestamp (without blank separator).
      flush();
    } else if (line.includes('-->')) {
      flush();
      const [a, b] = line.split('-->').map((s) => s.trim().split(/\s+/)[0]);
      pending = { start: parseTs(a), end: parseTs(b), text: '' };
    } else if (!/^WEBVTT/i.test(line)) {
      const clean = stripVttTags(line);
      if (clean) pending.text += (pending.text ? ' ' : '') + clean;
    }
  }
  flush();
  return cues.filter((c) => c.end > c.start);
}

function formatSrtTs(sec) {
  const totalMs = Math.round(Math.max(0, Number(sec) || 0) * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/** Format timeline cues into standard SRT subtitle text. */
export function formatSrt(cues) {
  if (!Array.isArray(cues) || cues.length === 0) return '';
  const blocks = [];
  let idx = 1;
  for (const cue of cues) {
    if (!cue) continue;
    const start = Number(cue.start);
    const end = Number(cue.end);
    const text = String(cue.text || '').trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) continue;
    blocks.push(`${idx++}\n${formatSrtTs(start)} --> ${formatSrtTs(end)}\n${text}`);
  }
  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

/** Rough speech duration for graceful degradation (no edge-tts). */
export function estimateSpeechDuration(text) {
  const toks = splitWords(text);
  let sec = 0;
  for (const t of toks) sec += /[一-鿿]/.test(t) ? 0.22 : 0.32;
  return Math.max(0.5, sec);
}

/** Estimated word/sentence cues when no real TTS timestamps exist. */
export function estimateCues(text, duration, start = 0) {
  const end = start + Math.max(0.1, Number(duration) || 0.1);
  return [{ start, end, text: String(text || ''), words: distributeWords(text, start, end) }];
}

/** Decode any local audio file to Float32 samples (WAV direct; others via ffmpeg). */
export async function decodeAudioFile(filePath, { ffmpeg, sampleRate = 44100, tmpDir }) {
  const abs = path.resolve(filePath);
  const ext = path.extname(abs).toLowerCase();
  if (ext === '.wav') return readWav(abs);
  if (!ffmpeg) throw new Error(`ffmpeg required to decode ${ext} audio`);
  const hash = crypto.createHash('sha256').update(abs).digest('hex').slice(0, 10);
  const safeBase = path.basename(abs, ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'audio';
  const out = path.join(tmpDir, `decode-${hash}-${safeBase}-${Math.round(sampleRate)}.wav`);
  await execFileAsync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', abs, '-ar', String(sampleRate), '-ac', '2', '-c:a', 'pcm_s16le', out], { windowsHide: true, timeout: 60000 });
  return readWav(out);
}

/**
 * Smooth ducking multiplier envelope (1 outside speech, ducked during voiceover).
 * O(N + M log M) sorted-interval sweep-line; mathematically identical to pairwise min.
 */
export function duckEnvelope(voWindows, totalFrames, sr, duckDb, attack = 0.06, release = 0.14) {
  const env = new Float32Array(totalFrames).fill(1);
  const duck = dbToGain(duckDb);
  if (!Array.isArray(voWindows) || voWindows.length === 0 || duck >= 1 || totalFrames <= 0) return env;

  const sorted = [];
  for (const w of voWindows) {
    if (!w) continue;
    const start = Number(w.start);
    const end = Number(w.end);
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      sorted.push({ start, end });
    }
  }
  if (sorted.length === 0) return env;
  sorted.sort((a, b) => a.start - b.start || a.end - b.end);

  // Merge overlapping/touching core windows (preserves exact pointwise min of all ramps).
  const merged = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = sorted[i];
    if (cur.start <= prev.end) {
      if (cur.end > prev.end) prev.end = cur.end;
    } else {
      merged.push(cur);
    }
  }

  const mLen = merged.length;
  let k = 0;
  for (let f = 0; f < totalFrames; f++) {
    const t = f / sr;
    while (k < mLen && merged[k].end < t) k++;

    let g = 1;
    // Current or upcoming window (attack ramp or inside core).
    if (k < mLen) {
      const w = merged[k];
      if (t >= w.start) {
        env[f] = duck;
        continue;
      }
      if (attack > 0 && t >= w.start - attack) {
        const target = lerp(1, duck, smooth((t - (w.start - attack)) / attack));
        if (target < g) g = target;
      }
    }
    // Nearest previous window (release ramp).
    if (k > 0 && release > 0) {
      const prev = merged[k - 1];
      if (t <= prev.end + release) {
        const target = lerp(1, duck, smooth(1 - (t - prev.end) / release));
        if (target < g) g = target;
      }
    }
    env[f] = g;
  }
  return env;
}

/** Resample interleaved samples to stereo at dstRate (fast-path when srcRate === dstRate). */
function resampleStereo(samples, channels, srcRate, dstRate) {
  const ch = Math.max(1, channels);
  const srcFrames = Math.floor(samples.length / ch);
  if (srcFrames <= 0) return new Float32Array(0);

  if (srcRate === dstRate) {
    if (ch === 2) return samples.slice(0, srcFrames * 2);
    const out = new Float32Array(srcFrames * 2);
    if (ch === 1) {
      for (let i = 0; i < srcFrames; i++) {
        const v = samples[i];
        out[i * 2] = v;
        out[i * 2 + 1] = v;
      }
    } else {
      for (let i = 0; i < srcFrames; i++) {
        out[i * 2] = samples[i * ch];
        out[i * 2 + 1] = samples[i * ch + 1];
      }
    }
    return out;
  }

  const ratio = srcRate / dstRate;
  const dstFrames = Math.max(0, Math.floor(srcFrames / ratio));
  const out = new Float32Array(dstFrames * 2);
  for (let i = 0; i < dstFrames; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(srcFrames - 1, i0 + 1);
    const frac = pos - i0;
    const l0 = samples[i0 * ch] || 0;
    const r0 = ch > 1 ? (samples[i0 * ch + 1] || 0) : l0;
    const l1 = samples[i1 * ch] || 0;
    const r1 = ch > 1 ? (samples[i1 * ch + 1] || 0) : l1;
    out[i * 2] = lerp(l0, l1, frac);
    out[i * 2 + 1] = lerp(r0, r1, frac);
  }
  return out;
}

/**
 * Compute deterministic ITU-R BS.1770-4 K-weighted integrated loudness (LUFS) in pure JS.
 * Supports arbitrary sample rates via exact bilinear transform of the BS.1770 pre-filter & RLB filter.
 */
export function measureIntegratedLufs(samples, sampleRate = 44100, channels = 2) {
  const ch = Math.max(1, Math.floor(channels));
  const totalFrames = Math.floor((samples?.length || 0) / ch);
  if (totalFrames <= 0) return -Infinity;
  const sr = Math.max(8000, Math.floor(sampleRate));

  // Stage 1: ITU-R BS.1770 high-shelf pre-filter (head acoustic effect).
  const f1 = 1681.974450955533;
  const G1 = 3.999843853973347;
  const Q1 = 0.7071752369554196;
  const Vh = Math.pow(10, G1 / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  const K1 = Math.tan((Math.PI * f1) / sr);
  const a0_1 = 1 + K1 / Q1 + K1 * K1;
  const s1b0 = (Vh + (Vb * K1) / Q1 + K1 * K1) / a0_1;
  const s1b1 = (2 * (K1 * K1 - Vh)) / a0_1;
  const s1b2 = (Vh - (Vb * K1) / Q1 + K1 * K1) / a0_1;
  const s1a1 = (2 * (K1 * K1 - 1)) / a0_1;
  const s1a2 = (1 - K1 / Q1 + K1 * K1) / a0_1;

  // Stage 2: ITU-R BS.1770 RLB high-pass weighting filter.
  const f2 = 38.13547087602444;
  const Q2 = 0.5003270373238773;
  const K2 = Math.tan((Math.PI * f2) / sr);
  const a0_2 = 1 + K2 / Q2 + K2 * K2;
  const s2b0 = 1 / a0_2;
  const s2b1 = -2 / a0_2;
  const s2b2 = 1 / a0_2;
  const s2a1 = (2 * (K2 * K2 - 1)) / a0_2;
  const s2a2 = (1 - K2 / Q2 + K2 * K2) / a0_2;

  // Filter each channel (stereo L/R or mono) and accumulate squared energy per frame.
  const sqSum = new Float64Array(totalFrames);
  const numCh = Math.min(ch, 2);
  for (let c = 0; c < numCh; c++) {
    let x1_1 = 0, x2_1 = 0, y1_1 = 0, y2_1 = 0;
    let x1_2 = 0, x2_2 = 0, y1_2 = 0, y2_2 = 0;
    for (let i = 0; i < totalFrames; i++) {
      const x = samples[i * ch + c] || 0;
      const y1 = s1b0 * x + s1b1 * x1_1 + s1b2 * x2_1 - s1a1 * y1_1 - s1a2 * y2_1;
      x2_1 = x1_1; x1_1 = x; y2_1 = y1_1; y1_1 = y1;
      const y2 = s2b0 * y1 + s2b1 * x1_2 + s2b2 * x2_2 - s2a1 * y1_2 - s2a2 * y2_2;
      x2_2 = x1_2; x1_2 = y1; y2_2 = y1_2; y1_2 = y2;
      sqSum[i] += y2 * y2;
    }
  }

  // Prefix sum for O(1) 400ms block power queries (100ms hop).
  const prefix = new Float64Array(totalFrames + 1);
  for (let i = 0; i < totalFrames; i++) prefix[i + 1] = prefix[i] + sqSum[i];

  const blockFrames = Math.max(1, Math.round(0.4 * sr));
  const hopFrames = Math.max(1, Math.round(0.1 * sr));
  const blockPowers = [];
  if (totalFrames < blockFrames) {
    blockPowers.push(prefix[totalFrames] / totalFrames);
  } else {
    for (let start = 0; start + blockFrames <= totalFrames; start += hopFrames) {
      blockPowers.push((prefix[start + blockFrames] - prefix[start]) / blockFrames);
    }
  }

  // Absolute gate (-70 LUFS).
  const absGate = [];
  for (const z of blockPowers) {
    if (z > 0 && (-0.691 + 10 * Math.log10(z)) > -70) absGate.push(z);
  }
  if (absGate.length === 0) return -Infinity;

  let absMean = 0;
  for (const z of absGate) absMean += z;
  absMean /= absGate.length;
  const relThreshLufs = -0.691 + 10 * Math.log10(absMean) - 10;

  // Relative gate (-10 dB below absolute-gated mean).
  let relSum = 0;
  let relCount = 0;
  for (const z of absGate) {
    if (-0.691 + 10 * Math.log10(z) > relThreshLufs) {
      relSum += z;
      relCount++;
    }
  }
  if (relCount === 0 || relSum <= 0) return -Infinity;
  return -0.691 + 10 * Math.log10(relSum / relCount);
}

function applyMastering(mix, sampleRate, master) {
  const hasMaster = Boolean(master && typeof master === 'object');

  if (hasMaster) {
    if (master.targetLufs != null && Number.isFinite(Number(master.targetLufs))) {
      const currentLufs = measureIntegratedLufs(mix, sampleRate, 2);
      if (Number.isFinite(currentLufs)) {
        const deltaDb = clamp(Number(master.targetLufs) - currentLufs, -40, 40);
        const g = dbToGain(deltaDb);
        if (Math.abs(g - 1) > 1e-6) {
          for (let i = 0; i < mix.length; i++) mix[i] *= g;
        }
      }
    }
    if (master.gainDb != null && Number.isFinite(Number(master.gainDb))) {
      const g = dbToGain(Number(master.gainDb));
      if (Math.abs(g - 1) > 1e-6) {
        for (let i = 0; i < mix.length; i++) mix[i] *= g;
      }
    }
  }

  let preLimiterPeak = 0;
  for (let i = 0; i < mix.length; i++) {
    const a = Math.abs(mix[i]);
    if (a > preLimiterPeak) preLimiterPeak = a;
  }

  // Default: transparent soft-clip protection ONLY when |x| > 0.98 (linear untouched below, saturates < 1.0).
  // Declarative audio.master: true-peak soft-limiter ceiling (default -1.5 dBFS).
  const ceiling = hasMaster
    ? clamp(dbToGain(master.truePeakDb != null && Number.isFinite(Number(master.truePeakDb)) ? Number(master.truePeakDb) : -1.5), 0.01, 0.999)
    : 0.999;
  const knee = hasMaster ? ceiling * 0.96 : 0.98;
  const headroom = Math.max(1e-6, ceiling - knee);
  const clipThresh = hasMaster ? ceiling : 1.0;

  let clippedSamples = 0;
  if (preLimiterPeak > knee) {
    for (let i = 0; i < mix.length; i++) {
      const x = mix[i];
      const ax = Math.abs(x);
      if (ax > clipThresh) clippedSamples++;
      if (ax > knee) {
        mix[i] = (x < 0 ? -1 : 1) * (knee + headroom * Math.tanh((ax - knee) / headroom));
      }
    }
  }

  return { preLimiterPeak, clippedSamples };
}

/**
 * Resolve audio.tracks into a mixed stereo timeline + word/sentence cues + 30Hz level.
 * Returns { samples, channels:2, sampleRate, duration, cues, audioLevel, voWindows, trackCount,
 *           hasAudio, wavPath, warnings, stats, preLimiterPeak, peakDb, cleanup }.
 */
export async function buildAudioTimeline({
  audio, meta = {}, baseDir = process.cwd(), tools = null, sampleRate = 44100,
  tmpDir = null, outWavPath = null, noCache = false, cacheDir = undefined, retryDelays = undefined,
} = {}) {
  const tracks = Array.isArray(audio?.tracks) ? audio.tracks : [];
  const t0 = tools || checkAudioTools();
  const scratchParent = tmpDir || os.tmpdir();
  fs.mkdirSync(scratchParent, { recursive: true });
  const scratchDir = fs.mkdtempSync(path.join(scratchParent, 'codepop-v2-audio-'));
  const resolve = (p) => (path.isAbsolute(p) ? p : path.resolve(baseDir, p));
  const musicKey = String(audio?.musicKey || meta?.musicKey || 'F');

  const resolved = [];
  const builtInSfxEvents = [];
  const cues = [];
  const voWindows = [];
  const warnings = [];
  let autoEnd = 0;

  const pushCues = (list, offset) => {
    for (const c of list) {
      cues.push({
        start: c.start + offset, end: c.end + offset, text: c.text,
        words: (c.words || []).map((w) => ({ start: w.start + offset, end: w.end + offset, text: w.text })),
      });
    }
  };

  try {
    // 1) Process voiceover tracks concurrently with a 3-worker pool (deterministic index order).
    const voIndices = [];
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i]?.type === 'voiceover') voIndices.push(i);
    }
    const voResults = new Map();
    if (voIndices.length > 0) {
      let cursor = 0;
      const runVoWorker = async () => {
        while (cursor < voIndices.length) {
          const idx = voIndices[cursor++];
          const tr = tracks[idx] || {};
          let clip = null;
          let sub = '';
          let degradeReason = null;
          if (tr.src) {
            clip = await decodeAudioFile(resolve(tr.src), { ffmpeg: t0.ffmpeg, sampleRate, tmpDir: scratchDir });
          } else {
            try {
              const r = await synthesizeVoiceoverTrack({
                text: tr.text,
                slug: `vo-${idx}`,
                voice: tr.voice,
                rate: tr.rate,
                pitch: tr.pitch,
                outDir: scratchDir,
                tools: t0,
                sampleRate,
                wordsInCue: tr.wordsInCue ?? 1,
                noCache: tr.noCache ?? noCache,
                cacheDir: tr.cacheDir ?? cacheDir,
                ...(retryDelays !== undefined ? { retryDelays } : {}),
              });
              if (r && r.duration > 0) {
                clip = { samples: r.samples, channels: r.channels, sampleRate: r.sampleRate, duration: r.duration };
                sub = r.subtitleText || '';
              } else {
                degradeReason = 'TTS returned empty audio';
              }
            } catch (err) {
              clip = null;
              degradeReason = err instanceof Error ? err.message : String(err);
            }
          }
          voResults.set(idx, { clip, sub, degradeReason });
        }
      };
      const workerCount = Math.min(3, voIndices.length);
      await Promise.all(Array.from({ length: workerCount }, runVoWorker));
    }

    const loadExternalCues = (cuesSrc, offset, trackIndex) => {
      try {
        const { cues: ext, warnings: w } = loadCuesFile(resolve(cuesSrc));
        warnings.push(...w.map((x) => ({ ...x, trackIndex })));
        pushCues(ext, offset);
        return true;
      } catch (err) {
        warnings.push({ code: 'CUES_SRC_UNREADABLE', trackIndex, message: `Cannot read cuesSrc "${cuesSrc}": ${err.message}` });
        return false;
      }
    };
    if (audio?.cuesSrc) loadExternalCues(audio.cuesSrc, 0, -1);

    // 2) Assemble all tracks in exact declaration order.
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i] || {};
      const start = Math.max(0, Number(tr.start ?? tr.time ?? 0) || 0);
      const gain = Number.isFinite(Number(tr.gain)) ? Number(tr.gain) : 1;

      if (tr.type === 'voiceover') {
        const { clip, sub, degradeReason } = voResults.get(i) || {};
        if (clip && clip.duration > 0) {
          const end = start + clip.duration;
          voWindows.push({ start, end });
          autoEnd = Math.max(autoEnd, end);
          if (!(tr.cuesSrc && loadExternalCues(tr.cuesSrc, start, i))) {
            pushCues(sub ? parseSubtitles(sub) : estimateCues(tr.text || '', clip.duration), start);
          }
          resolved.push({ samples: clip.samples, channels: clip.channels, srcRate: clip.sampleRate, start, gain, end });
        } else {
          const dur = estimateSpeechDuration(tr.text || '');
          const end = start + dur;
          voWindows.push({ start, end });
          autoEnd = Math.max(autoEnd, end);
          if (!(tr.cuesSrc && loadExternalCues(tr.cuesSrc, start, i))) {
            pushCues(estimateCues(tr.text || '', dur), start);
          }
          warnings.push({
            code: 'AUDIO_SILENT_DEGRADED',
            trackIndex: i,
            text: String(tr.text || ''),
            reason: degradeReason || 'edge-tts unavailable',
          });
          resolved.push({ samples: new Float32Array(0), channels: 1, srcRate: sampleRate, start, gain, end, silent: true });
        }
      } else if (tr.type === 'file') {
        if (tr.cuesSrc) loadExternalCues(tr.cuesSrc, start, i);
        const clip = await decodeAudioFile(resolve(tr.src), { ffmpeg: t0.ffmpeg, sampleRate, tmpDir: scratchDir });
        const offsetSec = Math.max(0, Number(tr.offset) || 0);
        const loop = Boolean(tr.loop);
        const fadeIn = Math.max(0, Number(tr.fadeIn) || 0);
        const fadeOut = Math.max(0, Number(tr.fadeOut) || 0);
        const srcRemain = Math.max(0, clip.duration - offsetSec);

        let trimSec = null;
        let end;
        if (loop) {
          if (tr.end != null) trimSec = Math.max(0, Number(tr.end) - start);
          else if (tr.duration != null) trimSec = Math.max(0, Number(tr.duration));
          end = trimSec != null ? start + trimSec : start + (srcRemain > 0 ? srcRemain : clip.duration);
        } else {
          let dur = srcRemain;
          if (tr.duration != null) dur = Math.max(0, Math.min(dur, Number(tr.duration)));
          if (tr.end != null) dur = Math.max(0, Math.min(dur, Number(tr.end) - start));
          trimSec = dur;
          end = start + dur;
        }
        autoEnd = Math.max(autoEnd, end);
        resolved.push({
          samples: clip.samples,
          channels: clip.channels,
          srcRate: clip.sampleRate,
          start,
          gain,
          end,
          offsetSec,
          loop,
          fadeIn,
          fadeOut,
          duckDb: tr.duckOnVoDb != null ? Number(tr.duckOnVoDb) : null,
          trimSec,
        });
      } else if (tr.type === 'sfx') {
        if (tr.src) {
          const clip = await decodeAudioFile(resolve(tr.src), { ffmpeg: t0.ffmpeg, sampleRate, tmpDir: scratchDir });
          const end = start + clip.duration;
          autoEnd = Math.max(autoEnd, end);
          resolved.push({ samples: clip.samples, channels: clip.channels, srcRate: clip.sampleRate, start, gain, end });
        } else {
          const kind = SFX_TYPES.includes(tr.sfx) ? tr.sfx : (typeof tr.sfx === 'string' && tr.sfx.trim() ? tr.sfx.trim() : 'tick');
          const dur = Math.max(0.3, Number(tr.duration ?? tr.durationSec ?? 1));
          const end = start + dur;
          autoEnd = Math.max(autoEnd, end);
          const ev = { time: start, type: kind, gain };
          if (tr.note !== undefined) ev.note = tr.note;
          if (tr.key !== undefined) ev.key = tr.key;
          if (tr.rotate !== undefined) ev.rotate = Boolean(tr.rotate);
          if (tr.duration != null || tr.durationSec != null) ev.durationSec = dur;
          builtInSfxEvents.push(ev);
          resolved.push({ samples: new Float32Array(0), channels: 2, srcRate: sampleRate, start, gain, end, builtInSfx: true });
        }
      }
    }
  } finally {
    fs.rmSync(scratchDir, { recursive: true, force: true });
  }

  const rawDur = meta.duration;
  const duration = (rawDur === 'auto' || rawDur == null || !Number.isFinite(Number(rawDur)))
    ? Math.max(0.5, autoEnd + 0.15)
    : Math.max(0.05, Number(rawDur));
  const totalFrames = Math.max(1, Math.floor(duration * sampleRate));
  const mix = new Float32Array(totalFrames * 2);

  let truncatedTracks = 0;
  for (const r of resolved) {
    if (!r.loop && r.end > duration + 0.001) truncatedTracks++;
    if (r.silent || r.builtInSfx || r.samples.length === 0) continue;
    const stereo = resampleStereo(r.samples, r.channels, r.srcRate, sampleRate);
    const srcTotalFrames = Math.floor(stereo.length / 2);
    if (srcTotalFrames <= 0) continue;

    const startFrame = Math.floor(r.start * sampleRate);
    if (startFrame >= totalFrames) continue;
    const offsetFrames = Math.max(0, Math.floor((r.offsetSec || 0) * sampleRate));
    if (!r.loop && offsetFrames >= srcTotalFrames) continue;

    const duck = r.duckDb != null ? duckEnvelope(voWindows, totalFrames, sampleRate, r.duckDb) : null;
    const maxTimelineFrames = totalFrames - startFrame;
    const maxPlayFrames = r.loop ? maxTimelineFrames : Math.min(srcTotalFrames - offsetFrames, maxTimelineFrames);
    const playFrames = r.trimSec != null
      ? Math.min(maxPlayFrames, Math.max(0, Math.floor(r.trimSec * sampleRate)))
      : maxPlayFrames;
    if (playFrames <= 0) continue;

    const fadeInFrames = Math.floor((r.fadeIn || 0) * sampleRate);
    const fadeOutFrames = Math.floor((r.fadeOut || 0) * sampleRate);

    for (let i = 0; i < playFrames; i++) {
      let env = 1;
      if (fadeInFrames > 0 && i < fadeInFrames) env *= i / fadeInFrames;
      if (fadeOutFrames > 0 && i >= playFrames - fadeOutFrames) env *= (playFrames - i) / fadeOutFrames;
      const g = r.gain * env * (duck ? duck[startFrame + i] : 1);
      const srcIdx = r.loop ? ((offsetFrames + i) % srcTotalFrames) : (offsetFrames + i);
      const p = (startFrame + i) * 2;
      mix[p] += stereo[srcIdx * 2] * g;
      mix[p + 1] += stereo[srcIdx * 2 + 1] * g;
    }
  }

  // Single-pass synthesis for all built-in SFX cues (preserves rotate variations, note & key).
  if (builtInSfxEvents.length > 0) {
    renderSfxEventsInto(mix, builtInSfxEvents, { sampleRate, musicKey });
  }

  // Mastering: clean linear default (transparent soft-clip only > 0.98) or declarative audio.master.
  const { preLimiterPeak, clippedSamples } = applyMastering(mix, sampleRate, audio?.master);

  // Hard-silence windows: exact digital 0.0 zeroing AFTER mastering so windows stay dead silent.
  const silenceWindows = Array.isArray(audio?.silenceWindows) ? audio.silenceWindows : [];
  for (const w of silenceWindows) {
    const a = Number(w?.[0]);
    const b = Number(w?.[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
    const f0 = Math.max(0, Math.floor(a * sampleRate));
    const f1 = Math.min(totalFrames, Math.ceil(b * sampleRate));
    for (let f = f0; f < f1; f++) {
      mix[f * 2] = 0;
      mix[f * 2 + 1] = 0;
    }
  }

  const metaDuration = Number(meta?.duration);
  if (Number.isFinite(metaDuration) && metaDuration > 0 && cues.some((c) => c.end > metaDuration + 0.001)) {
    warnings.push({ code: 'CUE_BEYOND_DURATION', message: `Some cues end after meta.duration (${metaDuration}s).` });
  }
  cues.sort((a, b) => a.start - b.start);
  cues.forEach((c, i) => { c.id = i; });
  const audioLevel = computeBeatEnergy(mix, duration, sampleRate, 2, 30);
  // Zero level-meter bins inside silence windows so release smoothing never bleeds in.
  for (const w of silenceWindows) {
    const a = Number(w?.[0]);
    const b = Number(w?.[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
    const i0 = Math.max(0, Math.floor(a * 30));
    const i1 = Math.min(audioLevel.length, Math.ceil(b * 30));
    for (let i = i0; i < i1; i++) audioLevel[i] = 0;
  }

  let postPeak = 0;
  for (let i = 0; i < mix.length; i++) {
    const a = Math.abs(mix[i]);
    if (a > postPeak) postPeak = a;
  }
  const hasAudio = postPeak > 0;
  const peakDbfs = hasAudio ? 20 * Math.log10(postPeak) : -Infinity;
  const lufs = hasAudio ? measureIntegratedLufs(mix, sampleRate, 2) : -Infinity;
  const stats = { preLimiterPeak, peakDbfs, lufs, clippedSamples, truncatedTracks };

  let wavPath = null;
  if (outWavPath) {
    wavPath = writeWav(outWavPath, mix, 2, sampleRate);
  }
  const cleanup = () => {};

  return {
    samples: mix,
    channels: 2,
    sampleRate,
    duration,
    cues,
    audioLevel,
    voWindows,
    trackCount: resolved.length,
    hasAudio,
    wavPath,
    warnings,
    stats,
    preLimiterPeak,
    peakDb: peakDbfs,
    cleanup,
  };
}
