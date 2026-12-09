// Shared deterministic SVG, text, layout, header, and card primitives for CodePop scenes
// Zero dependencies, 100% pure functions of inputs (no Date.now, no Math.random, no CSS @keyframes)

import { clamp, lerp, spring, popScale, floatWave, wiggle } from './spring.mjs';
import { getTheme } from './themes.mjs';
import { resolveStyleConfig } from './styles.mjs';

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
  const w = Number.isFinite(Number(width)) && Number(width) > 0 ? Number(width) : 1080;
  const h = Number.isFinite(Number(height)) && Number(height) > 0 ? Number(height) : 1920;
  const isPortrait = h > w;
  const isSquare = Math.abs(w - h) < 40;
  const u = Math.min(w, h) / 1080;

  if (isPortrait) {
    const top = Math.round(166 * (h / 1920));
    const right = Math.round(104 * (w / 1080));
    const left = Math.round(52 * (w / 1080));
    const bottom = Math.round(496 * (h / 1920));
    return {
      isPortrait: true,
      isSquare: false,
      u,
      top,
      right,
      left,
      bottom,
      width: w - left - right,
      height: h - top - bottom,
      captionTop: Math.round(h * 0.775),
      captionLeft: Math.round(46 * (w / 1080)),
      captionRight: Math.round(104 * (w / 1080)),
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
      width: w - side * 2,
      height: h - top - bottom,
      captionTop: Math.round(h - 150 * u),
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
    width: w - side * 2,
    height: h - top - bottom,
    captionTop: Math.round(h - 138 * u),
    captionLeft: Math.round(140 * u),
    captionRight: Math.round(140 * u),
  };
}

/**
 * Splits English + CJK headlines into punchy pop-in tokens while preserving
 * atomic words, numbers, slash commands, and inline emphasis markers.
 */
export function tokenizeKineticText(text) {
  const raw = String(text ?? '').trim();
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

export function isHighlightToken(token) {
  if (!token) return false;
  return (
    /^\*\*.*\*\*$/.test(token) ||
    /^`.*`$/.test(token) ||
    /^\/[a-zA-Z0-9_-]+/.test(token) ||
    /\d+[%+xX倍秒分点]?/.test(token) ||
    /^(0%|AI|CDP|60fps|100%|OK|PRO|FREE|NEW)$/i.test(token)
  );
}

export function stripEmphasis(token) {
  return String(token ?? '')
    .replace(/^\*\*(.*)\*\*$/, '$1')
    .replace(/^`(.*)`$/, '$1');
}

export function alphaColor(hex, alpha = 1) {
  const a = Number.isFinite(Number(alpha)) ? clamp(Number(alpha), 0, 1) : 1;
  if (typeof hex !== 'string') return `rgba(255,255,255,${a})`;
  const trimmed = hex.trim();
  if (trimmed.startsWith('rgba') || trimmed.startsWith('rgb')) return trimmed;
  const clean = trimmed.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r},${g},${b},${a})`;
    }
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r},${g},${b},${a})`;
    }
  }
  return trimmed || `rgba(255,255,255,${a})`;
}

export const SVG_ICONS = Object.freeze({
  sparkle:
    '<path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" fill="currentColor"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor"/>',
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
  x: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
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
});

export function renderIcon(icon, color = 'currentColor', size = 28) {
  const s = Number.isFinite(Number(size)) && Number(size) > 0 ? Math.round(Number(size)) : 28;
  const col = color || 'currentColor';
  if (!icon) {
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle;color:${col};flex-shrink:0;">${SVG_ICONS.sparkle}</svg>`;
  }
  const key = String(icon).trim().toLowerCase();
  if (SVG_ICONS[key]) {
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle;color:${col};flex-shrink:0;">${SVG_ICONS[key]}</svg>`;
  }
  return `<span style="display:inline-flex;align-items:center;justify-content:center;font-size:${Math.round(s * 0.92)}px;line-height:1;flex-shrink:0;">${escapeHtml(icon)}</span>`;
}

