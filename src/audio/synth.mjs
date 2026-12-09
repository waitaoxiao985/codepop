import fs from 'node:fs';
import path from 'node:path';

export const BGM_STYLES = ['pop-128', 'cyber-120', 'lofi-88', 'arcade-136', 'none'];
export const SFX_TYPES = ['pop', 'boing', 'whoosh', 'drop', 'click', 'sparkle', 'ding', 'glitch', 'alarm'];

const TWO_PI = Math.PI * 2;

const STYLE_BPM = {
  'pop-128': 128,
  'cyber-120': 120,
  'lofi-88': 88,
  'arcade-136': 136,
  none: 0,
};

function createRng(seed = 0xC0DE909) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function panGains(pan) {
  const p = clamp(pan, -1, 1);
  const angle = (p + 1) * Math.PI * 0.25;
  return [Math.cos(angle), Math.sin(angle)];
}

/**
 * Write Float32Array interleaved samples (mono or stereo) as 16-bit PCM WAV.
 */
export function writeWav(filePath, samples, channels = 2, sampleRate = 44100) {
  const numChannels = Math.max(1, Math.floor(channels));
  const sr = Math.max(8000, Math.floor(sampleRate));
  const numSamples = samples.length;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sr * blockAlign;
  const dataSize = numSamples * bytesPerSample;

  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0, 4, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 4, 'ascii');

  buffer.write('fmt ', 12, 4, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sr, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);

  buffer.write('data', 36, 4, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    let v = samples[i];
    if (!Number.isFinite(v)) v = 0;
    else if (v > 1) v = 1;
    else if (v < -1) v = -1;
    const s16 = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
    buffer.writeInt16LE(clamp(s16, -32768, 32767), 44 + i * 2);
  }

  const dir = path.dirname(filePath);
  if (dir && dir !== '.') {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, buffer);
  return filePath;
}

/**
 * Read a PCM / IEEE-float WAV file into Float32Array samples.
 */
export function readWav(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44) {
    throw new Error(`Invalid WAV file (too small): ${filePath}`);
  }
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`Invalid WAV header: ${filePath}`);
  }

  let audioFormat = 1;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && bodyStart + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(bodyStart);
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize & 1);
  }

  if (channels <= 0 || sampleRate <= 0 || dataOffset < 0) {
    throw new Error(`Incomplete WAV chunks in ${filePath}`);
  }

  const bytesPerSample = Math.max(1, bitsPerSample >> 3);
  const totalSamples = Math.floor(dataSize / bytesPerSample);
  const samples = new Float32Array(totalSamples);

  if (audioFormat === 1 && bitsPerSample === 16) {
    for (let i = 0; i < totalSamples; i++) {
      samples[i] = buf.readInt16LE(dataOffset + i * 2) / 32768;
    }
  } else if (audioFormat === 3 && bitsPerSample === 32) {
    for (let i = 0; i < totalSamples; i++) {
      samples[i] = buf.readFloatLE(dataOffset + i * 4);
    }
  } else if (audioFormat === 1 && bitsPerSample === 24) {
    for (let i = 0; i < totalSamples; i++) {
      const p = dataOffset + i * 3;
      let val = buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16);
      if (val & 0x800000) val |= 0xff000000;
      samples[i] = val / 8388608;
    }
  } else if (audioFormat === 1 && bitsPerSample === 8) {
    for (let i = 0; i < totalSamples; i++) {
      samples[i] = (buf.readUInt8(dataOffset + i) - 128) / 128;
    }
  } else if (audioFormat === 1 && bitsPerSample === 32) {
    for (let i = 0; i < totalSamples; i++) {
      samples[i] = buf.readInt32LE(dataOffset + i * 4) / 2147483648;
    }
  } else {
    throw new Error(`Unsupported WAV encoding (format=${audioFormat}, bits=${bitsPerSample})`);
  }

  const frames = Math.floor(totalSamples / channels);
  const duration = frames / sampleRate;
  return { samples, channels, sampleRate, duration };
}

/* ============================================================================
 * Percussion & Musical Voices
 * ============================================================================ */

function addKick(out, startTime, sr, totalFrames, {
  gain = 0.72,
  startHz = 160,
  endHz = 46,
  pitchDecay = 0.032,
  ampDecay = 0.14,
  dur = 0.28,
  clickGain = 0.25,
  drive = 1.4,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    const t = i / sr;
    const freq = endHz + (startHz - endHz) * Math.exp(-t / pitchDecay);
    phase += (TWO_PI * freq) / sr;
    const attack = t < 0.002 ? t / 0.002 : 1;
    const env = attack * Math.exp(-t / ampDecay);
    const click = Math.sin(TWO_PI * 1600 * t) * Math.exp(-t / 0.004) * clickGain;
    const body = Math.tanh(Math.sin(phase) * drive) / Math.tanh(drive);
    const s = (body * env + click) * gain;
    const p = idx * 2;
    out[p] += s;
    out[p + 1] += s;
  }
}

function addSnare(out, startTime, sr, totalFrames, rng, {
  gain = 0.42,
  bodyHz = 190,
  dur = 0.22,
  snappy = 0.78,
  tone = 0.45,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  let phase = 0;
  let prevNoiseL = 0;
  let prevNoiseR = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    const t = i / sr;
    const freq = bodyHz * (0.65 + 0.35 * Math.exp(-t / 0.018));
    phase += (TWO_PI * freq) / sr;
    const bodyEnv = Math.exp(-t / 0.048);
    const body = Math.sin(phase) * bodyEnv * tone;

    const nL = rng() * 2 - 1;
    const nR = rng() * 2 - 1;
    // Simple highpass for crisp snare wires
    const hpL = nL - 0.72 * prevNoiseL;
    const hpR = nR - 0.72 * prevNoiseR;
    prevNoiseL = nL;
    prevNoiseR = nR;

    const noiseEnv = Math.exp(-t / (dur * 0.36));
    const p = idx * 2;
    out[p] += (body + hpL * noiseEnv * snappy) * gain;
    out[p + 1] += (body + hpR * noiseEnv * snappy) * gain;
  }
}

function addClap(out, startTime, sr, totalFrames, rng, {
  gain = 0.38,
  dur = 0.24,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  let lpL = 0;
  let lpR = 0;
  let hpL = 0;
  let hpR = 0;
  const bursts = [0, 0.011, 0.022, 0.032];
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    const t = i / sr;
    let env = 0;
    for (let b = 0; b < bursts.length; b++) {
      const dt = t - bursts[b];
      if (dt >= 0) {
        const decay = b === bursts.length - 1 ? 0.068 : 0.008;
        env += Math.exp(-dt / decay) * (b === bursts.length - 1 ? 0.75 : 0.55);
      }
    }
    const nL = rng() * 2 - 1;
    const nR = rng() * 2 - 1;
    // Bandpass noise (~900-4500 Hz feel)
    lpL += 0.35 * (nL - lpL);
    lpR += 0.35 * (nR - lpR);
    hpL = lpL - 0.82 * hpL;
    hpR = lpR - 0.82 * hpR;

    const p = idx * 2;
    out[p] += hpL * env * gain;
    out[p + 1] += hpR * env * gain;
  }
}

