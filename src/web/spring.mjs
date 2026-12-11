// Pure deterministic physics, easing, wave, and PRNG helpers for CodePop
// 100% reproducible frame-by-frame with zero wall-clock or nondeterministic RNG calls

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

  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = -w0 * (zeta - s);
  const r2 = -w0 * (zeta + s);
  const e1 = Math.exp(r1 * dt);
  const e2 = Math.exp(r2 * dt);
  const val = 1 - (r2 * e1 - r1 * e2) / (r2 - r1);
  return Math.abs(1 - val) < 1e-5 ? 1 : val;
}

/**
 * Elastic pop-in scale with lively overshoot settling to 1.
 */
export function popScale(t, delay = 0) {
  if (t <= delay) return 0;
  return Math.max(0, spring(t, { stiffness: 320, damping: 14, mass: 1, delay }));
}

/**
 * Continuous smooth breathing / bobbing wave so nothing ever sits static.
 */
export function floatWave(t, amp = 8, freq = 1.4, phase = 0) {
  return Math.sin(t * freq * Math.PI * 2 + phase) * amp;
}

/**
 * Energetic playful wiggle oscillation bounded by [-amp, amp].
 */
export function wiggle(t, amp = 4, freq = 5, phase = 0) {
  return Math.sin(t * freq * Math.PI * 2 + phase) * amp;
}

/**
 * Pure deterministic hash -> [0, 1) float. Accepts number or string seed.
 */
export function seededRandom(seed) {
  let h = 0x811c9dc5;
  if (typeof seed === 'string') {
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  } else {
    const n = Number.isFinite(seed) ? seed : 0;
    const scaled = Math.floor(n * 100003) | 0;
    h = (scaled ^ 0x6d2b79f5) | 0;
  }
  h = Math.imul(h ^ (h >>> 15), h | 1);
  h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
}

export function createRng(seed) {
  let step = 0;
  const base = typeof seed === 'string' ? Math.floor(seededRandom(seed) * 1e9) : (seed | 0);
  return () => {
    step += 1;
    return seededRandom(base + step * 1664525 + 1013904223);
  };
}

/**
 * Quantize continuous time `t` to a stepped framerate (e.g. 12fps "on twos/fives")
 * so hand-drawn/chalk/stop-motion subjects step crisply while camera & lighting stay smooth.
 */
export function stepFps(t, fps = 12) {
  const rate = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : 12;
  const safeT = Math.max(0, Number.isFinite(Number(t)) ? Number(t) : 0);
  return Math.floor(safeT * rate) / rate;
}

/**
 * Deterministic stepped micro-jitter `{ dx, dy, rot }` locked to `stepFps(t, fps)` frames,
 * bounded strictly within `[-|amp|, |amp|]` for classic 12fps hand-drawn line boil.
 */
export function stepJitter(t, fps = 12, seed = 1, amp = 1) {
  const rate = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : 12;
  const quantized = stepFps(t, rate);
  const frameIdx = Math.round(quantized * rate);
  const mag = Math.abs(Number.isFinite(Number(amp)) ? Number(amp) : 1);
  if (mag === 0) return { dx: 0, dy: 0, rot: 0 };

  const base = typeof seed === 'string'
    ? Math.floor(seededRandom(seed) * 1e7)
    : (Number.isFinite(Number(seed)) ? Number(seed) : 1);
  const rx = seededRandom(base * 1009 + frameIdx * 137 + 17) * 2 - 1;
  const ry = seededRandom(base * 1009 + frameIdx * 137 + 53) * 2 - 1;
  const rr = seededRandom(base * 1009 + frameIdx * 137 + 97) * 2 - 1;
  return {
    dx: rx * mag,
    dy: ry * mag,
    rot: rr * mag,
  };
}
