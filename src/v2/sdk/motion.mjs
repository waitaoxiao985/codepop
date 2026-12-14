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

/**
 * Clamped cubic Hermite smoothstep (`t*t*(3-2*t)`).
 * Supports both GLSL 3-arg `smoothstep(edge0, edge1, x)` and 1-arg easing `smoothstep(u)`.
 */
export function smoothstep(edge0, edge1, x) {
  if (edge1 === undefined && x === undefined) {
    const u = clamp(Number(edge0) || 0, 0, 1);
    return u * u * (3 - 2 * u);
  }
  const e0 = Number(edge0) || 0;
  const e1 = Number(edge1) || 0;
  const v = Number(x) || 0;
  if (e1 === e0) return v < e0 ? 0 : 1;
  const u = clamp((v - e0) / (e1 - e0), 0, 1);
  return u * u * (3 - 2 * u);
}

/** Clamped linear progress in [0, 1] over [start, end]; safe when end <= start. */
export function progress(t, start, end) {
  const time = Number(t) || 0;
  const s = Number(start) || 0;
  const e = Number(end) || 0;
  if (e <= s) return time >= s ? 1 : 0;
  return clamp((time - s) / (e - s), 0, 1);
}

/**
 * Fade-in → hold → fade-out envelope in [0, 1].
 * Ramps 0→1 across [inStart, inEnd], holds 1 across [inEnd, outStart], ramps 1→0 across [outStart, outEnd].
 */
