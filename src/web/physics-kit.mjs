// Pure deterministic physics simulation & scientific visual primitives for CodePop
// Zero npm dependencies, 100% deterministic pure functions of timeSec (fixed dt = 1/60s precomputation).
// Zero wall-clock timestamps, zero nondeterministic RNG, zero external fonts/CDN URLs, zero CSS animations.
// Native 16:9 (1920x1080) & 9:16 (1080x2060 optical-center) + dark/light world adaptive.

import {
  clamp,
  lerp,
  remap,
  easeOutCubic,
  easeInOutCubic,
  easeOutBack,
  popScale,
  floatWave,
  seededRandom,
  createRng,
} from './spring.mjs';
import { alphaColor } from './scene-kit.mjs';

const TAU = Math.PI * 2;
const FIXED_DT = 1 / 60;

const FONT_SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, 'Times New Roman', serif";
const FONT_SANS = "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', system-ui, sans-serif";
const FONT_LATIN_SERIF = "'Cormorant Garamond', 'Baskerville', 'Palatino Linotype', Georgia, 'Times New Roman', serif";
const FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'SF Mono', ui-monospace, monospace";

const DARK_PALETTE = Object.freeze({
  isLight: false,
  ice: '#64E3F6',
  iceHi: '#B8F6FF',
  iceLo: '#2A7E99',
  gold: '#F8C967',
  goldHi: '#FFF0C2',
  goldLo: '#B88836',
  coral: '#F05872',
  coralHi: '#FF8FA3',
  coralLo: '#A32A42',
  teal: '#2EC4B6',
  obsidian: '#2B3648',
  ink: '#F6F8FA',
  sub: '#C2CCD8',
  mute: '#7F8C9E',
  panelBg: 'rgba(8, 13, 24, 0.84)',
  panelBorder: 'rgba(100, 227, 246, 0.34)',
  surface: 'rgba(16, 26, 46, 0.56)',
  grid: 'rgba(130, 170, 215, 0.16)',
  shadow: 'rgba(0, 0, 0, 0.52)',
});

const LIGHT_PALETTE = Object.freeze({
  isLight: true,
  ice: '#1A7A9A',
  iceHi: '#2EA8CC',
  iceLo: '#11556E',
  gold: '#B57416',
  goldHi: '#D99B38',
  goldLo: '#7D4E0D',
  coral: '#C93E32',
  coralHi: '#E25B4E',
  coralLo: '#8D231B',
  teal: '#1B8A7E',
  obsidian: '#262C36',
  ink: '#1A1D24',
  sub: '#4C5361',
  mute: '#7A8290',
  panelBg: 'rgba(250, 246, 238, 0.92)',
  panelBorder: 'rgba(122, 96, 68, 0.30)',
  surface: 'rgba(232, 223, 208, 0.72)',
  grid: 'rgba(72, 62, 50, 0.12)',
  shadow: 'rgba(42, 32, 20, 0.22)',
});

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function resolvePalette(opts = {}) {
  const isLight = Boolean(
    opts?.isLight
    ?? opts?.light
    ?? opts?.cinema?.isLight
    ?? opts?.world?.isLight
    ?? false,
  );
  const base = isLight ? LIGHT_PALETTE : DARK_PALETTE;
  const overrides = opts?.palette && typeof opts.palette === 'object' ? opts.palette : null;
  return overrides ? { ...base, ...overrides, isLight } : base;
}

function getCanvasMetrics(g, opts = {}) {
  const width = Math.max(1, num(opts.width ?? g?.canvas?.width, 1920));
  const height = Math.max(1, num(opts.height ?? g?.canvas?.height, 1080));
  const isPortrait = height > width;
  const u = Math.min(width, height) / 1080;
  return { width, height, isPortrait, u };
}

// ============================================================================
// Safe Canvas 2D Helpers (full fidelity on real Canvas, safe on minimal mocks)
// ============================================================================

function safeFill(g) {
  if (typeof g?.fill === 'function') g.fill();
}

function safeStroke(g) {
  if (typeof g?.stroke === 'function') g.stroke();
}

function safeClosePath(g) {
  if (typeof g?.closePath === 'function') g.closePath();
}

function safeRotate(g, rad) {
  if (typeof g?.rotate === 'function') g.rotate(rad);
}

function safeSetLineDash(g, dash) {
  if (typeof g?.setLineDash === 'function') g.setLineDash(dash);
}

function safeQuadCurve(g, cx, cy, x, y) {
  if (typeof g?.quadraticCurveTo === 'function') g.quadraticCurveTo(cx, cy, x, y);
  else if (typeof g?.lineTo === 'function') g.lineTo(x, y);
}

function safeBezierCurve(g, c1x, c1y, c2x, c2y, x, y) {
  if (typeof g?.bezierCurveTo === 'function') g.bezierCurveTo(c1x, c1y, c2x, c2y, x, y);
  else if (typeof g?.lineTo === 'function') g.lineTo(x, y);
}

