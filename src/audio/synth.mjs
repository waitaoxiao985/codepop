import fs from 'node:fs';
import path from 'node:path';

export const BGM_STYLES = ['pop-128', 'cyber-120', 'lofi-88', 'arcade-136', 'none'];
export const SFX_TYPES = ['pop', 'boing', 'whoosh', 'drop', 'click', 'sparkle', 'ding', 'glitch', 'alarm'];

const TWO_PI = Math.PI * 2;
const STYLE_BPM = { 'pop-128': 128, 'cyber-120': 120, 'lofi-88': 88, 'arcade-136': 136, none: 0 };

function createRng(seed = 0xC0DE909) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const panGains = (pan) => {
  const a = (clamp(pan, -1, 1) + 1) * Math.PI * 0.25;
  return [Math.cos(a), Math.sin(a)];
};

function renderFrames(startTime, sr, totalFrames, dur, fn) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx >= 0 && idx < totalFrames) fn(i / sr, i, idx * 2, len);
  }
}

/** Write Float32Array interleaved samples (mono or stereo) as 16-bit PCM WAV. */
export function writeWav(filePath, samples, channels = 2, sampleRate = 44100) {
  const ch = Math.max(1, Math.floor(channels));
  const sr = Math.max(8000, Math.floor(sampleRate));
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 4, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVEfmt ', 8, 8, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(ch, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * ch * 2, 28);
  buf.writeUInt16LE(ch * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 4, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples.length; i++) {
    const raw = Number.isFinite(samples[i]) ? clamp(samples[i], -1, 1) : 0;
    buf.writeInt16LE(clamp(Math.round(raw * (raw < 0 ? 32768 : 32767)), -32768, 32767), 44 + i * 2);
  }
  const dir = path.dirname(filePath);
  if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, buf);
  return filePath;
}

const WAV_DECODERS = {
  '1:16': (b, p) => b.readInt16LE(p) / 32768,
  '3:32': (b, p) => b.readFloatLE(p),
  '1:24': (b, p) => (((v) => (v & 0x800000 ? v | 0xff000000 : v))(b[p] | (b[p + 1] << 8) | (b[p + 2] << 16))) / 8388608,
  '1:8': (b, p) => (b.readUInt8(p) - 128) / 128,
  '1:32': (b, p) => b.readInt32LE(p) / 2147483648,
};

/** Read a PCM / IEEE-float WAV file into Float32Array samples. */
export function readWav(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`Invalid WAV file: ${filePath}`);
  }
  let fmt = 1, channels = 0, sampleRate = 0, bits = 0, dataOff = -1, dataSize = 0;
  for (let off = 12; off + 8 <= buf.length;) {
    const id = buf.toString('ascii', off, off + 4);
    const sz = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ' && body + 16 <= buf.length) {
      fmt = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
    } else if (id === 'data') {
      dataOff = body;
      dataSize = Math.min(sz, buf.length - body);
      break;
    }
    off = body + sz + (sz & 1);
  }
  if (channels <= 0 || sampleRate <= 0 || dataOff < 0) throw new Error(`Incomplete WAV chunks in ${filePath}`);
  const decode = WAV_DECODERS[`${fmt}:${bits}`];
  if (!decode) throw new Error(`Unsupported WAV encoding (format=${fmt}, bits=${bits})`);
  const bps = Math.max(1, bits >> 3);
  const total = Math.floor(dataSize / bps);
  const samples = new Float32Array(total);
  for (let i = 0; i < total; i++) samples[i] = decode(buf, dataOff + i * bps);
  return { samples, channels, sampleRate, duration: Math.floor(total / channels) / sampleRate };
}

/* ============================================================================
 * Shared Oscillator, Envelope, Filter & Percussion Primitives
 * ============================================================================ */

function evalWave(wave, ph, t, u, duty, pulseAmp) {
  if (typeof wave === 'function') return wave(ph, t, u);
  if (wave === 'saw') return ph * 2 - 1;
  if (wave === 'tri') return 1 - 4 * Math.abs(ph - 0.5);
  if (wave === 'pulse') return ph < duty ? pulseAmp : -pulseAmp;
  return Math.sin(TWO_PI * ph);
}