export function envelope(t, inStart, inEnd, outStart, outEnd, easeFn = smoothstep) {
  const time = Number(t) || 0;
  const sIn = Number(inStart) || 0;
  const eIn = Number(inEnd) || 0;
  const sOut = Number(outStart) || 0;
  const eOut = Number(outEnd) || 0;
  const ease = typeof easeFn === 'function' ? easeFn : smoothstep;

  let fadeIn;
  if (time < sIn) fadeIn = 0;
  else if (eIn <= sIn) fadeIn = 1;
  else if (time < eIn) fadeIn = ease(progress(time, sIn, eIn));
  else fadeIn = 1;

  let fadeOut;
  if (eOut <= sOut) fadeOut = time >= sOut ? 0 : 1;
  else if (time <= sOut) fadeOut = 1;
  else if (time >= eOut) fadeOut = 0;
  else fadeOut = 1 - ease(progress(time, sOut, eOut));

  return clamp(fadeIn * fadeOut, 0, 1);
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

/**
 * Pure multi-segment timeline lookup.
 * Accepts `[{ id, start, end, ... }]` or `[{ id, duration, ... }]` (sequentially
 * accumulated from 0 when `start` is omitted). Returns a pure lookup function
 * `(t) => ({ active, id, index, start, end, duration, localT, progress })`.
 */
export function createTimeline(segments) {
  let cursor = 0;
  const normalized = (Array.isArray(segments) ? segments : []).map((seg, i) => {
    const s = seg && typeof seg === 'object' ? seg : {};
    const hasStart = s.start !== undefined && Number.isFinite(Number(s.start));
    const hasEnd = s.end !== undefined && Number.isFinite(Number(s.end));
    const hasDur = s.duration !== undefined && Number.isFinite(Number(s.duration));
    const start = hasStart ? Number(s.start) : cursor;
    const end = hasEnd ? Number(s.end) : (hasDur ? start + Math.max(0, Number(s.duration)) : start);
    const duration = Math.max(0, end - start);
    cursor = end;
    return Object.freeze({
      ...s,
      id: s.id !== undefined ? s.id : String(i),
      index: i,
      start,
      end,
      duration,
    });
  });

  const totalDuration = normalized.reduce((acc, s) => Math.max(acc, s.end), 0);

  const lookup = (t) => {
    const time = Number(t) || 0;
    for (let i = 0; i < normalized.length; i += 1) {
      const seg = normalized[i];
      if (time >= seg.start && time < seg.end) {
        const localT = time - seg.start;
        const prog = seg.duration > 0 ? clamp(localT / seg.duration, 0, 1) : 1;
        return {
          active: true,
          id: seg.id,
          index: seg.index,
          start: seg.start,
          end: seg.end,
          duration: seg.duration,
          localT,
          progress: prog,
        };
      }
    }
    return {
      active: false,
      id: null,
      index: -1,
      start: 0,
      end: 0,
      duration: 0,
      localT: 0,
      progress: 0,
    };
  };

  lookup.segments = Object.freeze(normalized);
  lookup.duration = totalDuration;
  return lookup;
}

const WAYPOINT_META_KEYS = new Set(['t', 'ease', 'mode', 'spring', 'stiffness', 'damping', 'mass']);

/**
 * Pure multi-waypoint interpolator for numeric properties (`{ t, x, y, ... }` or
 * `{ t, value }`). Supports eased transitions (default `smoothstep`) or
 * critically-damped spring transitions (`opts.mode === 'spring'` or `opts.spring`).
 */
export function createWaypointTrack(waypoints, opts = {}) {
  const rawList = Array.isArray(waypoints) ? waypoints : [];
  if (rawList.length === 0) return () => ({});

  const sorted = rawList
    .map((wp, idx) => ({ wp: wp && typeof wp === 'object' ? wp : {}, idx, t: Number(wp?.t) || 0 }))
    .sort((a, b) => (a.t !== b.t ? a.t - b.t : a.idx - b.idx));

  const keys = [];
  const keySet = new Set();
  for (const { wp } of sorted) {
    for (const k of Object.keys(wp)) {
      if (WAYPOINT_META_KEYS.has(k) || keySet.has(k)) continue;
      if (typeof wp[k] === 'number' && Number.isFinite(wp[k])) {
        keySet.add(k);
        keys.push(k);
      }
    }
  }

  // Forward-fill missing numeric keys across waypoints so every node has a complete vector.
  const prevVals = Object.create(null);
  for (const k of keys) prevVals[k] = 0;
  const nodes = sorted.map(({ wp, t }) => {
    const values = Object.create(null);
    for (const k of keys) {
      if (typeof wp[k] === 'number' && Number.isFinite(wp[k])) {
        values[k] = wp[k];
        prevVals[k] = wp[k];
      } else {
        values[k] = prevVals[k];
      }
    }
    return {
      t,
      values,
      ease: typeof wp.ease === 'function' ? wp.ease : null,
      mode: wp.mode || null,
      spring: wp.spring || null,
      stiffness: wp.stiffness,
      damping: wp.damping,
      mass: wp.mass,
    };
  });

  const defaultEase = typeof opts.ease === 'function' ? opts.ease : smoothstep;
  const defaultSpringMode = opts.mode === 'spring' || Boolean(opts.spring);
  const baseSpringCfg = typeof opts.spring === 'object' && opts.spring !== null ? opts.spring : {};
  const defaultStiffness = Number.isFinite(Number(opts.stiffness ?? baseSpringCfg.stiffness))
    ? Math.max(0.0001, Number(opts.stiffness ?? baseSpringCfg.stiffness)) : 180;
  const defaultMass = Number.isFinite(Number(opts.mass ?? baseSpringCfg.mass))
    ? Math.max(0.0001, Number(opts.mass ?? baseSpringCfg.mass)) : 1;
  const defaultDamping = opts.damping !== undefined || baseSpringCfg.damping !== undefined
    ? Math.max(0, Number(opts.damping ?? baseSpringCfg.damping))
    : 2 * Math.sqrt(defaultStiffness * defaultMass);

  const snapshot = (node) => {
    const out = {};
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      out[k] = node.values[k];
    }
    return out;
  };

  return (t) => {
    const time = Number(t) || 0;
    if (nodes.length === 1 || time <= nodes[0].t) return snapshot(nodes[0]);
    const last = nodes[nodes.length - 1];
    if (time >= last.t) return snapshot(last);

    let segIdx = 0;
    while (segIdx < nodes.length - 2 && time >= nodes[segIdx + 1].t) segIdx += 1;
    const n0 = nodes[segIdx];
    const n1 = nodes[segIdx + 1];
    const dur = n1.t - n0.t;
    const dt = time - n0.t;

    let k;
    if (dur <= 0) {
      k = 1;
    } else {
      const useSpring = n1.mode === 'spring' || n1.spring
        || (n1.mode !== 'ease' && (n0.mode === 'spring' || defaultSpringMode));
      if (useSpring) {
        const localSpring = typeof n1.spring === 'object' && n1.spring !== null ? n1.spring : {};
        const stiffness = Number.isFinite(Number(n1.stiffness ?? localSpring.stiffness))
          ? Math.max(0.0001, Number(n1.stiffness ?? localSpring.stiffness)) : defaultStiffness;
        const mass = Number.isFinite(Number(n1.mass ?? localSpring.mass))
          ? Math.max(0.0001, Number(n1.mass ?? localSpring.mass)) : defaultMass;
        const hasDamping = n1.damping !== undefined || localSpring.damping !== undefined;
        const damping = hasDamping
          ? Math.max(0, Number(n1.damping ?? localSpring.damping))
          : (n1.stiffness !== undefined || localSpring.stiffness !== undefined || n1.mass !== undefined || localSpring.mass !== undefined
            ? 2 * Math.sqrt(stiffness * mass)
            : defaultDamping);
        const spOpts = { stiffness, damping, mass, delay: 0 };
        const sEnd = spring(dur, spOpts);
        k = sEnd > 1e-6 ? spring(dt, spOpts) / sEnd : progress(time, n0.t, n1.t);
      } else {
        const easeFn = n1.ease || n0.ease || defaultEase;
        k = easeFn(progress(time, n0.t, n1.t));
      }
    }

    const out = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      out[key] = lerp(n0.values[key], n1.values[key], k);
    }
    return out;
  };
}

export { seededRandom, createRng } from './random.mjs';
