// CodePop v2 neutral SDK — optical post-processing & hand-drawn media.
// Style-agnostic atoms: halation, film grain + vignette, paper texture, chalk stroke.
// No fixed worlds, HUD, or palette bias. Pure functions of time; zero Math.random().

import { clamp, lerp, stepFps, stepJitter } from './motion.mjs';
import { seededRandom } from './random.mjs';

const TAU = Math.PI * 2;

function createOffscreenCanvas(w, h) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  return null;
}

function parseRgbTuple(color, fallback = [200, 215, 235]) {
  if (Array.isArray(color) && color.length >= 3) {
    return [clamp(Math.round(color[0]), 0, 255), clamp(Math.round(color[1]), 0, 255), clamp(Math.round(color[2]), 0, 255)];
  }
  if (typeof color !== 'string') return fallback;
  const s = color.trim();
  if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(s)) return s.split(',').map((v) => clamp(Math.round(Number(v)), 0, 255));
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      const n = parseInt(hex, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
  }
  const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return fallback;
}

function rgbStr(color, alpha, fallback = [255, 255, 255]) {
  const [r, gr, b] = parseRgbTuple(color, fallback);
  return `rgba(${r},${gr},${b},${clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1).toFixed(4)})`;
}

// --- Halation (cached quarter/eighth-resolution buffers for zero-GC reuse) ---
const halationCache = { w: 0, h: 0, q1: null, g1: null, q2: null, g2: null };

function getHalationBuffers(w, h, factory = createOffscreenCanvas) {
  const qw1 = Math.max(1, Math.round(w / 4));
  const qh1 = Math.max(1, Math.round(h / 4));
  const qw2 = Math.max(1, Math.round(w / 8));
  const qh2 = Math.max(1, Math.round(h / 8));
  if (halationCache.q1 && halationCache.w === w && halationCache.h === h && factory === createOffscreenCanvas) {
    return halationCache;
  }
  const q1 = halationCache.q1 && factory === createOffscreenCanvas ? halationCache.q1 : factory(qw1, qh1);
  const q2 = halationCache.q2 && factory === createOffscreenCanvas ? halationCache.q2 : factory(qw2, qh2);
  if (!q1 || !q2) return null;
  q1.width = qw1; q1.height = qh1;
  q2.width = qw2; q2.height = qh2;
  const g1 = q1.getContext('2d');
  const g2 = q2.getContext('2d');
  if (!g1 || !g2) return null;
  halationCache.w = w; halationCache.h = h;
  halationCache.q1 = q1; halationCache.g1 = g1;
  halationCache.q2 = q2; halationCache.g2 = g2;
  return halationCache;
}

/** Two-pass cinematic halation glow around bright emitters. */
export function applyHalation(g, srcCanvas, opts = {}) {
  if (!g || !srcCanvas) return;
  const near = opts.near !== undefined ? Number(opts.near) : 0.45;
  const far = opts.far !== undefined ? Number(opts.far) : 0.28;
  const threshold = typeof opts.threshold === 'string' && opts.threshold.trim()
    ? opts.threshold.trim() : 'contrast(2.4) brightness(0.9)';
  if (near <= 0 && far <= 0) return;
  const w = Math.max(1, Math.round(Number(opts.width) || Number(srcCanvas.width) || 1920));
  const h = Math.max(1, Math.round(Number(opts.height) || Number(srcCanvas.height) || 1080));
  const buffers = getHalationBuffers(w, h, opts.createCanvas || createOffscreenCanvas);
  if (!buffers) return;
  const { q1, g1, q2, g2 } = buffers;
  g.save();
  if (typeof g.setTransform === 'function') g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'screen';
  if (near > 0) {
    g1.clearRect(0, 0, q1.width, q1.height);
    g1.filter = `${threshold} blur(2.5px)`;
    g1.drawImage(srcCanvas, 0, 0, q1.width, q1.height);
    g1.filter = 'none';
    g.globalAlpha = clamp(near, 0, 1);
    g.drawImage(q1, 0, 0, w, h);
  }
  if (far > 0) {
    g2.clearRect(0, 0, q2.width, q2.height);
    g2.filter = `${threshold} blur(5px)`;
    g2.drawImage(srcCanvas, 0, 0, q2.width, q2.height);
    g2.filter = 'none';
    g.globalAlpha = clamp(far, 0, 1);
    g.drawImage(q2, 0, 0, w, h);
  }
  g.restore();
}

// --- Pre-baked deterministic 256x256 film grain tiles (8 frames, zero Math.random()) ---
let grainTilePool = null;
const GRAIN_TILE_SIZE = 256;
const GRAIN_TILE_COUNT = 8;