function traceRoundedRect(g, x, y, w, h, radius = 0) {
  const r = Math.max(0, Math.min(radius, Math.abs(w) * 0.5, Math.abs(h) * 0.5));
  g.beginPath();
  if (typeof g.roundRect === 'function') {
    g.roundRect(x, y, w, h, r);
    return;
  }
  if (r <= 0.5) {
    g.rect(x, y, w, h);
    return;
  }
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  safeQuadCurve(g, x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  safeQuadCurve(g, x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  safeQuadCurve(g, x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  safeQuadCurve(g, x, y, x + r, y);
  safeClosePath(g);
}

function traceEllipse(g, cx, cy, rx, ry, rotation = 0, start = 0, end = TAU) {
  const arx = Math.max(0.1, Math.abs(rx));
  const ary = Math.max(0.1, Math.abs(ry));
  if (typeof g.ellipse === 'function') {
    g.beginPath();
    g.ellipse(cx, cy, arx, ary, rotation, start, end);
    return;
  }
  g.save();
  g.translate(cx, cy);
  if (rotation) safeRotate(g, rotation);
  g.scale(arx, ary);
  g.beginPath();
  g.arc(0, 0, 1, start, end);
  g.restore();
}

function measureTextWidth(g, text, fallbackCharPx = 14) {
  const str = String(text ?? '');
  if (!str) return 0;
  if (typeof g?.measureText === 'function') {
    const m = g.measureText(str);
    if (m && Number.isFinite(m.width)) return m.width;
  }
  return str.length * fallbackCharPx;
}

function drawGlowDot(g, x, y, radius, color, coreColor = '#FFFFFF', alpha = 1) {
  const r = Math.max(0.5, radius);
  const a = clamp(alpha, 0, 1);
  if (a <= 0.002) return;
  g.save();
  g.globalAlpha *= a;
  const grad = g.createRadialGradient(x, y, 0, x, y, r * 3.2);
  grad.addColorStop(0, alphaColor(coreColor, 0.95));
  grad.addColorStop(0.28, alphaColor(color, 0.78));
  grad.addColorStop(0.68, alphaColor(color, 0.22));
  grad.addColorStop(1, alphaColor(color, 0));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r * 3.2, 0, TAU);
  safeFill(g);

  g.fillStyle = coreColor;
  g.beginPath();
  g.arc(x, y, r * 0.65, 0, TAU);
  safeFill(g);
  g.restore();
}

function drawCapsule(g, cx, cy, w, h, {
  bg, border, lineWidth = 1.5, radius, alpha = 1,
} = {}) {
  const a = clamp(alpha, 0, 1);
  if (a <= 0.002) return;
  g.save();
  g.globalAlpha *= a;
  traceRoundedRect(g, cx - w * 0.5, cy - h * 0.5, w, h, radius ?? h * 0.5);
  if (bg) {
    g.fillStyle = bg;
    safeFill(g);
  }
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = lineWidth;
    safeStroke(g);
  }
  g.restore();
}

// ============================================================================
// Exact Combinatorics & Number Formatting Helpers
// ============================================================================

const BINOM_CACHE = new Map();

export function binomialBigInt(n, k) {
  const nn = Math.max(0, Math.floor(num(n, 0)));
  const kk = Math.floor(num(k, 0));
  if (kk < 0 || kk > nn) return 0n;
  const r = Math.min(kk, nn - kk);
  if (r === 0) return 1n;
  const key = `${nn}:${r}`;
  if (BINOM_CACHE.has(key)) return BINOM_CACHE.get(key);
  let res = 1n;
  for (let i = 1; i <= r; i += 1) {
    res = (res * BigInt(nn - r + i)) / BigInt(i);
  }
  if (BINOM_CACHE.size > 4096) BINOM_CACHE.clear();
  BINOM_CACHE.set(key, res);
  return res;
}

export function formatBigNumber(value, { scientific = false, precision = 2 } = {}) {
  if (typeof value === 'bigint') {
    const neg = value < 0n;
    const digits = (neg ? -value : value).toString();
    if (scientific && digits.length > 6) {
      const exp = digits.length - 1;
      const p = Math.max(0, Math.min(6, Math.floor(precision)));
      const head = digits[0];
      const frac = p > 0 ? `.${digits.slice(1, 1 + p).padEnd(p, '0')}` : '';
      return `${neg ? '-' : ''}${head}${frac} × 10^${exp}`;
    }
    const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${neg ? '-' : ''}${grouped}`;
  }
  const n = num(value, 0);
  if (!Number.isFinite(n)) return '0';
  if (scientific && Math.abs(n) >= 1e5) {
    const exp = Math.floor(Math.log10(Math.abs(n)));
    const mantissa = n / Math.pow(10, exp);
    return `${mantissa.toFixed(Math.max(0, Math.min(6, precision)))} × 10^${exp}`;
  }
  const neg = n < 0;
  const absStr = Math.round(Math.abs(n)).toString();
  const grouped = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${grouped}`;
}

function logBinomial(n, k) {
  const big = binomialBigInt(n, k);
  if (big <= 1n) return 0;
  const str = big.toString();
  if (str.length <= 15) return Math.log(Number(str));
  const lead = Number(str.slice(0, 15)) / Math.pow(10, 14);
  return Math.log(lead) + (str.length - 1) * Math.LN10;
}

// ============================================================================
// 1. SHATTER GLASS — Drop -> Shatter (36-48 shards) -> Rewind Attempt -> Fail
// ============================================================================

function buildGlassShardTemplates(count, rng) {
  const cols = Math.max(6, Math.round(Math.sqrt(count * 1.45)));
  const rows = Math.max(5, Math.ceil(count / cols));
  const shards = [];

  for (let r = 0; r < rows && shards.length < count; r += 1) {
    const v0 = r / rows;
    const v1 = (r + 1) / rows;
    const vm = (v0 + v1) * 0.5;
    // Tapered glass tumbler profile: bottom radius 0.27, top rim radius 0.38
    const radAt = (v) => lerp(0.27, 0.38, v);
    for (let c = 0; c < cols && shards.length < count; c += 1) {
      const u0 = (c / cols) * 2 - 1;
      const u1 = ((c + 1) / cols) * 2 - 1;
      const um = (u0 + u1) * 0.5;
      const jx = (rng() - 0.5) * 0.055;
      const jy = (rng() - 0.5) * 0.055;
      const cx = um * radAt(vm) + jx;
      const cy = -vm + jy; // 0 = base on table, -1 = top rim

      const w = (u1 - u0) * radAt(vm) * (0.72 + rng() * 0.45);
      const h = (v1 - v0) * (0.78 + rng() * 0.42);
      const sides = rng() < 0.58 ? 3 : 4;
      const verts = [];
      for (let s = 0; s < sides; s += 1) {
        const ang = (s / sides) * TAU + (rng() - 0.5) * 0.55;
        const rx = w * (0.58 + rng() * 0.34);
        const ry = h * (0.58 + rng() * 0.34);
        verts.push([Math.cos(ang) * rx, Math.sin(ang) * ry]);
      }
      const isRim = r === rows - 1;
      shards.push({
        id: shards.length,
        x0: cx,
        y0: cy,
        verts,
        isRim,
        tint: rng(),
        glossPhase: rng() * TAU,
        restitution: 0.34 + rng() * 0.22,
        friction: 0.72 + rng() * 0.14,
        depthBias: (rng() - 0.5) * 0.26, // slight perspective z spread on tabletop
      });
    }
  }
  return shards;
}

function stepShardArray(states, shards, dt, gravity) {
  for (let i = 0; i < states.length; i += 1) {
    const st = states[i];
    const sh = shards[i];
    st.vy += gravity * dt;
    st.vx *= Math.pow(0.96, dt * 60);
    st.x += st.vx * dt;
    st.y += st.vy * dt;
    st.rot += st.omega * dt;

    const floorY = sh.depthBias * 0.22;
    if (st.y > floorY) {
      st.y = floorY;
      if (Math.abs(st.vy) > 0.14) {
        st.vy = -Math.abs(st.vy) * sh.restitution;
        st.vx *= sh.friction;
        st.omega = st.omega * 0.68 + st.vx * 1.4;
      } else {
        st.vy = 0;
        st.vx *= Math.pow(0.84, dt * 60);
        st.omega *= Math.pow(0.80, dt * 60);
      }
    }
  }
}

export function createShatterGlass(opts = {}) {
  const seed = opts.seed ?? 'codepop-shatter-glass-v1';
  const rng = createRng(seed);
  const shardCount = clamp(Math.round(num(opts.shardCount, 42)), 36, 48);
  const dropDuration = clamp(num(opts.dropDuration, 0.72), 0.2, 3.0);
  const dropHeight = clamp(num(opts.dropHeight, 1.55), 0.5, 3.0);
  const duration = Math.max(dropDuration + 2.0, num(opts.duration, 7.5));
  const gravity = num(opts.gravity, 4.4);
  const rewindEnabled = opts.rewindStart !== null && opts.rewindStart !== false;
  const rewindStart = rewindEnabled ? clamp(num(opts.rewindStart, dropDuration + 1.85), dropDuration + 0.4, duration - 1.2) : null;
  const rewindFailAt = rewindEnabled
    ? clamp(num(opts.rewindFailAt, rewindStart + 1.65), rewindStart + 0.5, duration - 0.4)
    : null;
  const maxReassemble = clamp(num(opts.maxReassemble, 0.78), 0.45, 0.92);

  const shards = buildGlassShardTemplates(shardCount, rng);
  const totalSteps = Math.ceil(duration / FIXED_DT) + 1;
  const impactStep = Math.round(dropDuration / FIXED_DT);

  // Forward shatter simulation (starts at impactStep)
  const shatterSteps = Math.max(1, totalSteps - impactStep);
  const forwardFrames = new Array(shatterSteps);
  const states = shards.map((sh) => {
    const spreadDir = sh.x0 >= 0 ? 1 : -1;
    const heightFactor = clamp(-sh.y0, 0, 1);
    const vx = (sh.x0 * 3.1 + spreadDir * (0.28 + rng() * 0.72)) * (0.75 + heightFactor * 0.55);
    const vy = -(0.65 + heightFactor * 1.15 + rng() * 0.85);
    const omega = (rng() - 0.5) * 14 + spreadDir * 3.2;
    return { x: sh.x0, y: sh.y0, rot: 0, vx, vy, omega };
  });

  for (let s = 0; s < shatterSteps; s += 1) {
    const snap = new Float32Array(shardCount * 3);
    for (let i = 0; i < shardCount; i += 1) {
      snap[i * 3] = states[i].x;
      snap[i * 3 + 1] = states[i].y;
      snap[i * 3 + 2] = states[i].rot;
    }
    forwardFrames[s] = snap;
    stepShardArray(states, shards, FIXED_DT, gravity);
  }

  // Secondary collapse after rewindFailAt
  let failFrames = null;
  let rewindStartSnap = null;
  let failStartSnap = null;
  if (rewindEnabled && rewindStart !== null && rewindFailAt !== null) {
    const rsIdx = clamp(Math.round((rewindStart - dropDuration) / FIXED_DT), 0, shatterSteps - 1);
    rewindStartSnap = forwardFrames[rsIdx];

    const failStep = Math.round(rewindFailAt / FIXED_DT);
    const failCount = Math.max(1, totalSteps - failStep);
    failFrames = new Array(failCount);

    // State at rewindFailAt: shards pulled maxReassemble of the way back toward cup origin with tremor
    const failStates = shards.map((sh, i) => {
      const fx = rewindStartSnap[i * 3];
      const fy = rewindStartSnap[i * 3 + 1];
      const frot = rewindStartSnap[i * 3 + 2];
      const x = lerp(fx, sh.x0, maxReassemble);
      const y = lerp(fy, sh.y0 - 0.18, maxReassemble);
      const rot = lerp(frot, 0, maxReassemble) + (rng() - 0.5) * 0.35;
      const outDir = x >= 0 ? 1 : -1;
      return {
        x,
        y,
        rot,
        vx: x * 2.4 + outDir * (0.45 + rng() * 0.95),
        vy: -(0.35 + rng() * 0.95),
        omega: (rng() - 0.5) * 18,
      };
    });

    failStartSnap = new Float32Array(shardCount * 3);
    for (let s = 0; s < failCount; s += 1) {
      const snap = new Float32Array(shardCount * 3);
      for (let i = 0; i < shardCount; i += 1) {
        snap[i * 3] = failStates[i].x;
        snap[i * 3 + 1] = failStates[i].y;
        snap[i * 3 + 2] = failStates[i].rot;
        if (s === 0) {
          failStartSnap[i * 3] = failStates[i].x;
          failStartSnap[i * 3 + 1] = failStates[i].y;
          failStartSnap[i * 3 + 2] = failStates[i].rot;
        }
      }
      failFrames[s] = snap;
      stepShardArray(failStates, shards, FIXED_DT, gravity * 1.12);
    }
  }

  // Deterministic impact micro-sparks
  const sparks = [];
  for (let i = 0; i < 24; i += 1) {
    const ang = -Math.PI * (0.08 + rng() * 0.84);
    const spd = 0.7 + rng() * 1.9;
    sparks.push({
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      size: 1.5 + rng() * 2.6,
      life: 0.35 + rng() * 0.45,
      gold: rng() < 0.35,
    });
  }

  return Object.freeze({
    kind: 'shatter-glass',
    seed,
    dt: FIXED_DT,
    duration,
    dropDuration,
    dropHeight,
    rewindStart,
    rewindFailAt,
    maxReassemble,
    shardCount,
    shards: Object.freeze(shards),
    forwardFrames,
    rewindStartSnap,
    failStartSnap,
    failFrames,
    sparks: Object.freeze(sparks),
  });
}

function sampleFloat3Frames(frames, relT, count, out) {
  const maxIdx = frames.length - 1;
  const fIdx = clamp(relT / FIXED_DT, 0, maxIdx);
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = fIdx - i0;
  const a = frames[i0];
  const b = frames[i1];
  for (let i = 0; i < count * 3; i += 1) {
    out[i] = lerp(a[i], b[i], frac);
  }
}

export function drawShatterGlass(g, simInput, tRaw = 0, opts = {}) {
  if (!g) return;
  const sim = simInput && simInput.kind === 'shatter-glass' ? simInput : createShatterGlass(simInput || opts);
  const t = clamp(num(tRaw, 0), 0, sim.duration);
  const pal = resolvePalette(opts);
  const { width, height, isPortrait, u } = getCanvasMetrics(g, opts);

  const cx = num(opts.cx ?? opts.x, width * 0.5);
  const cy = num(opts.cy ?? opts.y, isPortrait ? height * 0.53 : height * 0.62);
  const scale = num(opts.scale, (isPortrait ? 210 : 230) * u);
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  g.save();
  g.globalAlpha *= alpha;

  // 1. Perspective tabletop plane
  if (opts.showTable !== false) {
    const tableTopY = cy - scale * 0.24;
    const tableBotY = cy + scale * 0.58;
    const topHalfW = scale * (isPortrait ? 1.55 : 2.25);
    const botHalfW = scale * (isPortrait ? 2.25 : 3.35);

    g.save();
    g.beginPath();
    g.moveTo(cx - topHalfW, tableTopY);
    g.lineTo(cx + topHalfW, tableTopY);
    g.lineTo(cx + botHalfW, tableBotY);
    g.lineTo(cx - botHalfW, tableBotY);
    safeClosePath(g);

    const tGrad = g.createLinearGradient(cx, tableTopY, cx, tableBotY);
    if (pal.isLight) {
      tGrad.addColorStop(0, 'rgba(218, 206, 188, 0.14)');
      tGrad.addColorStop(0.45, 'rgba(204, 190, 168, 0.42)');
      tGrad.addColorStop(1, 'rgba(182, 166, 142, 0.12)');
    } else {
      tGrad.addColorStop(0, 'rgba(100, 227, 246, 0.03)');
      tGrad.addColorStop(0.35, 'rgba(22, 42, 74, 0.42)');
      tGrad.addColorStop(1, 'rgba(6, 11, 22, 0.08)');
    }
    g.fillStyle = tGrad;
    safeFill(g);

    // Subtle perspective grid
    g.strokeStyle = pal.grid;
    g.lineWidth = Math.max(1, 1.1 * u);
    for (let i = 1; i <= 4; i += 1) {
      const f = i / 5;
      const gy = lerp(tableTopY, tableBotY, f * f);
      const hw = lerp(topHalfW, botHalfW, f * f);
      g.beginPath();
      g.moveTo(cx - hw, gy);
      g.lineTo(cx + hw, gy);
      safeStroke(g);
    }
    for (let i = -3; i <= 3; i += 1) {
      const f = i / 3;
      g.beginPath();
      g.moveTo(cx + topHalfW * f, tableTopY);
      g.lineTo(cx + botHalfW * f, tableBotY);
      safeStroke(g);
    }

    // Horizon edge highlight
    const edgeGrad = g.createLinearGradient(cx - topHalfW, tableTopY, cx + topHalfW, tableTopY);
    edgeGrad.addColorStop(0, alphaColor(pal.ice, 0));
    edgeGrad.addColorStop(0.5, alphaColor(pal.ice, pal.isLight ? 0.38 : 0.48));
    edgeGrad.addColorStop(1, alphaColor(pal.ice, 0));
    g.strokeStyle = edgeGrad;
    g.lineWidth = Math.max(1.2, 1.8 * u);
    g.beginPath();
    g.moveTo(cx - topHalfW, tableTopY);
    g.lineTo(cx + topHalfW, tableTopY);
    safeStroke(g);
    g.restore();
  }

  // Phase detection
  const inDrop = t < sim.dropDuration;
  const inRewind = sim.rewindStart !== null && t >= sim.rewindStart && t < sim.rewindFailAt;
  const inFail = sim.rewindFailAt !== null && t >= sim.rewindFailAt;

  if (inDrop) {
    // 2A. Intact glass tumbler falling with parabolic gravity
    const p = clamp(t / sim.dropDuration, 0, 1);
    const dropY = -sim.dropHeight * (1 - p * p);
    const tilt = lerp(-0.18, 0.06, p * p);

    // Table contact shadow tightens as cup approaches table
    const shadowScale = lerp(0.45, 1.0, p * p);
    traceEllipse(g, cx, cy + scale * 0.02, scale * 0.36 * shadowScale, scale * 0.08 * shadowScale);
    g.fillStyle = alphaColor(pal.isLight ? '#3A2E20' : '#000000', lerp(0.10, 0.36, p * p));
    safeFill(g);

    g.save();
    g.translate(cx, cy + dropY * scale);
    safeRotate(g, tilt);

    const topR = scale * 0.38;
    const botR = scale * 0.27;
    const cupH = scale * 1.0;

    // Glass body silhouette
    g.beginPath();
    g.moveTo(-topR, -cupH);
    g.lineTo(topR, -cupH);
    g.lineTo(botR, 0);
    g.lineTo(-botR, 0);
    safeClosePath(g);

    const glassGrad = g.createLinearGradient(-topR, -cupH * 0.5, topR, -cupH * 0.5);
    glassGrad.addColorStop(0, alphaColor(pal.iceHi, pal.isLight ? 0.32 : 0.36));
    glassGrad.addColorStop(0.28, alphaColor(pal.ice, pal.isLight ? 0.14 : 0.16));
    glassGrad.addColorStop(0.72, alphaColor(pal.ice, pal.isLight ? 0.08 : 0.10));
    glassGrad.addColorStop(1, alphaColor(pal.iceHi, pal.isLight ? 0.28 : 0.34));
    g.fillStyle = glassGrad;
    safeFill(g);

    g.strokeStyle = alphaColor(pal.iceHi, pal.isLight ? 0.78 : 0.85);
    g.lineWidth = Math.max(1.5, 2.2 * u);
    safeStroke(g);

    // Inner amber liquid slosh hint
    const liqY = -cupH * 0.42;
    const liqR = lerp(botR, topR, 0.42) * 0.9;
    g.beginPath();
    g.moveTo(-liqR, liqY);
    g.lineTo(liqR, liqY);
    g.lineTo(botR * 0.9, -scale * 0.04);
    g.lineTo(-botR * 0.9, -scale * 0.04);
    safeClosePath(g);
    g.fillStyle = alphaColor(pal.gold, pal.isLight ? 0.28 : 0.24);
    safeFill(g);

    // Top rim & base ellipses
    traceEllipse(g, 0, -cupH, topR, topR * 0.19);
    g.strokeStyle = alphaColor(pal.iceHi, 0.9);
    g.lineWidth = Math.max(1.4, 2.0 * u);
    safeStroke(g);

    traceEllipse(g, 0, 0, botR, botR * 0.18);
    g.fillStyle = alphaColor(pal.ice, 0.22);
    safeFill(g);
    g.strokeStyle = alphaColor(pal.iceHi, 0.65);
    safeStroke(g);

    // Vertical specular gleam streak
    g.strokeStyle = alphaColor('#FFFFFF', pal.isLight ? 0.65 : 0.55);
    g.lineWidth = Math.max(2, 3.2 * u);
    g.beginPath();
    g.moveTo(-topR * 0.64, -cupH * 0.88);
    g.lineTo(-botR * 0.64, -cupH * 0.14);
    safeStroke(g);
    g.restore();
  } else {
    // 2B. Shattered shards (forward, rewind attempt, or re-collapse failure)
    const count = sim.shardCount;
    const cur = new Float32Array(count * 3);
    let rewindU = 0;
    let instability = 0;

    if (!inRewind && !inFail) {
      sampleFloat3Frames(sim.forwardFrames, t - sim.dropDuration, count, cur);
    } else if (inRewind) {
      const rwDur = Math.max(0.25, sim.rewindFailAt - sim.rewindStart);
      const rawU = clamp((t - sim.rewindStart) / rwDur, 0, 1);
      rewindU = easeInOutCubic(rawU);
      instability = clamp((rawU - 0.55) / 0.45, 0, 1);

      for (let i = 0; i < count; i += 1) {
        const sh = sim.shards[i];
        const fx = sim.rewindStartSnap[i * 3];
        const fy = sim.rewindStartSnap[i * 3 + 1];
        const frot = sim.rewindStartSnap[i * 3 + 2];
        const pull = rewindU * sim.maxReassemble;
        const arcLift = Math.sin(rewindU * Math.PI) * 0.18 * (0.4 + sh.tint * 0.6);
        const jitterAmp = instability * 0.036;
        const jx = Math.sin(t * 58 + i * 2.13) * jitterAmp;
        const jy = Math.cos(t * 64 + i * 1.77) * jitterAmp;
        cur[i * 3] = lerp(fx, sh.x0, pull) + jx;
        cur[i * 3 + 1] = lerp(fy, sh.y0 - 0.18, pull) - arcLift + jy;
        cur[i * 3 + 2] = lerp(frot, 0, pull) + Math.sin(t * 42 + i) * instability * 0.22;
      }
    } else {
      sampleFloat3Frames(sim.failFrames, t - sim.rewindFailAt, count, cur);
    }

    // Impact shockwave ring (initial shatter OR rewind failure burst)
    const shockAge = inFail ? (t - sim.rewindFailAt) : (t - sim.dropDuration);
    if (shockAge >= 0 && shockAge < 0.72) {
      const sp = easeOutCubic(shockAge / 0.72);
      const ringColor = inFail ? pal.coral : pal.iceHi;
      traceEllipse(g, cx, cy + scale * 0.02, scale * (0.28 + sp * 1.45), scale * (0.07 + sp * 0.34));
      g.strokeStyle = alphaColor(ringColor, (1 - sp) * 0.85);
      g.lineWidth = Math.max(1.2, (1 - sp) * 4.5 * u);
      safeStroke(g);

      // Micro impact sparks
      for (let i = 0; i < sim.sparks.length; i += 1) {
        const spk = sim.sparks[i];
        if (shockAge > spk.life) continue;
        const k = shockAge / spk.life;
        const px = cx + spk.vx * shockAge * scale;
        const py = cy + (spk.vy * shockAge + 2.1 * shockAge * shockAge) * scale;
        g.fillStyle = alphaColor(inFail ? pal.coralHi : (spk.gold ? pal.goldHi : pal.iceHi), (1 - k) * 0.9);
        g.beginPath();
        g.arc(px, py, spk.size * u * (1 - k * 0.5), 0, TAU);
        safeFill(g);
      }
    }

    // Backtrack dashed trajectories during rewind attempt
    if (inRewind && sim.rewindStartSnap) {
      g.save();
      safeSetLineDash(g, [5 * u, 5 * u]);
      g.lineWidth = Math.max(1, 1.2 * u);
      for (let i = 0; i < count; i += 2) {
        const fx = cx + sim.rewindStartSnap[i * 3] * scale;
        const fy = cy + sim.rewindStartSnap[i * 3 + 1] * scale;
        const sx = cx + cur[i * 3] * scale;
        const sy = cy + cur[i * 3 + 1] * scale;
        const mx = (fx + sx) * 0.5;
        const my = Math.min(fy, sy) - scale * 0.14;
        g.strokeStyle = alphaColor(instability > 0.5 ? pal.coral : pal.ice, 0.34 * (1 - instability * 0.3));
        g.beginPath();
        g.moveTo(fx, fy);
        safeQuadCurve(g, mx, my, sx, sy);
        safeStroke(g);
      }
      safeSetLineDash(g, []);
      g.restore();
    }

    // Draw crystal shards + tabletop contact shadows
    for (let i = 0; i < count; i += 1) {
      const sh = sim.shards[i];
      const sx = cx + cur[i * 3] * scale;
      const sy = cy + cur[i * 3 + 1] * scale;
      const rot = cur[i * 3 + 2];
      const floorY = cy + sh.depthBias * 0.22 * scale;
      const elev = Math.max(0, (floorY - sy) / scale);

      // Contact shadow
      const shAlpha = clamp(0.28 - elev * 0.16, 0.04, 0.28);
      traceEllipse(g, sx, floorY + 2 * u, scale * 0.075, scale * 0.022);
      g.fillStyle = alphaColor(pal.isLight ? '#3B2F20' : '#000000', shAlpha);
      safeFill(g);

      // Faceted glass polygon
      g.save();
      g.translate(sx, sy);
      safeRotate(g, rot);
      g.beginPath();
      for (let v = 0; v < sh.verts.length; v += 1) {
        const vx = sh.verts[v][0] * scale;
        const vy = sh.verts[v][1] * scale;
        if (v === 0) g.moveTo(vx, vy);
        else g.lineTo(vx, vy);
      }
      safeClosePath(g);

      const glint = 0.5 + 0.5 * Math.cos(rot * 2.2 + sh.glossPhase);
      const baseColor = inRewind && instability > 0.45
        ? pal.coralHi
        : (sh.tint > 0.72 ? pal.goldHi : pal.iceHi);
      g.fillStyle = alphaColor(baseColor, (pal.isLight ? 0.26 : 0.22) + glint * 0.34);
      safeFill(g);

      g.strokeStyle = alphaColor(inRewind && instability > 0.6 ? pal.coral : (sh.isRim ? pal.goldHi : pal.iceHi), 0.58 + glint * 0.36);
      g.lineWidth = Math.max(1, (sh.isRim ? 1.8 : 1.25) * u);
      safeStroke(g);
      g.restore();
    }
  }

  // 3. Rewind / Fail Telemetry Badge
  if ((inRewind || (inFail && t - sim.rewindFailAt < 2.4)) && opts.showBadge !== false) {
    const isFailBadge = inFail;
    const badgeText = isFailBadge
      ? (opts.failLabel || '[✕ REWIND FAILED // ΔS > 0]')
      : (opts.rewindLabel || '[<< ATTEMPTING REWIND // t → -t]');
    const badgeColor = isFailBadge ? pal.coral : pal.ice;
    const pulse = 0.78 + 0.22 * Math.sin(t * (isFailBadge ? 14 : 9));
    const fontSize = Math.round((isPortrait ? 21 : 20) * u);
    const badgeY = cy - scale * (isPortrait ? 1.38 : 1.28);

    g.save();
    g.font = `700 ${fontSize}px ${FONT_MONO}`;
    const tw = measureTextWidth(g, badgeText, fontSize * 0.62);
    const pw = tw + 38 * u;
    const ph = fontSize * 2.05;

    drawCapsule(g, cx, badgeY, pw, ph, {
      bg: pal.panelBg,
      border: alphaColor(badgeColor, 0.75 * pulse),
      lineWidth: Math.max(1.2, 1.8 * u),
      radius: 10 * u,
    });

    g.fillStyle = badgeColor;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(badgeText, cx, badgeY + 0.5 * u);
    g.restore();
  }

  g.restore();
}

// ============================================================================
// 2. PARTICLE BOX — 2D Rigid-Body Elastic Diffusion Chamber + Microstates (W)
// ============================================================================

export function createParticleBox(opts = {}) {
  const seed = opts.seed ?? 'codepop-particle-box-v1';
  const rng = createRng(seed);
  const count = clamp(Math.round(num(opts.count, 48)), 8, 96);
  const duration = clamp(num(opts.duration, 16.0), 2.0, 40.0);
  const dividerOpenAt = clamp(num(opts.dividerOpenAt, 3.5), 0, duration);
  const boxAspect = clamp(num(opts.boxAspect, 1.6), 1.0, 2.4);
  const radius = clamp(num(opts.radius, 0.026), 0.014, 0.05);
  const speed = clamp(num(opts.speed, 0.58), 0.15, 2.2);
  const triColor = Boolean(opts.triColor);

  const boxW = boxAspect;
  const boxH = 1.0;
  const halfW = boxW * 0.5;

  // Deterministic non-overlapping initial placement in the left half
  const particles = [];
  const cols = Math.max(3, Math.ceil(Math.sqrt(count * (halfW / boxH))));
  const rows = Math.max(3, Math.ceil(count / cols));
  const pad = radius * 1.45;
  const cellW = Math.max(radius * 2.1, (halfW - pad * 2) / cols);
  const cellH = Math.max(radius * 2.1, (boxH - pad * 2) / rows);

  for (let i = 0; i < count; i += 1) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const jx = (rng() - 0.5) * Math.max(0, cellW - radius * 2.15) * 0.6;
    const jy = (rng() - 0.5) * Math.max(0, cellH - radius * 2.15) * 0.6;
    const x = clamp(pad + (c + 0.5) * cellW + jx, radius * 1.15, halfW - radius * 1.25);
    const y = clamp(pad + (r + 0.5) * cellH + jy, radius * 1.15, boxH - radius * 1.15);
    const ang = rng() * TAU;
    const spd = speed * (0.72 + rng() * 0.58);
    const group = triColor ? (i % 3) : (i % 2); // 0 = ice, 1 = gold, 2 = coral
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, group });
  }

  const totalSteps = Math.ceil(duration / FIXED_DT) + 1;
  const openStep = Math.round(dividerOpenAt / FIXED_DT);
  const frames = new Array(totalSteps);
  const leftCounts = new Uint16Array(totalSteps);
  const substeps = 2;
  const subDt = FIXED_DT / substeps;
  const minDist = radius * 2;
  const minDistSq = minDist * minDist;

  for (let step = 0; step < totalSteps; step += 1) {
    const snap = new Float32Array(count * 2);
    let lCount = 0;
    for (let i = 0; i < count; i += 1) {
      snap[i * 2] = particles[i].x;
      snap[i * 2 + 1] = particles[i].y;
      if (particles[i].x < halfW) lCount += 1;
    }
    frames[step] = snap;
    leftCounts[step] = lCount;

    const barrierActive = step < openStep;
    const maxX = barrierActive ? (halfW - radius) : (boxW - radius);

    for (let sub = 0; sub < substeps; sub += 1) {
      // Advect & wall collisions
      for (let i = 0; i < count; i += 1) {
        const p = particles[i];
        p.x += p.vx * subDt;
        p.y += p.vy * subDt;
        if (p.x < radius) { p.x = radius; p.vx = Math.abs(p.vx); }
        else if (p.x > maxX) { p.x = maxX; p.vx = -Math.abs(p.vx); }
        if (p.y < radius) { p.y = radius; p.vy = Math.abs(p.vy); }
        else if (p.y > boxH - radius) { p.y = boxH - radius; p.vy = -Math.abs(p.vy); }
      }

      // Pairwise 2D elastic circle-circle collisions
      for (let i = 0; i < count; i += 1) {
        const a = particles[i];
        for (let j = i + 1; j < count; j += 1) {
          const b = particles[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minDistSq || d2 < 1e-12) continue;
          const dist = Math.sqrt(d2);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const dvx = b.vx - a.vx;
          const dvy = b.vy - a.vy;
          const vn = dvx * nx + dvy * ny;
          if (vn < 0) {
            a.vx += vn * nx;
            a.vy += vn * ny;
            b.vx -= vn * nx;
            b.vy -= vn * ny;
          }
        }
      }
    }
  }

  const groups = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) groups[i] = particles[i].group;
  const maxLnW = Math.max(1e-6, logBinomial(count, Math.floor(count / 2)));

  return Object.freeze({
    kind: 'particle-box',
    seed,
    dt: FIXED_DT,
    duration,
    dividerOpenAt,
    count,
    boxW,
    boxH,
    radius,
    triColor,
    groups,
    frames,
    leftCounts,
    maxLnW,
  });
}

