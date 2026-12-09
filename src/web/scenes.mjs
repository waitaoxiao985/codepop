// Ultra-lively deterministic motion-graphics scene library for CodePop (12 scene types)
// Pure ESM module: returns deterministic HTML+SVG markup strings (works in Node & Browser)

import {
  clamp,
  lerp,
  remap,
  easeOutCubic,
  easeInOutCubic,
  spring,
  popScale,
  floatWave,
  wiggle,
  seededRandom,
} from './spring.mjs';
import { getTheme } from './themes.mjs';

export const SCENE_TYPES = [
  'hook-burst',
  'chat-clash',
  'terminal-pop',
  'vector-flow',
  'bento-cards',
  'before-after',
  'counter-surge',
  'media-stage',
  'kinetic-quote',
  'cta-finale',
  'code-diff',
  'timeline-steps',
];

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveAsset(rawPath, assets) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  if (assets && typeof assets === 'object') {
    if (typeof assets.get === 'function' && assets.has(rawPath)) {
      return assets.get(rawPath);
    }
    if (Object.prototype.hasOwnProperty.call(assets, rawPath)) {
      return assets[rawPath];
    }
  }
  if (/^(https?:|data:|blob:|\/)/i.test(rawPath)) return rawPath;
  const base =
    assets && typeof assets === 'object' && typeof assets.__baseUrl === 'string'
      ? assets.__baseUrl
      : '/assets/';
  const clean = rawPath.replace(/^\.?\//, '');
  if (base.endsWith('/assets/') && clean.startsWith('assets/')) {
    return `${base}${clean}`;
  }
  return `${base.replace(/\/+$/, '')}/${clean}`;
}

/**
 * Computes responsive safe-zone box respecting Douyin 9:16 UI bounds:
 * - Portrait 9:16: top >= 155px, right >= 104px, bottom leaves caption @ ~78% & clear bottom 14%
 * - Landscape 16:9 / Square 1:1: generous cinema margins with caption clearance at bottom
 */
export function getSafeFrame(width = 1080, height = 1920) {
  const isPortrait = height > width;
  const isSquare = Math.abs(width - height) < 40;
  const u = Math.min(width, height) / 1080;

  if (isPortrait) {
    const top = Math.round(166 * (height / 1920));
    const right = Math.round(104 * (width / 1080));
    const left = Math.round(52 * (width / 1080));
    const bottom = Math.round(496 * (height / 1920));
    return {
      isPortrait: true,
      isSquare: false,
      u,
      top,
      right,
      left,
      bottom,
      width: width - left - right,
      height: height - top - bottom,
      captionTop: Math.round(height * 0.775),
      captionLeft: Math.round(46 * (width / 1080)),
      captionRight: Math.round(104 * (width / 1080)),
    };
  }

  if (isSquare) {
    const top = Math.round(86 * u);
    const side = Math.round(64 * u);
    const bottom = Math.round(212 * u);
    return {
      isPortrait: false,
      isSquare: true,
      u,
      top,
      right: side,
      left: side,
      bottom,
      width: width - side * 2,
      height: height - top - bottom,
      captionTop: Math.round(height - 150 * u),
      captionLeft: side,
      captionRight: side,
    };
  }

  const top = Math.round(84 * u);
  const side = Math.round(96 * u);
  const bottom = Math.round(196 * u);
  return {
    isPortrait: false,
    isSquare: false,
    u,
    top,
    right: side,
    left: side,
    bottom,
    width: width - side * 2,
    height: height - top - bottom,
    captionTop: Math.round(height - 138 * u),
    captionLeft: Math.round(140 * u),
    captionRight: Math.round(140 * u),
  };
}

/**
 * Splits English + CJK headlines into punchy pop-in tokens while preserving
 * atomic words, numbers, slash commands, and inline emphasis markers.
 */
export function tokenizeKineticText(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const lines = raw.split(/\r?\n/);
  const tokens = [];

  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li].trim();
    if (!line) continue;
    const rawParts = line.split(/\s+/).filter(Boolean);
    for (const part of rawParts) {
      const hasCjk = /[\u3400-\u9FFF\uF900-\uFAFF]/.test(part);
      if (!hasCjk || part.length <= 5) {
        tokens.push({ text: part, lineBreak: false });
      } else {
        // Chunk mixed CJK + ASCII/number groups into lively 2-4 char beats
        const pieces =
          part.match(
            /[A-Za-z0-9_/+%#.-]+|[\u3400-\u9FFF\uF900-\uFAFF]{1,3}[，。！？、：；,.!?]?|[，。！？、：；,.!?]+|[^\s]/g
          ) || [part];
        for (const p of pieces) {
          tokens.push({ text: p, lineBreak: false });
        }
      }
    }
    if (li < lines.length - 1) {
      tokens.push({ text: '', lineBreak: true });
    }
  }
  return tokens;
}

function isHighlightToken(token) {
  if (!token) return false;
  return (
    /^\*\*.*\*\*$/.test(token) ||
    /^`.*`$/.test(token) ||
    /^\/[a-zA-Z0-9_-]+/.test(token) ||
    /\d+[%+xX倍秒分点]?/.test(token) ||
    /^(0%|AI|CDP|60fps|100%|OK|PRO|FREE|NEW)$/i.test(token)
  );
}

function stripEmphasis(token) {
  return token.replace(/^\*\*(.*)\*\*$/, '$1').replace(/^`(.*)`$/, '$1');
}

function alphaColor(hex, alpha) {
  if (typeof hex !== 'string') return `rgba(255,255,255,${alpha})`;
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return hex;
}

const SVG_ICONS = {
  sparkle:
    '<path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" fill="currentColor"/>',
  bolt:
    '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/>',
  zap:
    '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/>',
  flame:
    '<path d="M12.5 2.5c.8 3-1.2 4.8-2.3 6.2-1.4 1.8-1.7 3.8-.5 5.4.6.8 1.5 1.4 2.5 1.4 1.8 0 3.3-1.5 3.3-3.4 0-1.2-.5-2.3-1.1-3.1 2.6 1.3 4.6 4.1 4.6 7.3 0 3.7-3.1 6.7-7 6.7s-7-3-7-6.7c0-4.1 2.7-7.7 7.5-13.8z" fill="currentColor"/>',
  terminal:
    '<rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 10l3 2.5L7 15m5 0h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  code:
    '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  file:
    '<path d="M6 3h8l5 5v13H6V3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 13h6M9 17h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  folder:
    '<path d="M3 6a2 2 0 012-2h5l2 2h7a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  link:
    '<path d="M10 13a5 5 0 007.1 0l2.8-2.8a5 5 0 00-7.1-7.1L11.2 4.7M14 11a5 5 0 00-7.1 0L4.1 13.8a5 5 0 007.1 7.1l1.6-1.6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  shield:
    '<path d="M12 2l8 3.5v6.2c0 5-3.4 9.1-8 10.3-4.6-1.2-8-5.3-8-10.3V5.5L12 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12.2l2 2.2 4.4-4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  check:
    '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  x:
    '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  warning:
    '<path d="M12 3L2.5 20h19L12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v5M12 17.5h.01" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  alarm:
    '<circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9v4l2.5 2M5 3.5L2.5 6M19 3.5L21.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  clock:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3.5 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  brain:
    '<path d="M9.5 4a3.5 3.5 0 00-3.3 4.6A3.5 3.5 0 005 15a3.5 3.5 0 004.5 4.9V4zm5 0a3.5 3.5 0 013.3 4.6A3.5 3.5 0 0119 15a3.5 3.5 0 01-4.5 4.9V4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  bot:
    '<rect x="4" y="7" width="16" height="12" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v4M9 13h.01M15 13h.01M9 16.5h6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  cpu:
    '<rect x="6" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  rocket:
    '<path d="M14 4c3.5-.5 6 0 6 0s.5 2.5 0 6c-.7 4.2-4.2 7.3-7 8.5l-4.5-4.5C9.7 11.2 12.8 7.7 14 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="15" cy="9" r="1.4" fill="currentColor"/><path d="M8.5 14L5 15.5l1.5 3.5L10 17.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  star:
    '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9L12 2.5z" fill="currentColor"/>',
  layers:
    '<path d="M12 3L2 8.5 12 14l10-5.5L12 3zM2 13.5L12 19l10-5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  database:
    '<ellipse cx="12" cy="6" rx="8" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" fill="none" stroke="currentColor" stroke-width="2"/>',
  sync:
    '<path d="M4 11a8 8 0 0113.7-5.3L20 8M20 13a8 8 0 01-13.7 5.3L4 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 4v4h-4M4 20v-4h4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  coffee:
    '<path d="M4 9h12v5a5 5 0 01-5 5H9a5 5 0 01-5-5V9zM16 10h2a2.5 2.5 0 010 5h-2M7 5c0-1 1-1.5 1-2.5M11 5c0-1 1-1.5 1-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  github:
    '<path d="M12 2a10 10 0 00-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03a9.6 9.6 0 015 0c1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0012 2z" fill="currentColor"/>',
  music:
    '<path d="M9 18V6l11-2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="17.5" cy="16" r="2.5" fill="currentColor"/>',
  video:
    '<rect x="3" y="6" width="13" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 10l5-3v10l-5-3v-4z" fill="currentColor"/>',
};

function renderIcon(icon, color = 'currentColor', size = 28) {
  if (!icon) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle;color:${color};flex-shrink:0;">${SVG_ICONS.sparkle}</svg>`;
  }
  const key = String(icon).trim().toLowerCase();
  if (SVG_ICONS[key]) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle;color:${color};flex-shrink:0;">${SVG_ICONS[key]}</svg>`;
  }
  // Emoji or custom badge glyph
  return `<span style="display:inline-flex;align-items:center;justify-content:center;font-size:${Math.round(size * 0.92)}px;line-height:1;flex-shrink:0;">${escapeHtml(icon)}</span>`;
}

function renderSvgIconPaths(icon, cx, cy, size, color) {
  const key = String(icon || 'sparkle').trim().toLowerCase();
  if (SVG_ICONS[key]) {
    const scale = size / 24;
    return `<g transform="translate(${(cx - size / 2).toFixed(1)}, ${(cy - size / 2).toFixed(1)}) scale(${scale.toFixed(3)})" style="color:${color}">${SVG_ICONS[key]}</g>`;
  }
  return `<text x="${cx.toFixed(1)}" y="${(cy + size * 0.34).toFixed(1)}" text-anchor="middle" font-size="${Math.round(size * 0.9)}" fill="${color}">${escapeHtml(icon)}</text>`;
}

function renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent, align = 'center' }) {
  const u = safe.u;
  const parts = [];
  const accentCol = accent || theme.accent;

  if (badge) {
    const p = popScale(lt, 0.02);
    const wig = wiggle(lt, 2.2, 4.5, 0.2) * (lt < 0.7 ? 1 : 0.25);
    const pulse = 1 + beat * 0.045;
    parts.push(`
      <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;border-radius:999px;background:${alphaColor(accentCol, theme.isLight ? 0.14 : 0.22)};border:2px solid ${alphaColor(accentCol, 0.75)};color:${theme.isLight ? accentCol : theme.text};font-size:${Math.round(24 * u)}px;font-weight:800;letter-spacing:0.04em;box-shadow:0 8px 26px ${alphaColor(accentCol, 0.32)};transform:scale(${(p * pulse).toFixed(3)}) rotate(${wig.toFixed(2)}deg);opacity:${clamp(p * 1.4).toFixed(3)};">
        <span style="width:${Math.round(11 * u)}px;height:${Math.round(11 * u)}px;border-radius:50%;background:${accentCol};box-shadow:0 0 ${Math.round((10 + beat * 12) * u)}px ${accentCol};"></span>
        <span>${escapeHtml(badge)}</span>
      </div>
    `);
  }

  if (title) {
    const p = spring(lt, { stiffness: 260, damping: 17, delay: 0.08 });
    const y = lerp(26 * u, 0, p) + floatWave(lt, 2.5 * u, 0.7, 0.4);
    parts.push(`
      <div style="font-size:${Math.round((safe.isPortrait ? 52 : 48) * u)}px;font-weight:900;line-height:1.15;color:${theme.text};letter-spacing:-0.02em;text-shadow:0 8px 28px ${theme.shadow};transform:translate3d(0,${y.toFixed(1)}px,0) scale(${lerp(0.92, 1, p).toFixed(3)});opacity:${clamp(p * 1.35).toFixed(3)};">
        ${escapeHtml(title)}
      </div>
    `);
  }

  if (sub) {
    const p = spring(lt, { stiffness: 220, damping: 18, delay: 0.18 });
    parts.push(`
      <div style="font-size:${Math.round((safe.isPortrait ? 27 : 25) * u)}px;font-weight:600;line-height:1.35;color:${theme.muted};max-width:92%;transform:translate3d(0,${lerp(18 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.3).toFixed(3)};">
        ${escapeHtml(sub)}
      </div>
    `);
  }

  if (!parts.length) return '';
  return `
    <div style="display:flex;flex-direction:column;align-items:${align === 'left' ? 'flex-start' : 'center'};text-align:${align};gap:${Math.round(14 * u)}px;margin-bottom:${Math.round((safe.isPortrait ? 26 : 20) * u)}px;width:100%;">
      ${parts.join('')}
    </div>
  `;
}