function addHiHat(out, startTime, sr, totalFrames, rng, {
  gain = 0.16,
  dur = 0.055,
  pan = 0.12,
  open = false,
} = {}) {
  const actualDur = open ? Math.max(dur, 0.21) : dur;
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(actualDur * sr);
  const [gL, gR] = panGains(pan);
  let prev1 = 0;
  let prev2 = 0;
  const decay = open ? 0.075 : 0.016;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    const t = i / sr;
    const n = rng() * 2 - 1;
    // 2nd-order crisp metallic highpass
    const hp = (n - 1.5 * prev1 + 0.65 * prev2) * 0.5;
    prev2 = prev1;
    prev1 = n;
    // Subtle metallic chime harmonics
    const metal = Math.sin(TWO_PI * 7420 * t) * 0.16 + Math.sin(TWO_PI * 9830 * t) * 0.12;
    const env = Math.exp(-t / decay);
    const val = (hp + metal) * env * gain;
    const p = idx * 2;
    out[p] += val * gL;
    out[p + 1] += val * gR;
  }
}

function addPluckNote(out, startTime, sr, totalFrames, midi, {
  dur = 0.36,
  gain = 0.18,
  pan = 0,
  brightness = 4600,
  detuneCents = 6,
  filterDecay = 0.085,
  haasMs = 3.6,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  const f0 = midiToFreq(midi);
  const detuneRatio = Math.pow(2, detuneCents / 1200);
  const fL = f0 * detuneRatio;
  const fR = f0 / detuneRatio;
  const [gL, gR] = panGains(pan);
  const haasFrames = Math.max(0, Math.round((haasMs / 1000) * sr));
  const delayL = pan > 0.05 ? haasFrames : 0;
  const delayR = pan < -0.05 ? haasFrames : (Math.abs(pan) <= 0.05 ? (haasFrames >> 1) : 0);
  let pL = 0;
  let pR = 0;
  let filtL = 0;
  let filtR = 0;
  const ampTau = dur * 0.38;
  const filterDecayMul = Math.exp(-1 / (sr * filterDecay));
  const ampDecayMul = Math.exp(-1 / (sr * ampTau));
  const invSr = 1 / sr;
  const stepL = fL * invSr;
  const stepR = fR * invSr;
  const attackFrames = Math.max(1, Math.floor(0.004 * sr));
  const releaseStart = len - 180;
  let filterEnv = 1;
  let ampEnv = 1;

  for (let i = 0; i < len; i++) {
    const idxL = startIdx + i + delayL;
    const idxR = startIdx + i + delayR;
    pL += stepL;
    if (pL >= 1) pL -= 1;
    pR += stepR;
    if (pR >= 1) pR -= 1;

    // Bright saw + triangle hybrid
    const sawL = pL * 2 - 1;
    const sawR = pR * 2 - 1;
    const triL = 1 - 4 * Math.abs(pL - 0.5);
    const triR = 1 - 4 * Math.abs(pR - 0.5);
    const rawL = sawL * 0.62 + triL * 0.38;
    const rawR = sawR * 0.62 + triR * 0.38;

    const cut = 260 + brightness * filterEnv;
    const twoPiCut = TWO_PI * cut;
    let alpha = twoPiCut / (twoPiCut + sr);
    if (alpha < 0.01) alpha = 0.01;
    else if (alpha > 0.85) alpha = 0.85;
    filtL += alpha * (rawL - filtL);
    filtR += alpha * (rawR - filtR);

    const attack = i < attackFrames ? i / attackFrames : 1;
    const release = i > releaseStart ? (len - i) / 180 : 1;
    const env = attack * release * ampEnv;

    if (idxL >= 0 && idxL < totalFrames) {
      out[idxL * 2] += filtL * env * gain * gL;
    }
    if (idxR >= 0 && idxR < totalFrames) {
      out[idxR * 2 + 1] += filtR * env * gain * gR;
    }

    filterEnv *= filterDecayMul;
    ampEnv *= ampDecayMul;
  }
}

function addPulseLeadNote(out, startTime, sr, totalFrames, midi, {
  dur = 0.22,
  gain = 0.14,
  pan = 0,
  duty = 0.25,
  vibratoHz = 6.4,
  vibratoCents = 14,
  cutoff = 6200,
  haasMs = 3.2,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  const baseFreq = midiToFreq(midi);
  const [gL, gR] = panGains(pan);
  const haasFrames = Math.max(0, Math.round((haasMs / 1000) * sr));
  const delayL = pan > 0.05 ? haasFrames : 0;
  const delayR = pan < -0.05 ? haasFrames : (Math.abs(pan) <= 0.05 ? (haasFrames >> 1) : 0);
  const alpha = clamp((TWO_PI * cutoff) / (TWO_PI * cutoff + sr), 0.05, 0.85);
  const fadeOut = Math.min(len, Math.floor(0.018 * sr));
  let phase = 0;
  let filt = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const vibAmt = t > 0.035 ? Math.min(1, (t - 0.035) / 0.06) : 0;
    const vibRatio = vibAmt > 0
      ? Math.pow(2, (Math.sin(TWO_PI * vibratoHz * t) * vibratoCents * vibAmt) / 1200)
      : 1;
    phase = (phase + (baseFreq * vibRatio) / sr) % 1;
    const raw = phase < duty ? 0.85 : -0.85;
    filt += alpha * (raw - filt);

    const attack = t < 0.004 ? t / 0.004 : 1;
    const release = i > len - fadeOut ? (len - i) / fadeOut : 1;
    const env = attack * release * Math.exp(-t / Math.max(0.14, dur * 0.88));
    const val = filt * env * gain;

    const idxL = startIdx + i + delayL;
    const idxR = startIdx + i + delayR;
    if (idxL >= 0 && idxL < totalFrames) out[idxL * 2] += val * gL;
    if (idxR >= 0 && idxR < totalFrames) out[idxR * 2 + 1] += val * gR;
  }
}

function addTriangleBassNote(out, startTime, sr, totalFrames, midi, {
  dur = 0.2,
  gain = 0.36,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  const f0 = midiToFreq(midi);
  const fadeOut = Math.min(len, Math.floor(0.014 * sr));
  let phase = 0;
  let subPhase = 0;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    const t = i / sr;
    phase = (phase + f0 / sr) % 1;
    subPhase += (TWO_PI * (f0 * 0.5)) / sr;
    const tri = 1 - 4 * Math.abs(phase - 0.5);
    const attack = t < 0.003 ? t / 0.003 : 1;
    const release = i > len - fadeOut ? (len - i) / fadeOut : 1;
    const env = attack * release * Math.exp(-t / Math.max(0.14, dur * 0.95));
    const val = (tri * 0.78 + Math.sin(subPhase) * 0.28) * env * gain;
    const p = idx * 2;
    out[p] += val;
    out[p + 1] += val;
  }
}

function addChipArpChord(out, startTime, sr, totalFrames, midis, {
  dur = 0.42,
  stepSec = 0.036,
  gain = 0.1,
  pan = 0,
  duty = 0.16,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  const count = midis.length;
  const freqs = midis.map((m) => midiToFreq(m));
  const [gL, gR] = panGains(pan);
  const haasFrames = Math.round(0.0035 * sr);
  const delayL = pan > 0 ? haasFrames : 0;
  const delayR = pan <= 0 ? haasFrames : 0;
  const alpha = clamp((TWO_PI * 5200) / (TWO_PI * 5200 + sr), 0.05, 0.8);
  let phase = 0;
  let filt = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const noteIdx = Math.floor(t / stepSec) % count;
    phase = (phase + freqs[noteIdx] / sr) % 1;
    const raw = phase < duty ? 0.8 : -0.8;
    filt += alpha * (raw - filt);

    const attack = t < 0.004 ? t / 0.004 : 1;
    const env = attack * Math.exp(-t / (dur * 0.65));
    const val = filt * env * gain;

    const idxL = startIdx + i + delayL;
    const idxR = startIdx + i + delayR;
    if (idxL >= 0 && idxL < totalFrames) out[idxL * 2] += val * gL;
    if (idxR >= 0 && idxR < totalFrames) out[idxR * 2 + 1] += val * gR;
  }
}

function addElectricPianoNote(out, startTime, sr, totalFrames, midi, {
  dur = 1.4,
  gain = 0.14,
  pan = 0,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  const f0 = midiToFreq(midi);
  const [gL, gR] = panGains(pan);
  const fadeOutSamples = Math.min(len, Math.floor(0.08 * sr));

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    const t = i / sr;
    const attack = t < 0.01 ? t / 0.01 : 1;
    const release = i > len - fadeOutSamples ? (len - i) / fadeOutSamples : 1;
    const env = attack * release * Math.exp(-t / (dur * 0.72));
    const tineEnv = Math.exp(-t / 0.16);
    const trem = 0.92 + 0.08 * Math.sin(TWO_PI * 3.8 * t);

    const val = (
      Math.sin(TWO_PI * f0 * t) * 0.75 +
      Math.sin(TWO_PI * f0 * 2 * t) * 0.22 * tineEnv +
      Math.sin(TWO_PI * f0 * 3 * t) * 0.09 * Math.exp(-t / 0.08)
    ) * env * trem * gain;

    const p = idx * 2;
    out[p] += val * gL;
    out[p + 1] += val * gR;
  }
}

function addSawBassNote(out, startTime, sr, totalFrames, midi, {
  dur = 0.22,
  gain = 0.34,
  cutoff = 1100,
  subMix = 0.45,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  const f0 = midiToFreq(midi);
  let p1 = 0;
  let p2 = 0;
  let subP = 0;
  let filt = 0;
  const fadeOut = Math.min(len, Math.floor(0.015 * sr));

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    const t = i / sr;
    p1 = (p1 + f0 / sr) % 1;
    p2 = (p2 + (f0 * 1.004) / sr) % 1;
    subP += (TWO_PI * (f0 * 0.5)) / sr;

    const saw = ((p1 * 2 - 1) + (p2 * 2 - 1)) * 0.5;
    const c = 160 + cutoff * (0.35 + 0.65 * Math.exp(-t / 0.065));
    const alpha = clamp((TWO_PI * c) / (TWO_PI * c + sr), 0.01, 0.78);
    filt += alpha * (saw - filt);

    const attack = t < 0.004 ? t / 0.004 : 1;
    const release = i > len - fadeOut ? (len - i) / fadeOut : 1;
    const env = attack * release * Math.exp(-t / Math.max(0.12, dur * 0.9));
    const mixed = Math.tanh((filt * (1 - subMix) + Math.sin(subP) * subMix) * 1.55) * env * gain;
    const p = idx * 2;
    out[p] += mixed;
    out[p + 1] += mixed;
  }
}

function addPadChord(out, startTime, sr, totalFrames, midis, {
  dur = 2.0,
  gain = 0.08,
  cutoff = 900,
} = {}) {
  const startIdx = Math.floor(startTime * sr);
  const len = Math.floor(dur * sr);
  const count = midis.length;
  const phasesL = new Float64Array(count);
  const phasesR = new Float64Array(count);
  const freqsL = midis.map((m) => midiToFreq(m) * 1.003);
  const freqsR = midis.map((m) => midiToFreq(m) * 0.997);
  let fL = 0;
  let fR = 0;
  const alpha = clamp((TWO_PI * cutoff) / (TWO_PI * cutoff + sr), 0.005, 0.5);
  const fade = Math.min(len >> 2, Math.floor(0.2 * sr));

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalFrames) continue;
    let sumL = 0;
    let sumR = 0;
    for (let k = 0; k < count; k++) {
      phasesL[k] = (phasesL[k] + freqsL[k] / sr) % 1;
      phasesR[k] = (phasesR[k] + freqsR[k] / sr) % 1;
      sumL += phasesL[k] * 2 - 1;
      sumR += phasesR[k] * 2 - 1;
    }
    fL += alpha * (sumL / count - fL);
    fR += alpha * (sumR / count - fR);
    let env = 1;
    if (i < fade) env = i / fade;
    else if (i > len - fade) env = (len - i) / fade;

    const p = idx * 2;
    out[p] += fL * env * gain;
    out[p + 1] += fR * env * gain;
  }
}