export function drawParticleBox(g, simInput, tRaw = 0, opts = {}) {
  if (!g) return;
  const sim = simInput && simInput.kind === 'particle-box' ? simInput : createParticleBox(simInput || opts);
  const t = clamp(num(tRaw, 0), 0, sim.duration);
  const pal = resolvePalette(opts);
  const { width, height, isPortrait, u } = getCanvasMetrics(g, opts);
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const showPanel = opts.showPanel !== false;
  const perspective = Boolean(opts.perspective ?? (opts.view === 'perspective'));

  // Responsive chamber & readout panel geometry (strictly centered in 9:16)
  const panelW = showPanel ? (isPortrait ? width * 0.78 : Math.min(390 * u, width * 0.24)) : 0;
  const gap = showPanel ? (isPortrait ? 34 * u : 42 * u) : 0;
  const defaultBoxW = isPortrait
    ? width * 0.78
    : (showPanel ? Math.min(820 * u, width * 0.52) : Math.min(980 * u, width * 0.64));
  const boxPxW = num(opts.w ?? opts.boxWidth, defaultBoxW);
  const boxPxH = num(opts.h ?? opts.boxHeight, boxPxW / sim.boxW);

  const totalLandscapeW = boxPxW + (showPanel && !isPortrait ? gap + panelW : 0);
  const centerX = num(opts.cx, width * 0.5);
  const centerY = num(opts.cy, isPortrait ? height * 0.43 : height * 0.50);

  const bx = num(opts.x, isPortrait ? centerX - boxPxW * 0.5 : centerX - totalLandscapeW * 0.5);
  const by = num(opts.y, centerY - boxPxH * 0.5);

  const maxIdx = sim.frames.length - 1;
  const fIdx = clamp(t / FIXED_DT, 0, maxIdx);
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = fIdx - i0;
  const frameA = sim.frames[i0];
  const frameB = sim.frames[i1];
  const prevFrame = sim.frames[Math.max(0, i0 - 1)];

  const leftCount = sim.leftCounts[i0];
  const rightCount = sim.count - leftCount;
  const wBig = binomialBigInt(sim.count, leftCount);
  const lnW = logBinomial(sim.count, leftCount);
  const entropyRatio = clamp(lnW / sim.maxLnW, 0, 1);

  const colors = Array.isArray(opts.colors) && opts.colors.length >= 2
    ? opts.colors
    : [pal.ice, pal.gold, pal.coral];

  // Projection helper (perspective tilt vs orthographic front)
  const depthDx = perspective ? boxPxW * 0.085 : 0;
  const depthDy = perspective ? -boxPxH * 0.13 : 0;
  const projectPoint = (nx, ny) => {
    const ux = nx / sim.boxW;
    const uy = ny / sim.boxH;
    if (!perspective) {
      return { x: bx + ux * boxPxW, y: by + uy * boxPxH };
    }
    const skewX = (0.5 - uy) * boxPxW * 0.07;
    return {
      x: bx + ux * boxPxW + skewX,
      y: by + uy * boxPxH * 0.92 + boxPxH * 0.04,
    };
  };

  g.save();
  g.globalAlpha *= alpha;

  // 1. Chamber shell (back wall + perspective extruded faces if perspective=true)
  if (perspective) {
    const tl = projectPoint(0, 0);
    const tr = projectPoint(sim.boxW, 0);
    const br = projectPoint(sim.boxW, sim.boxH);
    const bl = projectPoint(0, sim.boxH);
    const btl = { x: tl.x + depthDx, y: tl.y + depthDy };
    const btr = { x: tr.x + depthDx, y: tr.y + depthDy };
    const bbr = { x: br.x + depthDx, y: br.y + depthDy };
    const bbl = { x: bl.x + depthDx, y: bl.y + depthDy };

    // Back face
    g.beginPath();
    g.moveTo(btl.x, btl.y);
    g.lineTo(btr.x, btr.y);
    g.lineTo(bbr.x, bbr.y);
    g.lineTo(bbl.x, bbl.y);
    safeClosePath(g);
    g.fillStyle = pal.isLight ? 'rgba(230, 222, 208, 0.55)' : 'rgba(8, 16, 32, 0.72)';
    safeFill(g);
    g.strokeStyle = alphaColor(pal.ice, 0.24);
    g.lineWidth = Math.max(1, 1.3 * u);
    safeStroke(g);

    // Top & bottom glass panes
    g.beginPath();
    g.moveTo(tl.x, tl.y); g.lineTo(tr.x, tr.y); g.lineTo(btr.x, btr.y); g.lineTo(btl.x, btl.y);
    safeClosePath(g);
    g.fillStyle = alphaColor(pal.ice, pal.isLight ? 0.09 : 0.08);
    safeFill(g);

    g.beginPath();
    g.moveTo(bl.x, bl.y); g.lineTo(br.x, br.y); g.lineTo(bbr.x, bbr.y); g.lineTo(bbl.x, bbl.y);
    safeClosePath(g);
    g.fillStyle = alphaColor(pal.gold, pal.isLight ? 0.08 : 0.06);
    safeFill(g);

    // Depth struts
    g.strokeStyle = alphaColor(pal.ice, 0.28);
    for (const [p1, p2] of [[tl, btl], [tr, btr], [br, bbr], [bl, bbl]]) {
      g.beginPath();
      g.moveTo(p1.x, p1.y);
      g.lineTo(p2.x, p2.y);
      safeStroke(g);
    }

    // Front chamber glass surface
    g.beginPath();
    g.moveTo(tl.x, tl.y); g.lineTo(tr.x, tr.y); g.lineTo(br.x, br.y); g.lineTo(bl.x, bl.y);
    safeClosePath(g);
    g.fillStyle = pal.isLight ? 'rgba(252, 248, 240, 0.48)' : 'rgba(10, 18, 36, 0.52)';
    safeFill(g);
    g.strokeStyle = alphaColor(pal.ice, 0.78);
    g.lineWidth = Math.max(1.8, 2.5 * u);
    safeStroke(g);
  } else {
    traceRoundedRect(g, bx, by, boxPxW, boxPxH, 14 * u);
    g.fillStyle = pal.isLight ? 'rgba(250, 246, 238, 0.86)' : 'rgba(7, 13, 26, 0.78)';
    safeFill(g);

    // Subtle interior grid
    g.strokeStyle = pal.grid;
    g.lineWidth = Math.max(1, 1 * u);
    for (let i = 1; i < 8; i += 1) {
      const gx = bx + (boxPxW * i) / 8;
      g.beginPath(); g.moveTo(gx, by); g.lineTo(gx, by + boxPxH); safeStroke(g);
    }
    for (let i = 1; i < 5; i += 1) {
      const gy = by + (boxPxH * i) / 5;
      g.beginPath(); g.moveTo(bx, gy); g.lineTo(bx + boxPxW, gy); safeStroke(g);
    }

    // Glowing chamber border
    traceRoundedRect(g, bx, by, boxPxW, boxPxH, 14 * u);
    g.strokeStyle = alphaColor(pal.ice, pal.isLight ? 0.65 : 0.78);
    g.lineWidth = Math.max(1.6, 2.4 * u);
    safeStroke(g);

    // Corner precision ticks
    const tick = 16 * u;
    g.strokeStyle = pal.gold;
    g.lineWidth = Math.max(2, 3 * u);
    for (const [cx0, cy0, dx, dy] of [
      [bx, by, 1, 1], [bx + boxPxW, by, -1, 1],
      [bx, by + boxPxH, 1, -1], [bx + boxPxW, by + boxPxH, -1, -1],
    ]) {
      g.beginPath();
      g.moveTo(cx0 + dx * tick, cy0);
      g.lineTo(cx0, cy0);
      g.lineTo(cx0, cy0 + dy * tick);
      safeStroke(g);
    }
  }

  // 2. Sliding center divider
  const slideDur = 0.45;
  const openU = easeOutCubic(clamp((t - sim.dividerOpenAt) / slideDur, 0, 1));
  const midTop = projectPoint(sim.boxW * 0.5, 0);
  const midBot = projectPoint(sim.boxW * 0.5, sim.boxH);

  // Dashed center equilibrium reference line
  g.save();
  safeSetLineDash(g, [6 * u, 6 * u]);
  g.strokeStyle = alphaColor(pal.mute, 0.38);
  g.lineWidth = Math.max(1, 1.3 * u);
  g.beginPath();
  g.moveTo(midTop.x, midTop.y);
  g.lineTo(midBot.x, midBot.y);
  safeStroke(g);
  safeSetLineDash(g, []);
  g.restore();

  if (openU < 0.995) {
    const barEndX = lerp(midBot.x, midTop.x, openU);
    const barEndY = lerp(midBot.y, midTop.y, openU);
    g.save();
    g.strokeStyle = alphaColor(pal.gold, 0.92 * (1 - openU * 0.35));
    g.lineWidth = Math.max(3, 5.2 * u);
    g.beginPath();
    g.moveTo(midTop.x, midTop.y - openU * boxPxH * 0.16);
    g.lineTo(barEndX, barEndY);
    safeStroke(g);

    g.strokeStyle = alphaColor('#FFFFFF', 0.8 * (1 - openU * 0.5));
    g.lineWidth = Math.max(1.2, 1.8 * u);
    g.beginPath();
    g.moveTo(midTop.x, midTop.y - openU * boxPxH * 0.16);
    g.lineTo(barEndX, barEndY);
    safeStroke(g);
    g.restore();
  }

  // Brief unlock flash right when divider opens
  const unlockAge = t - sim.dividerOpenAt;
  if (unlockAge >= 0 && unlockAge < 0.45) {
    const fu = 1 - unlockAge / 0.45;
    g.strokeStyle = alphaColor(pal.goldHi, fu * 0.85);
    g.lineWidth = Math.max(2, 6 * u * fu);
    g.beginPath();
    g.moveTo(midTop.x, midTop.y);
    g.lineTo(midBot.x, midBot.y);
    safeStroke(g);
  }

  // 3. Draw molecules with subtle velocity trails
  const pRad = Math.max(3.5, (sim.radius / sim.boxH) * boxPxH * (perspective ? 0.92 : 1.0));
  for (let i = 0; i < sim.count; i += 1) {
    const nx = lerp(frameA[i * 2], frameB[i * 2], frac);
    const ny = lerp(frameA[i * 2 + 1], frameB[i * 2 + 1], frac);
    const p = projectPoint(nx, ny);
    const col = colors[sim.groups[i] % colors.length];

    // Micro velocity tail
    const px0 = prevFrame[i * 2];
    const py0 = prevFrame[i * 2 + 1];
    const pPrev = projectPoint(nx - (nx - px0) * 1.8, ny - (ny - py0) * 1.8);
    g.strokeStyle = alphaColor(col, pal.isLight ? 0.28 : 0.34);
    g.lineWidth = Math.max(1.2, pRad * 0.72);
    g.beginPath();
    g.moveTo(pPrev.x, pPrev.y);
    g.lineTo(p.x, p.y);
    safeStroke(g);

    // Outer ambient glow (richer on dark worlds)
    if (!pal.isLight) {
      const glow = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, pRad * 2.5);
      glow.addColorStop(0, alphaColor(col, 0.55));
      glow.addColorStop(1, alphaColor(col, 0));
      g.fillStyle = glow;
      g.beginPath();
      g.arc(p.x, p.y, pRad * 2.5, 0, TAU);
      safeFill(g);
    }

    // Core sphere
    g.fillStyle = col;
    g.beginPath();
    g.arc(p.x, p.y, pRad, 0, TAU);
    safeFill(g);

    // Specular catchlight
    g.fillStyle = alphaColor('#FFFFFF', pal.isLight ? 0.65 : 0.82);
    g.beginPath();
    g.arc(p.x - pRad * 0.3, p.y - pRad * 0.3, pRad * 0.34, 0, TAU);
    safeFill(g);
  }

  // Chamber bottom L / R counts tags
  const tagFont = Math.round(16 * u);
  g.font = `700 ${tagFont}px ${FONT_MONO}`;
  g.textBaseline = 'top';
  g.fillStyle = pal.ice;
  g.textAlign = 'left';
  g.fillText(`LEFT: ${String(leftCount).padStart(2, '0')}`, bx + 14 * u, by + boxPxH + 10 * u);
  g.fillStyle = pal.gold;
  g.textAlign = 'right';
  g.fillText(`RIGHT: ${String(rightCount).padStart(2, '0')}`, bx + boxPxW - 14 * u, by + boxPxH + 10 * u);

  // 4. MICROSTATES (W) Tech Readout Panel
  if (showPanel) {
    const px = isPortrait ? (centerX - panelW * 0.5) : (bx + boxPxW + gap);
    const py = isPortrait ? (by + boxPxH + gap + 18 * u) : by;
    const panelH = isPortrait ? Math.round(215 * u) : boxPxH;

    traceRoundedRect(g, px, py, panelW, panelH, 14 * u);
    g.fillStyle = pal.panelBg;
    safeFill(g);
    g.strokeStyle = pal.panelBorder;
    g.lineWidth = Math.max(1.2, 1.6 * u);
    safeStroke(g);

    const padX = 22 * u;
    const innerW = panelW - padX * 2;
    let curY = py + 24 * u;

    // Panel header + state pill
    const stateLabel = t < sim.dividerOpenAt
      ? 'LOCKED'
      : (Math.abs(leftCount - rightCount) <= Math.max(4, sim.count * 0.14) ? 'EQUILIBRIUM' : 'DIFFUSING');
    const stateColor = stateLabel === 'LOCKED' ? pal.ice : (stateLabel === 'EQUILIBRIUM' ? pal.coral : pal.gold);

    g.font = `700 ${Math.round(15 * u)}px ${FONT_MONO}`;
    g.fillStyle = pal.mute;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('MICROSTATES (W)', px + padX, curY);

    g.fillStyle = stateColor;
    g.textAlign = 'right';
    g.fillText(`● ${stateLabel}`, px + panelW - padX, curY);

    curY += (isPortrait ? 38 : 48) * u;

    // Formula subtitle C(N, k)
    g.font = `600 ${Math.round(17 * u)}px ${FONT_MONO}`;
    g.fillStyle = pal.sub;
    g.textAlign = 'left';
    g.fillText(`W = C(${sim.count}, ${leftCount})`, px + padX, curY);

    curY += (isPortrait ? 36 : 44) * u;

    // Giant W value (auto-fit width)
    const wStr = formatBigNumber(wBig, {
      scientific: opts.formatW === 'scientific',
      precision: 2,
    });
    const baseWFont = Math.round((isPortrait ? 30 : 28) * u);
    g.font = `800 ${baseWFont}px ${FONT_MONO}`;
    const rawTw = measureTextWidth(g, wStr, baseWFont * 0.62);
    const fittedFont = rawTw > innerW ? Math.max(14, Math.floor(baseWFont * (innerW / rawTw))) : baseWFont;
    g.font = `800 ${fittedFont}px ${FONT_MONO}`;
    g.fillStyle = pal.gold;
    g.textAlign = 'left';
    g.fillText(wStr, px + padX, curY);

    curY += (isPortrait ? 40 : 54) * u;

    // Left vs Right ratio bar
    const barH = Math.max(8, 10 * u);
    const leftRatio = clamp(leftCount / sim.count, 0, 1);
    traceRoundedRect(g, px + padX, curY, innerW, barH, barH * 0.5);
    g.fillStyle = alphaColor(pal.gold, 0.25);
    safeFill(g);
    if (leftRatio > 0.01) {
      traceRoundedRect(g, px + padX, curY, Math.max(barH, innerW * leftRatio), barH, barH * 0.5);
      g.fillStyle = pal.ice;
      safeFill(g);
    }

    curY += (isPortrait ? 30 : 40) * u;

    // Normalized Entropy ln(W) bar
    g.font = `600 ${Math.round(14 * u)}px ${FONT_MONO}`;
    g.fillStyle = pal.sub;
    g.textAlign = 'left';
    g.fillText(`S / k_B = ln W`, px + padX, curY);
    g.fillStyle = pal.coral;
    g.textAlign = 'right';
    g.fillText(lnW.toFixed(2), px + panelW - padX, curY);

    curY += 16 * u;
    traceRoundedRect(g, px + padX, curY, innerW, barH * 0.8, barH * 0.4);
    g.fillStyle = alphaColor(pal.mute, 0.2);
    safeFill(g);
    if (entropyRatio > 0.01) {
      const sGrad = g.createLinearGradient(px + padX, curY, px + padX + innerW, curY);
      sGrad.addColorStop(0, pal.ice);
      sGrad.addColorStop(0.55, pal.gold);
      sGrad.addColorStop(1, pal.coral);
      traceRoundedRect(g, px + padX, curY, Math.max(barH, innerW * entropyRatio), barH * 0.8, barH * 0.4);
      g.fillStyle = sGrad;
      safeFill(g);
    }
  }

  g.restore();
}

