// Orthogonal visual style presets and theme-aware palette resolution for CodePop
// Zero dependencies, 100% deterministic, offline-first system font stacks

import { getTheme } from './themes.mjs';

export const STYLE_NAMES = Object.freeze([
  'kinetic-neon',
  'swiss-editorial',
  'neo-brutal',
  'retro-crt',
  'keynote-aurora',
]);

export const BG_PATTERNS = Object.freeze([
  'grid',
  'dots',
  'aurora',
  'scanlines',
  'blueprint',
  'clean',
]);

export const CAPTION_STYLES = Object.freeze([
  'pill',
  'subtitle-bar',
  'editorial',
  'sticker',
  'terminal',
]);

export const HUD_STYLES = Object.freeze([
  'pill',
  'minimal',
  'editorial',
  'terminal',
]);

export const DEFAULT_STYLE_BY_THEME = Object.freeze({
  'candy-pop': 'kinetic-neon',
  'cyber-neon': 'kinetic-neon',
  'chalk-3b1b': 'swiss-editorial',
  'studio-light': 'keynote-aurora',
  'sunset-arcade': 'neo-brutal',
});

const FONT_SANS_DISPLAY =
  "'Microsoft YaHei', 'PingFang SC', 'Segoe UI', system-ui, -apple-system, sans-serif";
const FONT_SWISS_DISPLAY =
  "'Segoe UI', 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', system-ui, -apple-system, sans-serif";
const FONT_KEYNOTE_DISPLAY =
  "'PingFang SC', 'Segoe UI', 'Microsoft YaHei', system-ui, -apple-system, sans-serif";
const FONT_MONO = "'Cascadia Mono', 'Consolas', 'SF Mono', monospace";
const FONT_CRT_DISPLAY =
  "'Cascadia Mono', 'Consolas', 'SF Mono', 'Microsoft YaHei', 'PingFang SC', monospace";

export const STYLES = Object.freeze({
  'kinetic-neon': Object.freeze({
    name: 'kinetic-neon',
    label: 'Kinetic Neon',
    defaultBgPattern: 'grid',
    defaultCaptionStyle: 'pill',
    defaultHudStyle: 'pill',
    radius: 26,
    badgeRadius: 999,
    borderWidth: 1.5,
    hardShadowOffset: 0,
    blurPx: 10,
    useGlow: true,
    useConfettiDefault: true,
    fontDisplay: FONT_SANS_DISPLAY,
    fontMono: FONT_MONO,
    headerAlignDefault: 'center',
  }),
  'swiss-editorial': Object.freeze({
    name: 'swiss-editorial',
    label: 'Swiss Editorial',
    defaultBgPattern: 'clean',
    defaultCaptionStyle: 'editorial',
    defaultHudStyle: 'editorial',
    radius: 10,
    badgeRadius: 4,
    borderWidth: 1.5,
    hardShadowOffset: 0,
    blurPx: 0,
    useGlow: false,
    useConfettiDefault: false,
    fontDisplay: FONT_SWISS_DISPLAY,
    fontMono: FONT_MONO,
    headerAlignDefault: 'left',
  }),
  'neo-brutal': Object.freeze({
    name: 'neo-brutal',
    label: 'Neo Brutal',
    defaultBgPattern: 'dots',
    defaultCaptionStyle: 'sticker',
    defaultHudStyle: 'pill',
    radius: 14,
    badgeRadius: 8,
    borderWidth: 3,
    hardShadowOffset: 7,
    blurPx: 0,
    useGlow: false,
    useConfettiDefault: true,
    fontDisplay: FONT_SANS_DISPLAY,
    fontMono: FONT_MONO,
    headerAlignDefault: 'center',
  }),
  'retro-crt': Object.freeze({
    name: 'retro-crt',
    label: 'Retro CRT',
    defaultBgPattern: 'scanlines',
    defaultCaptionStyle: 'terminal',
    defaultHudStyle: 'terminal',
    radius: 6,
    badgeRadius: 4,
    borderWidth: 2,
    hardShadowOffset: 0,
    blurPx: 0,
    useGlow: true,
    useConfettiDefault: false,
    fontDisplay: FONT_CRT_DISPLAY,
    fontMono: FONT_MONO,
    headerAlignDefault: 'left',
  }),
  'keynote-aurora': Object.freeze({
    name: 'keynote-aurora',
    label: 'Keynote Aurora',
    defaultBgPattern: 'aurora',
    defaultCaptionStyle: 'subtitle-bar',
    defaultHudStyle: 'minimal',
    radius: 22,
    badgeRadius: 999,
    borderWidth: 1,
    hardShadowOffset: 0,
    blurPx: 14,
    useGlow: false,
    useConfettiDefault: false,
    fontDisplay: FONT_KEYNOTE_DISPLAY,
    fontMono: FONT_MONO,
    headerAlignDefault: 'center',
  }),
});