function addOscNote(out, startTime, sr, totalFrames, freqFn, envFn, opts = {}) {
  const {
    dur = 0.25, gain = 0.2, pan = 0, haasMs = 0, detune = 1, cutoff = 0, wave = 'sine',
    duty = 0.5, pulseAmp = 0.85, attack = 0.004, release = 0.015, decay = dur * 0.8,
    minAlpha = 0.01, maxAlpha = 0.85, postMix = null,
  } = opts;
  const len = Math.floor(dur * sr);
  if (len <= 0) return;

  const startIdx = Math.floor(startTime * sr);
  const initPan = typeof pan === 'function' ? pan(0, 0) : pan;
  const haas = haasMs > 0 ? Math.max(0, Math.round((haasMs / 1000) * sr)) : 0;
  const dL = initPan > 0.05 ? haas : 0;
  const dR = initPan < -0.05 ? haas : (haas > 0 && Math.abs(initPan) <= 0.05 ? haas >> 1 : 0);
  const staticPan = typeof pan === 'function' ? null : panGains(pan);
  const relSamples = Math.min(len, Math.floor(release * sr));
  const staticAlpha = typeof cutoff === 'number' && cutoff > 0
    ? clamp((TWO_PI * cutoff) / (TWO_PI * cutoff + sr), minAlpha, maxAlpha)
    : 0;
  const stereo = detune !== 1;
  let phL = 0, phR = 0, subPh = 0, filtL = 0, filtR = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const u = i / len;
    const freq = typeof freqFn === 'function' ? freqFn(t, u, i) : freqFn;
    phL = (phL + (freq * detune) / sr) % 1;
    if (stereo) phR = (phR + (freq / detune) / sr) % 1;
    if (postMix) subPh += (TWO_PI * freq * 0.5) / sr;

    let sL = evalWave(wave, phL, t, u, duty, pulseAmp);
    let sR = stereo ? evalWave(wave, phR, t, u, duty, pulseAmp) : sL;
    if (cutoff) {
      const c = typeof cutoff === 'function' ? cutoff(t, u) : 0;
      const a = c ? clamp((TWO_PI * c) / (TWO_PI * c + sr), minAlpha, maxAlpha) : staticAlpha;
      sL = (filtL += a * (sL - filtL));
      sR = stereo ? (filtR += a * (sR - filtR)) : sL;
    }
    if (postMix) {
      sL = postMix(sL, subPh, t, u);
      sR = stereo ? postMix(sR, subPh, t, u) : sL;
    }
    const env = envFn ? envFn(t, u, i, len)
      : (attack > 0 && t < attack ? t / attack : 1)
        * (relSamples > 0 && i > len - relSamples ? (len - i) / relSamples : 1)
        * (decay > 0 ? Math.exp(-t / decay) : 1);
    const [gL, gR] = staticPan || panGains(pan(t, u));
    const idxL = startIdx + i + dL;
    const idxR = startIdx + i + dR;
    if (idxL >= 0 && idxL < totalFrames) out[idxL * 2] += sL * env * gain * gL;
    if (idxR >= 0 && idxR < totalFrames) out[idxR * 2 + 1] += sR * env * gain * gR;
  }
}

function addKick(out, t0, sr, totalFrames, {
  gain = 0.72, startHz = 160, endHz = 46, pitchDecay = 0.032, ampDecay = 0.14, dur = 0.28, clickGain = 0.25, drive = 1.4,
} = {}) {
  const norm = Math.tanh(drive);
  addOscNote(out, t0, sr, totalFrames, (t) => endHz + (startHz - endHz) * Math.exp(-t / pitchDecay),
    (t) => (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t / ampDecay),
    { dur, gain, wave: (ph) => Math.tanh(Math.sin(TWO_PI * ph) * drive) / norm });
  if (clickGain > 0) addOscNote(out, t0, sr, totalFrames, 1600, (t) => Math.exp(-t / 0.004), { dur: 0.025, gain: gain * clickGain });
}

function addSnare(out, t0, sr, totalFrames, rng, { gain = 0.42, bodyHz = 190, dur = 0.22, snappy = 0.78, tone = 0.45 } = {}) {
  let ph = 0, pL = 0, pR = 0;
  renderFrames(t0, sr, totalFrames, dur, (t, _i, p) => {
    ph += (TWO_PI * bodyHz * (0.65 + 0.35 * Math.exp(-t / 0.018))) / sr;
    const body = Math.sin(ph) * Math.exp(-t / 0.048) * tone;
    const nL = rng() * 2 - 1, nR = rng() * 2 - 1;
    const ne = Math.exp(-t / (dur * 0.36)) * snappy;
    out[p] += (body + (nL - 0.72 * pL) * ne) * gain;
    out[p + 1] += (body + (nR - 0.72 * pR) * ne) * gain;
    pL = nL;
    pR = nR;
  });
}

function addClap(out, t0, sr, totalFrames, rng, { gain = 0.38, dur = 0.24 } = {}) {
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  renderFrames(t0, sr, totalFrames, dur, (t, _i, p) => {
    let env = 0;
    for (const [b, tau, amp] of [[0, 0.008, 0.55], [0.011, 0.008, 0.55], [0.022, 0.008, 0.55], [0.032, 0.068, 0.75]]) {
      if (t >= b) env += Math.exp(-(t - b) / tau) * amp;
    }
    lpL += 0.35 * ((rng() * 2 - 1) - lpL);
    lpR += 0.35 * ((rng() * 2 - 1) - lpR);
    out[p] += (hpL = lpL - 0.82 * hpL) * env * gain;
    out[p + 1] += (hpR = lpR - 0.82 * hpR) * env * gain;
  });
}

function addHiHat(out, t0, sr, totalFrames, rng, { gain = 0.16, dur = 0.055, pan = 0.12, open = false } = {}) {
  const [gL, gR] = panGains(pan);
  const decay = open ? 0.075 : 0.016;
  let p1 = 0, p2 = 0;
  renderFrames(t0, sr, totalFrames, open ? Math.max(dur, 0.21) : dur, (t, _i, p) => {
    const n = rng() * 2 - 1;
    const hp = (n - 1.5 * p1 + 0.65 * p2) * 0.5;
    p2 = p1;
    p1 = n;
    const val = (hp + Math.sin(TWO_PI * 7420 * t) * 0.16 + Math.sin(TWO_PI * 9830 * t) * 0.12) * Math.exp(-t / decay) * gain;
    out[p] += val * gL;
    out[p + 1] += val * gR;
  });
}