// ============================================================================
// 3. SWIRL DIFFUSION — Top-Down Ceramic Coffee Cup + Archimedean Milk Vortex
// ============================================================================

export function drawSwirlDiffusion(g, cx, cy, rRaw, tRaw = 0, opts = {}) {
  if (!g) return;
  const r = Math.max(24, num(rRaw, 180));
  const t = Math.max(0, num(tRaw, 0));
  const pal = resolvePalette(opts);
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const startAt = num(opts.startAt, 0);
  const duration = Math.max(0.2, num(opts.duration, 5.0));
  const progress = opts.progress !== undefined
    ? clamp(num(opts.progress, 0), 0, 1)
    : clamp((t - startAt) / duration, 0, 1);
  const handleAngle = num(opts.handleAngle, 0.14);
  const showSaucer = opts.saucer !== false;
  const arms = clamp(Math.round(num(opts.arms, 3)), 2, 5);

  g.save();
  g.globalAlpha *= alpha;
  g.translate(cx, cy);

  // 1. Soft table cast shadow & optional saucer
  if (showSaucer) {
    traceEllipse(g, r * 0.09, r * 0.12, r * 1.44, r * 1.40);
    g.fillStyle = pal.isLight ? 'rgba(62, 46, 28, 0.14)' : 'rgba(0, 0, 0, 0.44)';
    safeFill(g);

    const saucerGrad = g.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.15, 0, 0, r * 1.42);
    if (pal.isLight) {
      saucerGrad.addColorStop(0, '#FFFDF9');
      saucerGrad.addColorStop(0.75, '#F2E9DB');
      saucerGrad.addColorStop(1, '#DCD0BC');
    } else {
      saucerGrad.addColorStop(0, '#2B2F3A');
      saucerGrad.addColorStop(0.75, '#1B1F29');
      saucerGrad.addColorStop(1, '#10131A');
    }
    g.beginPath();
    g.arc(0, 0, r * 1.38, 0, TAU);
    g.fillStyle = saucerGrad;
    safeFill(g);
    g.strokeStyle = pal.isLight ? 'rgba(130, 108, 82, 0.28)' : 'rgba(248, 201, 103, 0.22)';
    g.lineWidth = Math.max(1.2, r * 0.012);
    safeStroke(g);
  }

  // 2. Cup handle (protruding ceramic ear with shadow)
  g.save();
  safeRotate(g, handleAngle);
  // Handle shadow
  traceRoundedRect(g, r * 0.88, -r * 0.12 + r * 0.07, r * 0.48, r * 0.30, r * 0.14);
  g.fillStyle = pal.isLight ? 'rgba(56, 42, 26, 0.18)' : 'rgba(0, 0, 0, 0.45)';
  safeFill(g);

  // Handle body
  traceRoundedRect(g, r * 0.85, -r * 0.15, r * 0.46, r * 0.30, r * 0.15);
  const hGrad = g.createLinearGradient(r * 0.85, -r * 0.15, r * 0.85, r * 0.15);
  if (pal.isLight) {
    hGrad.addColorStop(0, '#FFFDF8');
    hGrad.addColorStop(0.55, '#EFE5D4');
    hGrad.addColorStop(1, '#CFC1AA');
  } else {
    hGrad.addColorStop(0, '#E8DFCF');
    hGrad.addColorStop(0.55, '#C4B7A0');
    hGrad.addColorStop(1, '#857968');
  }
  g.fillStyle = hGrad;
  safeFill(g);
  g.strokeStyle = pal.isLight ? 'rgba(120, 98, 72, 0.32)' : 'rgba(255, 240, 210, 0.30)';
  g.lineWidth = Math.max(1, r * 0.012);
  safeStroke(g);

  // Inner handle specular ridge
  g.strokeStyle = alphaColor('#FFFFFF', pal.isLight ? 0.72 : 0.42);
  g.lineWidth = Math.max(1.5, r * 0.028);
  g.beginPath();
  g.moveTo(r * 0.96, -r * 0.04);
  g.lineTo(r * 1.22, -r * 0.04);
  safeStroke(g);
  g.restore();

  // 3. Cup cast shadow onto saucer & porcelain outer body
  traceEllipse(g, r * 0.07, r * 0.09, r * 1.03, r * 1.01);
  g.fillStyle = pal.isLight ? 'rgba(56, 42, 26, 0.22)' : 'rgba(0, 0, 0, 0.56)';
  safeFill(g);

  const rimGrad = g.createLinearGradient(-r, -r, r, r);
  if (pal.isLight) {
    rimGrad.addColorStop(0, '#FFFFFF');
    rimGrad.addColorStop(0.5, '#F5EDE0');
    rimGrad.addColorStop(1, '#D6C8B2');
  } else {
    rimGrad.addColorStop(0, '#F5ECE0');
    rimGrad.addColorStop(0.5, '#CFC2AE');
    rimGrad.addColorStop(1, '#7D7060');
  }
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fillStyle = rimGrad;
  safeFill(g);

  // Porcelain rim bevel line
  g.beginPath();
  g.arc(0, 0, r * 0.94, 0, TAU);
  g.strokeStyle = pal.isLight ? 'rgba(148, 126, 98, 0.35)' : 'rgba(255, 248, 232, 0.35)';
  g.lineWidth = Math.max(1, r * 0.014);
  safeStroke(g);

  // 4. Espresso liquid cavity (clipped)
  const liqR = r * 0.87;
  g.save();
  g.beginPath();
  g.arc(0, 0, liqR, 0, TAU);
  if (typeof g.clip === 'function') g.clip();

  // Base coffee gradually lightens into warm latte as milk diffuses uniformly
  const mix = easeInOutCubic(progress);
  const c0 = `rgb(${Math.round(lerp(24, 152, mix))}, ${Math.round(lerp(11, 108, mix))}, ${Math.round(lerp(5, 72, mix))})`;
  const c1 = `rgb(${Math.round(lerp(46, 178, mix))}, ${Math.round(lerp(22, 134, mix))}, ${Math.round(lerp(10, 94, mix))})`;
  const c2 = `rgb(${Math.round(lerp(72, 198, mix))}, ${Math.round(lerp(36, 156, mix))}, ${Math.round(lerp(18, 114, mix))})`;

  const coffeeGrad = g.createRadialGradient(-liqR * 0.18, -liqR * 0.18, liqR * 0.05, 0, 0, liqR);
  coffeeGrad.addColorStop(0, c1);
  coffeeGrad.addColorStop(0.74, c0);
  coffeeGrad.addColorStop(1, c2);
  g.fillStyle = coffeeGrad;
  g.beginPath();
  g.arc(0, 0, liqR, 0, TAU);
  safeFill(g);

  // 5. Deterministic Archimedean Spiral Cream Vortex
  // Starts compact and sharp -> stretches into multi-turn feathered ribbons -> blends uniformly
  const swirlTurns = lerp(1.15, 3.85, easeOutCubic(progress));
  const spinPhase = progress * 5.2 + t * 0.45;
  const maxReach = liqR * lerp(0.46, 0.98, easeOutCubic(Math.min(1, progress * 1.15)));
  const featherFade = 1 - easeInOutCubic(clamp((progress - 0.58) / 0.42, 0, 1)) * 0.72;

  for (let pass = 0; pass < 2; pass += 1) {
    const isHaloPass = pass === 0;
    for (let arm = 0; arm < arms; arm += 1) {
      const armOffset = (arm / arms) * TAU;
      const steps = 46;
      g.beginPath();
      for (let i = 0; i <= steps; i += 1) {
        const s = i / steps;
        // Differential shear: inner fluid spins faster than outer rim
        const theta = armOffset + spinPhase * (1.28 - s * 0.42) + s * swirlTurns * TAU;
        const eddy = Math.sin(s * 9.0 + arm * 2.1 + progress * 6.0) * liqR * 0.038 * progress;
        const rad = Math.max(0, s * maxReach + eddy);
        const px = Math.cos(theta) * rad;
        const py = Math.sin(theta) * rad;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }

      const baseWidth = liqR * lerp(0.14, 0.045, progress) * (isHaloPass ? 2.35 : 0.82);
      g.lineWidth = Math.max(1.5, baseWidth);
      if (typeof g.lineCap !== 'undefined') g.lineCap = 'round';
      g.strokeStyle = isHaloPass
        ? `rgba(246, 224, 188, ${(0.26 + progress * 0.16) * featherFade})`
        : `rgba(255, 248, 234, ${(0.88 - progress * 0.34) * featherFade})`;
      safeStroke(g);
    }
  }

  // Soft diffused cream cloud & micro-foam bubbles
  const cloudGrad = g.createRadialGradient(0, 0, 0, 0, 0, maxReach * 0.92);
  cloudGrad.addColorStop(0, `rgba(255, 245, 226, ${lerp(0.72, 0.30, mix)})`);
  cloudGrad.addColorStop(0.55, `rgba(232, 198, 152, ${lerp(0.14, 0.28, mix)})`);
  cloudGrad.addColorStop(1, 'rgba(210, 170, 124, 0)');
  g.fillStyle = cloudGrad;
  g.beginPath();
  g.arc(0, 0, maxReach * 0.92, 0, TAU);
  safeFill(g);

  // Micro-crema bubbles orbiting deterministically
  for (let i = 0; i < 18; i += 1) {
    const s = 0.18 + seededRandom(i * 19.3 + 7) * 0.74;
    const baseAng = seededRandom(i * 31.7 + 3) * TAU;
    const ang = baseAng + spinPhase * (0.9 - s * 0.45);
    const bx = Math.cos(ang) * liqR * s;
    const by = Math.sin(ang) * liqR * s;
    const br = (1.2 + seededRandom(i * 13.1) * 2.4) * (r / 180);
    g.fillStyle = `rgba(255, 246, 228, ${0.32 + 0.25 * (1 - mix)})`;
    g.beginPath();
    g.arc(bx, by, br, 0, TAU);
    safeFill(g);
  }

  // Inner wall shadow + specular meniscus crescent
  const innerShadow = g.createRadialGradient(0, 0, liqR * 0.74, 0, 0, liqR);
  innerShadow.addColorStop(0, 'rgba(0,0,0,0)');
  innerShadow.addColorStop(1, 'rgba(18, 8, 2, 0.46)');
  g.fillStyle = innerShadow;
  g.beginPath();
  g.arc(0, 0, liqR, 0, TAU);
  safeFill(g);

  g.strokeStyle = 'rgba(255, 252, 242, 0.28)';
  g.lineWidth = Math.max(2, r * 0.032);
  g.beginPath();
  g.arc(0, 0, liqR * 0.86, -Math.PI * 0.82, -Math.PI * 0.34);
  safeStroke(g);
  g.restore();

  // Optional gentle rising steam wisps (deterministic)
  if (opts.steam) {
    g.save();
    for (let i = -1; i <= 1; i += 1) {
      const sx0 = i * r * 0.28;
      const drift = Math.sin(t * 2.1 + i * 1.7) * r * 0.10;
      g.strokeStyle = alphaColor(pal.isLight ? '#FFFFFF' : '#F6E8D2', 0.22);
      g.lineWidth = Math.max(2, r * 0.026);
      g.beginPath();
      g.moveTo(sx0, -r * 0.15);
      safeQuadCurve(g, sx0 + drift, -r * 0.65, sx0 - drift * 0.6, -r * 1.18);
      safeStroke(g);
    }
    g.restore();
  }

  g.restore();
}

