import fs from 'node:fs';
import path from 'node:path';

export const BGM_STYLES = ['pop-128', 'cyber-120', 'lofi-88', 'arcade-136', 'ambient-drone', 'vibe-112', 'none'];
export const SFX_TYPES = [
  'pop', 'boing', 'whoosh', 'drop', 'click', 'sparkle', 'ding', 'glitch', 'alarm',
  'chime', 'swell', 'tick', 'bell', 'pluck', 'soft-piano', 'hush', 'page', 'gear', 'sub-drop',
  'shatter', 'rewind', 'clatter', 'spark',
];

const TWO_PI = Math.PI * 2;
const STYLE_BPM = { 'pop-128': 128, 'cyber-120': 120, 'lofi-88': 88, 'arcade-136': 136, 'ambient-drone': 60, 'vibe-112': 112.5, none: 0 };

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

/** Write Float32Array interleaved samples (mono or stereo) as 16-bit PCM WAV in 64 KB chunks. */
export function writeWav(filePath, samples, channels = 2, sampleRate = 44100) {
  const ch = Math.max(1, Math.floor(channels));
  const sr = Math.max(8000, Math.floor(sampleRate));
  const totalSamples = samples?.length || 0;
  const dataSize = totalSamples * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVEfmt ', 8, 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(ch, 22);
  header.writeUInt32LE(sr, 24);
  header.writeUInt32LE(sr * ch * 2, 28);
  header.writeUInt16LE(ch * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  const dir = path.dirname(filePath);
  if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });

  const CHUNK_SAMPLES = 32768; // 64 KB per write
  const chunk = Buffer.allocUnsafe(Math.min(CHUNK_SAMPLES, Math.max(1, totalSamples)) * 2);
  const fd = fs.openSync(filePath, 'w');
  try {
    fs.writeSync(fd, header, 0, 44);
    for (let offset = 0; offset < totalSamples; offset += CHUNK_SAMPLES) {
      const count = Math.min(CHUNK_SAMPLES, totalSamples - offset);
      for (let i = 0; i < count; i++) {
        const s = samples[offset + i];
        const raw = Number.isFinite(s) ? clamp(s, -1, 1) : 0;
        chunk.writeInt16LE(clamp(Math.round(raw * (raw < 0 ? 32768 : 32767)), -32768, 32767), i * 2);
      }
      fs.writeSync(fd, chunk, 0, count * 2);
    }
  } finally {
    fs.closeSync(fd);
  }
  return filePath;
}

/** Write interleaved stereo Float32Array samples as 16-bit PCM WAV in 64 KB chunks. */
export function writeStereoWav(filePath, samples, sampleRate = 44100) {
  return writeWav(filePath, samples, 2, sampleRate);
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

function renderAmbientDrone({ drums, music, duration, sr, totalFrames, bpm = 60 }) {
  const safeBpm = Number.isFinite(bpm) && bpm >= 20 ? bpm : 60;
  const beat = 60 / safeBpm;
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur) + 1;
  const swellPeriod = beat * 2;

  // 1) Continuous warm sub-bass drone with slow cinema breathing LFO
  const rootHz = midiToFreq(38); // D2 = 73.42 Hz
  const fifthHz = midiToFreq(45); // A2 = 110.0 Hz
  const subHz = rootHz * 0.5;
  let pRootL = 0, pRootR = 0, pFifthL = 0, pFifthR = 0, pSub = 0;
  for (let i = 0; i < totalFrames; i++) {
    const t = i / sr;
    const breath = 0.36 + 0.64 * (0.5 - 0.5 * Math.cos((TWO_PI * t) / swellPeriod));
    const drift = 1 + 0.0012 * Math.sin(TWO_PI * 0.11 * t);
    pRootL = (pRootL + (rootHz * drift) / sr) % 1;
    pRootR = (pRootR + (rootHz / drift) / sr) % 1;
    pFifthL = (pFifthL + (fifthHz * 1.0018) / sr) % 1;
    pFifthR = (pFifthR + (fifthHz / 1.0018) / sr) % 1;
    pSub = (pSub + subHz / sr) % 1;
    const sub = Math.sin(TWO_PI * pSub) * 0.11;
    const dL = Math.sin(TWO_PI * pRootL) * 0.22 + Math.sin(TWO_PI * pFifthL) * 0.11 + sub;
    const dR = Math.sin(TWO_PI * pRootR) * 0.22 + Math.sin(TWO_PI * pFifthR) * 0.11 + sub;
    music[i * 2] += dL * breath;
    music[i * 2 + 1] += dR * breath;
  }

  // 2) Slow evolving harmonic fifths & suspended chords (~8s tail) + crystal bell pulses
  const chords = [
    { notes: [50, 57, 62, 64], bells: [74, 81, 76] },
    { notes: [46, 53, 58, 62], bells: [77, 81, 74] },
    { notes: [48, 55, 60, 64], bells: [79, 84, 76] },
    { notes: [45, 52, 57, 62], bells: [76, 81, 74] },
  ];
  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart > duration) break;
    const chord = chords[bar % chords.length];
    const padDur = Math.min(Math.max(1.5, duration - barStart + 0.25), 8.2);
    chord.notes.forEach((midi, idx) => {
      const pan = ((idx / Math.max(1, chord.notes.length - 1)) * 2 - 1) * 0.58;
      addOscNote(music, barStart + idx * 0.06, sr, totalFrames, midiToFreq(midi),
        (t, _u, i, len) => {
          const att = Math.min(1, t / 0.55);
          const relSamples = Math.min(len >> 2, Math.floor(0.45 * sr));
          const rel = relSamples > 0 && i > len - relSamples ? (len - i) / relSamples : 1;
          return att * rel * Math.exp(-t / 7.8);
        },
        {
          dur: padDur, gain: 0.095, pan, haasMs: 4.5, detune: 1.0035,
          cutoff: (t) => 380 + 520 * Math.exp(-t / 3.2),
          wave: (ph) => Math.sin(TWO_PI * ph) * 0.72 + (1 - 4 * Math.abs(ph - 0.5)) * 0.28,
        });
    });

    // Subtle felt sub-pulse on beat 0 and beat 2 for quiet cinematic gravity
    for (const beatOff of [0, 2]) {
      const tPulse = barStart + beatOff * beat;
      if (tPulse <= duration) {
        addKick(drums, tPulse, sr, totalFrames, {
          gain: beatOff === 0 ? 0.36 : 0.24, startHz: 86, endHz: 42, pitchDecay: 0.055,
          ampDecay: 0.24, dur: 0.42, clickGain: 0, drive: 1.05,
        });
      }
    }

    // Gentle crystal bell pulses
    const bellOffsets = [0.5, 2.25, 3.5];
    bellOffsets.forEach((bo, k) => {
      const tb = barStart + bo * beat;
      if (tb > duration) return;
      const freq = midiToFreq(chord.bells[k % chord.bells.length]);
      addOscNote(music, tb, sr, totalFrames, freq, (t) => (t < 0.006 ? t / 0.006 : 1) * Math.exp(-t / 1.45), {
        dur: Math.min(2.6, Math.max(0.5, duration - tb + 0.1)),
        gain: 0.058, pan: k === 0 ? -0.45 : k === 1 ? 0.48 : -0.15, haasMs: 3.5,
        wave: (ph, t) => Math.sin(TWO_PI * ph) * 0.76
          + Math.sin(TWO_PI * ph * 2) * 0.18 * Math.exp(-t / 0.42)
          + Math.sin(TWO_PI * ph * 3) * 0.06 * Math.exp(-t / 0.18),
      });
    });
  }
}

function addDarkPianoNote(out, t0, sr, totalFrames, midi, {
  dur = 1.2, gain = 0.15, pan = 0, brightness = 1900, haasMs = 3.2,
} = {}) {
  const freq = midiToFreq(midi);
  addOscNote(out, t0, sr, totalFrames, freq,
    (t, _u, i, len) => {
      const att = t < 0.007 ? t / 0.007 : 1;
      const relSamples = Math.min(len >> 2, Math.floor(0.06 * sr));
      const rel = relSamples > 0 && i > len - relSamples ? (len - i) / relSamples : 1;
      return att * rel * Math.exp(-t / Math.max(0.24, dur * 0.56));
    },
    {
      dur, gain, pan, haasMs, detune: 1.0012,
      cutoff: (t) => 340 + brightness * Math.exp(-t / 0.26),
      wave: (ph, t) => Math.sin(TWO_PI * ph) * 0.66
        + Math.sin(TWO_PI * ph * 2) * 0.24 * Math.exp(-t / 0.48)
        + Math.sin(TWO_PI * ph * 3) * 0.11 * Math.exp(-t / 0.24)
        + Math.sin(TWO_PI * ph * 4) * 0.05 * Math.exp(-t / 0.11),
    });
  // Soft felt hammer body click
  addOscNote(out, t0, sr, totalFrames, 158,
    (t) => (t < 0.0025 ? t / 0.0025 : 1) * Math.exp(-t / 0.013),
    { dur: 0.036, gain: gain * 0.16, pan: pan * 0.6, wave: 'sine' });
}