function applySidechain(buf, sr, totalFrames, beatDur, depth = 0.62, releaseTau = 0.14) {
  for (let i = 0; i < totalFrames; i++) {
    const t = i / sr;
    const beatPhase = t % beatDur;
    const duck = 1 - depth * Math.exp(-beatPhase / releaseTau);
    const p = i * 2;
    buf[p] *= duck;
    buf[p + 1] *= duck;
  }
}

/* ============================================================================
 * BGM Style Synthesizers
 * ============================================================================ */

function renderPop128(drums, music, duration, sr, totalFrames, rng) {
  const bpm = 128;
  const beat = 60 / bpm;
  const step16 = beat / 4;
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur) + 1;

  // Uplifting IV - V - iii - vi progression in C major (Fmaj7 - G6 - Em7 - Am7)
  const chords = [
    { root: 41, notes: [53, 57, 60, 64], arp: [65, 69, 72, 76, 79, 76, 72, 69] }, // Fmaj7
    { root: 43, notes: [55, 59, 62, 64], arp: [67, 71, 74, 76, 79, 76, 74, 71] }, // G6
    { root: 40, notes: [52, 55, 59, 62], arp: [64, 67, 71, 74, 76, 74, 71, 67] }, // Em7
    { root: 45, notes: [57, 60, 64, 67], arp: [69, 72, 76, 79, 81, 79, 76, 72] }, // Am7
  ];

  const pluckSteps = [0, 3, 6, 10, 12, 14];
  const bassPattern = [
    [0, 0], [2, 12], [3, 0], [6, 12], [8, 0], [10, 12], [11, 7], [14, 12],
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart > duration) break;
    const chord = chords[bar % chords.length];

    // 4-on-the-floor bouncy kicks + clap/snare + lively hi-hats
    for (let s = 0; s < 16; s++) {
      const t = barStart + s * step16;
      if (t > duration) break;

      if (s % 4 === 0) {
        addKick(drums, t, sr, totalFrames, { gain: 0.78, startHz: 170, endHz: 48, ampDecay: 0.135 });
      }
      if (bar % 4 === 3 && s === 14) {
        addKick(drums, t, sr, totalFrames, { gain: 0.52, startHz: 155, endHz: 52, ampDecay: 0.1 });
      }
      if (s === 4 || s === 12) {
        addClap(drums, t, sr, totalFrames, rng, { gain: 0.36 });
        addSnare(drums, t, sr, totalFrames, rng, { gain: 0.24, bodyHz: 210, snappy: 0.65, tone: 0.4 });
      }
      // Crisp 16th hats with open hat on off-beats
      if (s % 4 === 2) {
        addHiHat(drums, t, sr, totalFrames, rng, { gain: 0.18, open: true, pan: 0.22 });
      } else if (s % 2 === 1) {
        addHiHat(drums, t, sr, totalFrames, rng, { gain: 0.09, open: false, pan: -0.18 });
      } else {
        addHiHat(drums, t, sr, totalFrames, rng, { gain: 0.11, open: false, pan: 0.1 });
      }

      // Sparkling high synth arpeggio
      const arpNote = chord.arp[s % chord.arp.length] + (bar % 2 === 1 && s >= 12 ? 12 : 0);
      if (s % 2 === 0 || s === 7 || s === 15) {
        const pan = s % 4 === 0 ? -0.45 : s % 4 === 2 ? 0.45 : 0;
        addPluckNote(music, t, sr, totalFrames, arpNote, {
          dur: step16 * 1.9,
          gain: s % 4 === 0 ? 0.13 : 0.095,
          pan,
          brightness: 5400,
          filterDecay: 0.065,
        });
      }
    }

    // Syncopated chord plucks
    for (const s of pluckSteps) {
      const t = barStart + s * step16;
      if (t > duration) break;
      const accent = s === 0 || s === 6 ? 1.0 : 0.78;
      for (let n = 0; n < chord.notes.length; n++) {
        const pan = ((n / (chord.notes.length - 1)) * 2 - 1) * 0.5;
        addPluckNote(music, t, sr, totalFrames, chord.notes[n], {
          dur: step16 * 2.5,
          gain: 0.115 * accent,
          pan,
          brightness: 4200,
          detuneCents: 7,
          filterDecay: 0.095,
        });
      }
    }

    // Bouncy octave pop bass
    for (const [s, offset] of bassPattern) {
      const t = barStart + s * step16;
      if (t > duration) break;
      addSawBassNote(music, t, sr, totalFrames, chord.root + offset, {
        dur: step16 * 1.45,
        gain: offset === 0 ? 0.34 : 0.24,
        cutoff: offset === 0 ? 900 : 1450,
        subMix: 0.55,
      });
    }
  }

  // Sidechain pump on synth & bass so kick punches brightly through
  applySidechain(music, sr, totalFrames, beat, 0.58, 0.13);
}

