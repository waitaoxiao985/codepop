// Shared deterministic SVG, text, layout, header, window, and card primitives for CodePop scenes
// Zero dependencies, 100% pure deterministic functions of timeSec

import { clamp, lerp, easeOutCubic, easeInOutCubic, spring, popScale, floatWave, wiggle } from './spring.mjs';
import { getTheme } from './themes.mjs';
import { resolveStyleConfig } from './styles.mjs';

const VALID_LAYOUTS = ['center', 'split-left', 'split-right', 'editorial'];
const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);
const blurCss = (sc, u) => (sc.spec.blurPx ? `backdrop-filter:blur(${Math.round(sc.spec.blurPx * u)}px);-webkit-backdrop-filter:blur(${Math.round(sc.spec.blurPx * u)}px);` : '');

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESC[ch]);
}

export function resolveAsset(rawPath, assets) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  if (assets && typeof assets === 'object') {
    if (typeof assets.get === 'function' && assets.has(rawPath)) return assets.get(rawPath);
    if (Object.prototype.hasOwnProperty.call(assets, rawPath)) return assets[rawPath];
  }
  if (/^(https?:|data:|blob:|\/)/i.test(rawPath)) return rawPath;
  const base = typeof assets?.__baseUrl === 'string' ? assets.__baseUrl : '/assets/';
  const clean = rawPath.replace(/^\.?\//, '');
  return base.endsWith('/assets/') && clean.startsWith('assets/') ? `${base}${clean}` : `${base.replace(/\/+$/, '')}/${clean}`;
}

export function getSafeFrame(width = 1080, height = 1920) {
  const w = num(width, 1080) > 0 ? Number(width) : 1080;
  const h = num(height, 1920) > 0 ? Number(height) : 1920;
  const isPortrait = h > w;
  const isSquare = !isPortrait && Math.abs(w - h) < 40;
  const u = Math.min(w, h) / 1080;
  const [top, right, left, bottom, captionTop, captionLeft, captionRight] = isPortrait
    ? [Math.round(166 * (h / 1920)), Math.round(104 * (w / 1080)), Math.round(52 * (w / 1080)), Math.round(496 * (h / 1920)), Math.round(h * 0.775), Math.round(46 * (w / 1080)), Math.round(104 * (w / 1080))]
    : isSquare
      ? [Math.round(86 * u), Math.round(64 * u), Math.round(64 * u), Math.round(212 * u), Math.round(h - 150 * u), Math.round(64 * u), Math.round(64 * u)]
      : [Math.round(84 * u), Math.round(96 * u), Math.round(96 * u), Math.round(196 * u), Math.round(h - 138 * u), Math.round(140 * u), Math.round(140 * u)];
  return { isPortrait, isSquare, u, top, right, left, bottom, width: w - left - right, height: h - top - bottom, captionTop, captionLeft, captionRight };
}

export function getEffectiveLayout(layout, safe) {
  if (safe && safe.isPortrait) return 'center';
  const clean = typeof layout === 'string' ? layout.trim().toLowerCase() : '';
  return VALID_LAYOUTS.includes(clean) ? clean : 'center';
}