const addPluckNote = (out, t0, sr, totalFrames, midi, {
  dur = 0.36, gain = 0.18, pan = 0, brightness = 4600, detuneCents = 6, filterDecay = 0.085, haasMs = 3.6,
} = {}) => addOscNote(out, t0, sr, totalFrames, midiToFreq(midi), null, {
  dur, gain, pan, haasMs, detune: Math.pow(2, detuneCents / 1200),
  cutoff: (t) => 260 + brightness * Math.exp(-t / filterDecay),
  wave: (ph) => (ph * 2 - 1) * 0.62 + (1 - 4 * Math.abs(ph - 0.5)) * 0.38,
  release: 180 / sr, decay: dur * 0.38,
});

function addPulseLeadNote(out, t0, sr, totalFrames, midi, {
  dur = 0.22, gain = 0.14, pan = 0, duty = 0.25, vibratoHz = 6.4, vibratoCents = 14, cutoff = 6200, haasMs = 3.2,
} = {}) {
  const f0 = midiToFreq(midi);
  const freqFn = vibratoCents > 0
    ? (t) => (t > 0.035 ? f0 * Math.pow(2, (Math.sin(TWO_PI * vibratoHz * t) * vibratoCents * Math.min(1, (t - 0.035) / 0.06)) / 1200) : f0)
    : f0;
  addOscNote(out, t0, sr, totalFrames, freqFn, null, {
    dur, gain, pan, haasMs, wave: 'pulse', duty, cutoff, release: 0.018, decay: Math.max(0.14, dur * 0.88), minAlpha: 0.05,
  });
}

function addSawBassNote(out, t0, sr, totalFrames, midi, { dur = 0.22, gain = 0.34, cutoff = 1100, subMix = 0.45 } = {}) {
  const f0 = midiToFreq(midi);
  addOscNote(out, t0, sr, totalFrames, f0, null, {
    dur, gain, release: 0.015, decay: Math.max(0.12, dur * 0.9), maxAlpha: 0.78,
    cutoff: (t) => 160 + cutoff * (0.35 + 0.65 * Math.exp(-t / 0.065)),
    wave: (ph, t) => ((ph * 2 - 1) + (((t * f0 * 1.004) % 1) * 2 - 1)) * 0.5,
    postMix: (filt, subPh) => Math.tanh((filt * (1 - subMix) + Math.sin(subPh) * subMix) * 1.55),
  });
}

function addEpNote(out, t0, sr, totalFrames, midi, { dur = 1.4, gain = 0.14, pan = 0 } = {}) {
  addOscNote(out, t0, sr, totalFrames, midiToFreq(midi), (t, _u, i, len) => {
    const fade = Math.min(len, Math.floor(0.08 * sr));
    return (t < 0.01 ? t / 0.01 : 1) * (i > len - fade ? (len - i) / fade : 1) * Math.exp(-t / (dur * 0.72)) * (0.92 + 0.08 * Math.sin(TWO_PI * 3.8 * t));
  }, {
    dur, gain, pan,
    wave: (ph, t) => Math.sin(TWO_PI * ph) * 0.75 + Math.sin(TWO_PI * ph * 2) * 0.22 * Math.exp(-t / 0.16) + Math.sin(TWO_PI * ph * 3) * 0.09 * Math.exp(-t / 0.08),
  });
}

/* ============================================================================
 * Data-Driven BGM Pattern Sequencer & Style Tables
 * ============================================================================ */