function renderCyber120(drums, music, duration, sr, totalFrames, rng) {
  const bpm = 120;
  const beat = 60 / bpm;
  const step16 = beat / 4;
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur) + 1;
  const introBars = duration >= 10 ? 2 : duration >= 6 ? 1 : 0;

  // D minor darksynth progression: Dm -> Bb -> C -> A
  const chords = [
    { root: 38, pad: [50, 53, 57], arp: [62, 65, 69, 72, 74, 69, 65, 64] }, // Dm
    { root: 34, pad: [46, 50, 53], arp: [58, 62, 65, 69, 70, 65, 62, 60] }, // Bb
    { root: 36, pad: [48, 52, 55], arp: [60, 64, 67, 71, 72, 67, 64, 62] }, // C
    { root: 33, pad: [45, 49, 52], arp: [57, 61, 64, 67, 69, 64, 61, 64] }, // A
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart > duration) break;
    const chord = chords[bar % chords.length];
    const isIntro = bar < introBars;
    const energyScale = isIntro ? 0.65 + 0.35 * ((bar + 1) / Math.max(1, introBars)) : 1.0;

    // Dark atmospheric synth pad
    addPadChord(music, barStart, sr, totalFrames, chord.pad, {
      dur: barDur * 1.02,
      gain: isIntro ? 0.11 : 0.085,
      cutoff: isIntro ? 550 + bar * 280 : 1050,
    });

    for (let s = 0; s < 16; s++) {
      const t = barStart + s * step16;
      if (t > duration) break;

      // Relentless driving 16th-note saw bass
      const progressIntro = isIntro ? (bar * 16 + s) / (introBars * 16) : 1;
      const bassCutoff = isIntro ? 320 + progressIntro * 1450 : (s % 4 === 0 ? 1850 : 1250);
      const octaveBoost = !isIntro && (s === 6 || s === 14) ? 12 : 0;
      addSawBassNote(music, t, sr, totalFrames, chord.root + octaveBoost, {
        dur: step16 * 0.92,
        gain: (s % 4 === 0 ? 0.36 : 0.27) * energyScale,
        cutoff: bassCutoff,
        subMix: 0.42,
      });

      if (isIntro) {
        // Tense pulse kick + rising snare build on last intro bar
        if (s % 4 === 0) {
          addKick(drums, t, sr, totalFrames, { gain: 0.48 * energyScale, startHz: 130, endHz: 46, ampDecay: 0.11 });
        }
        if (bar === introBars - 1 && s >= 8 && (s % 2 === 0 || s >= 12)) {
          addSnare(drums, t, sr, totalFrames, rng, {
            gain: 0.18 + ((s - 8) / 8) * 0.32,
            bodyHz: 185 + (s - 8) * 6,
            dur: 0.14,
          });
        }
      } else {
        // Full darksynth drop drums
        if (s === 0 || s === 4 || s === 8 || s === 12 || (bar % 2 === 1 && s === 10)) {
          addKick(drums, t, sr, totalFrames, { gain: 0.82, startHz: 175, endHz: 44, ampDecay: 0.15, drive: 1.7 });
        }
        if (s === 4 || s === 12) {
          addSnare(drums, t, sr, totalFrames, rng, { gain: 0.48, bodyHz: 175, dur: 0.26, snappy: 0.85 });
          addClap(drums, t, sr, totalFrames, rng, { gain: 0.22 });
        }
        if (s % 2 === 0) {
          addHiHat(drums, t, sr, totalFrames, rng, {
            gain: s % 4 === 2 ? 0.17 : 0.1,
            open: s === 14,
            pan: s % 4 === 0 ? -0.22 : 0.22,
          });
        }

        // Sharp cyber arp lead
        const leadMidi = chord.arp[s % chord.arp.length];
        addPluckNote(music, t, sr, totalFrames, leadMidi, {
          dur: step16 * 1.4,
          gain: s % 4 === 0 ? 0.125 : 0.085,
          pan: (s % 2 === 0 ? -0.38 : 0.38),
          brightness: 5200,
          detuneCents: 10,
          filterDecay: 0.075,
        });
      }
    }
  }

  applySidechain(music, sr, totalFrames, beat, 0.46, 0.14);
}