function getGrainTiles() {
  if (grainTilePool) return grainTilePool;
  const probe = createOffscreenCanvas(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
  if (!probe) return null;
  const probeCtx = probe.getContext('2d');
  if (!probeCtx || typeof probeCtx.createImageData !== 'function' || typeof probeCtx.putImageData !== 'function') return null;
  const tiles = [];
  for (let f = 0; f < GRAIN_TILE_COUNT; f += 1) {
    const tile = createOffscreenCanvas(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
    const tileCtx = tile ? tile.getContext('2d') : null;
    if (!tile || !tileCtx) return null;
    const imgData = tileCtx.createImageData(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
    const data = imgData.data;
    const baseSeed = 7919 + f * 104729;
    for (let i = 0; i < GRAIN_TILE_SIZE * GRAIN_TILE_SIZE; i += 1) {
      const n = seededRandom(baseSeed + i * 17);
      const shade = Math.floor(70 + n * 160);
      const alpha = Math.floor(20 + seededRandom(baseSeed + i * 31 + 5) * 85);
      const idx = i * 4;
      data[idx] = shade; data[idx + 1] = shade; data[idx + 2] = shade; data[idx + 3] = alpha;
    }
    tileCtx.putImageData(imgData, 0, 0);
    tiles.push(tile);
  }
  grainTilePool = tiles;
  return grainTilePool;
}

/** Organic film grain + optical lens vignette. `lt` selects the grain frame. */
export function applyFilmGrainAndVignette(g, width, height, lt = 0, opts = {}) {
  if (!g) return;
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const grain = opts.grain !== undefined ? clamp(Number(opts.grain), 0, 0.5) : 0.045;
  const vignette = opts.vignette !== undefined ? clamp(Number(opts.vignette), 0, 1) : 0.5;
  g.save();
  if (grain > 0.002) {
    const tiles = getGrainTiles();
    if (tiles && tiles.length > 0 && typeof g.createPattern === 'function') {
      const frameIdx = Math.floor(Math.max(0, Number(lt) || 0) * 24) % tiles.length;
      const tile = tiles[frameIdx];
      const pat = g.createPattern(tile, 'repeat');
      if (pat) {
        g.globalCompositeOperation = 'overlay';
        g.globalAlpha = clamp(grain * 2.2, 0, 0.65);
        g.fillStyle = pat;
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      }
    } else {
      const step = Math.max(12, Math.round(Math.min(W, H) / 80));
      const seed = Math.floor((Number(lt) || 0) * 30);
      g.globalAlpha = grain;
      for (let y = 0; y < H; y += step) {
        for (let x = 0; x < W; x += step) {
          const n = seededRandom(x * 13 + y * 7 + seed * 97);
          const shade = Math.floor(100 + n * 100);
          g.fillStyle = `rgb(${shade},${shade},${shade})`;
          g.fillRect(x, y, step, step);
        }
      }
    }
  }
  if (vignette > 0.01) {
    g.globalAlpha = 1;
    const cx = W * 0.5;
    const cy = H * 0.45;
    const maxR = Math.hypot(W, H) * 0.68;
    const grad = g.createRadialGradient(cx, cy, maxR * 0.28, cx, cy, maxR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.58, `rgba(2,3,7,${(vignette * 0.18).toFixed(3)})`);
    grad.addColorStop(0.88, `rgba(1,1,3,${(vignette * 0.58).toFixed(3)})`);
    grad.addColorStop(1, `rgba(0,0,1,${(vignette * 0.92).toFixed(3)})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  }
  g.restore();
}

// --- Warm paper texture (cached offscreen render) ---
const paperTextureCache = new Map();

function paintPaperDirect(ctx, W, H, { tone, fiberAlpha, deckle, seed }) {
  const [tr, tg, tb] = parseRgbTuple(tone, [244, 239, 230]);
  const s = Number.isFinite(Number(seed)) ? Number(seed) : 1;
  const fa = clamp(Number.isFinite(Number(fiberAlpha)) ? Number(fiberAlpha) : 0.08, 0, 0.6);
  for (let i = 0; i < 14; i += 1) {
    const h1 = seededRandom(s * 97 + i * 19.1);
    const h2 = seededRandom(s * 131 + i * 31.7);
    const h3 = seededRandom(s * 173 + i * 47.3);
    const px = h1 * W; const py = h2 * H;
    const r = Math.min(W, H) * (0.18 + h3 * 0.28);
    const delta = i % 2 === 0 ? -16 : 12;
    const cr = clamp(tr + delta, 0, 255);
    const cg = clamp(tg + delta - 2, 0, 255);
    const cb = clamp(tb + delta - 6, 0, 255);
    const mg = ctx.createRadialGradient(px, py, 0, px, py, r);
    mg.addColorStop(0, `rgba(${cr},${cg},${cb},${(fa * 0.72).toFixed(4)})`);
    mg.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
  }
  const fiberCount = Math.min(420, Math.max(90, Math.round((W * H) / 7200)));
  ctx.lineCap = 'round';
  for (let i = 0; i < fiberCount; i += 1) {
    const h1 = seededRandom(s * 311 + i * 13.7);
    const h2 = seededRandom(s * 409 + i * 23.9);
    const h3 = seededRandom(s * 521 + i * 37.1);
    const h4 = seededRandom(s * 613 + i * 53.3);
    const x0 = h1 * W; const y0 = h2 * H;
    const ang = h3 * TAU; const len = 6 + h4 * 20;
    const bend = (h3 - 0.5) * 6;
    const x1 = x0 + Math.cos(ang) * len; const y1 = y0 + Math.sin(ang) * len;
    const cx = (x0 + x1) * 0.5 - Math.sin(ang) * bend;
    const cy = (y0 + y1) * 0.5 + Math.cos(ang) * bend;
    const dark = h4 > 0.45;
    const fr = dark ? clamp(tr - 38, 0, 255) : clamp(tr + 14, 0, 255);
    const fg = dark ? clamp(tg - 34, 0, 255) : clamp(tg + 12, 0, 255);
    const fb = dark ? clamp(tb - 28, 0, 255) : clamp(tb + 10, 0, 255);
    ctx.strokeStyle = `rgba(${fr},${fg},${fb},${(fa * (0.35 + h1 * 0.5)).toFixed(4)})`;
    ctx.lineWidth = 0.6 + h2 * 0.9;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.stroke();
  }
  const speckCount = Math.min(550, Math.max(120, Math.round((W * H) / 5200)));
  for (let i = 0; i < speckCount; i += 1) {
    const h1 = seededRandom(s * 701 + i * 11.3);
    const h2 = seededRandom(s * 809 + i * 19.7);
    const h3 = seededRandom(s * 907 + i * 29.1);
    const px = h1 * W; const py = h2 * H;
    const rad = 0.4 + h3 * 1.1;
    ctx.fillStyle = `rgba(${clamp(tr - 52, 0, 255)},${clamp(tg - 48, 0, 255)},${clamp(tb - 40, 0, 255)},${(fa * 0.42).toFixed(4)})`;
    ctx.beginPath(); ctx.arc(px, py, rad, 0, TAU); ctx.fill();
  }
  if (deckle) {
    const edgeGrad = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.65);
    edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    edgeGrad.addColorStop(0.75, `rgba(${clamp(tr - 28, 0, 255)},${clamp(tg - 24, 0, 255)},${clamp(tb - 18, 0, 255)},${(fa * 0.25).toFixed(3)})`);
    edgeGrad.addColorStop(1, `rgba(${clamp(tr - 55, 0, 255)},${clamp(tg - 48, 0, 255)},${clamp(tb - 38, 0, 255)},${(fa * 0.65).toFixed(3)})`);
    ctx.fillStyle = edgeGrad; ctx.fillRect(0, 0, W, H);
  }
}

/** Warm organic paper mottling + cellulose fibers + specks (cached). */
export function drawPaperTexture(g, w, h, { tone = '#F4EFE6', fiberAlpha = 0.08, deckle = false, seed = 1, alpha = 1 } = {}) {
  if (!g) return;
  const W = Math.max(1, Math.round(Number(w) || 1920));
  const H = Math.max(1, Math.round(Number(h) || 1080));
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;
  const key = `${W}x${H}|${tone}|${Number(fiberAlpha).toFixed(3)}|${deckle ? 1 : 0}|${seed}`;
  let cached = paperTextureCache.get(key);
  if (cached === undefined) {
    const off = createOffscreenCanvas(W, H);
    const offCtx = off ? off.getContext('2d') : null;
    if (off && offCtx) {
      paintPaperDirect(offCtx, W, H, { tone, fiberAlpha, deckle, seed });
      if (paperTextureCache.size >= 8) paperTextureCache.clear();
      paperTextureCache.set(key, off);
      cached = off;
    } else {
      cached = null;
    }
  }
  g.save();
  g.globalAlpha *= a;
  if (cached) g.drawImage(cached, 0, 0, W, H);
  else paintPaperDirect(g, W, H, { tone, fiberAlpha, deckle, seed });
  g.restore();
}

/**
 * Deterministic 12fps hand-drawn chalk stroke with dry-media bristle texture,
 * subtle line-boil jitter, and granular chalk dust specks.
 */
export function drawChalkStroke(g, pts, {
  progress = 1, color = '#F2EFE8', lineWidth = 6, t = 0, fps = 12,
  jitterScale = 1.2, grainAmount = 0.7, alpha = 1, seed = 1,
} = {}) {
  if (!g || !Array.isArray(pts) || pts.length < 2) return;
  const prog = clamp(Number(progress) || 0, 0, 1);
  if (prog <= 0.001) return;
  const a = clamp(Number(alpha) || 0, 0, 1);
  if (a <= 0.005) return;
  const rate = Math.max(1, Number(fps) || 12);
  const qt = stepFps(Number(t) || 0, rate);
  const frameIdx = Math.floor(qt * rate);
  const baseSeed = Number(seed) || 1;
  const lw = Math.max(0.5, Number(lineWidth) || 6);
  const grainAmt = clamp(Number(grainAmount) || 0, 0, 1);
  const normPts = pts.map((p) => ({
    x: Number.isFinite(Number(p?.x)) ? Number(p.x) : 0,
    y: Number.isFinite(Number(p?.y)) ? Number(p.y) : 0,
  }));
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 1; i < normPts.length; i += 1) {
    totalLen += Math.hypot(normPts[i].x - normPts[i - 1].x, normPts[i].y - normPts[i - 1].y);
    cumLen.push(totalLen);
  }
  if (totalLen <= 1e-4) return;
  const targetLen = totalLen * prog;
  const activePts = [normPts[0]];
  for (let i = 1; i < normPts.length; i += 1) {
    if (cumLen[i] <= targetLen) {
      activePts.push(normPts[i]);
    } else {
      const segLen = cumLen[i] - cumLen[i - 1];
      const frac = segLen > 1e-6 ? clamp((targetLen - cumLen[i - 1]) / segLen, 0, 1) : 0;
      if (frac > 1e-4) {
        activePts.push({
          x: lerp(normPts[i - 1].x, normPts[i].x, frac),
          y: lerp(normPts[i - 1].y, normPts[i].y, frac),
        });
      }
      break;
    }
  }
  if (activePts.length < 2) return;
  const traceSmooth = (ctx, list) => {
    ctx.beginPath();
    ctx.moveTo(list[0].x, list[0].y);
    if (list.length === 2) { ctx.lineTo(list[1].x, list[1].y); return; }
    for (let i = 1; i < list.length - 1; i += 1) {
      const mx = (list[i].x + list[i + 1].x) * 0.5;
      const my = (list[i].y + list[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(list[i].x, list[i].y, mx, my);
    }
    const last = list[list.length - 1];
    ctx.lineTo(last.x, last.y);
  };
  const jitteredPrimary = activePts.map((pt, idx) => {
    const j = stepJitter(t, rate, baseSeed + idx * 19 + 3, jitterScale);
    return { x: pt.x + j.dx, y: pt.y + j.dy };
  });
  const jitteredBristle = activePts.map((pt, idx) => {
    const j = stepJitter(t, rate, baseSeed + idx * 31 + 97, jitterScale * 1.35);
    return { x: pt.x + j.dx, y: pt.y + j.dy };
  });
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = rgbStr(color, 0.22 * a); g.lineWidth = lw * 1.38;
  traceSmooth(g, jitteredPrimary); g.stroke();
  g.strokeStyle = rgbStr(color, 0.84 * a); g.lineWidth = lw * 0.92;
  traceSmooth(g, jitteredPrimary); g.stroke();
  g.strokeStyle = rgbStr(color, 0.48 * a); g.lineWidth = Math.max(0.7, lw * 0.44);
  traceSmooth(g, jitteredBristle); g.stroke();
  if (grainAmt > 0.01) {
    const speckCount = Math.min(140, Math.max(8, Math.round((targetLen / Math.max(5, lw * 1.6)) * grainAmt)));
    for (let k = 0; k < speckCount; k += 1) {
      const hPos = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 1);
      const hOff = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 7) * 2 - 1;
      const hRad = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 13);
      const hAlp = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 19);
      const dist = hPos * targetLen;
      let segIdx = 1;
      while (segIdx < cumLen.length - 1 && cumLen[segIdx] < dist) segIdx += 1;
      const segStart = cumLen[segIdx - 1];
      const segEnd = cumLen[segIdx];
      const segFrac = segEnd > segStart ? (dist - segStart) / (segEnd - segStart) : 0;
      const p0 = normPts[segIdx - 1]; const p1 = normPts[segIdx];
      const bx = lerp(p0.x, p1.x, segFrac); const by = lerp(p0.y, p1.y, segFrac);
      const dx = p1.x - p0.x; const dy = p1.y - p0.y;
      const dLen = Math.hypot(dx, dy) || 1;
      const nx = -dy / dLen; const ny = dx / dLen;
      const offset = hOff * lw * 0.68;
      const px = bx + nx * offset; const py = by + ny * offset;
      const r = 0.45 + hRad * Math.min(2.0, lw * 0.22);
      g.fillStyle = rgbStr(color, (0.24 + hAlp * 0.46) * a * grainAmt);
      g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
    }
  }
  g.restore();
}