const BGM_CONFIGS = {
  'pop-128': {
    bpm: 128, sidechain: [1, 0.58, 0.13],
    chords: [
      { root: 41, notes: [53, 57, 60, 64], arp: [65, 69, 72, 76, 79, 76, 72, 69] },
      { root: 43, notes: [55, 59, 62, 64], arp: [67, 71, 74, 76, 79, 76, 74, 71] },
      { root: 40, notes: [52, 55, 59, 62], arp: [64, 67, 71, 74, 76, 74, 71, 67] },
      { root: 45, notes: [57, 60, 64, 67], arp: [69, 72, 76, 79, 81, 79, 76, 72] },
    ],
    kick: { steps: [0, 4, 8, 12], extra: (b, s) => b % 4 === 3 && s === 14, main: { gain: 0.78, startHz: 170, endHz: 48, ampDecay: 0.135 }, alt: { gain: 0.52, startHz: 155, endHz: 52, ampDecay: 0.1 } },
    snare: { gain: 0.24, bodyHz: 210, snappy: 0.65, tone: 0.4, clapGain: 0.36 },
    hat16: [0.18, 0.09, 0.11, 0.22, -0.18, 0.1],
    bassSteps: [[0, 0], [2, 12], [3, 0], [6, 12], [8, 0], [10, 12], [11, 7], [14, 12]],
    bassOpts: (off, step16) => ({ dur: step16 * 1.45, gain: off === 0 ? 0.34 : 0.24, cutoff: off === 0 ? 900 : 1450, subMix: 0.55 }),
    onBar({ music, sr, totalFrames, chord, step16, atSteps }) {
      atSteps([0, 3, 6, 10, 12, 14], (t, s) => chord.notes.forEach((n, i) => addPluckNote(music, t, sr, totalFrames, n, {
        dur: step16 * 2.5, gain: 0.115 * (s === 0 || s === 6 ? 1 : 0.78), pan: ((i / (chord.notes.length - 1)) * 2 - 1) * 0.5, brightness: 4200, detuneCents: 7, filterDecay: 0.095,
      })));
    },
    onStep({ music, bar, s, t, sr, totalFrames, chord, step16 }) {
      if (s % 2 === 0 || s === 7 || s === 15) {
        addPluckNote(music, t, sr, totalFrames, chord.arp[s % chord.arp.length] + (bar % 2 === 1 && s >= 12 ? 12 : 0), {
          dur: step16 * 1.9, gain: s % 4 === 0 ? 0.13 : 0.095, pan: s % 4 === 0 ? -0.45 : s % 4 === 2 ? 0.45 : 0, brightness: 5400, filterDecay: 0.065,
        });
      }
    },
  },
  'cyber-120': {
    bpm: 120, sidechain: [1, 0.46, 0.14],
    intro: { bars: (d) => (d >= 10 ? 2 : d >= 6 ? 1 : 0), kick: { startHz: 130, endHz: 46, ampDecay: 0.11, gain: 0.48 }, snare: [185, 6, 0.14] },
    chords: [
      { root: 38, notes: [50, 53, 57], arp: [62, 65, 69, 72, 74, 69, 65, 64] },
      { root: 34, notes: [46, 50, 53], arp: [58, 62, 65, 69, 70, 65, 62, 60] },
      { root: 36, notes: [48, 52, 55], arp: [60, 64, 67, 71, 72, 67, 64, 62] },
      { root: 33, notes: [45, 49, 52], arp: [57, 61, 64, 67, 69, 64, 61, 64] },
    ],
    kick: { steps: [0, 4, 8, 12], extra: (b, s) => b % 2 === 1 && s === 10, main: { gain: 0.82, startHz: 175, endHz: 44, ampDecay: 0.15, drive: 1.7 } },
    snare: { gain: 0.48, bodyHz: 175, dur: 0.26, snappy: 0.85, clapGain: 0.22 },
    hat8: (s) => ({ gain: s % 4 === 2 ? 0.17 : 0.1, open: s === 14, pan: s % 4 === 0 ? -0.22 : 0.22 }),
    onBar({ music, bar, barStart, barDur, sr, totalFrames, chord, isIntro }) {
      const fadeEnv = (_t, _u, i, len) => {
        const f = Math.min(len >> 2, Math.floor(0.2 * sr));
        return i < f ? i / f : i > len - f ? (len - i) / f : 1;
      };
      for (const m of chord.notes) addOscNote(music, barStart, sr, totalFrames, midiToFreq(m), fadeEnv, {
        dur: barDur * 1.02, gain: (isIntro ? 0.11 : 0.085) / chord.notes.length, detune: 1.003, wave: 'saw', cutoff: isIntro ? 550 + bar * 280 : 1050, minAlpha: 0.005, maxAlpha: 0.5,
      });
    },
    onStep({ music, bar, s, t, sr, totalFrames, chord, step16, isIntro, introBars, energyScale }) {
      addSawBassNote(music, t, sr, totalFrames, chord.root + (!isIntro && (s === 6 || s === 14) ? 12 : 0), {
        dur: step16 * 0.92, gain: (s % 4 === 0 ? 0.36 : 0.27) * energyScale,
        cutoff: isIntro ? 320 + ((bar * 16 + s) / (introBars * 16)) * 1450 : (s % 4 === 0 ? 1850 : 1250), subMix: 0.42,
      });
      if (!isIntro) addPluckNote(music, t, sr, totalFrames, chord.arp[s % chord.arp.length], {
        dur: step16 * 1.4, gain: s % 4 === 0 ? 0.125 : 0.085, pan: s % 2 === 0 ? -0.38 : 0.38, brightness: 5200, detuneCents: 10, filterDecay: 0.075,
      });
    },
  },
  'lofi-88': {
    bpm: 88, swing: 0.018, sidechain: [2, 0.2, 0.2],
    chords: [
      { root: 38, notes: [50, 53, 57, 60, 64], melody: [69, 72, 67, 64] },
      { root: 43, notes: [53, 57, 59, 64], melody: [71, 69, 67, 64] },
      { root: 36, notes: [48, 52, 55, 59, 62], melody: [67, 71, 74, 72] },
      { root: 45, notes: [52, 55, 57, 60, 64], melody: [69, 67, 64, 60] },
    ],
    kick: { steps: [0, 7, 10], altGain: 0.46, main: { gain: 0.62, startHz: 118, endHz: 46, ampDecay: 0.15, clickGain: 0.08, drive: 1.15 } },
    snare: { gain: 0.26, bodyHz: 165, dur: 0.15, snappy: 0.55, tone: 0.5 },
    hat8: (s) => ({ gain: s % 4 === 2 ? 0.085 : 0.055, dur: 0.045, pan: -0.15 }),
    bassSteps: [[0, 0], [10, 7]],
    bassOpts: (off, step16) => (off === 0 ? { dur: step16 * 8.4, gain: 0.34, cutoff: 320, subMix: 0.82 } : { dur: step16 * 5, gain: 0.25, cutoff: 300, subMix: 0.85 }),
    onBar({ music, bar, barStart, duration, barDur, beat, sr, totalFrames, chord }) {
      chord.notes.forEach((n, idx) => addEpNote(music, barStart + idx * 0.014, sr, totalFrames, n, {
        dur: barDur * 0.96, gain: 0.115, pan: ((idx / Math.max(1, chord.notes.length - 1)) * 2 - 1) * 0.48,
      }));
      addEpNote(music, barStart + beat * 1.5, sr, totalFrames, chord.melody[bar % 4] + 12, { dur: beat * 1.1, gain: 0.06, pan: -0.32 });
      if (barStart + beat * 2.5 < duration) addEpNote(music, barStart + beat * 2.5, sr, totalFrames, chord.notes.at(-1) + 12, { dur: beat * 1.3, gain: 0.065, pan: 0.35 });
    },
    postFx(music, totalFrames, rng) {
      let lpVinyl = 0;
      for (let i = 0; i < totalFrames; i++) {
        lpVinyl += 0.18 * ((rng() * 2 - 1) * 0.0045 - lpVinyl);
        const crackle = rng() > 0.9994 ? (rng() * 2 - 1) * 0.045 : 0;
        music[i * 2] += lpVinyl + crackle * 0.8;
        music[i * 2 + 1] += lpVinyl + crackle * 0.5;
      }
    },
  },
  'arcade-136': {
    bpm: 136, sidechain: [1, 0.44, 0.11],
    intro: { bars: (d) => (d >= 8 ? 1 : 0), kick: { startHz: 165, endHz: 50, ampDecay: 0.11, gain: 0.58 }, snare: [215, 8, 0.13] },
    chords: [
      { root: 48, notes: [60, 64, 67, 72], lead: [72, 76, 79, 84, 79, 76, 74, 76] },
      { root: 43, notes: [59, 62, 67, 71], lead: [71, 74, 79, 83, 79, 74, 72, 74] },
      { root: 45, notes: [60, 64, 69, 72], lead: [72, 76, 81, 84, 81, 79, 76, 74] },
      { root: 41, notes: [60, 65, 69, 72], lead: [72, 77, 81, 79, 76, 74, 72, 74] },
    ],
    kick: { steps: [0, 4, 8, 12], extra: (b, s) => b % 4 === 3 && s === 14, main: { gain: 0.78, startHz: 180, endHz: 48, ampDecay: 0.125, drive: 1.5 }, alt: { gain: 0.54, startHz: 180, endHz: 48, ampDecay: 0.125, drive: 1.5 } },
    snare: { gain: 0.4, bodyHz: 225, dur: 0.18, snappy: 0.84, clapGain: 0.26 },
    hat16: [0.17, 0.095, 0.105, 0.28, -0.24, 0.12],
    bassSteps: [[0, 0], [2, 12], [4, 0], [6, 7], [8, 0], [10, 12], [12, 0], [14, 7]],
    bassOpts: (off, step16, isIntro) => ({ dur: step16 * 1.65, gain: (off === 0 ? 0.36 : 0.28) * (isIntro ? 0.8 : 1.0), tri: true }),
    onBar({ music, sr, totalFrames, chord, step16, isIntro, atSteps }) {
      const freqs = chord.notes.map(midiToFreq);
      atSteps([0, 6, 10, 14], (t, s) => addOscNote(music, t, sr, totalFrames, (tt) => freqs[Math.floor(tt / 0.034) % freqs.length], null, {
        dur: step16 * 3.4, gain: isIntro ? 0.085 : 0.095, pan: s % 4 === 0 ? -0.52 : 0.52, haasMs: 3.5, wave: 'pulse', duty: 0.18, pulseAmp: 0.8, cutoff: 5200, minAlpha: 0.05, maxAlpha: 0.8, release: 0, decay: step16 * 2.21,
      }));
    },
    onStep({ music, bar, s, t, sr, totalFrames, chord, step16, isIntro }) {
      if (isIntro) {
        addPulseLeadNote(music, t, sr, totalFrames, 60 + Math.floor((s / 16) * 24), { dur: step16 * 1.1, gain: 0.08 + (s / 16) * 0.06, pan: s % 2 === 0 ? -0.4 : 0.4, duty: 0.25, vibratoCents: 0 });
        return;
      }
      if (s % 2 === 0 || s === 7 || s === 15) {
        addPulseLeadNote(music, t, sr, totalFrames, chord.lead[Math.floor(s / 2) % chord.lead.length] + (bar % 2 === 1 && s >= 12 ? 12 : 0), {
          dur: s % 4 === 0 ? step16 * 2.1 : step16 * 1.45, gain: s % 4 === 0 ? 0.135 : 0.1, pan: s % 4 === 0 ? -0.34 : 0.34, duty: bar % 2 === 0 ? 0.25 : 0.125, vibratoCents: s % 4 === 0 ? 16 : 6,
        });
      }
      if (s === 0 || s === 6 || s === 12) addPluckNote(music, t, sr, totalFrames, chord.notes[s % chord.notes.length] + 12, { dur: step16 * 2.2, gain: 0.095, pan: s === 6 ? 0.55 : -0.45, brightness: 5600 });
    },
  },
};