export function tokenizeKineticText(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  const lines = raw.split(/\r?\n/);
  const tokens = [];
  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li].trim();
    if (!line) continue;
    for (const part of line.split(/\s+/).filter(Boolean)) {
      const pieces = /[\u3400-\u9FFF\uF900-\uFAFF]/.test(part) && part.length > 5
        ? (part.match(/[A-Za-z0-9_/+%#.-]+|[\u3400-\u9FFF\uF900-\uFAFF]{1,3}[，。！？、：；,.!?]?|[，。！？、：；,.!?]+|[^\s]/g) || [part])
        : [part];
      for (const p of pieces) tokens.push({ text: p, lineBreak: false });
    }
    if (li < lines.length - 1) tokens.push({ text: '', lineBreak: true });
  }
  return tokens;
}

export function isHighlightToken(token) {
  return Boolean(token) && (
    /^\*\*.*\*\*$/.test(token) || /^`.*`$/.test(token) || /^\/[a-zA-Z0-9_-]+/.test(token) ||
    /\d+[%+xX倍秒分点]?/.test(token) || /^(0%|AI|CDP|60fps|100%|OK|PRO|FREE|NEW)$/i.test(token)
  );
}

export function stripEmphasis(token) {
  return String(token ?? '').replace(/^\*\*(.*)\*\*$/, '$1').replace(/^`(.*)`$/, '$1');
}

const TEXT_MOTION_UNITS = ['word', 'line', 'char'];

export function normalizeTextMotion(raw) {
  if (!raw) return null;
  if (raw === 'line-mask') {
    return { unit: 'line', mask: true, stagger: 0.09, delay: 0.06, duration: 0.32, y: 12, scale: 1, rotate: 0, maxTotal: 0.6 };
  }
  if (raw === 'word-cascade') {
    return { unit: 'word', mask: false, stagger: 0.06, delay: 0.06, duration: 0.32, y: 24, scale: 0.94, rotate: 2, maxTotal: 0.6 };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const unit = TEXT_MOTION_UNITS.includes(raw.unit) ? raw.unit : (raw.mask === true ? 'line' : 'word');
  const mask = raw.mask !== undefined ? Boolean(raw.mask) : unit === 'line';
  const defaultStagger = unit === 'char' ? 0.024 : unit === 'line' ? 0.09 : 0.06;
  return {
    unit,
    mask,
    stagger: Number.isFinite(raw.stagger) && raw.stagger >= 0 ? raw.stagger : defaultStagger,
    delay: Number.isFinite(raw.delay) && raw.delay >= 0 ? raw.delay : 0.06,
    duration: Number.isFinite(raw.duration) && raw.duration > 0 ? raw.duration : 0.32,
    y: Number.isFinite(raw.y) ? raw.y : (mask ? 10 : 24),
    scale: Number.isFinite(raw.scale) && raw.scale > 0 ? raw.scale : (mask ? 1 : 0.94),
    rotate: Number.isFinite(raw.rotate) ? raw.rotate : (mask ? 0 : 2),
    maxTotal: Number.isFinite(raw.maxTotal) && raw.maxTotal >= 0 ? raw.maxTotal : 0.6,
  };
}

/**
 * Deterministic word/char stagger & line mask-wipe text renderer (pure function of `lt`).
 */
export function renderMotionText({
  text = '', lines = null, lt = 0, u = 1, textMotion,
  baseDelay, tokenStyleFn = null, stripMarkup = false,
  inlineGapPx = null, align = 'center',
} = {}) {
  const cfg = normalizeTextMotion(textMotion);
  const rawStr = String(text ?? '');
  if (!cfg) return escapeHtml(stripMarkup ? stripEmphasis(rawStr) : rawStr);

  const t = num(lt, 0);
  const scaleU = num(u, 1);
  const startDelay = Number.isFinite(baseDelay) ? baseDelay : cfg.delay;

  let items = [];
  if (cfg.unit === 'line') {
    const rawLines = Array.isArray(lines) && lines.length ? lines.map((l) => String(l ?? '')) : rawStr.split(/\r?\n/);
    items = rawLines.map((line) => ({ text: line, lineBreak: false, isLine: true }));
  } else if (cfg.unit === 'char') {
    const rawLines = Array.isArray(lines) && lines.length ? lines.map((l) => String(l ?? '')) : rawStr.split(/\r?\n/);
    rawLines.forEach((line, li) => {
      for (const ch of [...line]) {
        items.push({ text: ch === ' ' ? '\u00A0' : ch, lineBreak: false, isLine: false });
      }
      if (li < rawLines.length - 1) items.push({ text: '', lineBreak: true, isLine: false });
    });
  } else {
    const tokens = tokenizeKineticText(Array.isArray(lines) && lines.length ? lines.join('\n') : rawStr);
    items = tokens.map((tok) => ({ ...tok, isLine: false }));
  }

  const animatableCount = items.reduce((acc, it) => acc + (it.lineBreak ? 0 : 1), 0);
  const effStagger = animatableCount > 1 && cfg.maxTotal > 0
    ? Math.min(cfg.stagger, cfg.maxTotal / (animatableCount - 1))
    : cfg.stagger;

  let animIdx = 0;
  const rendered = items.map((item) => {
    if (item.lineBreak) return '<span style="display:block;flex-basis:100%;height:0;"></span>';
    const idx = animIdx++;
    const itemDelay = startDelay + idx * effStagger;
    const displayStr = stripMarkup ? stripEmphasis(item.text) : item.text;
    const extraCss = typeof tokenStyleFn === 'function' ? tokenStyleFn(item.text, idx, itemDelay) : '';

    if (cfg.mask) {
      const m = easeOutCubic(clamp((t - itemDelay) / cfg.duration, 0, 1));
      const clipRight = ((1 - m) * 100).toFixed(2);
      const ty = lerp(cfg.y * scaleU, 0, m);
      const scVal = lerp(cfg.scale, 1, m);
      const op = clamp(m * 1.6, 0, 1);
      const tx = `translate3d(0,${ty.toFixed(1)}px,0)${cfg.scale !== 1 ? ` scale(${scVal.toFixed(3)})` : ''}`;
      return `<span data-tm-unit="${cfg.unit}" data-tm-mask="1" style="display:${item.isLine ? 'block' : 'inline-block'};clip-path:inset(0 ${clipRight}% 0 0);transform:${tx};opacity:${op.toFixed(3)};will-change:clip-path,transform;${extraCss}">${escapeHtml(displayStr)}</span>`;
    }

    const p = spring(t, { stiffness: 260, damping: 24, delay: itemDelay });
    const ty = lerp(cfg.y * scaleU, 0, p);
    const scVal = lerp(cfg.scale, 1, p);
    const rot = cfg.rotate ? (idx % 2 === 0 ? -cfg.rotate : cfg.rotate) * (1 - clamp(p, 0, 1)) : 0;
    const op = clamp(p * 1.5, 0, 1);
    const tx = `translate3d(0,${ty.toFixed(1)}px,0) scale(${scVal.toFixed(3)})${cfg.rotate ? ` rotate(${rot.toFixed(2)}deg)` : ''}`;
    return `<span data-tm-unit="${cfg.unit}" style="display:${item.isLine ? 'block' : 'inline-block'};transform:${tx};opacity:${op.toFixed(3)};will-change:transform;${extraCss}">${escapeHtml(displayStr)}</span>`;
  }).join('');

  if (cfg.unit === 'line') {
    const flexAlign = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
    return `<span style="display:inline-flex;flex-direction:column;align-items:${flexAlign};width:100%;">${rendered}</span>`;
  }
  if (cfg.unit === 'word') {
    const justify = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
    const gapCss = inlineGapPx != null ? `gap:${Math.round(inlineGapPx)}px;` : `column-gap:0.24em;row-gap:0.08em;`;
    return `<span style="display:inline-flex;flex-wrap:wrap;align-items:baseline;justify-content:${justify};${gapCss}">${rendered}</span>`;
  }
  return rendered;
}

function parseHexRgb(hex) {
  if (typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  if (full.length !== 6) return null;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return rgb.some(Number.isNaN) ? null : rgb;
}

export function alphaColor(hex, alpha = 1) {
  const a = Number.isFinite(Number(alpha)) ? clamp(Number(alpha), 0, 1) : 1;
  if (typeof hex !== 'string') return `rgba(255,255,255,${a})`;
  const trimmed = hex.trim();
  if (trimmed.startsWith('rgba') || trimmed.startsWith('rgb')) return trimmed;
  const rgb = parseHexRgb(trimmed);
  return rgb ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})` : trimmed || `rgba(255,255,255,${a})`;
}

function contrastInk(hex, dark = '#090B12', light = '#FFFFFF') {
  const rgb = parseHexRgb(hex);
  if (!rgb) return dark;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.45 ? dark : light;
}

export const SVG_ICONS = Object.freeze({
  sparkle: '<path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" fill="currentColor"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/>',
  flame: '<path d="M12.5 2.5c.8 3-1.2 4.8-2.3 6.2-1.4 1.8-1.7 3.8-.5 5.4.6.8 1.5 1.4 2.5 1.4 1.8 0 3.3-1.5 3.3-3.4 0-1.2-.5-2.3-1.1-3.1 2.6 1.3 4.6 4.1 4.6 7.3 0 3.7-3.1 6.7-7 6.7s-7-3-7-6.7c0-4.1 2.7-7.7 7.5-13.8z" fill="currentColor"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 10l3 2.5L7 15m5 0h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  file: '<path d="M6 3h8l5 5v13H6V3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 13h6M9 17h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  folder: '<path d="M3 6a2 2 0 012-2h5l2 2h7a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  link: '<path d="M10 13a5 5 0 007.1 0l2.8-2.8a5 5 0 00-7.1-7.1L11.2 4.7M14 11a5 5 0 00-7.1 0L4.1 13.8a5 5 0 007.1 7.1l1.6-1.6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  shield: '<path d="M12 2l8 3.5v6.2c0 5-3.4 9.1-8 10.3-4.6-1.2-8-5.3-8-10.3V5.5L12 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12.2l2 2.2 4.4-4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  x: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  warning: '<path d="M12 3L2.5 20h19L12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v5M12 17.5h.01" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  alarm: '<circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9v4l2.5 2M5 3.5L2.5 6M19 3.5L21.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3.5 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  brain: '<path d="M9.5 4a3.5 3.5 0 00-3.3 4.6A3.5 3.5 0 005 15a3.5 3.5 0 004.5 4.9V4zm5 0a3.5 3.5 0 013.3 4.6A3.5 3.5 0 0119 15a3.5 3.5 0 01-4.5 4.9V4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  bot: '<rect x="4" y="7" width="16" height="12" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v4M9 13h.01M15 13h.01M9 16.5h6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  rocket: '<path d="M14 4c3.5-.5 6 0 6 0s.5 2.5 0 6c-.7 4.2-4.2 7.3-7 8.5l-4.5-4.5C9.7 11.2 12.8 7.7 14 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="15" cy="9" r="1.4" fill="currentColor"/><path d="M8.5 14L5 15.5l1.5 3.5L10 17.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  star: '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9L12 2.5z" fill="currentColor"/>',
  layers: '<path d="M12 3L2 8.5 12 14l10-5.5L12 3zM2 13.5L12 19l10-5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  database: '<ellipse cx="12" cy="6" rx="8" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" fill="none" stroke="currentColor" stroke-width="2"/>',
  sync: '<path d="M4 11a8 8 0 0113.7-5.3L20 8M20 13a8 8 0 01-13.7 5.3L4 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 4v4h-4M4 20v-4h4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  coffee: '<path d="M4 9h12v5a5 5 0 01-5 5H9a5 5 0 01-5-5V9zM16 10h2a2.5 2.5 0 010 5h-2M7 5c0-1 1-1.5 1-2.5M11 5c0-1 1-1.5 1-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  github: '<path d="M12 2a10 10 0 00-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03a9.6 9.6 0 015 0c1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0012 2z" fill="currentColor"/>',
  music: '<path d="M9 18V6l11-2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="17.5" cy="16" r="2.5" fill="currentColor"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 10l5-3v10l-5-3v-4z" fill="currentColor"/>',
});

export function renderIcon(icon, color = 'currentColor', size = 28) {
  const s = num(size, 28) > 0 ? Math.round(Number(size)) : 28;
  const col = color || 'currentColor';
  const key = String(icon || 'sparkle').trim().toLowerCase();
  if (SVG_ICONS[key]) {
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle;color:${col};flex-shrink:0;">${SVG_ICONS[key]}</svg>`;
  }
  return `<span style="display:inline-flex;align-items:center;justify-content:center;font-size:${Math.round(s * 0.92)}px;line-height:1;flex-shrink:0;">${escapeHtml(icon)}</span>`;
}