// ============================================================================
// 4. BLOCK TOWER — 7-9 Layer Stepped Colorful Rigid-Body Collapse
// ============================================================================

const BLOCK_COLOR_KEYS = ['obsidian', 'teal', 'coral', 'gold'];

function getBlockCorners(b) {
  const hw = b.w * 0.5;
  const hh = b.h * 0.5;
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [
    [b.x + (-hw * c - -hh * s), b.y + (-hw * s + -hh * c)],
    [b.x + (hw * c - -hh * s), b.y + (hw * s + -hh * c)],
    [b.x + (hw * c - hh * s), b.y + (hw * s + hh * c)],
    [b.x + (-hw * c - hh * s), b.y + (-hw * s + hh * c)],
  ];
}

export function createBlockTower(opts = {}) {
  const seed = opts.seed ?? 'codepop-block-tower-v1';
  const rng = createRng(seed);
  const layers = clamp(Math.round(num(opts.layers, 8)), 7, 9);
  const duration = clamp(num(opts.duration, 7.0), 2.5, 25.0);
  const collapseAt = clamp(num(opts.collapseAt, 1.5), 0.2, duration - 1.0);
  const gravity = num(opts.gravity, 4.6);

  // Normalized coordinates: groundY = 0, y negative going up
  const blockH = 0.145;
  const baseW = 0.72;
  const blocks = [];
  for (let i = 0; i < layers; i += 1) {
    const frac = i / Math.max(1, layers - 1);
    const w = lerp(baseW, 0.34, frac);
    const x0 = (rng() - 0.5) * 0.018;
    const y0 = -(i + 0.5) * blockH;
    blocks.push({
      id: i,
      w,
      h: blockH * 0.94,
      x0,
      y0,
      colorKey: BLOCK_COLOR_KEYS[i % BLOCK_COLOR_KEYS.length],
      restitution: 0.24 + rng() * 0.10,
      dir: (i % 2 === 0 ? 1 : -1) * (i === layers - 1 ? 1 : 1),
      seedPhase: rng() * TAU,
    });
  }

  const totalSteps = Math.ceil(duration / FIXED_DT) + 1;
  const collapseStep = Math.round(collapseAt / FIXED_DT);
  const frames = new Array(totalSteps);
  const dustEvents = [];

  const states = blocks.map((b) => ({
    x: b.x0, y: b.y0, rot: 0, vx: 0, vy: 0, omega: 0, bounced: false,
  }));

  const substeps = 2;
  const subDt = FIXED_DT / substeps;

  for (let step = 0; step < totalSteps; step += 1) {
    const t = step * FIXED_DT;

    // Subtle pre-collapse micro-tremor on upper blocks
    const snap = new Float32Array(layers * 3);
    if (step < collapseStep) {
      const warnU = clamp((t - (collapseAt - 0.36)) / 0.36, 0, 1);
      for (let i = 0; i < layers; i += 1) {
        const heightWeight = (i / layers) * (i / layers);
        const sway = warnU * Math.sin(t * 42 + i * 0.9) * 0.022 * heightWeight;
        snap[i * 3] = blocks[i].x0 + sway;
        snap[i * 3 + 1] = blocks[i].y0;
        snap[i * 3 + 2] = sway * 1.4;
      }
      frames[step] = snap;
      continue;
    }

    // Apply lateral topple impulse exactly at collapseStep
    if (step === collapseStep) {
      for (let i = 0; i < layers; i += 1) {
        const hf = (i + 1) / layers;
        const side = i === 0 ? -1 : (i % 2 === 1 ? 1 : -1);
        const fanBias = i >= layers - 2 ? 1 : side;
        states[i].vx = fanBias * (0.38 + hf * 1.18 + (rng() - 0.5) * 0.25);
        states[i].vy = -(0.08 + hf * 0.42);
        states[i].omega = fanBias * (1.8 + hf * 4.8 + (rng() - 0.5) * 1.1);
      }
    }

    for (let i = 0; i < layers; i += 1) {
      snap[i * 3] = states[i].x;
      snap[i * 3 + 1] = states[i].y;
      snap[i * 3 + 2] = states[i].rot;
    }
    frames[step] = snap;

    for (let sub = 0; sub < substeps; sub += 1) {
      for (let i = 0; i < layers; i += 1) {
        const st = states[i];
        const b = blocks[i];
        st.vy += gravity * subDt;
        st.x += st.vx * subDt;
        st.y += st.vy * subDt;
        st.rot += st.omega * subDt;

        // 4-corner rigid-body ground contact & torque
        const corners = getBlockCorners({ x: st.x, y: st.y, rot: st.rot, w: b.w, h: b.h });
        let deepestY = 0;
        let deepestX = st.x;
        for (let c = 0; c < 4; c += 1) {
          if (corners[c][1] > deepestY) {
            deepestY = corners[c][1];
            deepestX = corners[c][0];
          }
        }

        if (deepestY > 0) {
          st.y -= deepestY;
          const leverX = deepestX - st.x;
          if (!st.bounced && Math.abs(st.vy) > 0.65) {
            st.bounced = true;
            dustEvents.push({ t, x: deepestX, strength: clamp(Math.abs(st.vy) / 2.8, 0.35, 1) });
          }
          if (Math.abs(st.vy) > 0.16) {
            const j = Math.abs(st.vy) * (1 + b.restitution);
            st.vy = -Math.abs(st.vy) * b.restitution;
            st.omega += clamp(-leverX * j * 4.2, -5.5, 5.5);
            st.omega *= 0.72;
            st.vx *= 0.80;
          } else {
            st.vy = 0;
            st.vx *= Math.pow(0.76, subDt * 60);
            // Settle smoothly onto nearest horizontal/vertical flat angle (multiple of pi/2)
            const targetRot = Math.round(st.rot / (Math.PI * 0.5)) * (Math.PI * 0.5);
            const diff = targetRot - st.rot;
            st.omega = st.omega * Math.pow(0.72, subDt * 60) + diff * 12 * subDt;
            if (Math.abs(diff) < 0.015 && Math.abs(st.omega) < 0.08) {
              st.rot = targetRot;
              st.omega = 0;
            }
          }
        }

        // Soft arena bounds so scattered blocks stay cleanly in frame
        const maxBound = 1.68;
        if (st.x < -maxBound) { st.x = -maxBound; st.vx = Math.abs(st.vx) * 0.45; }
        else if (st.x > maxBound) { st.x = maxBound; st.vx = -Math.abs(st.vx) * 0.45; }
      }

      // Pairwise horizontal separation so resting blocks don't overlap into a single pile
      for (let i = 0; i < layers; i += 1) {
        const a = states[i];
        const ba = blocks[i];
        for (let j = i + 1; j < layers; j += 1) {
          const b = states[j];
          const bb = blocks[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minX = (ba.w + bb.w) * 0.36;
          const minY = (ba.h + bb.h) * 0.62;
          if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
            const pushDir = dx >= 0 ? 1 : -1;
            const push = (minX - Math.abs(dx)) * 0.22;
            a.x -= pushDir * push;
            b.x += pushDir * push;
            a.vx -= pushDir * push * 1.8;
            b.vx += pushDir * push * 1.8;
          }
        }
      }
    }
  }

  return Object.freeze({
    kind: 'block-tower',
    seed,
    dt: FIXED_DT,
    duration,
    collapseAt,
    layers,
    blocks: Object.freeze(blocks),
    frames,
    dustEvents: Object.freeze(dustEvents),
  });
}

export function drawBlockTower(g, simInput, tRaw = 0, opts = {}) {
  if (!g) return;
  const sim = simInput && simInput.kind === 'block-tower' ? simInput : createBlockTower(simInput || opts);
  const t = clamp(num(tRaw, 0), 0, sim.duration);
  const pal = resolvePalette(opts);
  const { width, height, isPortrait, u } = getCanvasMetrics(g, opts);
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const cx = num(opts.cx ?? opts.x, width * 0.5);
  const groundY = num(opts.cy ?? opts.y, isPortrait ? height * 0.61 : height * 0.72);
  const scale = num(opts.scale, (isPortrait ? 255 : 295) * u);

  const cur = new Float32Array(sim.layers * 3);
  sampleFloat3Frames(sim.frames, t, sim.layers, cur);

  g.save();
  g.globalAlpha *= alpha;

  // 1. Floor baseline & warm shadow reflection
  const floorHalfW = scale * (isPortrait ? 1.82 : 2.25);
  const floorGrad = g.createLinearGradient(cx - floorHalfW, groundY, cx + floorHalfW, groundY);
  floorGrad.addColorStop(0, alphaColor(pal.mute, 0));
  floorGrad.addColorStop(0.2, alphaColor(pal.mute, pal.isLight ? 0.36 : 0.42));
  floorGrad.addColorStop(0.8, alphaColor(pal.mute, pal.isLight ? 0.36 : 0.42));
  floorGrad.addColorStop(1, alphaColor(pal.mute, 0));
  g.strokeStyle = floorGrad;
  g.lineWidth = Math.max(1.5, 2.2 * u);
  g.beginPath();
  g.moveTo(cx - floorHalfW, groundY);
  g.lineTo(cx + floorHalfW, groundY);
  safeStroke(g);

  // 2. Contact shadows on floor
  for (let i = 0; i < sim.layers; i += 1) {
    const b = sim.blocks[i];
    const bx = cx + cur[i * 3] * scale;
    const by = groundY + cur[i * 3 + 1] * scale;
    const elev = Math.max(0, (groundY - by) / scale);
    const shAlpha = clamp(0.24 - elev * 0.14, 0.04, 0.24);
    traceEllipse(g, bx, groundY + 3 * u, b.w * scale * 0.54, 7 * u);
    g.fillStyle = alphaColor(pal.isLight ? '#342A1E' : '#000000', shAlpha);
    safeFill(g);
  }

  // 3. Draw rigid blocks with bevel highlight & subtle architectural detail
  const colorMap = {
    obsidian: pal.isLight ? '#252C38' : '#313F58',
    teal: pal.teal,
    coral: pal.coral,
    gold: pal.gold,
  };

  for (let i = 0; i < sim.layers; i += 1) {
    const b = sim.blocks[i];
    const bx = cx + cur[i * 3] * scale;
    const by = groundY + cur[i * 3 + 1] * scale;
    const rot = cur[i * 3 + 2];
    const bw = b.w * scale;
    const bh = b.h * scale;
    const fill = colorMap[b.colorKey] || pal.gold;

    g.save();
    g.translate(bx, by);
    safeRotate(g, rot);

    traceRoundedRect(g, -bw * 0.5, -bh * 0.5, bw, bh, Math.min(8 * u, bh * 0.22));
    g.fillStyle = fill;
    safeFill(g);

    // Top bevel highlight strip
    traceRoundedRect(g, -bw * 0.5 + 2 * u, -bh * 0.5 + 2 * u, bw - 4 * u, bh * 0.28, 3 * u);
    g.fillStyle = 'rgba(255, 255, 255, 0.22)';
    safeFill(g);

    // Bottom shade edge
    traceRoundedRect(g, -bw * 0.5 + 2 * u, bh * 0.24, bw - 4 * u, bh * 0.24, 3 * u);
    g.fillStyle = 'rgba(0, 0, 0, 0.18)';
    safeFill(g);

    // Crisp outline
    traceRoundedRect(g, -bw * 0.5, -bh * 0.5, bw, bh, Math.min(8 * u, bh * 0.22));
    g.strokeStyle = pal.isLight ? 'rgba(26, 29, 36, 0.22)' : 'rgba(255, 255, 255, 0.24)';
    g.lineWidth = Math.max(1, 1.5 * u);
    safeStroke(g);
    g.restore();
  }

  // 4. Deterministic floor impact dust puffs
  for (let i = 0; i < sim.dustEvents.length; i += 1) {
    const ev = sim.dustEvents[i];
    const age = t - ev.t;
    if (age < 0 || age > 0.55) continue;
    const p = easeOutCubic(age / 0.55);
    const dx = cx + ev.x * scale;
    for (let k = -1; k <= 1; k += 2) {
      const px = dx + k * p * 34 * u * ev.strength;
      const py = groundY - p * 16 * u * ev.strength;
      const rad = (5 + p * 14) * u * ev.strength;
      g.fillStyle = alphaColor(pal.isLight ? '#A89882' : pal.goldHi, (1 - p) * 0.34);
      g.beginPath();
      g.arc(px, py, rad, 0, TAU);
      safeFill(g);
    }
  }

  // 5. Ratio Capsule Pill (e.g. "1 : 32,247,603,683,100")
  if (opts.showRatio !== false) {
    const ratioLabel = opts.ratioLabel ?? '1 : 32,247,603,683,100';
    const appearAt = num(opts.pillAppearAt, sim.collapseAt + 0.15);
    const pillS = popScale(t, appearAt);
    if (pillS > 0.01 && ratioLabel) {
      const pillY = groundY + (isPortrait ? 78 : 66) * u;
      const fontSize = Math.round((isPortrait ? 25 : 24) * u);
      const parts = String(ratioLabel).split(':');

      g.save();
      g.translate(cx, pillY);
      g.scale(pillS, pillS);
      g.font = `800 ${fontSize}px ${FONT_MONO}`;
      const fullW = measureTextWidth(g, ratioLabel, fontSize * 0.62);
      const pw = fullW + 52 * u;
      const ph = fontSize * 2.1;

      drawCapsule(g, 0, 0, pw, ph, {
        bg: pal.panelBg,
        border: alphaColor(pal.gold, 0.58),
        lineWidth: Math.max(1.4, 1.8 * u),
      });

      g.textBaseline = 'middle';
      if (parts.length === 2) {
        const leftTxt = `${parts[0].trim()} `;
        const sepTxt = ': ';
        const rightTxt = parts[1].trim();
        const wL = measureTextWidth(g, leftTxt, fontSize * 0.62);
        const wS = measureTextWidth(g, sepTxt, fontSize * 0.62);
        const wR = measureTextWidth(g, rightTxt, fontSize * 0.62);
        let curX = -(wL + wS + wR) * 0.5;
        g.textAlign = 'left';
        g.fillStyle = pal.ice;
        g.fillText(leftTxt, curX, 1 * u);
        curX += wL;
        g.fillStyle = pal.mute;
        g.fillText(sepTxt, curX, 1 * u);
        curX += wS;
        g.fillStyle = pal.coral;
        g.fillText(rightTxt, curX, 1 * u);
      } else {
        g.textAlign = 'center';
        g.fillStyle = pal.gold;
        g.fillText(ratioLabel, 0, 1 * u);
      }
      g.restore();
    }
  }

  g.restore();
}