function renderPattern({ drums, music, duration, sr, totalFrames, rng, cfg }) {
  const beat = 60 / cfg.bpm;
  const step16 = beat / 4;
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur) + 1;
  const introBars = cfg.intro ? cfg.intro.bars(duration) : 0;

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart > duration) break;
    const chord = cfg.chords[bar % cfg.chords.length];
    const isIntro = bar < introBars;
    const energyScale = isIntro ? 0.65 + 0.35 * ((bar + 1) / Math.max(1, introBars)) : 1.0;
    const atSteps = (steps, fn) => {
      for (const item of steps) {
        const s = Array.isArray(item) ? item[0] : item;
        const t = barStart + s * step16;
        if (t <= duration) fn(t, Array.isArray(item) ? item[1] : s);
      }
    };

    cfg.onBar?.({ drums, music, bar, barStart, duration, barDur, beat, step16, sr, totalFrames, chord, isIntro, atSteps });
    atSteps(cfg.bassSteps || [], (t, off) => {
      const bo = cfg.bassOpts(off, step16, isIntro);
      if (bo.tri) addOscNote(music, t, sr, totalFrames, midiToFreq(chord.root + off), null, { dur: bo.dur, gain: bo.gain, wave: 'tri', attack: 0.003, release: 0.014, decay: Math.max(0.14, bo.dur * 0.95), postMix: (v, sub) => v * 0.78 + Math.sin(sub) * 0.28 });
      else addSawBassNote(music, t, sr, totalFrames, chord.root + off, bo);
    });

    for (let s = 0; s < 16; s++) {
      const t = barStart + s * step16 + (cfg.swing && s % 2 === 1 ? cfg.swing : 0);
      if (t > duration) break;
      if (isIntro) {
        if (s % 4 === 0) addKick(drums, t, sr, totalFrames, { ...cfg.intro.kick, gain: cfg.intro.kick.gain * energyScale });
        if (bar === introBars - 1 && s >= 8 && (s % 2 === 0 || s >= 12)) {
          const [baseHz, stepHz, sDur] = cfg.intro.snare;
          addSnare(drums, t, sr, totalFrames, rng, { gain: 0.18 + ((s - 8) / 8) * 0.32, bodyHz: baseHz + (s - 8) * stepHz, dur: sDur });
        }
      } else {
        if (cfg.kick.extra?.(bar, s)) addKick(drums, t, sr, totalFrames, cfg.kick.alt || cfg.kick.main);
        else if (cfg.kick.steps.includes(s)) addKick(drums, t, sr, totalFrames, s > 0 && cfg.kick.altGain ? { ...cfg.kick.main, gain: cfg.kick.altGain } : cfg.kick.main);
        if (s === 4 || s === 12) {
          if (cfg.snare.clapGain) addClap(drums, t, sr, totalFrames, rng, { gain: cfg.snare.clapGain });
          addSnare(drums, t, sr, totalFrames, rng, cfg.snare);
        }
        if (cfg.hat16) {
          const [gOpen, gOdd, gEven, pOpen, pOdd, pEven] = cfg.hat16;
          const isOpen = s % 4 === 2, isOdd = s % 2 === 1;
          addHiHat(drums, t, sr, totalFrames, rng, { gain: isOpen ? gOpen : isOdd ? gOdd : gEven, open: isOpen, pan: isOpen ? pOpen : isOdd ? pOdd : pEven });
        } else if (cfg.hat8 && s % 2 === 0) addHiHat(drums, t, sr, totalFrames, rng, cfg.hat8(s));
      }
      cfg.onStep?.({ music, bar, s, t, sr, totalFrames, chord, step16, isIntro, introBars, energyScale });
    }
  }
  cfg.postFx?.(music, totalFrames, rng);
  const [scBeatMul, scDepth, scTau] = cfg.sidechain;
  for (let i = 0; i < totalFrames; i++) {
    const duck = 1 - scDepth * Math.exp(-((i / sr) % (beat * scBeatMul)) / scTau);
    music[i * 2] *= duck;
    music[i * 2 + 1] *= duck;
  }
}