export function renderSvgIconPaths(icon, cx, cy, size, color) {
  const x = Number.isFinite(Number(cx)) ? Number(cx) : 0;
  const y = Number.isFinite(Number(cy)) ? Number(cy) : 0;
  const s = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 24;
  const col = color || 'currentColor';
  const key = String(icon || 'sparkle').trim().toLowerCase();
  if (SVG_ICONS[key]) {
    const scale = s / 24;
    return `<g transform="translate(${(x - s / 2).toFixed(1)}, ${(y - s / 2).toFixed(1)}) scale(${scale.toFixed(3)})" style="color:${col}">${SVG_ICONS[key]}</g>`;
  }
  return `<text x="${x.toFixed(1)}" y="${(y + s * 0.34).toFixed(1)}" text-anchor="middle" font-size="${Math.round(s * 0.9)}" fill="${col}">${escapeHtml(icon)}</text>`;
}

export function renderSparkleStar(x, y, size, color, t, seed) {
  const px = Number.isFinite(Number(x)) ? Number(x) : 50;
  const py = Number.isFinite(Number(y)) ? Number(y) : 50;
  const sz = Number.isFinite(Number(size)) && Number(size) > 0 ? Math.round(Number(size)) : 20;
  const time = Number.isFinite(Number(t)) ? Number(t) : 0;
  const sd = Number.isFinite(Number(seed)) ? Number(seed) : 0;
  const col = color || '#FFD23F';
  const pulse = 0.55 + 0.45 * Math.sin(time * 5.2 + sd * 6.28);
  const rot = (time * 36 + sd * 180) % 360;
  return `
    <svg width="${sz}" height="${sz}" viewBox="0 0 24 24" style="position:absolute;left:${px}%;top:${py}%;transform:translate(-50%,-50%) scale(${pulse.toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${(0.45 + pulse * 0.55).toFixed(3)};pointer-events:none;filter:drop-shadow(0 0 8px ${col});">
      <path d="M12 1l2.8 8.2L23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8L12 1z" fill="${col}"/>
    </svg>
  `;
}

function getFlexAlign(align) {
  if (align === 'left') return 'flex-start';
  if (align === 'right') return 'flex-end';
  return 'center';
}