export function renderSvgIconPaths(icon, cx, cy, size, color) {
  const x = num(cx, 0);
  const y = num(cy, 0);
  const s = num(size, 24) > 0 ? Number(size) : 24;
  const col = color || 'currentColor';
  const key = String(icon || 'sparkle').trim().toLowerCase();
  if (SVG_ICONS[key]) return `<g transform="translate(${(x - s / 2).toFixed(1)}, ${(y - s / 2).toFixed(1)}) scale(${(s / 24).toFixed(3)})" style="color:${col}">${SVG_ICONS[key]}</g>`;
  return `<text x="${x.toFixed(1)}" y="${(y + s * 0.34).toFixed(1)}" text-anchor="middle" font-size="${Math.round(s * 0.9)}" fill="${col}">${escapeHtml(icon)}</text>`;
}

export function renderSparkleStar(x, y, size, color, t, seed) {
  const sz = num(size, 20) > 0 ? Math.round(Number(size)) : 20;
  const time = num(t, 0);
  const sd = num(seed, 0);
  const col = color || '#FFD23F';
  const pulse = 0.55 + 0.45 * Math.sin(time * 5.2 + sd * 6.28);
  const rot = (time * 36 + sd * 180) % 360;
  return `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" style="position:absolute;left:${num(x, 50)}%;top:${num(y, 50)}%;transform:translate(-50%,-50%) scale(${pulse.toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${(0.45 + pulse * 0.55).toFixed(3)};pointer-events:none;filter:drop-shadow(0 0 8px ${col});"><path d="M12 1l2.8 8.2L23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8L12 1z" fill="${col}"/></svg>`;
}