function addRimshot(out, t0, sr, totalFrames, rng, { gain = 0.34, pan = 0.04 } = {}) {
  const [gL, gR] = panGains(pan);
  let prev = 0;
  renderFrames(t0, sr, totalFrames, 0.085, (t, _i, p) => {
    const n = rng() * 2 - 1;
    const snap = (n - 0.82 * prev) * Math.exp(-t / 0.0045) * 0.52;
    prev = n;
    const wood = Math.sin(TWO_PI * 840 * t) * Math.exp(-t / 0.014) * 0.58
      + Math.sin(TWO_PI * 1690 * t) * Math.exp(-t / 0.008) * 0.34
      + Math.sin(TWO_PI * 390 * t) * Math.exp(-t / 0.022) * 0.28;
    const val = (snap + wood) * gain;
    out[p] += val * gL;
    out[p + 1] += val * gR;
  });
}

function applySpatialDelayReverb(buf, sr, totalFrames, beatSec) {
  // 1) Stereo ping-pong dotted-eighth / eighth spatial delay with warm lowpass damping
  const dL = Math.max(64, Math.round(beatSec * 0.75 * sr));
  const dR = Math.max(64, Math.round(beatSec * 0.5 * sr));
  const ringL = new Float32Array(dL);
  const ringR = new Float32Array(dR);
  let idxL = 0, idxR = 0, lpDL = 0, lpDR = 0;

  // 2) Soft 4-tap early/diffused stereo reverb (prime lengths in ms)
  const tapLens = [0.029, 0.043, 0.067, 0.097].map((s) => Math.max(32, Math.round(s * sr)));
  const combs = tapLens.map((len) => ({ buf: new Float32Array(len), idx: 0, lp: 0, len }));
  const combFb = [0.56, 0.52, 0.48, 0.44];

  for (let i = 0; i < totalFrames; i++) {
    const p = i * 2;
    const inL = buf[p];
    const inR = buf[p + 1];

    const tapL = ringL[idxL];
    const tapR = ringR[idxR];
    lpDL += 0.24 * (tapL - lpDL);
    lpDR += 0.24 * (tapR - lpDR);
    ringL[idxL] = inL * 0.36 + lpDR * 0.38;
    ringR[idxR] = inR * 0.36 + lpDL * 0.38;
    if (++idxL >= dL) idxL = 0;
    if (++idxR >= dR) idxR = 0;

    const monoIn = (inL + inR) * 0.5 + (lpDL + lpDR) * 0.22;
    let revL = 0, revR = 0;
    for (let c = 0; c < 4; c++) {
      const cb = combs[c];
      const y = cb.buf[cb.idx];
      cb.lp += 0.32 * (y - cb.lp);
      cb.buf[cb.idx] = monoIn + cb.lp * combFb[c];
      if (++cb.idx >= cb.len) cb.idx = 0;
      if (c % 2 === 0) revL += cb.lp;
      else revR += cb.lp;
    }

    buf[p] = inL + lpDL * 0.34 + revL * 0.14 + revR * 0.05;
    buf[p + 1] = inR + lpDR * 0.34 + revR * 0.14 + revL * 0.05;
  }
}