function parseHexRgb(hex) {
  if (typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  return null;
}

function withAlpha(color, alpha) {
  const a = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
  const rgb = parseHexRgb(color);
  if (rgb) return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
  return typeof color === 'string' && color ? color : `rgba(255,255,255,${a})`;
}

function getContrastInk(hex, darkFallback = '#0B0D14', lightFallback = '#FFFFFF') {
  const rgb = parseHexRgb(hex);
  if (!rgb) return darkFallback;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.36 ? darkFallback : lightFallback;
}

function normalizeChoice(raw, validList) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toLowerCase();
  return validList.includes(clean) ? clean : '';
}

function buildPalette(styleName, theme) {
  const isLight = Boolean(theme.isLight);
  const onAccent = getContrastInk(theme.accent);
  const onAccent2 = getContrastInk(theme.accent2);

  if (styleName === 'swiss-editorial') {
    const border = isLight ? 'rgba(17,24,39,0.16)' : withAlpha(theme.text, 0.18);
    const borderStrong = isLight ? '#111827' : withAlpha(theme.accent, 0.72);
    return Object.freeze({
      surface: isLight ? '#FFFFFF' : withAlpha(theme.bgAlt, 0.94),
      surfaceStrong: isLight ? '#FFFFFF' : withAlpha(theme.bgAlt, 0.98),
      surfaceAlt: isLight ? '#EEF2F7' : withAlpha(theme.bg, 0.92),
      border,
      borderStrong,
      shadowColor: 'transparent',
      cardShadow: 'none',
      glowColor: 'transparent',
      ink: isLight ? '#111827' : theme.text,
      onAccent,
      onAccent2,
      badgeBg: isLight ? withAlpha(theme.accent, 0.08) : withAlpha(theme.accent, 0.14),
      badgeBorder: withAlpha(theme.accent, 0.45),
      badgeText: isLight ? theme.accent : theme.text,
      ruleColor: isLight ? 'rgba(17,24,39,0.20)' : withAlpha(theme.text, 0.20),
      kickerColor: isLight ? theme.accent : theme.accent2,
      codeBg: isLight ? '#111827' : theme.codeBg,
      captionBg: isLight ? 'rgba(255,255,255,0.96)' : withAlpha(theme.bgAlt, 0.95),
      captionBorder: border,
      captionText: theme.text,
      captionHighlightBg: withAlpha(theme.accent, isLight ? 0.12 : 0.24),
      captionHighlightText: isLight ? theme.accent : theme.text,
      hudTrackBg: isLight ? 'rgba(17,24,39,0.12)' : withAlpha(theme.text, 0.14),
      hudPillBg: isLight ? '#FFFFFF' : withAlpha(theme.bgAlt, 0.92),
      hudBorder: border,
    });
  }

  if (styleName === 'neo-brutal') {
    const ink = isLight ? '#111827' : theme.text;
    const hardShadow = isLight ? '#111827' : theme.accent2;
    return Object.freeze({
      surface: isLight ? '#FFFFFF' : theme.bgAlt,
      surfaceStrong: isLight ? '#FFFDF7' : withAlpha(theme.bgAlt, 1),
      surfaceAlt: isLight ? '#EEF2F8' : theme.bg,
      border: ink,
      borderStrong: ink,
      shadowColor: hardShadow,
      cardShadow: `7px 7px 0 ${hardShadow}`,
      glowColor: 'transparent',
      ink,
      onAccent,
      onAccent2,
      badgeBg: theme.accent2,
      badgeBorder: ink,
      badgeText: onAccent2,
      ruleColor: ink,
      kickerColor: isLight ? '#111827' : theme.accent2,
      codeBg: isLight ? '#111827' : theme.codeBg,
      captionBg: isLight ? '#FFFFFF' : theme.bgAlt,
      captionBorder: ink,
      captionText: ink,
      captionHighlightBg: theme.accent2,
      captionHighlightText: onAccent2,
      hudTrackBg: isLight ? 'rgba(17,24,39,0.18)' : withAlpha(theme.text, 0.18),
      hudPillBg: isLight ? '#FFFFFF' : theme.bgAlt,
      hudBorder: ink,
    });
  }

  if (styleName === 'retro-crt') {
    const phosphor = isLight ? theme.accent : theme.accent2 || theme.accent;
    const border = isLight ? withAlpha(theme.text, 0.78) : withAlpha(phosphor, 0.62);
    const glowColor = isLight ? withAlpha(theme.accent, 0.16) : withAlpha(phosphor, 0.32);
    return Object.freeze({
      surface: isLight ? 'rgba(244,246,250,0.95)' : withAlpha(theme.codeBg, 0.94),
      surfaceStrong: isLight ? '#FFFFFF' : theme.codeBg,
      surfaceAlt: isLight ? '#E7ECF4' : withAlpha(theme.bgAlt, 0.88),
      border,
      borderStrong: isLight ? '#111827' : phosphor,
      shadowColor: isLight ? withAlpha(theme.text, 0.20) : glowColor,
      cardShadow: isLight
        ? `0 4px 0 ${withAlpha(theme.text, 0.18)}`
        : `0 0 22px ${withAlpha(phosphor, 0.18)}, inset 0 0 16px ${withAlpha(phosphor, 0.06)}`,
      glowColor,
      ink: isLight ? '#111827' : phosphor,
      onAccent,
      onAccent2,
      badgeBg: isLight ? withAlpha(theme.accent, 0.10) : withAlpha(phosphor, 0.14),
      badgeBorder: border,
      badgeText: isLight ? '#111827' : phosphor,
      ruleColor: border,
      kickerColor: isLight ? theme.accent : phosphor,
      codeBg: isLight ? '#111827' : theme.codeBg,
      captionBg: isLight ? 'rgba(244,246,250,0.96)' : withAlpha(theme.codeBg, 0.94),
      captionBorder: border,
      captionText: isLight ? '#111827' : theme.text,
      captionHighlightBg: isLight ? theme.accent : phosphor,
      captionHighlightText: isLight ? onAccent : getContrastInk(phosphor),
      hudTrackBg: isLight ? 'rgba(17,24,39,0.16)' : withAlpha(phosphor, 0.16),
      hudPillBg: isLight ? 'rgba(244,246,250,0.95)' : withAlpha(theme.codeBg, 0.92),
      hudBorder: border,
    });
  }

  if (styleName === 'keynote-aurora') {
    const border = isLight ? 'rgba(17,24,39,0.10)' : 'rgba(255,255,255,0.16)';
    const shadowColor = isLight ? 'rgba(15,23,42,0.09)' : 'rgba(0,0,0,0.36)';
    return Object.freeze({
      surface: isLight ? 'rgba(255,255,255,0.78)' : withAlpha(theme.bgAlt, 0.68),
      surfaceStrong: isLight ? 'rgba(255,255,255,0.92)' : withAlpha(theme.bgAlt, 0.84),
      surfaceAlt: isLight ? 'rgba(238,242,248,0.75)' : withAlpha(theme.bg, 0.72),
      border,
      borderStrong: isLight ? 'rgba(17,24,39,0.18)' : 'rgba(255,255,255,0.28)',
      shadowColor,
      cardShadow: isLight
        ? `0 20px 50px ${shadowColor}, inset 0 1px 0 rgba(255,255,255,0.85)`
        : `0 24px 60px ${shadowColor}, inset 0 1px 0 rgba(255,255,255,0.14)`,
      glowColor: 'transparent',
      ink: isLight ? '#111827' : theme.text,
      onAccent,
      onAccent2,
      badgeBg: isLight ? 'rgba(255,255,255,0.84)' : 'rgba(255,255,255,0.09)',
      badgeBorder: border,
      badgeText: isLight ? '#111827' : theme.text,
      ruleColor: border,
      kickerColor: isLight ? theme.accent : theme.accent2,
      codeBg: isLight ? '#111827' : withAlpha(theme.codeBg, 0.92),
      captionBg: isLight ? 'rgba(255,255,255,0.82)' : withAlpha(theme.bg, 0.76),
      captionBorder: border,
      captionText: theme.text,
      captionHighlightBg: withAlpha(theme.accent, isLight ? 0.14 : 0.24),
      captionHighlightText: isLight ? theme.accent : '#FFFFFF',
      hudTrackBg: isLight ? 'rgba(17,24,39,0.10)' : 'rgba(255,255,255,0.12)',
      hudPillBg: isLight ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.08)',
      hudBorder: border,
    });
  }

  // Default: 'kinetic-neon'
  const border = isLight ? 'rgba(17,24,39,0.14)' : theme.border;
  return Object.freeze({
    surface: theme.surface,
    surfaceStrong: theme.surfaceStrong,
    surfaceAlt: isLight ? 'rgba(233,238,248,0.86)' : withAlpha(theme.codeBg, 0.90),
    border,
    borderStrong: withAlpha(theme.accent, 0.72),
    shadowColor: theme.shadow,
    cardShadow: `0 16px 40px ${theme.shadow}, 0 0 28px ${theme.glow}`,
    glowColor: theme.glow,
    ink: isLight ? '#111827' : theme.text,
    onAccent,
    onAccent2,
    badgeBg: withAlpha(theme.accent, isLight ? 0.14 : 0.22),
    badgeBorder: withAlpha(theme.accent, 0.75),
    badgeText: isLight ? theme.accent : theme.text,
    ruleColor: border,
    kickerColor: theme.accent2,
    codeBg: theme.codeBg,
    captionBg: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(9,12,20,0.82)',
    captionBorder: isLight ? 'rgba(17,24,39,0.12)' : 'rgba(255,255,255,0.18)',
    captionText: theme.text,
    captionHighlightBg: theme.accent,
    captionHighlightText: '#090B12',
    hudTrackBg: isLight ? 'rgba(17,24,39,0.12)' : 'rgba(255,255,255,0.14)',
    hudPillBg: isLight ? 'rgba(255,255,255,0.75)' : 'rgba(10,14,24,0.58)',
    hudBorder: theme.border,
  });
}