export function renderCrtReticles(u = 1, color = '#4FD1C5', offsetU = 5) {
  const scale = num(u, 1);
  const tickSize = Math.round(12 * scale);
  const tickW = Math.max(2, Math.round(2.5 * scale));
  const off = Math.round(offsetU * scale);
  const col = color || '#4FD1C5';
  return [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']]
    .map(([v, h]) => `<span style="position:absolute;width:${tickSize}px;height:${tickSize}px;pointer-events:none;z-index:6;${v}:${off}px;${h}:${off}px;border-${v}:${tickW}px solid ${col};border-${h}:${tickW}px solid ${col};"></span>`)
    .join('');
}

export function renderDrawOnPath({ d, progress = 1, stroke = '#FFFFFF', width = 8, cap = 'round', extra = '' } = {}) {
  const p = clamp(num(progress, 1), 0, 1);
  const w = Math.max(0, num(width, 8));
  return `<path d="${escapeHtml(d)}" fill="none" stroke="${escapeHtml(stroke)}" stroke-width="${w}" stroke-linecap="${escapeHtml(cap)}" stroke-dasharray="1" stroke-dashoffset="${(1 - p).toFixed(4)}" pathLength="1"${extra ? ` ${String(extra).trim()}` : ''}/>`;
}

export function renderHandCircle({ cx, cy, rx, ry, progress = 1, stroke = '#FFFFFF', width = 8 } = {}) {
  const x = num(cx, 0);
  const y = num(cy, 0);
  const a = Math.max(0, num(rx, 0));
  const b = Math.max(0, num(ry, 0));
  const f = (v) => v.toFixed(2);
  const d = [
    `M ${f(x + a * 0.03)} ${f(y - b * 0.98)}`,
    `C ${f(x + a * 0.58)} ${f(y - b * 1.04)} ${f(x + a * 1.03)} ${f(y - b * 0.56)} ${f(x + a * 1.01)} ${f(y + b * 0.01)}`,
    `C ${f(x + a * 1.02)} ${f(y + b * 0.55)} ${f(x + a * 0.54)} ${f(y + b * 1.03)} ${f(x - a * 0.01)} ${f(y + b * 1.01)}`,
    `C ${f(x - a * 0.56)} ${f(y + b * 1.0)} ${f(x - a * 1.04)} ${f(y + b * 0.52)} ${f(x - a * 1.02)} ${f(y - b * 0.02)}`,
    `C ${f(x - a * 0.99)} ${f(y - b * 0.55)} ${f(x - a * 0.52)} ${f(y - b * 1.03)} ${f(x + a * 0.03)} ${f(y - b * 1.02)}`,
  ].join(' ');
  return renderDrawOnPath({ d, progress, stroke, width });
}

export function renderHandUnderline({ x1, x2, y, progress = 1, stroke = '#FFFFFF', width = 8 } = {}) {
  const a = num(x1, 0);
  const b = num(x2, a + 100);
  const yy = num(y, 0);
  const dx = b - a;
  const f = (v) => v.toFixed(2);
  const d = `M ${f(a)} ${f(yy + 2)} C ${f(a + dx * 0.22)} ${f(yy - 5)} ${f(a + dx * 0.38)} ${f(yy + 4)} ${f(a + dx * 0.52)} ${f(yy - 1)} C ${f(a + dx * 0.68)} ${f(yy - 6)} ${f(a + dx * 0.84)} ${f(yy + 3)} ${f(b)} ${f(yy - 2)}`;
  return renderDrawOnPath({ d, progress, stroke, width });
}

// Style header descriptors: b=[stiff,damp,delay,padV,padH,gap,fs,fw,ls,dw,dh,dr], t=[stiff,damp,delay,pFs,lFs,fw,lh,ls,dy,scale], s=[stiff,damp,delay,pFs,lFs,fw,lh,dy,mw]
const STYLE_HEADER_CFG = {
  'swiss-editorial': { b: [260, 24, 0.02, 5, 12, 10, 19, 800, '0.12em', 8, 8, '1px'], t: [250, 24, 0.07, 52, 48, 800, 1.09, '-0.03em', 18, 0], s: [230, 24, 0.14, 25, 23, 500, 1.38, 12, '92%'], monoB: 1, uc: 1, rule: 1 },
  'neo-brutal': { b: [0, 0, 0.02, 8, 18, 9, 22, 900, '0.04em', 10, 10, '2px'], t: [310, 16, 0.07, 52, 48, 900, 1.12, '-0.025em', 24, 0.92], s: [250, 18, 0.16, 26, 24, 700, 1.34, 16, '92%'], popB: 1, uc: 1 },
  'retro-crt': { b: [320, 24, 0.02, 6, 14, 8, 20, 800, '0.06em', 8, 14, '0'], t: [290, 24, 0.08, 47, 44, 800, 1.15, '-0.015em', 16, 0], s: [250, 24, 0.15, 23, 21, 600, 1.4, 12, '94%'], monoB: 1, monoS: 1 },
  'keynote-aurora': { b: [210, 24, 0.02, 7, 18, 8, 21, 600, '0.05em', 7, 7, '50%'], t: [190, 24, 0.08, 54, 50, 700, 1.12, '-0.028em', 20, 0.96], s: [180, 24, 0.16, 26, 24, 500, 1.4, 14, '88%'], pill: 1 },
  'kinetic-neon': { b: [0, 0, 0.02, 10, 22, 10, 24, 800, '0.04em', 11, 11, '50%'], t: [260, 17, 0.08, 52, 48, 900, 1.15, '-0.02em', 26, 0.92], s: [220, 18, 0.18, 27, 25, 600, 1.35, 18, '92%'], popB: 1, pill: 1 },
};

export function renderTopHeader({ badge, title, sub, lt = 0, beat = 0, theme, safe, accent, align, styleConfig, textMotion } = {}) {
  const rt = getTheme(theme);
  const sc = resolveStyleConfig(styleConfig, rt);
  const sf = safe || getSafeFrame(1080, 1920);
  const u = num(sf.u, 1);
  const t = num(lt, 0);
  const b = clamp(Number(beat) || 0, 0, 1);
  const ac = accent || rt.accent;
  const crtAc = rt.isLight ? ac : rt.accent2 || ac;
  const effAlign = align || sc.spec.headerAlignDefault || 'center';
  const flexAlign = effAlign === 'left' ? 'flex-start' : effAlign === 'right' ? 'flex-end' : 'center';
  const cfg = STYLE_HEADER_CFG[sc.style] || STYLE_HEADER_CFG['kinetic-neon'];
  const parts = [];

  if (badge) {
    const [st, dm, dl, pv, ph, gap, fs, fw, ls, dw, dh, dr] = cfg.b;
    const p = cfg.popB ? popScale(t, dl) : spring(t, { stiffness: st, damping: dm, delay: dl });
    const br = cfg.pill ? 999 : Math.round(sc.spec.badgeRadius * u);
    const badgeSkin = {
      'swiss-editorial': { bg: sc.palette.badgeBg, bdr: `1px solid ${alphaColor(ac, 0.48)}`, col: sc.palette.kickerColor, sh: '', tx: `translate3d(0,${lerp(10 * u, 0, p).toFixed(1)}px,0)`, dot: '' },
      'neo-brutal': { bg: sc.palette.badgeBg, bdr: `${Math.round(2.5 * u)}px solid ${sc.palette.border}`, col: sc.palette.badgeText, sh: `box-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};`, tx: `scale(${clamp(p, 0, 1.15).toFixed(3)}) rotate(${(-2.2 + wiggle(t, 1.4, 3.2, 0.1) * (t < 0.5 ? 1 : 0.2)).toFixed(2)}deg)`, dot: `border:1.5px solid ${sc.palette.border};` },
      'retro-crt': { bg: sc.palette.badgeBg, bdr: `${Math.max(1, Math.round(1.5 * u))}px solid ${sc.palette.border}`, col: sc.palette.badgeText, sh: `box-shadow:0 0 ${Math.round(12 * u)}px ${sc.palette.glowColor};`, tx: `translate3d(${lerp(-14 * u, 0, p).toFixed(1)}px,0,0)`, dot: `opacity:${(Math.floor(t * 2.8) % 2 === 0 ? 1 : 0.35).toFixed(2)};` },
      'keynote-aurora': { bg: sc.palette.badgeBg, bdr: `1px solid ${sc.palette.badgeBorder}`, col: sc.palette.badgeText, sh: blurCss(sc, u), tx: `translate3d(0,${lerp(12 * u, 0, p).toFixed(1)}px,0)`, dot: '' },
      'kinetic-neon': { bg: alphaColor(ac, rt.isLight ? 0.14 : 0.22), bdr: `2px solid ${alphaColor(ac, 0.75)}`, col: rt.isLight ? ac : rt.text, sh: `box-shadow:0 8px 26px ${alphaColor(ac, 0.32)};`, tx: `scale(${(p * (1 + b * 0.045)).toFixed(3)}) rotate(${(wiggle(t, 2.2, 4.5, 0.2) * (t < 0.7 ? 1 : 0.25)).toFixed(2)}deg)`, dot: `box-shadow:0 0 ${Math.round((10 + b * 12) * u)}px ${ac};` },
    }[sc.style];
    const bText = sc.style === 'retro-crt' ? `[SYS // ${escapeHtml(badge)}]` : escapeHtml(badge);
    parts.push(`<div style="display:inline-flex;align-items:center;gap:${Math.round(gap * u)}px;padding:${Math.round(pv * u)}px ${Math.round(ph * u)}px;border-radius:${br}px;background:${badgeSkin.bg};border:${badgeSkin.bdr};color:${badgeSkin.col};font-family:${cfg.monoB ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${Math.round(fs * u)}px;font-weight:${fw};letter-spacing:${ls};${cfg.uc ? 'text-transform:uppercase;' : ''}${badgeSkin.sh}transform:${badgeSkin.tx};opacity:${clamp(p * 1.45).toFixed(3)};"><span style="width:${Math.round(dw * u)}px;height:${Math.round(dh * u)}px;border-radius:${dr};background:${sc.style === 'retro-crt' ? crtAc : ac};${badgeSkin.dot}"></span><span>${bText}</span></div>`);
  }
  if (title) {
    const [st, dm, dl, pFs, lFs, fw, lh, ls, dy, sc0] = cfg.t;
    const p = spring(t, { stiffness: st, damping: dm, delay: dl });
    const y = lerp(dy * u, 0, p) + (sc.style === 'kinetic-neon' ? floatWave(t, 2.5 * u, 0.7, 0.4) : 0);
    const tx = `translate3d(0,${y.toFixed(1)}px,0)${sc0 ? ` scale(${lerp(sc0, 1, p).toFixed(3)})` : ''}`;
    const titleCss = {
      'neo-brutal': `text-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};`,
      'retro-crt': `text-shadow:${rt.isLight ? 'none' : `0 0 ${Math.round((12 + b * 8) * u)}px ${alphaColor(crtAc, 0.36)}`};`,
      'keynote-aurora': `background:linear-gradient(135deg, ${rt.text} 32%, ${rt.isLight ? ac : rt.accent2 || ac} 135%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;`,
      'kinetic-neon': `text-shadow:0 8px 28px ${rt.shadow};`,
    }[sc.style] || '';
    const prefix = sc.style === 'retro-crt' ? `<span style="color:${crtAc};margin-right:${Math.round(8 * u)}px;">&gt;</span>` : '';
    const tm = normalizeTextMotion(textMotion);
    if (tm) {
      const tokenStyleFn = sc.style === 'keynote-aurora' ? () => titleCss : null;
      const parentTitleCss = sc.style === 'keynote-aurora' ? '' : titleCss;
      const motionHtml = renderMotionText({
        text: title, lt: t, u, textMotion: tm, align: effAlign, baseDelay: dl, tokenStyleFn,
      });
      parts.push(`<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((sf.isPortrait ? pFs : lFs) * u)}px;font-weight:${fw};line-height:${lh};color:${rt.text};letter-spacing:${ls};${parentTitleCss}width:100%;">${prefix}${motionHtml}</div>`);
    } else {
      parts.push(`<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((sf.isPortrait ? pFs : lFs) * u)}px;font-weight:${fw};line-height:${lh};color:${rt.text};letter-spacing:${ls};${titleCss}transform:${tx};opacity:${clamp(p * 1.4).toFixed(3)};">${prefix}${escapeHtml(title)}</div>`);
    }
  }
  if (sub) {
    const [st, dm, dl, pFs, lFs, fw, lh, dy, mw] = cfg.s;
    const p = spring(t, { stiffness: st, damping: dm, delay: dl });
    parts.push(`<div style="font-family:${cfg.monoS ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${Math.round((sf.isPortrait ? pFs : lFs) * u)}px;font-weight:${fw};line-height:${lh};color:${rt.muted};max-width:${mw};transform:translate3d(0,${lerp(dy * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.35).toFixed(3)};">${sc.style === 'retro-crt' ? `// ${escapeHtml(sub)}` : escapeHtml(sub)}</div>`);
  }
  if (!parts.length) return '';
  if (cfg.rule) {
    const rp = clamp(spring(t, { stiffness: 220, damping: 26, delay: 0.12 }), 0, 1);
    const origin = effAlign === 'left' ? 'left center' : effAlign === 'right' ? 'right center' : 'center center';
    parts.push(`<div style="width:100%;height:${Math.max(1, Math.round(1.5 * u))}px;background:${sc.palette.ruleColor};position:relative;margin-top:${Math.round(4 * u)}px;transform-origin:${origin};transform:scaleX(${rp.toFixed(3)});"><span style="position:absolute;top:0;${effAlign === 'right' ? 'right:0' : 'left:0'};width:${Math.round(76 * u)}px;height:${Math.max(2, Math.round(3 * u))}px;background:${ac};transform:translateY(-25%);"></span></div>`);
  }
  return `<div style="display:flex;flex-direction:column;align-items:${flexAlign};text-align:${effAlign};gap:${Math.round(14 * u)}px;margin-bottom:${Math.round((sf.isPortrait ? 26 : 20) * u)}px;width:100%;">${parts.join('')}</div>`;
}

function getStyleBoxChrome(sc, rt, u, accentCol, { strong = false, darkSurface = false, crtOffset = 4 } = {}) {
  const ac = accentCol || rt.accent;
  const crtCol = rt.isLight ? ac : accentCol || rt.accent2 || rt.accent;
  let borderCol = sc.palette.border;
  let shadow = sc.palette.cardShadow;
  let reticles = '';
  if (sc.style === 'neo-brutal') {
    const off = Math.round(sc.spec.hardShadowOffset * (strong ? 1.15 : 1) * u);
    borderCol = darkSurface && rt.isLight ? ac : sc.palette.border;
    shadow = `${off}px ${off}px 0 ${rt.isLight ? (darkSurface ? ac : sc.palette.shadowColor) : ac}`;
  } else if (sc.style === 'swiss-editorial') {
    borderCol = accentCol ? alphaColor(ac, rt.isLight ? 0.32 : 0.42) : sc.palette.border;
    shadow = 'none';
  } else if (sc.style === 'retro-crt') {
    borderCol = alphaColor(crtCol, rt.isLight ? 0.65 : 0.56);
    shadow = rt.isLight ? `0 ${Math.round(4 * u)}px 0 ${alphaColor(rt.text, 0.16)}` : `0 0 ${Math.round((strong ? 26 : 22) * u)}px ${alphaColor(crtCol, 0.18)}, inset 0 0 ${Math.round(16 * u)}px ${alphaColor(crtCol, 0.06)}`;
    reticles = renderCrtReticles(u, crtCol, crtOffset);
  } else if (sc.style === 'kinetic-neon') {
    borderCol = accentCol ? alphaColor(ac, rt.isLight ? 0.28 : 0.42) : sc.palette.border;
    shadow = `0 ${Math.round((strong ? 24 : 16) * u)}px ${Math.round((strong ? 58 : 40) * u)}px ${rt.shadow}, 0 0 ${Math.round((strong ? 30 : 24) * u)}px ${alphaColor(ac, rt.isLight ? 0.14 : 0.22)}`;
  }
  return { ac, crtCol, borderCol, shadow, blur: sc.style === 'kinetic-neon' || sc.style === 'keynote-aurora' ? blurCss(sc, u) : '', reticles };
}

export function renderCardFrame({ styleConfig, theme, safe, accent, styleAttr = '', innerHtml = '', children, radiusScale = 1, padding } = {}) {
  const rt = getTheme(theme);
  const sc = resolveStyleConfig(styleConfig, rt);
  const u = num(safe?.u, 1);
  const rScale = num(radiusScale, 1) >= 0 ? num(radiusScale, 1) : 1;
  const radiusPx = Math.round(sc.spec.radius * rScale * u);
  const borderPx = Math.max(1, Number((sc.spec.borderWidth * u).toFixed(2)));
  const padCss = padding == null ? `${Math.round(22 * u)}px ${Math.round(24 * u)}px` : typeof padding === 'number' ? `${Math.round(padding)}px` : String(padding);
  const box = getStyleBoxChrome(sc, rt, u, accent, { crtOffset: 4 });
  return `<div style="position:relative;border-radius:${radiusPx}px;padding:${padCss};background:${sc.palette.surface};border:${borderPx}px solid ${box.borderCol};box-shadow:${box.shadow};${box.blur}${styleAttr ? String(styleAttr).trim() : ''}">${box.reticles}${innerHtml || children || ''}</div>`;
}

export function renderStyleTag(opts = {}, scArg, themeArg, uArg, accentArg, extraArg) {
  const cfg = typeof opts === 'object' && opts !== null && !Array.isArray(opts) ? opts : { text: opts, styleConfig: scArg, theme: themeArg, u: uArg, accent: accentArg, ...extraArg };
  const rt = getTheme(cfg.theme);
  const sc = resolveStyleConfig(cfg.styleConfig, rt);
  const u = num(cfg.u, 1);
  const toneCol = { good: rt.success, success: rt.success, positive: rt.success, bad: rt.danger, danger: rt.danger, negative: rt.danger, warn: rt.accent2 || '#F59E0B', warning: rt.accent2 || '#F59E0B', caution: rt.accent2 || '#F59E0B' }[String(cfg.tone || '').trim().toLowerCase()];
  const col = cfg.accent || toneCol || rt.accent;
  const solid = Boolean(cfg.solid);
  const br = sc.spec.badgeRadius >= 999 ? 999 : Math.max(2, Math.round(sc.spec.badgeRadius * u));
  const bw = Math.max(1, Number((sc.spec.borderWidth * (sc.style === 'neo-brutal' ? 0.85 : 1) * u).toFixed(2)));
  const crtCol = rt.isLight ? col : cfg.accent || toneCol || rt.accent2 || rt.accent;
  const label = sc.style === 'retro-crt' ? `[${escapeHtml(cfg.text ?? '')}]` : escapeHtml(cfg.text ?? '');
  const sty = {
    'swiss-editorial': { bg: solid ? col : sc.palette.badgeBg, fg: solid ? contrastInk(col) : rt.isLight ? col : rt.text, bdr: `${Math.max(1, Math.round(bw))}px solid ${solid ? col : alphaColor(col, 0.48)}`, font: sc.spec.fontMono, fw: 800, extra: 'letter-spacing:0.06em;text-transform:uppercase;' },
    'neo-brutal': { bg: solid ? col : sc.palette.surfaceStrong, fg: solid ? contrastInk(col) : sc.palette.ink, bdr: `${bw}px solid ${sc.palette.border}`, font: sc.spec.fontDisplay, fw: 900, extra: `letter-spacing:0.03em;box-shadow:${Math.round(3.5 * u)}px ${Math.round(3.5 * u)}px 0 ${rt.isLight ? sc.palette.shadowColor : col};` },
    'retro-crt': { bg: solid ? crtCol : sc.palette.badgeBg, fg: solid ? contrastInk(crtCol) : rt.isLight ? '#111827' : crtCol, bdr: `${bw}px solid ${alphaColor(crtCol, 0.72)}`, font: sc.spec.fontMono, fw: 800, extra: `letter-spacing:0.04em;${rt.isLight ? '' : `box-shadow:0 0 ${Math.round(12 * u)}px ${alphaColor(crtCol, 0.28)};`}` },
    'keynote-aurora': { bg: solid ? col : sc.palette.badgeBg, fg: solid ? contrastInk(col) : rt.text, bdr: `1px solid ${solid ? alphaColor(col, 0.4) : sc.palette.border}`, font: sc.spec.fontDisplay, fw: 700, extra: blurCss(sc, u) },
    'kinetic-neon': { bg: solid ? `linear-gradient(135deg, ${col}, ${rt.accent2})` : alphaColor(col, 0.2), fg: solid ? contrastInk(col) : rt.text, bdr: solid ? 'none' : `1.5px solid ${alphaColor(col, 0.78)}`, font: sc.spec.fontDisplay, fw: 800, extra: `box-shadow:0 ${Math.round((solid ? 10 : 8) * u)}px ${Math.round((solid ? 28 : 22) * u)}px ${solid ? alphaColor(col, 0.42) : rt.shadow};` },
  }[sc.style] || {};
  const iconCol = sc.style === 'swiss-editorial' || sc.style === 'keynote-aurora' ? (solid ? contrastInk(col) : col) : sty.fg;
  const iconHtml = cfg.icon ? renderIcon(cfg.icon, iconCol, Math.round(num(cfg.iconSize, 18) * u)) : '';
  return `<span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(num(cfg.padY, 8) * u)}px ${Math.round(num(cfg.padX, 18) * u)}px;border-radius:${br}px;background:${sty.bg};border:${sty.bdr};color:${sty.fg};font-family:${sty.font};font-size:${Math.round(num(cfg.fontSize, 21) * u)}px;font-weight:${sty.fw};${sty.extra}${cfg.extraStyle || ''}">${iconHtml}<span>${label}</span></span>`;
}

export function renderWindowChrome({ title = '', rightHtml = '', styleConfig, theme, u, accent, darkSurface = true, innerHtml = '', radiusScale = 1, padding, lt = 0, styleAttr = '', titleHtml = '', showScanlines = false } = {}) {
  const rt = getTheme(theme);
  const sc = resolveStyleConfig(styleConfig, rt);
  const scale = num(u, 1);
  const t = num(lt, 0);
  const r = Math.round(sc.spec.radius * (num(radiusScale, 1) >= 0 ? num(radiusScale, 1) : 1) * scale);
  const bw = Math.max(1, Number((sc.spec.borderWidth * scale).toFixed(2)));
  const box = getStyleBoxChrome(sc, rt, scale, accent, { strong: true, darkSurface, crtOffset: 5 });
  const bg = darkSurface ? sc.palette.codeBg : sc.palette.surface;
  const headerBg = darkSurface ? (sc.style === 'retro-crt' ? alphaColor(box.crtCol, 0.11) : sc.style === 'neo-brutal' ? alphaColor(box.ac, 0.2) : 'rgba(255,255,255,0.045)') : sc.palette.surfaceAlt;
  const fgTitle = darkSurface ? 'rgba(248,250,252,0.85)' : sc.palette.ink;
  const bdrBottom = sc.style === 'neo-brutal' ? `${bw}px solid ${box.borderCol}` : sc.style === 'retro-crt' ? `1.5px solid ${alphaColor(box.crtCol, 0.45)}` : darkSurface ? '1px solid rgba(255,255,255,0.1)' : `1px solid ${sc.palette.border}`;
  const dotSz = Math.round(12 * scale);
  const dots = (cols, rCss, bCss = '', glow = false) => cols.map((c, idx) => `<span style="width:${dotSz}px;height:${dotSz}px;border-radius:${rCss};background:${c};${bCss}${glow ? `box-shadow:0 0 10px ${alphaColor(c, 0.55)};transform:scale(${popScale(t, 0.04 + idx * 0.05).toFixed(3)});` : ''}"></span>`).join('');
  const leftChrome = {
    'swiss-editorial': `<span style="width:${Math.round(10 * scale)}px;height:${Math.round(10 * scale)}px;background:${box.ac};flex-shrink:0;"></span>`,
    'retro-crt': `<span style="width:${Math.round(9 * scale)}px;height:${Math.round(15 * scale)}px;background:${box.crtCol};opacity:${(Math.floor(t * 3.2) % 2 === 0 ? 1 : 0.3).toFixed(2)};flex-shrink:0;"></span>`,
    'neo-brutal': dots([rt.danger, rt.accent2, rt.success], '3px', `border:1.5px solid ${darkSurface ? '#090B12' : sc.palette.border};`),
    'keynote-aurora': dots(['rgba(255,95,86,0.72)', 'rgba(255,189,46,0.72)', 'rgba(39,201,63,0.72)'], '50%'),
    'kinetic-neon': dots(['#FF5F56', '#FFBD2E', '#27C93F'], '50%', '', true),
  }[sc.style];
  const titleFont = sc.style === 'neo-brutal' || sc.style === 'keynote-aurora' ? sc.spec.fontDisplay : sc.spec.fontMono;
  const titleNode = titleHtml || `<span style="font-family:${titleFont};font-size:${Math.round(19 * scale)}px;font-weight:${sc.style === 'keynote-aurora' ? 600 : 800};${sc.style === 'swiss-editorial' ? 'letter-spacing:0.08em;text-transform:uppercase;' : ''}color:${sc.style === 'retro-crt' && darkSurface ? box.crtCol : fgTitle};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${sc.style === 'retro-crt' ? `[ ${escapeHtml(title)} ]` : escapeHtml(title)}</span>`;
  const scanHtml = sc.style === 'retro-crt' && showScanlines ? '<div style="position:absolute;inset:0;background:repeating-linear-gradient(0deg,transparent 0px,transparent 3px,rgba(0,0,0,0.14) 3px,rgba(0,0,0,0.14) 4px);pointer-events:none;z-index:4;"></div>' : '';
  const padCss = padding == null ? '' : typeof padding === 'number' ? `padding:${Math.round(padding)}px;` : `padding:${padding};`;
  const bodyHtml = innerHtml ? `<div style="position:relative;z-index:2;flex:1;min-height:0;${padCss}">${innerHtml}</div>` : '';
  return `<div style="position:relative;border-radius:${r}px;background:${bg};border:${bw}px solid ${box.borderCol};box-shadow:${box.shadow};overflow:hidden;display:flex;flex-direction:column;${styleAttr}">${box.reticles}${scanHtml}<div style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(12 * scale)}px;padding:${Math.round(14 * scale)}px ${Math.round(20 * scale)}px;background:${headerBg};border-bottom:${bdrBottom};flex-shrink:0;"><div style="display:flex;align-items:center;gap:${Math.round(9 * scale)}px;min-width:0;flex:1;">${leftChrome}${titleNode}</div>${rightHtml}</div>${bodyHtml}</div>`;
}

export function renderSplitShell({ effectiveLayout = 'center', safe, u, headerHtml = '', mainHtml = '', sideRatio = 0.38, gapPx, className = '', editorialRightHtml = '', gridTemplate = '1.35fr 0.85fr', alignItems = 'center', centerMainAlign = 'stretch' } = {}) {
  const sf = safe || getSafeFrame(1080, 1920);
  const scale = num(u, sf.u || 1);
  const gap = Math.round(num(gapPx, 28 * scale));
  let shell = '';
  if (effectiveLayout === 'split-left' || effectiveLayout === 'split-right') {
    const pct = Math.round(clamp(num(sideRatio, 0.38), 0.24, 0.48) * 100);
    const dir = effectiveLayout === 'split-right' ? 'row-reverse' : 'row';
    shell = `<div style="width:100%;flex:1;min-height:0;display:flex;flex-direction:${dir};align-items:${alignItems};justify-content:space-between;gap:${gap}px;"><div style="flex:0 0 ${pct}%;min-width:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:${Math.round(14 * scale)}px;">${headerHtml}</div><div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:stretch;">${mainHtml}</div></div>`;
  } else if (effectiveLayout === 'editorial' && editorialRightHtml) {
    shell = `<div style="width:100%;flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-start;gap:${Math.round(12 * scale)}px;">${headerHtml}<div style="flex:1;min-height:0;width:100%;display:grid;grid-template-columns:${gridTemplate};gap:${gap}px;align-items:stretch;"><div style="min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;">${mainHtml}</div><div style="min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;">${editorialRightHtml}</div></div></div>`;
  } else {
    const isEd = effectiveLayout === 'editorial';
    shell = `<div style="width:100%;flex:1;min-height:0;display:flex;flex-direction:column;align-items:${isEd ? 'flex-start' : 'center'};justify-content:center;gap:${Math.round(10 * scale)}px;">${headerHtml}<div style="width:100%;display:flex;flex-direction:column;align-items:${isEd ? 'stretch' : centerMainAlign};">${mainHtml}</div></div>`;
  }
  return className ? `<div class="cp-scene cp-scene-${className}" style="position:absolute;left:${sf.left}px;top:${sf.top}px;width:${sf.width}px;height:${sf.height}px;display:flex;flex-direction:column;justify-content:center;perspective:1300px;">${shell}</div>` : shell;
}

const CODE_TOKEN_RE = /(\/\/.*$|(?<=^|\s)#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(import|export|from|const|let|var|async|await|function|return|if|else|for|while|class|new|try|catch|throw|default|def|fn|pub|struct|impl|use|type|interface|match|case|switch|break|continue|true|false|null|undefined|npx|node)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)(?=\s*\()/gm;

export function highlightCodeLine(rawLine, theme, styleConfig) {
  const line = String(rawLine ?? '');
  if (!line) return '&nbsp;';
  const t = getTheme(theme);
  const sc = styleConfig ? resolveStyleConfig(styleConfig, t) : null;
  const isCrt = sc?.style === 'retro-crt';
  const styles = [null, 'color:#8B9AB5;font-style:italic;', `color:${isCrt ? t.success : t.accent2};`, `color:${isCrt ? t.accent2 || t.accent : t.accent};font-weight:800;`, `color:${sc?.style === 'swiss-editorial' ? '#93C5FD' : '#C084FC'};font-weight:700;`, `color:${isCrt ? '#7DD3FC' : '#60A5FA'};`];
  let out = '';
  let last = 0;
  for (const m of line.matchAll(CODE_TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out += escapeHtml(line.slice(last, idx));
    const gi = [1, 2, 3, 4, 5].find((i) => m[i]);
    out += gi ? `<span style="${styles[gi]}">${escapeHtml(m[0])}</span>` : escapeHtml(m[0]);
    last = idx + m[0].length;
  }
  return (last < line.length ? out + escapeHtml(line.slice(last)) : out) || '&nbsp;';
}

export function evalCameraRig({ keyframes, callouts, cursor, cameraZoom, lt = 0, duration = 3, u = 1, accent = '#3B82F6', styleConfig } = {}) {
  const rawList = Array.isArray(keyframes) && keyframes.length ? keyframes : null;
  if (!rawList && !cursor && !cameraZoom) return { active: false, zoom: 1, wrapStyle: '', overlayHtml: '' };
  const dur = Math.max(0.2, num(duration, 3));
  const t = clamp(num(lt, 0), 0, dur);
  const srcList = rawList || (Array.isArray(callouts) && callouts.length
    ? callouts.slice(0, 3).map((c) => ({ x: num(c?.x, 0.5), y: num(c?.y, 0.45), zoom: 1.85, click: true, label: c?.label || c?.text || '' }))
    : [{ x: 0.34, y: 0.36, zoom: 1.85, click: true }, { x: 0.68, y: 0.56, zoom: 2.0, click: true }]);
  const n = srcList.length;
  const stops = srcList.slice(0, 5).map((k, i) => ({
    time: clamp(num(k?.time, n === 1 ? dur * 0.35 : lerp(dur * 0.24, dur * 0.72, i / (n - 1))), 0.14, Math.max(0.2, dur - 0.32)),
    x: clamp(num(k?.x, 0.5), 0.04, 0.96),
    y: clamp(num(k?.y, 0.5), 0.04, 0.96),
    zoom: clamp(num(k?.zoom, cameraZoom === false ? 1 : 1.85), 1, 3.2),
    hold: clamp(num(k?.hold, Math.min(0.85, dur * 0.22)), 0.12, dur * 0.5),
    click: k?.click !== false,
    label: String(k?.label || '').trim(),
  })).sort((a, b) => a.time - b.time);

  let cx = 0.52; let cy = 0.86; let fx = 0.5; let fy = 0.5; let zoom = 1;
  let activeLabel = '';
  const moveDur = Math.min(0.45, dur * 0.18);
  for (let i = 0; i < stops.length; i += 1) {
    const cur = stops[i];
    const prev = i === 0 ? { x: 0.52, y: 0.86, zoom: 1, end: 0.08 } : { x: stops[i - 1].x, y: stops[i - 1].y, zoom: stops[i - 1].zoom, end: stops[i - 1].time + stops[i - 1].hold };
    const startMove = Math.max(i === 0 ? 0.06 : prev.end, cur.time - moveDur);
    const holdEnd = cur.time + cur.hold;
    if (t < startMove) {
      if (i === 0) break;
      continue;
    }
    if (t < cur.time) {
      const m = easeInOutCubic(clamp((t - startMove) / Math.max(0.05, cur.time - startMove), 0, 1));
      cx = lerp(prev.x, cur.x, m);
      cy = lerp(prev.y, cur.y, m);
      fx = lerp(i === 0 ? 0.5 : prev.x, cur.x, m);
      fy = lerp(i === 0 ? 0.5 : prev.y, cur.y, m);
      zoom = lerp(prev.zoom, cur.zoom, m);
      break;
    }
    if (t <= holdEnd || i === stops.length - 1) {
      cx = cur.x; cy = cur.y; fx = cur.x; fy = cur.y; zoom = cur.zoom;
      activeLabel = cur.label;
      if (i === stops.length - 1 && t > holdEnd) {
        const out = easeInOutCubic(clamp((t - holdEnd) / Math.min(0.45, Math.max(0.12, dur - holdEnd)), 0, 1));
        fx = lerp(cur.x, 0.5, out);
        fy = lerp(cur.y, 0.5, out);
        zoom = lerp(cur.zoom, 1, out);
        if (out > 0.35) activeLabel = '';
      }
      break;
    }
  }

  const txPct = clamp(50 - fx * 100 * zoom, (1 - zoom) * 100, 0);
  const tyPct = clamp(50 - fy * 100 * zoom, (1 - zoom) * 100, 0);
  const scale = num(u, 1);
  const invZ = 1 / Math.sqrt(Math.max(1, zoom));
  let clickSquish = 1;
  let ripples = '';
  for (const s of stops) {
    if (!s.click) continue;
    const dt = t - s.time;
    if (dt >= 0 && dt <= 0.6) {
      if (dt < 0.22) clickSquish = 1 - 0.18 * Math.sin((dt / 0.22) * Math.PI);
      const rp = easeOutCubic(clamp(dt / 0.55, 0, 1));
      const rSz = Math.round(lerp(10, 64, rp) * scale * invZ);
      ripples += `<span style="position:absolute;left:${(s.x * 100).toFixed(2)}%;top:${(s.y * 100).toFixed(2)}%;width:${rSz}px;height:${rSz}px;border-radius:50%;border:${Math.max(1.5, 2.5 * scale * invZ).toFixed(1)}px solid ${accent};background:${alphaColor(accent, (1 - rp) * 0.22)};transform:translate(-50%,-50%);opacity:${(1 - rp).toFixed(3)};pointer-events:none;z-index:7;"></span>`;
    }
  }
  const curOp = clamp(t / 0.15, 0, 1);
  const cSz = Math.round(28 * scale * invZ);
  const cScale = (clickSquish * invZ).toFixed(3);
  const font = styleConfig?.spec?.fontDisplay || "'Segoe UI',system-ui,sans-serif";
  const tip = activeLabel ? `<span style="position:absolute;left:${Math.round(cSz * 0.9)}px;top:${Math.round(cSz * 0.6)}px;padding:${Math.round(4 * scale * invZ)}px ${Math.round(10 * scale * invZ)}px;border-radius:999px;background:#0F172A;color:#F8FAFC;border:1.5px solid ${accent};font-family:${font};font-size:${Math.round(14 * scale * invZ)}px;font-weight:800;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,0.35);">${escapeHtml(activeLabel)}</span>` : '';
  const cursorHtml = `<div class="cp-camera-cursor" style="position:absolute;left:${(cx * 100).toFixed(2)}%;top:${(cy * 100).toFixed(2)}%;transform:translate(-18%,-14%) scale(${cScale});opacity:${curOp.toFixed(3)};pointer-events:none;z-index:8;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.45));"><svg width="${cSz}" height="${cSz}" viewBox="0 0 24 24"><path d="M4.5 2.5L19.5 11.2L12.6 13.4L10.2 20.5L4.5 2.5Z" fill="#0F172A" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/></svg>${tip}</div>`;
  return {
    active: true, zoom, focusX: fx, focusY: fy, cursorX: cx, cursorY: cy,
    wrapStyle: `position:relative;width:100%;height:100%;transform-origin:0 0;transform:translate(${txPct.toFixed(2)}%,${tyPct.toFixed(2)}%) scale(${zoom.toFixed(4)});`,
    overlayHtml: `${ripples}${cursorHtml}`,
  };
}