function renderLofi88(drums, music, duration, sr, totalFrames, rng) {
  const bpm = 88;
  const beat = 60 / bpm;
  const step16 = beat / 4;
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur) + 1;
  const swing = 0.018;

  // Warm jazzy ii - V - I - VI progression (Dm9 - G13 - Cmaj9 - Am9)
  const chords = [
    { root: 38, notes: [50, 53, 57, 60, 64], melody: [69, 72, 67, 64] },
    { root: 43, notes: [53, 57, 59, 64], melody: [71, 69, 67, 64] },
    { root: 36, notes: [48, 52, 55, 59, 62], melody: [67, 71, 74, 72] },
    { root: 45, notes: [52, 55, 57, 60, 64], melody: [69, 67, 64, 60] },
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart > duration) break;
    const chord = chords[bar % chords.length];

    // Warm electric piano chords (strummed slightly for human feel)
    for (let n = 0; n < chord.notes.length; n++) {
      const strum = n * 0.014;
      const pan = ((n / Math.max(1, chord.notes.length - 1)) * 2 - 1) * 0.48;
      addElectricPianoNote(music, barStart + strum, sr, totalFrames, chord.notes[n], {
        dur: barDur * 0.96,
        gain: 0.115,
        pan,
      });
    }
    // Gentle mid-bar re-voicing accent
    if (barStart + beat * 2.5 < duration) {
      addElectricPianoNote(music, barStart + beat * 2.5, sr, totalFrames, chord.notes[chord.notes.length - 1] + 12, {
        dur: beat * 1.3,
        gain: 0.065,
        pan: 0.35,
      });
    }

    // Mellow bell-like motif
    const mNote = chord.melody[bar % chord.melody.length];
    addElectricPianoNote(music, barStart + beat * 1.5, sr, totalFrames, mNote + 12, {
      dur: beat * 1.1,
      gain: 0.06,
      pan: -0.32,
    });

    // Warm round bass
    addSawBassNote(music, barStart, sr, totalFrames, chord.root, {
      dur: beat * 2.1,
      gain: 0.34,
      cutoff: 320,
      subMix: 0.82,
    });
    if (barStart + beat * 2.5 < duration) {
      addSawBassNote(music, barStart + beat * 2.5, sr, totalFrames, chord.root + 7, {
        dur: beat * 1.25,
        gain: 0.25,
        cutoff: 300,
        subMix: 0.85,
      });
    }

    // Swung chill boom-bap drums
    for (let s = 0; s < 16; s++) {
      const t = barStart + s * step16 + (s % 2 === 1 ? swing : 0);
      if (t > duration) break;

      if (s === 0 || s === 7 || s === 10) {
        addKick(drums, t, sr, totalFrames, {
          gain: s === 0 ? 0.62 : 0.46,
          startHz: 118,
          endHz: 46,
          ampDecay: 0.15,
          clickGain: 0.08,
          drive: 1.15,
        });
      }
      if (s === 4 || s === 12) {
        addSnare(drums, t, sr, totalFrames, rng, {
          gain: 0.26,
          bodyHz: 165,
          dur: 0.15,
          snappy: 0.55,
          tone: 0.5,
        });
      }
      if (s % 2 === 0) {
        addHiHat(drums, t, sr, totalFrames, rng, {
          gain: s % 4 === 2 ? 0.085 : 0.055,
          dur: 0.045,
          pan: -0.15,
        });
      }
    }
  }

  // Gentle vinyl warmth & occasional subtle crackle
  let lpVinyl = 0;
  for (let i = 0; i < totalFrames; i++) {
    const r = rng();
    const hiss = (rng() * 2 - 1) * 0.0045;
    lpVinyl += 0.18 * (hiss - lpVinyl);
    const crackle = r > 0.9994 ? (rng() * 2 - 1) * 0.045 : 0;
    const p = i * 2;
    music[p] += lpVinyl + crackle * 0.8;
    music[p + 1] += lpVinyl + crackle * 0.5;
  }

  applySidechain(music, sr, totalFrames, beat * 2, 0.2, 0.2);
}

function renderArcade136(drums, music, duration, sr, totalFrames, rng) {
  const bpm = 136;
  const beat = 60 / bpm;
  const step16 = beat / 4;
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur) + 1;
  const introBars = duration >= 8 ? 1 : 0;

  // Joyful retro-modern chiptune/synthpop progression in C major (C -> G -> Am -> F)
  const chords = [
    { root: 48, arp: [60, 64, 67, 72], lead: [72, 76, 79, 84, 79, 76, 74, 76] },
    { root: 43, arp: [59, 62, 67, 71], lead: [71, 74, 79, 83, 79, 74, 72, 74] },
    { root: 45, arp: [60, 64, 69, 72], lead: [72, 76, 81, 84, 81, 79, 76, 74] },
    { root: 41, arp: [60, 65, 69, 72], lead: [72, 77, 81, 79, 76, 74, 72, 74] },
  ];

  const bassSteps = [
    [0, 0], [2, 12], [4, 0], [6, 7], [8, 0], [10, 12], [12, 0], [14, 7],
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    if (barStart > duration) break;
    const chord = chords[bar % chords.length];
    const isIntro = bar < introBars;

    // Rapid 8-bit sparkly chord arpeggios alternating left & right
    for (const s of [0, 6, 10, 14]) {
      const t = barStart + s * step16;
      if (t > duration) break;
      addChipArpChord(music, t, sr, totalFrames, chord.arp, {
        dur: step16 * 3.4,
        stepSec: 0.034,
        gain: isIntro ? 0.085 : 0.095,
        pan: s % 4 === 0 ? -0.52 : 0.52,
        duty: 0.18,
      });
    }

    // Bouncy NES-style triangle bass
    for (const [s, offset] of bassSteps) {
      const t = barStart + s * step16;
      if (t > duration) break;
      addTriangleBassNote(music, t, sr, totalFrames, chord.root + offset, {
        dur: step16 * 1.65,
        gain: (offset === 0 ? 0.36 : 0.28) * (isIntro ? 0.8 : 1.0),
      });
    }

    for (let s = 0; s < 16; s++) {
      const t = barStart + s * step16;
      if (t > duration) break;

      if (isIntro) {
        // Energetic build-up: rising pulse arpeggio + snare roll into drop
        const riseMidi = 60 + Math.floor((s / 16) * 24);
        addPulseLeadNote(music, t, sr, totalFrames, riseMidi, {
          dur: step16 * 1.1,
          gain: 0.08 + (s / 16) * 0.06,
          pan: (s % 2 === 0 ? -0.4 : 0.4),
          duty: 0.25,
          vibratoCents: 0,
        });
        if (s % 4 === 0) {
          addKick(drums, t, sr, totalFrames, { gain: 0.58, startHz: 165, endHz: 50, ampDecay: 0.11 });
        }
        if (s >= 8 && (s % 2 === 0 || s >= 12)) {
          addSnare(drums, t, sr, totalFrames, rng, {
            gain: 0.18 + ((s - 8) / 8) * 0.32,
            bodyHz: 215 + (s - 8) * 8,
            dur: 0.13,
          });
        }
      } else {
        // Full 136 BPM arcade-pop drop!
        if (s % 4 === 0 || (bar % 4 === 3 && s === 14)) {
          addKick(drums, t, sr, totalFrames, {
            gain: s % 4 === 0 ? 0.78 : 0.54,
            startHz: 180,
            endHz: 48,
            ampDecay: 0.125,
            drive: 1.5,
          });
        }
        if (s === 4 || s === 12) {
          addSnare(drums, t, sr, totalFrames, rng, { gain: 0.4, bodyHz: 225, dur: 0.18, snappy: 0.84 });
          addClap(drums, t, sr, totalFrames, rng, { gain: 0.26 });
        }
        if (s % 4 === 2) {
          addHiHat(drums, t, sr, totalFrames, rng, { gain: 0.17, open: true, pan: 0.28 });
        } else if (s % 2 === 1) {
          addHiHat(drums, t, sr, totalFrames, rng, { gain: 0.095, open: false, pan: -0.24 });
        } else {
          addHiHat(drums, t, sr, totalFrames, rng, { gain: 0.105, open: false, pan: 0.12 });
        }

        // Joyful crisp pulse-wave lead arpeggio melody
        if (s % 2 === 0 || s === 7 || s === 15) {
          const idx = Math.floor(s / 2) % chord.lead.length;
          const octaveLift = bar % 2 === 1 && s >= 12 ? 12 : 0;
          const leadNote = chord.lead[idx] + octaveLift;
          addPulseLeadNote(music, t, sr, totalFrames, leadNote, {
            dur: s % 4 === 0 ? step16 * 2.1 : step16 * 1.45,
            gain: s % 4 === 0 ? 0.135 : 0.10,
            pan: s % 4 === 0 ? -0.34 : 0.34,
            duty: bar % 2 === 0 ? 0.25 : 0.125,
            vibratoCents: s % 4 === 0 ? 16 : 6,
          });
        }

        // Subtle sparkling modern synth pluck doubling on accents
        if (s === 0 || s === 6 || s === 12) {
          addPluckNote(music, t, sr, totalFrames, chord.arp[s % chord.arp.length] + 12, {
            dur: step16 * 2.2,
            gain: 0.095,
            pan: s === 6 ? 0.55 : -0.45,
            brightness: 5600,
          });
        }
      }
    }
  }

  applySidechain(music, sr, totalFrames, beat, 0.44, 0.11);
}

