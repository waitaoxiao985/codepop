// Orthogonal visual style presets and theme-aware palette resolution for CodePop
// Zero dependencies, 100% deterministic, offline-first system font stacks

import { getTheme } from './themes.mjs';

export const STYLE_NAMES = Object.freeze(['kinetic-neon', 'swiss-editorial', 'neo-brutal', 'retro-crt', 'keynote-aurora']);
export const BG_PATTERNS = Object.freeze(['grid', 'dots', 'aurora', 'scanlines', 'blueprint', 'clean']);
export const CAPTION_STYLES = Object.freeze([
  'pill', 'subtitle-bar', 'editorial', 'sticker', 'terminal',
  'cinema-serif', 'cinema-gilded', 'cinema-bilingual', 'cinema-glass',
]);
export const HUD_STYLES = Object.freeze(['pill', 'minimal', 'editorial', 'terminal', 'cinema-monitor']);

export const DEFAULT_STYLE_BY_THEME = Object.freeze({
  'candy-pop': 'kinetic-neon', 'cyber-neon': 'kinetic-neon', 'chalk-3b1b': 'swiss-editorial',
  'studio-light': 'keynote-aurora', 'sunset-arcade': 'neo-brutal',
});

const FONT_SANS = "'Microsoft YaHei', 'PingFang SC', 'Segoe UI', system-ui, -apple-system, sans-serif";
const FONT_SWISS = "'Segoe UI', 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', system-ui, -apple-system, sans-serif";
const FONT_KEYNOTE = "'PingFang SC', 'Segoe UI', 'Microsoft YaHei', system-ui, -apple-system, sans-serif";
const FONT_MONO = "'Cascadia Mono', 'Consolas', 'SF Mono', monospace";
const FONT_CRT = "'Cascadia Mono', 'Consolas', 'SF Mono', 'Microsoft YaHei', 'PingFang SC', monospace";

const mkSpec = (name, label, defaultBgPattern, defaultCaptionStyle, defaultHudStyle, radius, badgeRadius, borderWidth, hardShadowOffset, blurPx, useGlow, useConfettiDefault, fontDisplay, headerAlignDefault) =>
  Object.freeze({ name, label, defaultBgPattern, defaultCaptionStyle, defaultHudStyle, radius, badgeRadius, borderWidth, hardShadowOffset, blurPx, useGlow, useConfettiDefault, fontDisplay, fontMono: FONT_MONO, headerAlignDefault });

export const STYLES = Object.freeze({
  'kinetic-neon': mkSpec('kinetic-neon', 'Kinetic Neon', 'grid', 'pill', 'pill', 26, 999, 1.5, 0, 10, true, true, FONT_SANS, 'center'),
  'swiss-editorial': mkSpec('swiss-editorial', 'Swiss Editorial', 'clean', 'editorial', 'editorial', 10, 4, 1.5, 0, 0, false, false, FONT_SWISS, 'left'),
  'neo-brutal': mkSpec('neo-brutal', 'Neo Brutal', 'dots', 'sticker', 'pill', 14, 8, 3, 7, 0, false, true, FONT_SANS, 'center'),
  'retro-crt': mkSpec('retro-crt', 'Retro CRT', 'scanlines', 'terminal', 'terminal', 6, 4, 2, 0, 0, true, false, FONT_CRT, 'left'),
  'keynote-aurora': mkSpec('keynote-aurora', 'Keynote Aurora', 'aurora', 'subtitle-bar', 'minimal', 22, 999, 1, 0, 14, false, false, FONT_KEYNOTE, 'center'),
});