function renderVibe112Into({ drums, music, duration, sr, totalFrames, bpm = 112.5, rng }) {
  const safeBpm = Number.isFinite(bpm) && bpm >= 20 && bpm <= 300 ? bpm : 112.5;
  const beat = 60 / safeBpm;
  const step16 = beat / 4;
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur) + 1;
  // First ~4.27s (2 bars at 112.5 BPM) enters with restrained dark suspense, then groove blooms
  const introBars = duration >= 7.5 ? 2 : (duration >= 4.5 ? 1 : 0);

  // Iconic F minor intellectual suspense progression: Fm9 -> DbMaj7 -> Eb6 -> Cm7
  const chords = [
    { root: 41, pad: [53, 56, 60, 67], piano: [53, 60, 63, 67], arp: [72, 68, 67, 65, 67, 68, 72, 75], hi: [84, 80, 79, 77] },
    { root: 37, pad: [49, 53, 56, 60], piano: [49, 56, 60, 65], arp: [72, 68, 65, 61, 65, 68, 72, 73], hi: [84, 80, 77, 73] },
    { root: 39, pad: [51, 55, 58, 60], piano: [51, 58, 60, 67], arp: [70, 67, 63, 60, 63, 67, 70, 72], hi: [82, 79, 75, 72] },
    { root: 36, pad: [48, 51, 55, 58], piano: [48, 55, 58, 63], arp: [70, 67, 63, 60, 63, 67, 70, 67], hi: [82, 79, 75, 79] },
  ];

  // Separate melodic bus (piano + strings) for spatial ping-pong delay + soft reverb
  const melodic = new Float32Array(totalFrames * 2);

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart > duration) break;
    const chord = chords[bar % chords.length];
    const isIntro = bar < introBars;
    const isLift = bar >= introBars + 2;
    const isClimax = bar >= introBars + 6;
    const phrase = Math.floor(bar / 4);
    const barEnergy = isIntro ? (0.68 + 0.16 * (bar / Math.max(1, introBars))) : (isClimax ? 1.06 : isLift ? 1.0 : 0.92);

    // 1) Dark atmospheric string pad underneath
    const padDur = Math.min(barDur * 1.06, Math.max(0.6, duration - barStart + 0.2));
    const padCutoff = isIntro ? 540 + bar * 150 : (isLift ? 1080 : 860);
    chord.pad.forEach((midi, idx) => {
      const pan = ((idx / Math.max(1, chord.pad.length - 1)) * 2 - 1) * 0.62;
      addOscNote(melodic, barStart + idx * 0.02, sr, totalFrames, midiToFreq(midi),
        (t, _u, i, len) => {
          const att = Math.min(1, t / 0.36);
          const relSamples = Math.min(len >> 2, Math.floor(0.28 * sr));
          const rel = relSamples > 0 && i > len - relSamples ? (len - i) / relSamples : 1;
          return att * rel;
        },
        {
          dur: padDur,
          gain: (isIntro ? 0.048 : isLift ? 0.068 : 0.056),
          pan,
          haasMs: 4.2,
          detune: 1.0038,
          cutoff: (t) => padCutoff * (0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, t / Math.max(0.2, padDur)))),
          wave: (ph) => (ph * 2 - 1) * 0.54 + (1 - 4 * Math.abs(ph - 0.5)) * 0.46,
          minAlpha: 0.006,
          maxAlpha: 0.45,
        });
    });

    // 2) Modern dark piano chord anchor (gentle staggered roll on bar downbeat)
    chord.piano.forEach((midi, idx) => {
      const tChord = barStart + idx * 0.015;
      if (tChord > duration) return;
      const pan = ((idx / Math.max(1, chord.piano.length - 1)) * 2 - 1) * 0.46;
      addDarkPianoNote(melodic, tChord, sr, totalFrames, midi, {
        dur: Math.min(barDur * 0.92, Math.max(0.45, duration - tChord + 0.15)),
        gain: (idx === 0 ? 0.125 : 0.095) * barEnergy,
        pan,
        brightness: isIntro ? 1150 : (isLift ? 2150 : 1750),
      });
    });

    // Syncopated piano re-strike on beat 2.5 (step 10) for forward propulsion
    const tRestrike = barStart + 10 * step16;
    if (!isIntro && tRestrike <= duration) {
      [chord.piano[1], chord.piano[3]].forEach((midi, idx) => {
        addDarkPianoNote(melodic, tRestrike + idx * 0.01, sr, totalFrames, midi, {
          dur: beat * 1.45,
          gain: 0.075 * barEnergy,
          pan: idx === 0 ? -0.34 : 0.36,
          brightness: 1850,
        });
      });
    }

    // 3) Hypnotic F-minor dark piano ostinato motif (drives emotional tension)
    const arpSteps = isIntro ? [0, 3, 6, 10, 12] : [0, 2, 3, 6, 8, 10, 12, 14];
    arpSteps.forEach((s, k) => {
      const tNote = barStart + s * step16;
      if (tNote > duration) return;
      const noteMidi = chord.arp[(k + (phrase % 2 === 1 ? 1 : 0)) % chord.arp.length];
      addDarkPianoNote(melodic, tNote, sr, totalFrames, noteMidi, {
        dur: isIntro ? beat * 1.35 : step16 * 3.1,
        gain: (s % 4 === 0 ? 0.125 : 0.092) * barEnergy,
        pan: (k % 2 === 0 ? -0.32 : 0.34),
        brightness: isIntro ? 1350 : (s % 4 === 0 ? 2450 : 1950),
      });
    });

    // Shimmering upper-octave piano counter-melody once groove opens up
    if (isLift) {
      const hiHits = isClimax ? [0, 6, 10, 14] : [0, 10];
      hiHits.forEach((s, k) => {
        const tHi = barStart + s * step16;
        if (tHi > duration) return;
        const midiHi = chord.hi[(k + phrase) % chord.hi.length];
        addDarkPianoNote(melodic, tHi, sr, totalFrames, midiHi, {
          dur: beat * 1.65,
          gain: (k === 0 ? 0.078 : 0.058),
          pan: k % 2 === 0 ? 0.42 : -0.4,
          brightness: 2800,
        });
      });
    }

    // 4) Warm thick Sub-Bass (dry into music bus for tight low end)
    const bassPattern = isIntro ? [[0, 14]] : (isLift ? [[0, 6], [6, 4], [10, 6]] : [[0, 10], [10, 6]]);
    for (const [s, lenSteps] of bassPattern) {
      const tBass = barStart + s * step16;
      if (tBass > duration) break;
      const bDur = Math.min(lenSteps * step16 * 0.96, Math.max(0.18, duration - tBass + 0.05));
      const rootHz = midiToFreq(chord.root);
      addOscNote(music, tBass, sr, totalFrames, rootHz,
        (t, _u, i, len) => {
          const att = t < 0.012 ? t / 0.012 : 1;
          const relSamples = Math.min(len >> 2, Math.floor(0.035 * sr));
          const rel = relSamples > 0 && i > len - relSamples ? (len - i) / relSamples : 1;
          return att * rel * Math.exp(-t / Math.max(0.45, bDur * 1.45));
        },
        {
          dur: bDur,
          gain: (isIntro ? 0.25 : 0.34) * (s === 0 ? 1 : 0.86),
          cutoff: isIntro ? 220 : 320,
          wave: (ph) => Math.sin(TWO_PI * ph) * 0.72 + (1 - 4 * Math.abs(ph - 0.5)) * 0.28,
          postMix: (filt, subPh) => Math.tanh((filt * 0.68 + Math.sin(subPh) * 0.48) * 1.38),
        });
    }

    // 5) Modern Deep Electronic Drums (Kick + Crisp Rim/Snare + 16th Hi-Hat groove)
    for (let s = 0; s < 16; s++) {
      const t = barStart + s * step16;
      if (t > duration) break;

      if (isIntro) {
        // Restrained deep cinematic heartbeat pulse in the first ~4s
        if (s === 0 || s === 8) {
          addKick(drums, t, sr, totalFrames, {
            gain: s === 0 ? 0.52 : 0.38, startHz: 112, endHz: 42,
            pitchDecay: 0.042, ampDecay: 0.16, dur: 0.3, clickGain: 0.05, drive: 1.2,
          });
        }
        if (s % 4 === 2) {
          addHiHat(drums, t, sr, totalFrames, rng, { gain: 0.048, dur: 0.042, pan: s % 8 === 2 ? -0.18 : 0.18 });
        }
        if (bar === introBars - 1 && (s === 12 || s === 14)) {
          addRimshot(drums, t, sr, totalFrames, rng, { gain: s === 12 ? 0.22 : 0.3, pan: s === 12 ? -0.1 : 0.12 });
        }
      } else {
        // Deep punchy modern kick locking every quarter beat + syncopated turnaround ghost
        if (s === 0 || s === 4 || s === 8 || s === 12) {
          addKick(drums, t, sr, totalFrames, {
            gain: s === 0 || s === 8 ? 0.84 : 0.74,
            startHz: 156, endHz: 43, pitchDecay: 0.036, ampDecay: 0.145, dur: 0.28, clickGain: 0.16, drive: 1.55,
          });
        } else if ((bar % 2 === 1 && s === 14) || (isLift && bar % 4 === 3 && s === 10)) {
          addKick(drums, t, sr, totalFrames, {
            gain: 0.48, startHz: 138, endHz: 46, pitchDecay: 0.03, ampDecay: 0.11, dur: 0.2, clickGain: 0.1, drive: 1.35,
          });
        }

        // Crisp rimshot + tight electronic snare on beats 2 & 4
        if (s === 4 || s === 12) {
          addRimshot(drums, t, sr, totalFrames, rng, { gain: 0.36, pan: s === 4 ? -0.05 : 0.06 });
          addSnare(drums, t, sr, totalFrames, rng, { gain: 0.29, bodyHz: 185, dur: 0.165, snappy: 0.74, tone: 0.34 });
        } else if (bar % 4 === 3 && s === 15) {
          addRimshot(drums, t, sr, totalFrames, rng, { gain: 0.2, pan: 0.16 });
        }

        // Crisp 16th hi-hat pocket with stereo shimmer + open-hat lifts
        const isOpen = s === 14 || (isLift && s === 6);
        const hatVel = isOpen ? 0.135 : (s % 4 === 2 ? 0.115 : (s % 2 === 0 ? 0.075 : 0.052));
        const hatPan = isOpen ? 0.26 : (s % 2 === 0 ? -0.22 : 0.2);
        addHiHat(drums, t, sr, totalFrames, rng, {
          gain: hatVel * (isClimax ? 1.12 : 1.0),
          dur: isOpen ? 0.17 : 0.048,
          open: isOpen,
          pan: hatPan,
        });
      }
    }
  }

  // Apply lush spatial ping-pong delay + soft reverb to piano & strings, then merge into music bus
  applySpatialDelayReverb(melodic, sr, totalFrames, beat);
  for (let i = 0; i < totalFrames * 2; i++) {
    music[i] += melodic[i];
  }

  // Beat-locked sidechain ducking so the kick punches cleanly & beatEnergy tracks every beat
  const introEndFrame = Math.floor(introBars * barDur * sr);
  for (let i = 0; i < totalFrames; i++) {
    const t = i / sr;
    const inIntro = i < introEndFrame;
    const scPeriod = inIntro ? beat * 2 : beat;
    const scDepth = inIntro ? 0.16 : 0.38;
    const scTau = inIntro ? 0.16 : 0.13;
    const duck = 1 - scDepth * Math.exp(-(t % scPeriod) / scTau);
    music[i * 2] *= duck;
    music[i * 2 + 1] *= duck;
  }
}

/**
 * Synthesize the standalone 112.5 BPM "vibe-112" modern dark piano + strings + sub-bass + electronic drums track.
 * Pure JS, zero dependencies, 100% deterministic stereo PCM + 30Hz beatEnergy envelope.
 */
export function renderVibe112(totalSec = 8, sampleRate = 44100, bpmOverride = undefined) {
  return synthesizeTrack({
    duration: totalSec,
    style: 'vibe-112',
    bpm: bpmOverride,
    sampleRate,
  });
}

/* ============================================================================
 * Musical Key / Note Resolution, Rotate Seeds & Hush Silence Envelope
 * ============================================================================ */