/* ============================================================================
 * Sound Effects (SFX) Synthesizers
 * ============================================================================ */

function normalizeSfxType(type) {
  if (!type || typeof type !== 'string') return null;
  const key = type.trim().toLowerCase();
  if (SFX_TYPES.includes(key)) return key;
  // Friendly aliases if a storyboard author writes a synonym
  if (key.includes('whoosh') || key.includes('swipe') || key.includes('sweep')) return 'whoosh';
  if (key.includes('pop') || key.includes('bubble')) return 'pop';
  if (key.includes('boing') || key.includes('spring') || key.includes('bounce')) return 'boing';
  if (key.includes('drop') || key.includes('boom') || key.includes('impact') || key.includes('hit')) return 'drop';
  if (key.includes('click') || key.includes('type') || key.includes('key') || key.includes('tap')) return 'click';
  if (key.includes('sparkle') || key.includes('shimmer') || key.includes('magic') || key.includes('confetti')) return 'sparkle';
  if (key.includes('ding') || key.includes('bell') || key.includes('chime') || key.includes('success')) return 'ding';
  if (key.includes('glitch') || key.includes('zap') || key.includes('static')) return 'glitch';
  if (key.includes('alarm') || key.includes('beep') || key.includes('alert') || key.includes('warn')) return 'alarm';
  return null;
}