function parseHexRgb(hex) {
  if (typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  if (full.length !== 6) return null;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return rgb.some(Number.isNaN) ? null : rgb;
}

function withAlpha(color, alpha) {
  const a = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
  const rgb = parseHexRgb(color);
  return rgb ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})` : (typeof color === 'string' && color) || `rgba(255,255,255,${a})`;
}

function getContrastInk(hex, darkFallback = '#0B0D14', lightFallback = '#FFFFFF') {
  const rgb = parseHexRgb(hex);
  if (!rgb) return darkFallback;
  const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? darkFallback : lightFallback;
}

function normalizeChoice(raw, validList) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toLowerCase();
  return validList.includes(clean) ? clean : '';
}

const a = (key, alpha) => (c) => withAlpha(c[key], alpha);
const pick = (v, c) => {
  const r = Array.isArray(v) ? v[c.isLight ? 0 : 1] : v;
  return typeof r === 'function' ? r(c) : typeof r === 'string' && r[0] === '@' ? c[r.slice(1)] : r;
};

// Palette spec slots: [light, dark] pair or single value; omitted keys inherit border/text defaults
const PALETTE_SPECS = {
  'swiss-editorial': {
    surf: [['#FFFFFF', a('bgAlt', 0.94)], ['#FFFFFF', a('bgAlt', 0.98)], ['#EEF2F7', a('bg', 0.92)]],
    bdr: [['rgba(17,24,39,0.16)', a('text', 0.18)], ['#111827', a('accent', 0.72)], ['rgba(17,24,39,0.20)', a('text', 0.20)]],
    sh: ['transparent', 'none', 'transparent'],
    badge: [[a('accent', 0.08), a('accent', 0.14)], a('accent', 0.45), ['@accent', '@text'], ['@accent', '@accent2']],
    cap: [['rgba(255,255,255,0.96)', a('bgAlt', 0.95)], null, null, [a('accent', 0.12), a('accent', 0.24)], ['@accent', '@text']],
    hud: [['rgba(17,24,39,0.12)', a('text', 0.14)], ['#FFFFFF', a('bgAlt', 0.92)], null],
  },
  'neo-brutal': {
    surf: [['#FFFFFF', '@bgAlt'], ['#FFFDF7', a('bgAlt', 1)], ['#EEF2F8', '@bg']],
    bdr: ['@ink'],
    sh: [['#111827', '@accent2'], (c) => `7px 7px 0 ${c.shadowColor}`, 'transparent'],
    badge: ['@accent2', null, '@onAccent2', ['#111827', '@accent2']],
    cap: [['#FFFFFF', '@bgAlt'], null, '@ink', '@accent2', '@onAccent2'],
    hud: [['rgba(17,24,39,0.18)', a('text', 0.18)], ['#FFFFFF', '@bgAlt'], null],
  },
  'retro-crt': {
    ink: ['#111827', '@phosphor'],
    surf: [['rgba(244,246,250,0.95)', a('codeBg', 0.94)], ['#FFFFFF', '@codeBg'], ['#E7ECF4', a('bgAlt', 0.88)]],
    bdr: [[a('text', 0.78), a('phosphor', 0.62)], ['#111827', '@phosphor'], null],
    sh: [[a('text', 0.20), '@glowColor'], [(c) => `0 4px 0 ${withAlpha(c.text, 0.18)}`, (c) => `0 0 22px ${withAlpha(c.phosphor, 0.18)}, inset 0 0 16px ${withAlpha(c.phosphor, 0.06)}`], [a('accent', 0.16), a('phosphor', 0.32)]],
    badge: [[a('accent', 0.10), a('phosphor', 0.14)], null, ['#111827', '@phosphor'], ['@accent', '@phosphor']],
    cap: [['rgba(244,246,250,0.96)', a('codeBg', 0.94)], null, ['#111827', '@text'], ['@accent', '@phosphor'], ['@onAccent', '@onPhosphor']],
    hud: [['rgba(17,24,39,0.16)', a('phosphor', 0.16)], ['rgba(244,246,250,0.95)', a('codeBg', 0.92)], null],
  },
  'keynote-aurora': {
    surf: [['rgba(255,255,255,0.78)', a('bgAlt', 0.68)], ['rgba(255,255,255,0.92)', a('bgAlt', 0.84)], ['rgba(238,242,248,0.75)', a('bg', 0.72)]],
    bdr: [['rgba(17,24,39,0.10)', 'rgba(255,255,255,0.16)'], ['rgba(17,24,39,0.18)', 'rgba(255,255,255,0.28)'], null],
    sh: [['rgba(15,23,42,0.09)', 'rgba(0,0,0,0.36)'], [(c) => `0 20px 50px ${c.shadowColor}, inset 0 1px 0 rgba(255,255,255,0.85)`, (c) => `0 24px 60px ${c.shadowColor}, inset 0 1px 0 rgba(255,255,255,0.14)`], 'transparent'],
    badge: [['rgba(255,255,255,0.84)', 'rgba(255,255,255,0.09)'], null, '@ink', ['@accent', '@accent2']],
    codeBg: ['#111827', a('codeBg', 0.92)],
    cap: [['rgba(255,255,255,0.82)', a('bg', 0.76)], null, null, [a('accent', 0.14), a('accent', 0.24)], ['@accent', '#FFFFFF']],
    hud: [['rgba(17,24,39,0.10)', 'rgba(255,255,255,0.12)'], ['rgba(255,255,255,0.78)', 'rgba(255,255,255,0.08)'], null],
  },
  'kinetic-neon': {
    surf: ['@surface', '@surfaceStrong', ['rgba(233,238,248,0.86)', a('codeBg', 0.90)]],
    bdr: [['rgba(17,24,39,0.14)', '@themeBorder'], a('accent', 0.72), null],
    sh: ['@shadow', (c) => `0 16px 40px ${c.shadow}, 0 0 28px ${c.glow}`, '@glow'],
    badge: [[a('accent', 0.14), a('accent', 0.22)], a('accent', 0.75), ['@accent', '@text'], '@accent2'],
    codeBg: '@codeBg',
    cap: [['rgba(255,255,255,0.92)', 'rgba(9,12,20,0.82)'], ['rgba(17,24,39,0.12)', 'rgba(255,255,255,0.18)'], null, '@accent', '#090B12'],
    hud: [['rgba(17,24,39,0.12)', 'rgba(255,255,255,0.14)'], ['rgba(255,255,255,0.75)', 'rgba(10,14,24,0.58)'], '@themeBorder'],
  },
};

const SLOT_GROUPS = [
  ['surf', ['surface', 'surfaceStrong', 'surfaceAlt']],
  ['bdr', ['border', 'borderStrong', 'ruleColor']],
  ['badge', ['badgeBg', 'badgeBorder', 'badgeText', 'kickerColor']],
  ['cap', ['captionBg', 'captionBorder', 'captionText', 'captionHighlightBg', 'captionHighlightText']],
  ['hud', ['hudTrackBg', 'hudPillBg', 'hudBorder']],
];

function buildPalette(styleName, theme) {
  const isLight = Boolean(theme.isLight);
  const phosphor = isLight ? theme.accent : theme.accent2 || theme.accent;
  const c = {
    ...theme, themeBorder: theme.border, isLight, phosphor,
    ink: isLight ? '#111827' : theme.text,
    onAccent: getContrastInk(theme.accent), onAccent2: getContrastInk(theme.accent2), onPhosphor: getContrastInk(phosphor),
  };
  const s = PALETTE_SPECS[styleName] || PALETTE_SPECS['kinetic-neon'];
  const out = {
    ink: s.ink ? pick(s.ink, c) : c.ink,
    onAccent: c.onAccent,
    onAccent2: c.onAccent2,
    codeBg: s.codeBg ? pick(s.codeBg, c) : (isLight ? '#111827' : theme.codeBg),
  };
  c.glowColor = out.glowColor = pick(s.sh[2], c);
  c.shadowColor = out.shadowColor = pick(s.sh[0], c);
  out.cardShadow = pick(s.sh[1], c);
  for (const [group, keys] of SLOT_GROUPS) {
    keys.forEach((key, i) => {
      const val = s[group][i];
      out[key] = val != null ? pick(val, c) : key === 'captionText' ? theme.text : out.border;
    });
  }
  return Object.freeze(out);
}

export function resolveStyleConfig(metaOrStyle, theme) {
  const inputObj = metaOrStyle && typeof metaOrStyle === 'object' ? metaOrStyle : null;
  const resolvedTheme = getTheme(theme || inputObj?.theme);
  if (inputObj?.spec && inputObj.palette && normalizeChoice(inputObj.style, STYLE_NAMES) && inputObj._themeName === resolvedTheme.name) {
    return inputObj;
  }
  const rawStyle = typeof metaOrStyle === 'string' ? metaOrStyle : inputObj?.style;
  const style = normalizeChoice(rawStyle, STYLE_NAMES) || DEFAULT_STYLE_BY_THEME[resolvedTheme.name] || 'kinetic-neon';
  const spec = STYLES[style] || STYLES['kinetic-neon'];
  const bgPattern =
    normalizeChoice(inputObj?.bgPattern, BG_PATTERNS) ||
    (style === 'swiss-editorial' && resolvedTheme.name === 'chalk-3b1b' ? 'blueprint' : spec.defaultBgPattern);
  return {
    style,
    bgPattern,
    captionStyle: normalizeChoice(inputObj?.captionStyle, CAPTION_STYLES) || spec.defaultCaptionStyle,
    hudStyle: normalizeChoice(inputObj?.hudStyle, HUD_STYLES) || spec.defaultHudStyle,
    spec,
    palette: buildPalette(style, resolvedTheme),
    _themeName: resolvedTheme.name,
  };
}