function renderSparkleStar(x, y, size, color, t, seed) {
  const pulse = 0.55 + 0.45 * Math.sin(t * 5.2 + seed * 6.28);
  const rot = (t * 36 + seed * 180) % 360;
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" style="position:absolute;left:${x}%;top:${y}%;transform:translate(-50%,-50%) scale(${pulse.toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${(0.45 + pulse * 0.55).toFixed(3)};pointer-events:none;filter:drop-shadow(0 0 8px ${color});">
      <path d="M12 1l2.8 8.2L23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8L12 1z" fill="${color}"/>
    </svg>
  `;
}

// ---------------------------------------------------------------------------
// 1. HOOK-BURST: Kinetic headline pop + shockwave rings + stickers + hero card
// ---------------------------------------------------------------------------
function renderHookBurst(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;
  const isDanger = props.mood === 'alarm' || props.mood === 'danger' || props.alert === true;
  const primaryAccent = props.accent || (isDanger ? theme.danger : theme.accent);
  const badge = props.badge || props.pill || props.eyebrow || props.tag || '';
  const headline = props.headline || props.title || props.text || scene.caption || 'CodePop!';
  const sub = props.sub || props.subtitle || props.subheadline || props.desc || '';
  const imageUrl = resolveAsset(props.image || props.src || '', assets);
  const stickers = Array.isArray(props.stickers)
    ? props.stickers
    : Array.isArray(props.icons)
      ? props.icons
      : Array.isArray(props.tags)
        ? props.tags
        : Array.isArray(props.chips)
          ? props.chips
          : ['⚡', '🔥', '💥', '✨'];

  // Radial shockwave rings expanding continuously & on entry
  const rings = [0, 0.35, 0.72].map((phase, idx) => {
    const cycle = (lt * 0.72 + phase) % 1;
    const r = lerp(120 * u, (safe.isPortrait ? 560 : 640) * u, easeOutCubic(cycle));
    const opacity = (1 - cycle) * (idx === 0 ? 0.52 : 0.34) * (0.78 + beat * 0.35);
    const col = idx % 2 === 0 ? primaryAccent : theme.accent2;
    return `<circle cx="50%" cy="46%" r="${r.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${(4.5 - cycle * 3).toFixed(2)}" opacity="${opacity.toFixed(3)}" />`;
  });

  // Subtle rotating burst rays behind hero
  const rayRot = (lt * 12) % 360;
  const rays = Array.from({ length: 12 }, (_, i) => {
    const ang = i * 30;
    return `<rect x="49.7%" y="6%" width="0.6%" height="40%" fill="${alphaColor(primaryAccent, 0.11)}" transform="rotate(${ang} 500 500)"/>`;
  }).join('');

  // Kinetic headline word/chunk pop-in
  const tokens = tokenizeKineticText(headline);
  const baseFont = safe.isPortrait
    ? imageUrl
      ? 68 * u
      : tokens.length > 10
        ? 72 * u
        : 84 * u
    : imageUrl
      ? 64 * u
      : 78 * u;

  let wordIdx = 0;
  const wordsHtml = tokens
    .map((tok) => {
      if (tok.lineBreak) return '<div style="flex-basis:100%;height:0;"></div>';
      const idx = wordIdx;
      wordIdx += 1;
      const delay = 0.08 + idx * 0.075;
      const sc = popScale(lt, delay);
      const rotBase = (idx % 2 === 0 ? -2.8 : 2.8) * (1 - clamp((lt - delay) * 2.5));
      const floatY = floatWave(lt, 3.8 * u, 1.15, idx * 0.65);
      const isHi = isHighlightToken(tok.text);
      const cleanWord = stripEmphasis(tok.text);
      const hiStyle = isHi
        ? `background:linear-gradient(135deg, ${primaryAccent}, ${theme.accent2});color:${theme.isLight ? '#FFFFFF' : '#0B0B14'};padding:${Math.round(4 * u)}px ${Math.round(18 * u)}px;border-radius:${Math.round(18 * u)}px;box-shadow:0 10px 30px ${alphaColor(primaryAccent, 0.42)};`
        : `color:${theme.text};text-shadow:0 10px 30px ${theme.shadow};`;
      const beatPop = isHi ? 1 + beat * 0.055 : 1;
      return `<span style="display:inline-block;${hiStyle}transform:translate3d(0,${floatY.toFixed(1)}px,0) scale(${(sc * beatPop).toFixed(3)}) rotate(${rotBase.toFixed(2)}deg);opacity:${clamp(sc * 1.5).toFixed(3)};will-change:transform;">${escapeHtml(cleanWord)}</span>`;
    })
    .join('');

  // Animated underline swoosh
  const swooshP = easeOutCubic(remap(lt, 0.25, 0.85));
  const swooshLen = 420;

  // Pill alert / hype badge with energetic vibration
  const pillP = popScale(lt, 0.01);
  const pillWig = wiggle(lt, isDanger ? 4.2 : 2.4, isDanger ? 7.5 : 4.2);
  const badgeHtml = badge
    ? `<div style="display:inline-flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${Math.round(13 * u)}px ${Math.round(28 * u)}px;border-radius:999px;background:linear-gradient(135deg,${alphaColor(primaryAccent, 0.94)},${alphaColor(isDanger ? '#FF8A3D' : theme.accent2, 0.92)});color:#0B0D14;font-size:${Math.round(27 * u)}px;font-weight:900;letter-spacing:0.05em;box-shadow:0 12px 36px ${alphaColor(primaryAccent, 0.48)};transform:scale(${(pillP * (1 + beat * 0.06)).toFixed(3)}) rotate(${pillWig.toFixed(2)}deg);opacity:${clamp(pillP * 1.5).toFixed(3)};">
        ${renderIcon(isDanger ? 'alarm' : 'bolt', '#0B0D14', Math.round(26 * u))}
        <span>${escapeHtml(badge)}</span>
      </div>`
    : '';

  // Optional Hero Image Card with Ken Burns zoom + 3D tilt
  let heroImgHtml = '';
  if (imageUrl) {
    const imgP = spring(lt, { stiffness: 220, damping: 16, delay: 0.26 });
    const kb = lerp(1.02, 1.11, clamp(lt / Math.max(duration, 0.5)));
    const imgBob = floatWave(lt, 7 * u, 0.95, 1.1);
    const tilt = floatWave(lt, 1.8, 0.65, 0.3);
    const crop = props.crop || 'full';
    const imgStyle =
      crop === 'left'
        ? `position:absolute;top:0;left:0;width:200%;height:100%;max-width:none;object-fit:cover;object-position:left center;transform:scale(${kb.toFixed(4)});transform-origin:25% 50%;`
        : crop === 'right'
          ? `position:absolute;top:0;left:-100%;width:200%;height:100%;max-width:none;object-fit:cover;object-position:right center;transform:scale(${kb.toFixed(4)});transform-origin:75% 50%;`
          : `position:relative;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});`;

    heroImgHtml = `
      <div style="position:relative;width:${safe.isPortrait ? '92%' : '46%'};height:${Math.round((safe.isPortrait ? 430 : 450) * u)}px;border-radius:${Math.round(28 * u)}px;overflow:hidden;border:3px solid ${alphaColor(primaryAccent, 0.72)};box-shadow:0 26px 64px ${theme.shadow}, 0 0 42px ${alphaColor(primaryAccent, 0.3)};transform:translate3d(0,${(lerp(50 * u, 0, imgP) + imgBob).toFixed(1)}px,0) scale(${lerp(0.86, 1, imgP).toFixed(3)}) rotate(${tilt.toFixed(2)}deg);opacity:${clamp(imgP * 1.4).toFixed(3)};background:${theme.codeBg};flex-shrink:0;">
        <img src="${escapeHtml(imageUrl)}" alt="" style="${imgStyle}" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, transparent 58%, ${alphaColor(theme.bg, 0.45)} 100%);pointer-events:none;"></div>
      </div>
    `;
  }

  // Subtitle pill
  const subP = spring(lt, { stiffness: 210, damping: 17, delay: 0.38 });
  const subHtml = sub
    ? `<div style="padding:${Math.round(16 * u)}px ${Math.round(28 * u)}px;border-radius:${Math.round(20 * u)}px;background:${theme.surface};border:1.5px solid ${theme.border};backdrop-filter:blur(10px);font-size:${Math.round((safe.isPortrait ? 30 : 28) * u)}px;font-weight:700;color:${theme.text};line-height:1.4;max-width:94%;box-shadow:0 16px 36px ${theme.shadow};transform:translate3d(0,${(lerp(28 * u, 0, subP) + floatWave(lt, 3 * u, 0.85, 2.2)).toFixed(1)}px,0) scale(${lerp(0.92, 1, subP).toFixed(3)});opacity:${clamp(subP * 1.4).toFixed(3)};">
        ${escapeHtml(sub)}
      </div>`
    : '';

  // Floating animated sticker badges safely in top/bottom outer margins
  const positions = safe.isPortrait
    ? [
        { x: 10, y: 6 },
        { x: 90, y: 6 },
        { x: 10, y: 90 },
        { x: 90, y: 90 },
        { x: 50, y: 4 },
        { x: 50, y: 95 },
      ]
    : [
        { x: 6, y: 8 },
        { x: 94, y: 8 },
        { x: 6, y: 90 },
        { x: 94, y: 90 },
        { x: 50, y: 5 },
        { x: 50, y: 95 },
      ];

  const stickerHtml = stickers
    .slice(0, 6)
    .map((item, i) => {
      const pos = positions[i % positions.length];
      const sc = popScale(lt, 0.16 + i * 0.09);
      const bobY = floatWave(lt, 11 * u, 1.1 + i * 0.14, i * 1.4);
      const bobX = floatWave(lt, 5 * u, 0.75, i * 2.1);
      const rot = wiggle(lt, 9, 1.3 + i * 0.2, i * 0.9);
      const label = typeof item === 'object' ? item.label || item.text || item.icon : String(item);
      const isShort = [...label].length <= 3;
      const chipBg =
        i % 3 === 0 ? primaryAccent : i % 3 === 1 ? theme.accent2 : theme.accent3;
      return `
        <div style="position:absolute;left:${pos.x}%;top:${pos.y}%;transform:translate(-50%,-50%) translate3d(${bobX.toFixed(1)}px,${bobY.toFixed(1)}px,0) scale(${(sc * (1 + beat * 0.07)).toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${clamp(sc * 1.4).toFixed(3)};padding:${isShort ? Math.round(12 * u) : Math.round(10 * u)}px ${isShort ? Math.round(16 * u) : Math.round(20 * u)}px;border-radius:${isShort ? Math.round(22 * u) : 999}px;background:${theme.surfaceStrong};border:2px solid ${alphaColor(chipBg, 0.78)};color:${theme.text};font-size:${Math.round((isShort ? 34 : 23) * u)}px;font-weight:800;box-shadow:0 12px 28px ${theme.shadow}, 0 0 22px ${alphaColor(chipBg, 0.28)};white-space:nowrap;pointer-events:none;z-index:3;">
          ${SVG_ICONS[label.toLowerCase()] ? renderIcon(label, chipBg, Math.round(30 * u)) : escapeHtml(label)}
        </div>
      `;
    })
    .join('');

  const contentLayout =
    imageUrl && !safe.isPortrait
      ? 'flex-direction:row;align-items:center;justify-content:space-between;gap:48px;'
      : 'flex-direction:column;align-items:center;justify-content:center;gap:28px;';

  return `
    <div class="cp-scene cp-scene-hook-burst" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;align-items:center;justify-content:center;overflow:visible;">
      <svg viewBox="0 0 1000 1000" style="position:absolute;inset:-14%;width:128%;height:128%;pointer-events:none;overflow:visible;z-index:0;">
        <g style="transform-origin:500px 500px;transform:rotate(${rayRot.toFixed(2)}deg);">${rays}</g>
        ${rings.join('')}
      </svg>
      ${stickerHtml}
      <div style="position:relative;z-index:2;width:100%;height:100%;display:flex;${contentLayout}">
        <div style="display:flex;flex-direction:column;justify-content:center;align-items:${imageUrl && !safe.isPortrait ? 'flex-start' : 'center'};text-align:${imageUrl && !safe.isPortrait ? 'left' : 'center'};gap:${Math.round(26 * u)}px;flex:1;max-width:100%;">
          ${badgeHtml}
          <div style="display:flex;flex-wrap:wrap;justify-content:${imageUrl && !safe.isPortrait ? 'flex-start' : 'center'};align-items:center;gap:${Math.round(12 * u)}px ${Math.round(14 * u)}px;font-size:${Math.round(baseFont)}px;font-weight:950;line-height:1.18;letter-spacing:-0.02em;max-width:100%;">
            ${wordsHtml}
          </div>
          <svg width="${Math.round(380 * u)}" height="${Math.round(26 * u)}" viewBox="0 0 420 28" style="overflow:visible;margin-top:${Math.round(-12 * u)}px;">
            <path d="M 10 20 Q 190 2 410 15" fill="none" stroke="url(#hb-grad)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${swooshLen}" stroke-dashoffset="${(swooshLen * (1 - swooshP)).toFixed(1)}" />
            <defs>
              <linearGradient id="hb-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="${primaryAccent}"/>
                <stop offset="55%" stop-color="${theme.accent2}"/>
                <stop offset="100%" stop-color="${theme.accent3}"/>
              </linearGradient>
            </defs>
          </svg>
          ${subHtml}
        </div>
        ${heroImgHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 2. CHAT-CLASH: Q-bouncy chat bubbles + ??? reactions + tumbling pills + chaos
// ---------------------------------------------------------------------------
function renderChatClash(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const title = props.title || props.headline || props.header || '';
  const badge = props.badge || props.pill || '';
  const rawMessages =
    props.messages ||
    props.bubbles ||
    props.chats || [
      { side: 'right', sender: 'Dev', text: '继续修刚才那个登录 Bug 吧！' },
      { side: 'left', sender: 'New AI', text: '请问这个项目是做什么的？🤔', mood: 'confused' },
      { side: 'right', sender: 'Dev', text: '？？？刚聊了 2 小时全忘了？！', mood: 'angry' },
    ];
  const reactions = Array.isArray(props.reactions) ? props.reactions : ['???', '😵‍💫', '💢', '❓'];
  const files = Array.isArray(props.files)
    ? props.files
    : Array.isArray(props.tags)
      ? props.tags
      : Array.isArray(props.pills)
        ? props.pills
        : ['CONTEXT.md ?', 'BUG_FIX ?', 'ARCHITECTURE ?'];

  const counterRaw = props.counter || props.chaos || { label: '失忆指数', value: 99, suffix: '%' };
  const counterLabel =
    typeof counterRaw === 'object' ? counterRaw.label || 'CHAOS' : 'CHAOS';
  const counterTarget =
    typeof counterRaw === 'object' ? Number(counterRaw.value ?? 99) : Number(counterRaw) || 99;
  const counterSuffix = typeof counterRaw === 'object' ? counterRaw.suffix || '' : '';
  const counterVal = Math.round(lerp(0, counterTarget, easeOutCubic(clamp(lt / Math.max(duration * 0.72, 0.5)))));
  const counterJitter = wiggle(lt, 3.8, 9.2);

  // Chat container 3D gentle sway
  const winP = spring(lt, { stiffness: 220, damping: 16, delay: 0.04 });
  const swayY = floatWave(lt, 5 * u, 0.8, 0.5);
  const tiltY = floatWave(lt, 2.2, 0.55, 0.2);

  const msgSpan = Math.max(0.42, (duration * 0.68) / Math.max(rawMessages.length, 1));
  const messagesHtml = rawMessages
    .map((m, idx) => {
      const sideRaw = String(m.side || m.role || (idx % 2 === 0 ? 'right' : 'left')).toLowerCase();
      const isRight = sideRaw === 'right' || sideRaw === 'user' || sideRaw === 'me' || sideRaw === 'dev';
      const delay = 0.14 + idx * msgSpan;
      const p = spring(lt, { stiffness: 310, damping: 13, delay });
      const visible = lt >= delay - 0.24;
      const isTyping = lt >= delay - 0.24 && lt < delay;

      if (!visible) return '';

      if (isTyping) {
        const dotBounce = (d) => floatWave(lt * 2.5, 6 * u, 2.2, d * 1.1);
        return `
          <div style="display:flex;justify-content:${isRight ? 'flex-end' : 'flex-start'};width:100%;">
            <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(16 * u)}px ${Math.round(24 * u)}px;border-radius:${Math.round(24 * u)}px;background:${alphaColor(theme.muted, 0.18)};border:1.5px solid ${theme.border};">
              ${[0, 1, 2]
                .map(
                  (d) =>
                    `<span style="width:${Math.round(11 * u)}px;height:${Math.round(11 * u)}px;border-radius:50%;background:${isRight ? theme.accent : theme.accent2};transform:translateY(${dotBounce(d).toFixed(1)}px);"></span>`
                )
                .join('')}
            </div>
          </div>
        `;
      }

      // Elastic squash & stretch on bubble entry!
      const dt = lt - delay;
      const squashEnv = Math.exp(-dt * 8.5);
      const scaleX = p * (1 + Math.sin(dt * 24) * 0.12 * squashEnv);
      const scaleY = p * (1 - Math.sin(dt * 24) * 0.1 * squashEnv);
      const bob = floatWave(lt, 3.2 * u, 1.05, idx * 1.2);
      const isDangerMsg = m.mood === 'angry' || m.mood === 'error' || m.mood === 'panic';
      const isConfused = m.mood === 'confused' || m.mood === 'amnesia';
      const bubbleBg = isDangerMsg
        ? `linear-gradient(135deg, ${theme.danger}, #FF7A59)`
        : isRight
          ? `linear-gradient(135deg, ${m.accent || theme.accent}, ${theme.accent2})`
          : theme.surfaceStrong;
      const bubbleText = isRight || isDangerMsg ? (theme.isLight ? '#FFFFFF' : '#0B0B14') : theme.text;
      const borderCol = isConfused ? theme.danger : isRight ? alphaColor(theme.accent, 0.8) : theme.border;
      const sender = m.sender || m.name || (isRight ? 'You' : 'AI');
      const avatar = m.avatar || (isRight ? '🧑‍💻' : '🤖');

      return `
        <div style="display:flex;flex-direction:${isRight ? 'row-reverse' : 'row'};align-items:flex-end;gap:${Math.round(14 * u)}px;width:100%;transform:translate3d(0,${bob.toFixed(1)}px,0);">
          <div style="width:${Math.round(58 * u)}px;height:${Math.round(58 * u)}px;border-radius:50%;background:${alphaColor(isRight ? theme.accent : theme.accent2, 0.22)};border:2px solid ${isRight ? theme.accent : theme.accent2};display:flex;align-items:center;justify-content:center;font-size:${Math.round(30 * u)}px;flex-shrink:0;transform:scale(${clamp(p, 0, 1.25).toFixed(3)});">
            ${escapeHtml(avatar)}
          </div>
          <div style="max-width:78%;display:flex;flex-direction:column;align-items:${isRight ? 'flex-end' : 'flex-start'};gap:${Math.round(6 * u)}px;transform-origin:${isRight ? 'bottom right' : 'bottom left'};transform:scale(${scaleX.toFixed(3)},${scaleY.toFixed(3)});opacity:${clamp(p * 1.5).toFixed(3)};">
            <span style="font-size:${Math.round(20 * u)}px;font-weight:700;color:${theme.muted};padding:0 ${Math.round(8 * u)}px;">${escapeHtml(sender)}</span>
            <div style="padding:${Math.round(18 * u)}px ${Math.round(24 * u)}px;border-radius:${Math.round(26 * u)}px;${isRight ? `border-bottom-right-radius:${Math.round(6 * u)}px;` : `border-bottom-left-radius:${Math.round(6 * u)}px;`}background:${bubbleBg};color:${bubbleText};border:2px solid ${borderCol};font-size:${Math.round((safe.isPortrait ? 30 : 27) * u)}px;font-weight:800;line-height:1.38;box-shadow:0 14px 32px ${theme.shadow};">
              ${escapeHtml(m.text || '')}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  // Bouncing ??? / reaction badges safely outside the chat card & bubbles
  const reactSlots = safe.isPortrait
    ? [
        { x: 10, y: 6 },
        { x: 90, y: 6 },
        { x: 9, y: 93 },
        { x: 91, y: 93 },
      ]
    : [
        { x: 7, y: 12 },
        { x: 93, y: 12 },
        { x: 7, y: 86 },
        { x: 93, y: 86 },
      ];
  const reactionsHtml = reactions
    .slice(0, 4)
    .map((r, i) => {
      const slot = reactSlots[i % reactSlots.length];
      const sc = popScale(lt, 0.45 + i * 0.22);
      const bob = floatWave(lt, 8 * u, 1.5 + i * 0.2, i * 1.5);
      const rot = wiggle(lt, 12, 3.0, i * 0.8);
      const col = i % 2 === 0 ? theme.danger : theme.accent2;
      return `
        <div style="position:absolute;left:${slot.x}%;top:${slot.y}%;transform:translate(-50%,-50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${(sc * (1 + beat * 0.08)).toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${clamp(sc * 1.4).toFixed(3)};padding:${Math.round(8 * u)}px ${Math.round(16 * u)}px;border-radius:${Math.round(18 * u)}px;background:${col};color:#0B0D14;font-size:${Math.round(28 * u)}px;font-weight:950;box-shadow:0 12px 28px ${alphaColor(col, 0.45)};pointer-events:none;z-index:5;">
          ${escapeHtml(r)}
        </div>
      `;
    })
    .join('');

  // Tumbling lost file/tag pills along bottom
  const filesHtml = files
    .slice(0, 5)
    .map((f, i) => {
      const sc = popScale(lt, 0.55 + i * 0.12);
      const tumble = wiggle(lt, 6, 1.3 + i * 0.18, i * 1.7) + (i % 2 === 0 ? -4 : 4);
      const bob = floatWave(lt, 6 * u, 1.15, i * 1.1);
      const label = typeof f === 'object' ? f.label || f.name || f.text : String(f);
      return `
        <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(9 * u)}px ${Math.round(16 * u)}px;border-radius:999px;background:${alphaColor(theme.danger, 0.16)};border:1.5px dashed ${alphaColor(theme.danger, 0.72)};color:${theme.text};font-family:'Cascadia Mono','Consolas',monospace;font-size:${Math.round(20 * u)}px;font-weight:700;transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${sc.toFixed(3)}) rotate(${tumble.toFixed(1)}deg);opacity:${clamp(sc * 1.4).toFixed(3)};">
          ${renderIcon('file', theme.danger, Math.round(18 * u))}
          <span>${escapeHtml(label)}</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="cp-scene cp-scene-chat-clash" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1200px;">
      ${renderTopHeader({ badge, title, sub: props.sub || props.subtitle || '', lt, beat, theme, safe, accent: theme.danger })}
      ${reactionsHtml}
      <div style="position:relative;width:${safe.isPortrait ? '100%' : '80%'};flex:1;max-height:${Math.round((safe.isPortrait ? 730 : 495) * u)}px;border-radius:${Math.round(30 * u)}px;background:${theme.surface};border:2px solid ${theme.border};box-shadow:0 28px 70px ${theme.shadow};backdrop-filter:blur(14px);display:flex;flex-direction:column;overflow:hidden;transform:translate3d(0,${(lerp(42 * u, 0, winP) + swayY).toFixed(1)}px,0) rotateY(${tiltY.toFixed(2)}deg) scale(${lerp(0.92, 1, winP).toFixed(3)});opacity:${clamp(winP * 1.4).toFixed(3)};">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:${Math.round(16 * u)}px ${Math.round(24 * u)}px;border-bottom:1.5px solid ${theme.border};background:${alphaColor(theme.bgAlt, 0.72)};">
          <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;">
            <span style="width:${Math.round(13 * u)}px;height:${Math.round(13 * u)}px;border-radius:50%;background:${theme.danger};box-shadow:0 0 12px ${theme.danger};"></span>
            <span style="font-size:${Math.round(24 * u)}px;font-weight:800;color:${theme.text};">${escapeHtml(props.chatTitle || 'New AI Session')}</span>
          </div>
          <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(7 * u)}px ${Math.round(16 * u)}px;border-radius:999px;background:${alphaColor(theme.danger, 0.22)};border:1.5px solid ${theme.danger};color:${theme.danger};font-size:${Math.round(22 * u)}px;font-weight:900;font-variant-numeric:tabular-nums;transform:rotate(${counterJitter.toFixed(1)}deg) scale(${(1 + beat * 0.06).toFixed(3)});">
            <span>${escapeHtml(counterLabel)}</span>
            <span>${counterVal}${escapeHtml(counterSuffix)}</span>
          </div>
        </div>
        <div style="flex:1;padding:${Math.round(22 * u)}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(20 * u)}px;">
          ${messagesHtml}
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(10 * u)}px;margin-top:${Math.round(20 * u)}px;max-width:${safe.isPortrait ? '74%' : '82%'};">
        ${filesHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 3. TERMINAL-POP: 3D glossy terminal typing command + streaming lines + success
// ---------------------------------------------------------------------------
function renderTerminalPop(ctx) {
  const { scene, lt, duration, progress, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const title = props.title || props.headline || '';
  const badge = props.badge || '';
  const winTitle = props.windowTitle || props.header || 'zsh — codepop';
  const prompt = props.prompt || '$';
  const command = String(props.command || props.cmd || '/continue');
  const lines = Array.isArray(props.lines)
    ? props.lines
    : Array.isArray(props.output)
      ? props.output
      : ['✓ Loaded AGENTS.md & CONTEXT.md', '✓ Restored 5 active tasks', '⚡ Ready in 0.4s'];
  const successRaw = props.success || props.result || props.status || '上下文瞬间满血复活！';
  const successText = typeof successRaw === 'object' ? successRaw.text || successRaw.label : String(successRaw);

  // 3D glossy entry tilt settling into continuous subtle floating sway
  const enterP = spring(lt, { stiffness: 210, damping: 16, delay: 0.04 });
  const rotX = lerp(16, 0, enterP) + floatWave(lt, 2.2, 0.55, 0.2);
  const rotY = lerp(-14, 0, enterP) + floatWave(lt, 3.0, 0.45, 1.0);
  const bobY = floatWave(lt, 6 * u, 0.85, 0.4);

  // Typewriter command phase: 0.14s -> 34% of duration
  const typeStart = 0.15;
  const typeEnd = Math.max(0.75, Math.min(duration * 0.34, 1.55));
  const typeT = clamp((lt - typeStart) / Math.max(typeEnd - typeStart, 0.2));
  const charCount = Math.floor(command.length * typeT);
  const typedCmd = command.slice(0, charCount);
  const cursorVisible = Math.floor(lt * 5.2) % 2 === 0 || typeT < 1;

  // Streaming output lines after command finishes
  const streamStart = typeEnd + 0.14;
  const streamEnd = Math.max(streamStart + 0.5, duration * 0.66);
  const lineStep = (streamEnd - streamStart) / Math.max(lines.length, 1);

  const linesHtml = lines
    .map((line, i) => {
      const lineDelay = streamStart + i * lineStep;
      const p = spring(lt, { stiffness: 280, damping: 17, delay: lineDelay });
      if (lt < lineDelay) return '';
      const rawText = typeof line === 'object' ? line.text || line.label || '' : String(line);
      const customColor = typeof line === 'object' ? line.color : '';
      const lineType = typeof line === 'object' ? line.type : '';
      let color = customColor || '#E2E8F0';
      if (!customColor) {
        if (lineType === 'success' || /^[✓✔✅]/.test(rawText)) color = theme.success;
        else if (lineType === 'warn' || /^[⚡★▶→]/.test(rawText)) color = theme.accent2;
        else if (lineType === 'accent' || /^\[/.test(rawText)) color = theme.accent;
        else if (lineType === 'error' || /^[✕✖❌]/.test(rawText)) color = theme.danger;
        else if (i % 3 === 1) color = theme.accent2;
        else if (i % 3 === 2) color = theme.accent3;
      }
      const x = lerp(-36 * u, 0, p);
      return `
        <div style="display:flex;align-items:flex-start;gap:${Math.round(12 * u)}px;font-family:'Cascadia Mono','Consolas','SF Mono',monospace;font-size:${Math.round((safe.isPortrait ? 26 : 24) * u)}px;font-weight:700;line-height:1.48;color:${color};transform:translate3d(${x.toFixed(1)}px,0,0);opacity:${clamp(p * 1.4).toFixed(3)};">
          <span style="opacity:0.45;user-select:none;">${String(i + 1).padStart(2, '0')}</span>
          <span style="word-break:break-word;">${escapeHtml(rawText)}</span>
        </div>
      `;
    })
    .join('');

  // Execution progress bar inside terminal
  const execPct = clamp(remap(lt, streamStart, streamEnd, 0, 100));

  // Popping emerald success badge around 66%
  const successDelay = Math.max(streamEnd + 0.06, duration * 0.65);
  const succP = popScale(lt, successDelay);
  const succBob = floatWave(lt, 4 * u, 1.4, 0.6);
  const sheenX = ((lt * 46) % 160) - 30;

  return `
    <div class="cp-scene cp-scene-terminal-pop" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1300px;">
      ${renderTopHeader({ badge, title, sub: props.sub || '', lt, beat, theme, safe, accent: theme.accent3 })}

      <div style="position:relative;width:${safe.isPortrait ? '100%' : '82%'};border-radius:${Math.round(28 * u)}px;background:${theme.codeBg};border:2px solid ${alphaColor(theme.accent3, 0.55)};box-shadow:0 34px 80px ${theme.shadow}, 0 0 46px ${alphaColor(theme.accent3, 0.22)};overflow:hidden;transform:translate3d(0,${(lerp(45 * u, 0, enterP) + bobY).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.86, 1, enterP).toFixed(3)});opacity:${clamp(enterP * 1.4).toFixed(3)};">
        <!-- Diagonal glossy specular sheen -->
        <div style="position:absolute;top:-30%;left:${sheenX.toFixed(1)}%;width:24%;height:170%;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.065), transparent);transform:rotate(20deg);pointer-events:none;z-index:2;"></div>

        <!-- macOS Title Bar -->
        <div style="display:flex;align-items:center;justify-content:space-between;padding:${Math.round(18 * u)}px ${Math.round(24 * u)}px;background:rgba(255,255,255,0.045);border-bottom:1px solid rgba(255,255,255,0.1);">
          <div style="display:flex;align-items:center;gap:${Math.round(11 * u)}px;">
            ${['#FF5F56', '#FFBD2E', '#27C93F']
              .map((c, idx) => {
                const dp = popScale(lt, 0.05 + idx * 0.05);
                return `<span style="width:${Math.round(16 * u)}px;height:${Math.round(16 * u)}px;border-radius:50%;background:${c};box-shadow:0 0 10px ${alphaColor(c, 0.6)};transform:scale(${dp.toFixed(3)});"></span>`;
              })
              .join('')}
          </div>
          <div style="font-family:'Cascadia Mono','Consolas',monospace;font-size:${Math.round(21 * u)}px;font-weight:700;color:rgba(248,250,252,0.72);">${escapeHtml(winTitle)}</div>
          <div style="width:${Math.round(12 * u)}px;height:${Math.round(12 * u)}px;border-radius:50%;background:${theme.success};opacity:${(0.45 + beat * 0.55).toFixed(2)};box-shadow:0 0 12px ${theme.success};"></div>
        </div>

        <!-- Command + Output Body -->
        <div style="padding:${Math.round(28 * u)}px ${Math.round(28 * u)}px ${Math.round(30 * u)}px;min-height:${Math.round((safe.isPortrait ? 470 : 350) * u)}px;display:flex;flex-direction:column;gap:${Math.round(22 * u)}px;">
          <div style="display:block;padding:${Math.round(16 * u)}px ${Math.round(22 * u)}px;border-radius:${Math.round(16 * u)}px;background:rgba(255,255,255,0.055);border:1.5px solid ${alphaColor(theme.accent, 0.55)};font-family:'Cascadia Mono','Consolas','SF Mono',monospace;font-size:${Math.round((command.length > 52 ? 22 : command.length > 34 ? 25 : command.length > 22 ? 28 : safe.isPortrait ? 34 : 32) * u)}px;font-weight:800;line-height:1.45;color:#FFFFFF;overflow-wrap:break-word;word-break:normal;">
            <span style="color:${theme.accent2};margin-right:${Math.round(10 * u)}px;">${escapeHtml(prompt)}</span><span style="color:${theme.accent3};">${escapeHtml(typedCmd)}</span><span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(13 * u)}px;height:${Math.round((command.length > 45 ? 24 : 30) * u)}px;border-radius:3px;background:${theme.accent};opacity:${cursorVisible ? 1 : 0.15};box-shadow:0 0 14px ${theme.accent};"></span>
          </div>

          <!-- Progress Rail -->
          <div style="height:${Math.round(6 * u)}px;width:100%;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden;">
            <div style="height:100%;width:${execPct.toFixed(1)}%;border-radius:999px;background:linear-gradient(90deg, ${theme.accent}, ${theme.accent2}, ${theme.success});box-shadow:0 0 16px ${theme.success};"></div>
          </div>

          <div style="display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;">
            ${linesHtml}
          </div>
        </div>
      </div>

      <!-- Popping Success Celebration Pill -->
      <div style="margin-top:${Math.round(28 * u)}px;display:inline-flex;align-items:center;gap:${Math.round(14 * u)}px;padding:${Math.round(16 * u)}px ${Math.round(34 * u)}px;border-radius:999px;background:linear-gradient(135deg, ${theme.success}, ${theme.accent2});color:#081214;font-size:${Math.round((safe.isPortrait ? 31 : 28) * u)}px;font-weight:950;box-shadow:0 16px 40px ${alphaColor(theme.success, 0.45)};transform:translate3d(0,${succBob.toFixed(1)}px,0) scale(${(succP * (1 + beat * 0.05)).toFixed(3)});opacity:${clamp(succP * 1.5).toFixed(3)};">
        ${renderIcon('check', '#081214', Math.round(28 * u))}
        <span>${escapeHtml(successText)}</span>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 4. VECTOR-FLOW: Manim/3B1B-style animated SVG diagram with glowing energy beads
// ---------------------------------------------------------------------------
function evalCubicBezier(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function layoutVectorGraph(nodes, edges, vbW, vbH, isPortrait) {
  const nList = nodes.map((n, idx) => ({
    id: String(n.id ?? `n${idx}`),
    label: n.label || n.title || n.name || String(n.id ?? `Node ${idx + 1}`),
    sub: n.sub || n.subtitle || n.desc || '',
    icon: n.icon || 'sparkle',
    color: n.color || n.accent || '',
    x: typeof n.x === 'number' ? n.x : null,
    y: typeof n.y === 'number' ? n.y : null,
    index: idx,
  }));

  const byId = new Map(nList.map((n) => [n.id, n]));
  const inDeg = new Map(nList.map((n) => [n.id, 0]));
  const adj = new Map(nList.map((n) => [n.id, []]));

  for (const e of edges) {
    const from = String(e.from);
    const to = String(e.to);
    if (byId.has(from) && byId.has(to)) {
      adj.get(from).push(to);
      inDeg.set(to, (inDeg.get(to) || 0) + 1);
    }
  }

  // Compute topological layers via BFS
  const layerMap = new Map();
  const queue = [];
  for (const n of nList) {
    if ((inDeg.get(n.id) || 0) === 0) {
      layerMap.set(n.id, 0);
      queue.push(n.id);
    }
  }
  if (queue.length === 0 && nList.length > 0) {
    layerMap.set(nList[0].id, 0);
    queue.push(nList[0].id);
  }
  while (queue.length > 0) {
    const cur = queue.shift();
    const curL = layerMap.get(cur) || 0;
    for (const nxt of adj.get(cur) || []) {
      const prevL = layerMap.get(nxt);
      if (prevL === undefined || prevL < curL + 1) {
        if (curL + 1 < nList.length) {
          layerMap.set(nxt, curL + 1);
          queue.push(nxt);
        }
      }
    }
  }
  for (const n of nList) {
    if (!layerMap.has(n.id)) layerMap.set(n.id, 0);
  }

  // Group into layers; split dense layers (>3 nodes) on portrait into 2 sub-rows!
  const rawLayers = [];
  for (const n of nList) {
    const l = layerMap.get(n.id) || 0;
    while (rawLayers.length <= l) rawLayers.push([]);
    rawLayers[l].push(n);
  }

  const visualRows = [];
  for (const layer of rawLayers) {
    if (isPortrait && layer.length >= 4) {
      const half = Math.ceil(layer.length / 2);
      visualRows.push({ nodes: layer.slice(0, half), logicalLayer: layerMap.get(layer[0].id) });
      visualRows.push({ nodes: layer.slice(half), logicalLayer: layerMap.get(layer[0].id) + 0.35 });
    } else {
      visualRows.push({ nodes: layer, logicalLayer: layerMap.get(layer[0].id) });
    }
  }

  const maxPerRow = Math.max(...visualRows.map((r) => r.nodes.length), 1);
  const isLinearLandscape = !isPortrait && maxPerRow === 1 && visualRows.length >= 4;
  const nodeH = isPortrait
    ? visualRows.length >= 4
      ? 126
      : 146
    : isLinearLandscape
      ? 138
      : maxPerRow >= 4
        ? 112
        : 132;

  const defaultPadY = nodeH / 2 + 28;

  visualRows.forEach((row, rIdx) => {
    const rowLen = row.nodes.length;
    const rowNodeW = isPortrait
      ? rowLen === 1
        ? 470
        : rowLen === 2
          ? 392
          : 274
      : isLinearLandscape
        ? 308
        : visualRows.length <= 3
          ? 340
          : 278;

    const padX = rowNodeW / 2 + 22;
    const rowFrac = visualRows.length === 1 ? 0.5 : rIdx / (visualRows.length - 1);
    row.nodes.forEach((node, cIdx) => {
      const colFrac = rowLen === 1 ? 0.5 : cIdx / (rowLen - 1);
      if (node.x !== null && node.y !== null) {
        node.px = lerp(padX, vbW - padX, clamp(node.x));
        node.py = lerp(defaultPadY, vbH - defaultPadY, clamp(node.y));
      } else if (isPortrait) {
        node.px = lerp(padX, vbW - padX, colFrac);
        node.py = lerp(defaultPadY, vbH - defaultPadY, rowFrac);
      } else if (isLinearLandscape) {
        // Sleek wave stagger for 4-5 node horizontal pipelines so curves & edge labels shine!
        node.px = lerp(padX, vbW - padX, rowFrac);
        node.py = lerp(vbH * 0.30, vbH * 0.70, rIdx % 2 === 0 ? 0 : 1);
      } else {
        node.px = lerp(padX, vbW - padX, rowFrac);
        node.py = lerp(defaultPadY, vbH - defaultPadY, colFrac);
      }
      node.w = rowNodeW;
      node.h = nodeH;
      node.layerOrder = row.logicalLayer;
      node.visualRow = rIdx;
    });
  });

  return { nodes: nList, byId };
}

function renderVectorFlow(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const title = props.title || props.headline || 'Architecture Flow';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || 'VECTOR FLOW';

  const rawNodes =
    Array.isArray(props.nodes) && props.nodes.length
      ? props.nodes
      : [
          { id: 'src', label: 'Source', sub: 'Single Truth', icon: 'folder' },
          { id: 'hub', label: 'Sync Hub', sub: 'Hardlink / Engine', icon: 'link' },
          { id: 'a', label: 'Claude', sub: 'Agent A', icon: 'bot' },
          { id: 'b', label: 'Codex', sub: 'Agent B', icon: 'cpu' },
        ];
  const rawEdges =
    Array.isArray(props.edges) && props.edges.length
      ? props.edges
      : rawNodes.slice(1).map((n, idx) => ({ from: rawNodes[idx === 0 ? 0 : 1].id, to: n.id }));

  const vbW = safe.isPortrait ? 880 : 1620;
  const vbH = safe.isPortrait ? 920 : 560;
  const { nodes, byId } = layoutVectorGraph(rawNodes, rawEdges, vbW, vbH, safe.isPortrait);
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC'];

  // Subtle 3B1B vector axes/ticks inside diagram
  const gridTicks = [];
  for (let gx = 80; gx < vbW; gx += 120) {
    gridTicks.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${vbH}" stroke="${theme.grid}" stroke-width="1"/>`);
  }
  for (let gy = 80; gy < vbH; gy += 120) {
    gridTicks.push(`<line x1="0" y1="${gy}" x2="${vbW}" y2="${gy}" stroke="${theme.grid}" stroke-width="1"/>`);
  }

  // Edges + glowing traveling energy beads (labels collected to render cleanly above nodes!)
  const edgeLabelsList = [];
  const edgesSvg = rawEdges
    .map((e, eIdx) => {
      const src = byId.get(String(e.from));
      const dst = byId.get(String(e.to));
      if (!src || !dst) return '';

      const dx = dst.px - src.px;
      const dy = dst.py - src.py;
      const horizontal = !safe.isPortrait && Math.abs(dx) >= Math.abs(dy) * 0.65;

      const p0 = horizontal
        ? { x: src.px + Math.sign(dx || 1) * (src.w / 2), y: src.py }
        : { x: src.px, y: src.py + Math.sign(dy || 1) * (src.h / 2) };
      const p3 = horizontal
        ? { x: dst.px - Math.sign(dx || 1) * (dst.w / 2), y: dst.py }
        : { x: dst.px, y: dst.py - Math.sign(dy || 1) * (dst.h / 2) };

      const longPortraitJump = safe.isPortrait && dst.visualRow - src.visualRow >= 2;
      const sideSwing = longPortraitJump ? (dst.px < vbW / 2 ? -vbW * 0.44 : vbW * 0.44) : 0;
      const p1 = horizontal
        ? { x: lerp(p0.x, p3.x, 0.52), y: p0.y }
        : longPortraitJump
          ? { x: clamp(src.px + sideSwing, 18, vbW - 18), y: lerp(p0.y, p3.y, 0.28) }
          : { x: p0.x, y: lerp(p0.y, p3.y, 0.52) };
      const p2 = horizontal
        ? { x: lerp(p0.x, p3.x, 0.48), y: p3.y }
        : longPortraitJump
          ? { x: clamp(dst.px + (dst.px < vbW / 2 ? -140 : 140), 18, vbW - 18), y: lerp(p0.y, p3.y, 0.78) }
          : { x: p3.x, y: lerp(p0.y, p3.y, 0.48) };

      const edgeDelay = 0.24 + (src.layerOrder || 0) * 0.22 + eIdx * 0.06;
      const drawP = easeInOutCubic(remap(lt, edgeDelay, edgeDelay + 0.55));
      const edgeCol = e.color || palette[eIdx % palette.length];
      const approxLen = Math.hypot(p3.x - p0.x, p3.y - p0.y) * 1.38 + 40;
      const dPath = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}, ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`;

      // Traveling energy beads (2 per edge!)
      let beads = '';
      if (drawP > 0.35) {
        for (let b = 0; b < 2; b += 1) {
          const uPos = (lt * 0.62 + eIdx * 0.19 + b * 0.5) % 1;
          if (uPos <= drawP) {
            const pt = evalCubicBezier(p0, p1, p2, p3, uPos);
            const rOuter = 13 + beat * 5;
            beads += `
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${rOuter.toFixed(1)}" fill="${alphaColor(edgeCol, 0.32)}"/>
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="6.2" fill="#FFFFFF"/>
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.2" fill="${edgeCol}"/>
            `;
          }
        }
      }

      // Optional edge label placed in clear gap (u=0.78 for long portrait jumps)
      if (e.label && drawP > 0.55) {
        const labelU = longPortraitJump ? 0.78 : 0.5;
        const mid = evalCubicBezier(p0, p1, p2, p3, labelU);
        const lp = popScale(lt, edgeDelay + 0.32);
        const labelW = Math.max(88, String(e.label).length * 15 + 26);
        edgeLabelsList.push(`
          <g transform="translate(${mid.x.toFixed(1)}, ${mid.y.toFixed(1)}) scale(${lp.toFixed(3)})">
            <rect x="${(-labelW / 2).toFixed(1)}" y="-17" width="${labelW}" height="34" rx="17" fill="${theme.surfaceStrong}" stroke="${edgeCol}" stroke-width="2"/>
            <text x="0" y="6" text-anchor="middle" fill="${theme.text}" font-size="18" font-weight="800" font-family="'Microsoft YaHei','PingFang SC','Segoe UI',system-ui,sans-serif">${escapeHtml(e.label)}</text>
          </g>
        `);
      }

      return `
        <g>
          <path d="${dPath}" fill="none" stroke="${alphaColor(edgeCol, 0.25)}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${approxLen.toFixed(1)}" stroke-dashoffset="${(approxLen * (1 - drawP)).toFixed(1)}"/>
          <path d="${dPath}" fill="none" stroke="${edgeCol}" stroke-width="4.2" stroke-linecap="round" stroke-dasharray="${approxLen.toFixed(1)}" stroke-dashoffset="${(approxLen * (1 - drawP)).toFixed(1)}"/>
          ${beads}
        </g>
      `;
    })
    .join('');

  // Nodes spring-popping layer by layer with continuous floating hover
  const measureVisualLen = (str) =>
    [...String(str || '')].reduce((acc, ch) => acc + (/[^\x00-\x7F]/.test(ch) ? 1.55 : 1), 0);

  const nodesSvg = nodes
    .map((n, idx) => {
      const col = n.color || palette[idx % palette.length];
      const delay = 0.08 + (n.layerOrder || 0) * 0.2 + (idx % 4) * 0.055;
      const sc = popScale(lt, delay);
      const hoverY = floatWave(lt, 6.5, 1.0 + (idx % 3) * 0.18, idx * 1.15);
      const pulse = 1 + beat * 0.032;
      const x0 = -n.w / 2;
      const y0 = -n.h / 2;
      const iconBox = 54;
      const iconCx = x0 + 42;
      const textX = x0 + 80;
      const availTextW = n.w - 94;
      const hasSub = Boolean(n.sub);
      const labelVLen = Math.max(1, measureVisualLen(n.label));
      const subVLen = Math.max(1, measureVisualLen(n.sub));
      const labelFont = clamp(Math.floor(availTextW / (labelVLen * 0.62)), 16, n.w < 315 ? 22 : 26);
      const subFont = clamp(Math.floor(availTextW / (subVLen * 0.58)), 13, n.w < 315 ? 16 : 19);

      return `
        <g transform="translate(${n.px.toFixed(1)}, ${(n.py + hoverY).toFixed(1)}) scale(${(sc * pulse).toFixed(3)})" opacity="${clamp(sc * 1.45).toFixed(3)}">
          <rect x="${(x0 - 4).toFixed(1)}" y="${(y0 - 4).toFixed(1)}" width="${(n.w + 8).toFixed(1)}" height="${(n.h + 8).toFixed(1)}" rx="26" fill="${alphaColor(col, 0.16 + beat * 0.1)}" />
          <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${n.w}" height="${n.h}" rx="22" fill="${theme.surfaceStrong}" stroke="${col}" stroke-width="3"/>
          <rect x="${(iconCx - iconBox / 2).toFixed(1)}" y="${(-iconBox / 2).toFixed(1)}" width="${iconBox}" height="${iconBox}" rx="16" fill="${alphaColor(col, 0.2)}"/>
          ${renderSvgIconPaths(n.icon, iconCx, 0, 29, col)}
          <text x="${textX.toFixed(1)}" y="${hasSub ? -6 : 9}" fill="${theme.text}" font-size="${labelFont}" font-weight="900" font-family="'Microsoft YaHei','PingFang SC','Segoe UI',system-ui,sans-serif">${escapeHtml(n.label)}</text>
          ${hasSub ? `<text x="${textX.toFixed(1)}" y="24" fill="${theme.muted}" font-size="${subFont}" font-weight="600" font-family="'Microsoft YaHei','PingFang SC','Segoe UI',system-ui,sans-serif">${escapeHtml(n.sub)}</text>` : ''}
        </g>
      `;
    })
    .join('');

  return `
    <div class="cp-scene cp-scene-vector-flow" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2 })}
      <div style="position:relative;width:100%;flex:1;min-height:0;border-radius:${Math.round(28 * u)}px;background:${alphaColor(theme.surface, 0.72)};border:1.5px solid ${theme.border};box-shadow:0 24px 60px ${theme.shadow};overflow:hidden;display:flex;align-items:center;justify-content:center;padding:${Math.round(14 * u)}px;">
        <svg viewBox="0 0 ${vbW} ${vbH}" style="width:100%;height:100%;overflow:visible;">
          ${gridTicks.join('')}
          ${edgesSvg}
          ${nodesSvg}
          ${edgeLabelsList.join('')}
        </svg>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 5. BENTO-CARDS: 3D perspective-flipping cards + laser scanner + OK badges