function addSfxEvent(out, event, sr, totalFrames, rng) {
  const sfxType = normalizeSfxType(event?.type);
  if (!sfxType) return;
  const startTime = Number.isFinite(event.time) ? Math.max(0, event.time) : 0;
  const gain = Number.isFinite(event.gain) ? clamp(event.gain, 0, 2.5) : 1.0;
  if (gain <= 0) return;

  const startIdx = Math.floor(startTime * sr);

  switch (sfxType) {
    case 'pop': {
      // Bubbly pitch-up plop
      const dur = 0.145;
      const len = Math.floor(dur * sr);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const idx = startIdx + i;
        if (idx < 0 || idx >= totalFrames) continue;
        const t = i / sr;
        const u = t / dur;
        const freq = 260 * Math.pow(3.6, Math.pow(u, 0.52));
        phase += (TWO_PI * freq) / sr;
        const attack = t < 0.004 ? t / 0.004 : 1;
        const env = attack * Math.pow(1 - u, 1.8) * Math.exp(-t / 0.065);
        const val = (Math.sin(phase) * 0.85 + Math.sin(phase * 2) * 0.2 * (1 - u)) * env * 0.62 * gain;
        const p = idx * 2;
        out[p] += val;
        out[p + 1] += val;
      }
      break;
    }

    case 'boing': {
      // Playful elastic spring pitch-bend
      const dur = 0.44;
      const len = Math.floor(dur * sr);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const idx = startIdx + i;
        if (idx < 0 || idx >= totalFrames) continue;
        const t = i / sr;
        const u = t / dur;
        const baseFreq = 175 + 240 * (1 - Math.exp(-t / 0.085));
        const wobble = Math.sin(TWO_PI * 19 * t) * 75 * Math.exp(-t / 0.19);
        const freq = Math.max(90, baseFreq + wobble);
        phase += (TWO_PI * freq) / sr;
        const attack = t < 0.006 ? t / 0.006 : 1;
        const env = attack * Math.exp(-t / 0.16) * (1 - u * 0.25);
        const val = (Math.sin(phase) * 0.78 + Math.sin(phase * 2) * 0.22) * env * 0.54 * gain;
        const [gL, gR] = panGains(Math.sin(TWO_PI * 7 * t) * 0.28);
        const p = idx * 2;
        out[p] += val * gL;
        out[p + 1] += val * gR;
      }
      break;
    }

    case 'whoosh': {
      // Sweeping resonant filtered noise with stereo movement
      const dur = 0.34;
      const len = Math.floor(dur * sr);
      let lp = 0;
      let bp = 0;
      for (let i = 0; i < len; i++) {
        const idx = startIdx + i;
        if (idx < 0 || idx >= totalFrames) continue;
        const t = i / sr;
        const u = t / dur;
        const noise = rng() * 2 - 1;
        // Center frequency arcs up then relaxes
        const arch = Math.sin(Math.PI * u);
        const cut = 260 + 2900 * Math.pow(arch, 1.3);
        const f = clamp((TWO_PI * cut) / sr, 0.015, 0.72);
        const q = 0.32;
        const hp = noise - lp - q * bp;
        bp += f * hp;
        lp += f * bp;
        const env = Math.pow(arch, 1.45);
        const val = clamp(bp * 0.85, -1, 1) * env * 0.56 * gain;
        const [gL, gR] = panGains(-0.68 + 1.36 * u);
        const p = idx * 2;
        out[p] += val * gL;
        out[p + 1] += val * gR;
      }
      break;
    }

    case 'drop': {
      // Heavy sub-bass impact + crisp metallic crash shimmer
      const dur = 0.58;
      const len = Math.floor(dur * sr);
      let subPhase = 0;
      let prevN = 0;
      for (let i = 0; i < len; i++) {
        const idx = startIdx + i;
        if (idx < 0 || idx >= totalFrames) continue;
        const t = i / sr;
        const subFreq = 35 + 115 * Math.exp(-t / 0.055);
        subPhase += (TWO_PI * subFreq) / sr;
        const subEnv = (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t / 0.21);
        const sub = Math.tanh(Math.sin(subPhase) * 1.9) * subEnv * 0.65;

        const nL = rng() * 2 - 1;
        const nR = rng() * 2 - 1;
        const crashL = (nL - 0.7 * prevN) * Math.exp(-t / 0.17) * 0.26;
        const crashR = (nR - 0.7 * prevN) * Math.exp(-t / 0.17) * 0.26;
        prevN = nL;

        const p = idx * 2;
        out[p] += (sub + crashL) * gain;
        out[p + 1] += (sub + crashR) * gain;
      }
      break;
    }

    case 'click': {
      // Crisp mechanical keycap click + tiny bottom-out thock
      const dur = 0.05;
      const len = Math.floor(dur * sr);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const idx = startIdx + i;
        if (idx < 0 || idx >= totalFrames) continue;
        const t = i / sr;
        const n = rng() * 2 - 1;
        const snap = (n - prev) * Math.exp(-t / 0.0022) * 0.45;
        prev = n;
        const clickTone = (Math.sin(TWO_PI * 2400 * t) * 0.5 + Math.sin(TWO_PI * 4100 * t) * 0.35) * Math.exp(-t / 0.0045);
        const thock = t > 0.007 ? Math.sin(TWO_PI * 680 * (t - 0.007)) * Math.exp(-(t - 0.007) / 0.006) * 0.32 : 0;
        const val = (snap + clickTone + thock) * 0.65 * gain;
        const p = idx * 2;
        out[p] += val;
        out[p + 1] += val;
      }
      break;
    }

    case 'sparkle': {
      // Twinkling high chime arpeggio across the stereo field with subtle Haas width
      const notes = [84, 88, 91, 95, 100]; // C6 E6 G6 B6 E7
      const pans = [-0.62, 0.56, -0.34, 0.64, 0.08];
      const spacing = 0.046;
      const noteDur = 0.34;
      const haasFrames = Math.round(0.004 * sr);
      for (let n = 0; n < notes.length; n++) {
        const f0 = midiToFreq(notes[n]);
        const nStart = Math.floor((startTime + n * spacing) * sr);
        const len = Math.floor(noteDur * sr);
        const [gL, gR] = panGains(pans[n]);
        const delayL = pans[n] > 0 ? haasFrames : 0;
        const delayR = pans[n] <= 0 ? haasFrames : 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const attack = t < 0.003 ? t / 0.003 : 1;
          const env = attack * Math.exp(-t / 0.095);
          const shimmer = 0.85 + 0.15 * Math.sin(TWO_PI * 16 * t);
          const tone = (Math.sin(TWO_PI * f0 * t) * 0.72 + Math.sin(TWO_PI * f0 * 2.0 * t) * 0.28 * Math.exp(-t / 0.045));
          const val = tone * env * shimmer * 0.27 * gain;
          const idxL = nStart + i + delayL;
          const idxR = nStart + i + delayR;
          if (idxL >= 0 && idxL < totalFrames) out[idxL * 2] += val * gL;
          if (idxR >= 0 && idxR < totalFrames) out[idxR * 2 + 1] += val * gR;
        }
      }
      break;
    }

    case 'ding': {
      // Clear bright bell chime
      const dur = 0.68;
      const len = Math.floor(dur * sr);
      const f0 = 1046.5; // C6
      for (let i = 0; i < len; i++) {
        const idx = startIdx + i;
        if (idx < 0 || idx >= totalFrames) continue;
        const t = i / sr;
        const attack = t < 0.002 ? t / 0.002 : 1;
        const val = attack * (
          Math.sin(TWO_PI * f0 * t) * Math.exp(-t / 0.24) * 0.65 +
          Math.sin(TWO_PI * f0 * 2.0 * t) * Math.exp(-t / 0.13) * 0.25 +
          Math.sin(TWO_PI * f0 * 2.756 * t) * Math.exp(-t / 0.08) * 0.14 +
          Math.sin(TWO_PI * f0 * 4.07 * t) * Math.exp(-t / 0.045) * 0.08
        ) * 0.56 * gain;
        const p = idx * 2;
        out[p] += val;
        out[p + 1] += val;
      }
      break;
    }

    case 'glitch': {
      // Digital bitcrush & sample-and-hold stutter burst
      const dur = 0.24;
      const len = Math.floor(dur * sr);
      let held = 0;
      let holdCounter = 0;
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const idx = startIdx + i;
        if (idx < 0 || idx >= totalFrames) continue;
        const t = i / sr;
        const slice = Math.floor(t / 0.038);
        // Brief micro-dropouts between digital chunks
        if (slice === 2 || slice === 4) continue;
        const holdPeriod = 6 + ((slice * 11) % 19);
        const freq = 320 + ((slice * 430) % 1400);
        phase += (TWO_PI * freq) / sr;
        if (holdCounter <= 0) {
          const raw = Math.sin(phase) * 0.55 + (rng() * 2 - 1) * 0.45;
          // 4-bit quantization
          held = Math.round(raw * 6) / 6;
          holdCounter = holdPeriod;
        }
        holdCounter--;
        const env = Math.exp(-t / 0.16);
        const pan = slice % 2 === 0 ? -0.52 : 0.52;
        const [gL, gR] = panGains(pan);
        const val = held * env * 0.42 * gain;
        const p = idx * 2;
        out[p] += val * gL;
        out[p + 1] += val * gR;
      }
      break;
    }

    case 'alarm': {
      // Urgent double beep
      const beeps = [
        { offset: 0.0, dur: 0.125, f1: 988, f2: 1318 },
        { offset: 0.175, dur: 0.155, f1: 1046, f2: 1396 },
      ];
      for (const b of beeps) {
        const bStart = Math.floor((startTime + b.offset) * sr);
        const len = Math.floor(b.dur * sr);
        for (let i = 0; i < len; i++) {
          const idx = bStart + i;
          if (idx < 0 || idx >= totalFrames) continue;
          const t = i / sr;
          const u = t / b.dur;
          const attack = t < 0.004 ? t / 0.004 : 1;
          const release = u > 0.85 ? (1 - u) / 0.15 : 1;
          const f = u < 0.5 ? b.f1 : b.f2;
          // Softened square-like urgent tone
          const tone = Math.tanh((Math.sin(TWO_PI * f * t) + 0.35 * Math.sin(TWO_PI * f * 3 * t)) * 1.6);
          const val = tone * attack * release * 0.38 * gain;
          const p = idx * 2;
          out[p] += val;
          out[p + 1] += val;
        }
      }
      break;
    }
  }
}