const NOTE_SEMITONES = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const MAJOR_PENTATONIC = [0, 2, 4, 7, 9];
const MINOR_PENTATONIC = [0, 3, 5, 7, 10];
const PITCH_STR_RE = /^([A-Ga-g])([#b]?)(-?\d)$/;

function hashString32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Resolve exact Hz frequency from an explicit pitch string (e.g. "F4", "C#5", "Bb3"),
 * a pentatonic scale degree integer (0, 1, 2, ...), or the active musicKey + fallback degree.
 */
export function resolveNoteFreq(note, key = 'F', defaultOctave = 4, fallbackDegree = 0) {
  if (typeof note === 'string') {
    const m = PITCH_STR_RE.exec(note.trim());
    if (m) {
      const name = m[1].toUpperCase() + m[2];
      const oct = parseInt(m[3], 10);
      const semi = NOTE_SEMITONES[name] ?? NOTE_SEMITONES[m[1].toUpperCase()] ?? 5;
      return midiToFreq((oct + 1) * 12 + semi);
    }
  }
  const cleanKey = typeof key === 'string' && key.trim() ? key.trim() : 'F';
  const isMinor = cleanKey.endsWith('m');
  const rootName = isMinor ? cleanKey.slice(0, -1) : cleanKey;
  const rootNorm = rootName.length > 0 ? rootName[0].toUpperCase() + rootName.slice(1) : 'F';
  const rootSemi = NOTE_SEMITONES[rootNorm] ?? 5; // default F
  const scale = isMinor ? MINOR_PENTATONIC : MAJOR_PENTATONIC;
  const deg = (typeof note === 'number' && Number.isFinite(note))
    ? Math.round(note)
    : (typeof note === 'string' && /^-?\d+$/.test(note.trim()) ? parseInt(note.trim(), 10) : Math.round(fallbackDegree || 0));
  const octShift = Math.floor(deg / scale.length);
  const idx = ((deg % scale.length) + scale.length) % scale.length;
  const midi = (defaultOctave + 1 + octShift) * 12 + rootSemi + scale[idx];
  return midiToFreq(midi);
}

function buildSfxVariation(sfxType, occ, rotateEnabled) {
  const effectiveOcc = rotateEnabled ? occ : 0;
  const seed = (hashString32(sfxType) ^ Math.imul(effectiveOcc + 1, 0x9E3779B1)) >>> 0;
  const rng = createRng(seed);
  if (!rotateEnabled || occ === 0) {
    return { rng, pitchMul: 1, tunedPitchMul: 1, filterMul: 1, panJitter: 0, occ: effectiveOcc };
  }
  const pitchCents = (rng() * 2 - 1) * 38;
  const tunedCents = (rng() * 2 - 1) * 4.5;
  const filterMul = 0.86 + rng() * 0.28;
  const panJitter = (rng() * 2 - 1) * 0.16;
  return {
    rng,
    pitchMul: Math.pow(2, pitchCents / 1200),
    tunedPitchMul: Math.pow(2, tunedCents / 1200),
    filterMul,
    panJitter,
    occ: effectiveOcc,
  };
}

/**
 * Apply absolute digital silence ("hush") slots to an interleaved stereo buffer in-place:
 * 0.12s cosine fade-out -> exact 0.0 digital silence -> 0.25s cosine fade-in.
 */
export function applyHushEnvelope(stereoSamples, hushWindows, sampleRate = 44100) {
  if (!stereoSamples || !Array.isArray(hushWindows) || hushWindows.length === 0) return stereoSamples;
  const totalFrames = Math.floor(stereoSamples.length / 2);
  if (totalFrames <= 0) return stereoSamples;
  const sr = Math.max(8000, Math.floor(sampleRate));

  const windows = [];
  for (const w of hushWindows) {
    if (!w || typeof w !== 'object') continue;
    const rawStart = [w.start, w.timeSec, w.time].find((v) => typeof v === 'number' && Number.isFinite(v));
    if (rawStart === undefined) continue;
    const hStart = Math.max(0, rawStart);
    const rawDur = [w.durationSec, w.duration].find((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const hDur = rawDur ?? 2.2;
    const fadeOut = Math.min(0.12, hDur * 0.25);
    const fadeIn = Math.min(0.25, hDur * 0.35);
    const hEnd = hStart + hDur;
    const silStart = hStart + fadeOut;
    const silEnd = Math.max(silStart, hEnd - fadeIn);
    windows.push({ hStart, hEnd, fadeOut, fadeIn, silStart, silEnd });
  }
  if (windows.length === 0) return stereoSamples;

  for (const w of windows) {
    const fStart = Math.max(0, Math.floor(w.hStart * sr));
    const fEnd = Math.min(totalFrames, Math.ceil(w.hEnd * sr));
    for (let f = fStart; f < fEnd; f++) {
      const t = f / sr;
      let gain = 1;
      if (t >= w.silStart && t <= w.silEnd) {
        gain = 0;
      } else if (t >= w.hStart && t < w.silStart && w.fadeOut > 0) {
        gain = 0.5 * (1 + Math.cos(Math.PI * ((t - w.hStart) / w.fadeOut)));
      } else if (t > w.silEnd && t < w.hEnd && w.fadeIn > 0) {
        gain = 0.5 * (1 - Math.cos(Math.PI * ((t - w.silEnd) / w.fadeIn)));
      }
      const p = f * 2;
      if (gain <= 1e-6) {
        stereoSamples[p] = 0;
        stereoSamples[p + 1] = 0;
      } else if (gain < 1) {
        stereoSamples[p] *= gain;
        stereoSamples[p + 1] *= gain;
      }
    }
  }
  return stereoSamples;
}

/* ============================================================================
 * Table-Driven Sound Effects (SFX) Synthesizers
 * ============================================================================ */

const SFX_ALIASES = {
  whoosh: /whoosh|swipe|sweep/,
  swell: /swell|riser|breath/,
  pop: /pop|bubble/,
  boing: /boing|spring|bounce/,
  drop: /water|droplet/,
  'sub-drop': /sub-?drop|boom|impact|hit|thud/,
  click: /click|type|key|tap/,
  tick: /tick|escapement|metronome/,
  sparkle: /sparkle|shimmer|magic|confetti/,
  ding: /ding|success/,
  chime: /chime/,
  bell: /bell|glock|celesta/,
  pluck: /pluck|harp|pizz/,
  'soft-piano': /soft-?piano|piano|felt/,
  page: /page|paper|rustle|turn/,
  gear: /gear|ratchet|cog|mech/,
  hush: /hush|silence|mute/,
  glitch: /glitch|zap|static/,
  alarm: /alarm|beep|alert|warn/,
};

const SFX_SYNTH = {
  pop: (out, t0, g, sr, tf, ctx) => addOscNote(out, t0, sr, tf,
    (_t, u) => 260 * ctx.pitchMul * Math.pow(3.6, Math.pow(u, 0.52)),
    (t, u) => (t < 0.004 ? t / 0.004 : 1) * Math.pow(1 - u, 1.8) * Math.exp(-t / 0.065),
    { dur: 0.145, gain: 0.62 * g, pan: ctx.panJitter, wave: (ph, _t, u) => Math.sin(TWO_PI * ph) * 0.85 + Math.sin(TWO_PI * ph * 2) * 0.2 * (1 - u) }),

  boing: (out, t0, g, sr, tf, ctx) => addOscNote(out, t0, sr, tf,
    (t) => Math.max(90, (175 + 240 * (1 - Math.exp(-t / 0.085)) + Math.sin(TWO_PI * 19 * t) * 75 * Math.exp(-t / 0.19)) * ctx.pitchMul),
    (t, u) => (t < 0.006 ? t / 0.006 : 1) * Math.exp(-t / 0.16) * (1 - u * 0.25),
    { dur: 0.44, gain: 0.54 * g, pan: (t) => clamp(Math.sin(TWO_PI * 7 * t) * 0.28 + ctx.panJitter, -1, 1), wave: (ph) => Math.sin(TWO_PI * ph) * 0.78 + Math.sin(TWO_PI * ph * 2) * 0.22 }),

  whoosh(out, t0, g, sr, tf, ctx) {
    const { rng, filterMul, panJitter } = ctx;
    let lp = 0, bp = 0;
    renderFrames(t0, sr, tf, 0.34, (t, _i, p) => {
      const u = t / 0.34, arch = Math.sin(Math.PI * u);
      const f = clamp((TWO_PI * (260 + 2900 * Math.pow(arch, 1.3)) * filterMul) / sr, 0.015, 0.72);
      bp += f * ((rng() * 2 - 1) - lp - 0.32 * bp);
      lp += f * bp;
      const val = clamp(bp * 0.85, -1, 1) * Math.pow(arch, 1.45) * 0.56 * g;
      const [gL, gR] = panGains(clamp(-0.68 + 1.36 * u + panJitter, -1, 1));
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },

  // Tactile water droplet: rising resonant sine sweep + delicate secondary ripple
  drop(out, t0, g, sr, tf, ctx) {
    const f0 = 510 * ctx.pitchMul;
    addOscNote(out, t0, sr, tf,
      (_t, u) => f0 * Math.pow(3.15, Math.pow(u, 0.72)),
      (t, u) => (t < 0.0025 ? t / 0.0025 : 1) * Math.exp(-t / 0.046) * (1 - u * 0.35),
      { dur: 0.165, gain: 0.68 * g, pan: clamp(-0.08 + ctx.panJitter, -1, 1), wave: (ph) => Math.sin(TWO_PI * ph) * 0.9 + Math.sin(TWO_PI * ph * 2) * 0.1 });
    addOscNote(out, t0 + 0.072, sr, tf,
      (_t, u) => f0 * 1.72 * Math.pow(2.15, Math.pow(u, 0.68)),
      (t, u) => (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t / 0.032) * (1 - u * 0.4),
      { dur: 0.11, gain: 0.28 * g, pan: clamp(0.18 + ctx.panJitter, -1, 1), wave: 'sine' });
  },

  // Cinematic heavy sub-drop: 90Hz -> 32Hz deep pitch dive + warm low impact thud
  'sub-drop'(out, t0, g, sr, tf, ctx) {
    const { rng, pitchMul, filterMul } = ctx;
    const norm = Math.tanh(1.65);
    addOscNote(out, t0, sr, tf,
      (t) => (32 + 58 * Math.exp(-t / 0.135)) * pitchMul,
      (t, u) => (t < 0.004 ? t / 0.004 : 1) * Math.exp(-t / 0.34) * (1 - u * 0.2),
      { dur: 0.82, gain: 0.78 * g, wave: (ph) => Math.tanh(Math.sin(TWO_PI * ph) * 1.65) / norm });
    let lpL = 0, lpR = 0;
    const alpha = clamp((TWO_PI * 240 * filterMul) / (TWO_PI * 240 * filterMul + sr), 0.005, 0.35);
    renderFrames(t0, sr, tf, 0.22, (t, _i, p) => {
      lpL += alpha * ((rng() * 2 - 1) - lpL);
      lpR += alpha * ((rng() * 2 - 1) - lpR);
      const env = Math.exp(-t / 0.055) * 0.34 * g;
      out[p] += lpL * env;
      out[p + 1] += lpR * env;
    });
  },

  click(out, t0, g, sr, tf, ctx) {
    const { rng, pitchMul, panJitter } = ctx;
    const [gL, gR] = panGains(panJitter);
    let prev = 0;
    renderFrames(t0, sr, tf, 0.05, (t, _i, p) => {
      const n = rng() * 2 - 1, snap = (n - prev) * Math.exp(-t / 0.0022) * 0.45;
      prev = n;
      const tone = (Math.sin(TWO_PI * 2400 * pitchMul * t) * 0.5 + Math.sin(TWO_PI * 4100 * pitchMul * t) * 0.35) * Math.exp(-t / 0.0045);
      const thock = t > 0.007 ? Math.sin(TWO_PI * 680 * pitchMul * (t - 0.007)) * Math.exp(-(t - 0.007) / 0.006) * 0.32 : 0;
      const val = (snap + tone + thock) * 0.65 * g;
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },

  // Crisp watchmaker / brass escapement tick (distinct from mechanical keyboard click)
  tick(out, t0, g, sr, tf, ctx) {
    const { rng, pitchMul, panJitter } = ctx;
    const [gL, gR] = panGains(panJitter);
    const f1 = 2780 * pitchMul, f2 = 4230 * pitchMul, f3 = 6510 * pitchMul;
    let prev = 0;
    renderFrames(t0, sr, tf, 0.068, (t, _i, p) => {
      const n = rng() * 2 - 1;
      const strike = (n - 0.85 * prev) * Math.exp(-t / 0.0014) * 0.38;
      prev = n;
      const brass = Math.sin(TWO_PI * f1 * t) * Math.exp(-t / 0.011) * 0.58
        + Math.sin(TWO_PI * f2 * t) * Math.exp(-t / 0.0075) * 0.34
        + Math.sin(TWO_PI * f3 * t) * Math.exp(-t / 0.0045) * 0.18;
      const val = (strike + brass) * 0.72 * g;
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },

  sparkle: (out, t0, g, sr, tf, ctx) => [84, 88, 91, 95, 100].forEach((m, n) => addOscNote(
    out, t0 + n * 0.046, sr, tf, midiToFreq(m) * ctx.tunedPitchMul,
    (t) => (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t / 0.095) * (0.85 + 0.15 * Math.sin(TWO_PI * 16 * t)),
    { dur: 0.34, gain: 0.27 * g, pan: clamp([-0.62, 0.56, -0.34, 0.64, 0.08][n] + ctx.panJitter * 0.5, -1, 1), haasMs: 4, wave: (ph, t) => Math.sin(TWO_PI * ph) * 0.72 + Math.sin(TWO_PI * ph * 2) * 0.28 * Math.exp(-t / 0.045) },
  )),

  ding: (out, t0, g, sr, tf, ctx) => addOscNote(out, t0, sr, tf, 1046.5 * ctx.tunedPitchMul, (t) => (t < 0.002 ? t / 0.002 : 1), {
    dur: 0.68, gain: 0.56 * g, pan: ctx.panJitter * 0.5,
    wave: (ph, t) => Math.sin(TWO_PI * ph) * Math.exp(-t / 0.24) * 0.65 + Math.sin(TWO_PI * ph * 2) * Math.exp(-t / 0.13) * 0.25
      + Math.sin(TWO_PI * ph * 2.756) * Math.exp(-t / 0.08) * 0.14 + Math.sin(TWO_PI * ph * 4.07) * Math.exp(-t / 0.045) * 0.08,
  }),

  // Glassy cinema harmonic fifth chime (in-key, airy shimmer)
  chime(out, t0, g, sr, tf, ctx) {
    const key = ctx.event?.key || ctx.musicKey || 'F';
    const motif = [0, 2, 4, 3];
    const baseHz = resolveNoteFreq(ctx.event?.note, key, 6, motif[ctx.occ % motif.length]) * ctx.tunedPitchMul;
    addOscNote(out, t0, sr, tf, baseHz,
      (t) => (t < 0.005 ? t / 0.005 : 1) * Math.exp(-t / 0.34) * (0.9 + 0.1 * Math.sin(TWO_PI * 6.5 * t)),
      { dur: 0.92, gain: 0.36 * g, pan: clamp(-0.22 + ctx.panJitter, -1, 1), haasMs: 4.5, wave: (ph, t) => Math.sin(TWO_PI * ph) * 0.76 + Math.sin(TWO_PI * ph * 2) * 0.24 * Math.exp(-t / 0.18) });
    addOscNote(out, t0 + 0.025, sr, tf, baseHz * 1.498,
      (t) => (t < 0.006 ? t / 0.006 : 1) * Math.exp(-t / 0.28),
      { dur: 0.78, gain: 0.24 * g, pan: clamp(0.26 + ctx.panJitter, -1, 1), haasMs: 4.0, wave: 'sine' });
  },

  // Slow cinematic atmospheric air swell (longer warm breath distinct from whoosh)
  swell(out, t0, g, sr, tf, ctx) {
    const { rng, filterMul, panJitter } = ctx;
    const key = ctx.event?.key || ctx.musicKey || 'F';
    const droneHz = resolveNoteFreq(ctx.event?.note, key, 3, 0);
    const dur = Number.isFinite(ctx.event?.durationSec) && ctx.event.durationSec > 0.15 ? Math.min(3.5, ctx.event.durationSec) : 0.92;
    let lp = 0, bp = 0, ph1 = 0, ph2 = 0;
    renderFrames(t0, sr, tf, dur, (t, _i, p) => {
      const u = t / dur;
      const arch = Math.pow(Math.sin(Math.PI * u), 1.55);
      const fc = (180 + 1180 * Math.pow(arch, 1.15)) * filterMul;
      const f = clamp((TWO_PI * fc) / sr, 0.01, 0.65);
      bp += f * ((rng() * 2 - 1) - lp - 0.45 * bp);
      lp += f * bp;
      ph1 = (ph1 + droneHz / sr) % 1;
      ph2 = (ph2 + (droneHz * 1.5) / sr) % 1;
      const air = clamp(bp * 0.7, -1, 1) * 0.62;
      const pad = (Math.sin(TWO_PI * ph1) * 0.24 + Math.sin(TWO_PI * ph2) * 0.14);
      const val = (air + pad) * arch * 0.56 * g;
      const [gL, gR] = panGains(clamp(-0.28 + 0.56 * u + panJitter, -1, 1));
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },

  // In-key orchestral bell / glockenspiel (bright overtones + long tail)
  bell(out, t0, g, sr, tf, ctx) {
    const key = ctx.event?.key || ctx.musicKey || 'F';
    const motif = [0, 2, 4, 3, 1];
    const freq = resolveNoteFreq(ctx.event?.note, key, 5, motif[ctx.occ % motif.length]) * ctx.tunedPitchMul;
    const dur = Number.isFinite(ctx.event?.durationSec) && ctx.event.durationSec > 0.1 ? Math.min(4.0, ctx.event.durationSec) : 1.35;
    addOscNote(out, t0, sr, tf, freq,
      (t, u) => (t < 0.0025 ? t / 0.0025 : 1) * (u > 0.88 ? (1 - u) / 0.12 : 1),
      {
        dur, gain: 0.54 * g, pan: clamp(ctx.panJitter, -1, 1), haasMs: 4.8,
        wave: (ph, t) => Math.sin(TWO_PI * ph) * Math.exp(-t / 0.56) * 0.64
          + Math.sin(TWO_PI * ph * 2.0) * Math.exp(-t / 0.34) * 0.24
          + Math.sin(TWO_PI * ph * 3.0) * Math.exp(-t / 0.19) * 0.12
          + Math.sin(TWO_PI * ph * 5.404) * Math.exp(-t / 0.07) * 0.075,
      });
    // Crisp soft mallet contact ping
    let prev = 0;
    const [gL, gR] = panGains(clamp(ctx.panJitter, -1, 1));
    renderFrames(t0, sr, tf, 0.025, (t, _i, p) => {
      const n = ctx.rng() * 2 - 1;
      const v = (n - 0.7 * prev) * Math.exp(-t / 0.0032) * 0.16 * g;
      prev = n;
      out[p] += v * gL;
      out[p + 1] += v * gR;
    });
  },

  // In-key Karplus-Strong plucked string with exponential acoustic body decay
  pluck(out, t0, g, sr, tf, ctx) {
    const { rng, filterMul, panJitter } = ctx;
    const key = ctx.event?.key || ctx.musicKey || 'F';
    const motif = [0, 1, 2, 4, 3];
    const freq = clamp(resolveNoteFreq(ctx.event?.note, key, 4, motif[ctx.occ % motif.length]) * ctx.tunedPitchMul, 65, 3200);
    const dur = Number.isFinite(ctx.event?.durationSec) && ctx.event.durationSec > 0.1 ? Math.min(3.0, ctx.event.durationSec) : 0.78;
    const delayLen = Math.max(2, Math.round(sr / freq));
    const ring = new Float32Array(delayLen);
    let lp = 0, mean = 0;
    const initAlpha = clamp(0.45 * filterMul, 0.18, 0.85);
    for (let i = 0; i < delayLen; i++) {
      lp += initAlpha * ((rng() * 2 - 1) - lp);
      ring[i] = lp;
      mean += lp;
    }
    mean /= delayLen;
    for (let i = 0; i < delayLen; i++) ring[i] -= mean;

    const loss = clamp(0.9925 + (filterMul - 1) * 0.015, 0.986, 0.9965);
    const [gL, gR] = panGains(clamp(panJitter, -1, 1));
    const haasFrames = Math.max(1, Math.round(0.0032 * sr));
    const startIdx = Math.floor(t0 * sr);
    const len = Math.floor(dur * sr);
    let cursor = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const cur = ring[cursor];
      const nextIdx = (cursor + 1) % delayLen;
      ring[cursor] = 0.5 * (cur + ring[nextIdx]) * loss;
      cursor = nextIdx;
      const env = (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t / 0.42);
      const val = cur * env * 0.88 * g;
      const idxL = startIdx + i;
      const idxR = startIdx + i + haasFrames;
      if (idxL >= 0 && idxL < tf) out[idxL * 2] += val * gL;
      if (idxR >= 0 && idxR < tf) out[idxR * 2 + 1] += val * gR;
    }
  },

  // In-key warm mellow felt soft-piano (dark tone, dual-string micro-detune, soft attack)
  'soft-piano'(out, t0, g, sr, tf, ctx) {
    const key = ctx.event?.key || ctx.musicKey || 'F';
    const motif = [0, 2, 3, 4, 1];
    const freq = resolveNoteFreq(ctx.event?.note, key, 4, motif[ctx.occ % motif.length]) * ctx.tunedPitchMul;
    const dur = Number.isFinite(ctx.event?.durationSec) && ctx.event.durationSec > 0.15 ? Math.min(4.0, ctx.event.durationSec) : 1.25;
    addOscNote(out, t0, sr, tf, freq,
      (t, u) => (t < 0.011 ? t / 0.011 : 1) * Math.exp(-t / (dur * 0.48)) * (u > 0.88 ? (1 - u) / 0.12 : 1),
      {
        dur, gain: 0.62 * g, pan: clamp(ctx.panJitter * 0.7, -1, 1), haasMs: 3.5, detune: 1.0014,
        cutoff: (t) => (360 + 920 * Math.exp(-t / 0.36)) * ctx.filterMul,
        wave: (ph, t) => Math.sin(TWO_PI * ph) * 0.74
          + Math.sin(TWO_PI * ph * 2) * 0.22 * Math.exp(-t / 0.45)
          + Math.sin(TWO_PI * ph * 3) * 0.07 * Math.exp(-t / 0.22),
      });
    // Warm felt hammer thump
    addOscNote(out, t0, sr, tf, 138 * ctx.pitchMul,
      (t) => (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t / 0.016),
      { dur: 0.045, gain: 0.14 * g, pan: clamp(ctx.panJitter * 0.5, -1, 1), wave: 'sine' });
  },

  // Physical foley: crisp paper turn bandpass-filtered noise
  page(out, t0, g, sr, tf, ctx) {
    const { rng, filterMul, panJitter } = ctx;
    let lp = 0, bp = 0;
    renderFrames(t0, sr, tf, 0.32, (t, _i, p) => {
      const u = t / 0.32;
      const lift = Math.exp(-Math.pow((u - 0.18) / 0.12, 2)) * 0.45;
      const sweep = Math.exp(-Math.pow((u - 0.56) / 0.24, 2)) * 0.95;
      const env = (lift + sweep) * (u < 0.05 ? u / 0.05 : u > 0.88 ? (1 - u) / 0.12 : 1);
      const fc = (920 + 1720 * Math.sin(Math.PI * u)) * filterMul;
      const f = clamp((TWO_PI * fc) / sr, 0.02, 0.78);
      const n = rng() * 2 - 1;
      bp += f * (n - lp - 0.38 * bp);
      lp += f * bp;
      const val = clamp(bp * 0.95, -1, 1) * env * 0.64 * g;
      const [gL, gR] = panGains(clamp(-0.34 + 0.68 * u + panJitter, -1, 1));
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },

  // Physical foley: crisp metallic gear-mesh ratchet pulses
  gear(out, t0, g, sr, tf, ctx) {
    const { rng, pitchMul, panJitter } = ctx;
    const [gL, gR] = panGains(clamp(panJitter, -1, 1));
    const teeth = [[0, 1.0, 1.0], [0.044, 0.82, 1.07], [0.092, 0.68, 0.96]];
    for (const [off, amp, pitchScale] of teeth) {
      const f1 = 1880 * pitchMul * pitchScale;
      const f2 = 3190 * pitchMul * pitchScale;
      const f3 = 5320 * pitchMul * pitchScale;
      let prev = 0;
      renderFrames(t0 + off, sr, tf, 0.055, (t, _i, p) => {
        const n = rng() * 2 - 1;
        const click = (n - 0.8 * prev) * Math.exp(-t / 0.0018) * 0.36;
        prev = n;
        const metal = Math.sin(TWO_PI * f1 * t) * Math.exp(-t / 0.013) * 0.52
          + Math.sin(TWO_PI * f2 * t) * Math.exp(-t / 0.009) * 0.32
          + Math.sin(TWO_PI * f3 * t) * Math.exp(-t / 0.0055) * 0.18;
        const val = (click + metal) * amp * 0.62 * g;
        out[p] += val * gL;
        out[p + 1] += val * gR;
      });
    }
  },

  // Hush is handled as an absolute digital silence window on the BGM bus
  hush: () => {},

  glitch(out, t0, g, sr, tf, ctx) {
    const { rng, pitchMul, panJitter } = ctx;
    let held = 0, hold = 0, ph = 0;
    renderFrames(t0, sr, tf, 0.24, (t, _i, p) => {
      const sl = Math.floor(t / 0.038);
      if (sl === 2 || sl === 4) return;
      ph += (TWO_PI * (320 + ((sl * 430) % 1400)) * pitchMul) / sr;
      if (hold-- <= 0) {
        held = Math.round((Math.sin(ph) * 0.55 + (rng() * 2 - 1) * 0.45) * 6) / 6;
        hold = 6 + ((sl * 11) % 19);
      }
      const [gL, gR] = panGains(clamp((sl % 2 === 0 ? -0.52 : 0.52) + panJitter * 0.4, -1, 1));
      const val = held * Math.exp(-t / 0.16) * 0.42 * g;
      out[p] += val * gL;
      out[p + 1] += val * gR;
    });
  },

  alarm: (out, t0, g, sr, tf, ctx) => [[0, 0.125, 988, 1318], [0.175, 0.155, 1046, 1396]].forEach(([off, dur, f1, f2]) =>
    addOscNote(out, t0 + off, sr, tf, (_t, u) => (u < 0.5 ? f1 : f2) * ctx.pitchMul, (t, u) => (t < 0.004 ? t / 0.004 : 1) * (u > 0.85 ? (1 - u) / 0.15 : 1),
      { dur, gain: 0.38 * g, pan: ctx.panJitter * 0.3, wave: (ph) => Math.tanh((Math.sin(TWO_PI * ph) + 0.35 * Math.sin(TWO_PI * ph * 3)) * 1.6) })),

  // Glass shatter: sharp crisp impact burst + 16 deterministic high-frequency glass shards settling across stereo
  shatter: (out, t0, g, sr, tf, ctx) => {
    const rng = createRng(ctx.seed ^ 0x54A77E1);
    const [gl, gr] = panGains(ctx.panJitter * 0.2);
    let prev = 0;
    renderFrames(t0, sr, tf, 0.055, (t, _i, idx) => {
      const n = rng() * 2 - 1;
      const hp = n - prev * 0.86;
      prev = n;
      const env = Math.exp(-t * 62);
      const v = Math.tanh(hp * 2.1) * env * 0.44 * g;
      out[idx] += v * gl;
      out[idx + 1] += v * gr;
    });
    for (let k = 0; k < 16; k++) {
      const off = 0.006 + (k / 16) * 0.24 + rng() * 0.035;
      const dur = 0.14 + rng() * 0.24;
      const freq = (2100 + rng() * 5200) * ctx.pitchMul;
      const shardGain = (0.14 + rng() * 0.12) * Math.exp(-k * 0.075) * g;
      const pan = clamp((rng() * 2 - 1) * 0.78 + ctx.panJitter * 0.2, -0.95, 0.95);
      addOscNote(out, t0 + off, sr, tf, () => freq,
        (t) => (t < 0.0018 ? t / 0.0018 : 1) * Math.exp(-t * (14 + (k % 5) * 4)),
        { dur, gain: shardGain, pan, wave: (ph) => Math.sin(TWO_PI * ph) * 0.72 + Math.sin(TWO_PI * ph * 2.41) * 0.28 });
    }
  },

  // Tape/time rewind spin-back: rising reverse sweep + fluttery filtered hiss + stop click
  rewind: (out, t0, g, sr, tf, ctx) => {
    const rng = createRng(ctx.seed ^ 0x4E01AD);
    const dur = 0.56;
    const [gl, gr] = panGains(ctx.panJitter * 0.35);
    let bp = 0, lp = 0;
    renderFrames(t0, sr, tf, dur, (t, _i, idx) => {
      const u = t / dur;
      const sweepHz = (280 + 1650 * Math.pow(Math.sin(Math.PI * u), 1.4)) * ctx.pitchMul;
      const flutter = 0.78 + 0.22 * Math.sin(TWO_PI * 26 * t);
      const env = Math.sin(Math.PI * Math.min(1, u)) * (u < 0.06 ? u / 0.06 : 1);
      const tone = Math.sin(TWO_PI * sweepHz * t * 0.5) * 0.28 + Math.sin(TWO_PI * sweepHz * t) * 0.16;
      const n = rng() * 2 - 1;
      lp += 0.22 * (n - lp);
      bp += 0.14 * (n - lp - bp);
      const v = (tone + bp * 0.65) * env * flutter * 0.42 * g;
      out[idx] += v * gl;
      out[idx + 1] += v * gr;
    });
    addOscNote(out, t0 + dur - 0.03, sr, tf, (_t, u) => (920 - 540 * u) * ctx.pitchMul,
      (t) => Math.exp(-t * 70), { dur: 0.04, gain: 0.26 * g, pan: -ctx.panJitter * 0.3 });
  },

  // Wooden block tower collapse: 9 staggered deterministic resonant wood knocks settling on floor
  clatter: (out, t0, g, sr, tf, ctx) => {
    const rng = createRng(ctx.seed ^ 0xC1A77E4);
    const times = [0.0, 0.065, 0.115, 0.175, 0.22, 0.295, 0.38, 0.485, 0.61];
    for (let k = 0; k < times.length; k++) {
      const off = times[k] + rng() * 0.018;
      const f0 = (260 + rng() * 480) * ctx.pitchMul;
      const f1 = f0 * (1.88 + rng() * 0.24);
      const hitGain = (0.34 - k * 0.022) * (0.85 + rng() * 0.3) * g;
      const pan = clamp((rng() * 2 - 1) * 0.7 + ctx.panJitter * 0.2, -0.9, 0.9);
      addOscNote(out, t0 + off, sr, tf, (_t, u) => f0 * (1 - 0.16 * u),
        (t) => (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t * 36),
        { dur: 0.095, gain: hitGain, pan, wave: (ph) => Math.sin(TWO_PI * ph) * 0.68 + Math.sin(TWO_PI * ph * (f1 / f0)) * 0.32 });
    }
  },

  // Crystalline particle spark shimmer: 6 rapid high-tech micro-pings
  spark: (out, t0, g, sr, tf, ctx) => {
    const rng = createRng(ctx.seed ^ 0x59A4C);
    const notes = [1760, 2349, 2637, 3520, 4186, 5274];
    for (let k = 0; k < notes.length; k++) {
      const off = k * 0.036 + rng() * 0.012;
      const freq = notes[k] * ctx.pitchMul;
      const pan = clamp(((k % 2 === 0 ? -1 : 1) * (0.2 + k * 0.11)) + ctx.panJitter * 0.25, -0.9, 0.9);
      addOscNote(out, t0 + off, sr, tf, () => freq,
        (t) => (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t * 20),
        { dur: 0.16, gain: (0.18 - k * 0.014) * g, pan });
    }
  },
};

function resolveSfxType(rawType) {
  const key = typeof rawType === 'string' ? rawType.trim().toLowerCase() : '';
  if (!key) return null;
  if (SFX_TYPES.includes(key)) return key;
  return Object.entries(SFX_ALIASES).find(([, re]) => re.test(key))?.[0] || null;
}

function addSfxEvent(out, event, sr, totalFrames, state) {
  const sfxType = resolveSfxType(event?.type);
  if (!sfxType || sfxType === 'hush') return;
  const gain = Number.isFinite(event?.gain) ? clamp(event.gain, 0, 2.5) : 1.0;
  if (gain <= 0) return;
  const occ = state.typeCounts.get(sfxType) || 0;
  state.typeCounts.set(sfxType, occ + 1);
  const rotateEnabled = event.rotate !== false;
  const variation = buildSfxVariation(sfxType, occ, rotateEnabled);
  const t0 = Number.isFinite(event.time) ? Math.max(0, event.time)
    : (Number.isFinite(event.timeSec) ? Math.max(0, event.timeSec) : 0);
  SFX_SYNTH[sfxType](out, t0, gain, sr, totalFrames, { ...variation, event, musicKey: state.musicKey });
}

/**
 * Render an array of SFX events directly into an existing interleaved stereo Float32Array
 * in a single pass, preserving per-type rotation state, note/key resolution, and duration.
 */
export function renderSfxEventsInto(out, sfxEvents, { sampleRate = 44100, musicKey = 'F' } = {}) {
  if (!out || !Array.isArray(sfxEvents) || sfxEvents.length === 0) return out;
  const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.floor(sampleRate) : 44100;
  const totalFrames = Math.floor(out.length / 2);
  if (totalFrames <= 0) return out;
  const state = {
    typeCounts: new Map(),
    musicKey: typeof musicKey === 'string' && musicKey.trim() ? musicKey.trim() : 'F',
  };
  for (const ev of sfxEvents) {
    if (!ev) continue;
    addSfxEvent(out, ev, sr, totalFrames, state);
  }
  return out;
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

export function computeSilentBeatEnergy(duration, bpm = 112.5, hz = 30) {
  const safeDur = Math.max(0.05, Number(duration) || 0.05);
  const count = Math.max(1, Math.ceil(safeDur * hz));
  const beatEnergy = new Array(count).fill(0);
  if (!Number.isFinite(bpm) || bpm <= 0) return beatEnergy;
  const beatSec = 60 / bpm;
  for (let b = 0; b < count; b++) {
    const t = b / hz;
    const beatFloat = t / beatSec;
    const beatIdx = Math.floor(beatFloat);
    const phase = beatFloat - beatIdx;
    const isBar = beatIdx % 4 === 0;
    const isHalf = beatIdx % 2 === 0;
    const kickEnv = Math.exp(-phase * 5.8) * (isBar ? 0.92 : isHalf ? 0.72 : 0.56);
    const offPhase = ((t + beatSec * 0.5) / beatSec) % 1;
    const offEnv = Math.exp(-offPhase * 8.5) * 0.24;
    beatEnergy[b] = Math.round(clamp(kickEnv + offEnv, 0, 1) * 10000) / 10000;
  }
  return beatEnergy;
}

export function synthesizeTrack({
  duration, style = 'none', bpm, musicKey = 'F', cuts = [], sfxEvents = [], hushWindows = [], sampleRate = 44100,
} = {}) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 1.0;
  const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.floor(sampleRate) : 44100;
  const normalizedStyle = BGM_STYLES.includes(style) ? style : 'none';
  const customBpm = Number.isFinite(bpm) && bpm >= 20 && bpm <= 300 ? bpm : null;
  const totalFrames = Math.max(1, Math.ceil(safeDuration * sr));
  const drums = new Float32Array(totalFrames * 2);
  const music = new Float32Array(totalFrames * 2);
  const sfxBuf = new Float32Array(totalFrames * 2);
  const rng = createRng(0xC0DE909 ^ Math.floor(safeDuration * 1000));
  const sfxState = { typeCounts: new Map(), musicKey: typeof musicKey === 'string' && musicKey.trim() ? musicKey.trim() : 'F' };

  const cfg = BGM_CONFIGS[normalizedStyle];
  const defaultBpm = STYLE_BPM[normalizedStyle] ?? 0;
  const effectiveBpm = normalizedStyle === 'none'
    ? (bpm === 0 ? 0 : (customBpm ?? 112.5))
    : (customBpm ?? cfg?.bpm ?? defaultBpm);
  if (normalizedStyle === 'ambient-drone') {
    renderAmbientDrone({ drums, music, duration: safeDuration, sr, totalFrames, bpm: effectiveBpm });
  } else if (normalizedStyle === 'vibe-112') {
    renderVibe112Into({ drums, music, duration: safeDuration, sr, totalFrames, bpm: effectiveBpm, rng });
  } else if (cfg) {
    const activeCfg = effectiveBpm === cfg.bpm ? cfg : { ...cfg, bpm: effectiveBpm };
    renderPattern({ drums, music, duration: safeDuration, sr, totalFrames, rng, cfg: activeCfg });
  }

  const allHush = Array.isArray(hushWindows) ? [...hushWindows] : [];
  const manualSfxList = Array.isArray(sfxEvents) ? sfxEvents : [];
  if (Array.isArray(cuts) && cuts.length > 0) {
    const isAmbient = normalizedStyle === 'ambient-drone';
    const isVibe112 = normalizedStyle === 'vibe-112';
    const isPureSfx = normalizedStyle === 'none';
    const hitType = isAmbient ? 'ding' : (normalizedStyle === 'cyber-120' || isVibe112 || isPureSfx) ? 'sub-drop' : 'pop';
    for (const cutTime of cuts) {
      if (!Number.isFinite(cutTime) || cutTime <= 0.12 || cutTime >= safeDuration - 0.08) continue;
      // In pure-SFX mode, skip auto-cut foley if explicit SFX already sits near this cut
      if (isPureSfx && manualSfxList.some((ev) => {
        const et = Number.isFinite(ev?.time) ? ev.time : Number.isFinite(ev?.timeSec) ? ev.timeSec : -99;
        return Math.abs(et - cutTime) <= 0.18;
      })) continue;
      addSfxEvent(sfxBuf, { time: Math.max(0, cutTime - 0.16), type: 'whoosh', gain: isAmbient ? 0.12 : (isVibe112 || isPureSfx) ? 0.18 : 0.24 }, sr, totalFrames, sfxState);
      addSfxEvent(sfxBuf, { time: cutTime, type: hitType, gain: isAmbient ? 0.08 : (isVibe112 || isPureSfx) ? 0.2 : 0.22 }, sr, totalFrames, sfxState);
    }
  }
  for (const ev of Array.isArray(sfxEvents) ? sfxEvents : []) {
    if (!ev) continue;
    if (resolveSfxType(ev.type) === 'hush') {
      allHush.push({
        start: Number.isFinite(ev.time) ? Math.max(0, ev.time) : (Number.isFinite(ev.timeSec) ? Math.max(0, ev.timeSec) : 0),
        durationSec: Number.isFinite(ev.durationSec) && ev.durationSec > 0 ? ev.durationSec : 2.2,
      });
    } else {
      addSfxEvent(sfxBuf, ev, sr, totalFrames, sfxState);
    }
  }

  const fadeIn = Math.min(totalFrames >> 3, Math.floor(0.06 * sr));
  const fadeOut = Math.min(totalFrames >> 2, Math.floor(0.35 * sr));
  const bgmMaster = normalizedStyle === 'ambient-drone' ? 0.72 : normalizedStyle === 'lofi-88' ? 0.85 : normalizedStyle === 'vibe-112' ? 0.84 : 0.78;
  const hpAlpha = (1 / (TWO_PI * 30)) / (1 / (TWO_PI * 30) + 1 / sr);

  // Filter BGM bus first, then apply hush digital-silence slots so hush has zero HPF ringing
  const bgmBus = new Float32Array(totalFrames * 2);
  let bInL = 0, bOutL = 0, bInR = 0, bOutR = 0;
  for (let i = 0; i < totalFrames; i++) {
    const env = i < fadeIn ? i / fadeIn : i > totalFrames - fadeOut ? (totalFrames - i) / fadeOut : 1;
    const p = i * 2;
    const rawL = (drums[p] + music[p]) * bgmMaster * env;
    const rawR = (drums[p + 1] + music[p + 1]) * bgmMaster * env;
    bOutL = hpAlpha * (bOutL + rawL - bInL);
    bInL = rawL;
    bOutR = hpAlpha * (bOutR + rawR - bInR);
    bInR = rawR;
    bgmBus[p] = bOutL;
    bgmBus[p + 1] = bOutR;
  }
  if (allHush.length > 0) applyHushEnvelope(bgmBus, allHush, sr);

  const samples = new Float32Array(totalFrames * 2);
  let sInL = 0, sOutL = 0, sInR = 0, sOutR = 0;
  for (let i = 0; i < totalFrames; i++) {
    const p = i * 2;
    const sRawL = sfxBuf[p];
    const sRawR = sfxBuf[p + 1];
    sOutL = hpAlpha * (sOutL + sRawL - sInL);
    sInL = sRawL;
    sOutR = hpAlpha * (sOutR + sRawR - sInR);
    sInR = sRawR;
    const mixL = bgmBus[p] + (Math.abs(sOutL) < 1e-12 && sRawL === 0 ? 0 : sOutL);
    const mixR = bgmBus[p + 1] + (Math.abs(sOutR) < 1e-12 && sRawR === 0 ? 0 : sOutR);
    samples[p] = mixL === 0 ? 0 : Math.tanh(mixL * 1.12) * 0.94;
    samples[p + 1] = mixR === 0 ? 0 : Math.tanh(mixR * 1.12) * 0.94;
  }

  const audioBeatEnergy = computeBeatEnergy(samples, safeDuration, sr, 2, 30);
  let beatEnergy = audioBeatEnergy;
  if (normalizedStyle === 'none' && effectiveBpm > 0) {
    const silentClock = computeSilentBeatEnergy(safeDuration, effectiveBpm, 30);
    beatEnergy = audioBeatEnergy.map((v, idx) => Math.round(clamp(Math.max(v, (silentClock[idx] || 0) * 0.72), 0, 1) * 10000) / 10000);
  }

  return {
    samples, channels: 2, sampleRate: sr, bpm: effectiveBpm,
    beatEnergy,
  };
}