export function resolveStyleConfig(metaOrStyle, theme) {
  const resolvedTheme = getTheme(
    theme || (metaOrStyle && typeof metaOrStyle === 'object' ? metaOrStyle.theme : undefined)
  );

  // Idempotent if already resolved for the same theme
  if (
    metaOrStyle &&
    typeof metaOrStyle === 'object' &&
    metaOrStyle.spec &&
    metaOrStyle.palette &&
    normalizeChoice(metaOrStyle.style, STYLE_NAMES) &&
    metaOrStyle._themeName === resolvedTheme.name
  ) {
    return metaOrStyle;
  }

  const inputObj = metaOrStyle && typeof metaOrStyle === 'object' ? metaOrStyle : null;
  const rawStyle = typeof metaOrStyle === 'string' ? metaOrStyle : inputObj?.style;
  const style =
    normalizeChoice(rawStyle, STYLE_NAMES) ||
    DEFAULT_STYLE_BY_THEME[resolvedTheme.name] ||
    'kinetic-neon';
  const spec = STYLES[style] || STYLES['kinetic-neon'];

  const explicitBg = normalizeChoice(inputObj?.bgPattern, BG_PATTERNS);
  const bgPattern =
    explicitBg ||
    (style === 'swiss-editorial' && resolvedTheme.name === 'chalk-3b1b'
      ? 'blueprint'
      : spec.defaultBgPattern);

  const captionStyle =
    normalizeChoice(inputObj?.captionStyle, CAPTION_STYLES) || spec.defaultCaptionStyle;
  const hudStyle = normalizeChoice(inputObj?.hudStyle, HUD_STYLES) || spec.defaultHudStyle;

  return {
    style,
    bgPattern,
    captionStyle,
    hudStyle,
    spec,
    palette: buildPalette(style, resolvedTheme),
    _themeName: resolvedTheme.name,
  };
}