// ============================================================================
// 5. HELIX STREAM — 3D Perspective Rotating DNA Double Helix + Negentropy Flow
// ============================================================================

function drawMiniSubFormula(g, cx, cy, text, fontSize, color, subColor) {
  const tokens = parseFormulaTokens(text);
  g.save();
  g.textBaseline = 'middle';
  g.textAlign = 'left';

  // Measure total width
  let totalW = 0;
  const widths = tokens.map((tk) => {
    const fs = (tk.kind === 'sub' || tk.kind === 'sup') ? fontSize * 0.64 : fontSize;
    g.font = `700 ${Math.round(fs)}px ${FONT_SANS}`;
    const w = measureTextWidth(g, tk.text, fs * 0.65);
    totalW += w;
    return { w, fs };
  });

  let x = cx - totalW * 0.5;
  for (let i = 0; i < tokens.length; i += 1) {
    const tk = tokens[i];
    const { w, fs } = widths[i];
    const dy = tk.kind === 'sub' ? fontSize * 0.24 : (tk.kind === 'sup' ? -fontSize * 0.26 : 0);
    g.font = `700 ${Math.round(fs)}px ${FONT_SANS}`;
    g.fillStyle = tk.kind === 'sub' ? subColor : color;
    g.fillText(tk.text, x, cy + dy);
    x += w;
  }
  g.restore();
}

export function drawHelixStream(g, cx, cy, rRaw, tRaw = 0, opts = {}) {
  if (!g) return;
  const r = Math.max(48, num(rRaw, 190));
  const t = Math.max(0, num(tRaw, 0));
  const pal = resolvePalette(opts);
  const { width, height, isPortrait, u } = getCanvasMetrics(g, opts);
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const spinSpeed = num(opts.speed, 1.55);
  const pairs = clamp(Math.round(num(opts.pairs, 18)), 10, 26);
  const wingSpan = num(opts.wingSpan, isPortrait ? Math.min(r * 1.48, width * 0.42) : Math.min(r * 2.45, width * 0.39));

  g.save();
  g.globalAlpha *= alpha;

  // 1. Left Ordered Low-Entropy Energy Beams (Ice Blue -> Center Ring)
  const rayCount = 5;
  const leftStartX = cx - wingSpan;
  const ringEntryX = cx - r * 1.02;
  for (let i = 0; i < rayCount; i += 1) {
    const norm = (i / (rayCount - 1)) * 2 - 1; // -1..1
    const yStart = cy + norm * r * 0.58;
    const yEnd = cy + norm * r * 0.34;

    const rayGrad = g.createLinearGradient(leftStartX, yStart, ringEntryX, yEnd);
    rayGrad.addColorStop(0, alphaColor(pal.ice, 0));
    rayGrad.addColorStop(0.35, alphaColor(pal.ice, 0.55));
    rayGrad.addColorStop(1, alphaColor(pal.iceHi, 0.92));
    g.strokeStyle = rayGrad;
    g.lineWidth = Math.max(1.4, (2.2 - Math.abs(norm) * 0.6) * u);
    g.beginPath();
    g.moveTo(leftStartX, yStart);
    g.lineTo(ringEntryX, yEnd);
    safeStroke(g);

    // Deterministic glowing photon heads travelling along beam
    for (let k = 0; k < 2; k += 1) {
      const phase = ((t * 0.72 + i * 0.21 + k * 0.5) % 1 + 1) % 1;
      const px = lerp(leftStartX, ringEntryX, phase);
      const py = lerp(yStart, yEnd, phase);
      const pAlpha = Math.sin(phase * Math.PI);
      drawGlowDot(g, px, py, (3.2 + (1 - Math.abs(norm)) * 1.5) * u, pal.ice, pal.iceHi, pAlpha);
    }
  }

  // 2. Right Disordered High-Entropy Waste Heat Particles (Coral Red Spray)
  const wasteCount = 38;
  const ringExitX = cx + r * 0.96;
  for (let i = 0; i < wasteCount; i += 1) {
    const life = 1.4 + seededRandom(i * 17.1 + 2) * 1.2;
    const phase = ((t / life + seededRandom(i * 31.3 + 5)) % 1 + 1) % 1;
    const spreadAng = (seededRandom(i * 43.7 + 9) - 0.5) * 1.65;
    const speedMag = wingSpan * (0.65 + seededRandom(i * 59.9 + 11) * 0.75);
    const curlFreq = 4.0 + seededRandom(i * 71.1) * 5.0;
    const curlAmp = r * (0.06 + seededRandom(i * 83.3) * 0.14);

    const evalPos = (p) => {
      const dist = p * speedMag;
      const baseX = ringExitX + Math.cos(spreadAng) * dist;
      const baseY = cy + Math.sin(spreadAng) * dist * 1.15;
      const jitter = Math.sin(p * curlFreq * Math.PI + i) * curlAmp * p;
      return { x: baseX, y: baseY + jitter };
    };

    const head = evalPos(phase);
    const fade = Math.sin(phase * Math.PI) * (1 - phase * 0.35);
    if (fade <= 0.02) continue;

    // Curved waste heat trail
    g.beginPath();
    for (let s = 0; s <= 4; s += 1) {
      const tp = Math.max(0, phase - s * 0.045);
      const pt = evalPos(tp);
      if (s === 0) g.moveTo(pt.x, pt.y);
      else g.lineTo(pt.x, pt.y);
    }
    g.strokeStyle = alphaColor(pal.coral, fade * 0.58);
    g.lineWidth = Math.max(1, (2.2 * (1 - phase * 0.5)) * u);
    safeStroke(g);

    drawGlowDot(g, head.x, head.y, (2.4 + (1 - phase) * 1.8) * u, pal.coral, pal.coralHi, fade * 0.9);
  }

  // 3. Central Dashed Energy Containment Ring
  g.save();
  g.translate(cx, cy);
  const ringGrad = g.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.15);
  ringGrad.addColorStop(0, alphaColor(pal.ice, pal.isLight ? 0.09 : 0.14));
  ringGrad.addColorStop(0.65, alphaColor(pal.gold, pal.isLight ? 0.04 : 0.05));
  ringGrad.addColorStop(1, alphaColor(pal.ice, 0));
  g.fillStyle = ringGrad;
  g.beginPath();
  g.arc(0, 0, r * 1.15, 0, TAU);
  safeFill(g);

  // Rotating dashed outer orbit
  g.save();
  safeRotate(g, t * 0.25);
  safeSetLineDash(g, [10 * u, 8 * u]);
  g.strokeStyle = alphaColor(pal.ice, pal.isLight ? 0.65 : 0.72);
  g.lineWidth = Math.max(1.5, 2.2 * u);
  g.beginPath();
  g.arc(0, 0, r * 1.02, 0, TAU);
  safeStroke(g);
  safeSetLineDash(g, []);
  g.restore();

  // Inner faint solid ring
  g.strokeStyle = alphaColor(pal.gold, 0.28);
  g.lineWidth = Math.max(1, 1.2 * u);
  g.beginPath();
  g.arc(0, 0, r * 0.92, 0, TAU);
  safeStroke(g);

  // 4. 3D Depth-Sorted Rotating DNA Double Helix
  const helixH = r * 1.48;
  const helixRad = r * 0.42;
  const fov = r * 4.2;
  const tilt = num(opts.tilt, 0.14);
  safeRotate(g, tilt);

  const strandA = [];
  const strandB = [];
  const drawList = [];

  for (let i = 0; i < pairs; i += 1) {
    const f = i / (pairs - 1);
    const y3 = lerp(-helixH * 0.5, helixH * 0.5, f);
    const ang = f * Math.PI * 3.1 + t * spinSpeed;
    const xA = Math.cos(ang) * helixRad;
    const zA = Math.sin(ang) * helixRad;
    const xB = -xA;
    const zB = -zA;

    const pA = fov / (fov - zA);
    const pB = fov / (fov - zB);
    const ptA = { x: xA * pA, y: y3 * pA, z: zA, p: pA };
    const ptB = { x: xB * pB, y: y3 * pB, z: zB, p: pB };
    strandA.push(ptA);
    strandB.push(ptB);

    // Base pair rung (split gold / ice-blue)
    drawList.push({
      kind: 'rung',
      z: (zA + zB) * 0.5,
      a: ptA,
      b: ptB,
      flip: i % 2 === 0,
    });
    // Backbone nucleotide beads
    drawList.push({ kind: 'bead', z: zA, pt: ptA, color: pal.gold, hi: pal.goldHi });
    drawList.push({ kind: 'bead', z: zB, pt: ptB, color: pal.ice, hi: pal.iceHi });
  }

  // Backbone ribbon segments
  for (let i = 0; i < pairs - 1; i += 1) {
    drawList.push({
      kind: 'seg',
      z: (strandA[i].z + strandA[i + 1].z) * 0.5,
      a: strandA[i],
      b: strandA[i + 1],
      color: pal.gold,
    });
    drawList.push({
      kind: 'seg',
      z: (strandB[i].z + strandB[i + 1].z) * 0.5,
      a: strandB[i],
      b: strandB[i + 1],
      color: pal.ice,
    });
  }

  // Painter's algorithm back-to-front sort (deterministic tie-breaker by index)
  drawList.sort((m, n) => m.z - n.z);

  for (let i = 0; i < drawList.length; i += 1) {
    const item = drawList[i];
    const depth01 = clamp((item.z + helixRad) / (2 * helixRad), 0, 1); // 0=back, 1=front
    const depthAlpha = lerp(0.32, 1.0, depth01);

    if (item.kind === 'seg') {
      g.strokeStyle = alphaColor(item.color, depthAlpha * 0.92);
      g.lineWidth = Math.max(2, lerp(2.6, 5.4, depth01) * (r / 180));
      g.beginPath();
      g.moveTo(item.a.x, item.a.y);
      g.lineTo(item.b.x, item.b.y);
      safeStroke(g);
    } else if (item.kind === 'rung') {
      const mx = (item.a.x + item.b.x) * 0.5;
      const my = (item.a.y + item.b.y) * 0.5;
      const lw = Math.max(1.4, lerp(1.8, 3.4, depth01) * (r / 180));
      g.lineWidth = lw;
      g.strokeStyle = alphaColor(item.flip ? pal.gold : pal.ice, depthAlpha * 0.85);
      g.beginPath(); g.moveTo(item.a.x, item.a.y); g.lineTo(mx, my); safeStroke(g);
      g.strokeStyle = alphaColor(item.flip ? pal.ice : pal.gold, depthAlpha * 0.85);
      g.beginPath(); g.moveTo(mx, my); g.lineTo(item.b.x, item.b.y); safeStroke(g);
    } else if (item.kind === 'bead') {
      const br = lerp(3.4, 7.2, depth01) * (r / 180);
      drawGlowDot(g, item.pt.x, item.pt.y, br * 0.72, item.color, item.hi, depthAlpha);
    }
  }
  g.restore();

  // 5. Subtle side stream captions
  const sideLabelFont = Math.round((isPortrait ? 15 : 16) * u);
  g.font = `700 ${sideLabelFont}px ${FONT_MONO}`;
  g.textBaseline = 'middle';
  if (opts.leftLabel !== false) {
    g.fillStyle = pal.ice;
    g.textAlign = 'center';
    g.fillText(opts.leftLabel || 'NEGENTROPY IN', (leftStartX + ringEntryX) * 0.5, cy - r * 0.76);
  }
  if (opts.rightLabel !== false) {
    g.fillStyle = pal.coral;
    g.textAlign = 'center';
    g.fillText(opts.rightLabel || 'HEAT DISSIPATION', ringExitX + wingSpan * 0.5, cy - r * 0.76);
  }

  // 6. Bottom Dual Comparison Formula Capsules
  if (opts.showCapsules !== false) {
    const leftFormula = opts.leftFormula || 'ΔS_生命 < 0';
    const rightFormula = opts.rightFormula || 'ΔS_宇宙 > 0';
    const capY = cy + r * (isPortrait ? 1.38 : 1.34);
    const capFont = Math.round((isPortrait ? 24 : 25) * u);
    const capW = Math.round((isPortrait ? 226 : 252) * u);
    const capH = Math.round(54 * u);
    const capGap = Math.round((isPortrait ? 26 : 44) * u);
    const lx = cx - (capW + capGap) * 0.5;
    const rx = cx + (capW + capGap) * 0.5;

    drawCapsule(g, lx, capY, capW, capH, {
      bg: pal.panelBg,
      border: alphaColor(pal.ice, 0.72),
      lineWidth: Math.max(1.4, 1.8 * u),
    });
    drawMiniSubFormula(g, lx, capY, leftFormula, capFont, pal.ice, pal.iceHi);

    drawCapsule(g, rx, capY, capW, capH, {
      bg: pal.panelBg,
      border: alphaColor(pal.coral, 0.72),
      lineWidth: Math.max(1.4, 1.8 * u),
    });
    drawMiniSubFormula(g, rx, capY, rightFormula, capFont, pal.coral, pal.coralHi);
  }

  g.restore();
}

// ============================================================================
// 6A. FORMULA HERO — Giant 20%+ Screen-Height Scientific Formula / Hero Burst
// ============================================================================

function parseFormulaTokens(raw) {
  const src = String(raw ?? '');
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if ((ch === '_' || ch === '^') && i + 1 < src.length) {
      const kind = ch === '_' ? 'sub' : 'sup';
      i += 1;
      if (src[i] === '{') {
        const close = src.indexOf('}', i + 1);
        if (close > i) {
          tokens.push({ kind, text: src.slice(i + 1, close) });
          i = close + 1;
          continue;
        }
      }
      // Capture contiguous CJK or alphanumeric identifier right after _ or ^
      const m = src.slice(i).match(/^([\u3400-\u9FFF]+|[A-Za-z0-9+-]+)/);
      if (m) {
        tokens.push({ kind, text: m[1] });
        i += m[1].length;
        continue;
      }
    }
    if (ch === ' ') {
      tokens.push({ kind: 'space', text: ' ' });
      i += 1;
      continue;
    }
    if (/[=+\-×÷≥≤<>→·]/.test(ch)) {
      tokens.push({ kind: 'op', text: ch });
      i += 1;
      continue;
    }
    // Group known math words like ln, log, exp
    const fnMatch = src.slice(i).match(/^(ln|log|exp|sin|cos)\b/);
    if (fnMatch) {
      tokens.push({ kind: 'fn', text: fnMatch[1] });
      i += fnMatch[1].length;
      continue;
    }
    tokens.push({ kind: 'base', text: ch });
    i += 1;
  }
  return tokens;
}