export function renderTopHeader({
  badge,
  title,
  sub,
  lt = 0,
  beat = 0,
  theme,
  safe,
  accent,
  align,
  styleConfig,
} = {}) {
  const resolvedTheme = getTheme(theme);
  const sc = resolveStyleConfig(styleConfig, resolvedTheme);
  const safeFrame = safe || getSafeFrame(1080, 1920);
  const u = Number.isFinite(Number(safeFrame.u)) ? Number(safeFrame.u) : 1;
  const t = Number.isFinite(Number(lt)) ? Number(lt) : 0;
  const b = clamp(Number(beat) || 0, 0, 1);
  const accentCol = accent || resolvedTheme.accent;
  const effectiveAlign = align || sc.spec.headerAlignDefault || 'center';
  const flexAlign = getFlexAlign(effectiveAlign);
  const parts = [];

  if (sc.style === 'swiss-editorial') {
    if (badge) {
      const p = spring(t, { stiffness: 260, damping: 24, delay: 0.02 });
      parts.push(`
        <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(5 * u)}px ${Math.round(12 * u)}px;border-radius:${Math.round(sc.spec.badgeRadius * u)}px;background:${sc.palette.badgeBg};border:1px solid ${alphaColor(accentCol, 0.48)};color:${sc.palette.kickerColor};font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;transform:translate3d(0,${lerp(10 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.4).toFixed(3)};">
          <span style="width:${Math.round(8 * u)}px;height:${Math.round(8 * u)}px;border-radius:1px;background:${accentCol};"></span>
          <span>${escapeHtml(badge)}</span>
        </div>
      `);
    }
    if (title) {
      const p = spring(t, { stiffness: 250, damping: 24, delay: 0.07 });
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 52 : 48) * u)}px;font-weight:800;line-height:1.09;color:${resolvedTheme.text};letter-spacing:-0.03em;transform:translate3d(0,${lerp(18 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.4).toFixed(3)};">
          ${escapeHtml(title)}
        </div>
      `);
    }
    if (sub) {
      const p = spring(t, { stiffness: 230, damping: 24, delay: 0.14 });
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 25 : 23) * u)}px;font-weight:500;line-height:1.38;color:${resolvedTheme.muted};max-width:92%;transform:translate3d(0,${lerp(12 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.35).toFixed(3)};">
          ${escapeHtml(sub)}
        </div>
      `);
    }
    if (!parts.length) return '';
    const ruleP = spring(t, { stiffness: 220, damping: 26, delay: 0.12 });
    const ruleOrigin =
      effectiveAlign === 'left' ? 'left center' : effectiveAlign === 'right' ? 'right center' : 'center center';
    parts.push(`
      <div style="width:100%;height:${Math.max(1, Math.round(1.5 * u))}px;background:${sc.palette.ruleColor};position:relative;margin-top:${Math.round(4 * u)}px;transform-origin:${ruleOrigin};transform:scaleX(${clamp(ruleP, 0, 1).toFixed(3)});">
        <span style="position:absolute;top:0;${effectiveAlign === 'right' ? 'right:0' : 'left:0'};width:${Math.round(76 * u)}px;height:${Math.max(2, Math.round(3 * u))}px;background:${accentCol};transform:translateY(-25%);"></span>
      </div>
    `);
  } else if (sc.style === 'neo-brutal') {
    if (badge) {
      const p = popScale(t, 0.02);
      const tilt = -2.2 + wiggle(t, 1.4, 3.2, 0.1) * (t < 0.5 ? 1 : 0.2);
      parts.push(`
        <div style="display:inline-flex;align-items:center;gap:${Math.round(9 * u)}px;padding:${Math.round(8 * u)}px ${Math.round(18 * u)}px;border-radius:${Math.round(sc.spec.badgeRadius * u)}px;background:${sc.palette.badgeBg};border:${Math.round(2.5 * u)}px solid ${sc.palette.border};color:${sc.palette.badgeText};font-family:${sc.spec.fontDisplay};font-size:${Math.round(22 * u)}px;font-weight:900;letter-spacing:0.04em;text-transform:uppercase;box-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};transform:scale(${clamp(p, 0, 1.15).toFixed(3)}) rotate(${tilt.toFixed(2)}deg);opacity:${clamp(p * 1.5).toFixed(3)};">
          <span style="width:${Math.round(10 * u)}px;height:${Math.round(10 * u)}px;border-radius:2px;background:${accentCol};border:1.5px solid ${sc.palette.border};"></span>
          <span>${escapeHtml(badge)}</span>
        </div>
      `);
    }
    if (title) {
      const p = spring(t, { stiffness: 310, damping: 16, delay: 0.07 });
      const shOff = Math.round(4 * u);
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 52 : 48) * u)}px;font-weight:900;line-height:1.12;color:${resolvedTheme.text};letter-spacing:-0.025em;text-shadow:${shOff}px ${shOff}px 0 ${sc.palette.shadowColor};transform:translate3d(0,${lerp(24 * u, 0, p).toFixed(1)}px,0) scale(${lerp(0.92, 1, p).toFixed(3)});opacity:${clamp(p * 1.4).toFixed(3)};">
          ${escapeHtml(title)}
        </div>
      `);
    }
    if (sub) {
      const p = spring(t, { stiffness: 250, damping: 18, delay: 0.16 });
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 26 : 24) * u)}px;font-weight:700;line-height:1.34;color:${resolvedTheme.muted};max-width:92%;transform:translate3d(0,${lerp(16 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.35).toFixed(3)};">
          ${escapeHtml(sub)}
        </div>
      `);
    }
  } else if (sc.style === 'retro-crt') {
    const crtAccent = resolvedTheme.isLight ? accentCol : resolvedTheme.accent2 || accentCol;
    if (badge) {
      const p = spring(t, { stiffness: 320, damping: 24, delay: 0.02 });
      const blink = Math.floor(t * 2.8) % 2 === 0 ? 1 : 0.35;
      parts.push(`
        <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(6 * u)}px ${Math.round(14 * u)}px;border-radius:${Math.round(sc.spec.badgeRadius * u)}px;background:${sc.palette.badgeBg};border:${Math.max(1, Math.round(1.5 * u))}px solid ${sc.palette.border};color:${sc.palette.badgeText};font-family:${sc.spec.fontMono};font-size:${Math.round(20 * u)}px;font-weight:800;letter-spacing:0.06em;box-shadow:0 0 ${Math.round(12 * u)}px ${sc.palette.glowColor};transform:translate3d(${lerp(-14 * u, 0, p).toFixed(1)}px,0,0);opacity:${clamp(p * 1.5).toFixed(3)};">
          <span style="width:${Math.round(8 * u)}px;height:${Math.round(14 * u)}px;background:${crtAccent};opacity:${blink.toFixed(2)};"></span>
          <span>[SYS // ${escapeHtml(badge)}]</span>
        </div>
      `);
    }
    if (title) {
      const p = spring(t, { stiffness: 290, damping: 24, delay: 0.08 });
      const textGlow = resolvedTheme.isLight
        ? 'none'
        : `0 0 ${Math.round((12 + b * 8) * u)}px ${alphaColor(crtAccent, 0.36)}`;
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 47 : 44) * u)}px;font-weight:800;line-height:1.15;color:${resolvedTheme.text};letter-spacing:-0.015em;text-shadow:${textGlow};transform:translate3d(0,${lerp(16 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.4).toFixed(3)};">
          <span style="color:${crtAccent};margin-right:${Math.round(8 * u)}px;">&gt;</span>${escapeHtml(title)}
        </div>
      `);
    }
    if (sub) {
      const p = spring(t, { stiffness: 250, damping: 24, delay: 0.15 });
      parts.push(`
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round((safeFrame.isPortrait ? 23 : 21) * u)}px;font-weight:600;line-height:1.4;color:${resolvedTheme.muted};max-width:94%;transform:translate3d(0,${lerp(12 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.35).toFixed(3)};">
          // ${escapeHtml(sub)}
        </div>
      `);
    }
  } else if (sc.style === 'keynote-aurora') {
    if (badge) {
      const p = spring(t, { stiffness: 210, damping: 24, delay: 0.02 });
      parts.push(`
        <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(7 * u)}px ${Math.round(18 * u)}px;border-radius:999px;background:${sc.palette.badgeBg};border:1px solid ${sc.palette.badgeBorder};backdrop-filter:blur(${Math.round(sc.spec.blurPx * u)}px);-webkit-backdrop-filter:blur(${Math.round(sc.spec.blurPx * u)}px);color:${sc.palette.badgeText};font-family:${sc.spec.fontDisplay};font-size:${Math.round(21 * u)}px;font-weight:600;letter-spacing:0.05em;transform:translate3d(0,${lerp(12 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.35).toFixed(3)};">
          <span style="width:${Math.round(7 * u)}px;height:${Math.round(7 * u)}px;border-radius:50%;background:${accentCol};"></span>
          <span>${escapeHtml(badge)}</span>
        </div>
      `);
    }
    if (title) {
      const p = spring(t, { stiffness: 190, damping: 24, delay: 0.08 });
      const gradEnd = resolvedTheme.isLight ? accentCol : resolvedTheme.accent2 || accentCol;
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 54 : 50) * u)}px;font-weight:700;line-height:1.12;letter-spacing:-0.028em;color:${resolvedTheme.text};background:linear-gradient(135deg, ${resolvedTheme.text} 32%, ${gradEnd} 135%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;transform:translate3d(0,${lerp(20 * u, 0, p).toFixed(1)}px,0) scale(${lerp(0.96, 1, p).toFixed(3)});opacity:${clamp(p * 1.35).toFixed(3)};">
          ${escapeHtml(title)}
        </div>
      `);
    }
    if (sub) {
      const p = spring(t, { stiffness: 180, damping: 24, delay: 0.16 });
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 26 : 24) * u)}px;font-weight:500;line-height:1.4;color:${resolvedTheme.muted};max-width:88%;transform:translate3d(0,${lerp(14 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.3).toFixed(3)};">
          ${escapeHtml(sub)}
        </div>
      `);
    }
  } else {
    // 'kinetic-neon' (default)
    if (badge) {
      const p = popScale(t, 0.02);
      const wig = wiggle(t, 2.2, 4.5, 0.2) * (t < 0.7 ? 1 : 0.25);
      const pulse = 1 + b * 0.045;
      parts.push(`
        <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;border-radius:999px;background:${alphaColor(accentCol, resolvedTheme.isLight ? 0.14 : 0.22)};border:2px solid ${alphaColor(accentCol, 0.75)};color:${resolvedTheme.isLight ? accentCol : resolvedTheme.text};font-family:${sc.spec.fontDisplay};font-size:${Math.round(24 * u)}px;font-weight:800;letter-spacing:0.04em;box-shadow:0 8px 26px ${alphaColor(accentCol, 0.32)};transform:scale(${(p * pulse).toFixed(3)}) rotate(${wig.toFixed(2)}deg);opacity:${clamp(p * 1.4).toFixed(3)};">
          <span style="width:${Math.round(11 * u)}px;height:${Math.round(11 * u)}px;border-radius:50%;background:${accentCol};box-shadow:0 0 ${Math.round((10 + b * 12) * u)}px ${accentCol};"></span>
          <span>${escapeHtml(badge)}</span>
        </div>
      `);
    }
    if (title) {
      const p = spring(t, { stiffness: 260, damping: 17, delay: 0.08 });
      const y = lerp(26 * u, 0, p) + floatWave(t, 2.5 * u, 0.7, 0.4);
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 52 : 48) * u)}px;font-weight:900;line-height:1.15;color:${resolvedTheme.text};letter-spacing:-0.02em;text-shadow:0 8px 28px ${resolvedTheme.shadow};transform:translate3d(0,${y.toFixed(1)}px,0) scale(${lerp(0.92, 1, p).toFixed(3)});opacity:${clamp(p * 1.35).toFixed(3)};">
          ${escapeHtml(title)}
        </div>
      `);
    }
    if (sub) {
      const p = spring(t, { stiffness: 220, damping: 18, delay: 0.18 });
      parts.push(`
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safeFrame.isPortrait ? 27 : 25) * u)}px;font-weight:600;line-height:1.35;color:${resolvedTheme.muted};max-width:92%;transform:translate3d(0,${lerp(18 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.3).toFixed(3)};">
          ${escapeHtml(sub)}
        </div>
      `);
    }
  }

  if (!parts.length) return '';
  return `
    <div style="display:flex;flex-direction:column;align-items:${flexAlign};text-align:${effectiveAlign};gap:${Math.round(14 * u)}px;margin-bottom:${Math.round((safeFrame.isPortrait ? 26 : 20) * u)}px;width:100%;">
      ${parts.join('')}
    </div>
  `;
}