/* ============================================================================
 * Beat Energy Envelope (30 Hz normalized 0..1)
 * ============================================================================ */

export function computeBeatEnergy(samples, duration, sampleRate = 44100, channels = 2, hz = 30) {
  const safeDur = Math.max(0.05, Number(duration) || 0.05);
  const count = Math.max(1, Math.ceil(safeDur * hz));
  const raw = new Float32Array(count);
  const totalFrames = Math.floor(samples.length / channels);
  const framesPerBin = sampleRate / hz;

  // Lowpass tracker emphasizes kick/bass punch alongside full-band RMS
  let lp = 0;
  const lpAlpha = clamp((TWO_PI * 190) / (TWO_PI * 190 + sampleRate), 0.005, 0.2);
  let maxVal = 0;

  for (let b = 0; b < count; b++) {
    const startFrame = Math.floor(b * framesPerBin);
    const endFrame = Math.min(totalFrames, Math.max(startFrame + 1, Math.floor((b + 1) * framesPerBin)));
    let sumSq = 0;
    let lowSq = 0;
    let n = 0;

    for (let f = startFrame; f < endFrame; f++) {
      let mono;
      if (channels === 2) {
        const p = f * 2;
        mono = (samples[p] + samples[p + 1]) * 0.5;
      } else {
        mono = samples[f * channels];
      }
      lp += lpAlpha * (mono - lp);
      sumSq += mono * mono;
      lowSq += lp * lp;
      n++;
    }

    if (n > 0) {
      const rms = Math.sqrt(sumSq / n);
      const lowRms = Math.sqrt(lowSq / n);
      const combined = rms * 0.55 + lowRms * 0.75;
      raw[b] = combined;
      if (combined > maxVal) maxVal = combined;
    }
  }

  const beatEnergy = new Array(count);
  if (maxVal < 1e-6) {
    beatEnergy.fill(0);
    return beatEnergy;
  }

  // Use 96th percentile as normalization ceiling so a single loud crash doesn't flatten the groove
  const sorted = Float32Array.from(raw).sort();
  const refPeak = Math.max(sorted[Math.floor(sorted.length * 0.96)] || maxVal, maxVal * 0.65, 1e-5);

  let smoothed = 0;
  for (let b = 0; b < count; b++) {
    const norm = clamp(raw[b] / refPeak, 0, 1);
    // Fast attack, smooth visual decay so waveforms bounce energetically
    smoothed = norm > smoothed ? smoothed * 0.25 + norm * 0.75 : smoothed * 0.62 + norm * 0.38;
    beatEnergy[b] = Math.round(clamp(smoothed, 0, 1) * 10000) / 10000;
  }

  return beatEnergy;
}

/* ============================================================================
 * Main Track Synthesizer
 * ============================================================================ */

export function synthesizeTrack({
  duration,
  style = 'pop-128',
  cuts = [],
  sfxEvents = [],
  sampleRate = 44100,
} = {}) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 1.0;
  const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.floor(sampleRate) : 44100;
  const normalizedStyle = BGM_STYLES.includes(style) ? style : 'pop-128';
  const bpm = STYLE_BPM[normalizedStyle] ?? 128;

  const totalFrames = Math.max(1, Math.ceil(safeDuration * sr));
  const drums = new Float32Array(totalFrames * 2);
  const music = new Float32Array(totalFrames * 2);
  const sfxBuf = new Float32Array(totalFrames * 2);
  const rng = createRng(0xC0DE909 ^ Math.floor(safeDuration * 1000));

  if (normalizedStyle === 'pop-128') {
    renderPop128(drums, music, safeDuration, sr, totalFrames, rng);
  } else if (normalizedStyle === 'cyber-120') {
    renderCyber120(drums, music, safeDuration, sr, totalFrames, rng);
  } else if (normalizedStyle === 'lofi-88') {
    renderLofi88(drums, music, safeDuration, sr, totalFrames, rng);
  } else if (normalizedStyle === 'arcade-136') {
    renderArcade136(drums, music, safeDuration, sr, totalFrames, rng);
  }

  // Subtle automatic whoosh + pop/drop accents around cuts (when BGM is active)
  if (normalizedStyle !== 'none' && Array.isArray(cuts)) {
    const hitType = normalizedStyle === 'cyber-120' ? 'drop' : 'pop';
    for (const cutTime of cuts) {
      if (!Number.isFinite(cutTime) || cutTime <= 0.12 || cutTime >= safeDuration - 0.08) continue;
      addSfxEvent(sfxBuf, { time: Math.max(0, cutTime - 0.16), type: 'whoosh', gain: 0.24 }, sr, totalFrames, rng);
      addSfxEvent(sfxBuf, { time: cutTime, type: hitType, gain: 0.22 }, sr, totalFrames, rng);
    }
  }

  // Mix explicit sfxEvents (always active, including when style === 'none')
  if (Array.isArray(sfxEvents)) {
    for (const ev of sfxEvents) {
      if (!ev) continue;
      addSfxEvent(sfxBuf, ev, sr, totalFrames, rng);
    }
  }

  // Master sum + gentle fade-in/out + 1-pole 30Hz DC/sub-rumble high-pass + soft limiter
  const samples = new Float32Array(totalFrames * 2);
  const fadeInFrames = Math.min(totalFrames >> 3, Math.floor(0.06 * sr));
  const fadeOutFrames = Math.min(totalFrames >> 2, Math.floor(0.35 * sr));
  const bgmMaster = normalizedStyle === 'lofi-88' ? 0.85 : 0.78;

  const hpRc = 1 / (TWO_PI * 30);
  const hpAlpha = hpRc / (hpRc + 1 / sr);
  let hpPrevInL = 0;
  let hpPrevOutL = 0;
  let hpPrevInR = 0;
  let hpPrevOutR = 0;

  for (let i = 0; i < totalFrames; i++) {
    let bgmEnv = 1;
    if (i < fadeInFrames) bgmEnv = i / fadeInFrames;
    else if (i > totalFrames - fadeOutFrames) bgmEnv = (totalFrames - i) / fadeOutFrames;

    const p = i * 2;
    const rawL = (drums[p] + music[p]) * bgmMaster * bgmEnv + sfxBuf[p];
    const rawR = (drums[p + 1] + music[p + 1]) * bgmMaster * bgmEnv + sfxBuf[p + 1];

    hpPrevOutL = hpAlpha * (hpPrevOutL + rawL - hpPrevInL);
    hpPrevInL = rawL;
    hpPrevOutR = hpAlpha * (hpPrevOutR + rawR - hpPrevInR);
    hpPrevInR = rawR;

    samples[p] = hpPrevOutL === 0 ? 0 : Math.tanh(hpPrevOutL * 1.12) * 0.94;
    samples[p + 1] = hpPrevOutR === 0 ? 0 : Math.tanh(hpPrevOutR * 1.12) * 0.94;
  }

  const beatEnergy = computeBeatEnergy(samples, safeDuration, sr, 2, 30);

  return {
    samples,
    channels: 2,
    sampleRate: sr,
    bpm,
    beatEnergy,
  };
}