export function drawFormulaHero(g, xRaw, yRaw, tRaw = 0, opts = {}) {
  if (!g) return;
  const pal = resolvePalette(opts);
  const { width, height, isPortrait, u } = getCanvasMetrics(g, opts);
  const x = num(xRaw, width * 0.5);
  const y = num(yRaw, height * 0.46);
  const t = Math.max(0, num(tRaw, 0));
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const text = String(opts.text ?? opts.formula ?? 'S = k_B ln W');
  const tokens = parseFormulaTokens(text);
  const isCjkHero = /[\u3400-\u9FFF]/.test(text) && !/[=<>]/.test(text);
  const primaryFont = isCjkHero ? FONT_SERIF : FONT_LATIN_SERIF;

  // Target >= 20% screen height, auto-fitted to safe horizontal width
  const targetSize = num(opts.fontSize, Math.round(height * 0.215));
  const maxWidth = num(opts.maxWidth, width * (isPortrait ? 0.84 : 0.86));

  const measureLayout = (baseSize) => {
    let totalW = 0;
    const laid = tokens.map((tk) => {
      const scale = tk.kind === 'sub' || tk.kind === 'sup' ? 0.50 : (tk.kind === 'space' ? 0.32 : 1.0);
      const fs = baseSize * scale;
      const italic = !isCjkHero && tk.kind === 'base' && /^[A-Za-z]$/.test(tk.text) ? 'italic ' : '';
      const weight = isCjkHero ? '900' : (tk.kind === 'op' || tk.kind === 'fn' ? '600' : '800');
      const family = tk.kind === 'fn' ? FONT_LATIN_SERIF : (tk.kind === 'sub' && /[\u3400-\u9FFF]/.test(tk.text) ? FONT_SANS : primaryFont);
      const font = `${italic}${weight} ${Math.round(fs)}px ${family}`;
      g.font = font;
      const w = tk.kind === 'space' ? baseSize * 0.26 : measureTextWidth(g, tk.text, fs * 0.66);
      const item = { tk, fs, font, w, xOffset: totalW };
      totalW += w;
      return item;
    });
    return { totalW, laid };
  };

  let layout = measureLayout(targetSize);
  let baseSize = targetSize;
  if (layout.totalW > maxWidth && layout.totalW > 1) {
    baseSize = Math.max(36 * u, targetSize * (maxWidth / layout.totalW));
    layout = measureLayout(baseSize);
  }

  const colorMap = opts.colorMap && typeof opts.colorMap === 'object' ? opts.colorMap : null;
  const resolveTokenColor = (tk, idx, seenEq) => {
    if (colorMap && colorMap[tk.text]) return pal[colorMap[tk.text]] || colorMap[tk.text];
    if (tk.kind === 'op') return pal.sub;
    if (tk.kind === 'fn') return pal.ink;
    if (tk.kind === 'sub' || tk.kind === 'sup') return seenEq ? pal.iceHi : pal.goldHi;
    if (isCjkHero) return idx % 2 === 0 ? pal.gold : pal.goldHi;
    if (!seenEq) return pal.gold;
    return /[WkB]/.test(tk.text) ? pal.ice : pal.ink;
  };

  g.save();
  g.globalAlpha *= alpha;

  // 1. Ambient luminous burst halo & deterministic radiating dust particles
  const burstP = easeOutCubic(clamp(t / 1.1, 0, 1));
  const haloR = Math.max(layout.totalW * 0.62, baseSize * 1.45);
  const haloGrad = g.createRadialGradient(x, y, 0, x, y, haloR);
  haloGrad.addColorStop(0, alphaColor(pal.gold, (pal.isLight ? 0.14 : 0.24) * burstP));
  haloGrad.addColorStop(0.52, alphaColor(pal.ice, (pal.isLight ? 0.06 : 0.10) * burstP));
  haloGrad.addColorStop(1, alphaColor(pal.gold, 0));
  g.fillStyle = haloGrad;
  g.beginPath();
  g.arc(x, y, haloR, 0, TAU);
  safeFill(g);

  const dustCount = 32;
  for (let i = 0; i < dustCount; i += 1) {
    const ang = seededRandom(i * 19.7 + 1) * TAU;
    const radMax = haloR * (0.36 + seededRandom(i * 37.3 + 4) * 0.72);
    const drift = clamp(t * (0.28 + seededRandom(i * 53.1) * 0.35), 0, 1.8);
    const rad = radMax * easeOutCubic(Math.min(1, drift)) + floatWave(t, 4 * u, 0.6, i);
    const px = x + Math.cos(ang) * rad;
    const py = y + Math.sin(ang) * rad * 0.58;
    const pCol = i % 3 === 0 ? pal.ice : pal.gold;
    const pAlpha = clamp(burstP * (0.25 + 0.45 * seededRandom(i * 71.9)), 0, 0.75);
    g.fillStyle = alphaColor(pCol, pal.isLight ? pAlpha * 0.65 : pAlpha);
    g.beginPath();
    g.arc(px, py, (1.4 + seededRandom(i * 11.3) * 2.4) * u, 0, TAU);
    safeFill(g);
  }

  // 2. Per-token staggered spring-pop formula glyphs
  let seenEq = false;
  const startX = x - layout.totalW * 0.5;
  const stagger = num(opts.stagger, 0.045);

  for (let i = 0; i < layout.laid.length; i += 1) {
    const item = layout.laid[i];
    if (item.tk.text === '=') seenEq = true;
    if (item.tk.kind === 'space') continue;

    const s = popScale(t, i * stagger);
    if (s <= 0.01) continue;
    const dy = item.tk.kind === 'sub' ? baseSize * 0.28 : (item.tk.kind === 'sup' ? -baseSize * 0.34 : 0);
    const col = resolveTokenColor(item.tk, i, seenEq);
    const tx = startX + item.xOffset + item.w * 0.5;
    const ty = y + dy + (1 - Math.min(1, s)) * 28 * u;

    g.save();
    g.translate(tx, ty);
    g.scale(s, s);
    g.font = item.font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (!pal.isLight) {
      g.shadowColor = alphaColor(col, 0.55);
      g.shadowBlur = 24 * u;
    }
    g.fillStyle = col;
    g.fillText(item.tk.text, 0, 0);
    g.restore();
  }

  // 3. Latin Subtitle
  let subBottomY = y + baseSize * 0.62;
  const latin = opts.latin ?? opts.subtitle;
  if (latin) {
    const latA = easeOutCubic(clamp((t - 0.32) / 0.45, 0, 1));
    if (latA > 0.01) {
      const latFont = Math.round((isPortrait ? 20 : 22) * u);
      g.save();
      g.globalAlpha *= latA;
      g.font = `600 ${latFont}px ${FONT_MONO}`;
      g.fillStyle = pal.sub;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(latin).toUpperCase(), x, subBottomY + 14 * u);
      g.restore();
      subBottomY += 44 * u;
    }
  }

  // 4. Capsule Sub-Note
  const capsule = opts.capsule ?? opts.note;
  if (capsule) {
    const capS = popScale(t, 0.48);
    if (capS > 0.01) {
      const capFont = Math.round((isPortrait ? 22 : 23) * u);
      g.save();
      g.translate(x, subBottomY + 34 * u);
      g.scale(capS, capS);
      g.font = `600 ${capFont}px ${FONT_SANS}`;
      const tw = measureTextWidth(g, capsule, capFont * 0.85);
      const pw = tw + 48 * u;
      const ph = capFont * 2.05;
      drawCapsule(g, 0, 0, pw, ph, {
        bg: pal.panelBg,
        border: alphaColor(pal.gold, 0.55),
        lineWidth: Math.max(1.2, 1.6 * u),
      });
      g.fillStyle = pal.ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(capsule), 0, 1 * u);
      g.restore();
    }
  }

  g.restore();
}

// ============================================================================
// 6B. ODOMETER COUNTER — Jitter-Free Fixed-Width Mechanical/Digital Reel
// ============================================================================

