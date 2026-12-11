// CodePop v2 — Audio-First multi-track timeline.
// A film may export `audio = { tracks: [...] }`. Tracks are placed at arbitrary times:
//   voiceover: { type:'voiceover', text, start?, voice?, rate?, gain?, src? }
//              -> edge-tts --write-subtitles yields word/sentence cues; degrades to
//                 silence + estimated cues when edge-tts is unavailable.
//   file:      { type:'file', src, start?, end?, gain?, duckOnVoDb? }  (.mp3/.wav/.m4a/.flac)
//   sfx:       { type:'sfx', sfx?|src, start?, gain?, duration? }      (built-in synth or local)
// `meta.duration: 'auto'` derives total length from the tracks. No fixed BPM / bgm bias.
// Mixing is float (lossless); the result is encoded to AAC only at MP4 mux time.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readWav, computeBeatEnergy, synthesizeTrack, SFX_TYPES } from '../audio/synth.mjs';
import { checkAudioTools, synthesizeVoiceoverTrack } from '../audio/voiceover.mjs';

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
  for (const raw of lines) {
    const line = raw.trim();
    if (line.includes('-->')) {
      const [a, b] = line.split('-->').map((s) => s.trim().split(/\s+/)[0]);
      pending = { start: parseTs(a), end: parseTs(b), text: '' };
    } else if (pending) {
      if (line === '') {
        if (pending.text) {
          pending.words = distributeWords(pending.text, pending.start, pending.end);
          cues.push(pending);
        }
        pending = null;
      } else if (!/^\d+$/.test(line) && !/^WEBVTT/i.test(line) && !/^NOTE/i.test(line)) {
        pending.text += (pending.text ? ' ' : '') + line;
      }
    }
  }
  if (pending && pending.text) {
    pending.words = distributeWords(pending.text, pending.start, pending.end);
    cues.push(pending);
  }
  return cues.filter((c) => c.end > c.start);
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
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.wav') return readWav(filePath);
  if (!ffmpeg) throw new Error(`ffmpeg required to decode ${ext} audio`);
  const out = path.join(tmpDir, `decode-${path.basename(filePath, ext)}-${Math.round(sampleRate)}.wav`);
  await execFileAsync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', filePath, '-ar', String(sampleRate), '-ac', '2', '-c:a', 'pcm_s16le', out], { windowsHide: true, timeout: 60000 });
  return readWav(out);
}

/** Smooth ducking multiplier envelope (1 outside speech, ducked during voiceover). */
export function duckEnvelope(voWindows, totalFrames, sr, duckDb, attack = 0.06, release = 0.14) {
  const env = new Float32Array(totalFrames).fill(1);
  const duck = dbToGain(duckDb);
  for (let f = 0; f < totalFrames; f++) {
    const t = f / sr;
    let g = 1;
    for (const w of voWindows) {
      if (t < w.start - attack || t > w.end + release) continue;
      let target = duck;
      if (t < w.start) target = lerp(1, duck, smooth((t - (w.start - attack)) / attack));
      else if (t > w.end) target = lerp(1, duck, smooth(1 - (t - w.end) / release));
      g = Math.min(g, target);
    }
    env[f] = g;
  }
  return env;
}

