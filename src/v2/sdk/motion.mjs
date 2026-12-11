// CodePop v2 neutral SDK — motion math: easing, analytical springs, stepped frame
// rates, waves and noise. Pure functions of time; zero wall-clock / Math.random().

import { seededRandom } from './random.mjs';

export function clamp(x, a = 0, b = 1) {
  if (x < a) return a;
  if (x > b) return b;
  return x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function remap(x, inMin, inMax, outMin = 0, outMax = 1, shouldClamp = true) {
  if (inMax === inMin) return outMax;
  const raw = (x - inMin) / (inMax - inMin);
  const t = shouldClamp ? clamp(raw, 0, 1) : raw;
  return lerp(outMin, outMax, t);
}

export function easeOutCubic(t) {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}

export function easeInOutCubic(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function easeOutBack(t, overshoot = 1.70158) {
  const u = clamp(t, 0, 1);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + overshoot * Math.pow(u - 1, 2);
}

/**
 * Analytical damped harmonic spring settling smoothly to 1 with natural overshoot.
 * Returns 0 for t <= delay.
 */
export function spring(t, { stiffness = 240, damping = 16, mass = 1, delay = 0 } = {}) {
  const dt = t - delay;
  if (dt <= 0) return 0;

  const m = Math.max(0.0001, mass);
  const k = Math.max(0.0001, stiffness);
  const c = Math.max(0, damping);

  const w0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  if (zeta < 0.9999) {
    const env = Math.exp(-zeta * w0 * dt);
    if (env < 1e-5) return 1;
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - env * (Math.cos(wd * dt) + ((zeta * w0) / wd) * Math.sin(wd * dt));
  }

  if (zeta <= 1.0001) {
    const env = Math.exp(-w0 * dt);
    if (env < 1e-5) return 1;
    return 1 - env * (1 + w0 * dt);
  }

  const root = Math.sqrt(zeta * zeta - 1);
  const r1 = -w0 * (zeta - root);
  const r2 = -w0 * (zeta + root);
  const denom = r2 - r1;
  if (Math.abs(denom) < 1e-8) return 1 - Math.exp(r1 * dt) * (1 - r1 * dt);
  const c2 = r1 / denom;
  const c1 = -r2 / denom;
  return 1 + c1 * Math.exp(r1 * dt) + c2 * Math.exp(r2 * dt);
}

/**
 * Quantize time to discrete 12fps "On Twos" steps for authentic hand-drawn cadence.
 */
export function stepFps(timeSec, fps = 12) {
  const rate = Math.max(1, fps);
  return Math.floor(timeSec * rate) / rate;
}

/**
 * Deterministic 2D line-boil / pencil jitter offset evaluated at stepped 12fps frames.
 */
export function stepJitter(timeSec, fps = 12, seed = 1, scale = 1.2) {
  const frameIdx = Math.floor(stepFps(timeSec, fps) * fps);
  const dx = (seededRandom(seed * 73 + frameIdx * 17 + 1) - 0.5) * 2 * scale;
  const dy = (seededRandom(seed * 73 + frameIdx * 17 + 97) - 0.5) * 2 * scale;
  return { dx, dy, frameIdx };
}

/** Smooth periodic wave in [-1, 1]. */
export function wave(timeSec, freqHz = 1, phase = 0) {
  return Math.sin((timeSec * freqHz + phase) * Math.PI * 2);
}

/** Deterministic smooth 1D value noise in [0, 1]. */
export function noise1D(x, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = seededRandom(i + seed * 1000);
  const b = seededRandom(i + 1 + seed * 1000);
  return lerp(a, b, u);
}

export { seededRandom, createRng } from './random.mjs';