export function drawOdometerCounter(g, xRaw, yRaw, value, opts = {}) {
  if (!g) return;
  const pal = resolvePalette(opts);
  const { width, height, u } = getCanvasMetrics(g, opts);
  const x = num(xRaw, width * 0.5);
  const y = num(yRaw, height * 0.5);
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const fontSize = Math.round(num(opts.fontSize, 64 * u));
  const align = opts.align || 'center';
  const color = opts.color || pal.gold;
  const scientific = Boolean(opts.scientific || opts.mode === 'scientific');
  const showSlots = opts.showSlots !== false;
  const precision = clamp(Math.round(num(opts.precision, 2)), 0, 6);

  // Build display string and optional rolling fractional phase
  let mainStr = '';
  let expStr = '';
  let rollFrac = 0;
  let rollableLimit = -1;

  if (typeof value === 'bigint') {
    const formatted = formatBigNumber(value, { scientific, precision });
    const sciParts = formatted.split('^');
    mainStr = sciParts[0];
    expStr = sciParts[1] || '';
  } else if (typeof value === 'string' && !Number.isFinite(Number(value))) {
    const sciParts = value.split('^');
    mainStr = sciParts[0];
    expStr = sciParts[1] || '';
  } else {
    const vNum = num(value, 0);
    if (scientific && Math.abs(vNum) >= 10) {
      const exp = Math.floor(Math.log10(Math.abs(vNum)));
      const mant = vNum / Math.pow(10, exp);
      const scaled = mant * Math.pow(10, precision);
      rollFrac = Math.abs(scaled) - Math.floor(Math.abs(scaled));
      const mantStr = mant.toFixed(precision);
      rollableLimit = mantStr.length;
      mainStr = `${mantStr} × 10`;
      expStr = String(exp);
    } else {
      const absV = Math.abs(vNum);
      const whole = Math.floor(absV);
      rollFrac = absV - whole;
      mainStr = formatBigNumber(vNum < 0 ? -whole : whole, { scientific: false });
      rollableLimit = mainStr.length;
    }
  }

  if (opts.rollPhase !== undefined) rollFrac = clamp(num(opts.rollPhase, 0), 0, 0.9999);
  const prefix = opts.prefix ? String(opts.prefix) : '';
  const suffix = opts.suffix ? String(opts.suffix) : '';
  const fullMain = `${prefix}${mainStr}`;
  const rollSearchEnd = rollableLimit >= 0 ? prefix.length + rollableLimit : fullMain.length;

  // Fixed deterministic per-character advance widths (zero horizontal jitter!)
  const digitW = fontSize * 0.64;
  const punctW = fontSize * 0.34;
  const symW = fontSize * 0.54;
  const cellH = fontSize * 1.24;
  const expFont = Math.round(fontSize * 0.56);
  const expW = expStr ? expStr.length * expFont * 0.64 : 0;
  const suffixW = suffix ? suffix.length * fontSize * 0.56 : 0;

  const charWidths = [];
  let totalW = 0;
  for (let i = 0; i < fullMain.length; i += 1) {
    const ch = fullMain[i];
    const cw = /[0-9]/.test(ch) ? digitW : (/[,.\s]/.test(ch) ? punctW : symW);
    charWidths.push(cw);
    totalW += cw;
  }
  totalW += expW + suffixW;

  const startX = align === 'left' ? x : (align === 'right' ? x - totalW : x - totalW * 0.5);

  g.save();
  g.globalAlpha *= alpha;

  // Optional label above counter
  if (opts.label) {
    const lblFont = Math.round(Math.max(14, fontSize * 0.28));
    g.font = `700 ${lblFont}px ${FONT_MONO}`;
    g.fillStyle = pal.mute;
    g.textAlign = align;
    g.textBaseline = 'bottom';
    g.fillText(String(opts.label), x, y - cellH * 0.58);
  }

  let curX = startX;
  let lastDigitIdx = -1;
  for (let i = Math.min(fullMain.length, rollSearchEnd) - 1; i >= prefix.length; i -= 1) {
    if (/[0-9]/.test(fullMain[i])) { lastDigitIdx = i; break; }
  }

  g.font = `800 ${fontSize}px ${FONT_MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  for (let i = 0; i < fullMain.length; i += 1) {
    const ch = fullMain[i];
    const cw = charWidths[i];
    const cxCell = curX + cw * 0.5;

    if (/[0-9]/.test(ch)) {
      if (showSlots) {
        traceRoundedRect(g, curX + 2 * u, y - cellH * 0.5, cw - 4 * u, cellH, 7 * u);
        g.fillStyle = pal.isLight ? 'rgba(235, 227, 212, 0.78)' : 'rgba(12, 20, 38, 0.78)';
        safeFill(g);
        g.strokeStyle = alphaColor(color, 0.28);
        g.lineWidth = Math.max(1, 1.2 * u);
        safeStroke(g);
      }

      const d0 = Number(ch);
      const isRolling = i === lastDigitIdx && rollFrac > 0.01;
      if (isRolling) {
        const d1 = (d0 + 1) % 10;
        const shift = easeInOutCubic(rollFrac) * cellH;
        g.save();
        g.beginPath();
        g.rect(curX, y - cellH * 0.5, cw, cellH);
        if (typeof g.clip === 'function') g.clip();
        g.fillStyle = color;
        g.fillText(String(d0), cxCell, y - shift);
        g.fillText(String(d1), cxCell, y + cellH - shift);
        g.restore();
      } else {
        g.fillStyle = color;
        g.fillText(ch, cxCell, y);
      }
    } else {
      g.fillStyle = /[,.]/.test(ch) ? pal.sub : pal.ink;
      g.fillText(ch, cxCell, y + (ch === ',' ? fontSize * 0.08 : 0));
    }
    curX += cw;
  }

  if (expStr) {
    g.font = `800 ${expFont}px ${FONT_MONO}`;
    g.fillStyle = pal.ice;
    g.textAlign = 'left';
    g.fillText(expStr, curX + 2 * u, y - fontSize * 0.34);
    curX += expW;
  }

  if (suffix) {
    g.font = `700 ${Math.round(fontSize * 0.55)}px ${FONT_SANS}`;
    g.fillStyle = pal.sub;
    g.textAlign = 'left';
    g.fillText(suffix, curX + 4 * u, y + fontSize * 0.08);
  }

  g.restore();
}

// ============================================================================
// 6C. GAUSSIAN SCAN — Real-Time Glowing Left-to-Right Bell Curve Scanner
// ============================================================================

export function drawGaussianScan(g, xRaw, yRaw, wRaw, hRaw, tRaw = 0, opts = {}) {
  if (!g) return;
  const pal = resolvePalette(opts);
  const { width, height, u } = getCanvasMetrics(g, opts);
  const w = Math.max(80, num(wRaw, width * 0.62));
  const h = Math.max(60, num(hRaw, height * 0.34));
  const x = num(xRaw, (width - w) * 0.5);
  const y = num(yRaw, (height - h) * 0.5);
  const t = Math.max(0, num(tRaw, 0));
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const startAt = num(opts.startAt, 0);
  const duration = Math.max(0.25, num(opts.duration, 3.2));
  const progress = opts.progress !== undefined
    ? clamp(num(opts.progress, 0), 0, 1)
    : easeInOutCubic(clamp((t - startAt) / duration, 0, 1));
  const mu = clamp(num(opts.mu, 0.5), 0.15, 0.85);
  const sigma = clamp(num(opts.sigma, 0.145), 0.05, 0.32);

  const baseY = y + h * 0.86;
  const peakH = h * 0.72;
  const evalY = (uPos) => {
    const z = (uPos - mu) / sigma;
    return baseY - Math.exp(-0.5 * z * z) * peakH;
  };

  g.save();
  g.globalAlpha *= alpha;

  // 1. Subtle axes & sigma guide ticks
  g.strokeStyle = alphaColor(pal.mute, 0.42);
  g.lineWidth = Math.max(1.2, 1.6 * u);
  g.beginPath();
  g.moveTo(x, baseY);
  g.lineTo(x + w, baseY);
  safeStroke(g);

  if (opts.showTicks !== false) {
    const tickFont = Math.round(14 * u);
    g.font = `600 ${tickFont}px ${FONT_MONO}`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    for (let k = -2; k <= 2; k += 1) {
      const tx = x + (mu + k * sigma) * w;
      if (tx < x + 12 * u || tx > x + w - 12 * u) continue;
      g.strokeStyle = alphaColor(pal.mute, 0.25);
      g.beginPath(); g.moveTo(tx, baseY - 5 * u); g.lineTo(tx, baseY + 5 * u); safeStroke(g);
      g.fillStyle = pal.mute;
      g.fillText(k === 0 ? 'μ' : `${k > 0 ? '+' : ''}${k}σ`, tx, baseY + 10 * u);
    }
  }

  // 2. Ghost preview full curve
  const totalSamples = 96;
  g.beginPath();
  for (let i = 0; i <= totalSamples; i += 1) {
    const uu = i / totalSamples;
    const px = x + uu * w;
    const py = evalY(uu);
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.strokeStyle = alphaColor(pal.gold, pal.isLight ? 0.18 : 0.15);
  g.lineWidth = Math.max(1.2, 1.8 * u);
  safeStroke(g);

  // 3. Scanned warm-gold area glow & luminous curve up to progress
  if (progress > 0.005) {
    const scanSamples = Math.max(4, Math.round(totalSamples * progress));
    const scanX = x + progress * w;
    const scanY = evalY(progress);

    // Area fill under curve
    g.beginPath();
    g.moveTo(x, baseY);
    for (let i = 0; i <= scanSamples; i += 1) {
      const uu = (i / scanSamples) * progress;
      g.lineTo(x + uu * w, evalY(uu));
    }
    g.lineTo(scanX, baseY);
    safeClosePath(g);

    const fillGrad = g.createLinearGradient(x, baseY - peakH, x, baseY);
    fillGrad.addColorStop(0, alphaColor(pal.gold, pal.isLight ? 0.36 : 0.44));
    fillGrad.addColorStop(0.65, alphaColor(pal.gold, pal.isLight ? 0.14 : 0.16));
    fillGrad.addColorStop(1, alphaColor(pal.gold, 0));
    g.fillStyle = fillGrad;
    safeFill(g);

    // Outer glow stroke + crisp inner curve stroke
    g.beginPath();
    for (let i = 0; i <= scanSamples; i += 1) {
      const uu = (i / scanSamples) * progress;
      const px = x + uu * w;
      const py = evalY(uu);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.strokeStyle = alphaColor(pal.gold, 0.35);
    g.lineWidth = Math.max(4, 9 * u);
    safeStroke(g);

    g.strokeStyle = pal.goldHi;
    g.lineWidth = Math.max(2, 3.2 * u);
    safeStroke(g);

    // 4. Vertical scanner beam & bright scanning head
    if (progress < 0.998 || opts.keepHead) {
      const beamGrad = g.createLinearGradient(scanX, y, scanX, baseY);
      beamGrad.addColorStop(0, alphaColor(pal.iceHi, 0));
      beamGrad.addColorStop(0.5, alphaColor(pal.goldHi, 0.65));
      beamGrad.addColorStop(1, alphaColor(pal.gold, 0.18));
      g.strokeStyle = beamGrad;
      g.lineWidth = Math.max(1.5, 2.2 * u);
      g.beginPath();
      g.moveTo(scanX, y);
      g.lineTo(scanX, baseY);
      safeStroke(g);

      drawGlowDot(g, scanX, scanY, 5.8 * u, pal.gold, '#FFFFFF', 1);
    }
  }

  // 5. Peak Marker once scan passes mu
  if (progress >= mu) {
    const peakReveal = easeOutCubic(clamp((progress - mu) / 0.14, 0, 1));
    const peakX = x + mu * w;
    const peakY = evalY(mu);

    g.save();
    g.globalAlpha *= peakReveal;
    safeSetLineDash(g, [5 * u, 5 * u]);
    g.strokeStyle = alphaColor(pal.coral, 0.72);
    g.lineWidth = Math.max(1.2, 1.8 * u);
    g.beginPath();
    g.moveTo(peakX, peakY);
    g.lineTo(peakX, baseY);
    safeStroke(g);
    safeSetLineDash(g, []);

    drawGlowDot(g, peakX, peakY, 4.2 * u, pal.coral, pal.goldHi, 0.95);

    const peakLabel = opts.peakLabel || 'PEAK // W_max';
    const pFont = Math.round(16 * u);
    g.font = `700 ${pFont}px ${FONT_MONO}`;
    const tw = measureTextWidth(g, peakLabel, pFont * 0.62);
    const pillY = Math.max(y + 16 * u, peakY - 28 * u);
    drawCapsule(g, peakX, pillY, tw + 26 * u, pFont * 1.85, {
      bg: pal.panelBg,
      border: alphaColor(pal.coral, 0.72),
      lineWidth: Math.max(1.2, 1.5 * u),
    });
    g.fillStyle = pal.coral;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(peakLabel, peakX, pillY + 0.5 * u);
    g.restore();
  }

  g.restore();
}

// ============================================================================
// 7. COSMOS TIMELINE — Low-Entropy Blue -> Present Gold -> Heat-Death Red + Cards
// ============================================================================

const DEFAULT_COSMOS_NODES = Object.freeze([
  { pos: 0.08, label: 'BIG BANG', sub: '低熵起点 · 138亿年前', colorKey: 'ice' },
  { pos: 0.48, label: 'PRESENT', sub: '星辰与生命', colorKey: 'gold', isCurrent: true },
  { pos: 0.92, label: 'HEAT DEATH', sub: '热寂终局 · 10^100 年', colorKey: 'coral' },
]);

const DEFAULT_COSMOS_CARDS = Object.freeze([
  { tag: '01 · ORIGIN', title: '极低熵奇点', metric: 'S ≈ S_min', body: '引力与物质高度有序，赋予时间箭头的最初推力。', accent: 'ice' },
  { tag: '02 · EPOCH', title: '恒星与负熵生命', metric: 'ΔS_局部 < 0', body: '在能量流动的短暂窗口里，涌现星系、生命与文明。', accent: 'gold' },
  { tag: '03 · HORIZON', title: '最大熵热寂', metric: 'W → W_max', body: '所有温差归零，宏观变化停息，宇宙回归热平衡。', accent: 'coral' },
]);

function wrapCanvasText(g, text, maxW, fallbackCharPx) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  const lines = [];
  let line = '';
  for (let i = 0; i < raw.length; i += 1) {
    const next = line + raw[i];
    if (measureTextWidth(g, next, fallbackCharPx) > maxW && line) {
      lines.push(line);
      line = raw[i];
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawCosmosTimeline(g, xRaw, yRaw, wRaw, tRaw = 0, opts = {}) {
  if (!g) return;
  const pal = resolvePalette(opts);
  const { width, height, isPortrait, u } = getCanvasMetrics(g, opts);
  const w = Math.max(260, num(wRaw, width * (isPortrait ? 0.84 : 0.82)));
  const x = num(xRaw, (width - w) * 0.5);
  const y = num(yRaw, isPortrait ? height * 0.34 : height * 0.38);
  const t = Math.max(0, num(tRaw, 0));
  const alpha = clamp(num(opts.alpha, 1), 0, 1);
  if (alpha <= 0.002) return;

  const nodes = Array.isArray(opts.nodes) && opts.nodes.length > 0 ? opts.nodes : DEFAULT_COSMOS_NODES;
  const cards = opts.cards === false
    ? []
    : (Array.isArray(opts.cards) && opts.cards.length > 0 ? opts.cards.slice(0, 3) : DEFAULT_COSMOS_CARDS);

  const lineDur = Math.max(0.25, num(opts.lineDuration, 1.1));
  const lineP = easeOutCubic(clamp(t / lineDur, 0, 1));
  const resolveCol = (key) => pal[key] || key || pal.gold;

  g.save();
  g.globalAlpha *= alpha;

  // 1. Main Cosmic Entropy Gradient Spine (Ice Blue -> Gold -> Coral Red)
  const drawW = w * lineP;
  if (drawW > 2) {
    const grad = g.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, pal.ice);
    grad.addColorStop(0.5, pal.gold);
    grad.addColorStop(1, pal.coral);

    if (!pal.isLight) {
      g.strokeStyle = grad;
      g.lineWidth = Math.max(6, 11 * u);
      g.save();
      g.globalAlpha *= 0.25;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + drawW, y); safeStroke(g);
      g.restore();
    }

    g.strokeStyle = grad;
    g.lineWidth = Math.max(2.5, 4.0 * u);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + drawW, y);
    safeStroke(g);

    // Rightward arrow tip
    if (lineP > 0.92) {
      const tipX = x + drawW;
      const tipS = 10 * u;
      g.fillStyle = pal.coral;
      g.beginPath();
      g.moveTo(tipX + 4 * u, y);
      g.lineTo(tipX - tipS, y - tipS * 0.55);
      g.lineTo(tipX - tipS, y + tipS * 0.55);
      safeClosePath(g);
      safeFill(g);
    }
  }

  // 2. Milestone Nodes along Spine
  const lblFont = Math.round((isPortrait ? 16 : 17) * u);
  const subFont = Math.round((isPortrait ? 15 : 16) * u);
  for (let i = 0; i < nodes.length; i += 1) {
    const nd = nodes[i];
    const pos = clamp(num(nd.pos, i / Math.max(1, nodes.length - 1)), 0.03, 0.97);
    const nx = x + pos * w;
    const appearAt = pos * lineDur * 0.85;
    const s = popScale(t, appearAt);
    if (s <= 0.01) continue;

    const col = resolveCol(nd.colorKey || nd.color || (pos < 0.35 ? 'ice' : (pos > 0.65 ? 'coral' : 'gold')));

    // Special pulsing golden beacon for current epoch
    if (nd.isCurrent) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
      g.strokeStyle = alphaColor(col, 0.55 * (1 - pulse * 0.5));
      g.lineWidth = Math.max(1.5, 2.2 * u);
      g.beginPath();
      g.arc(nx, y, (14 + pulse * 10) * u * s, 0, TAU);
      safeStroke(g);
    }

    drawGlowDot(g, nx, y, (nd.isCurrent ? 7.2 : 5.4) * u * s, col, '#FFFFFF', 1);

    // Top label & sub
    g.save();
    g.globalAlpha *= clamp(s, 0, 1);
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.font = `800 ${lblFont}px ${FONT_MONO}`;
    g.fillStyle = col;
    g.fillText(String(nd.label || ''), nx, y - 22 * u);

    if (nd.sub) {
      g.font = `600 ${subFont}px ${FONT_SANS}`;
      g.fillStyle = pal.sub;
      g.fillText(String(nd.sub), nx, y - 46 * u);
    }
    g.restore();
  }

  // 3. 1-3 Beat-Revealed Glowing Minimalist Concept Cards
  if (cards.length > 0) {
    const cardStart = num(opts.cardStart, 0.65);
    const cardStagger = num(opts.cardStagger, 0.45);
    const stackVertical = Boolean(opts.stackPortrait ?? (isPortrait && cards.length >= 2 && w < 720));
    const cardGap = Math.round((isPortrait ? 18 : 26) * u);
    const topOffset = Math.round((isPortrait ? 78 : 74) * u);

    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      const revAt = num(card.revealAt, cardStart + i * cardStagger);
      const revS = popScale(t, revAt);
      if (revS <= 0.01) continue;
      const revA = clamp(easeOutCubic((t - revAt) / 0.35), 0, 1);

      const accent = resolveCol(card.accent || (i === 0 ? 'ice' : (i === 1 ? 'gold' : 'coral')));
      const cw = stackVertical ? w : (w - cardGap * (cards.length - 1)) / cards.length;
      const ch = Math.round((stackVertical ? 148 : (isPortrait ? 236 : 212)) * u);
      const cxCard = stackVertical
        ? x + cw * 0.5
        : x + i * (cw + cardGap) + cw * 0.5;
      const cyCard = stackVertical
        ? y + topOffset + i * (ch + cardGap) + ch * 0.5
        : y + topOffset + ch * 0.5;

      // Connector stem from timeline spine to card (horizontal mode)
      if (!stackVertical) {
        const stemEndY = cyCard - ch * 0.5;
        g.save();
        g.globalAlpha *= revA * 0.65;
        safeSetLineDash(g, [4 * u, 4 * u]);
        g.strokeStyle = alphaColor(accent, 0.6);
        g.lineWidth = Math.max(1.2, 1.5 * u);
        g.beginPath();
        g.moveTo(cxCard, y + 12 * u);
        g.lineTo(cxCard, stemEndY);
        safeStroke(g);
        safeSetLineDash(g, []);
        g.restore();
      }

      const liftY = (1 - Math.min(1, revS)) * 22 * u;
      g.save();
      g.globalAlpha *= revA;
      g.translate(cxCard, cyCard + liftY);
      g.scale(lerp(0.92, 1, Math.min(1, revS)), lerp(0.92, 1, Math.min(1, revS)));

      // Card body
      traceRoundedRect(g, -cw * 0.5, -ch * 0.5, cw, ch, 14 * u);
      g.fillStyle = pal.panelBg;
      safeFill(g);
      g.strokeStyle = alphaColor(accent, pal.isLight ? 0.52 : 0.48);
      g.lineWidth = Math.max(1.2, 1.6 * u);
      safeStroke(g);

      // Top semantic accent bar
      traceRoundedRect(g, -cw * 0.5 + 16 * u, -ch * 0.5, cw - 32 * u, 4 * u, 2 * u);
      g.fillStyle = accent;
      safeFill(g);

      const pad = 20 * u;
      let ty = -ch * 0.5 + 24 * u;
      g.textAlign = 'left';
      g.textBaseline = 'top';

      if (card.tag) {
        const tagFs = Math.round((isPortrait ? 13 : 14) * u);
        g.font = `700 ${tagFs}px ${FONT_MONO}`;
        g.fillStyle = accent;
        g.fillText(String(card.tag), -cw * 0.5 + pad, ty);
        ty += tagFs + 10 * u;
      }

      if (card.title) {
        const titleFs = Math.round((isPortrait ? 22 : 24) * u);
        g.font = `800 ${titleFs}px ${FONT_SANS}`;
        g.fillStyle = pal.ink;
        g.fillText(String(card.title), -cw * 0.5 + pad, ty);
        ty += titleFs + 10 * u;
      }

      if (card.metric) {
        const metFs = Math.round((isPortrait ? 16 : 18) * u);
        g.font = `700 ${metFs}px ${FONT_MONO}`;
        g.fillStyle = accent;
        g.fillText(String(card.metric), -cw * 0.5 + pad, ty);
        ty += metFs + 10 * u;
      }

      if (card.body) {
        const bodyFs = Math.round((isPortrait ? 15 : 16) * u);
        g.font = `500 ${bodyFs}px ${FONT_SANS}`;
        g.fillStyle = pal.sub;
        const lines = wrapCanvasText(g, card.body, cw - pad * 2, bodyFs * 0.92).slice(0, stackVertical ? 2 : 3);
        for (let li = 0; li < lines.length; li += 1) {
          g.fillText(lines[li], -cw * 0.5 + pad, ty + li * (bodyFs * 1.45));
        }
      }

      g.restore();
    }
  }

  g.restore();
}

// ============================================================================
// Aggregate Export (mounted to custom scene `ctx.sim`)
// ============================================================================

export const PHYSICS_KIT = Object.freeze({
  FIXED_DT,
  binomialBigInt,
  formatBigNumber,
  createShatterGlass,
  drawShatterGlass,
  createParticleBox,
  drawParticleBox,
  drawSwirlDiffusion,
  createBlockTower,
  drawBlockTower,
  drawHelixStream,
  drawFormulaHero,
  drawOdometerCounter,
  drawGaussianScan,
  drawCosmosTimeline,
});