export function renderCardFrame({
  styleConfig,
  theme,
  safe,
  accent,
  styleAttr = '',
  innerHtml = '',
  children,
  radiusScale = 1,
  padding,
} = {}) {
  const resolvedTheme = getTheme(theme);
  const sc = resolveStyleConfig(styleConfig, resolvedTheme);
  const safeFrame = safe || getSafeFrame(1080, 1920);
  const u = Number.isFinite(Number(safeFrame.u)) ? Number(safeFrame.u) : 1;
  const rScale = Number.isFinite(Number(radiusScale)) && Number(radiusScale) >= 0 ? Number(radiusScale) : 1;
  const radiusPx = Math.round(sc.spec.radius * rScale * u);
  const borderPx = Math.max(1, Number((sc.spec.borderWidth * u).toFixed(2)));
  const accentCol = accent || resolvedTheme.accent;
  const content = innerHtml || children || '';

  const padCss =
    padding === undefined || padding === null
      ? `${Math.round(22 * u)}px ${Math.round(24 * u)}px`
      : typeof padding === 'number'
        ? `${Math.round(padding)}px`
        : String(padding);

  let frameCss = '';
  let cornerChrome = '';

  if (sc.style === 'neo-brutal') {
    const offset = Math.round(sc.spec.hardShadowOffset * u);
    const shadowCol = resolvedTheme.isLight ? sc.palette.shadowColor : accentCol;
    frameCss = `background:${sc.palette.surface};border:${borderPx}px solid ${sc.palette.border};box-shadow:${offset}px ${offset}px 0 ${shadowCol};`;
  } else if (sc.style === 'swiss-editorial') {
    const borderCol = accent
      ? alphaColor(accentCol, resolvedTheme.isLight ? 0.32 : 0.42)
      : sc.palette.border;
    frameCss = `background:${sc.palette.surface};border:${borderPx}px solid ${borderCol};box-shadow:none;`;
  } else if (sc.style === 'retro-crt') {
    const crtCol = resolvedTheme.isLight ? accentCol : accent || resolvedTheme.accent2 || resolvedTheme.accent;
    const borderCol = alphaColor(crtCol, resolvedTheme.isLight ? 0.65 : 0.56);
    const glowCss = resolvedTheme.isLight
      ? `0 4px 0 ${alphaColor(resolvedTheme.text, 0.16)}`
      : `0 0 ${Math.round(22 * u)}px ${alphaColor(crtCol, 0.18)}, inset 0 0 ${Math.round(16 * u)}px ${alphaColor(crtCol, 0.06)}`;
    frameCss = `background:${sc.palette.surface};border:${borderPx}px solid ${borderCol};box-shadow:${glowCss};`;
    const tickSize = Math.round(12 * u);
    const tickW = Math.max(2, Math.round(2.5 * u));
    const tickCss = `position:absolute;width:${tickSize}px;height:${tickSize}px;pointer-events:none;`;
    cornerChrome = `
      <span style="${tickCss}top:${Math.round(4 * u)}px;left:${Math.round(4 * u)}px;border-top:${tickW}px solid ${crtCol};border-left:${tickW}px solid ${crtCol};"></span>
      <span style="${tickCss}top:${Math.round(4 * u)}px;right:${Math.round(4 * u)}px;border-top:${tickW}px solid ${crtCol};border-right:${tickW}px solid ${crtCol};"></span>
      <span style="${tickCss}bottom:${Math.round(4 * u)}px;left:${Math.round(4 * u)}px;border-bottom:${tickW}px solid ${crtCol};border-left:${tickW}px solid ${crtCol};"></span>
      <span style="${tickCss}bottom:${Math.round(4 * u)}px;right:${Math.round(4 * u)}px;border-bottom:${tickW}px solid ${crtCol};border-right:${tickW}px solid ${crtCol};"></span>
    `;
  } else if (sc.style === 'keynote-aurora') {
    const blur = Math.round(sc.spec.blurPx * u);
    frameCss = `background:${sc.palette.surface};border:${borderPx}px solid ${sc.palette.border};box-shadow:${sc.palette.cardShadow};backdrop-filter:blur(${blur}px);-webkit-backdrop-filter:blur(${blur}px);`;
  } else {
    // 'kinetic-neon'
    const blur = Math.round(sc.spec.blurPx * u);
    const borderCol = accent
      ? alphaColor(accentCol, resolvedTheme.isLight ? 0.28 : 0.42)
      : sc.palette.border;
    const glowCss = `0 ${Math.round(16 * u)}px ${Math.round(40 * u)}px ${resolvedTheme.shadow}, 0 0 ${Math.round(24 * u)}px ${alphaColor(accentCol, resolvedTheme.isLight ? 0.14 : 0.22)}`;
    frameCss = `background:${sc.palette.surface};border:${borderPx}px solid ${borderCol};box-shadow:${glowCss};backdrop-filter:blur(${blur}px);-webkit-backdrop-filter:blur(${blur}px);`;
  }

  const extra = styleAttr ? String(styleAttr).trim() : '';
  return `<div style="position:relative;border-radius:${radiusPx}px;padding:${padCss};${frameCss}${extra}">${cornerChrome}${content}</div>`;
}
