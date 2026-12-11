// CodePop v2 neutral SDK — layout & typography helpers. No palette or world bias.
// Safe-area presets describe real platform physics (e.g. Douyin rails), not taste.

import { clamp } from './motion.mjs';

/** Strict optical center of the frame. */
export function opticalCenter(width, height) {
  return { cx: (Number(width) || 0) * 0.5, cy: (Number(height) || 0) * 0.5 };
}

const SAFE_PRESETS = Object.freeze({
  generic: Object.freeze({ top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 }),
  'douyin-9x16': Object.freeze({ top: 0.12, right: 0.14, bottom: 0.22, left: 0.12 }),
  'reels-9x16': Object.freeze({ top: 0.13, right: 0.16, bottom: 0.25, left: 0.12 }),
  'shorts-9x16': Object.freeze({ top: 0.11, right: 0.15, bottom: 0.22, left: 0.11 }),
  'youtube-16x9': Object.freeze({ top: 0.08, right: 0.06, bottom: 0.12, left: 0.06 }),
});

/** Studio v2 safe-zone toggle names → platform preset ids (none = off). */
export const SAFE_ZONE_PLATFORMS = Object.freeze({
  none: null,
  douyin: 'douyin-9x16',
  reels: 'reels-9x16',
  shorts: 'shorts-9x16',
});

/**
 * Usable content rect inside platform safe zones. `platform` is a hint, not a rule;
 * pass custom fractions via `insets` to override.
 */
export function safeArea({ width = 1920, height = 1080, platform = 'generic', insets = null } = {}) {
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const f = insets || SAFE_PRESETS[platform] || SAFE_PRESETS.generic;
  const top = Math.round(H * clamp(Number(f.top) || 0, 0, 0.45));
  const right = Math.round(W * clamp(Number(f.right) || 0, 0, 0.45));
  const bottom = Math.round(H * clamp(Number(f.bottom) || 0, 0, 0.45));
  const left = Math.round(W * clamp(Number(f.left) || 0, 0, 0.45));
  return { top, right, bottom, left, x: left, y: top, w: Math.max(1, W - left - right), h: Math.max(1, H - top - bottom) };
}

/** Modular type scale (neutral ratio; agent picks base & ratio). */
export function typeScale(base = 32, ratio = 1.25, steps = 6) {
  const b = Math.max(1, Number(base) || 32);
  const r = Math.max(1.01, Number(ratio) || 1.25);
  const n = Math.max(1, Math.round(Number(steps) || 6));
  return Array.from({ length: n }, (_, i) => Math.round(b * Math.pow(r, i - 2)));
}

/** Measure a string with an explicit CSS font shorthand. */
export function measureText(ctx, text, font) {
  if (!ctx) return 0;
  const prev = ctx.font;
  if (font) ctx.font = font;
  const w = ctx.measureText(String(text ?? '')).width;
  ctx.font = prev;
  return w;
}

/** Largest font size (px) that keeps `text` within `maxWidth`, binary-searched. */
export function fitFontSize(ctx, text, maxWidth, { family = 'sans-serif', weight = 700, max = 200, min = 8 } = {}) {
  if (!ctx) return min;
  const target = Math.max(1, Number(maxWidth) || 1);
  let lo = Math.max(1, Number(min) || 8);
  let hi = Math.max(lo, Number(max) || 200);
  const fits = (px) => measureText(ctx, text, `${weight} ${px}px ${family}`) <= target;
  if (fits(hi)) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (fits(mid)) lo = mid; else hi = mid;
  }
  return lo;
}

/** Greedy word/character wrap into lines that fit `maxWidth`. */
export function wrapText(ctx, text, maxWidth, font) {
  if (!ctx) return [String(text ?? '')];
  const prev = ctx.font;
  if (font) ctx.font = font;
  const target = Math.max(1, Number(maxWidth) || 1);
  const tokens = String(text ?? '').split(/(\s+)/).filter((s) => s.length > 0);
  const lines = [];
  let line = '';
  const push = () => { if (line) lines.push(line); line = ''; };
  for (const tok of tokens) {
    const candidate = line + tok;
    if (ctx.measureText(candidate).width <= target || !line) {
      line = candidate;
    } else {
      push();
      line = tok.trimStart();
    }
  }
  push();
  ctx.font = prev;
  return lines.length ? lines : [''];
}