/** Resample interleaved samples to stereo at dstRate (linear interpolation). */
function resampleStereo(samples, channels, srcRate, dstRate) {
  const ch = Math.max(1, channels);
  const srcFrames = Math.floor(samples.length / ch);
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
 * Resolve audio.tracks into a mixed stereo timeline + word/sentence cues + 30Hz level.
 * Returns { samples, channels:2, sampleRate, duration, cues, audioLevel, voWindows, trackCount }.
 */
export async function buildAudioTimeline({ audio, meta = {}, baseDir = process.cwd(), tools = null, sampleRate = 44100, tmpDir = null } = {}) {
  const tracks = Array.isArray(audio?.tracks) ? audio.tracks : [];
  const t0 = tools || checkAudioTools();
  const tmp = tmpDir || fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-audio-'));
  const resolve = (p) => (path.isAbsolute(p) ? p : path.resolve(baseDir, p));
  const resolved = [];
  const cues = [];
  const voWindows = [];
  let autoEnd = 0;

  const pushCues = (list, offset) => {
    for (const c of list) {
      cues.push({
        start: c.start + offset, end: c.end + offset, text: c.text,
        words: (c.words || []).map((w) => ({ start: w.start + offset, end: w.end + offset, text: w.text })),
      });
    }
  };

  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i] || {};
    const start = Math.max(0, Number(tr.start ?? tr.time ?? 0) || 0);
    const gain = Number.isFinite(Number(tr.gain)) ? Number(tr.gain) : 1;

    if (tr.type === 'voiceover') {
      let clip = null; let sub = '';
      if (tr.src) {
        clip = await decodeAudioFile(resolve(tr.src), { ffmpeg: t0.ffmpeg, sampleRate, tmpDir: tmp });
      } else if (t0.edgeTts) {
        try {
          const r = await synthesizeVoiceoverTrack({ text: tr.text, slug: `vo-${i}`, voice: tr.voice, rate: tr.rate, outDir: tmp, tools: t0, sampleRate, wordsInCue: tr.wordsInCue ?? 1 });
          if (r) { clip = { samples: r.samples, channels: r.channels, sampleRate: r.sampleRate, duration: r.duration }; sub = r.subtitleText; }
        } catch { clip = null; }
      }
      if (clip && clip.duration > 0) {
        const end = start + clip.duration;
        voWindows.push({ start, end }); autoEnd = Math.max(autoEnd, end);
        pushCues(sub ? parseSubtitles(sub) : estimateCues(tr.text || '', clip.duration), start);
        resolved.push({ samples: clip.samples, channels: clip.channels, srcRate: clip.sampleRate, start, gain, end });
      } else {
        const dur = estimateSpeechDuration(tr.text || '');
        const end = start + dur;
        voWindows.push({ start, end }); autoEnd = Math.max(autoEnd, end);
        pushCues(estimateCues(tr.text || '', dur), start);
        resolved.push({ samples: new Float32Array(0), channels: 1, srcRate: sampleRate, start, gain, end, silent: true });
      }
    } else if (tr.type === 'file') {
      const clip = await decodeAudioFile(resolve(tr.src), { ffmpeg: t0.ffmpeg, sampleRate, tmpDir: tmp });
      let dur = clip.duration;
      if (tr.end != null) dur = Math.max(0, Math.min(dur, Number(tr.end) - start));
      const end = start + dur; autoEnd = Math.max(autoEnd, end);
      resolved.push({
        samples: clip.samples, channels: clip.channels, srcRate: clip.sampleRate, start, gain, end,
        duckDb: tr.duckOnVoDb != null ? Number(tr.duckOnVoDb) : null, trimSec: dur,
      });
    } else if (tr.type === 'sfx') {
      let clip;
      if (tr.src) {
        clip = await decodeAudioFile(resolve(tr.src), { ffmpeg: t0.ffmpeg, sampleRate, tmpDir: tmp });
      } else {
        const kind = SFX_TYPES.includes(tr.sfx) ? tr.sfx : 'tick';
        const dur = Math.max(0.3, Number(tr.duration ?? 1));
        const r = synthesizeTrack({ duration: dur, style: 'none', bpm: 0, sfxEvents: [{ time: 0, type: kind, gain: 1 }], sampleRate });
        clip = { samples: r.samples, channels: r.channels, sampleRate: r.sampleRate, duration: dur };
      }
      const end = start + clip.duration; autoEnd = Math.max(autoEnd, end);
      resolved.push({ samples: clip.samples, channels: clip.channels, srcRate: clip.sampleRate, start, gain, end });
    }
  }

  const rawDur = meta.duration;
  const duration = (rawDur === 'auto' || rawDur == null || !Number.isFinite(Number(rawDur)))
    ? Math.max(0.5, autoEnd + 0.15)
    : Math.max(0.05, Number(rawDur));
  const totalFrames = Math.max(1, Math.floor(duration * sampleRate));
  const mix = new Float32Array(totalFrames * 2);

  for (const r of resolved) {
    if (r.silent || r.samples.length === 0) continue;
    const stereo = resampleStereo(r.samples, r.channels, r.srcRate, sampleRate);
    const startFrame = Math.floor(r.start * sampleRate);
    const duck = r.duckDb != null ? duckEnvelope(voWindows, totalFrames, sampleRate, r.duckDb) : null;
    const avail = Math.min(stereo.length / 2, totalFrames - startFrame);
    const trimFrames = r.trimSec != null ? Math.min(avail, Math.floor(r.trimSec * sampleRate)) : avail;
    for (let i = 0; i < trimFrames; i++) {
      const g = r.gain * (duck ? duck[startFrame + i] : 1);
      const p = (startFrame + i) * 2;
      mix[p] += stereo[i * 2] * g;
      mix[p + 1] += stereo[i * 2 + 1] * g;
    }
  }
  // Gentle soft-clip to keep the lossless float mix in range.
  for (let i = 0; i < mix.length; i++) mix[i] = mix[i] === 0 ? 0 : Math.tanh(mix[i] * 1.05) * 0.95;

  cues.sort((a, b) => a.start - b.start);
  const audioLevel = computeBeatEnergy(mix, duration, sampleRate, 2, 30);
  return { samples: mix, channels: 2, sampleRate, duration, cues, audioLevel, voWindows, trackCount: resolved.length };
}