/* ============================================================================
 * Table-Driven Sound Effects (SFX) Synthesizers
 * ============================================================================ */

const SFX_ALIASES = {
  whoosh: /whoosh|swipe|sweep/, pop: /pop|bubble/, boing: /boing|spring|bounce/,
  drop: /drop|boom|impact|hit/, click: /click|type|key|tap/, sparkle: /sparkle|shimmer|magic|confetti/,
  ding: /ding|bell|chime|success/, glitch: /glitch|zap|static/, alarm: /alarm|beep|alert|warn/,
};

const SFX_SYNTH = {
  pop: (out, t0, g, sr, tf) => addOscNote(out, t0, sr, tf, (_t, u) => 260 * Math.pow(3.6, Math.pow(u, 0.52)),
    (t, u) => (t < 0.004 ? t / 0.004 : 1) * Math.pow(1 - u, 1.8) * Math.exp(-t / 0.065),
    { dur: 0.145, gain: 0.62 * g, wave: (ph, _t, u) => Math.sin(TWO_PI * ph) * 0.85 + Math.sin(TWO_PI * ph * 2) * 0.2 * (1 - u) }),
  boing: (out, t0, g, sr, tf) => addOscNote(out, t0, sr, tf,
    (t) => Math.max(90, 175 + 240 * (1 - Math.exp(-t / 0.085)) + Math.sin(TWO_PI * 19 * t) * 75 * Math.exp(-t / 0.19)),
    (t, u) => (t < 0.006 ? t / 0.006 : 1) * Math.exp(-t / 0.16) * (1 - u * 0.25),
    { dur: 0.44, gain: 0.54 * g, pan: (t) => Math.sin(TWO_PI * 7 * t) * 0.28, wave: (ph) => Math.sin(TWO_PI * ph) * 0.78 + Math.sin(TWO_PI * ph * 2) * 0.22 }),
  whoosh(out, t0, g, sr, tf, rng) {
    let lp = 0, bp = 0;
    renderFrames(t0, sr, tf, 0.34, (t, _i, p) => {
      const u = t / 0.34, arch = Math.sin(Math.PI * u);
      const f = clamp((TWO_PI * (260 + 2900 * Math.pow(arch, 1.3))) / sr, 0.015, 0.72);
      bp += f * ((rng() * 2 - 1) - lp - 0.32 * bp);
      lp += f * bp;
      const val = clamp(bp * 0.85, -1, 1) * Math.pow(arch, 1.45) * 0.56 * g;
      const [gL, gR] = panGains(-0.68 + 1.36 * u);
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },
  drop(out, t0, g, sr, tf, rng) {
    addOscNote(out, t0, sr, tf, (t) => 35 + 115 * Math.exp(-t / 0.055), (t) => (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t / 0.21),
      { dur: 0.58, gain: 0.65 * g, wave: (ph) => Math.tanh(Math.sin(TWO_PI * ph) * 1.9) });
    let prevN = 0;
    renderFrames(t0, sr, tf, 0.58, (t, _i, p) => {
      const nL = rng() * 2 - 1, env = Math.exp(-t / 0.17) * 0.26 * g;
      out[p] += (nL - 0.7 * prevN) * env;
      out[p + 1] += ((rng() * 2 - 1) - 0.7 * prevN) * env;
      prevN = nL;
    });
  },
  click(out, t0, g, sr, tf, rng) {
    let prev = 0;
    renderFrames(t0, sr, tf, 0.05, (t, _i, p) => {
      const n = rng() * 2 - 1, snap = (n - prev) * Math.exp(-t / 0.0022) * 0.45;
      prev = n;
      const tone = (Math.sin(TWO_PI * 2400 * t) * 0.5 + Math.sin(TWO_PI * 4100 * t) * 0.35) * Math.exp(-t / 0.0045);
      const thock = t > 0.007 ? Math.sin(TWO_PI * 680 * (t - 0.007)) * Math.exp(-(t - 0.007) / 0.006) * 0.32 : 0;
      const val = (snap + tone + thock) * 0.65 * g;
      out[p] += val;
      out[p + 1] += val;
    });
  },
  sparkle: (out, t0, g, sr, tf) => [84, 88, 91, 95, 100].forEach((m, n) => addOscNote(
    out, t0 + n * 0.046, sr, tf, midiToFreq(m),
    (t) => (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t / 0.095) * (0.85 + 0.15 * Math.sin(TWO_PI * 16 * t)),
    { dur: 0.34, gain: 0.27 * g, pan: [-0.62, 0.56, -0.34, 0.64, 0.08][n], haasMs: 4, wave: (ph, t) => Math.sin(TWO_PI * ph) * 0.72 + Math.sin(TWO_PI * ph * 2) * 0.28 * Math.exp(-t / 0.045) },
  )),
  ding: (out, t0, g, sr, tf) => addOscNote(out, t0, sr, tf, 1046.5, (t) => (t < 0.002 ? t / 0.002 : 1), {
    dur: 0.68, gain: 0.56 * g,
    wave: (ph, t) => Math.sin(TWO_PI * ph) * Math.exp(-t / 0.24) * 0.65 + Math.sin(TWO_PI * ph * 2) * Math.exp(-t / 0.13) * 0.25
      + Math.sin(TWO_PI * ph * 2.756) * Math.exp(-t / 0.08) * 0.14 + Math.sin(TWO_PI * ph * 4.07) * Math.exp(-t / 0.045) * 0.08,
  }),
  glitch(out, t0, g, sr, tf, rng) {
    let held = 0, hold = 0, ph = 0;
    renderFrames(t0, sr, tf, 0.24, (t, _i, p) => {
      const sl = Math.floor(t / 0.038);
      if (sl === 2 || sl === 4) return;
      ph += (TWO_PI * (320 + ((sl * 430) % 1400))) / sr;
      if (hold-- <= 0) {
        held = Math.round((Math.sin(ph) * 0.55 + (rng() * 2 - 1) * 0.45) * 6) / 6;
        hold = 6 + ((sl * 11) % 19);
      }
      const [gL, gR] = panGains(sl % 2 === 0 ? -0.52 : 0.52);
      const val = held * Math.exp(-t / 0.16) * 0.42 * g;
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },
  alarm: (out, t0, g, sr, tf) => [[0, 0.125, 988, 1318], [0.175, 0.155, 1046, 1396]].forEach(([off, dur, f1, f2]) =>
    addOscNote(out, t0 + off, sr, tf, (_t, u) => (u < 0.5 ? f1 : f2), (t, u) => (t < 0.004 ? t / 0.004 : 1) * (u > 0.85 ? (1 - u) / 0.15 : 1),
      { dur, gain: 0.38 * g, wave: (ph) => Math.tanh((Math.sin(TWO_PI * ph) + 0.35 * Math.sin(TWO_PI * ph * 3)) * 1.6) })),
};

function addSfxEvent(out, event, sr, totalFrames, rng) {
  const key = typeof event?.type === 'string' ? event.type.trim().toLowerCase() : '';
  const sfxType = key && (SFX_TYPES.includes(key) ? key : Object.entries(SFX_ALIASES).find(([, re]) => re.test(key))?.[0]);
  const gain = Number.isFinite(event?.gain) ? clamp(event.gain, 0, 2.5) : 1.0;
  if (sfxType && gain > 0) SFX_SYNTH[sfxType](out, Number.isFinite(event.time) ? Math.max(0, event.time) : 0, gain, sr, totalFrames, rng);
}

/* ============================================================================
 * Beat Energy Envelope (30 Hz normalized 0..1) & Main Track Synthesizer
 * ============================================================================ */

export function computeBeatEnergy(samples, duration, sampleRate = 44100, channels = 2, hz = 30) {
  const safeDur = Math.max(0.05, Number(duration) || 0.05);
  const count = Math.max(1, Math.ceil(safeDur * hz));
  const raw = new Float32Array(count);
  const totalFrames = Math.floor(samples.length / channels);
  const framesPerBin = sampleRate / hz;
  const lpAlpha = clamp((TWO_PI * 190) / (TWO_PI * 190 + sampleRate), 0.005, 0.2);

  let lp = 0, maxVal = 0;
  for (let b = 0; b < count; b++) {
    const start = Math.floor(b * framesPerBin);
    const end = Math.min(totalFrames, Math.max(start + 1, Math.floor((b + 1) * framesPerBin)));
    let sumSq = 0, lowSq = 0;
    for (let f = start; f < end; f++) {
      const mono = channels === 2 ? (samples[f * 2] + samples[f * 2 + 1]) * 0.5 : samples[f * channels];
      lp += lpAlpha * (mono - lp);
      sumSq += mono * mono;
      lowSq += lp * lp;
    }
    const n = end - start;
    if (n > 0) maxVal = Math.max(maxVal, (raw[b] = Math.sqrt(sumSq / n) * 0.55 + Math.sqrt(lowSq / n) * 0.75));
  }

  const beatEnergy = new Array(count);
  if (maxVal < 1e-6) return beatEnergy.fill(0);
  const sorted = Float32Array.from(raw).sort();
  const refPeak = Math.max(sorted[Math.floor(sorted.length * 0.96)] || maxVal, maxVal * 0.65, 1e-5);
  let smoothed = 0;
  for (let b = 0; b < count; b++) {
    const norm = clamp(raw[b] / refPeak, 0, 1);
    smoothed = norm > smoothed ? smoothed * 0.25 + norm * 0.75 : smoothed * 0.62 + norm * 0.38;
    beatEnergy[b] = Math.round(clamp(smoothed, 0, 1) * 10000) / 10000;
  }
  return beatEnergy;
}

export function synthesizeTrack({ duration, style = 'pop-128', bpm, cuts = [], sfxEvents = [], sampleRate = 44100 } = {}) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 1.0;
  const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.floor(sampleRate) : 44100;
  const normalizedStyle = BGM_STYLES.includes(style) ? style : 'pop-128';
  const customBpm = Number.isFinite(bpm) && bpm >= 20 && bpm <= 300 ? bpm : null;
  const totalFrames = Math.max(1, Math.ceil(safeDuration * sr));
  const drums = new Float32Array(totalFrames * 2);
  const music = new Float32Array(totalFrames * 2);
  const sfxBuf = new Float32Array(totalFrames * 2);
  const rng = createRng(0xC0DE909 ^ Math.floor(safeDuration * 1000));

  const cfg = BGM_CONFIGS[normalizedStyle];
  const effectiveBpm = cfg ? (customBpm ?? cfg.bpm) : (customBpm ?? 0);
  if (cfg) {
    const activeCfg = effectiveBpm === cfg.bpm ? cfg : { ...cfg, bpm: effectiveBpm };
    renderPattern({ drums, music, duration: safeDuration, sr, totalFrames, rng, cfg: activeCfg });
  }

  if (normalizedStyle !== 'none' && Array.isArray(cuts)) {
    const hitType = normalizedStyle === 'cyber-120' ? 'drop' : 'pop';
    for (const cutTime of cuts) {
      if (!Number.isFinite(cutTime) || cutTime <= 0.12 || cutTime >= safeDuration - 0.08) continue;
      addSfxEvent(sfxBuf, { time: Math.max(0, cutTime - 0.16), type: 'whoosh', gain: 0.24 }, sr, totalFrames, rng);
      addSfxEvent(sfxBuf, { time: cutTime, type: hitType, gain: 0.22 }, sr, totalFrames, rng);
    }
  }
  for (const ev of Array.isArray(sfxEvents) ? sfxEvents : []) if (ev) addSfxEvent(sfxBuf, ev, sr, totalFrames, rng);

  const samples = new Float32Array(totalFrames * 2);
  const fadeIn = Math.min(totalFrames >> 3, Math.floor(0.06 * sr));
  const fadeOut = Math.min(totalFrames >> 2, Math.floor(0.35 * sr));
  const bgmMaster = normalizedStyle === 'lofi-88' ? 0.85 : 0.78;
  const hpAlpha = (1 / (TWO_PI * 30)) / (1 / (TWO_PI * 30) + 1 / sr);
  let inL = 0, outL = 0, inR = 0, outR = 0;

  for (let i = 0; i < totalFrames; i++) {
    const env = i < fadeIn ? i / fadeIn : i > totalFrames - fadeOut ? (totalFrames - i) / fadeOut : 1;
    const p = i * 2;
    const rawL = (drums[p] + music[p]) * bgmMaster * env + sfxBuf[p];
    const rawR = (drums[p + 1] + music[p + 1]) * bgmMaster * env + sfxBuf[p + 1];
    outL = hpAlpha * (outL + rawL - inL);
    inL = rawL;
    outR = hpAlpha * (outR + rawR - inR);
    inR = rawR;
    samples[p] = outL === 0 ? 0 : Math.tanh(outL * 1.12) * 0.94;
    samples[p + 1] = outR === 0 ? 0 : Math.tanh(outR * 1.12) * 0.94;
  }

  return {
    samples, channels: 2, sampleRate: sr, bpm: effectiveBpm,
    beatEnergy: computeBeatEnergy(samples, safeDuration, sr, 2, 30),
  };
}