// ---------------------------------------------------------------------------
function renderBentoCards(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const title = props.title || props.headline || 'Key Highlights';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || '';
  const cards =
    Array.isArray(props.cards) && props.cards.length
      ? props.cards
      : Array.isArray(props.items) && props.items.length
        ? props.items
        : [
            { title: 'AGENTS.md', desc: 'Cross-agent rules & workspace contract', tag: 'RULES', icon: 'shield' },
            { title: 'CONTEXT.md', desc: 'Architecture & active technical truth', tag: 'MEMORY', icon: 'brain' },
            { title: 'TASKS.md', desc: 'Ordered milestones & live progress', tag: 'TRACK', icon: 'layers' },
            { title: 'HANDOFF.md', desc: 'Zero-amnesia instant session relay', tag: 'RELAY', icon: 'rocket' },
          ];

  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC', '#FF7B54'];
  // Choose crisp non-cramped grid columns
  const cols = safe.isPortrait ? (cards.length <= 5 ? 1 : 2) : cards.length <= 2 ? 2 : cards.length === 4 ? 2 : 3;

  // Laser scan sweeps top-to-bottom from 24% -> 84% of scene duration
  const scanStart = Math.min(0.55, duration * 0.22);
  const scanEnd = Math.max(scanStart + 0.8, duration * 0.82);
  const scanPct = remap(lt, scanStart, scanEnd, -6, 108);
  const scanActive = lt >= scanStart && lt <= scanEnd + 0.15;

  const cardsHtml = cards
    .map((card, i) => {
      const col = card.accent || card.color || palette[i % palette.length];
      const delay = 0.08 + i * 0.095;
      const p = spring(lt, { stiffness: 250, damping: 16, delay });
      const flipDeg = lerp(safe.isPortrait ? -48 : 52, 0, p);
      const bob = floatWave(lt, 3.8 * u, 1.05 + (i % 3) * 0.15, i * 0.9);

      // Determine when laser scanner crosses this card's vertical band
      const rowIdx = Math.floor(i / cols);
      const totalRows = Math.ceil(cards.length / cols);
      const cardCenterPct = ((rowIdx + 0.5) / Math.max(totalRows, 1)) * 100;
      const scanTimeForCard = lerp(scanStart, scanEnd, clamp(cardCenterPct / 100));
      const scanned = lt >= scanTimeForCard;
      const okPop = popScale(lt, scanTimeForCard);
      const scanGlow = Math.exp(-Math.pow((scanPct - cardCenterPct) / 14, 2));

      const cardTitle = card.title || card.name || `Item ${i + 1}`;
      const cardDesc = card.desc || card.subtitle || card.text || '';
      const cardTag = card.tag || card.badge || '';
      const compact = safe.isPortrait && cards.length >= 5;

      return `
        <div style="position:relative;display:flex;align-items:center;gap:${Math.round((compact ? 18 : 22) * u)}px;padding:${Math.round((compact ? 18 : 24) * u)}px ${Math.round(24 * u)}px;border-radius:${Math.round(24 * u)}px;background:${scanned ? theme.surfaceStrong : theme.surface};border:2px solid ${scanned ? alphaColor(col, 0.88) : theme.border};box-shadow:0 16px 38px ${theme.shadow}, 0 0 ${Math.round((scanGlow * 34 + (scanned ? 18 : 0)) * u)}px ${alphaColor(col, 0.34)};transform:translate3d(0,${bob.toFixed(1)}px,0) rotateX(${(safe.isPortrait ? flipDeg : 0).toFixed(1)}deg) rotateY(${(!safe.isPortrait ? flipDeg : 0).toFixed(1)}deg) scale(${(lerp(0.84, 1, p) * (1 + scanGlow * 0.035)).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};overflow:hidden;">
          <div style="width:${Math.round((compact ? 60 : 70) * u)}px;height:${Math.round((compact ? 60 : 70) * u)}px;border-radius:${Math.round(18 * u)}px;background:${alphaColor(col, 0.2)};border:1.5px solid ${alphaColor(col, 0.65)};display:flex;align-items:center;justify-content:center;flex-shrink:0;transform:scale(${(1 + beat * 0.05).toFixed(3)});">
            ${renderIcon(card.icon || 'file', col, Math.round((compact ? 30 : 34) * u))}
          </div>
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:${Math.round(5 * u)}px;">
            <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;flex-wrap:wrap;">
              <span style="font-size:${Math.round((compact ? 29 : 31) * u)}px;font-weight:900;color:${theme.text};line-height:1.18;">${escapeHtml(cardTitle)}</span>
              ${cardTag ? `<span style="padding:${Math.round(3 * u)}px ${Math.round(12 * u)}px;border-radius:999px;background:${alphaColor(col, 0.22)};color:${theme.isLight ? col : theme.text};font-size:${Math.round(18 * u)}px;font-weight:800;letter-spacing:0.04em;">${escapeHtml(cardTag)}</span>` : ''}
            </div>
            ${cardDesc ? `<div style="font-size:${Math.round((compact ? 22 : 24) * u)}px;font-weight:600;color:${theme.muted};line-height:1.32;">${escapeHtml(cardDesc)}</div>` : ''}
          </div>
          <div style="display:inline-flex;align-items:center;gap:${Math.round(6 * u)}px;padding:${Math.round(8 * u)}px ${Math.round(16 * u)}px;border-radius:999px;background:${theme.success};color:#061210;font-size:${Math.round(20 * u)}px;font-weight:950;box-shadow:0 8px 22px ${alphaColor(theme.success, 0.45)};transform:scale(${okPop.toFixed(3)});opacity:${clamp(okPop * 1.5).toFixed(3)};flex-shrink:0;">
            ${renderIcon('check', '#061210', Math.round(18 * u))}
            <span>${escapeHtml(card.status || 'OK')}</span>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="cp-scene cp-scene-bento-cards" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1200px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent })}
      <div style="position:relative;width:100%;flex:1;display:flex;align-items:center;justify-content:center;">
        <div style="width:100%;display:grid;grid-template-columns:repeat(${cols}, minmax(0, 1fr));gap:${Math.round((safe.isPortrait && cards.length >= 5 ? 16 : 20) * u)}px;">
          ${cardsHtml}
        </div>
        ${
          scanActive
            ? `<div style="position:absolute;left:-2%;right:-2%;top:${scanPct.toFixed(2)}%;height:${Math.round(6 * u)}px;border-radius:999px;background:linear-gradient(90deg, transparent, ${theme.accent2}, #FFFFFF, ${theme.accent}, transparent);box-shadow:0 0 28px ${theme.accent2}, 0 0 56px ${theme.accent};pointer-events:none;z-index:6;">
                <div style="position:absolute;left:4%;right:4%;top:${Math.round(-44 * u)}px;height:${Math.round(46 * u)}px;background:linear-gradient(180deg, transparent, ${alphaColor(theme.accent2, 0.24)});"></div>
              </div>`
            : ''
        }
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 6. BEFORE-AFTER: Animated glowing wipe comparison stage + twinkling sparkles
// ---------------------------------------------------------------------------
function renderBeforeAfter(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const title = props.title || props.headline || 'Before vs After';
  const badge = props.badge || 'TRANSFORMATION';
  const before = props.before || { label: 'Before', items: ['重复解释上下文', '熬夜抓狂调试'] };
  const after = props.after || { label: 'After', items: ['一条指令无缝接力', '优雅喝咖啡交付'] };

  const beforeImg = resolveAsset(before.image || props.image || '', assets);
  const afterImg = resolveAsset(after.image || props.image || '', assets);
  const sharedSingleImg = Boolean(beforeImg && beforeImg === afterImg);
  const hasVisual = Boolean(beforeImg || afterImg);

  // Smooth wipe sweep: pauses briefly on Before, sweeps joyously to reveal After!
  const wipeT = easeInOutCubic(remap(lt, duration * 0.18, duration * 0.66));
  // Split handle sweeps right-to-left (from 84% -> 16%) OR reveals After width from 16% -> 84%
  const afterRevealPct = lerp(14, 86, wipeT);
  const splitX = 100 - afterRevealPct;
  const afterSparkle = clamp(remap(lt, duration * 0.55, duration * 0.78));

  let mediaBlock = '';
  if (hasVisual) {
    const frameH = Math.round((safe.isPortrait ? 430 : 395) * u);
    const frameP = spring(lt, { stiffness: 220, damping: 16, delay: 0.06 });
    const kb = lerp(1.01, 1.07, clamp(lt / Math.max(duration, 0.5)));

    // For a split-artwork like before-after.jpg: sweeps smoothly to lock onto exact 50% center seam!
    const wipePos = sharedSingleImg ? lerp(92, 50, wipeT) : splitX;

    mediaBlock = `
      <div style="position:relative;width:100%;height:${frameH}px;border-radius:${Math.round(28 * u)}px;overflow:hidden;border:2.5px solid ${alphaColor(theme.accent2, 0.65)};box-shadow:0 26px 64px ${theme.shadow};background:${theme.codeBg};transform:scale(${lerp(0.92, 1, frameP).toFixed(3)});opacity:${clamp(frameP * 1.4).toFixed(3)};flex-shrink:0;">
        <!-- Base Before image -->
        <img src="${escapeHtml(beforeImg || afterImg)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});filter:saturate(${sharedSingleImg ? 0.55 : 0.65}) contrast(1.05);" />
        <div style="position:absolute;inset:0;background:linear-gradient(135deg, ${alphaColor(theme.danger, 0.28)}, transparent 65%);pointer-events:none;"></div>

        <!-- Revealed Vivid After Layer clipped by wipe handle -->
        <div style="position:absolute;inset:0;clip-path:inset(0 0 0 ${wipePos.toFixed(2)}%);">
          <img src="${escapeHtml(afterImg || beforeImg)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});filter:saturate(1.18) brightness(1.05);" />
          <div style="position:absolute;inset:0;background:linear-gradient(315deg, ${alphaColor(theme.success, 0.22)}, transparent 58%);pointer-events:none;"></div>
        </div>

        <!-- Glowing Wipe Divider & Handle -->
        <div style="position:absolute;top:0;bottom:0;left:${wipePos.toFixed(2)}%;width:${Math.round(5 * u)}px;transform:translateX(-50%);background:linear-gradient(180deg, ${theme.accent2}, #FFFFFF, ${theme.success});box-shadow:0 0 22px ${theme.accent2}, 0 0 40px ${theme.success};z-index:4;">
          <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(${(1 + beat * 0.08).toFixed(3)});width:${Math.round(62 * u)}px;height:${Math.round(62 * u)}px;border-radius:50%;background:${theme.surfaceStrong};border:3px solid ${theme.accent2};color:${theme.text};display:flex;align-items:center;justify-content:center;font-size:${Math.round(28 * u)}px;font-weight:900;box-shadow:0 0 28px ${alphaColor(theme.accent2, 0.7)};">
            ⇄
          </div>
        </div>

        <!-- Corner Tags -->
        <div style="position:absolute;left:${Math.round(18 * u)}px;top:${Math.round(18 * u)}px;padding:${Math.round(8 * u)}px ${Math.round(18 * u)}px;border-radius:999px;background:${alphaColor(theme.danger, 0.92)};color:#FFFFFF;font-size:${Math.round(21 * u)}px;font-weight:900;box-shadow:0 8px 20px rgba(0,0,0,0.4);z-index:5;">
          ✕ ${escapeHtml(before.label || before.title || 'BEFORE')}
        </div>
        <div style="position:absolute;right:${Math.round(18 * u)}px;top:${Math.round(18 * u)}px;padding:${Math.round(8 * u)}px ${Math.round(18 * u)}px;border-radius:999px;background:${alphaColor(theme.success, 0.94)};color:#061210;font-size:${Math.round(21 * u)}px;font-weight:950;box-shadow:0 8px 24px ${alphaColor(theme.success, 0.5)};transform:scale(${(0.9 + afterSparkle * 0.14 + beat * 0.05).toFixed(3)});z-index:5;">
          ✓ ${escapeHtml(after.label || after.title || 'AFTER')}
        </div>

        ${afterSparkle > 0.05 ? renderSparkleStar(78, 22, Math.round(32 * u), theme.accent2, lt, 0.2) : ''}
        ${afterSparkle > 0.05 ? renderSparkleStar(88, 72, Math.round(28 * u), theme.success, lt, 0.7) : ''}
        ${afterSparkle > 0.05 ? renderSparkleStar(64, 80, Math.round(24 * u), '#FFFFFF', lt, 1.3) : ''}
      </div>
    `;
  }

  const beforeItems = Array.isArray(before.items) ? before.items : Array.isArray(before.points) ? before.points : [];
  const afterItems = Array.isArray(after.items) ? after.items : Array.isArray(after.points) ? after.points : [];

  const beforeP = spring(lt, { stiffness: 240, damping: 16, delay: 0.12 });
  const afterP = spring(lt, { stiffness: 260, damping: 14, delay: Math.min(0.45, duration * 0.32) });
  const beforeShake = wiggle(lt, 1.8, 5.5) * (1 - wipeT * 0.7);
  const afterFloat = floatWave(lt, 5 * u, 1.15, 0.8);

  const renderBullets = (items, isAfter) =>
    items
      .slice(0, 4)
      .map((item, idx) => {
        const delay = (isAfter ? duration * 0.36 : 0.18) + idx * 0.09;
        const p = popScale(lt, delay);
        const col = isAfter ? theme.success : theme.danger;
        return `
          <div style="display:flex;align-items:flex-start;gap:${Math.round(10 * u)}px;font-size:${Math.round((safe.isPortrait && hasVisual ? 22 : 24) * u)}px;font-weight:700;color:${theme.text};line-height:1.34;transform:translate3d(${lerp(isAfter ? 22 * u : -22 * u, 0, clamp(p)).toFixed(1)}px,0,0);opacity:${clamp(p * 1.4).toFixed(3)};">
            <span style="width:${Math.round(26 * u)}px;height:${Math.round(26 * u)}px;margin-top:${Math.round(3 * u)}px;border-radius:50%;background:${alphaColor(col, 0.22)};border:1.5px solid ${col};display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">
              ${renderIcon(isAfter ? 'check' : 'x', col, Math.round(15 * u))}
            </span>
            <span>${escapeHtml(typeof item === 'object' ? item.text || item.label : item)}</span>
          </div>
        `;
      })
      .join('');

  const cardsRow =
    beforeItems.length || afterItems.length || !hasVisual
      ? `
        <div style="display:grid;grid-template-columns:${safe.isPortrait && !hasVisual ? '1fr' : '1fr 1fr'};gap:${Math.round(20 * u)}px;width:100%;">
          <div style="position:relative;padding:${Math.round(22 * u)}px;border-radius:${Math.round(24 * u)}px;background:${alphaColor(theme.danger, theme.isLight ? 0.08 : 0.12)};border:2px solid ${alphaColor(theme.danger, 0.55)};box-shadow:0 16px 36px ${theme.shadow};display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;transform:translate3d(${beforeShake.toFixed(1)}px,0,0) scale(${lerp(0.9, 1, beforeP).toFixed(3)});opacity:${clamp(beforeP * 1.4).toFixed(3)};">
            <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;font-size:${Math.round(26 * u)}px;font-weight:900;color:${theme.danger};">
              ${renderIcon('warning', theme.danger, Math.round(24 * u))}
              <span>${escapeHtml(before.label || before.title || 'Before')}</span>
            </div>
            ${renderBullets(beforeItems.length ? beforeItems : ['手忙脚乱', '上下文丢失'], false)}
          </div>
          <div style="position:relative;padding:${Math.round(22 * u)}px;border-radius:${Math.round(24 * u)}px;background:${alphaColor(theme.success, theme.isLight ? 0.1 : 0.16)};border:2px solid ${alphaColor(theme.success, 0.85)};box-shadow:0 18px 44px ${alphaColor(theme.success, 0.25)};display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;transform:translate3d(0,${afterFloat.toFixed(1)}px,0) scale(${(lerp(0.88, 1, afterP) * (1 + beat * 0.025)).toFixed(3)});opacity:${clamp(afterP * 1.4).toFixed(3)};">
            <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;font-size:${Math.round(26 * u)}px;font-weight:900;color:${theme.success};">
              ${renderIcon('sparkle', theme.success, Math.round(24 * u))}
              <span>${escapeHtml(after.label || after.title || 'After')}</span>
            </div>
            ${renderBullets(afterItems.length ? afterItems : ['一键瞬间接力', '丝滑高效交付'], true)}
            ${afterSparkle > 0.1 ? renderSparkleStar(92, 14, Math.round(26 * u), theme.accent2, lt, 0.5) : ''}
          </div>
        </div>
      `
      : '';

  return `
    <div class="cp-scene cp-scene-before-after" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(22 * u)}px;">
      ${renderTopHeader({ badge, title, sub: props.sub || '', lt, beat, theme, safe, accent: theme.accent2 })}
      ${mediaBlock}
      ${cardsRow}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 7. COUNTER-SURGE: Huge rolling odometer numbers + animated rising SVG chart
// ---------------------------------------------------------------------------
function parseNumericMetric(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { num: raw, decimals: Number.isInteger(raw) ? 0 : 1, extraSuffix: '' };
  }
  const str = String(raw ?? '0');
  const m = str.match(/(-?\d+(?:\.\d+)?)(.*)/);
  if (!m) return { num: 0, decimals: 0, extraSuffix: str };
  const num = parseFloat(m[1]);
  const dec = m[1].includes('.') ? m[1].split('.')[1].length : 0;
  return { num, decimals: Math.min(dec, 2), extraSuffix: m[2] || '' };
}

function renderCounterSurge(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const title = props.title || props.headline || 'By The Numbers';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || 'PERFORMANCE';
  const metrics =
    Array.isArray(props.metrics) && props.metrics.length
      ? props.metrics
      : Array.isArray(props.stats) && props.stats.length
        ? props.stats
        : [
            { value: 0, suffix: ' deps', label: 'Pure Node ESM' },
            { value: 60, suffix: 'fps', label: 'Deterministic CDP' },
            { value: 10, suffix: '+', label: 'Motion Scenes' },
          ];
  const tags = Array.isArray(props.tags)
    ? props.tags
    : Array.isArray(props.pills)
      ? props.pills
      : ['Zero Build', '100% Offline', 'Beat Synced'];

  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA'];
  const cols = safe.isPortrait ? (metrics.length === 2 ? 2 : metrics.length >= 4 ? 2 : 1) : Math.min(metrics.length, 4);

  const metricsHtml = metrics
    .slice(0, 4)
    .map((m, idx) => {
      const col = m.color || palette[idx % palette.length];
      const delay = 0.08 + idx * 0.12;
      const cardP = popScale(lt, delay);
      const countT = easeOutCubic(remap(lt, delay + 0.06, Math.min(duration * 0.72, delay + 1.1)));
      const parsed = parseNumericMetric(m.value);
      const curVal = lerp(0, parsed.num, countT);
      const formatted =
        parsed.decimals > 0
          ? curVal.toFixed(parsed.decimals)
          : Math.round(curVal).toLocaleString('en-US');
      const prefix = m.prefix || '';
      const suffix = (m.suffix ?? '') + parsed.extraSuffix;
      const bob = floatWave(lt, 4.5 * u, 1.05 + idx * 0.12, idx * 1.3);
      const hitPulse = countT > 0.96 ? 1 + beat * 0.045 : 1;

      return `
        <div style="position:relative;padding:${Math.round(26 * u)}px ${Math.round(24 * u)}px;border-radius:${Math.round(26 * u)}px;background:${theme.surfaceStrong};border:2px solid ${alphaColor(col, 0.75)};box-shadow:0 20px 44px ${theme.shadow}, 0 0 32px ${alphaColor(col, 0.2)};display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:${Math.round(8 * u)}px;transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${(cardP * hitPulse).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};">
          <div style="font-size:${Math.round((safe.isPortrait && cols === 1 ? 88 : 74) * u)}px;font-weight:950;line-height:1.02;font-variant-numeric:tabular-nums;background:linear-gradient(135deg, ${col}, ${theme.text});-webkit-background-clip:text;color:${col};text-shadow:0 0 28px ${alphaColor(col, 0.35)};">
            ${escapeHtml(prefix)}${escapeHtml(formatted)}<span style="font-size:${Math.round(44 * u)}px;">${escapeHtml(suffix)}</span>
          </div>
          <div style="font-size:${Math.round(25 * u)}px;font-weight:800;color:${theme.text};">${escapeHtml(m.label || '')}</div>
          ${m.sub ? `<div style="font-size:${Math.round(19 * u)}px;font-weight:600;color:${theme.muted};">${escapeHtml(m.sub)}</div>` : ''}
        </div>
      `;
    })
    .join('');

  // Animated SVG rising bar + sparkline chart
  const rawBars =
    Array.isArray(props.bars) && props.bars.length
      ? props.bars
      : Array.isArray(props.series) && props.series.length
        ? props.series
        : [18, 28, 40, 52, 68, 84, 100];
  const maxBar = Math.max(...rawBars.map((v) => Number(v) || 1), 1);
  const chartW = 860;
  const chartH = safe.isPortrait ? 270 : 210;
  const padX = 48;
  const padBottom = 26;
  const padTop = 34;
  const usableH = chartH - padBottom - padTop;
  const barStep = (chartW - padX * 2) / rawBars.length;
  const barW = barStep * 0.56;

  const linePts = [];
  const barsSvg = rawBars
    .map((val, i) => {
      const ratio = clamp((Number(val) || 0) / maxBar, 0.08, 1);
      const bp = spring(lt, { stiffness: 210, damping: 16, delay: 0.22 + i * 0.07 });
      const bh = usableH * ratio * clamp(bp, 0, 1.14) * (1 + beat * 0.04);
      const bx = padX + i * barStep + (barStep - barW) / 2;
      const by = chartH - padBottom - bh;
      const cx = bx + barW / 2;
      const cy = chartH - padBottom - usableH * ratio;
      linePts.push({ x: cx, y: cy - 10 });
      const col = palette[i % palette.length];
      return `
        <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, bh).toFixed(1)}" rx="12" fill="${alphaColor(col, 0.88)}"/>
      `;
    })
    .join('');

  const sparkD = linePts
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const sparkP = easeInOutCubic(remap(lt, 0.35, Math.min(duration * 0.78, 1.6)));
  const lastPt = linePts[linePts.length - 1] || { x: chartW - padX, y: padTop };

  const tagsHtml = tags
    .slice(0, 5)
    .map((tag, i) => {
      const p = popScale(lt, 0.42 + i * 0.09);
      const bob = floatWave(lt, 5 * u, 1.25, i * 1.1);
      const col = palette[i % palette.length];
      return `
        <span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;border-radius:999px;background:${alphaColor(col, 0.18)};border:1.5px solid ${alphaColor(col, 0.72)};color:${theme.text};font-size:${Math.round(22 * u)}px;font-weight:800;transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)});opacity:${clamp(p * 1.5).toFixed(3)};">
          ${renderIcon('sparkle', col, Math.round(18 * u))}
          <span>${escapeHtml(tag)}</span>
        </span>
      `;
    })
    .join('');

  return `
    <div class="cp-scene cp-scene-counter-surge" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(22 * u)}px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent })}
      <div style="width:100%;display:grid;grid-template-columns:repeat(${cols}, minmax(0, 1fr));gap:${Math.round(18 * u)}px;">
        ${metricsHtml}
      </div>
      <div style="width:100%;padding:${Math.round(16 * u)}px;border-radius:${Math.round(26 * u)}px;background:${theme.surface};border:1.5px solid ${theme.border};box-shadow:0 18px 46px ${theme.shadow};">
        <svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:${Math.round((safe.isPortrait ? 250 : 185) * u)}px;overflow:visible;">
          <line x1="${padX}" y1="${chartH - padBottom}" x2="${chartW - padX}" y2="${chartH - padBottom}" stroke="${theme.border}" stroke-width="2"/>
          ${barsSvg}
          <path d="${sparkD}" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1400" stroke-dashoffset="${(1400 * (1 - sparkP)).toFixed(1)}" style="filter:drop-shadow(0 0 10px ${theme.accent2});"/>
          ${
            sparkP > 0.9
              ? `<circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="${(14 + beat * 7).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.32)}"/>
                 <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="7" fill="${theme.accent2}"/>`
              : ''
          }
        </svg>
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(12 * u)}px;">
        ${tagsHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 8. MEDIA-STAGE: Artwork/screenshot showcase + Ken Burns + callouts + pills
// ---------------------------------------------------------------------------
function renderMediaStage(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const title = props.title || props.headline || '';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || '';
  const imageUrl = resolveAsset(props.image || props.src || props.media || '', assets);
  const crop = String(props.crop || 'full').toLowerCase();
  const callouts = Array.isArray(props.callouts) ? props.callouts : [];
  const pills = Array.isArray(props.pills)
    ? props.pills
    : Array.isArray(props.badges)
      ? props.badges
      : Array.isArray(props.tags)
        ? props.tags
        : [];
  const accent = props.accent || (props.mood === 'alarm' ? theme.danger : theme.accent2);

  const stageP = spring(lt, { stiffness: 210, damping: 16, delay: 0.05 });
  const tNorm = clamp(lt / Math.max(duration, 0.5));
  const kbScale = lerp(1.02, 1.11, easeInOutCubic(tNorm)) + beat * 0.012;
  const panX = floatWave(lt, 9 * u, 0.42, 0.4);
  const panY = floatWave(lt, 6 * u, 0.55, 1.2);
  const frameBob = floatWave(lt, 6 * u, 0.82, 0.2);
  const frameTilt = floatWave(lt, 1.3, 0.5, 0.8);

  let imgInner = '';
  if (imageUrl) {
    if (crop === 'left') {
      imgInner = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:0;width:200%;height:100%;max-width:none;object-fit:cover;object-position:left center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);transform-origin:25% 50%;" />`;
    } else if (crop === 'right') {
      imgInner = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:-100%;width:200%;height:100%;max-width:none;object-fit:cover;object-position:right center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);transform-origin:75% 50%;" />`;
    } else if (props.fit === 'cover') {
      imgInner = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);" />`;
    } else {
      // Ambient blurred fill + crisp contain foreground so zero illustration detail is ever sliced off!
      imgInner = `
        <img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;filter:blur(26px) brightness(0.58) saturate(1.25);opacity:0.88;" />
        <img src="${escapeHtml(imageUrl)}" alt="" style="position:relative;width:100%;height:100%;object-fit:contain;transform:scale(${kbScale.toFixed(4)}) translate3d(${(panX * 0.5).toFixed(1)}px,${(panY * 0.5).toFixed(1)}px,0);filter:drop-shadow(0 18px 36px rgba(0,0,0,0.45));" />
      `;
    }
  } else {
    imgInner = `
      <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(16 * u)}px;background:radial-gradient(circle at 50% 45%, ${alphaColor(accent, 0.25)}, ${theme.codeBg});color:${theme.text};">
        ${renderIcon('video', accent, Math.round(72 * u))}
        <span style="font-size:${Math.round(28 * u)}px;font-weight:800;color:${theme.muted};">Media Stage Preview</span>
      </div>
    `;
  }

  // Floating callout pills around the artwork
  const defaultCoords = [
    { x: 18, y: 16 },
    { x: 80, y: 24 },
    { x: 22, y: 82 },
    { x: 78, y: 78 },
  ];
  const palette = [accent, theme.accent, theme.accent2, theme.accent3];

  const calloutsHtml = callouts
    .slice(0, 4)
    .map((c, i) => {
      const isObj = c && typeof c === 'object';
      const label = isObj ? c.text || c.label || c.title || '' : String(c);
      const pos = defaultCoords[i % defaultCoords.length];
      const cx = isObj && typeof c.x === 'number' ? c.x * 100 : pos.x;
      const cy = isObj && typeof c.y === 'number' ? c.y * 100 : pos.y;
      const col = (isObj && c.accent) || palette[i % palette.length];
      const p = popScale(lt, 0.24 + i * 0.16);
      const bob = floatWave(lt, 8 * u, 1.25 + i * 0.15, i * 1.4);
      const wig = wiggle(lt, 2.2, 2.2, i * 0.7);
      return `
        <div style="position:absolute;left:${clamp(cx, 12, 88).toFixed(1)}%;top:${clamp(cy, 10, 90).toFixed(1)}%;transform:translate(-50%,-50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${(p * (1 + beat * 0.04)).toFixed(3)}) rotate(${wig.toFixed(1)}deg);opacity:${clamp(p * 1.45).toFixed(3)};display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(12 * u)}px ${Math.round(22 * u)}px;border-radius:999px;background:${theme.surfaceStrong};border:2px solid ${col};color:${theme.text};font-size:${Math.round(24 * u)}px;font-weight:900;box-shadow:0 14px 32px rgba(0,0,0,0.45), 0 0 24px ${alphaColor(col, 0.35)};white-space:nowrap;z-index:5;">
          <span style="width:${Math.round(11 * u)}px;height:${Math.round(11 * u)}px;border-radius:50%;background:${col};box-shadow:0 0 12px ${col};"></span>
          <span>${escapeHtml(label)}</span>
        </div>
      `;
    })
    .join('');

  // Animated bottom badge bar
  const pillsHtml = pills
    .slice(0, 6)
    .map((pill, i) => {
      const p = popScale(lt, 0.3 + i * 0.09);
      const bob = floatWave(lt, 4.5 * u, 1.3, i * 0.9);
      const col = palette[i % palette.length];
      const text = typeof pill === 'object' ? pill.label || pill.text : String(pill);
      return `
        <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;border-radius:999px;background:${alphaColor(col, 0.2)};border:1.5px solid ${alphaColor(col, 0.78)};color:${theme.text};font-size:${Math.round(23 * u)}px;font-weight:800;box-shadow:0 10px 24px ${theme.shadow};transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};">
          ${renderIcon(typeof pill === 'object' ? pill.icon : 'sparkle', col, Math.round(20 * u))}
          <span>${escapeHtml(text)}</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="cp-scene cp-scene-media-stage" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(20 * u)}px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent })}
      <div style="position:relative;width:100%;flex:1;min-height:${Math.round((safe.isPortrait ? 520 : 380) * u)}px;border-radius:${Math.round(30 * u)}px;overflow:hidden;border:3px solid ${alphaColor(accent, 0.78)};box-shadow:0 30px 72px ${theme.shadow}, 0 0 44px ${alphaColor(accent, 0.28)};background:${theme.codeBg};transform:translate3d(0,${(lerp(36 * u, 0, stageP) + frameBob).toFixed(1)}px,0) scale(${lerp(0.9, 1, stageP).toFixed(3)}) rotate(${frameTilt.toFixed(2)}deg);opacity:${clamp(stageP * 1.4).toFixed(3)};">
        ${imgInner}
        <!-- Feathered inner frame vignette -->
        <div style="position:absolute;inset:0;box-shadow:inset 0 0 46px rgba(0,0,0,0.42);pointer-events:none;z-index:3;"></div>
        <!-- Glowing corner brackets -->
        <div style="position:absolute;left:16px;top:16px;width:30px;height:30px;border-top:4px solid ${accent};border-left:4px solid ${accent};border-radius:6px 0 0 0;z-index:4;"></div>
        <div style="position:absolute;right:16px;top:16px;width:30px;height:30px;border-top:4px solid ${accent};border-right:4px solid ${accent};border-radius:0 6px 0 0;z-index:4;"></div>
        <div style="position:absolute;left:16px;bottom:16px;width:30px;height:30px;border-bottom:4px solid ${accent};border-left:4px solid ${accent};border-radius:0 0 0 6px;z-index:4;"></div>
        <div style="position:absolute;right:16px;bottom:16px;width:30px;height:30px;border-bottom:4px solid ${accent};border-right:4px solid ${accent};border-radius:0 0 6px 0;z-index:4;"></div>
        ${calloutsHtml}
      </div>
      ${
        pillsHtml
          ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(12 * u)}px;width:100%;">${pillsHtml}</div>`
          : ''
      }
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 9. KINETIC-QUOTE: Bold typography + highlighter marker sweeps + accent icons
// ---------------------------------------------------------------------------
function renderKineticQuote(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const badge = props.badge || props.eyebrow || '';
  const rawPhrases =
    Array.isArray(props.phrases) && props.phrases.length
      ? props.phrases
      : Array.isArray(props.lines) && props.lines.length
        ? props.lines
        : [props.text || props.quote || 'Motion That Feels Alive.'];
  const author = props.author || props.sub || props.footer || '';
  const icons = Array.isArray(props.icons) ? props.icons : ['sparkle', 'bolt', 'star', 'rocket'];
  const palette = [theme.accent, theme.accent2, theme.accent3];

  const step = Math.max(0.28, (duration * 0.56) / Math.max(rawPhrases.length, 1));
  const phrasesHtml = rawPhrases
    .map((pItem, idx) => {
      const isObj = pItem && typeof pItem === 'object';
      const text = isObj ? pItem.text || pItem.label || '' : String(pItem);
      const highlight = isObj ? pItem.highlight !== false : idx === rawPhrases.length - 1 || idx % 2 === 1;
      const col = (isObj && pItem.accent) || palette[idx % palette.length];
      const delay = 0.08 + idx * step;
      const sp = spring(lt, { stiffness: 270, damping: 15, delay });
      const brushP = easeOutCubic(remap(lt, delay + 0.12, delay + 0.52));
      const slideX = lerp(idx % 2 === 0 ? -56 * u : 56 * u, 0, sp);
      const bob = floatWave(lt, 3.8 * u, 1.0 + idx * 0.15, idx * 1.1);
      const fontSize = Math.round(
        (safe.isPortrait ? (rawPhrases.length >= 4 ? 54 : 66) : rawPhrases.length >= 4 ? 52 : 64) * u
      );

      return `
        <div style="position:relative;display:inline-flex;align-items:center;justify-content:center;padding:${Math.round(10 * u)}px ${Math.round(24 * u)}px;transform:translate3d(${slideX.toFixed(1)}px,${bob.toFixed(1)}px,0) scale(${(lerp(0.86, 1, sp) * (highlight ? 1 + beat * 0.035 : 1)).toFixed(3)});opacity:${clamp(sp * 1.45).toFixed(3)};max-width:100%;">
          ${
            highlight
              ? `<div style="position:absolute;left:0;top:14%;bottom:8%;width:${(brushP * 100).toFixed(1)}%;border-radius:${Math.round(16 * u)}px;background:linear-gradient(90deg, ${alphaColor(col, theme.isLight ? 0.28 : 0.88)}, ${alphaColor(theme.accent2, theme.isLight ? 0.22 : 0.78)});transform:skewX(-6deg);box-shadow:0 10px 30px ${alphaColor(col, 0.35)};z-index:0;"></div>`
              : ''
          }
          <span style="position:relative;z-index:1;font-size:${fontSize}px;font-weight:950;line-height:1.22;letter-spacing:-0.02em;color:${highlight && !theme.isLight ? '#0B0B14' : theme.text};text-align:center;">
            ${escapeHtml(text)}
          </span>
        </div>
      `;
    })
    .join('');

  // Floating decorative icons on margins
  const iconSpots = [
    { x: 10, y: 18 },
    { x: 90, y: 22 },
    { x: 12, y: 80 },
    { x: 88, y: 78 },
  ];
  const floatingIcons = icons
    .slice(0, 4)
    .map((ic, i) => {
      const spot = iconSpots[i % iconSpots.length];
      const sc = popScale(lt, 0.2 + i * 0.12);
      const bob = floatWave(lt, 12 * u, 1.15 + i * 0.15, i * 1.6);
      const rot = wiggle(lt, 10, 1.4, i);
      const col = palette[i % palette.length];
      return `
        <div style="position:absolute;left:${spot.x}%;top:${spot.y}%;transform:translate(-50%,-50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${(sc * (1 + beat * 0.08)).toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${clamp(sc * 1.4).toFixed(3)};width:${Math.round(64 * u)}px;height:${Math.round(64 * u)}px;border-radius:${Math.round(20 * u)}px;background:${theme.surfaceStrong};border:2px solid ${alphaColor(col, 0.75)};display:flex;align-items:center;justify-content:center;box-shadow:0 12px 28px ${theme.shadow};pointer-events:none;">
          ${renderIcon(ic, col, Math.round(32 * u))}
        </div>
      `;
    })
    .join('');

  const authP = popScale(lt, Math.min(duration * 0.58, 1.1));
  const quoteBob = floatWave(lt, 8 * u, 0.7, 0.3);

  return `
    <div class="cp-scene cp-scene-kinetic-quote" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(22 * u)}px;">
      <div style="position:absolute;left:4%;top:6%;font-size:${Math.round(220 * u)}px;font-weight:950;line-height:0.8;color:${alphaColor(theme.accent, 0.14)};transform:translateY(${quoteBob.toFixed(1)}px);pointer-events:none;user-select:none;">“</div>
      <div style="position:absolute;right:4%;bottom:6%;font-size:${Math.round(220 * u)}px;font-weight:950;line-height:0.8;color:${alphaColor(theme.accent2, 0.14)};transform:translateY(${(-quoteBob).toFixed(1)}px);pointer-events:none;user-select:none;">”</div>
      ${floatingIcons}
      ${renderTopHeader({ badge, title: '', sub: '', lt, beat, theme, safe, accent: theme.accent })}
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(22 * u)}px;max-width:96%;">
        ${phrasesHtml}
      </div>
      ${
        author
          ? `<div style="margin-top:${Math.round(14 * u)}px;padding:${Math.round(12 * u)}px ${Math.round(28 * u)}px;border-radius:999px;background:${theme.surface};border:1.5px solid ${theme.border};font-size:${Math.round(24 * u)}px;font-weight:800;color:${theme.muted};transform:scale(${authP.toFixed(3)});opacity:${clamp(authP * 1.4).toFixed(3)};">— ${escapeHtml(author)}</div>`
          : ''
      }
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 10. CTA-FINALE: 3D floating project card + typewriter command + confetti party
// ---------------------------------------------------------------------------
function renderCtaFinale(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const badge = props.badge || 'OPEN SOURCE';
  const title = props.title || props.headline || 'CodePop';
  const sub = props.sub || props.subtitle || 'Zero-Dependency Motion Graphics Video Engine';
  const command = String(props.command || props.cmd || props.install || 'npx codepop render demo.json');
  const badges = Array.isArray(props.badges)
    ? props.badges
    : Array.isArray(props.pills)
      ? props.pills
      : Array.isArray(props.tags)
        ? props.tags
        : ['Zero Deps', '60fps CDP', 'MIT License'];
  const repo = props.repo || props.url || props.github || '';
  const cta = props.cta || props.button || props.action || 'Star on GitHub ★';

  const cardP = spring(lt, { stiffness: 210, damping: 15, delay: 0.04 });
  const cardBob = floatWave(lt, 8 * u, 0.9, 0.3);
  const rotX = floatWave(lt, 2.8, 0.6, 0.5);
  const rotY = floatWave(lt, 3.6, 0.5, 1.3);

  // Typewriter command inside glowing border sweep box
  const typeT = clamp(remap(lt, 0.25, Math.min(duration * 0.52, 1.45)));
  const typedCmd = command.slice(0, Math.floor(command.length * typeT));
  const cursorOn = Math.floor(lt * 5.5) % 2 === 0 || typeT < 1;
  const borderSweep = ((lt * 70) % 200) - 50;

  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA'];
  const badgesHtml = badges
    .slice(0, 6)
    .map((b, i) => {
      const p = popScale(lt, 0.32 + i * 0.09);
      const bob = floatWave(lt, 5 * u, 1.35 + i * 0.1, i * 1.1);
      const col = palette[i % palette.length];
      const text = typeof b === 'object' ? b.label || b.text : String(b);
      return `
        <span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(20 * u)}px;border-radius:999px;background:${alphaColor(col, 0.2)};border:1.5px solid ${alphaColor(col, 0.8)};color:${theme.text};font-size:${Math.round(22 * u)}px;font-weight:800;transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)});opacity:${clamp(p * 1.5).toFixed(3)};">
          ${renderIcon('sparkle', col, Math.round(18 * u))}
          <span>${escapeHtml(text)}</span>
        </span>
      `;
    })
    .join('');

  const ctaP = popScale(lt, 0.52);
  const ctaPulse = 1 + beat * 0.065 + Math.sin(lt * 4.5) * 0.02;
  const glareX = ((lt * 90) % 220) - 60;
  const logoP = popScale(lt, 0.08);
  const logoRot = wiggle(lt, 6, 1.2, 0.4);

  return `
    <div class="cp-scene cp-scene-cta-finale" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1300px;">
      <!-- 3D Floating Hero Project Card -->
      <div style="position:relative;width:${safe.isPortrait ? '100%' : '82%'};padding:${Math.round((safe.isPortrait ? 44 : 40) * u)}px ${Math.round(34 * u)}px;border-radius:${Math.round(36 * u)}px;background:${theme.surfaceStrong};border:2.5px solid ${alphaColor(theme.accent, 0.72)};box-shadow:0 36px 90px ${theme.shadow}, 0 0 60px ${alphaColor(theme.accent, 0.28)}, 0 0 90px ${alphaColor(theme.accent2, 0.16)};display:flex;flex-direction:column;align-items:center;text-align:center;gap:${Math.round(24 * u)}px;transform:translate3d(0,${(lerp(50 * u, 0, cardP) + cardBob).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.84, 1, cardP).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};overflow:hidden;">
        ${renderSparkleStar(10, 14, Math.round(30 * u), theme.accent2, lt, 0.1)}
        ${renderSparkleStar(90, 18, Math.round(28 * u), theme.accent3, lt, 0.6)}
        ${renderSparkleStar(88, 84, Math.round(26 * u), theme.accent, lt, 1.1)}

        <!-- Emblem + Open Source Badge -->
        <div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(14 * u)}px;">
          <div style="width:${Math.round(88 * u)}px;height:${Math.round(88 * u)}px;border-radius:${Math.round(26 * u)}px;background:linear-gradient(135deg, ${theme.accent}, ${theme.accent2});display:flex;align-items:center;justify-content:center;box-shadow:0 16px 38px ${alphaColor(theme.accent, 0.45)};transform:scale(${(logoP * (1 + beat * 0.06)).toFixed(3)}) rotate(${logoRot.toFixed(1)}deg);">
            ${renderIcon(props.logo || props.icon || 'rocket', '#0B0B14', Math.round(46 * u))}
          </div>
          <span style="padding:${Math.round(7 * u)}px ${Math.round(20 * u)}px;border-radius:999px;background:${alphaColor(theme.accent2, 0.2)};border:1.5px solid ${theme.accent2};color:${theme.isLight ? theme.accent : theme.accent2};font-size:${Math.round(20 * u)}px;font-weight:900;letter-spacing:0.08em;">
            ${escapeHtml(badge)}
          </span>
        </div>

        <!-- Giant Title & Subtitle -->
        <div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(10 * u)}px;">
          <div style="font-size:${Math.round((safe.isPortrait ? 68 : 64) * u)}px;font-weight:950;line-height:1.1;letter-spacing:-0.025em;color:${theme.text};text-shadow:0 10px 28px ${theme.shadow};">
            ${escapeHtml(title)}
          </div>
          <div style="font-size:${Math.round((safe.isPortrait ? 27 : 25) * u)}px;font-weight:600;color:${theme.muted};max-width:92%;line-height:1.38;">
            ${escapeHtml(sub)}
          </div>
        </div>

        <!-- Typewriter Command Box with Glowing Border Sweep -->
        <div style="position:relative;width:100%;padding:3px;border-radius:${Math.round(22 * u)}px;background:linear-gradient(90deg, ${theme.accent}, ${theme.accent2} ${borderSweep.toFixed(0)}%, ${theme.accent3});box-shadow:0 14px 36px ${alphaColor(theme.accent, 0.3)};">
          <div style="display:block;text-align:center;padding:${Math.round(18 * u)}px ${Math.round(22 * u)}px;border-radius:${Math.round(19 * u)}px;background:${theme.codeBg};font-family:'Cascadia Mono','Consolas','SF Mono',monospace;font-size:${Math.round((command.length > 42 ? 22 : command.length > 32 ? 24 : safe.isPortrait ? 26 : 27) * u)}px;font-weight:800;line-height:1.42;color:#F8FAFC;overflow-wrap:break-word;word-break:normal;">
            <span style="color:${theme.accent2};margin-right:${Math.round(10 * u)}px;">$</span><span style="color:${theme.accent3};">${escapeHtml(typedCmd)}</span><span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(11 * u)}px;height:${Math.round(25 * u)}px;border-radius:2px;background:${theme.accent};opacity:${cursorOn ? 1 : 0.12};"></span>
          </div>
        </div>

        <!-- Bouncing Pill Badges -->
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(12 * u)}px;width:100%;">
          ${badgesHtml}
        </div>

        <!-- Pulsing Repo / CTA Button with Sweeping Glare -->
        <div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(12 * u)}px;margin-top:${Math.round(4 * u)}px;">
          <div style="position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:${Math.round(14 * u)}px;padding:${Math.round(18 * u)}px ${Math.round(42 * u)}px;border-radius:999px;background:linear-gradient(135deg, ${theme.accent}, ${theme.accent2});color:#0B0B14;font-size:${Math.round((safe.isPortrait ? 31 : 28) * u)}px;font-weight:950;box-shadow:0 18px 44px ${alphaColor(theme.accent, 0.48)};transform:scale(${(ctaP * ctaPulse).toFixed(3)});opacity:${clamp(ctaP * 1.5).toFixed(3)};">
            <div style="position:absolute;top:-20%;left:${glareX.toFixed(1)}%;width:30%;height:150%;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.48), transparent);transform:rotate(22deg);pointer-events:none;"></div>
            ${renderIcon('github', '#0B0B14', Math.round(30 * u))}
            <span>${escapeHtml(cta)}</span>
          </div>
          ${
            repo
              ? `<div style="font-family:'Cascadia Mono','Consolas',monospace;font-size:${Math.round(22 * u)}px;font-weight:700;color:${theme.accent2};opacity:${clamp(ctaP * 1.4).toFixed(3)};">${escapeHtml(repo)}</div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 11. CODE-DIFF: Syntax-highlighted animated diff window with strike & pop-in
// ---------------------------------------------------------------------------
function highlightCodeLine(rawLine, theme) {
  const line = String(rawLine ?? '');
  if (!line) return '&nbsp;';

  const tokenRe =
    /(\/\/.*$|(?<=^|\s)#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(import|export|from|const|let|var|async|await|function|return|if|else|for|while|class|new|try|catch|throw|default|def|fn|pub|struct|impl|use|true|false|null|undefined|npx|node)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)(?=\s*\()/gm;

  let out = '';
  let lastIdx = 0;
  for (const m of line.matchAll(tokenRe)) {
    const idx = m.index ?? 0;
    if (idx > lastIdx) {
      out += escapeHtml(line.slice(lastIdx, idx));
    }
    const full = m[0];
    if (m[1]) {
      out += `<span style="color:#8B9AB5;font-style:italic;">${escapeHtml(full)}</span>`;
    } else if (m[2]) {
      out += `<span style="color:${theme.accent2};">${escapeHtml(full)}</span>`;
    } else if (m[3]) {
      out += `<span style="color:${theme.accent};font-weight:800;">${escapeHtml(full)}</span>`;
    } else if (m[4]) {
      out += `<span style="color:#C084FC;font-weight:700;">${escapeHtml(full)}</span>`;
    } else if (m[5]) {
      out += `<span style="color:#60A5FA;">${escapeHtml(full)}</span>`;
    } else {
      out += escapeHtml(full);
    }
    lastIdx = idx + full.length;
  }
  if (lastIdx < line.length) {
    out += escapeHtml(line.slice(lastIdx));
  }
  return out || '&nbsp;';
}

function renderCodeDiff(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const badge = props.badge || 'CODE DIFF';
  const title = props.title || props.headline || '';
  const sub = props.sub || props.subtitle || '';
  const filename = props.filename || props.file || 'render.mjs';
  const lang = props.lang || (filename.includes('.') ? filename.split('.').pop().toUpperCase() : 'JS');
  const beforeLines = Array.isArray(props.beforeLines)
    ? props.beforeLines
    : Array.isArray(props.before)
      ? props.before
      : Array.isArray(props.removed)
        ? props.removed
        : [
            '// Old heavy pipeline (400MB node_modules)',
            'import { bundle } from "heavy-bundler";',
            'await renderWithWebpack(config);',
          ];
  const afterLines = Array.isArray(props.afterLines)
    ? props.afterLines
    : Array.isArray(props.after)
      ? props.after
      : Array.isArray(props.added)
        ? props.added
        : [
            '// Zero-dep deterministic CodePop ESM',
            'import { renderVideo } from "codepop";',
            'await renderVideo({ storyboardPath: "demo.json", fps: 60 });',
          ];
  const summary = props.summary || props.result || '';

  const totalLines = beforeLines.length + afterLines.length;
  const maxLineLen = Math.max(
    12,
    ...beforeLines.map((l) => String(l).length),
    ...afterLines.map((l) => String(l).length)
  );
  const codeFontSize = Math.round(
    (safe.isPortrait
      ? maxLineLen > 48
        ? 17
        : maxLineLen > 38
          ? 20
          : totalLines > 8
            ? 20
            : 23
      : maxLineLen > 68
        ? 19
        : totalLines > 9
          ? 20
          : 23) * u
  );
  const linePadV = Math.round((totalLines > 8 ? 7 : 10) * u);

  // 3D floating IDE card entrance
  const enterP = spring(lt, { stiffness: 220, damping: 16, delay: 0.04 });
  const rotX = lerp(12, 0, enterP) + floatWave(lt, 1.8, 0.55, 0.2);
  const rotY = lerp(-10, 0, enterP) + floatWave(lt, 2.4, 0.45, 0.9);
  const bobY = floatWave(lt, 5 * u, 0.85, 0.5);

  const strikeStart = duration * 0.24;
  const strikeEnd = duration * 0.44;
  const afterStart = duration * 0.38;
  const afterEnd = duration * 0.68;

  const beforeHtml = beforeLines
    .map((line, i) => {
      const delay = 0.06 + i * 0.06;
      const sp = spring(lt, { stiffness: 280, damping: 17, delay });
      const lineStrikeStart = lerp(strikeStart, strikeEnd - 0.14, i / Math.max(beforeLines.length, 1));
      const strikeP = easeInOutCubic(remap(lt, lineStrikeStart, lineStrikeStart + 0.24));
      const dimOpacity = lerp(1, 0.58, strikeP);
      const slideX = lerp(-26 * u, 0, sp);
      return `
        <div style="position:relative;display:flex;align-items:center;gap:${Math.round(14 * u)}px;padding:${linePadV}px ${Math.round(18 * u)}px;border-radius:${Math.round(10 * u)}px;background:${alphaColor(theme.danger, 0.14)};border-left:4px solid ${alphaColor(theme.danger, 0.88)};font-family:'Cascadia Mono','Consolas','SF Mono',monospace;font-size:${codeFontSize}px;line-height:1.4;color:#F1F5F9;transform:translate3d(${slideX.toFixed(1)}px,0,0);opacity:${(clamp(sp * 1.4) * dimOpacity).toFixed(3)};overflow:hidden;">
          <span style="color:${theme.danger};font-weight:900;width:${Math.round(24 * u)}px;text-align:center;flex-shrink:0;">−</span>
          <span style="position:relative;flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:break-word;">${highlightCodeLine(line, theme)}<span style="position:absolute;left:0;top:50%;transform:translateY(-50%);height:${Math.round(3 * u)}px;width:${(strikeP * 100).toFixed(1)}%;background:linear-gradient(90deg, ${theme.danger}, #FF9E80);box-shadow:0 0 12px ${theme.danger};border-radius:999px;pointer-events:none;"></span></span>
        </div>
      `;
    })
    .join('');

  const cursorOn = Math.floor(lt * 5.2) % 2 === 0;
  const afterStep = (afterEnd - afterStart) / Math.max(afterLines.length, 1);
  const afterHtml = afterLines
    .map((line, i) => {
      const delay = afterStart + i * afterStep;
      const sp = popScale(lt, delay);
      const visible = lt >= delay;
      const slideX = lerp(34 * u, 0, clamp(sp, 0, 1.15));
      const isLast = i === afterLines.length - 1;
      const glowPulse = isLast ? 0.22 + beat * 0.14 : 0.16;
      return `
        <div style="position:relative;display:flex;align-items:center;gap:${Math.round(14 * u)}px;padding:${linePadV}px ${Math.round(18 * u)}px;border-radius:${Math.round(10 * u)}px;background:${alphaColor(theme.success, glowPulse)};border-left:4px solid ${theme.success};box-shadow:inset 4px 0 22px ${alphaColor(theme.success, 0.22)};font-family:'Cascadia Mono','Consolas','SF Mono',monospace;font-size:${codeFontSize}px;line-height:1.4;color:#F8FAFC;transform:translate3d(${slideX.toFixed(1)}px,0,0) scale(${(visible ? lerp(0.92, 1, clamp(sp, 0, 1.06)) : 0.92).toFixed(3)});opacity:${visible ? clamp(sp * 1.5).toFixed(3) : '0'};overflow:hidden;">
          <span style="color:${theme.success};font-weight:950;width:${Math.round(24 * u)}px;text-align:center;flex-shrink:0;">+</span>
          <span style="flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:break-word;">${highlightCodeLine(line, theme)}${
            isLast && visible
              ? `<span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(10 * u)}px;height:${Math.round(codeFontSize * 1.08)}px;border-radius:2px;background:${theme.success};opacity:${cursorOn ? 1 : 0.15};box-shadow:0 0 12px ${theme.success};"></span>`
              : ''
          }</span>
        </div>
      `;
    })
    .join('');

  const sumDelay = Math.max(afterEnd + 0.06, duration * 0.7);
  const sumP = popScale(lt, sumDelay);
  const sumBob = floatWave(lt, 4 * u, 1.35, 0.7);
  const sheenX = ((lt * 44) % 160) - 30;

  return `
    <div class="cp-scene cp-scene-code-diff" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1300px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.success })}

      <div style="position:relative;width:${safe.isPortrait ? '100%' : '88%'};border-radius:${Math.round(28 * u)}px;background:${theme.codeBg};border:2px solid ${alphaColor(theme.accent2, 0.48)};box-shadow:0 32px 76px ${theme.shadow}, 0 0 42px ${alphaColor(theme.success, 0.18)};overflow:hidden;transform:translate3d(0,${(lerp(40 * u, 0, enterP) + bobY).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.88, 1, enterP).toFixed(3)});opacity:${clamp(enterP * 1.45).toFixed(3)};">
        <div style="position:absolute;top:-30%;left:${sheenX.toFixed(1)}%;width:22%;height:170%;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.055), transparent);transform:rotate(20deg);pointer-events:none;z-index:2;"></div>

        <!-- IDE Diff Header -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(12 * u)}px;padding:${Math.round(16 * u)}px ${Math.round(22 * u)}px;background:rgba(255,255,255,0.045);border-bottom:1px solid rgba(255,255,255,0.1);">
          <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;">
            <span style="width:${Math.round(14 * u)}px;height:${Math.round(14 * u)}px;border-radius:50%;background:#FF5F56;"></span>
            <span style="width:${Math.round(14 * u)}px;height:${Math.round(14 * u)}px;border-radius:50%;background:#FFBD2E;"></span>
            <span style="width:${Math.round(14 * u)}px;height:${Math.round(14 * u)}px;border-radius:50%;background:#27C93F;"></span>
            <span style="margin-left:${Math.round(8 * u)}px;padding:${Math.round(4 * u)}px ${Math.round(14 * u)}px;border-radius:${Math.round(10 * u)}px;background:rgba(255,255,255,0.08);font-family:'Cascadia Mono','Consolas',monospace;font-size:${Math.round(20 * u)}px;font-weight:800;color:#F8FAFC;">${escapeHtml(filename)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;font-family:'Cascadia Mono','Consolas',monospace;font-size:${Math.round(19 * u)}px;font-weight:900;">
            <span style="padding:${Math.round(4 * u)}px ${Math.round(10 * u)}px;border-radius:8px;background:${alphaColor(theme.danger, 0.2)};color:${theme.danger};">-${beforeLines.length}</span>
            <span style="padding:${Math.round(4 * u)}px ${Math.round(10 * u)}px;border-radius:8px;background:${alphaColor(theme.success, 0.22)};color:${theme.success};">+${afterLines.length}</span>
            <span style="padding:${Math.round(4 * u)}px ${Math.round(10 * u)}px;border-radius:8px;background:rgba(255,255,255,0.08);color:rgba(248,250,252,0.72);">${escapeHtml(lang)}</span>
          </div>
        </div>

        <!-- Diff Body -->
        <div style="padding:${Math.round(20 * u)}px ${Math.round(22 * u)}px;display:flex;flex-direction:column;gap:${Math.round(9 * u)}px;">
          ${beforeHtml}
          <div style="height:1px;margin:${Math.round(4 * u)}px 0;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent);"></div>
          ${afterHtml}
        </div>
      </div>

      ${
        summary
          ? `<div style="margin-top:${Math.round(22 * u)}px;display:inline-flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${Math.round(14 * u)}px ${Math.round(30 * u)}px;border-radius:999px;background:linear-gradient(135deg, ${theme.success}, ${theme.accent2});color:#081214;font-size:${Math.round((safe.isPortrait ? 28 : 26) * u)}px;font-weight:950;box-shadow:0 16px 38px ${alphaColor(theme.success, 0.42)};transform:translate3d(0,${sumBob.toFixed(1)}px,0) scale(${(sumP * (1 + beat * 0.05)).toFixed(3)});opacity:${clamp(sumP * 1.5).toFixed(3)};">
              ${renderIcon('sparkle', '#081214', Math.round(24 * u))}
              <span>${escapeHtml(summary)}</span>
            </div>`
          : ''
      }
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 12. TIMELINE-STEPS: Animated glowing SVG roadmap spine + popping milestones
// ---------------------------------------------------------------------------
function renderTimelineSteps(ctx) {
  const { scene, lt, duration, beat, theme, safe } = ctx;
  const props = scene.props || {};
  const u = safe.u;

  const badge = props.badge || 'ROADMAP';
  const title = props.title || props.headline || 'How It Works';
  const sub = props.subtitle || props.sub || '';
  const rawSteps =
    Array.isArray(props.steps) && props.steps.length
      ? props.steps
      : Array.isArray(props.items) && props.items.length
        ? props.items
        : [
            { step: '01', title: 'Write JSON', desc: 'Pick from 12 bouncy kinetic scene presets', icon: 'code' },
            { step: '02', title: 'Auto Voice + Beats', desc: 'Voiceover reflows timing & syncs beat energy', icon: 'music' },
            { step: '03', title: 'Preview Live', desc: 'Scrub timeline & edit live in CodePop Studio', icon: 'sparkle' },
            { step: '04', title: 'Export 60fps', desc: 'Ship crisp MP4, compact GIF & .srt captions', icon: 'rocket' },
          ];
  const steps = rawSteps.slice(0, 6);
  const count = steps.length;
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC', '#FF7B54'];

  const spineStart = 0.1;
  const spineEnd = Math.max(0.9, duration * 0.78);
  const spineProg = easeInOutCubic(remap(lt, spineStart, spineEnd));
  const useVertical = safe.isPortrait || (safe.isSquare && count >= 4);

  if (useVertical) {
    // Portrait / dense square: Left glowing SVG vertical spine + right popping milestone cards
    const compact = count >= 5;
    const vbW = 90;
    const vbH = 1000;
    const yStart = vbH / (count * 2);
    const yEnd = vbH - yStart;
    const spineLen = Math.max(1, yEnd - yStart);
    const tipY = lerp(yStart, yEnd, spineProg);

    const nodesSvg = steps
      .map((s, i) => {
        const col = s.accent || s.color || palette[i % palette.length];
        const frac = count === 1 ? 0 : i / (count - 1);
        const cy = lerp(yStart, yEnd, frac);
        const reachTime = lerp(spineStart, spineEnd, frac);
        const reached = lt >= reachTime;
        const done = lt >= reachTime + 0.18;
        const nodePop = popScale(lt, Math.max(0.02, reachTime - 0.06));
        const checkPop = popScale(lt, reachTime + 0.14);
        const ringPulse = reached ? 28 + beat * 8 : 22;

        return `
          <g transform="translate(45, ${cy.toFixed(1)})">
            <circle r="${ringPulse.toFixed(1)}" fill="${alphaColor(col, reached ? 0.24 : 0.08)}"/>
            <circle r="21" fill="${done ? theme.success : theme.surfaceStrong}" stroke="${done ? theme.success : col}" stroke-width="3.5" transform="scale(${clamp(nodePop, 0.2, 1.25).toFixed(3)})"/>
            ${
              done
                ? `<g transform="scale(${checkPop.toFixed(3)})"><path d="M -8 0 L -2 6 L 9 -6" fill="none" stroke="#061210" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`
                : `<text y="7" text-anchor="middle" fill="${theme.text}" font-size="18" font-weight="900" font-family="'Cascadia Mono','Consolas',monospace">${escapeHtml(s.step || String(i + 1))}</text>`
            }
          </g>
        `;
      })
      .join('');

    const cardsHtml = steps
      .map((s, i) => {
        const col = s.accent || s.color || palette[i % palette.length];
        const frac = count === 1 ? 0 : i / (count - 1);
        const reachTime = lerp(spineStart, spineEnd, frac);
        const p = spring(lt, { stiffness: 250, damping: 16, delay: Math.max(0.04, reachTime - 0.04) });
        const done = lt >= reachTime + 0.14;
        const bob = floatWave(lt, 3.2 * u, 1.05 + (i % 3) * 0.15, i * 1.1);
        const slideX = lerp(42 * u, 0, p);
        const stepLabel = s.step || `STEP ${String(i + 1).padStart(2, '0')}`;

        return `
          <div style="flex:1;min-height:0;display:flex;align-items:center;gap:${Math.round((compact ? 14 : 18) * u)}px;padding:${Math.round((compact ? 14 : 20) * u)}px ${Math.round(22 * u)}px;border-radius:${Math.round(22 * u)}px;background:${done ? theme.surfaceStrong : theme.surface};border:2px solid ${done ? alphaColor(col, 0.85) : theme.border};box-shadow:0 16px 36px ${theme.shadow}, 0 0 ${done ? Math.round(22 * u) : 0}px ${alphaColor(col, 0.26)};transform:translate3d(${slideX.toFixed(1)}px,${bob.toFixed(1)}px,0) scale(${lerp(0.88, 1, p).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};">
            <div style="width:${Math.round((compact ? 54 : 62) * u)}px;height:${Math.round((compact ? 54 : 62) * u)}px;border-radius:${Math.round(16 * u)}px;background:${alphaColor(col, 0.2)};border:1.5px solid ${alphaColor(col, 0.65)};display:flex;align-items:center;justify-content:center;flex-shrink:0;transform:scale(${(1 + (done ? beat * 0.05 : 0)).toFixed(3)});">
              ${renderIcon(s.icon || 'sparkle', col, Math.round((compact ? 26 : 30) * u))}
            </div>
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:${Math.round(4 * u)}px;">
              <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;flex-wrap:wrap;">
                <span style="padding:${Math.round(2 * u)}px ${Math.round(10 * u)}px;border-radius:999px;background:${alphaColor(col, 0.22)};color:${theme.isLight ? col : theme.text};font-family:'Cascadia Mono','Consolas',monospace;font-size:${Math.round(16 * u)}px;font-weight:900;">${escapeHtml(stepLabel)}</span>
                <span style="font-size:${Math.round((compact ? 26 : 30) * u)}px;font-weight:900;color:${theme.text};line-height:1.18;">${escapeHtml(s.title || `Step ${i + 1}`)}</span>
              </div>
              ${s.desc || s.subtitle ? `<div style="font-size:${Math.round((compact ? 20 : 23) * u)}px;font-weight:600;color:${theme.muted};line-height:1.3;">${escapeHtml(s.desc || s.subtitle)}</div>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="cp-scene cp-scene-timeline-steps" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;">
        ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2 })}
        <div style="position:relative;width:100%;flex:1;min-height:0;display:flex;align-items:stretch;gap:${Math.round(14 * u)}px;">
          <div style="width:${Math.round(78 * u)}px;flex-shrink:0;display:flex;">
            <svg viewBox="0 0 ${vbW} ${vbH}" preserveAspectRatio="none" style="width:100%;height:100%;overflow:visible;">
              <defs>
                <linearGradient id="ts-vgrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stop-color="${theme.accent}"/>
                  <stop offset="50%" stop-color="${theme.accent2}"/>
                  <stop offset="100%" stop-color="${theme.success}"/>
                </linearGradient>
              </defs>
              <line x1="45" y1="${yStart.toFixed(1)}" x2="45" y2="${yEnd.toFixed(1)}" stroke="${theme.border}" stroke-width="6" stroke-linecap="round"/>
              <line x1="45" y1="${yStart.toFixed(1)}" x2="45" y2="${yEnd.toFixed(1)}" stroke="url(#ts-vgrad)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${spineLen.toFixed(1)}" stroke-dashoffset="${(spineLen * (1 - spineProg)).toFixed(1)}"/>
              <circle cx="45" cy="${tipY.toFixed(1)}" r="${(12 + beat * 5).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.38)}"/>
              <circle cx="45" cy="${tipY.toFixed(1)}" r="6" fill="#FFFFFF"/>
              ${nodesSvg}
            </svg>
          </div>
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.round((compact ? 12 : 18) * u)}px;">
            ${cardsHtml}
          </div>
        </div>
      </div>
    `;
  }

  // Landscape (16:9) / 2-3 step square: Sleek horizontal glowing SVG spine + card columns below!
  const vbW = 1600;
  const vbH = 128;
  const xStart = vbW / (count * 2);
  const xEnd = vbW - xStart;
  const spineLen = Math.max(1, xEnd - xStart);
  const tipX = lerp(xStart, xEnd, spineProg);

  const nodesSvg = steps
    .map((s, i) => {
      const col = s.accent || s.color || palette[i % palette.length];
      const frac = count === 1 ? 0 : i / (count - 1);
      const cx = lerp(xStart, xEnd, frac);
      const reachTime = lerp(spineStart, spineEnd, frac);
      const reached = lt >= reachTime;
      const done = lt >= reachTime + 0.16;
      const nodePop = popScale(lt, Math.max(0.02, reachTime - 0.06));
      const checkPop = popScale(lt, reachTime + 0.12);
      const stemP = easeOutCubic(remap(lt, reachTime, reachTime + 0.22));
      const ringR = reached ? 34 + beat * 9 : 26;

      return `
        <g transform="translate(${cx.toFixed(1)}, 54)">
          <line x1="0" y1="24" x2="0" y2="${(24 + 50 * stemP).toFixed(1)}" stroke="${col}" stroke-width="3.5" stroke-dasharray="6 5" opacity="${(stemP * 0.85).toFixed(2)}"/>
          <circle r="${ringR.toFixed(1)}" fill="${alphaColor(col, reached ? 0.26 : 0.08)}"/>
          <circle r="24" fill="${done ? theme.success : theme.surfaceStrong}" stroke="${done ? theme.success : col}" stroke-width="4" transform="scale(${clamp(nodePop, 0.2, 1.25).toFixed(3)})"/>
          ${
            done
              ? `<g transform="scale(${checkPop.toFixed(3)})"><path d="M -9 0 L -2 7 L 10 -7" fill="none" stroke="#061210" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g>`
              : `<text y="8" text-anchor="middle" fill="${theme.text}" font-size="20" font-weight="900" font-family="'Cascadia Mono','Consolas',monospace">${escapeHtml(s.step || String(i + 1))}</text>`
          }
        </g>
      `;
    })
    .join('');

  const cardsHtml = steps
    .map((s, i) => {
      const col = s.accent || s.color || palette[i % palette.length];
      const frac = count === 1 ? 0 : i / (count - 1);
      const reachTime = lerp(spineStart, spineEnd, frac);
      const p = spring(lt, { stiffness: 250, damping: 16, delay: Math.max(0.04, reachTime - 0.03) });
      const done = lt >= reachTime + 0.14;
      const bob = floatWave(lt, 4.5 * u, 1.0 + i * 0.14, i * 1.15);
      const liftY = lerp(38 * u, 0, p);
      const stepLabel = s.step || `STEP ${String(i + 1).padStart(2, '0')}`;
      const dense = count >= 5;

      return `
        <div style="display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(14 * u)}px;padding:${Math.round((dense ? 22 : 26) * u)}px ${Math.round((dense ? 20 : 24) * u)}px;border-radius:${Math.round(24 * u)}px;background:${done ? theme.surfaceStrong : theme.surface};border:2px solid ${done ? alphaColor(col, 0.88) : theme.border};box-shadow:0 20px 44px ${theme.shadow}, 0 0 ${done ? Math.round(24 * u) : 0}px ${alphaColor(col, 0.25)};transform:translate3d(0,${(liftY + bob).toFixed(1)}px,0) scale(${lerp(0.86, 1, p).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};">
          <div style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;">
            <div style="width:${Math.round((dense ? 54 : 62) * u)}px;height:${Math.round((dense ? 54 : 62) * u)}px;border-radius:${Math.round(16 * u)}px;background:${alphaColor(col, 0.2)};border:1.5px solid ${alphaColor(col, 0.7)};display:flex;align-items:center;justify-content:center;transform:scale(${(1 + (done ? beat * 0.05 : 0)).toFixed(3)});">
              ${renderIcon(s.icon || 'sparkle', col, Math.round((dense ? 28 : 32) * u))}
            </div>
            <span style="padding:${Math.round(4 * u)}px ${Math.round(12 * u)}px;border-radius:999px;background:${alphaColor(col, 0.2)};color:${theme.isLight ? col : theme.text};font-family:'Cascadia Mono','Consolas',monospace;font-size:${Math.round(17 * u)}px;font-weight:900;">${escapeHtml(stepLabel)}</span>
          </div>
          <div style="font-size:${Math.round((dense ? 26 : 30) * u)}px;font-weight:950;color:${theme.text};line-height:1.2;">${escapeHtml(s.title || `Step ${i + 1}`)}</div>
          ${s.desc || s.subtitle ? `<div style="font-size:${Math.round((dense ? 19 : 22) * u)}px;font-weight:600;color:${theme.muted};line-height:1.38;">${escapeHtml(s.desc || s.subtitle)}</div>` : ''}
        </div>
      `;
    })
    .join('');

  return `
    <div class="cp-scene cp-scene-timeline-steps" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(14 * u)}px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2 })}
      <div style="width:100%;height:${Math.round(118 * u)}px;flex-shrink:0;">
        <svg viewBox="0 0 ${vbW} ${vbH}" style="width:100%;height:100%;overflow:visible;">
          <defs>
            <linearGradient id="ts-hgrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="${theme.accent}"/>
              <stop offset="50%" stop-color="${theme.accent2}"/>
              <stop offset="100%" stop-color="${theme.success}"/>
            </linearGradient>
          </defs>
          <line x1="${xStart.toFixed(1)}" y1="54" x2="${xEnd.toFixed(1)}" y2="54" stroke="${theme.border}" stroke-width="7" stroke-linecap="round"/>
          <line x1="${xStart.toFixed(1)}" y1="54" x2="${xEnd.toFixed(1)}" y2="54" stroke="url(#ts-hgrad)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${spineLen.toFixed(1)}" stroke-dashoffset="${(spineLen * (1 - spineProg)).toFixed(1)}"/>
          <circle cx="${tipX.toFixed(1)}" cy="54" r="${(14 + beat * 6).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.4)}"/>
          <circle cx="${tipX.toFixed(1)}" cy="54" r="7" fill="#FFFFFF"/>
          ${nodesSvg}
        </svg>
      </div>
      <div style="width:100%;display:grid;grid-template-columns:repeat(${count}, minmax(0, 1fr));gap:${Math.round(18 * u)}px;align-items:stretch;">
        ${cardsHtml}
      </div>
    </div>
  `;
}

const RENDERERS = {
  'hook-burst': renderHookBurst,
  'chat-clash': renderChatClash,
  'terminal-pop': renderTerminalPop,
  'vector-flow': renderVectorFlow,
  'bento-cards': renderBentoCards,
  'before-after': renderBeforeAfter,
  'counter-surge': renderCounterSurge,
  'media-stage': renderMediaStage,
  'kinetic-quote': renderKineticQuote,
  'cta-finale': renderCtaFinale,
  'code-diff': renderCodeDiff,
  'timeline-steps': renderTimelineSteps,
};

/**
 * Main entry point: renders any of the 12 CodePop scene types deterministically.
 * @param {object} ctx { scene, lt, duration, progress, width, height, aspect, theme, beat, assets, isPortrait }
 * @returns {string} HTML+SVG markup string
 */
export function renderScene(ctx = {}) {
  const scene = ctx.scene || { type: 'hook-burst', props: {} };
  const width = Number(ctx.width) || 1080;
  const height = Number(ctx.height) || 1920;
  const duration = Math.max(0.1, Number(ctx.duration ?? scene.duration) || 3);
  const lt = clamp(Number(ctx.lt) || 0, 0, duration);
  const progress = ctx.progress !== undefined ? clamp(Number(ctx.progress), 0, 1) : clamp(lt / duration, 0, 1);
  const beat = clamp(Number(ctx.beat) || 0, 0, 1);
  const theme = getTheme(ctx.theme);
  const safe = getSafeFrame(width, height);
  const fullCtx = {
    scene,
    lt,
    duration,
    progress,
    width,
    height,
    aspect: ctx.aspect || (safe.isPortrait ? '9:16' : safe.isSquare ? '1:1' : '16:9'),
    theme,
    beat,
    assets: ctx.assets || {},
    isPortrait: ctx.isPortrait !== undefined ? Boolean(ctx.isPortrait) : safe.isPortrait,
    safe,
  };

  const fn = RENDERERS[scene.type] || renderHookBurst;
  return fn(fullCtx);
}
