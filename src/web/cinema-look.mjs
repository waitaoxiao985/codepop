// Deterministic Cinema Look, Optical Post-Processing & Voiceless Subtitles for CodePop v1.6
// Pure browser/Node ESM, zero dependencies, 100% deterministic pure functions of time.
// Never uses Date.now(), Math.random(), external fonts/CDN URLs, or CSS @keyframes.

import { clamp, lerp, easeOutCubic, easeInOutCubic, seededRandom, stepFps, stepJitter } from './spring.mjs';
import { alphaColor } from './scene-kit.mjs';

const TAU = Math.PI * 2;

const FONT_SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, 'Times New Roman', serif";
const FONT_SANS = "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', system-ui, sans-serif";
const FONT_LATIN_SERIF = "'Cormorant Garamond', 'Baskerville', 'Palatino Linotype', Georgia, 'Times New Roman', serif";
const FONT_LATIN_ITALIC = "'Lora', 'Baskerville', Georgia, 'Times New Roman', serif";
const FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'SF Mono', ui-monospace, monospace";

export const CINEMA_WORLDS = Object.freeze({
  'vibe-nocturne': Object.freeze({
    name: 'vibe-nocturne',
    label: 'Vibe Nocturne',
    isLight: false,
    defaultCaptionStyle: 'cinema-bilingual',
    bg: '#010104',
    bgWarm: '#040814',
    bgCold: '#010104',
    pool: '#0B1830',
    poolCold: '#0B1830',
    poolAlpha: 0.62,
    floorGlow: null,
    halation: 0.55,
    halationFarRatio: 0.65,
    halationThreshold: 'contrast(2.3) brightness(0.92)',
    grain: 0.045,
    vignette: 0.52,
    warm: 0.15,
    starCount: 380,
    palette: Object.freeze({
      ink: '#F8F9F8',
      sub: '#D9D9D8',
      en: '#86898C',
      label: '#879399',
      gold: '#F8D893',
      goldHi: '#FFF0C2',
      goldLo: '#B09973',
      red: '#E84B75',
      rose: '#E84B75',
      crimson: '#CF3655',
      deep: '#A21224',
      ice: '#64E3F6',
      iceHi: '#94FDFF',
      iceLo: '#508FA6',
      violet: '#8477D0',
      accent: '#64E3F6',
      dim: '#879399',
      mute: '#5E6B77',
      seal: '#CF3655',
    }),
  }),
  'vibe-gilded': Object.freeze({
    name: 'vibe-gilded',
    label: 'Vibe Gilded',
    isLight: false,
    defaultCaptionStyle: 'cinema-gilded',
    bg: '#050302',
    bgWarm: '#070401',
    bgCold: '#030306',
    pool: '#271B10',
    poolCold: '#10131C',
    poolAlpha: 0.68,
    floorGlow: '#4A2710',
    halation: 0.42,
    halationFarRatio: 0.65,
    halationThreshold: 'contrast(2.4) brightness(0.9)',
    grain: 0.04,
    vignette: 0.62,
    warm: 0.35,
    starCount: 0,
    palette: Object.freeze({
      ink: '#E8E3D9',
      sub: '#E8E3D9',
      en: '#94908B',
      label: '#C4BBB1',
      gold: '#DDBD74',
      goldHi: '#F4E0B7',
      goldLo: '#B98A3E',
      red: '#D9583C',
      rose: '#D9583C',
      seal: '#C94027',
      ivory: '#F1E8D6',
      accent: '#E7C477',
      dim: '#C4BBB1',
      mute: '#94908B',
      faint: '#5D5D5F',
    }),
  }),
  'vibe-fable': Object.freeze({
    name: 'vibe-fable',
    label: 'Vibe Fable',
    isLight: true,
    defaultCaptionStyle: 'cinema-serif',
    bg: '#F5EFE2',
    bgWarm: '#F8F2E4',
    bgCold: '#EEE8DA',
    darkBg: '#0E0B09',
    darkPool: '#241B12',
    pool: '#FFFDF7',
    poolCold: '#EDE4D3',
    poolAlpha: 0.45,
    floorGlow: null,
    halation: 0.25,
    halationFarRatio: 0.58,
    halationThreshold: 'contrast(2.2) brightness(0.92)',
    grain: 0.035,
    vignette: 0.38,
    warm: 0.25,
    starCount: 0,
    paperFiberAlpha: 0.065,
    palette: Object.freeze({
      ink: '#241D17',
      sub: '#241D17',
      en: '#6B5D4D',
      label: '#7A6A58',
      gold: '#B87D28',
      goldHi: '#D99E3E',
      goldLo: '#8E5E1A',
      red: '#E04A35',
      rose: '#E04A35',
      seal: '#D64531',
      paper: '#F5EFE2',
      rule: '#D8CEBC',
      accent: '#E04A35',
      dim: '#6B5D4D',
      mute: '#9A8C7A',
    }),
    darkPalette: Object.freeze({
      ink: '#FFFAEB',
      sub: '#FFFAEB',
      en: '#D8CFBF',
      label: '#D8CFBF',
      gold: '#EEC672',
      goldHi: '#FCE7C2',
      goldLo: '#CFA55E',
      red: '#FC593F',
      rose: '#FC593F',
      seal: '#DD612C',
      paper: '#D4CABA',
      accent: '#EEC672',
      dim: '#D8CFBF',
      mute: '#A89F90',
    }),
  }),
  'vibe-editorial': Object.freeze({
    name: 'vibe-editorial',
    label: 'Vibe Editorial',
    isLight: true,
    defaultCaptionStyle: 'cinema-serif',
    bg: '#F4EFE6',
    bgWarm: '#F6EFE2',
    bgCold: '#ECEAE4',
    pool: '#FFFFFF',
    poolCold: '#E5ECF5',
    poolAlpha: 0.38,
    floorGlow: null,
    halation: 0.12,
    halationFarRatio: 0.5,
    halationThreshold: 'contrast(2.5) brightness(0.84)',
    grain: 0.025,
    vignette: 0.18,
    warm: 0.12,
    starCount: 0,
    paperFiberAlpha: 0.085,
    palette: Object.freeze({
      ink: '#1A1D24',
      sub: '#1A1D24',
      en: '#525B6B',
      label: '#5C6678',
      gold: '#9B6B23',
      goldHi: '#C48F3A',
      goldLo: '#7A541C',
      cobalt: '#1F4FA3',
      blueprint: '#1F4FA3',
      red: '#C63D2F',
      rose: '#C63D2F',
      vermilion: '#C63D2F',
      seal: '#C63D2F',
      paper: '#F4EFE6',
      rule: '#CFC7B8',
      accent: '#1F4FA3',
      dim: '#5C6678',
      mute: '#8A919E',
    }),
  }),
  'vibe-ink': Object.freeze({
    name: 'vibe-ink',
    label: 'Vibe Ink',
    isLight: true,
    defaultCaptionStyle: 'cinema-serif',
    bg: '#EFE9DC',
    bgWarm: '#F2EBDD',
    bgCold: '#E8E3D6',
    darkBg: '#0D1114',
    darkPool: '#1B2329',
    pool: '#FBF7EE',
    poolCold: '#DFDAD0',
    poolAlpha: 0.42,
    floorGlow: null,
    halation: 0.15,
    halationFarRatio: 0.52,
    halationThreshold: 'contrast(2.4) brightness(0.86)',
    grain: 0.03,
    vignette: 0.22,
    warm: 0.18,
    starCount: 0,
    paperFiberAlpha: 0.1,
    palette: Object.freeze({
      ink: '#181C20',
      sub: '#181C20',
      en: '#575D63',
      label: '#5F666D',
      wash: '#2F363D',
      mist: '#C8C1B2',
      gold: '#9E7334',
      goldHi: '#C4984F',
      goldLo: '#775625',
      red: '#C83E37',
      rose: '#C83E37',
      seal: '#C83E37',
      paper: '#EFE9DC',
      accent: '#C83E37',
      dim: '#5F666D',
      mute: '#8A857B',
    }),
    darkPalette: Object.freeze({
      ink: '#ECE6DA',
      sub: '#E6DFD2',
      en: '#9BA2A8',
      label: '#90989F',
      wash: '#263038',
      mist: '#3A4650',
      gold: '#D8B472',
      goldHi: '#F0D59C',
      goldLo: '#9E7E46',
      red: '#C83E37',
      rose: '#D9534F',
      seal: '#C83E37',
      paper: '#0D1114',
      accent: '#C83E37',
      dim: '#9BA2A8',
      mute: '#6E767E',
    }),
  }),
  'vibe-chalk': Object.freeze({
    name: 'vibe-chalk',
    label: 'Vibe Chalk',
    isLight: false,
    defaultCaptionStyle: 'cinema-serif',
    bg: '#121C18',
    bgWarm: '#15201B',
    bgCold: '#0E1714',
    pool: '#1C2D26',
    poolCold: '#15231E',
    poolAlpha: 0.56,
    floorGlow: null,
    halation: 0.10,
    halationFarRatio: 0.50,
    halationThreshold: 'contrast(2.4) brightness(0.88)',
    grain: 0.055,
    vignette: 0.42,
    warm: 0.10,
    starCount: 0,
    palette: Object.freeze({
      ink: '#F2EFE4',
      sub: '#F2EFE4',
      en: '#B7C2B8',
      label: '#9FB0A5',
      chalk: '#F2EFE4',
      yellow: '#F7D774',
      gold: '#F7D774',
      goldHi: '#FCE9A8',
      goldLo: '#C9AA4B',
      blue: '#7CD4FD',
      ice: '#7CD4FD',
      pink: '#F472B6',
      red: '#F472B6',
      rose: '#F472B6',
      seal: '#F472B6',
      board: '#121C18',
      accent: '#F7D774',
      dim: '#B7C2B8',
      mute: '#768A7F',
    }),
  }),
  'vibe-blueprint': Object.freeze({
    name: 'vibe-blueprint',
    label: 'Vibe Blueprint',
    isLight: false,
    defaultCaptionStyle: 'cinema-glass',
    bg: '#0A1D37',
    bgWarm: '#0D223F',
    bgCold: '#07172E',
    pool: '#12335C',
    poolCold: '#0C2547',
    poolAlpha: 0.60,
    floorGlow: null,
    halation: 0.26,
    halationFarRatio: 0.58,
    halationThreshold: 'contrast(2.3) brightness(0.9)',
    grain: 0.03,
    vignette: 0.36,
    warm: 0.05,
    starCount: 0,
    palette: Object.freeze({
      ink: '#E6F1FF',
      sub: '#E6F1FF',
      en: '#93B4D8',
      label: '#7FA6CF',
      cyan: '#38BDF8',
      ice: '#38BDF8',
      gold: '#38BDF8',
      goldHi: '#7DD3FC',
      goldLo: '#0284C7',
      orange: '#FB923C',
      red: '#FB923C',
      rose: '#FB923C',
      seal: '#FB923C',
      grid: '#255285',
      accent: '#38BDF8',
      dim: '#93B4D8',
      mute: '#5D80A8',
    }),
  }),
  'vibe-botanical': Object.freeze({
    name: 'vibe-botanical',
    label: 'Vibe Botanical',
    isLight: true,
    defaultCaptionStyle: 'cinema-glass',
    bg: '#EFE4CE',
    bgWarm: '#F2E7D1',
    bgCold: '#E7DAC1',
    pool: '#FAF2E1',
    poolCold: '#E4D6BA',
    poolAlpha: 0.44,
    floorGlow: null,
    halation: 0.08,
    halationFarRatio: 0.48,
    halationThreshold: 'contrast(2.5) brightness(0.84)',
    grain: 0.032,
    vignette: 0.24,
    warm: 0.28,
    starCount: 0,
    paperFiberAlpha: 0.095,
    palette: Object.freeze({
      ink: '#241B12',
      sub: '#241B12',
      en: '#6A5844',
      label: '#75624C',
      green: '#2D5A43',
      botanical: '#2D5A43',
      gold: '#2D5A43',
      goldHi: '#3F7A5B',
      goldLo: '#1F4130',
      ochre: '#B3472A',
      red: '#B3472A',
      rose: '#B3472A',
      seal: '#B3472A',
      paper: '#EFE4CE',
      rule: '#C9B99B',
      accent: '#2D5A43',
      dim: '#6A5844',
      mute: '#97846C',
    }),
  }),
});

export const CINEMA_WORLD_NAMES = Object.freeze(Object.keys(CINEMA_WORLDS));
export const CINEMA_WORLD_DEFAULTS = Object.freeze(
  Object.fromEntries(
    Object.entries(CINEMA_WORLDS).map(([name, w]) => [
      name,
      Object.freeze({
        halation: w.halation,
        grain: w.grain,
        vignette: w.vignette,
        warm: w.warm,
        captionStyle: w.defaultCaptionStyle,
        bg: w.bg,
        accent: w.palette.accent,
      }),
    ]),
  ),
);
export const CINEMA_CAPTION_STYLES = Object.freeze([
  'cinema-serif', 'cinema-gilded', 'cinema-bilingual', 'cinema-glass',
]);

const WORLD_SHORT_LABELS = Object.freeze({
  'vibe-gilded': 'WORLD A · GILDED',
  'vibe-fable': 'WORLD B · FABLE',
  'vibe-nocturne': 'WORLD C · NOCTURNE',
  'vibe-editorial': 'WORLD D · EDITORIAL',
  'vibe-ink': 'WORLD E · INK',
  'vibe-chalk': 'WORLD F · CHALK',
  'vibe-blueprint': 'WORLD G · BLUEPRINT',
  'vibe-botanical': 'WORLD H · BOTANICAL',
});

const WORLD_ALIASES = Object.freeze({
  nocturne: 'vibe-nocturne',
  night: 'vibe-nocturne',
  gilded: 'vibe-gilded',
  gilt: 'vibe-gilded',
  fable: 'vibe-fable',
  flat: 'vibe-fable',
  editorial: 'vibe-editorial',
  paper: 'vibe-editorial',
  magazine: 'vibe-editorial',
  ink: 'vibe-ink',
  shuimo: 'vibe-ink',
  xuan: 'vibe-ink',
  wash: 'vibe-ink',
  chalk: 'vibe-chalk',
  blackboard: 'vibe-chalk',
  slate: 'vibe-chalk',
  blueprint: 'vibe-blueprint',
  cad: 'vibe-blueprint',
  thermal: 'vibe-blueprint',
  botanical: 'vibe-botanical',
  herbarium: 'vibe-botanical',
  parchment: 'vibe-botanical',
  plate: 'vibe-botanical',
});

export function getWorld(name) {
  if (name && typeof name === 'object' && typeof name.name === 'string' && CINEMA_WORLDS[name.name]) {
    return CINEMA_WORLDS[name.name];
  }
  const clean = typeof name === 'string' ? name.trim().toLowerCase() : '';
  const resolved = CINEMA_WORLDS[clean] ? clean : WORLD_ALIASES[clean];
  return CINEMA_WORLDS[resolved || 'vibe-nocturne'];
}

export function resolveCinemaConfig(metaCinema) {
  if (!metaCinema) return null;
  if (typeof metaCinema === 'object' && metaCinema.enabled === false) return null;
  const raw = typeof metaCinema === 'object' ? metaCinema : (typeof metaCinema === 'string' ? { world: metaCinema } : {});
  const world = getWorld(raw.world);
  const halation = Number.isFinite(Number(raw.halation)) ? clamp(Number(raw.halation), 0, 1.5) : world.halation;
  const grain = Number.isFinite(Number(raw.grain)) ? clamp(Number(raw.grain), 0, 0.5) : world.grain;
  const vignette = Number.isFinite(Number(raw.vignette)) ? clamp(Number(raw.vignette), 0, 1) : world.vignette;
  const warm = Number.isFinite(Number(raw.warm)) ? clamp(Number(raw.warm), 0, 1) : world.warm;
  const customBg = typeof raw.bg === 'string' && raw.bg.trim() ? raw.bg.trim() : null;
  const dark = Boolean(
    raw.dark === true
    || String(raw.mode || '').trim().toLowerCase() === 'dark'
    || (customBg && customBg.toLowerCase() === '#0d1114'),
  );
  const isLight = Boolean(world.isLight && !dark);
  const palette = dark && world.darkPalette ? world.darkPalette : world.palette;
  const captionStyle = typeof raw.captionStyle === 'string' && CINEMA_CAPTION_STYLES.includes(raw.captionStyle.trim().toLowerCase())
    ? raw.captionStyle.trim().toLowerCase()
    : world.defaultCaptionStyle;
  const seriesTag = typeof raw.seriesTag === 'string' && raw.seriesTag.trim()
    ? raw.seriesTag.trim()
    : 'VIBE 知识大赏';
  const monitorHud = Boolean(raw.monitorHud);
  return {
    enabled: true,
    worldName: world.name,
    world,
    palette,
    isLight,
    dark,
    bg: customBg || (dark && world.darkBg ? world.darkBg : world.bg),
    captionStyle,
    halation,
    grain,
    vignette,
    warm,
    seriesTag,
    monitorHud,
  };
}

/**
 * Resolves the effective cinema configuration for a single scene, allowing per-scene
 * `scene.world` contrast switching (e.g. dark `vibe-nocturne` -> warm cream `vibe-fable`)
 * with dynamic palette, halation, grain, vignette, warm, and `isLight` overrides.
 * Falls back to `resolveCinemaConfig(meta)` when `scene?.world` is absent.
 */
export function resolveSceneCinemaConfig(meta, scene = null) {
  const isMetaEnvelope = Boolean(
    meta && typeof meta === 'object'
    && ('cinema' in meta || 'hudStyle' in meta || 'captionStyle' in meta || 'aspect' in meta || 'title' in meta),
  );
  const rawBaseCinema = isMetaEnvelope ? meta.cinema : meta;
  const baseCfg = resolveCinemaConfig(rawBaseCinema);

  const sceneCinemaRaw = scene && typeof scene === 'object' && scene.cinema && typeof scene.cinema === 'object'
    ? scene.cinema
    : null;
  const rawSceneWorld = scene && typeof scene === 'object'
    ? (scene.world ?? sceneCinemaRaw?.world ?? null)
    : null;
  const hasSceneWorld = Boolean(
    (typeof rawSceneWorld === 'string' && rawSceneWorld.trim())
    || (rawSceneWorld && typeof rawSceneWorld === 'object' && typeof rawSceneWorld.name === 'string'),
  );

  if (!hasSceneWorld && !sceneCinemaRaw) {
    return baseCfg;
  }

  const targetWorld = hasSceneWorld
    ? getWorld(rawSceneWorld)
    : (baseCfg ? baseCfg.world : getWorld('vibe-nocturne'));
  const sameWorld = Boolean(baseCfg && baseCfg.worldName === targetWorld.name);

  if (sameWorld && !sceneCinemaRaw) {
    return baseCfg;
  }

  const rawMetaCinemaObj = rawBaseCinema && typeof rawBaseCinema === 'object' ? rawBaseCinema : {};
  const metaCapStyle = isMetaEnvelope && typeof meta.captionStyle === 'string'
    ? meta.captionStyle.trim().toLowerCase()
    : '';
  const inheritedCapStyle = CINEMA_CAPTION_STYLES.includes(metaCapStyle)
    ? metaCapStyle
    : (typeof rawMetaCinemaObj.captionStyle === 'string' && CINEMA_CAPTION_STYLES.includes(rawMetaCinemaObj.captionStyle.trim().toLowerCase())
      ? rawMetaCinemaObj.captionStyle.trim().toLowerCase()
      : undefined);

  const merged = {
    world: targetWorld.name,
    seriesTag: sceneCinemaRaw?.seriesTag ?? baseCfg?.seriesTag ?? rawMetaCinemaObj.seriesTag,
    monitorHud: sceneCinemaRaw?.monitorHud ?? baseCfg?.monitorHud ?? rawMetaCinemaObj.monitorHud,
    ...(inheritedCapStyle ? { captionStyle: inheritedCapStyle } : {}),
  };

  if (sameWorld && baseCfg) {
    merged.halation = baseCfg.halation;
    merged.grain = baseCfg.grain;
    merged.vignette = baseCfg.vignette;
    merged.warm = baseCfg.warm;
    if (baseCfg.dark) merged.dark = true;
    if (rawMetaCinemaObj.bg) merged.bg = rawMetaCinemaObj.bg;
  }

  if (sceneCinemaRaw) {
    for (const key of ['halation', 'grain', 'vignette', 'warm', 'bg', 'dark', 'mode', 'captionStyle']) {
      if (sceneCinemaRaw[key] !== undefined) merged[key] = sceneCinemaRaw[key];
    }
  }

  return resolveCinemaConfig(merged);
}

function getCinemaMetrics(width, height) {
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const isPortrait = H > W;
  const isSquare = !isPortrait && Math.abs(W - H) < 40;
  const s = Math.min(W, H) / 1080;
  if (isPortrait) {
    // Douyin 9:16 (1080x2060) safe zones: top 12%, bottom 22%, symmetric 13% side margins
    // Keeps optical center strictly at W * 0.50 while clearing Douyin's right-side action buttons
    const safeTop = H * 0.12;
    const safeBottom = H * 0.22;
    const safeLeft = W * 0.13;
    const safeRight = W * 0.13;
    const contentW = Math.max(1, W - safeLeft - safeRight);
    const contentH = Math.max(1, H - safeTop - safeBottom);
    const contentCx = W * 0.5;
    return { W, H, isPortrait, isSquare, s, safeTop, safeBottom, safeLeft, safeRight, contentW, contentH, contentCx };
  }
  if (isSquare) {
    const safeTop = H * 0.08;
    const safeBottom = H * 0.18;
    const safeLeft = W * 0.065;
    const safeRight = W * 0.065;
    const contentW = Math.max(1, W - safeLeft - safeRight);
    const contentH = Math.max(1, H - safeTop - safeBottom);
    return { W, H, isPortrait, isSquare, s, safeTop, safeBottom, safeLeft, safeRight, contentW, contentH, contentCx: W * 0.5 };
  }
  const safeTop = H * 0.075;
  const safeBottom = H * 0.16;
  const safeLeft = W * 0.052;
  const safeRight = W * 0.052;
  const contentW = Math.max(1, W - safeLeft - safeRight);
  const contentH = Math.max(1, H - safeTop - safeBottom);
  return { W, H, isPortrait, isSquare, s, safeTop, safeBottom, safeLeft, safeRight, contentW, contentH, contentCx: W * 0.5 };
}

function seg(t, a, b) {
  if (b <= a) return t >= b ? 1 : 0;
  return clamp((t - a) / (b - a), 0, 1);
}

function smooth01(u) {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
}

function smoothstep(t, a, b) {
  return smooth01(seg(t, a, b));
}

function fadeInOut(t, start, end, inDur = 0.5, outDur = 0.45) {
  if (t < start || t > end) return 0;
  const fIn = inDur > 0 ? smoothstep(t, start, start + inDur) : 1;
  const fOut = outDur > 0 ? 1 - smoothstep(t, end - outDur, end) : 1;
  return clamp(Math.min(fIn, fOut), 0, 1);
}

function parseRgbTuple(color, fallback = [200, 215, 235]) {
  if (Array.isArray(color) && color.length >= 3) {
    return [clamp(Math.round(color[0]), 0, 255), clamp(Math.round(color[1]), 0, 255), clamp(Math.round(color[2]), 0, 255)];
  }
  if (typeof color !== 'string') return fallback;
  const s = color.trim();
  if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(s)) {
    const parts = s.split(',').map((v) => clamp(Math.round(Number(v)), 0, 255));
    return parts;
  }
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

function mixHex(hexA, hexB, t) {
  const a = parseRgbTuple(hexA, [0, 0, 0]);
  const b = parseRgbTuple(hexB, [0, 0, 0]);
  const u = clamp(t, 0, 1);
  return `rgb(${Math.round(lerp(a[0], b[0], u))},${Math.round(lerp(a[1], b[1], u))},${Math.round(lerp(a[2], b[2], u))})`;
}

function createOffscreenCanvas(w, h) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas === 'function') {
    return new OffscreenCanvas(w, h);
  }
  return null;
}

/**
 * Parses inline cinema subtitle markup:
 * - `{gold phrase}` -> tone: 'gold'
 * - `{!red phrase}` -> tone: 'red'
 * - plain characters -> tone: null
 */
export function parseCinemaMarkup(str) {
  const out = [];
  const chars = Array.from(String(str ?? ''));
  let tone = null;
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (ch === '{') {
      if (chars[i + 1] === '!') {
        tone = 'red';
        i += 2;
        continue;
      }
      tone = 'gold';
      i += 1;
      continue;
    }
    if (ch === '}') {
      tone = null;
      i += 1;
      continue;
    }
    out.push({ ch, tone });
    i += 1;
  }
  return out;
}

// Module-level cached offscreen canvases for zero-GC 100+ fps halation
const halationCache = {
  w: 0,
  h: 0,
  q1: null,
  g1: null,
  q2: null,
  g2: null,
};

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
  if (q1.width !== qw1 || q1.height !== qh1) {
    q1.width = qw1;
    q1.height = qh1;
  }
  if (q2.width !== qw2 || q2.height !== qh2) {
    q2.width = qw2;
    q2.height = qh2;
  }
  const g1 = q1.getContext('2d');
  const g2 = q2.getContext('2d');
  if (!g1 || !g2) return null;
  if (factory === createOffscreenCanvas) {
    halationCache.w = w;
    halationCache.h = h;
    halationCache.q1 = q1;
    halationCache.g1 = g1;
    halationCache.q2 = q2;
    halationCache.g2 = g2;
  }
  return { q1, g1, q2, g2 };
}

/**
 * Optical halation: thresholded quarter-size + eighth-size bloom screened back over the frame.
 */
export function applyHalation(g, srcCanvas, opts = {}) {
  if (!g || !srcCanvas) return;
  const near = opts.near !== undefined ? Number(opts.near) : 0.45;
  const far = opts.far !== undefined ? Number(opts.far) : 0.28;
  const threshold = typeof opts.threshold === 'string' && opts.threshold.trim()
    ? opts.threshold.trim()
    : 'contrast(2.4) brightness(0.9)';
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

// Pre-baked deterministic 256x256 film grain tiles (8 frames, zero Math.random())
let grainTilePool = null;
const GRAIN_TILE_SIZE = 256;
const GRAIN_TILE_COUNT = 8;

function getGrainTiles() {
  if (grainTilePool) return grainTilePool;
  const probe = createOffscreenCanvas(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
  if (!probe) return null;
  const probeCtx = probe.getContext('2d');
  if (!probeCtx || typeof probeCtx.createImageData !== 'function') return null;

  const pool = [];
  for (let tIdx = 0; tIdx < GRAIN_TILE_COUNT; tIdx += 1) {
    const tile = tIdx === 0 ? probe : createOffscreenCanvas(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
    const ctx = tIdx === 0 ? probeCtx : tile.getContext('2d');
    const img = ctx.createImageData(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
    const data = img.data;
    const seedBase = 17903 + tIdx * 104729;
    let state = seedBase >>> 0;
    for (let i = 0; i < data.length; i += 4) {
      // Fast deterministic xorshift32 per pixel (identical across platforms)
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const u = (state >>> 0) / 4294967296;
      const v = Math.round(clamp(128 + (u - 0.5) * 210, 0, 255));
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    pool.push(tile);
  }
  grainTilePool = pool;
  return grainTilePool;
}

/**
 * Deterministic seeded film grain + warm/cold radial vignette post-pass.
 */
export function applyFilmGrainAndVignette(g, width, height, lt = 0, opts = {}) {
  if (!g) return;
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const grain = opts.grain !== undefined ? clamp(Number(opts.grain), 0, 0.5) : 0.045;
  const vignette = opts.vignette !== undefined ? clamp(Number(opts.vignette), 0, 1) : 0.5;
  const warm = opts.warm !== undefined ? clamp(Number(opts.warm), 0, 1) : 0;

  g.save();
  if (typeof g.setTransform === 'function') g.setTransform(1, 0, 0, 1, 0, 0);

  if (vignette > 0.001) {
    const cx = W * 0.5;
    const cy = H * 0.5;
    const r0 = Math.min(W, H) * (opts.isLight ? 0.44 : 0.36);
    const r1 = Math.hypot(cx, cy) * 1.04;
    const vr = opts.isLight ? Math.round(lerp(42, 68, warm)) : Math.round(lerp(2, 22, warm));
    const vg = opts.isLight ? Math.round(lerp(36, 54, warm)) : Math.round(lerp(3, 13, warm));
    const vb = opts.isLight ? Math.round(lerp(30, 38, warm)) : Math.round(lerp(8, 5, warm));
    const edgeStrength = opts.isLight ? clamp(vignette * 0.62, 0, 0.55) : clamp(vignette * 0.94, 0, 0.95);
    const grad = g.createRadialGradient(cx, cy, r0, cx, cy, r1);
    grad.addColorStop(0, `rgba(${vr},${vg},${vb},0)`);
    grad.addColorStop(0.6, `rgba(${vr},${vg},${vb},${(edgeStrength * 0.28).toFixed(4)})`);
    grad.addColorStop(1, `rgba(${vr},${vg},${vb},${edgeStrength.toFixed(4)})`);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  }

  if (grain > 0.001) {
    const frameStep = Math.floor(Math.max(0, Number(lt) || 0) * 24);
    const tiles = getGrainTiles();
    if (tiles && tiles.length) {
      const tile = tiles[frameStep % tiles.length];
      const ox = -Math.floor(seededRandom(frameStep * 37 + 11) * (GRAIN_TILE_SIZE * 0.5));
      const oy = -Math.floor(seededRandom(frameStep * 73 + 29) * (GRAIN_TILE_SIZE * 0.5));
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = clamp(grain * 1.85, 0, 0.45);
      for (let y = oy; y < H; y += GRAIN_TILE_SIZE) {
        for (let x = ox; x < W; x += GRAIN_TILE_SIZE) {
          g.drawImage(tile, x, y);
        }
      }
    } else {
      // Lightweight deterministic fallback for headless/mock contexts without ImageData
      const count = Math.max(16, Math.round(90 * (grain / 0.05)));
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < count; i += 1) {
        const s0 = frameStep * 131 + i * 17;
        const px = seededRandom(s0 + 1) * W;
        const py = seededRandom(s0 + 2) * H;
        const bright = seededRandom(s0 + 3) > 0.5 ? 255 : 0;
        g.fillStyle = `rgba(${bright},${bright},${bright},${(grain * 0.65).toFixed(4)})`;
        g.fillRect(px, py, 2, 2);
      }
    }
  }

  g.restore();
}

/**
 * Nocturne starfield (~380 twinkling stars + deep blue central glow pool).
 */
export function drawStarfield(g, width, height, lt = 0, opts = {}) {
  if (!g) return;
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const count = Number.isFinite(Number(opts.count)) ? Math.max(0, Math.round(Number(opts.count))) : 380;
  const seed = Number.isFinite(Number(opts.seed)) ? Number(opts.seed) : 104729;
  const glowColor = opts.glowColor || '#0B1830';
  const glowAlpha = Number.isFinite(Number(opts.glowAlpha)) ? clamp(Number(opts.glowAlpha), 0, 1) : 0.62;
  const t = Number(lt) || 0;

  g.save();
  if (opts.fillBg) {
    g.fillStyle = typeof opts.fillBg === 'string' ? opts.fillBg : '#010104';
    g.fillRect(0, 0, W, H);
  }

  // Central deep blue atmospheric glow pool
  if (glowAlpha > 0.001) {
    const cx = W * 0.5;
    const cy = H * 0.48;
    const r = Math.max(W, H) * 0.56;
    const pool = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    pool.addColorStop(0, rgbStr(glowColor, glowAlpha, [11, 24, 48]));
    pool.addColorStop(0.55, rgbStr(glowColor, glowAlpha * 0.36, [11, 24, 48]));
    pool.addColorStop(1, rgbStr(glowColor, 0, [11, 24, 48]));
    g.fillStyle = pool;
    g.fillRect(0, 0, W, H);
  }

  // Deterministic twinkling stars
  const scale = Math.min(W, H) / 1080;
  for (let i = 0; i < count; i += 1) {
    const h1 = seededRandom(seed + i * 17.13);
    const h2 = seededRandom(seed + i * 31.71 + 3);
    const h3 = seededRandom(seed + i * 47.29 + 7);
    const h4 = seededRandom(seed + i * 61.17 + 11);
    const h5 = seededRandom(seed + i * 79.31 + 19);
    const x = h1 * W;
    const y = h2 * H;
    const radius = (0.55 + h3 * h3 * 1.85) * Math.max(0.65, scale);
    const twinkle = 0.6 + 0.4 * Math.sin(t * (0.55 + h5 * 2.1) + h4 * TAU * 3);
    const a = clamp((0.18 + h4 * 0.68) * twinkle, 0, 1);
    const starCol = h5 > 0.9 ? [248, 226, 180] : h5 > 0.74 ? [156, 200, 248] : [232, 240, 250];

    if (h3 > 0.88) {
      const hr = radius * 4.2;
      const hg = g.createRadialGradient(x, y, 0, x, y, hr);
      hg.addColorStop(0, `rgba(${starCol[0]},${starCol[1]},${starCol[2]},${(a * 0.45).toFixed(4)})`);
      hg.addColorStop(1, `rgba(${starCol[0]},${starCol[1]},${starCol[2]},0)`);
      g.fillStyle = hg;
      g.beginPath();
      g.arc(x, y, hr, 0, TAU);
      g.fill();
    }

    g.fillStyle = `rgba(${starCol[0]},${starCol[1]},${starCol[2]},${a.toFixed(4)})`;
    g.beginPath();
    g.arc(x, y, radius, 0, TAU);
    g.fill();
  }

  g.restore();
}

/**
 * Cinema world backdrop (used automatically when `meta.cinema` is enabled).
 * Supports all 8 worlds (nocturne, gilded, fable, editorial, ink [paper & dark], chalk, blueprint, botanical) across 16:9 and 9:16.
 */
export function drawCinemaBackdrop(g, width, height, lt = 0, cinemaCfg = null) {
  if (!g) return;
  const cfg = cinemaCfg?.world ? cinemaCfg : resolveCinemaConfig(cinemaCfg || true);
  const world = cfg.world;
  const { W, H, isPortrait, s, safeTop, safeBottom, safeLeft, safeRight } = getCinemaMetrics(width, height);
  const t = Number(lt) || 0;

  g.save();
  const isDarkVariant = (world.name === 'vibe-ink' || world.name === 'vibe-fable') && cfg.dark;
  const baseBg = isDarkVariant
    ? (cfg.bg || world.darkBg || '#0D1114')
    : (cfg.bg && cfg.bg !== world.bg
      ? cfg.bg
      : mixHex(world.bgCold || world.bg, world.bgWarm || world.bg, cfg.warm));
  g.fillStyle = baseBg;
  g.fillRect(0, 0, W, H);

  if (world.name === 'vibe-nocturne') {
    drawStarfield(g, W, H, t, { count: world.starCount || 380, glowColor: world.pool, glowAlpha: world.poolAlpha });
  } else if (world.name === 'vibe-fable' && !cfg.dark) {
    drawPaperTexture(g, W, H, {
      tone: baseBg,
      fiberAlpha: world.paperFiberAlpha ?? 0.065,
      deckle: false,
      seed: 37,
    });
    const poolCol = mixHex(world.poolCold || '#EDE4D3', world.pool || '#FFFDF7', cfg.warm);
    const pg = g.createRadialGradient(W * 0.5, H * (isPortrait ? 0.38 : 0.4), 0, W * 0.5, H * 0.42, Math.max(W, H) * 0.62);
    pg.addColorStop(0, rgbStr(poolCol, world.poolAlpha * 0.78));
    pg.addColorStop(1, rgbStr(poolCol, 0));
    g.fillStyle = pg;
    g.fillRect(0, 0, W, H);
  } else if (world.name === 'vibe-editorial') {
    drawPaperTexture(g, W, H, {
      tone: baseBg,
      fiberAlpha: world.paperFiberAlpha ?? 0.085,
      deckle: false,
      seed: 19,
    });
    // Soft overhead daylight studio pool
    const poolCol = mixHex(world.poolCold || '#E5ECF5', world.pool || '#FFFFFF', cfg.warm);
    const pg = g.createRadialGradient(W * 0.45, H * (isPortrait ? 0.36 : 0.34), 0, W * 0.45, H * 0.4, Math.max(W, H) * 0.62);
    pg.addColorStop(0, rgbStr(poolCol, world.poolAlpha * 0.72));
    pg.addColorStop(1, rgbStr(poolCol, 0));
    g.fillStyle = pg;
    g.fillRect(0, 0, W, H);

    // Subtle editorial blueprint registration frame & fine crosshairs (non-intrusive)
    const padL = isPortrait ? safeLeft * 0.72 : Math.round(42 * s);
    const padR = isPortrait ? Math.max(padL, safeRight * 0.45) : Math.round(42 * s);
    const padT = isPortrait ? safeTop * 0.78 : Math.round(36 * s);
    const padB = isPortrait ? safeBottom * 0.55 : Math.round(36 * s);
    const frameW = Math.max(10, W - padL - padR);
    const frameH = Math.max(10, H - padT - padB);
    g.strokeStyle = 'rgba(31,79,163,0.08)';
    g.lineWidth = Math.max(1, 1.1 * s);
    g.strokeRect(padL, padT, frameW, frameH);
    const tick = Math.round(12 * s);
    g.strokeStyle = 'rgba(31,79,163,0.20)';
    for (const [cx, cy] of [
      [padL, padT], [padL + frameW, padT],
      [padL, padT + frameH], [padL + frameW, padT + frameH],
    ]) {
      g.beginPath();
      g.moveTo(cx - tick, cy);
      g.lineTo(cx + tick, cy);
      g.moveTo(cx, cy - tick);
      g.lineTo(cx, cy + tick);
      g.stroke();
    }
  } else if (world.name === 'vibe-ink') {
    if (isDarkVariant) {
      // Dark Xuan-ink wash mode (#0D1114)
      const pg = g.createRadialGradient(W * 0.5, H * (isPortrait ? 0.42 : 0.44), 0, W * 0.5, H * 0.46, Math.max(W, H) * 0.56);
      pg.addColorStop(0, rgbStr(world.darkPool || '#1B2329', 0.55));
      pg.addColorStop(1, rgbStr(world.darkPool || '#1B2329', 0));
      g.fillStyle = pg;
      g.fillRect(0, 0, W, H);
      // Soft drifting ink-mist clouds along edges
      for (let i = 0; i < 4; i += 1) {
        const h1 = seededRandom(701 + i * 29);
        const h2 = seededRandom(733 + i * 47);
        const cx = W * (i % 2 === 0 ? 0.14 + h1 * 0.2 : 0.72 + h1 * 0.22) + Math.sin(t * 0.12 + i * 1.7) * 26 * s;
        const cy = H * (0.22 + h2 * 0.56) + Math.cos(t * 0.1 + i * 2.1) * 18 * s;
        const r = Math.min(W, H) * (0.34 + h1 * 0.24);
        const wg = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
        wg.addColorStop(0, 'rgba(38,48,56,0.26)');
        wg.addColorStop(0.6, 'rgba(26,34,40,0.10)');
        wg.addColorStop(1, 'rgba(13,17,20,0)');
        g.fillStyle = wg;
        g.beginPath();
        g.arc(cx, cy, r, 0, TAU);
        g.fill();
      }
    } else {
      // Warm Xuan paper (#EFE9DC) + delicate ink wash clouds along outer perimeter
      drawPaperTexture(g, W, H, {
        tone: baseBg,
        fiberAlpha: world.paperFiberAlpha ?? 0.1,
        deckle: false,
        seed: 73,
      });
      const pg = g.createRadialGradient(W * 0.5, H * (isPortrait ? 0.4 : 0.44), 0, W * 0.5, H * 0.44, Math.max(W, H) * 0.55);
      pg.addColorStop(0, rgbStr(world.pool || '#FBF7EE', world.poolAlpha * 0.75));
      pg.addColorStop(1, rgbStr(world.pool || '#FBF7EE', 0));
      g.fillStyle = pg;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 4; i += 1) {
        const h1 = seededRandom(811 + i * 31);
        const h2 = seededRandom(853 + i * 43);
        const cx = W * (i % 2 === 0 ? 0.08 + h1 * 0.18 : 0.76 + h1 * 0.18) + Math.sin(t * 0.1 + i * 1.9) * 22 * s;
        const cy = H * (0.18 + h2 * 0.58) + Math.cos(t * 0.08 + i * 2.3) * 16 * s;
        const r = Math.min(W, H) * (0.32 + h1 * 0.22);
        const wg = g.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
        wg.addColorStop(0, 'rgba(38,44,48,0.065)');
        wg.addColorStop(0.55, 'rgba(48,54,58,0.025)');
        wg.addColorStop(1, 'rgba(48,54,58,0)');
        g.fillStyle = wg;
        g.beginPath();
        g.arc(cx, cy, r, 0, TAU);
        g.fill();
      }
    }
  } else if (world.name === 'vibe-chalk') {
    // Deep slate chalkboard overhead lamp pool
    const poolCol = mixHex(world.poolCold || '#15231E', world.pool || '#1C2D26', cfg.warm);
    const pg = g.createRadialGradient(W * 0.5, H * (isPortrait ? 0.36 : 0.4), 0, W * 0.5, H * 0.44, Math.max(W, H) * 0.6);
    pg.addColorStop(0, rgbStr(poolCol, world.poolAlpha));
    pg.addColorStop(0.6, rgbStr(poolCol, world.poolAlpha * 0.34));
    pg.addColorStop(1, rgbStr(poolCol, 0));
    g.fillStyle = pg;
    g.fillRect(0, 0, W, H);

    // Subtle deterministic chalk-eraser smudge clouds & horizontal slate grain
    for (let i = 0; i < 9; i += 1) {
      const h1 = seededRandom(503 + i * 29.1);
      const h2 = seededRandom(541 + i * 43.7);
      const h3 = seededRandom(577 + i * 61.3);
      const h4 = seededRandom(619 + i * 79.9);
      const cx = (0.12 + h1 * 0.76) * W;
      const cy = (0.14 + h2 * 0.72) * H;
      const rx = (120 + h3 * 220) * s;
      const ry = (34 + h4 * 62) * s;
      const ang = (h4 - 0.5) * 0.55;
      g.save();
      g.translate(cx, cy);
      g.rotate(ang);
      const sg = g.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      const aSmudge = 0.02 + h3 * 0.026;
      sg.addColorStop(0, `rgba(242,239,228,${aSmudge.toFixed(4)})`);
      sg.addColorStop(0.55, `rgba(242,239,228,${(aSmudge * 0.42).toFixed(4)})`);
      sg.addColorStop(1, 'rgba(242,239,228,0)');
      g.fillStyle = sg;
      g.scale(1, ry / rx);
      g.beginPath();
      g.arc(0, 0, rx, 0, TAU);
      g.fill();
      g.restore();
    }

    // Fine chalk-dust streaks across the slate surface
    g.save();
    g.strokeStyle = 'rgba(242,239,228,0.032)';
    g.lineCap = 'round';
    for (let i = 0; i < 18; i += 1) {
      const h1 = seededRandom(907 + i * 19.3);
      const h2 = seededRandom(941 + i * 37.1);
      const h3 = seededRandom(977 + i * 53.9);
      const x0 = h1 * W * 0.85;
      const y0 = (0.1 + h2 * 0.8) * H;
      const len = (90 + h3 * 240) * s;
      const slope = (h1 - 0.5) * 18 * s;
      g.lineWidth = (1.2 + h3 * 2.4) * s;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 + len * 0.5, y0 + slope * 0.6, x0 + len, y0 + slope);
      g.stroke();
    }
    g.restore();
  } else if (world.name === 'vibe-blueprint') {
    // Deep cobalt blueprint radial lighting pool
    const poolCol = mixHex(world.poolCold || '#0C2547', world.pool || '#12335C', cfg.warm);
    const pg = g.createRadialGradient(W * 0.5, H * (isPortrait ? 0.4 : 0.45), 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.62);
    pg.addColorStop(0, rgbStr(poolCol, world.poolAlpha));
    pg.addColorStop(0.6, rgbStr(poolCol, world.poolAlpha * 0.32));
    pg.addColorStop(1, rgbStr(poolCol, 0));
    g.fillStyle = pg;
    g.fillRect(0, 0, W, H);

    // Millimeter minor & major engineering grid centered strictly on (W * 0.5, H * 0.5)
    const minorStep = Math.max(18, Math.round(24 * s));
    const majorStep = minorStep * 4;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const startXMinor = cx - Math.ceil(cx / minorStep) * minorStep;
    const startYMinor = cy - Math.ceil(cy / minorStep) * minorStep;

    g.save();
    g.strokeStyle = 'rgba(56,189,248,0.065)';
    g.lineWidth = Math.max(0.8, 0.9 * s);
    g.beginPath();
    for (let x = startXMinor; x <= W; x += minorStep) {
      g.moveTo(x, 0);
      g.lineTo(x, H);
    }
    for (let y = startYMinor; y <= H; y += minorStep) {
      g.moveTo(0, y);
      g.lineTo(W, y);
    }
    g.stroke();

    const startXMajor = cx - Math.ceil(cx / majorStep) * majorStep;
    const startYMajor = cy - Math.ceil(cy / majorStep) * majorStep;
    g.strokeStyle = 'rgba(56,189,248,0.14)';
    g.lineWidth = Math.max(1, 1.15 * s);
    g.beginPath();
    for (let x = startXMajor; x <= W; x += majorStep) {
      g.moveTo(x, 0);
      g.lineTo(x, H);
    }
    for (let y = startYMajor; y <= H; y += majorStep) {
      g.moveTo(0, y);
      g.lineTo(W, y);
    }
    g.stroke();

    // Subtle slow deterministic thermal/CAD scanline sweep
    const scanY = (((t * 38 * s) % (H + 160 * s)) + (H + 160 * s)) % (H + 160 * s) - 80 * s;
    const scanGrad = g.createLinearGradient(0, scanY - 60 * s, 0, scanY + 60 * s);
    scanGrad.addColorStop(0, 'rgba(56,189,248,0)');
    scanGrad.addColorStop(0.5, 'rgba(56,189,248,0.065)');
    scanGrad.addColorStop(1, 'rgba(56,189,248,0)');
    g.fillStyle = scanGrad;
    g.fillRect(0, scanY - 60 * s, W, 120 * s);

    // Safe-zone symmetric coordinate frame & ruler ticks (preserves cx = W * 0.50 in 9:16)
    const padL = isPortrait ? safeLeft * 0.72 : Math.round(40 * s);
    const padR = isPortrait ? safeRight * 0.72 : Math.round(40 * s);
    const padT = isPortrait ? safeTop * 0.76 : Math.round(32 * s);
    const padB = isPortrait ? safeBottom * 0.62 : Math.round(32 * s);
    const frameW = Math.max(10, W - padL - padR);
    const frameH = Math.max(10, H - padT - padB);
    g.strokeStyle = 'rgba(56,189,248,0.22)';
    g.lineWidth = Math.max(1, 1.1 * s);
    g.strokeRect(padL, padT, frameW, frameH);

    // Coordinate scale ticks & numeric markers along top & left rails
    const tickCountX = isPortrait ? 6 : 12;
    const tickCountY = isPortrait ? 10 : 6;
    const tickLen = Math.round(7 * s);
    g.font = `500 ${Math.round(10 * s)}px ${FONT_MONO}`;
    g.fillStyle = 'rgba(147,180,216,0.42)';
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.beginPath();
    for (let i = 1; i < tickCountX; i += 1) {
      const tx = padL + (frameW * i) / tickCountX;
      g.moveTo(tx, padT);
      g.lineTo(tx, padT + tickLen);
      g.moveTo(tx, padT + frameH - tickLen);
      g.lineTo(tx, padT + frameH);
      if (i % 2 === 0) g.fillText(String(i * 10).padStart(2, '0'), tx, padT - 3 * s);
    }
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (let j = 1; j < tickCountY; j += 1) {
      const ty = padT + (frameH * j) / tickCountY;
      g.moveTo(padL, ty);
      g.lineTo(padL + tickLen, ty);
      g.moveTo(padL + frameW - tickLen, ty);
      g.lineTo(padL + frameW, ty);
      if (j % 2 === 0) g.fillText(`Y${j}`, padL - 5 * s, ty);
    }
    g.stroke();

    // Orange registration accent ticks at mid-edges
    g.strokeStyle = 'rgba(251,146,60,0.48)';
    g.lineWidth = Math.max(1.2, 1.5 * s);
    g.beginPath();
    g.moveTo(cx - 10 * s, padT);
    g.lineTo(cx + 10 * s, padT);
    g.moveTo(cx - 10 * s, padT + frameH);
    g.lineTo(cx + 10 * s, padT + frameH);
    g.stroke();
    g.restore();
  } else if (world.name === 'vibe-botanical') {
    // Warm archival parchment fibers
    drawPaperTexture(g, W, H, {
      tone: baseBg,
      fiberAlpha: world.paperFiberAlpha ?? 0.095,
      deckle: false,
      seed: 109,
    });
    const poolCol = mixHex(world.poolCold || '#E4D6BA', world.pool || '#FAF2E1', cfg.warm);
    const pg = g.createRadialGradient(W * 0.5, H * (isPortrait ? 0.38 : 0.42), 0, W * 0.5, H * 0.42, Math.max(W, H) * 0.6);
    pg.addColorStop(0, rgbStr(poolCol, world.poolAlpha * 0.78));
    pg.addColorStop(1, rgbStr(poolCol, 0));
    g.fillStyle = pg;
    g.fillRect(0, 0, W, H);

    // Classic double-line copperplate engraved border (symmetric in 9:16 so cx = W * 0.50)
    const padL = isPortrait ? safeLeft * 0.72 : Math.round(44 * s);
    const padR = isPortrait ? safeRight * 0.72 : Math.round(44 * s);
    const padT = isPortrait ? safeTop * 0.76 : Math.round(36 * s);
    const padB = isPortrait ? safeBottom * 0.62 : Math.round(36 * s);
    const frameW = Math.max(12, W - padL - padR);
    const frameH = Math.max(12, H - padT - padB);
    const inset = Math.round(7 * s);

    g.save();
    g.strokeStyle = 'rgba(45,90,67,0.26)';
    g.lineWidth = Math.max(1.2, 1.6 * s);
    g.strokeRect(padL, padT, frameW, frameH);

    g.strokeStyle = 'rgba(36,27,18,0.18)';
    g.lineWidth = Math.max(0.8, 1.0 * s);
    g.strokeRect(padL + inset, padT + inset, Math.max(4, frameW - inset * 2), Math.max(4, frameH - inset * 2));

    // Delicate copperplate corner diamond ornaments
    const d = Math.round(5.5 * s);
    g.fillStyle = 'rgba(179,71,42,0.42)';
    for (const [ox, oy] of [
      [padL + inset, padT + inset],
      [padL + frameW - inset, padT + inset],
      [padL + inset, padT + frameH - inset],
      [padL + frameW - inset, padT + frameH - inset],
    ]) {
      g.beginPath();
      g.moveTo(ox, oy - d);
      g.lineTo(ox + d, oy);
      g.lineTo(ox, oy + d);
      g.lineTo(ox - d, oy);
      g.closePath();
      g.fill();
    }
    g.restore();
  } else {
    const activePool = isDarkVariant && world.darkPool ? world.darkPool : world.pool;
    const poolCol = mixHex(world.poolCold || activePool, activePool, cfg.warm);
    const poolCy = H * (isPortrait ? 0.42 : 0.44);
    const poolR = Math.max(W, H) * (isPortrait ? 0.5 : 0.58);
    const pg = g.createRadialGradient(W * 0.5, poolCy, 0, W * 0.5, poolCy, poolR);
    pg.addColorStop(0, rgbStr(poolCol, world.poolAlpha));
    pg.addColorStop(1, rgbStr(poolCol, 0));
    g.fillStyle = pg;
    g.fillRect(0, 0, W, H);

    if (world.floorGlow && cfg.warm > 0.1) {
      const fg = g.createRadialGradient(W * 0.5, H * 1.02, 0, W * 0.5, H * 1.02, W * (isPortrait ? 0.72 : 0.52));
      fg.addColorStop(0, rgbStr(world.floorGlow, 0.42 * cfg.warm));
      fg.addColorStop(1, rgbStr(world.floorGlow, 0));
      g.fillStyle = fg;
      g.fillRect(0, 0, W, H);
    }

    if (world.name === 'vibe-gilded') {
      drawBokeh(g, W, H, t, { count: 22, color: '#E7C477', alpha: 0.045, minRadius: 8 * s, maxRadius: 28 * s, vx: 4, vy: -3.5, seed: 41 });
    }
  }
  g.restore();
}

/**
 * Luminous comet motif: white core + inner halo + outer halo (0.8 : 1.6 : 4.2) + tapered tail.
 */
export function drawComet(g, x, y, vx = 1, vy = 0, opts = {}) {
  if (!g) return;
  const alpha = opts.alpha !== undefined ? clamp(Number(opts.alpha), 0, 1) : 1;
  if (alpha <= 0.001) return;

  const color = opts.color || '#CFE6FF';
  const radius = Math.max(1, Number(opts.radius) || 12);
  const tailLen = Math.max(0, opts.tailLen !== undefined ? Number(opts.tailLen) : 240);
  const speed = Math.hypot(Number(vx) || 0, Number(vy) || 0);
  const ux = speed > 1e-6 ? Number(vx) / speed : 1;
  const uy = speed > 1e-6 ? Number(vy) / speed : 0;
  const px = -uy;
  const py = ux;

  g.save();
  g.globalCompositeOperation = 'lighter';

  // 1) Tapered comet tail trailing along (-ux, -uy)
  if (tailLen > 1) {
    const tx = x - ux * tailLen;
    const ty = y - uy * tailLen;
    const headHalfW = radius * 0.62;
    const tailGrad = g.createLinearGradient(x, y, tx, ty);
    tailGrad.addColorStop(0, rgbStr(color, 0.72 * alpha));
    tailGrad.addColorStop(0.28, rgbStr(color, 0.34 * alpha));
    tailGrad.addColorStop(1, rgbStr(color, 0));
    g.fillStyle = tailGrad;
    g.beginPath();
    g.moveTo(x + px * headHalfW, y + py * headHalfW);
    g.lineTo(tx, ty);
    g.lineTo(x - px * headHalfW, y - py * headHalfW);
    g.closePath();
    g.fill();

    // Fine luminous tail spine
    const spineGrad = g.createLinearGradient(x, y, tx, ty);
    spineGrad.addColorStop(0, `rgba(255,255,255,${(0.85 * alpha).toFixed(4)})`);
    spineGrad.addColorStop(0.4, rgbStr(color, 0.42 * alpha));
    spineGrad.addColorStop(1, rgbStr(color, 0));
    g.strokeStyle = spineGrad;
    g.lineWidth = Math.max(1, radius * 0.16);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(tx, ty);
    g.stroke();
  }

  // 2) Outer halo (radius * 4.2)
  const rOuter = radius * 4.2;
  const outer = g.createRadialGradient(x, y, 0, x, y, rOuter);
  outer.addColorStop(0, rgbStr(color, 0.28 * alpha));
  outer.addColorStop(0.45, rgbStr(color, 0.11 * alpha));
  outer.addColorStop(1, rgbStr(color, 0));
  g.fillStyle = outer;
  g.beginPath();
  g.arc(x, y, rOuter, 0, TAU);
  g.fill();

  // 3) Inner halo (radius * 1.6)
  const rInner = radius * 1.6;
  const inner = g.createRadialGradient(x, y, 0, x, y, rInner);
  inner.addColorStop(0, rgbStr(color, 0.72 * alpha));
  inner.addColorStop(0.55, rgbStr(color, 0.28 * alpha));
  inner.addColorStop(1, rgbStr(color, 0));
  g.fillStyle = inner;
  g.beginPath();
  g.arc(x, y, rInner, 0, TAU);
  g.fill();

  // 4) Crisp white core (radius * 0.8)
  const rCore = radius * 0.8;
  const core = g.createRadialGradient(x, y, 0, x, y, rCore);
  core.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(4)})`);
  core.addColorStop(0.55, rgbStr(color, 0.85 * alpha));
  core.addColorStop(1, rgbStr(color, 0));
  g.fillStyle = core;
  g.beginPath();
  g.arc(x, y, rCore, 0, TAU);
  g.fill();

  g.restore();
}

/**
 * Volumetric light shafts with drifting dust motes inside the beams.
 */
export function drawLightShafts(g, lt = 0, opts = {}) {
  if (!g) return;
  const t = Number(lt) || 0;
  const count = Math.max(1, Math.round(Number(opts.count ?? opts.n) || 3));
  const baseA = opts.alpha !== undefined ? Number(opts.alpha) : (opts.a !== undefined ? Number(opts.a) : 0.055);
  if (baseA <= 0.0005) return;

  const rgb = parseRgbTuple(opts.color || opts.rgb || '200,215,235');
  const rgbCsv = `${rgb[0]},${rgb[1]},${rgb[2]}`;
  const originX = opts.x !== undefined ? Number(opts.x) : 280;
  const originY = opts.y !== undefined ? Number(opts.y) : -80;
  const angle = opts.angle !== undefined ? Number(opts.angle) : 0.62;
  const len = Number(opts.len) || 1200;
  const w0 = Number(opts.w0) || 36;
  const w1 = Number(opts.w1) || 180;
  const gap = Number(opts.gap) || 70;
  const seed = Number(opts.seed) || 1;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const px = -sa;
  const py = ca;

  g.save();
  for (let i = 0; i < count; i += 1) {
    const off = (i - (count - 1) / 2) * gap;
    const ox = originX + px * off;
    const oy = originY + py * off;
    const ex = ox + ca * len;
    const ey = oy + sa * len;
    const pulse = (0.65 + 0.35 * Math.sin(t * 0.37 + i * 1.9)) * (0.86 + 0.14 * Math.sin(t * 1.25 + i));
    const a = clamp(baseA * pulse, 0, 1);
    const gr = g.createLinearGradient(ox, oy, ex, ey);
    gr.addColorStop(0, `rgba(${rgbCsv},${a.toFixed(4)})`);
    gr.addColorStop(0.55, `rgba(${rgbCsv},${(a * 0.45).toFixed(4)})`);
    gr.addColorStop(1, `rgba(${rgbCsv},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(ox + (px * w0) * 0.5, oy + (py * w0) * 0.5);
    g.lineTo(ex + (px * w1) * 0.5, ey + (py * w1) * 0.5);
    g.lineTo(ex - (px * w1) * 0.5, ey - (py * w1) * 0.5);
    g.lineTo(ox - (px * w0) * 0.5, oy - (py * w0) * 0.5);
    g.closePath();
    g.fill();
  }

  const motes = opts.motes !== undefined ? Math.max(0, Math.round(Number(opts.motes))) : 38;
  const moteA = opts.moteAlpha !== undefined ? Number(opts.moteAlpha) : (opts.moteA !== undefined ? Number(opts.moteA) : 0.48);
  for (let j = 0; j < motes; j += 1) {
    const h1 = seededRandom(j * 97 + 11 + seed);
    const h2 = seededRandom(j * 61 + 5 + seed * 3);
    const h3 = seededRandom(j * 23 + 7 + seed * 5);
    const u = ((h1 + t * 0.012 * (0.5 + h3)) % 1 + 1) % 1;
    const v = (h2 - 0.5) * 0.88 + 0.08 * Math.sin(t * 0.5 + j);
    const i = j % count;
    const off = (i - (count - 1) / 2) * gap;
    const ox = originX + px * off;
    const oy = originY + py * off;
    const w = lerp(w0, w1, u);
    const mx = ox + ca * len * u + px * v * w;
    const my = oy + sa * len * u + py * v * w;
    const tw = 0.5 + 0.5 * Math.sin(t * 2.1 + j * 1.7);
    const ma = clamp(moteA * (1 - u) * tw, 0, 1);
    g.fillStyle = `rgba(${rgbCsv},${ma.toFixed(4)})`;
    g.beginPath();
    g.arc(mx, my, 0.85 + 1.3 * h3, 0, TAU);
    g.fill();
  }
  g.restore();
}

/**
 * Out-of-focus optical bokeh discs drifting deterministically in screen space.
 */
export function drawBokeh(g, width, height, lt = 0, opts = {}) {
  if (!g) return;
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const t = Number(lt) || 0;
  const count = Math.max(0, Math.round(Number(opts.count ?? opts.n) || 14));
  const baseA = opts.alpha !== undefined ? Number(opts.alpha) : (opts.a !== undefined ? Number(opts.a) : 0.06);
  if (count <= 0 || baseA <= 0.0005) return;

  const rgb = parseRgbTuple(opts.color || opts.rgb || '255,175,105');
  const rgbCsv = `${rgb[0]},${rgb[1]},${rgb[2]}`;
  const seed = Number(opts.seed) || 1;
  const minR = Array.isArray(opts.r) ? Number(opts.r[0]) : (opts.minRadius !== undefined ? Number(opts.minRadius) : 28);
  const maxR = Array.isArray(opts.r) ? Number(opts.r[1]) : (opts.maxRadius !== undefined ? Number(opts.maxRadius) : 96);
  const vxBase = opts.vx !== undefined ? Number(opts.vx) : 7;
  const vyBase = opts.vy !== undefined ? Number(opts.vy) : -5;

  g.save();
  for (let i = 0; i < count; i += 1) {
    const h1 = seededRandom(seed * 131 + i * 17);
    const h2 = seededRandom(seed * 71 + i * 29);
    const h3 = seededRandom(seed * 13 + i * 37);
    const h4 = seededRandom(seed * 7 + i * 53);
    const r = Math.max(2, lerp(minR, maxR, h3));
    const vx = vxBase * (0.4 + h4);
    const vy = vyBase * (0.4 + h1);
    const Wd = W + 2 * r;
    const Hd = H + 2 * r;
    const x = ((((h1 * Wd + vx * t) % Wd) + Wd) % Wd) - r;
    const y = ((((h2 * Hd + vy * t) % Hd) + Hd) % Hd) - r + 6 * Math.sin(t * 0.4 + i);
    const tw = 0.55 + 0.45 * Math.sin(t * (0.3 + h4) + i * 2.3);
    const a = clamp(baseA * tw, 0, 1);

    const gr = g.createRadialGradient(x, y, r * 0.45, x, y, r);
    gr.addColorStop(0, `rgba(${rgbCsv},${(a * 0.78).toFixed(4)})`);
    gr.addColorStop(0.82, `rgba(${rgbCsv},${a.toFixed(4)})`);
    gr.addColorStop(1, `rgba(${rgbCsv},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  g.restore();
}

// Helper: measure & render letter-spaced centered characters with per-char callbacks
function drawTrackedChars(g, chars, cx, cy, {
  font, size, track = 0, baseColor = '#FFFFFF',
  shadowColor = 'rgba(0,0,0,0.65)', shadowBlur = 0, shadowY = 0,
  gradientStops = null, maxWidth = 0, perChar = null,
}) {
  if (!chars.length) return 0;
  g.save();
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  let widths = chars.map((c) => {
    const m = g.measureText(c.ch);
    return Number.isFinite(m?.width) && m.width > 0 ? m.width : size * 0.6;
  });
  let totalW = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * track;

  let scaleFit = 1;
  if (maxWidth > 0 && totalW > maxWidth) {
    scaleFit = maxWidth / totalW;
    g.translate(cx, cy);
    g.scale(scaleFit, scaleFit);
    g.translate(-cx, -cy);
  }

  let cursorX = cx - totalW * 0.5;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i].ch;
    const cw = widths[i];
    const px = cursorX + cw * 0.5;
    const mod = perChar ? perChar(i, chars[i]) : null;
    const a = mod && mod.alpha !== undefined ? clamp(mod.alpha, 0, 1) : 1;
    if (a > 0.002) {
      const dy = mod && Number.isFinite(mod.dy) ? mod.dy : 0;
      const blur = mod && Number.isFinite(mod.blur) ? Math.max(0, mod.blur) : 0;
      g.save();
      g.globalAlpha *= a;
      if (blur > 0.25) g.filter = `blur(${blur.toFixed(1)}px)`;
      if (shadowBlur > 0) {
        g.shadowColor = shadowColor;
        g.shadowBlur = shadowBlur;
        g.shadowOffsetX = 0;
        g.shadowOffsetY = shadowY;
      }
      if (gradientStops && !mod?.color) {
        const grad = g.createLinearGradient(0, cy + dy - size * 0.55, 0, cy + dy + size * 0.55);
        for (const [stop, col] of gradientStops) grad.addColorStop(stop, col);
        g.fillStyle = grad;
      } else {
        g.fillStyle = mod?.color || baseColor;
      }
      g.fillText(ch, px, cy + dy);
      if (blur > 0.25) g.filter = 'none';
      g.restore();
    }
    cursorX += cw + track;
  }

  g.restore();
  return totalW * scaleFit;
}

function measureTrackedLine(g, chars, size, track) {
  let w = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const m = g.measureText(chars[i].ch);
    w += Number.isFinite(m?.width) && m.width > 0 ? m.width : size * 0.6;
  }
  return w + Math.max(0, chars.length - 1) * track;
}

/**
 * Deterministic wrapping for parsed markup character arrays.
 * Preserves each character's original index (`origIdx`) so per-char reveal stagger flows continuously.
 */
function wrapMarkupChars(g, chars, font, size, track, maxWidth, maxLines = 3) {
  if (!chars.length) return [];
  const indexed = chars.map((c, idx) => ({ ...c, origIdx: idx }));

  // First split on explicit newlines
  const explicitLines = [];
  let buf = [];
  for (const c of indexed) {
    if (c.ch === '\n') {
      explicitLines.push(buf);
      buf = [];
    } else if (c.ch !== '\r') {
      buf.push(c);
    }
  }
  if (buf.length) explicitLines.push(buf);

  g.save();
  g.font = font;
  const out = [];
  for (const rawLine of explicitLines) {
    if (!rawLine.length) continue;
    const totalW = measureTrackedLine(g, rawLine, size, track);
    if (!maxWidth || totalW <= maxWidth * 1.02 || rawLine.length <= 4) {
      out.push(rawLine);
      continue;
    }
    // Greedy balanced wrap respecting spaces & CJK punctuation boundaries
    const targetLines = Math.min(maxLines, Math.max(2, Math.ceil(totalW / maxWidth)));
    const targetW = Math.min(maxWidth, (totalW / targetLines) * 1.12);
    let cur = [];
    let curW = 0;
    for (let i = 0; i < rawLine.length; i += 1) {
      const item = rawLine[i];
      const m = g.measureText(item.ch);
      const cw = Number.isFinite(m?.width) && m.width > 0 ? m.width : size * 0.6;
      const addW = cur.length > 0 ? cw + track : cw;
      if (cur.length > 0 && curW + addW > targetW && out.length < maxLines - 1) {
        // Avoid starting next line with closing punctuation
        if (/^[，。！？、：；,.!?:;》）」』)]$/.test(item.ch)) {
          cur.push(item);
          out.push(cur);
          cur = [];
          curW = 0;
          continue;
        }
        // Trim trailing space on wrap
        while (cur.length && cur[cur.length - 1].ch === ' ') cur.pop();
        if (cur.length) out.push(cur);
        cur = item.ch === ' ' ? [] : [item];
        curW = item.ch === ' ' ? 0 : cw;
      } else {
        cur.push(item);
        curW += addW;
      }
    }
    while (cur.length && cur[cur.length - 1].ch === ' ') cur.pop();
    if (cur.length) out.push(cur);
  }
  g.restore();
  return out.slice(0, maxLines);
}

/**
 * Borderless centered cinema subtitles with dual-aspect (16:9 & 9:16 Douyin safe zone) responsive sizing & wrapping.
 * Styles:
 * - 'cinema-gilded': per-char blur-to-sharp reveal (9px -> 0) in serif Bold
 * - 'cinema-bilingual': smooth whole-line fade + delayed English italic line below (+0.18s)
 * - 'cinema-serif': crisp per-char rise reveal in clean sans/serif Bold
 */
export function drawCinemaSubtitles(g, lt, subtitles, style = 'cinema-serif', opts = {}) {
  if (!g || !Array.isArray(subtitles) || subtitles.length === 0) return;
  const metrics = getCinemaMetrics(opts.width || 1920, opts.height || 1080);
  const { W, H, isPortrait, isSquare, s, contentW, contentCx } = metrics;
  const t = Number(lt) || 0;
  const cleanStyle = CINEMA_CAPTION_STYLES.includes(style) ? style : 'cinema-serif';
  const defaultWorldName = cleanStyle === 'cinema-bilingual' || cleanStyle === 'cinema-glass'
    ? 'vibe-nocturne'
    : cleanStyle === 'cinema-gilded'
      ? 'vibe-gilded'
      : 'vibe-fable';
  const world = opts.world ? getWorld(opts.world) : getWorld(defaultWorldName);
  const isLight = opts.isLight !== undefined ? Boolean(opts.isLight) : Boolean(world.isLight);
  const pal = !isLight && world.darkPalette ? world.darkPalette : world.palette;
  const cx = isPortrait ? contentCx : W * 0.5;
  const maxWidth = isPortrait ? contentW * 0.96 : (isSquare ? W * 0.86 : W * 0.9);
  const portraitSizeFactor = isPortrait ? 0.86 : (isSquare ? 0.92 : 1);

  for (const item of subtitles) {
    if (!item || typeof item !== 'object') continue;
    const start = Number(item.start ?? item.a ?? 0);
    const end = Number(item.end ?? item.b ?? 0);
    if (!Number.isFinite(start) || !Number.isFinite(end) || t < start || t > end) continue;
    const rawText = String(item.text ?? item.zh ?? '').trim();
    if (!rawText) continue;

    const chars = parseCinemaMarkup(rawText);
    if (!chars.length) continue;

    const bigLevel = item.big === 2 ? 2 : item.big ? 1 : 0;
    const customY = Number.isFinite(Number(item.y))
      ? (Number(item.y) <= 1 ? H * Number(item.y) : Number(item.y) * s)
      : null;

    if (cleanStyle === 'cinema-glass') {
      const size = Math.round((bigLevel === 2 ? 48 : bigLevel === 1 ? 42 : 36) * s * (isPortrait ? 0.92 : isSquare ? 0.94 : 1));
      const track = size * (isPortrait ? 0.04 : 0.06);
      const font = `700 ${size}px ${isLight ? FONT_SERIF : FONT_SANS}`;
      const padX = Math.round((isPortrait ? 28 : 34) * s);
      const padY = Math.round((isPortrait ? 16 : 18) * s);
      const maxBoxW = isPortrait ? contentW : (isSquare ? W * 0.84 : W * 0.82);
      const innerMaxW = Math.max(80 * s, maxBoxW - padX * 2);
      const lines = wrapMarkupChars(g, chars, font, size, track, innerMaxW, isPortrait ? 2 : 2);
      const lineStep = Math.round(size * 1.32);

      const enText = String(item.en || '').trim();
      const enSize = Math.round(20 * s * (isPortrait ? 0.88 : 1));
      const enGap = enText ? Math.round(size * 0.56) : 0;

      g.save();
      g.font = font;
      let maxLineW = 0;
      for (const ln of lines) {
        maxLineW = Math.max(maxLineW, measureTrackedLine(g, ln, size, track));
      }
      if (enText) {
        g.font = `italic 400 ${enSize}px ${FONT_LATIN_ITALIC}`;
        const enW = g.measureText(enText)?.width || enText.length * enSize * 0.55;
        maxLineW = Math.max(maxLineW, Math.min(innerMaxW, enW));
      }
      g.restore();

      const textBlockH = lines.length * lineStep + (enText ? enGap + enSize * 0.65 : 0);
      const boxW = clamp(maxLineW + padX * 2, Math.min(maxBoxW, 240 * s), maxBoxW);
      const boxH = textBlockH + padY * 2;
      const boxR = Math.round((isPortrait ? 16 : 18) * s);
      const enterK = smooth01(seg(t, start, start + 0.24));
      const alpha = fadeInOut(t, start, end, 0.24, 0.24);
      if (alpha <= 0.002) continue;

      const defaultCenterY = isPortrait ? H * 0.722 : (isSquare ? H * 0.855 : H * 0.875);
      const safeMaxBottom = isPortrait ? H - metrics.safeBottom - 10 * s : H - 14 * s;
      const boxCy = Math.min(customY ?? defaultCenterY, safeMaxBottom - boxH * 0.5) + lerp(8 * s, 0, easeOutCubic(enterK));
      const boxX = cx - boxW * 0.5;
      const boxY = boxCy - boxH * 0.5;
      const progress = clamp((t - start) / Math.max(0.05, end - start), 0, 1);

      const traceBox = (x, y, w, h, r) => {
        const rad = Math.max(0, Math.min(r, Math.min(w, h) * 0.5));
        g.beginPath();
        g.moveTo(x + rad, y);
        g.arcTo(x + w, y, x + w, y + h, rad);
        g.arcTo(x + w, y + h, x, y + h, rad);
        g.arcTo(x, y + h, x, y, rad);
        g.arcTo(x, y, x + w, y, rad);
        g.closePath();
      };

      g.save();
      g.globalAlpha *= alpha;

      // Frosted-glass rounded container (adaptive dark deep-navy vs light warm-cream)
      g.save();
      g.shadowColor = isLight ? 'rgba(64,46,28,0.14)' : 'rgba(0,0,0,0.48)';
      g.shadowBlur = Math.round((isLight ? 18 : 26) * s);
      g.shadowOffsetY = Math.round(6 * s);
      traceBox(boxX, boxY, boxW, boxH, boxR);
      g.fillStyle = isLight ? 'rgba(248,244,234,0.90)' : 'rgba(8,12,22,0.84)';
      g.fill();
      g.restore();

      // Crisp 1px adaptive border
      traceBox(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1, boxR);
      g.strokeStyle = isLight ? 'rgba(116,92,64,0.28)' : 'rgba(255,255,255,0.16)';
      g.lineWidth = Math.max(1, 1.1 * s);
      g.stroke();

      // Subtle inner top specular edge
      g.save();
      traceBox(boxX, boxY, boxW, boxH, boxR);
      g.clip();
      g.strokeStyle = isLight ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.12)';
      g.lineWidth = Math.max(1, s);
      g.beginPath();
      g.moveTo(boxX + boxR * 0.6, boxY + 1);
      g.lineTo(boxX + boxW - boxR * 0.6, boxY + 1);
      g.stroke();

      // In-sentence hairline reading progress bar along bottom edge of glass box
      const progH = Math.max(2, Math.round(2.5 * s));
      const progY = boxY + boxH - progH;
      g.fillStyle = isLight ? 'rgba(116,92,64,0.14)' : 'rgba(255,255,255,0.10)';
      g.fillRect(boxX, progY, boxW, progH);
      if (progress > 0.002) {
        const pGrad = g.createLinearGradient(boxX, progY, boxX + boxW, progY);
        if (isLight) {
          pGrad.addColorStop(0, pal.red || '#E04A35');
          pGrad.addColorStop(1, pal.seal || '#C63D2F');
        } else {
          pGrad.addColorStop(0, pal.gold || '#F8D893');
          pGrad.addColorStop(1, pal.goldHi || '#FFF0C2');
        }
        g.fillStyle = pGrad;
        g.fillRect(boxX, progY, boxW * progress, progH);
      }
      g.restore();

      // Subtitle glyphs (preserves {} amber-gold & {!} coral-red markup, strictly centered at cx)
      const baseColor = item.tone === 'gold'
        ? (pal.gold || (isLight ? '#B87D28' : '#F8D893'))
        : item.tone === 'red'
          ? (pal.red || (isLight ? '#C63D2F' : '#FC593F'))
          : (isLight ? (pal.ink || '#241D17') : (pal.sub || pal.ink || '#F8F9F8'));
      const goldColor = pal.gold || (isLight ? '#B87D28' : '#F8D893');
      const redColor = pal.red || (isLight ? '#C63D2F' : '#FC593F');
      const firstLineY = boxY + padY + lineStep * 0.48;

      lines.forEach((lineChars, li) => {
        drawTrackedChars(g, lineChars, cx, firstLineY + li * lineStep, {
          font,
          size,
          track,
          baseColor,
          shadowColor: isLight ? 'rgba(255,252,244,0.55)' : 'rgba(0,0,0,0.45)',
          shadowBlur: Math.round((isLight ? 2 : 6) * s),
          shadowY: isLight ? 0 : Math.round(1.5 * s),
          maxWidth: innerMaxW,
          perChar: (_i, c) => ({
            alpha: 1,
            color: c.tone === 'red' ? redColor : c.tone === 'gold' ? goldColor : baseColor,
          }),
        });
      });

      if (enText) {
        const enY = firstLineY + (lines.length - 1) * lineStep + enGap + enSize * 0.35;
        g.font = `italic 400 ${enSize}px ${FONT_LATIN_ITALIC}`;
        g.fillStyle = isLight ? (pal.en || '#6B5D4D') : (pal.en || '#9AA4B2');
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(enText, cx, enY, innerMaxW);
      }

      g.restore();
      continue;
    }

    if (cleanStyle === 'cinema-bilingual') {
      const size = Math.round((bigLevel === 2 ? 54 : bigLevel === 1 ? 47 : 41) * s * portraitSizeFactor);
      const track = size * (isPortrait ? 0.08 : 0.12);
      const font = `400 ${size}px ${FONT_SERIF}`;
      const lines = wrapMarkupChars(g, chars, font, size, track, maxWidth, isPortrait ? 2 : 2);
      const lineStep = Math.round(size * 1.32);
      const baseY = customY ?? (isPortrait ? H * 0.742 : isSquare ? H * 0.855 : H * (939 / 1080));
      const firstLineY = baseY - ((lines.length - 1) * lineStep) * 0.5;
      const alpha = fadeInOut(t, start, end, 0.55, 0.5);
      if (alpha > 0.002) {
        const baseColor = item.tone === 'gold' ? pal.gold : item.tone === 'red' ? pal.red : (pal.sub || pal.ink);
        const shadowCol = isLight ? 'rgba(244,239,230,0.78)' : 'rgba(191,217,242,0.28)';
        lines.forEach((lineChars, li) => {
          drawTrackedChars(g, lineChars, cx, firstLineY + li * lineStep, {
            font,
            size,
            track,
            baseColor,
            shadowColor: shadowCol,
            shadowBlur: Math.round((isLight ? 6 : 8) * s),
            shadowY: 0,
            maxWidth,
            perChar: (_i, c) => ({
              alpha,
              color: c.tone === 'red' ? (pal.rose || pal.red) : c.tone === 'gold' ? pal.gold : baseColor,
            }),
          });
        });
      }
      const enText = String(item.en || '').trim();
      if (enText) {
        const enAlpha = fadeInOut(t, start + 0.18, end, 0.55, 0.45);
        if (enAlpha > 0.002) {
          const enSize = Math.round(29 * s * (isPortrait ? 0.82 : 1));
          const lastZhY = firstLineY + (lines.length - 1) * lineStep;
          const enY = customY !== null
            ? lastZhY + Math.round(size * 1.15)
            : (isPortrait ? Math.min(H * 0.788, lastZhY + Math.round(size * 1.15)) : isSquare ? H * 0.905 : H * (995 / 1080));
          g.save();
          g.globalAlpha *= enAlpha;
          g.font = `italic 400 ${enSize}px ${FONT_LATIN_ITALIC}`;
          g.fillStyle = pal.en || '#86898C';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(enText, cx, enY, maxWidth);
          g.restore();
        }
      }
      continue;
    }

    if (cleanStyle === 'cinema-gilded') {
      const size = Math.round((bigLevel === 2 ? 94 : bigLevel === 1 ? 74 : 54) * s * (isPortrait ? 0.78 : isSquare ? 0.88 : 1));
      const track = size * (isPortrait ? 0.07 : 0.11);
      const font = `700 ${size}px ${FONT_SERIF}`;
      const lines = wrapMarkupChars(g, chars, font, size, track, maxWidth, isPortrait ? 3 : 2);
      const lineStep = Math.round(size * 1.28);
      const baseY = customY ?? (isPortrait ? H * 0.752 : isSquare ? H * 0.86 : H * (915 / 1080));
      const firstLineY = baseY - ((lines.length - 1) * lineStep) * 0.5;
      const stagger = Math.min(0.085, 0.95 / Math.max(1, chars.length));
      const rise = 0.34;
      const out = 1 - smoothstep(t, end - 0.38, end);
      const baseColor = item.tone === 'gold' ? pal.gold : item.tone === 'red' ? pal.red : pal.ink;

      lines.forEach((lineChars, li) => {
        drawTrackedChars(g, lineChars, cx, firstLineY + li * lineStep, {
          font,
          size,
          track,
          baseColor,
          shadowColor: isLight ? 'rgba(244,239,230,0.75)' : 'rgba(0,0,0,0.62)',
          shadowBlur: Math.round((isLight ? 8 : 20) * s),
          shadowY: Math.round((isLight ? 0 : 2) * s),
          maxWidth,
          perChar: (_i, c) => {
            const gi = c.origIdx ?? _i;
            const k = seg(t, start + gi * stagger, start + gi * stagger + rise);
            return {
              alpha: smooth01(k) * out,
              blur: ((1 - k) * 9 + (1 - out) * 7) * s,
              color: c.tone === 'red' ? pal.red : c.tone === 'gold' ? pal.gold : baseColor,
            };
          },
        });
      });
      continue;
    }

    // Default: 'cinema-serif' (crisp per-char rise, no blur)
    const size = Math.round((bigLevel === 2 ? 66 : bigLevel === 1 ? 56 : 48) * s * portraitSizeFactor);
    const track = size * (isPortrait ? 0.05 : 0.07);
    const font = `700 ${size}px ${isLight ? FONT_SERIF : FONT_SANS}`;
    const lines = wrapMarkupChars(g, chars, font, size, track, maxWidth, isPortrait ? 3 : 2);
    const lineStep = Math.round(size * 1.32);
    const baseY = customY ?? (isPortrait ? H * 0.756 : isSquare ? H * 0.87 : H * (966 / 1080));
    const firstLineY = baseY - ((lines.length - 1) * lineStep) * 0.5;
    const stagger = Math.min(0.07, 0.95 / Math.max(1, chars.length));
    const rise = 0.16;
    const out = 1 - smoothstep(t, end - 0.35, end);
    const baseColor = item.tone === 'gold' ? pal.gold : item.tone === 'red' ? pal.red : pal.ink;

    lines.forEach((lineChars, li) => {
      drawTrackedChars(g, lineChars, cx, firstLineY + li * lineStep, {
        font,
        size,
        track,
        baseColor,
        shadowColor: isLight ? 'rgba(244,239,230,0.82)' : 'rgba(0,0,0,0.75)',
        shadowBlur: Math.round((isLight ? 6 : 10) * s),
        shadowY: Math.round((isLight ? 0 : 3) * s),
        maxWidth,
        perChar: (_i, c) => {
          const gi = c.origIdx ?? _i;
          const k = seg(t, start + gi * stagger, start + gi * stagger + rise);
          return {
            alpha: smooth01(k) * out,
            dy: lerp(7 * s, 0, easeOutCubic(k)),
            blur: 0,
            color: c.tone === 'red' ? pal.red : c.tone === 'gold' ? pal.gold : baseColor,
          };
        },
      });
    });
  }
}

function drawVerticalSeal(g, cx, cy, hw, chars, alpha, { rot = 0.04, fill = '#B8321F' } = {}) {
  if (alpha <= 0.002) return;
  const list = Array.isArray(chars) && chars.length ? chars : ['文', '献'];
  const hh = hw * (list.length > 1 ? 1.28 : 1);
  const rOut = hw * 0.22;
  const rIn = hw * 0.16;

  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.globalAlpha *= alpha;

  const traceRoundRect = (x, y, w, h, r) => {
    const rad = Math.max(0, Math.min(r, Math.min(w, h) * 0.5));
    g.beginPath();
    g.moveTo(x + rad, y);
    g.arcTo(x + w, y, x + w, y + h, rad);
    g.arcTo(x + w, y + h, x, y + h, rad);
    g.arcTo(x, y + h, x, y, rad);
    g.arcTo(x, y, x + w, y, rad);
    g.closePath();
  };

  traceRoundRect(-hw, -hh, hw * 2, hh * 2, rOut);
  g.fillStyle = fill;
  g.fill();

  traceRoundRect(-hw + 3, -hh + 3, hw * 2 - 6, hh * 2 - 6, rIn);
  g.strokeStyle = 'rgba(243,217,196,0.55)';
  g.lineWidth = 1.2;
  g.stroke();

  g.font = `700 ${Math.round(hw * 1.02)}px ${FONT_SERIF}`;
  g.fillStyle = '#FBE9DA';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  list.forEach((ch, idx) => {
    const dy = (idx - (list.length - 1) / 2) * hw * 1.1;
    g.fillText(ch, 0, dy);
  });

  g.restore();
}

/**
 * Gilded Year Odometer HUD: rolling digits + place/person + top-right citation + vermilion vertical seal `文献`.
 * Dual-aspect aware: avoids Douyin 9:16 top (12%) & right (14%) safe zones and prevents horizontal collisions.
 */
export function drawYearOdometerHud(g, lt, chapters, opts = {}) {
  if (!g || !Array.isArray(chapters) || chapters.length === 0) return;
  const metrics = getCinemaMetrics(opts.width || 1920, opts.height || 1080);
  const { W, H, isPortrait, s, safeTop, safeLeft, safeRight, contentW } = metrics;
  const sx = W / 1920;
  const sy = H / 1080;
  const t = Number(lt) || 0;
  const end = Number.isFinite(Number(opts.end)) ? Number(opts.end) : 1e9;

  let activeIdx = -1;
  for (let i = 0; i < chapters.length; i += 1) {
    const ct = Number(chapters[i]?.t ?? chapters[i]?.start ?? 0);
    if (t >= ct) activeIdx = i;
  }
  if (activeIdx < 0) return;

  const cur = chapters[activeIdx];
  const prev = activeIdx > 0 ? chapters[activeIdx - 1] : null;
  const curStart = Number(cur.t ?? cur.start ?? 0);
  const nextStart = chapters[activeIdx + 1] ? Number(chapters[activeIdx + 1].t ?? chapters[activeIdx + 1].start ?? end) : end;
  const localT = t - curStart;
  const out = 1 - smoothstep(t, end - 0.7, end);
  if (out <= 0.002) return;

  const world = opts.world ? getWorld(opts.world) : CINEMA_WORLDS['vibe-gilded'];
  const isLight = opts.isLight !== undefined ? Boolean(opts.isLight) : Boolean(world.isLight);
  const pal = !isLight && world.darkPalette ? world.darkPalette : world.palette;
  const aIn = prev ? 1 : smoothstep(localT, 0, 0.5);
  const toStr = String(cur.year ?? '');
  const numericTo = parseInt(toStr, 10);
  const fromStr = prev
    ? String(prev.year ?? '').padStart(toStr.length, '0')
    : String(Number.isFinite(numericTo) ? Math.max(0, numericTo - 254) : 0).padStart(toStr.length, '0');

  // Responsive coordinates
  const digitSize = Math.round((isPortrait ? 74 : 96) * s);
  const dw = digitSize * 0.52;
  const x0 = isPortrait ? safeLeft + (cur.approx ? 28 * s : 6 * s) : 110 * sx;
  const y0 = isPortrait ? safeTop + 44 * s : 95 * sy;
  const ruleX = isPortrait ? safeLeft : 103 * sx;
  const ruleY = isPortrait ? y0 + 44 * s : 146 * sy;
  const placeY = isPortrait ? ruleY + 30 * s : 183 * sy;
  const goldStops = isLight
    ? [[0, '#3D2E18'], [0.5, pal.gold || '#9B6B23'], [1, '#684819']]
    : [[0, '#F6E3B4'], [0.55, '#E7C477'], [1, '#C79A4C']];

  g.save();
  // Optional "约" approximate indicator
  if (cur.approx) {
    g.save();
    g.globalAlpha *= smoothstep(localT, 0.5, 1) * out;
    g.font = `500 ${Math.round((isPortrait ? 19 : 22) * s)}px ${FONT_SERIF}`;
    g.fillStyle = pal.dim;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('约', isPortrait ? safeLeft + 10 * s : 86 * sx, isPortrait ? y0 - 4 * s : 86 * sy);
    g.restore();
  }

  // Rolling odometer digits (left digits settle first)
  const rollK = seg(localT, 0, 0.85);
  for (let i = 0; i < toStr.length; i += 1) {
    const ch = toStr[i];
    const px = x0 + i * dw + dw * 0.5;
    const targetNum = parseInt(ch, 10);
    g.save();
    g.beginPath();
    g.rect(px - dw, y0 - digitSize * 0.56, dw * 2, digitSize * 1.12);
    g.clip();
    g.font = `600 ${digitSize}px ${FONT_LATIN_SERIF}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = isLight ? 'rgba(120,86,32,0.18)' : 'rgba(217,177,95,0.35)';
    g.shadowBlur = Math.round((isLight ? 6 : 14) * s);

    if (Number.isNaN(targetNum)) {
      const grad = g.createLinearGradient(0, y0 - digitSize * 0.5, 0, y0 + digitSize * 0.5);
      for (const [st, col] of goldStops) grad.addColorStop(st, col);
      g.fillStyle = grad;
      g.globalAlpha *= aIn * out;
      g.fillText(ch, px, y0);
    } else {
      const aDigit = parseInt(fromStr[i], 10) || 0;
      const ki = easeOutCubic(seg(rollK, i * 0.13, 0.42 + i * 0.19));
      const turns = 10;
      const p = rollK >= 1 ? targetNum : aDigit + ((((targetNum - aDigit) % 10) + 10) % 10 + turns) * ki;
      const d0 = Math.floor(p);
      const frac = p - d0;
      for (const [d, off] of [[d0, -frac], [d0 + 1, 1 - frac]]) {
        const dy = off * digitSize * 0.98;
        const al = 1 - Math.min(1, Math.abs(off) * 1.25);
        if (al <= 0.002) continue;
        const grad = g.createLinearGradient(0, y0 + dy - digitSize * 0.5, 0, y0 + dy + digitSize * 0.5);
        for (const [st, col] of goldStops) grad.addColorStop(st, col);
        g.fillStyle = grad;
        g.globalAlpha = al * aIn * out;
        g.fillText(String(((d % 10) + 10) % 10), px, y0 + dy);
      }
    }
    g.restore();
  }

  // Thin horizontal gold rule under year
  const maxRuleLen = isPortrait ? Math.min(contentW * 0.42, 260 * s) : 337 * sx;
  const ruleLen = maxRuleLen * smoothstep(localT, 0.1, 0.9);
  if (ruleLen > 1) {
    g.save();
    g.strokeStyle = alphaColor(isLight ? (pal.goldLo || '#8B6830') : '#B89B63', 0.34 * out);
    g.lineWidth = Math.max(1, 1.2 * s);
    g.beginPath();
    g.moveTo(ruleX, ruleY);
    g.lineTo(ruleX + ruleLen, ruleY);
    g.stroke();
    g.restore();
  }

  // Place / person label with crossfade slide
  const sw = prev ? smoothstep(localT, 0.25, 0.75) : smoothstep(localT, 0.1, 0.5);
  const placeSize = Math.round((isPortrait ? 23 : 27) * s);
  const placeMaxW = isPortrait ? contentW * 0.52 : W * 0.38;
  g.font = `500 ${placeSize}px ${FONT_SERIF}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  if (prev?.place && sw < 1) {
    g.save();
    g.globalAlpha *= (1 - sw) * out;
    g.fillStyle = pal.dim;
    g.fillText(String(prev.place), ruleX, placeY - sw * 10 * s, placeMaxW);
    g.restore();
  }
  if (cur.place) {
    g.save();
    g.globalAlpha *= sw * out;
    g.fillStyle = pal.dim;
    g.fillText(String(cur.place), ruleX, placeY + (1 - sw) * 10 * s, placeMaxW);
    g.restore();
  }

  // Top-right citation + vermilion vertical seal "文献" (respects Douyin 14% right safe zone on portrait)
  if (cur.src) {
    const srcStart = cur.src.at !== undefined ? Number(cur.src.at) : 0.25;
    const srcEnd = cur.src.until !== undefined ? Number(cur.src.until) : (nextStart - curStart);
    const k = fadeInOut(localT, srcStart, srcEnd, 0.4, 0.5) * out;
    if (k > 0.002) {
      const sealHw = (isPortrait ? 17 : 21) * s;
      const sealX = isPortrait ? W - safeRight - sealHw - 4 * s : 1840 * sx;
      const rightX = isPortrait ? sealX - sealHw - 14 * s : 1790 * sx;
      const yearRight = x0 + toStr.length * dw + 16 * s;
      const citeMaxW = Math.max(120 * s, isPortrait ? rightX - yearRight : 460 * sx);
      const citeY0 = isPortrait ? safeTop + 22 * s : 66 * sy;
      const citeStep = isPortrait ? 34 * s : 49 * sy;

      g.save();
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      if (cur.src.la) {
        g.globalAlpha = k;
        g.font = `italic 400 ${Math.round((isPortrait ? 22 : 31) * s)}px ${FONT_LATIN_ITALIC}`;
        g.fillStyle = isLight ? pal.en : '#A9A59C';
        g.fillText(String(cur.src.la), rightX, citeY0, citeMaxW);
      }
      if (cur.src.zh) {
        g.globalAlpha = k;
        g.font = `700 ${Math.round((isPortrait ? 23 : 30) * s)}px ${FONT_SERIF}`;
        g.fillStyle = isLight ? pal.ink : '#C9B27A';
        g.fillText(String(cur.src.zh), rightX, citeY0 + citeStep, citeMaxW);
      }
      if (cur.src.by) {
        g.globalAlpha = k;
        g.font = `400 ${Math.round((isPortrait ? 16 : 20) * s)}px ${FONT_SERIF}`;
        g.fillStyle = isLight ? pal.mute : '#77756F';
        g.fillText(String(cur.src.by), rightX, citeY0 + citeStep * 1.9, citeMaxW);
      }
      const citeRuleY = isPortrait ? citeY0 + citeStep * 2.35 : 180 * sy;
      const citeRuleW = Math.min(citeMaxW, isPortrait ? 240 * s : 390 * sx);
      g.strokeStyle = alphaColor(isLight ? (pal.goldLo || '#8B6830') : '#B89B63', 0.24 * k);
      g.lineWidth = Math.max(1, s);
      g.beginPath();
      g.moveTo(rightX - citeRuleW * k, citeRuleY);
      g.lineTo(rightX, citeRuleY);
      g.stroke();
      g.restore();

      drawVerticalSeal(
        g,
        sealX,
        isPortrait ? citeY0 + 14 * s : 76 * sy,
        sealHw,
        opts.sealText || ['文', '献'],
        k,
        { rot: 0.04, fill: pal.seal || '#B8321F' },
      );
    }
  }

  g.restore();
}

/**
 * Top-left quiet (~30% brightness/opacity) chapter marker + thin rule.
 * Dual-aspect aware (clears Douyin 12% top safe zone in 9:16) and adapts to light/dark worlds.
 */
export function drawChapterTagCinema(g, {
  num = '01', zh = '', en = '', alpha = 1, width = 1920, height = 1080, progress = 1, world = null, isLight = undefined,
} = {}) {
  if (!g) return;
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;

  const { W, isPortrait, s, safeTop, safeLeft, contentW } = getCinemaMetrics(width, height);
  const sx = W / 1920;
  const x0 = isPortrait ? safeLeft : 101 * sx;
  const y0 = isPortrait ? safeTop + 26 * s : 88 * s;
  const ruleY = y0 + 22 * s;
  const ruleProg = clamp(Number(progress), 0, 1);
  const wSpec = world ? getWorld(world) : null;
  const lightMode = isLight !== undefined ? Boolean(isLight) : Boolean(wSpec?.isLight);
  const numCol = lightMode ? `rgba(42,48,60,${(0.45 * a).toFixed(4)})` : `rgba(143,163,181,${(0.32 * a).toFixed(4)})`;
  const zhCol = lightMode ? `rgba(26,29,36,${(0.56 * a).toFixed(4)})` : `rgba(210,220,230,${(0.36 * a).toFixed(4)})`;
  const enCol = lightMode ? `rgba(60,68,82,${(0.42 * a).toFixed(4)})` : `rgba(143,163,181,${(0.30 * a).toFixed(4)})`;
  const ruleCol = lightMode ? `rgba(31,79,163,${(0.28 * a).toFixed(4)})` : `rgba(143,163,181,${(0.24 * a).toFixed(4)})`;
  const maxRight = isPortrait ? safeLeft + contentW : W * 0.85;

  g.save();
  g.textAlign = 'left';
  g.textBaseline = 'middle';

  let cursorX = x0;
  const numStr = String(num ?? '').trim();
  if (numStr) {
    const fs = Math.round(15 * s);
    g.font = `500 ${fs}px ${FONT_MONO}`;
    g.fillStyle = numCol;
    g.fillText(numStr, cursorX, y0);
    const mw = g.measureText(numStr)?.width || numStr.length * fs * 0.65;
    cursorX += mw + 16 * s;
  }

  const zhStr = String(zh ?? '').trim();
  if (zhStr && cursorX < maxRight - 40 * s) {
    const fs = Math.round((isPortrait ? 20 : 22) * s);
    g.font = `400 ${fs}px ${FONT_SERIF}`;
    g.fillStyle = zhCol;
    const availW = Math.max(40 * s, maxRight - cursorX);
    g.fillText(zhStr, cursorX, y0 - 1 * s, availW);
    const mw = Math.min(availW, g.measureText(zhStr)?.width || zhStr.length * fs);
    cursorX += mw + 14 * s;
  }

  const enStr = String(en ?? '').trim().toUpperCase();
  if (enStr && cursorX < maxRight - 36 * s) {
    const fs = Math.round(13 * s);
    g.font = `500 ${fs}px ${FONT_MONO}`;
    g.fillStyle = enCol;
    g.fillText(enStr, cursorX, y0, Math.max(30 * s, maxRight - cursorX));
  }

  // Thin rule below
  if (ruleProg > 0.005) {
    const ruleLen = isPortrait ? Math.min(240 * s, contentW * 0.52) : 250 * sx;
    g.strokeStyle = ruleCol;
    g.lineWidth = Math.max(1, s);
    g.beginPath();
    g.moveTo(x0, ruleY);
    g.lineTo(x0 + ruleLen * ruleProg, ruleY);
    g.stroke();
  }

  g.restore();
}

/**
 * High-precision `#Vibe知识大赏` Cinema Monitor HUD shell.
 * - Four corner viewfinder brackets `┌ ┐ └ ┘` (respects 9:16 top 12% / bottom 22% / symmetric 13% side safe zones)
 * - Top-left `● <seriesTag> / <chapterLabel>` with world accent indicator dot
 * - Top-right 12 deterministic bouncing micro audio spectrum bars + `WORLD <WORLD_SHORT>` + `BEAT <cur>/<total>`
 * - Bottom full-width 2px hairline progress gradient (dark gold-red / light warm-brown-vermilion)
 */
export function drawCinemaMonitorHud(g, {
  width = 1920,
  height = 1080,
  timeSec = 0,
  totalDuration = 1,
  world = 'vibe-nocturne',
  isLight = undefined,
  seriesTag = 'VIBE 知识大赏',
  chapterLabel = '',
  beatEnergy = 0,
  beatGrid = null,
  alpha = 1,
} = {}) {
  if (!g) return;
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;

  const metrics = getCinemaMetrics(width, height);
  const { W, H, isPortrait, isSquare, s, safeTop, safeBottom, safeLeft, safeRight } = metrics;
  const t = Math.max(0, Number(timeSec) || 0);
  const dur = Math.max(0.1, Number(totalDuration) || 1);
  const pct = clamp(t / dur, 0, 1);

  const wSpec = getWorld(world);
  const lightMode = isLight !== undefined ? Boolean(isLight) : Boolean(wSpec.isLight);
  const pal = !lightMode && wSpec.darkPalette ? wSpec.darkPalette : wSpec.palette;
  const worldShort = WORLD_SHORT_LABELS[wSpec.name] || `WORLD · ${String(wSpec.name || 'CINEMA').toUpperCase()}`;
  const tagText = typeof seriesTag === 'string' && seriesTag.trim() ? seriesTag.trim() : 'VIBE 知识大赏';
  const chapText = typeof chapterLabel === 'string' ? chapterLabel.trim() : '';
  const energy = clamp(Number(beatEnergy) || 0, 0, 1.5);

  // Beat counter derived dynamically from beatGrid (zero hardcoding)
  const beatSec = beatGrid && Number.isFinite(Number(beatGrid.beatSec)) && Number(beatGrid.beatSec) > 0
    ? Number(beatGrid.beatSec)
    : (beatGrid && Number.isFinite(Number(beatGrid.bpm)) && Number(beatGrid.bpm) > 0
      ? 60 / Number(beatGrid.bpm)
      : 0.5);
  const beatOffset = beatGrid && Number.isFinite(Number(beatGrid.offset)) ? Number(beatGrid.offset) : 0;
  const totalBeats = Math.max(1, Math.round(dur / beatSec));
  const curBeat = clamp(Math.floor(Math.max(0, t - beatOffset) / beatSec) + 1, 1, totalBeats);
  const beatPad = Math.max(2, String(totalBeats).length);
  const beatStr = `BEAT ${String(curBeat).padStart(beatPad, '0')}/${String(totalBeats).padStart(beatPad, '0')}`;

  // Viewfinder frame coordinates (9:16 clears top 12%, bottom 22%, and symmetric 13% sides around cx = W * 0.50)
  const frameL = isPortrait ? safeLeft : (isSquare ? Math.round(48 * s) : Math.round(44 * s));
  const frameR = isPortrait ? W - safeRight : (isSquare ? W - Math.round(48 * s) : W - Math.round(44 * s));
  const frameT = isPortrait ? safeTop : (isSquare ? Math.round(40 * s) : Math.round(34 * s));
  const frameB = isPortrait ? H - safeBottom : (isSquare ? H - Math.round(40 * s) : H - Math.round(34 * s));
  const frameW = Math.max(1, frameR - frameL);

  const cornerCol = lightMode ? `rgba(36,29,23,${(0.36 * a).toFixed(4)})` : `rgba(240,244,252,${(0.32 * a).toFixed(4)})`;
  const textMainCol = lightMode ? `rgba(36,29,23,${(0.84 * a).toFixed(4)})` : `rgba(238,242,248,${(0.82 * a).toFixed(4)})`;
  const textSubCol = lightMode ? `rgba(92,78,64,${(0.72 * a).toFixed(4)})` : `rgba(168,182,198,${(0.68 * a).toFixed(4)})`;
  const accentCol = pal.accent || pal.gold || (lightMode ? '#C63D2F' : '#64E3F6');
  const goldCol = pal.gold || (lightMode ? '#9B6B23' : '#F8D893');
  const redCol = pal.red || (lightMode ? '#C63D2F' : '#E84B75');

  g.save();

  // 1. Four ultra-thin viewfinder corner brackets: ┌ ┐ └ ┘
  const arm = Math.round((isPortrait ? 18 : 22) * s);
  g.strokeStyle = cornerCol;
  g.lineWidth = Math.max(1.2, 1.5 * s);
  g.lineCap = 'square';
  g.beginPath();
  // Top-left ┌
  g.moveTo(frameL, frameT + arm);
  g.lineTo(frameL, frameT);
  g.lineTo(frameL + arm, frameT);
  // Top-right ┐
  g.moveTo(frameR - arm, frameT);
  g.lineTo(frameR, frameT);
  g.lineTo(frameR, frameT + arm);
  // Bottom-left └
  g.moveTo(frameL, frameB - arm);
  g.lineTo(frameL, frameB);
  g.lineTo(frameL + arm, frameB);
  // Bottom-right ┘
  g.moveTo(frameR - arm, frameB);
  g.lineTo(frameR, frameB);
  g.lineTo(frameR, frameB - arm);
  g.stroke();

  // 2. Top-left: ● <seriesTag> / <chapterLabel>
  const topY = frameT + Math.round((isPortrait ? 20 : 22) * s);
  const leftX = frameL + Math.round((isPortrait ? 16 : 20) * s);
  const dotR = Math.max(3, (isPortrait ? 4 : 4.5) * s * (1 + energy * 0.16));

  g.save();
  g.fillStyle = accentCol;
  g.globalAlpha *= a;
  if (!lightMode) {
    g.shadowColor = accentCol;
    g.shadowBlur = Math.round(8 * s);
  }
  g.beginPath();
  g.arc(leftX + dotR, topY, dotR, 0, TAU);
  g.fill();
  g.restore();

  const tagFontSize = Math.round((isPortrait ? 14 : 15) * s);
  const leftTextX = leftX + dotR * 2 + Math.round(10 * s);
  const leftMaxW = frameW * (isPortrait ? 0.54 : 0.44);
  const fullLeftLabel = chapText ? `${tagText} / ${chapText}` : tagText;
  g.font = `600 ${tagFontSize}px ${FONT_SANS}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  if (chapText) {
    const prefixStr = `${tagText} / `;
    const prefixW = g.measureText(prefixStr)?.width || prefixStr.length * tagFontSize * 0.85;
    if (prefixW < leftMaxW - 24 * s) {
      g.fillStyle = textMainCol;
      g.fillText(prefixStr, leftTextX, topY, leftMaxW);
      g.fillStyle = textSubCol;
      g.fillText(chapText, leftTextX + prefixW, topY, Math.max(24 * s, leftMaxW - prefixW));
    } else {
      g.fillStyle = textMainCol;
      g.fillText(fullLeftLabel, leftTextX, topY, leftMaxW);
    }
  } else {
    g.fillStyle = textMainCol;
    g.fillText(tagText, leftTextX, topY, leftMaxW);
  }

  // 3. Top-right: 12 deterministic micro audio spectrum bars + WORLD <WORLD_SHORT> + BEAT <cur>/<total>
  const rightX = frameR - Math.round((isPortrait ? 16 : 20) * s);
  const metaFontSize = Math.round((isPortrait ? 12.5 : 13.5) * s);
  g.font = `600 ${metaFontSize}px ${FONT_MONO}`;
  g.textAlign = 'right';
  g.textBaseline = 'middle';

  const barCount = 12;
  const barW = Math.max(2, (isPortrait ? 2.4 : 2.8) * s);
  const barGap = Math.max(1.5, (isPortrait ? 1.8 : 2.2) * s);
  const spectrumW = barCount * barW + (barCount - 1) * barGap;
  const maxBarH = (isPortrait ? 14 : 16) * s;
  const minBarH = Math.max(2, 2.4 * s);

  let specRightX;
  if (isPortrait) {
    // Row 1 (right): [12 spectrum bars]  BEAT xx/yy
    g.fillStyle = textMainCol;
    g.fillText(beatStr, rightX, topY);
    const beatW = g.measureText(beatStr)?.width || beatStr.length * metaFontSize * 0.65;
    specRightX = rightX - beatW - Math.round(12 * s);
    // Row 2 (right): WORLD <WORLD_SHORT>
    g.fillStyle = textSubCol;
    g.fillText(worldShort, rightX, topY + Math.round(20 * s), frameW * 0.56);
  } else {
    // Landscape / Square single crisp telemetry line: [12 spectrum bars]  WORLD <WORLD_SHORT> · BEAT xx/yy
    const telemetry = `${worldShort} · ${beatStr}`;
    g.fillStyle = textMainCol;
    g.fillText(telemetry, rightX, topY);
    const telW = g.measureText(telemetry)?.width || telemetry.length * metaFontSize * 0.65;
    specRightX = rightX - telW - Math.round(14 * s);
  }

  const specStartX = specRightX - spectrumW;
  const specBaseY = topY + maxBarH * 0.48;
  g.save();
  g.globalAlpha *= a;
  for (let i = 0; i < barCount; i += 1) {
    const wave = 0.5 + 0.5 * Math.sin(t * (5.2 + i * 0.73) + i * 1.15);
    const harm = 0.5 + 0.5 * Math.cos(t * (2.7 + (barCount - 1 - i) * 0.41) + i * 0.6);
    const level = clamp(0.2 + 0.8 * (0.42 * wave + 0.58 * harm * (0.35 + clamp(energy, 0, 1.2) * 0.65)), 0, 1);
    const bh = lerp(minBarH, maxBarH, level);
    const bx = specStartX + i * (barW + barGap);
    const by = specBaseY - bh;
    g.fillStyle = i >= 9 ? redCol : (i >= 5 ? goldCol : accentCol);
    g.fillRect(bx, by, barW, bh);
  }
  g.restore();

  // 4. Bottom full-width 2px hairline progress bar
  const lineH = Math.max(2, Math.round(2 * s));
  const lineY = isPortrait ? frameB - lineH : H - lineH;
  g.save();
  g.globalAlpha *= a;
  g.fillStyle = lightMode ? 'rgba(36,29,23,0.12)' : 'rgba(255,255,255,0.12)';
  g.fillRect(0, lineY, W, lineH);
  if (pct > 0.001) {
    const grad = g.createLinearGradient(0, lineY, W, lineY);
    if (lightMode) {
      grad.addColorStop(0, pal.goldLo || '#8E5E1A');
      grad.addColorStop(0.55, pal.red || '#C63D2F');
      grad.addColorStop(1, pal.seal || '#D64531');
    } else {
      grad.addColorStop(0, pal.gold || '#F8D893');
      grad.addColorStop(0.65, '#F08A5D');
      grad.addColorStop(1, pal.red || '#E84B75');
    }
    g.fillStyle = grad;
    g.fillRect(0, lineY, W * pct, lineH);
  }
  g.restore();

  g.restore();
}
const dustPointCache = new Map();

function getTitleDustPoints(text, cx, cy, W, H, size, track, maxPoints = 3200) {
  const key = `${text}|${Math.round(cx)}|${Math.round(cy)}|${W}x${H}|${size}|${Math.round(track)}`;
  if (dustPointCache.has(key)) return dustPointCache.get(key);

  const pts = [];
  const off = createOffscreenCanvas(W, H);
  const ctx = off ? off.getContext('2d', { willReadFrequently: true }) : null;

  if (ctx && typeof ctx.getImageData === 'function') {
    ctx.font = `300 ${size}px ${FONT_SERIF}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    const chars = Array.from(text).map((ch) => ({ ch, tone: null }));
    const totalW = drawTrackedChars(ctx, chars, cx, cy, {
      font: `300 ${size}px ${FONT_SERIF}`,
      size,
      track,
      baseColor: '#FFFFFF',
    });
    const x0 = Math.max(0, Math.floor(cx - totalW * 0.5 - 14));
    const y0 = Math.max(0, Math.floor(cy - size * 0.78));
    const ww = Math.max(1, Math.min(W - x0, Math.ceil(totalW + 28)));
    const hh = Math.max(1, Math.min(H - y0, Math.ceil(size * 1.56)));
    const data = ctx.getImageData(x0, y0, ww, hh).data;
    const step = Math.max(2, Math.round(H / 540));
    for (let yy = 0; yy < hh; yy += step) {
      for (let xx = 0; xx < ww; xx += step) {
        if (data[(yy * ww + xx) * 4 + 3] > 105) {
          pts.push([x0 + xx, y0 + yy]);
        }
      }
    }
  }

  // Deterministic fallback point cloud when pixel sampling is unavailable (e.g. Node unit tests)
  if (pts.length === 0) {
    const estW = Math.min(W * 0.78, Math.max(1, Array.from(text).length) * (size * 0.95 + track));
    const fallbackCount = 240;
    for (let i = 0; i < fallbackCount; i += 1) {
      const fx = cx + (seededRandom(i * 19 + 3) - 0.5) * estW;
      const fy = cy + (seededRandom(i * 37 + 7) - 0.5) * size * 0.85;
      pts.push([fx, fy]);
    }
  }

  // Deterministic Fisher-Yates shuffle + scatter offsets
  for (let i = pts.length - 1; i > 0; i -= 1) {
    const j = Math.floor(seededRandom(4242 + i * 13) * (i + 1));
    const tmp = pts[i];
    pts[i] = pts[j];
    pts[j] = tmp;
  }

  const sampled = pts.slice(0, maxPoints).map(([tx, ty], idx) => {
    const ang = seededRandom(8191 + idx * 17) * TAU;
    const r0 = seededRandom(9203 + idx * 29);
    const dist = (28 + r0 * r0 * 400) * (H / 1080);
    return {
      x: tx,
      y: ty,
      sx: tx + Math.cos(ang) * dist * 1.65,
      sy: ty + Math.sin(ang) * dist * 0.75,
      d: seededRandom(10331 + idx * 41) * 0.48,
      tw: seededRandom(11471 + idx * 53),
    };
  });

  if (dustPointCache.size > 16) dustPointCache.clear();
  dustPointCache.set(key, sampled);
  return sampled;
}

function drawGoldenRays(g, cx, cy, lt, alpha, count = 56, color = '#E7C477', scale = 1) {
  if (alpha <= 0.002) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(cx, cy);
  g.rotate(lt * 0.012);
  for (let i = 0; i < count; i += 1) {
    const ang = (i / count) * TAU + seededRandom(i * 11 + 1) * 0.08;
    const len = (560 + seededRandom(i * 19 + 9) * 520) * scale;
    const halfW = 0.018 + seededRandom(i * 23 + 3) * 0.03;
    const al = (0.035 + seededRandom(i * 31 + 5) * 0.06) * alpha;
    const gr = g.createLinearGradient(0, 0, Math.cos(ang) * len, Math.sin(ang) * len);
    gr.addColorStop(0, rgbStr(color, 0));
    gr.addColorStop(0.18, rgbStr(color, al));
    gr.addColorStop(1, rgbStr(color, 0));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(ang - halfW) * len, Math.sin(ang - halfW) * len);
    g.lineTo(Math.cos(ang + halfW) * len, Math.sin(ang + halfW) * len);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/**
 * Cinema Title Card (dual-aspect 16:9 & 9:16 Douyin safe-zone aware across all 8 worlds):
 * - Nocturne ('vibe-nocturne'): signal line + orbiting comets + particle-gathering serif title
 * - Editorial ('vibe-editorial'): blueprint registration ticks + editorial rule + deep-ink serif rise
 * - Ink ('vibe-ink'): horizontal ink-wash brush sweep + calligraphy serif + vermilion cinnabar stamp
 * - Chalk ('vibe-chalk'): 12fps hand-drawn chalk underline + micro-boil chalkboard typography
 * - Blueprint ('vibe-blueprint'): precision CAD drafting brackets + cyan/orange coordinate rule
 * - Botanical ('vibe-botanical'): copperplate double rules + diamond botanical emblem + sepia serif
 * - Gilded / Fable ('vibe-gilded' | 'vibe-fable'): golden radial rays + gold dust + gold-gradient serif title
 */
export function drawTitleCard(g, lt, {
  world = 'vibe-nocturne', title = '', subtitle = '', en = '', progress = null,
  width = 1920, height = 1080, alpha = 1, dark = false, sealText = ['印'],
} = {}) {
  if (!g) return;
  const metrics = getCinemaMetrics(width, height);
  const { W, H, isPortrait, s, contentW, contentCx, safeLeft, safeRight } = metrics;
  const sx = W / 1920;
  const t = Number(lt) || 0;
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;

  const wSpec = getWorld(world);
  const isLight = Boolean(wSpec.isLight && !dark);
  const pal = !isLight && wSpec.darkPalette ? wSpec.darkPalette : wSpec.palette;
  const titleStr = String(title || '').trim();
  const subStr = String(subtitle || '').trim();
  const enStr = String(en || '').trim();
  const cx = isPortrait ? contentCx : W * 0.5;
  const maxTitleW = isPortrait ? contentW * 0.94 : W * 0.88;
  const maxSubW = isPortrait ? contentW * 0.92 : W * 0.86;

  if (wSpec.name === 'vibe-nocturne') {
    const cy = isPortrait ? H * 0.41 : H * (438 / 1080);
    const ly = isPortrait ? cy + 135 * s : H * (577 / 1080);
    const lineA = smoothstep(t, 0, 0.6) * a;
    const expand = smoothstep(t, 0.05, 1.2);
    const lineSpanHalf = isPortrait ? contentW * 0.52 : W * 0.5;

    // Expanding horizontal signal line + ticks
    g.save();
    g.strokeStyle = rgbStr('#7FA8C8', 0.3 * lineA);
    g.lineWidth = Math.max(1, 1.1 * s);
    g.beginPath();
    g.moveTo(cx - lineSpanHalf * expand, ly);
    g.lineTo(cx + lineSpanHalf * expand, ly);
    g.stroke();

    const tickCount = isPortrait ? 10 : 16;
    const tickStart = isPortrait ? safeLeft + 18 * s : 120 * sx;
    const tickEnd = isPortrait ? W - safeRight - 18 * s : W - 120 * sx;
    for (let i = 0; i <= tickCount; i += 1) {
      const tx = lerp(tickStart, tickEnd, i / tickCount);
      const ta = 0.22 * lineA * smoothstep(t, 0.3 + i * 0.03, 1 + i * 0.03);
      if (ta <= 0.002) continue;
      g.strokeStyle = rgbStr('#7FA8C8', ta);
      g.beginPath();
      g.moveTo(tx, ly + 3 * s);
      g.lineTo(tx, ly + 8 * s);
      g.stroke();
    }
    g.restore();

    // Two comets gliding rightward along the signal line
    const span = W + 154 * s;
    const speed = (isPortrait ? 460 : 685) * s;
    for (let j = 0; j < 2; j += 1) {
      const px = (((W * 0.5 + j * (span * 0.5) + Math.max(0, t) * speed) % span) + span) % span - 77 * s;
      const ca = (j === 0 ? 1 : smoothstep(t, 0.55, 0.9)) * a;
      drawComet(g, px, ly, 1, 0, { color: '#CFE6FF', tailLen: (isPortrait ? 180 : 240) * s, radius: (isPortrait ? 10 : 13) * s, alpha: ca });
    }

    // Particle-gathering serif title
    if (titleStr) {
      const size = Math.round((isPortrait ? 116 : 178) * s);
      const track = Math.round((isPortrait ? 22 : 52) * s);
      const k = Number.isFinite(Number(progress)) ? clamp(Number(progress), 0, 1) : seg(t, 0.45, 3.2);
      const solid = smoothstep(k, 0.76, 1);

      if (solid < 0.999) {
        const pts = getTitleDustPoints(titleStr, cx, cy, W, H, size, track);
        g.save();
        g.globalCompositeOperation = 'lighter';
        const dotSize = Math.max(1.4, 2.2 * s);
        for (const p of pts) {
          const kk = easeInOutCubic(seg(k, p.d * 0.9, p.d * 0.9 + 0.5));
          const px = lerp(p.sx, p.x, kk) + Math.sin(t * 1.3 + p.tw * 9) * 6 * s * (1 - kk);
          const py = lerp(p.sy, p.y, kk) + Math.cos(t * 1.1 + p.tw * 7) * 6 * s * (1 - kk);
          const al = (0.45 + 0.5 * kk) * smoothstep(k, 0, 0.1 + p.d * 0.25) * (1 - solid * 0.85) * a * (0.65 + 0.35 * Math.sin(t * 5 + p.tw * 20));
          if (al <= 0.005) continue;
          g.fillStyle = `rgba(207,228,244,${clamp(al, 0, 1).toFixed(4)})`;
          g.fillRect(px - dotSize * 0.5, py - dotSize * 0.5, dotSize, dotSize);
        }
        g.restore();
      }

      if (solid > 0.002) {
        const chars = Array.from(titleStr).map((ch) => ({ ch, tone: null }));
        drawTrackedChars(g, chars, cx, cy, {
          font: `300 ${size}px ${FONT_SERIF}`,
          size,
          track,
          baseColor: pal.ink,
          shadowColor: 'rgba(191,217,242,0.35)',
          shadowBlur: Math.round(16 * s),
          maxWidth: maxTitleW,
          perChar: () => ({ alpha: solid * a }),
        });
      }
    }

    if (subStr) {
      const subA = Number.isFinite(Number(progress))
        ? smoothstep(Number(progress), 0.7, 1) * a
        : smoothstep(t, 2.4, 3.4) * a;
      if (subA > 0.002) {
        const subSize = Math.round((isPortrait ? 32 : 40) * s);
        const chars = Array.from(subStr).map((ch) => ({ ch, tone: null }));
        drawTrackedChars(g, chars, cx, ly + (isPortrait ? 86 : 96) * s, {
          font: `500 ${subSize}px ${FONT_SERIF}`,
          size: subSize,
          track: (isPortrait ? 10 : 20) * s,
          baseColor: pal.goldLo,
          shadowColor: 'rgba(176,153,115,0.3)',
          shadowBlur: Math.round(10 * s),
          maxWidth: maxSubW,
          perChar: () => ({ alpha: subA }),
        });
      }
    }

    if (enStr) {
      const enA = Number.isFinite(Number(progress))
        ? smoothstep(Number(progress), 0.8, 1) * a
        : smoothstep(t, 2.8, 3.8) * a;
      if (enA > 0.002) {
        g.save();
        g.globalAlpha *= enA;
        g.font = `500 ${Math.round(15 * s)}px ${FONT_MONO}`;
        g.fillStyle = pal.label;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(enStr.toUpperCase(), cx, ly + (isPortrait ? 136 : 151) * s, maxSubW);
        g.restore();
      }
    }
    return;
  }

  if (wSpec.name === 'vibe-editorial') {
    const cy = isPortrait ? H * 0.42 : H * 0.46;
    const ruleReveal = Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0, 0.55) : smoothstep(t, 0.05, 0.75);
    const ruleHalf = Math.min(maxTitleW * 0.44, 380 * s) * ruleReveal;

    // Top blueprint rule & vermilion index dot
    g.save();
    g.strokeStyle = rgbStr(pal.cobalt || '#1F4FA3', 0.36 * a);
    g.lineWidth = Math.max(1.2, 1.6 * s);
    g.beginPath();
    g.moveTo(cx - ruleHalf, cy - (isPortrait ? 106 : 134) * s);
    g.lineTo(cx + ruleHalf, cy - (isPortrait ? 106 : 134) * s);
    g.stroke();

    if (ruleReveal > 0.1) {
      g.fillStyle = rgbStr(pal.red || '#C63D2F', ruleReveal * a);
      g.fillRect(cx - 24 * s, cy + (isPortrait ? 92 : 114) * s, 48 * s * ruleReveal, Math.max(2, 3.5 * s));
    }
    g.restore();

    if (enStr) {
      const enA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.1, 0.5) : smoothstep(t, 0.15, 0.75)) * a;
      if (enA > 0.002) {
        g.save();
        g.globalAlpha *= enA;
        g.font = `600 ${Math.round((isPortrait ? 16 : 18) * s)}px ${FONT_MONO}`;
        g.fillStyle = pal.cobalt || '#1F4FA3';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(enStr.toUpperCase(), cx, cy - (isPortrait ? 132 : 162) * s, maxSubW);
        g.restore();
      }
    }

    if (titleStr) {
      const size = Math.round((isPortrait ? 102 : 154) * s);
      const track = Math.round((isPortrait ? 12 : 20) * s);
      const font = `700 ${size}px ${FONT_SERIF}`;
      const chars = Array.from(titleStr).map((ch) => ({ ch, tone: null }));
      const lines = wrapMarkupChars(g, chars, font, size, track, maxTitleW, 2);
      const lineStep = Math.round(size * 1.2);
      const y0 = cy - ((lines.length - 1) * lineStep) * 0.5;
      lines.forEach((lineChars, li) => {
        drawTrackedChars(g, lineChars, cx, y0 + li * lineStep, {
          font,
          size,
          track,
          baseColor: pal.ink,
          maxWidth: maxTitleW,
          perChar: (_i, c) => {
            const gi = c.origIdx ?? _i;
            const k = Number.isFinite(Number(progress))
              ? seg(Number(progress), gi * 0.06, gi * 0.06 + 0.35)
              : seg(t, 0.12 + gi * 0.06, 0.12 + gi * 0.06 + 0.28);
            return { alpha: smooth01(k) * a, dy: lerp(18 * s, 0, easeOutCubic(k)) };
          },
        });
      });
    }

    if (subStr) {
      const subA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.5, 0.9) : smoothstep(t, 0.85, 1.45)) * a;
      if (subA > 0.002) {
        const fs = Math.round((isPortrait ? 28 : 34) * s);
        const chars = Array.from(subStr).map((ch) => ({ ch, tone: null }));
        drawTrackedChars(g, chars, cx, cy + (isPortrait ? 136 : 164) * s, {
          font: `500 ${fs}px ${FONT_SERIF}`,
          size: fs,
          track: (isPortrait ? 8 : 14) * s,
          baseColor: pal.dim,
          maxWidth: maxSubW,
          perChar: () => ({ alpha: subA }),
        });
      }
    }
    return;
  }

  if (wSpec.name === 'vibe-ink') {
    const cy = isPortrait ? H * 0.42 : H * 0.46;
    const brushK = Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0, 0.6) : smoothstep(t, 0.05, 0.95);

    // Expressive horizontal ink-wash brush stroke behind title
    if (brushK > 0.01) {
      const bw = Math.min(maxTitleW * 0.92, 840 * s) * brushK;
      const bh = (isPortrait ? 46 : 64) * s;
      g.save();
      const grad = g.createLinearGradient(cx - bw * 0.5, cy, cx + bw * 0.5, cy);
      const washRgb = isLight ? '28,33,38' : '220,212,196';
      const washA = (isLight ? 0.095 : 0.12) * a;
      grad.addColorStop(0, `rgba(${washRgb},0)`);
      grad.addColorStop(0.18, `rgba(${washRgb},${washA.toFixed(4)})`);
      grad.addColorStop(0.82, `rgba(${washRgb},${(washA * 0.85).toFixed(4)})`);
      grad.addColorStop(1, `rgba(${washRgb},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(cx, cy + 8 * s, bw * 0.5, bh * 0.5, -0.02, 0, TAU);
      g.fill();
      g.restore();
    }

    let titleRenderedW = 0;
    if (titleStr) {
      const size = Math.round((isPortrait ? 112 : 168) * s);
      const track = Math.round((isPortrait ? 18 : 28) * s);
      const font = `700 ${size}px ${FONT_SERIF}`;
      const chars = Array.from(titleStr).map((ch) => ({ ch, tone: null }));
      const lines = wrapMarkupChars(g, chars, font, size, track, maxTitleW, 2);
      const lineStep = Math.round(size * 1.24);
      const y0 = cy - ((lines.length - 1) * lineStep) * 0.5;
      lines.forEach((lineChars, li) => {
        const wDrawn = drawTrackedChars(g, lineChars, cx, y0 + li * lineStep, {
          font,
          size,
          track,
          baseColor: pal.ink,
          shadowColor: isLight ? 'rgba(24,28,32,0.16)' : 'rgba(236,230,218,0.22)',
          shadowBlur: Math.round(10 * s),
          maxWidth: maxTitleW,
          perChar: (_i, c) => {
            const gi = c.origIdx ?? _i;
            const k = Number.isFinite(Number(progress))
              ? seg(Number(progress), gi * 0.08, gi * 0.08 + 0.45)
              : seg(t, 0.1 + gi * 0.09, 0.1 + gi * 0.09 + 0.38);
            return { alpha: smooth01(k) * a, blur: (1 - k) * 10 * s };
          },
        });
        titleRenderedW = Math.max(titleRenderedW, wDrawn);
      });
    }

    // Vermilion cinnabar seal next to title
    const sealA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.45, 0.85) : smoothstep(t, 0.7, 1.25)) * a;
    if (sealA > 0.002) {
      const sealHw = (isPortrait ? 18 : 24) * s;
      const sealX = Math.min(cx + maxTitleW * 0.5 - sealHw, cx + titleRenderedW * 0.5 + sealHw * 1.8);
      drawVerticalSeal(g, sealX, cy + 16 * s, sealHw, Array.isArray(sealText) ? sealText : ['墨', '印'], sealA, {
        rot: 0.05,
        fill: pal.seal || '#C83E37',
      });
    }

    if (subStr) {
      const subA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.55, 0.95) : smoothstep(t, 1.0, 1.65)) * a;
      if (subA > 0.002) {
        const fs = Math.round((isPortrait ? 28 : 34) * s);
        const chars = Array.from(subStr).map((ch) => ({ ch, tone: null }));
        drawTrackedChars(g, chars, cx, cy + (isPortrait ? 142 : 184) * s, {
          font: `500 ${fs}px ${FONT_SERIF}`,
          size: fs,
          track: (isPortrait ? 10 : 18) * s,
          baseColor: pal.dim,
          maxWidth: maxSubW,
          perChar: () => ({ alpha: subA }),
        });
      }
    }

    if (enStr) {
      const enA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.65, 1) : smoothstep(t, 1.25, 1.85)) * a;
      if (enA > 0.002) {
        g.save();
        g.globalAlpha *= enA;
        g.font = `italic 400 ${Math.round((isPortrait ? 20 : 24) * s)}px ${FONT_LATIN_ITALIC}`;
        g.fillStyle = pal.en;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(enStr, cx, cy + (isPortrait ? 186 : 234) * s, maxSubW);
        g.restore();
      }
    }
    return;
  }

  if (wSpec.name === 'vibe-chalk') {
    const cy = isPortrait ? H * 0.42 : H * 0.46;
    const qt = stepFps(t, 12);
    const boil = stepJitter(t, 12, 31, 1.4 * s);
    const strokeP = Number.isFinite(Number(progress)) ? smooth01(Number(progress)) : smoothstep(qt, 0.08, 0.95);

    if (enStr) {
      const enA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.05, 0.45) : smoothstep(t, 0.1, 0.6)) * a;
      if (enA > 0.002) {
        g.save();
        g.globalAlpha *= enA;
        g.font = `600 ${Math.round((isPortrait ? 17 : 20) * s)}px ${FONT_MONO}`;
        g.fillStyle = pal.blue || '#7CD4FD';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(enStr.toUpperCase(), cx + boil.dx * 0.4, cy - (isPortrait ? 124 : 152) * s + boil.dy * 0.4, maxSubW);
        g.restore();
      }
    }

    let titleRenderedW = Math.min(maxTitleW * 0.72, 620 * s);
    if (titleStr) {
      const size = Math.round((isPortrait ? 104 : 156) * s);
      const track = Math.round((isPortrait ? 14 : 22) * s);
      const font = `700 ${size}px ${FONT_SERIF}`;
      const chars = Array.from(titleStr).map((ch) => ({ ch, tone: null }));
      const lines = wrapMarkupChars(g, chars, font, size, track, maxTitleW, 2);
      const lineStep = Math.round(size * 1.22);
      const y0 = cy - ((lines.length - 1) * lineStep) * 0.5;
      titleRenderedW = 0;
      lines.forEach((lineChars, li) => {
        const wDrawn = drawTrackedChars(g, lineChars, cx + boil.dx * 0.65, y0 + li * lineStep + boil.dy * 0.65, {
          font,
          size,
          track,
          baseColor: pal.ink || '#F2EFE4',
          shadowColor: 'rgba(242,239,228,0.22)',
          shadowBlur: Math.round(6 * s),
          maxWidth: maxTitleW,
          perChar: (_i, c) => {
            const gi = c.origIdx ?? _i;
            const chBoil = stepJitter(t, 12, 71 + gi * 13, 0.9 * s);
            const k = Number.isFinite(Number(progress))
              ? seg(Number(progress), gi * 0.07, gi * 0.07 + 0.36)
              : seg(qt, 0.08 + gi * 0.07, 0.08 + gi * 0.07 + 0.3);
            return { alpha: smooth01(k) * a, dy: lerp(14 * s, 0, easeOutCubic(k)) + chBoil.dy };
          },
        });
        titleRenderedW = Math.max(titleRenderedW, wDrawn);
      });
    }

    // 12fps hand-drawn chalk underline flourish
    const ruleHalf = clamp(titleRenderedW * 0.46, 120 * s, maxTitleW * 0.48);
    const ruleY = cy + (isPortrait ? 96 : 122) * s;
    drawChalkStroke(
      g,
      [
        { x: cx - ruleHalf, y: ruleY + 3 * s },
        { x: cx - ruleHalf * 0.35, y: ruleY - 4 * s },
        { x: cx + ruleHalf * 0.35, y: ruleY + 4 * s },
        { x: cx + ruleHalf, y: ruleY - 2 * s },
      ],
      { progress: strokeP, color: pal.gold || '#F7D774', width: Math.max(3, 5 * s), t, fps: 12, seed: 17, alpha: a * 0.92 },
    );

    if (subStr) {
      const subA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.5, 0.92) : smoothstep(t, 0.8, 1.4)) * a;
      if (subA > 0.002) {
        const fs = Math.round((isPortrait ? 28 : 34) * s);
        const chars = Array.from(subStr).map((ch) => ({ ch, tone: null }));
        drawTrackedChars(g, chars, cx, ruleY + (isPortrait ? 52 : 64) * s, {
          font: `500 ${fs}px ${FONT_SERIF}`,
          size: fs,
          track: (isPortrait ? 8 : 14) * s,
          baseColor: pal.dim || '#B7C2B8',
          maxWidth: maxSubW,
          perChar: () => ({ alpha: subA }),
        });
      }
    }
    return;
  }

  if (wSpec.name === 'vibe-blueprint') {
    const cy = isPortrait ? H * 0.42 : H * 0.46;
    const ruleReveal = Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0, 0.55) : smoothstep(t, 0.04, 0.72);
    const boxHalfW = Math.min(maxTitleW * 0.48, 460 * s) * ruleReveal;
    const boxHalfH = (isPortrait ? 112 : 138) * s;
    const arm = Math.round(18 * s);

    // CAD technical targeting brackets + orange calibration hairline
    g.save();
    g.strokeStyle = rgbStr(pal.cyan || '#38BDF8', 0.55 * a);
    g.lineWidth = Math.max(1.2, 1.8 * s);
    g.beginPath();
    // Top-left & bottom-left brackets
    g.moveTo(cx - boxHalfW, cy - boxHalfH + arm);
    g.lineTo(cx - boxHalfW, cy - boxHalfH);
    g.lineTo(cx - boxHalfW + arm, cy - boxHalfH);
    g.moveTo(cx - boxHalfW, cy + boxHalfH - arm);
    g.lineTo(cx - boxHalfW, cy + boxHalfH);
    g.lineTo(cx - boxHalfW + arm, cy + boxHalfH);
    // Top-right & bottom-right brackets
    g.moveTo(cx + boxHalfW - arm, cy - boxHalfH);
    g.lineTo(cx + boxHalfW, cy - boxHalfH);
    g.lineTo(cx + boxHalfW, cy - boxHalfH + arm);
    g.moveTo(cx + boxHalfW - arm, cy + boxHalfH);
    g.lineTo(cx + boxHalfW, cy + boxHalfH);
    g.lineTo(cx + boxHalfW, cy + boxHalfH - arm);
    g.stroke();

    if (ruleReveal > 0.05) {
      g.fillStyle = rgbStr(pal.orange || '#FB923C', ruleReveal * a);
      g.fillRect(cx - 32 * s, cy + boxHalfH - 2 * s, 64 * s * ruleReveal, Math.max(2, 3 * s));
    }
    g.restore();

    if (enStr) {
      const enA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.1, 0.5) : smoothstep(t, 0.12, 0.68)) * a;
      if (enA > 0.002) {
        g.save();
        g.globalAlpha *= enA;
        g.font = `600 ${Math.round((isPortrait ? 15 : 17) * s)}px ${FONT_MONO}`;
        g.fillStyle = pal.cyan || '#38BDF8';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(`SPEC // ${enStr.toUpperCase()}`, cx, cy - boxHalfH - 24 * s, maxSubW);
        g.restore();
      }
    }

    if (titleStr) {
      const size = Math.round((isPortrait ? 98 : 148) * s);
      const track = Math.round((isPortrait ? 12 : 20) * s);
      const font = `700 ${size}px ${FONT_SANS}`;
      const chars = Array.from(titleStr).map((ch) => ({ ch, tone: null }));
      const lines = wrapMarkupChars(g, chars, font, size, track, maxTitleW, 2);
      const lineStep = Math.round(size * 1.2);
      const y0 = cy - ((lines.length - 1) * lineStep) * 0.5;
      lines.forEach((lineChars, li) => {
        drawTrackedChars(g, lineChars, cx, y0 + li * lineStep, {
          font,
          size,
          track,
          baseColor: pal.ink || '#E6F1FF',
          shadowColor: 'rgba(56,189,248,0.34)',
          shadowBlur: Math.round(14 * s),
          maxWidth: maxTitleW,
          perChar: (_i, c) => {
            const gi = c.origIdx ?? _i;
            const k = Number.isFinite(Number(progress))
              ? seg(Number(progress), gi * 0.05, gi * 0.05 + 0.32)
              : seg(t, 0.1 + gi * 0.05, 0.1 + gi * 0.05 + 0.25);
            return { alpha: smooth01(k) * a, dy: lerp(12 * s, 0, easeOutCubic(k)) };
          },
        });
      });
    }

    if (subStr) {
      const subA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.48, 0.9) : smoothstep(t, 0.78, 1.38)) * a;
      if (subA > 0.002) {
        const fs = Math.round((isPortrait ? 26 : 32) * s);
        const chars = Array.from(subStr).map((ch) => ({ ch, tone: null }));
        drawTrackedChars(g, chars, cx, cy + boxHalfH + 42 * s, {
          font: `500 ${fs}px ${FONT_MONO}`,
          size: fs,
          track: (isPortrait ? 6 : 10) * s,
          baseColor: pal.dim || '#93B4D8',
          maxWidth: maxSubW,
          perChar: () => ({ alpha: subA }),
        });
      }
    }
    return;
  }

  if (wSpec.name === 'vibe-botanical') {
    const cy = isPortrait ? H * 0.42 : H * 0.46;
    const ruleReveal = Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0, 0.55) : smoothstep(t, 0.06, 0.8);
    const ruleHalf = Math.min(maxTitleW * 0.42, 340 * s) * ruleReveal;
    const topRuleY = cy - (isPortrait ? 112 : 142) * s;
    const botRuleY = cy + (isPortrait ? 104 : 132) * s;

    // Engraved copperplate double horizontal rules + center ochre diamond emblem
    g.save();
    g.strokeStyle = rgbStr(pal.green || '#2D5A43', 0.46 * a);
    g.lineWidth = Math.max(1.2, 1.6 * s);
    g.beginPath();
    g.moveTo(cx - ruleHalf, topRuleY);
    g.lineTo(cx + ruleHalf, topRuleY);
    g.moveTo(cx - ruleHalf, botRuleY);
    g.lineTo(cx + ruleHalf, botRuleY);
    g.stroke();

    g.strokeStyle = rgbStr(pal.ink || '#241B12', 0.22 * a);
    g.lineWidth = Math.max(0.8, 1.0 * s);
    g.beginPath();
    g.moveTo(cx - ruleHalf * 0.88, topRuleY + 5 * s);
    g.lineTo(cx + ruleHalf * 0.88, topRuleY + 5 * s);
    g.moveTo(cx - ruleHalf * 0.88, botRuleY - 5 * s);
    g.lineTo(cx + ruleHalf * 0.88, botRuleY - 5 * s);
    g.stroke();

    if (ruleReveal > 0.15) {
      const dm = 6 * s * ruleReveal;
      g.fillStyle = rgbStr(pal.ochre || '#B3472A', 0.85 * a);
      for (const dy of [topRuleY, botRuleY]) {
        g.beginPath();
        g.moveTo(cx, dy - dm);
        g.lineTo(cx + dm * 1.4, dy);
        g.lineTo(cx, dy + dm);
        g.lineTo(cx - dm * 1.4, dy);
        g.closePath();
        g.fill();
      }
    }
    g.restore();

    if (enStr) {
      const enA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.1, 0.5) : smoothstep(t, 0.15, 0.78)) * a;
      if (enA > 0.002) {
        g.save();
        g.globalAlpha *= enA;
        g.font = `italic 500 ${Math.round((isPortrait ? 22 : 26) * s)}px ${FONT_LATIN_ITALIC}`;
        g.fillStyle = pal.green || '#2D5A43';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(enStr, cx, topRuleY - 28 * s, maxSubW);
        g.restore();
      }
    }

    if (titleStr) {
      const size = Math.round((isPortrait ? 104 : 156) * s);
      const track = Math.round((isPortrait ? 14 : 22) * s);
      const font = `700 ${size}px ${FONT_SERIF}`;
      const chars = Array.from(titleStr).map((ch) => ({ ch, tone: null }));
      const lines = wrapMarkupChars(g, chars, font, size, track, maxTitleW, 2);
      const lineStep = Math.round(size * 1.22);
      const y0 = cy - ((lines.length - 1) * lineStep) * 0.5;
      lines.forEach((lineChars, li) => {
        drawTrackedChars(g, lineChars, cx, y0 + li * lineStep, {
          font,
          size,
          track,
          baseColor: pal.ink || '#241B12',
          shadowColor: 'rgba(179,71,42,0.12)',
          shadowBlur: Math.round(8 * s),
          maxWidth: maxTitleW,
          perChar: (_i, c) => {
            const gi = c.origIdx ?? _i;
            const k = Number.isFinite(Number(progress))
              ? seg(Number(progress), gi * 0.06, gi * 0.06 + 0.38)
              : seg(t, 0.12 + gi * 0.07, 0.12 + gi * 0.07 + 0.3);
            return { alpha: smooth01(k) * a, dy: lerp(14 * s, 0, easeOutCubic(k)) };
          },
        });
      });
    }

    if (subStr) {
      const subA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.5, 0.92) : smoothstep(t, 0.88, 1.5)) * a;
      if (subA > 0.002) {
        const fs = Math.round((isPortrait ? 28 : 34) * s);
        const chars = Array.from(subStr).map((ch) => ({ ch, tone: null }));
        drawTrackedChars(g, chars, cx, botRuleY + (isPortrait ? 44 : 52) * s, {
          font: `500 ${fs}px ${FONT_SERIF}`,
          size: fs,
          track: (isPortrait ? 8 : 14) * s,
          baseColor: pal.dim || '#6A5844',
          maxWidth: maxSubW,
          perChar: () => ({ alpha: subA }),
        });
      }
    }
    return;
  }

  // Gilded / Fable Title Card
  const cy = isPortrait ? H * 0.42 : H * (465 / 1080);
  if (!isLight) {
    const rayReveal = Number.isFinite(Number(progress)) ? smooth01(Number(progress)) : smoothstep(t, 0.1, 1.2);
    drawGoldenRays(g, cx, cy + 28 * s, t, rayReveal * a * 0.55, 56, '#E7C477', s);
  }

  // Twinkling gold dust specks
  const speckK = (Number.isFinite(Number(progress)) ? smooth01(Number(progress)) : smoothstep(t, 0, 1)) * a;
  if (speckK > 0.002 && !isLight) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 110; i += 1) {
      const px = seededRandom(31 + i * 17) * W;
      const py = seededRandom(67 + i * 29) * H;
      const s0 = seededRandom(101 + i * 43);
      const r = (2.5 + s0 * 4) * s;
      const al = (0.25 + 0.6 * s0) * (0.6 + 0.4 * Math.sin(t * (1 + s0 * 2) + i)) * speckK;
      const sg = g.createRadialGradient(px, py, 0, px, py, r);
      sg.addColorStop(0, rgbStr('#F1D9A0', al));
      sg.addColorStop(1, rgbStr('#F1D9A0', 0));
      g.fillStyle = sg;
      g.beginPath();
      g.arc(px, py, r, 0, TAU);
      g.fill();
    }
    // Warm central backlight pool behind title
    const cg = g.createRadialGradient(cx, cy, 0, cx, cy, (isPortrait ? 480 : 620) * s);
    cg.addColorStop(0, rgbStr('#6B4A1C', 0.24 * speckK));
    cg.addColorStop(1, rgbStr('#6B4A1C', 0));
    g.fillStyle = cg;
    g.fillRect(0, 0, W, H);
    g.restore();
  }

  // Top Latin / English kicker
  if (enStr) {
    const laA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.15, 0.65) : smoothstep(t, 0.25, 1.0)) * a;
    if (laA > 0.002) {
      const fs = Math.round((isPortrait ? 24 : 30) * s);
      const chars = Array.from(enStr).map((ch) => ({ ch, tone: null }));
      drawTrackedChars(g, chars, cx, cy - (isPortrait ? 122 : 154) * s, {
        font: `300 ${fs}px ${FONT_LATIN_SERIF}`,
        size: fs,
        track: (isPortrait ? 10 : 16) * s,
        baseColor: isLight ? pal.en : '#94908B',
        maxWidth: maxSubW,
        perChar: () => ({ alpha: laA }),
      });
    }
  }

  // Gold-gradient (dark) or warm-ink (light) serif title with per-char blur-to-sharp reveal
  if (titleStr) {
    const size = Math.round((isPortrait ? 118 : 188) * s);
    const track = Math.round((isPortrait ? 14 : 22) * s);
    const font = `900 ${size}px ${FONT_SERIF}`;
    const chars = Array.from(titleStr).map((ch) => ({ ch, tone: null }));
    const lines = wrapMarkupChars(g, chars, font, size, track, maxTitleW, 2);
    const lineStep = Math.round(size * 1.2);
    const y0 = cy - ((lines.length - 1) * lineStep) * 0.5;
    const goldGrad = isLight
      ? [[0, '#3D2E18'], [0.5, pal.goldLo || '#8E5E1A'], [1, pal.ink || '#241D17']]
      : [[0, '#F7E8C2'], [0.38, '#E2C07A'], [0.62, '#C39A52'], [1, '#8E6A2F']];
    lines.forEach((lineChars, li) => {
      drawTrackedChars(g, lineChars, cx, y0 + li * lineStep, {
        font,
        size,
        track,
        gradientStops: goldGrad,
        shadowColor: isLight ? 'rgba(142,94,26,0.18)' : 'rgba(184,135,60,0.42)',
        shadowBlur: Math.round((isLight ? 10 : 26) * s),
        maxWidth: maxTitleW,
        perChar: (_i, c) => {
          const gi = c.origIdx ?? _i;
          const k = Number.isFinite(Number(progress))
            ? seg(Number(progress), gi * 0.08, gi * 0.08 + 0.45)
            : seg(t, 0.08 + gi * 0.1, 0.08 + gi * 0.1 + 0.34);
          return { alpha: smooth01(k) * a, blur: (1 - k) * 16 * s };
        },
      });
    });
  }

  // Subtitle below
  if (subStr) {
    const tagA = (Number.isFinite(Number(progress)) ? smoothstep(Number(progress), 0.55, 0.95) : smoothstep(t, 1.15, 1.8)) * a;
    if (tagA > 0.002) {
      const fs = Math.round((isPortrait ? 28 : 34) * s);
      const chars = Array.from(subStr).map((ch) => ({ ch, tone: null }));
      drawTrackedChars(g, chars, cx, cy + (isPortrait ? 168 : 250) * s, {
        font: `500 ${fs}px ${FONT_SERIF}`,
        size: fs,
        track: (isPortrait ? 10 : 18) * s,
        baseColor: isLight ? pal.dim : '#D4D2CC',
        maxWidth: maxSubW,
        perChar: () => ({ alpha: tagA }),
      });
    }
  }
}

// ============================================================================
// VZ Room-Stage Offscreen Plate + Physical Material Kit (100% deterministic)
// ============================================================================

/**
 * Bake a room/environment backdrop once onto an offscreen canvas with optional optical blur,
 * for zero-cost parallax rendering per frame via `drawRoomPlate`.
 */
export function createRoomPlate(w, h, drawFn, { blurPx = 6, seed = 1, createCanvas = createOffscreenCanvas } = {}) {
  const W = Math.max(1, Math.round(Number(w) || 1920));
  const H = Math.max(1, Math.round(Number(h) || 1080));
  const blur = Math.max(0, Number(blurPx) || 0);
  const s = Number.isFinite(Number(seed)) ? Number(seed) : 1;
  const src = typeof createCanvas === 'function' ? createCanvas(W, H) : null;
  if (!src) {
    return { width: W, height: H, canvas: null, blurPx: blur, seed: s };
  }
  const srcCtx = src.getContext('2d');
  if (srcCtx && typeof drawFn === 'function') {
    srcCtx.save();
    drawFn(srcCtx, {
      width: W,
      height: H,
      seed: s,
      rand: (idx) => seededRandom(s * 997 + (Number(idx) || 0) * 31.17),
    });
    srcCtx.restore();
  }

  if (blur <= 0.05) return src;

  const baked = createCanvas(W, H);
  const bakedCtx = baked ? baked.getContext('2d') : null;
  if (!baked || !bakedCtx) return src;

  // Overscan draw slightly during blur to prevent dark edge fringes
  const pad = Math.ceil(blur * 1.6);
  bakedCtx.save();
  bakedCtx.filter = `blur(${blur.toFixed(2)}px)`;
  bakedCtx.drawImage(src, -pad, -pad, W + pad * 2, H + pad * 2);
  bakedCtx.filter = 'none';
  bakedCtx.restore();
  return baked;
}

/**
 * Draw a pre-baked offscreen room plate with zero-overhead camera parallax and subtle zoom overscan.
 */
export function drawRoomPlate(g, plate, w, h, { parallaxX = 0, parallaxY = 0, zoom = 1.04, alpha = 1 } = {}) {
  if (!g || !plate) return;
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.001) return;
  const canvas = plate.canvas !== undefined ? plate.canvas : plate;
  if (!canvas) return;
  const W = Math.max(1, Number(w) || Number(canvas.width) || 1920);
  const H = Math.max(1, Number(h) || Number(canvas.height) || 1080);
  const px = Number.isFinite(Number(parallaxX)) ? Number(parallaxX) : 0;
  const py = Number.isFinite(Number(parallaxY)) ? Number(parallaxY) : 0;
  const z = Math.max(0.1, Number.isFinite(Number(zoom)) ? Number(zoom) : 1.04);

  g.save();
  g.globalAlpha *= a;
  g.translate(W * 0.5 + px, H * 0.5 + py);
  g.scale(z, z);
  g.drawImage(canvas, -W * 0.5, -H * 0.5, W, H);
  g.restore();
}

/**
 * Beveled metallic brass dial ring with engraved graduated ticks & directional specular sweep.
 */
export function drawBrassRing(g, cx, cy, r, {
  thickness = 14, ticks = 72, angle = 0, highlightAngle = -Math.PI * 0.3, alpha = 1,
} = {}) {
  if (!g) return;
  const rad = Math.max(4, Number(r) || 120);
  const th = clamp(Number(thickness) || 14, 2, rad * 0.65);
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;
  const tickCount = Math.max(0, Math.round(Number(ticks) || 0));
  const rot = Number(angle) || 0;
  const hiAng = Number.isFinite(Number(highlightAngle)) ? Number(highlightAngle) : -Math.PI * 0.3;
  const hx = Math.cos(hiAng);
  const hy = Math.sin(hiAng);

  g.save();
  g.globalAlpha *= a;

  // Soft depth shadow beneath ring
  g.save();
  g.strokeStyle = 'rgba(0,0,0,0.42)';
  g.lineWidth = th + 4;
  g.beginPath();
  g.arc(cx + 2, cy + 4, rad, 0, TAU);
  g.stroke();
  g.restore();

  // Main beveled metallic brass body
  const metalGrad = g.createLinearGradient(cx - hx * rad, cy - hy * rad, cx + hx * rad, cy + hy * rad);
  metalGrad.addColorStop(0, '#4A3213');
  metalGrad.addColorStop(0.24, '#9B7230');
  metalGrad.addColorStop(0.46, '#E6C67C');
  metalGrad.addColorStop(0.56, '#FFF2CC');
  metalGrad.addColorStop(0.74, '#B98A3E');
  metalGrad.addColorStop(1, '#3D270E');

  g.strokeStyle = metalGrad;
  g.lineWidth = th;
  g.beginPath();
  g.arc(cx, cy, rad, 0, TAU);
  g.stroke();

  // Outer & inner chamfered bevel rims
  const rOut = rad + th * 0.5;
  const rIn = Math.max(1, rad - th * 0.5);
  const bevelGrad = g.createLinearGradient(cx + hx * rOut, cy + hy * rOut, cx - hx * rOut, cy - hy * rOut);
  bevelGrad.addColorStop(0, 'rgba(255,244,210,0.88)');
  bevelGrad.addColorStop(0.45, 'rgba(216,178,104,0.28)');
  bevelGrad.addColorStop(1, 'rgba(30,18,6,0.72)');

  g.strokeStyle = bevelGrad;
  g.lineWidth = Math.max(1, th * 0.14);
  g.beginPath();
  g.arc(cx, cy, rOut - g.lineWidth * 0.5, 0, TAU);
  g.stroke();

  const innerBevel = g.createLinearGradient(cx - hx * rIn, cy - hy * rIn, cx + hx * rIn, cy + hy * rIn);
  innerBevel.addColorStop(0, 'rgba(255,242,204,0.72)');
  innerBevel.addColorStop(0.5, 'rgba(130,92,38,0.25)');
  innerBevel.addColorStop(1, 'rgba(24,14,4,0.82)');
  g.strokeStyle = innerBevel;
  g.beginPath();
  g.arc(cx, cy, rIn + g.lineWidth * 0.5, 0, TAU);
  g.stroke();

  // Engraved dial ticks
  if (tickCount > 0) {
    const majorEvery = tickCount % 12 === 0 ? Math.max(1, tickCount / 12) : 6;
    for (let i = 0; i < tickCount; i += 1) {
      const ang = rot + (i / tickCount) * TAU;
      const isMajor = i % majorEvery === 0;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const t0 = rIn + th * (isMajor ? 0.12 : 0.24);
      const t1 = rOut - th * (isMajor ? 0.12 : 0.28);
      g.strokeStyle = isMajor ? 'rgba(26,15,4,0.68)' : 'rgba(42,26,8,0.44)';
      g.lineWidth = isMajor ? Math.max(1.2, th * 0.11) : Math.max(0.8, th * 0.065);
      g.beginPath();
      g.moveTo(cx + ca * t0, cy + sa * t0);
      g.lineTo(cx + ca * t1, cy + sa * t1);
      g.stroke();
    }
  }

  // Directional specular arc highlight
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,248,224,0.46)';
  g.lineWidth = Math.max(1.2, th * 0.22);
  g.beginPath();
  g.arc(cx, cy, rad + th * 0.18, hiAng - 0.34, hiAng + 0.34);
  g.stroke();
  g.strokeStyle = 'rgba(244,210,136,0.22)';
  g.lineWidth = Math.max(1, th * 0.16);
  g.beginPath();
  g.arc(cx, cy, rad - th * 0.14, hiAng + Math.PI - 0.26, hiAng + Math.PI + 0.26);
  g.stroke();
  g.restore();

  g.restore();
}

/**
 * Molten-iron curve: white-hot leading tip cooling smoothly through ember orange into `coolColor`.
 * Accepts `pts` as array of `[x, y]` or `{ x, y }`.
 */
export function drawHotCurve(g, pts, {
  progress = 1, heat = 1, width = 5, coolColor = '#64E3F6', alpha = 1,
} = {}) {
  if (!g || !Array.isArray(pts) || pts.length < 2) return;
  const prog = clamp(Number(progress), 0, 1);
  const a = clamp(Number(alpha), 0, 1);
  if (prog <= 0.0005 || a <= 0.002) return;

  const normPts = pts.map((p) => (Array.isArray(p) ? [Number(p[0]) || 0, Number(p[1]) || 0] : [Number(p?.x) || 0, Number(p?.y) || 0]));
  const cumLen = [0];
  for (let i = 1; i < normPts.length; i += 1) {
    const dx = normPts[i][0] - normPts[i - 1][0];
    const dy = normPts[i][1] - normPts[i - 1][1];
    cumLen.push(cumLen[i - 1] + Math.hypot(dx, dy));
  }
  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen <= 1e-4) return;

  const headDist = totalLen * prog;
  const heatVal = clamp(Number.isFinite(Number(heat)) ? Number(heat) : 1, 0, 1.5);
  const lw = Math.max(1, Number(width) || 5);
  const coolRgb = parseRgbTuple(coolColor, [100, 227, 246]);
  const coolSpan = Math.max(totalLen * 0.22, 48);

  const sampleAt = (dist) => {
    const d = clamp(dist, 0, totalLen);
    let lo = 0;
    let hi = cumLen.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= d) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(1e-6, cumLen[hi] - cumLen[lo]);
    const f = clamp((d - cumLen[lo]) / segLen, 0, 1);
    return [
      lerp(normPts[lo][0], normPts[hi][0], f),
      lerp(normPts[lo][1], normPts[hi][1], f),
    ];
  };

  const heatToRgb = (h) => {
    const u = clamp(h, 0, 1);
    if (u < 0.35) {
      const f = u / 0.35;
      return [
        Math.round(lerp(coolRgb[0], 196, f)),
        Math.round(lerp(coolRgb[1], 62, f)),
        Math.round(lerp(coolRgb[2], 38, f)),
      ];
    }
    if (u < 0.72) {
      const f = (u - 0.35) / 0.37;
      return [
        Math.round(lerp(196, 255, f)),
        Math.round(lerp(62, 162, f)),
        Math.round(lerp(38, 52, f)),
      ];
    }
    const f = (u - 0.72) / 0.28;
    return [
      255,
      Math.round(lerp(162, 255, f)),
      Math.round(lerp(52, 242, f)),
    ];
  };

  const steps = Math.min(96, Math.max(16, Math.ceil(headDist / 12)));
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  for (let i = 0; i < steps; i += 1) {
    const d0 = (i / steps) * headDist;
    const d1 = ((i + 1) / steps) * headDist;
    const p0 = sampleAt(d0);
    const p1 = sampleAt(d1);
    const distFromHead = headDist - (d0 + d1) * 0.5;
    const h = clamp(Math.exp(-distFromHead / coolSpan) * heatVal, 0, 1);
    const [r, gr, b] = heatToRgb(h);

    // Outer radiant glow
    g.strokeStyle = `rgba(${r},${gr},${b},${((0.18 + 0.34 * h) * a).toFixed(4)})`;
    g.lineWidth = lw * (2.1 + h * 1.4);
    g.beginPath();
    g.moveTo(p0[0], p0[1]);
    g.lineTo(p1[0], p1[1]);
    g.stroke();

    // Crisp hot core
    g.strokeStyle = `rgba(${r},${gr},${b},${((0.76 + 0.24 * h) * a).toFixed(4)})`;
    g.lineWidth = lw * (0.85 + h * 0.25);
    g.beginPath();
    g.moveTo(p0[0], p0[1]);
    g.lineTo(p1[0], p1[1]);
    g.stroke();
  }

  // Incandescent white-hot leading tip bead
  if (heatVal > 0.05) {
    const tip = sampleAt(headDist);
    const tipR = lw * (1.4 + heatVal * 1.6);
    g.globalCompositeOperation = 'lighter';
    const tg = g.createRadialGradient(tip[0], tip[1], 0, tip[0], tip[1], tipR);
    tg.addColorStop(0, `rgba(255,255,255,${clamp(a * heatVal, 0, 1).toFixed(4)})`);
    tg.addColorStop(0.35, `rgba(255,224,148,${clamp(0.72 * a * heatVal, 0, 1).toFixed(4)})`);
    tg.addColorStop(1, 'rgba(255,120,36,0)');
    g.fillStyle = tg;
    g.beginPath();
    g.arc(tip[0], tip[1], tipR, 0, TAU);
    g.fill();
  }

  g.restore();
}

/**
 * Optical magnifying loupe with circular lens clip, zoomed interior callback, glass sheen, and metallic bezel.
 */
export function drawLoupe(g, cx, cy, r, drawInsideFn, {
  zoom = 1.8, rimColor = '#DDBD74', handleAngle = Math.PI * 0.25, alpha = 1,
} = {}) {
  if (!g) return;
  const rad = Math.max(8, Number(r) || 90);
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;
  const z = Math.max(0.25, Number(zoom) || 1.8);
  const rimW = Math.max(4, rad * 0.095);
  const innerR = Math.max(2, rad - rimW * 0.45);

  g.save();
  g.globalAlpha *= a;

  // Optional metallic handle
  if (handleAngle !== null && handleAngle !== false && Number.isFinite(Number(handleAngle))) {
    const ha = Number(handleAngle);
    const ca = Math.cos(ha);
    const sa = Math.sin(ha);
    const hx0 = cx + ca * (rad + rimW * 0.35);
    const hy0 = cy + sa * (rad + rimW * 0.35);
    const hx1 = cx + ca * (rad * 2.05);
    const hy1 = cy + sa * (rad * 2.05);

    g.save();
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = Math.max(8, rad * 0.16);
    g.beginPath();
    g.moveTo(hx0 + 3, hy0 + 5);
    g.lineTo(hx1 + 3, hy1 + 5);
    g.stroke();

    g.strokeStyle = '#1E1A16';
    g.lineWidth = Math.max(7, rad * 0.145);
    g.beginPath();
    g.moveTo(hx0, hy0);
    g.lineTo(hx1, hy1);
    g.stroke();

    // Brass ferrule collar joining bezel & handle
    const fx1 = cx + ca * (rad * 1.24);
    const fy1 = cy + sa * (rad * 1.24);
    g.strokeStyle = rimColor;
    g.lineWidth = Math.max(6, rad * 0.13);
    g.beginPath();
    g.moveTo(hx0, hy0);
    g.lineTo(fx1, fy1);
    g.stroke();
    g.restore();
  }

  // Contact shadow under lens
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.34)';
  g.beginPath();
  g.arc(cx + rad * 0.05, cy + rad * 0.08, rad + rimW * 0.4, 0, TAU);
  g.fill();
  g.restore();

  // Clipped magnified lens interior
  g.save();
  g.beginPath();
  g.arc(cx, cy, innerR, 0, TAU);
  g.clip();

  if (typeof drawInsideFn === 'function') {
    g.save();
    g.translate(cx, cy);
    g.scale(z, z);
    g.translate(-cx, -cy);
    drawInsideFn(g, { cx, cy, r: innerR, zoom: z });
    g.restore();
  }

  // Subtle optical glass curvature vignette & specular crescent
  const edgeGrad = g.createRadialGradient(cx, cy, innerR * 0.65, cx, cy, innerR);
  edgeGrad.addColorStop(0, 'rgba(255,255,255,0)');
  edgeGrad.addColorStop(0.86, 'rgba(140,195,235,0.08)');
  edgeGrad.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = edgeGrad;
  g.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

  const specGrad = g.createLinearGradient(cx - innerR * 0.7, cy - innerR * 0.7, cx + innerR * 0.2, cy + innerR * 0.2);
  specGrad.addColorStop(0, 'rgba(255,255,255,0.28)');
  specGrad.addColorStop(0.42, 'rgba(255,255,255,0.06)');
  specGrad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = specGrad;
  g.beginPath();
  g.ellipse(cx - innerR * 0.24, cy - innerR * 0.3, innerR * 0.56, innerR * 0.34, -0.58, 0, TAU);
  g.fill();
  g.restore();

  // Metallic bezel rim with directional highlight
  const [rr, rg, rb] = parseRgbTuple(rimColor, [221, 189, 116]);
  const rimGrad = g.createLinearGradient(cx - rad, cy - rad, cx + rad, cy + rad);
  rimGrad.addColorStop(0, `rgb(${Math.min(255, rr + 48)},${Math.min(255, rg + 48)},${Math.min(255, rb + 42)})`);
  rimGrad.addColorStop(0.45, `rgb(${rr},${rg},${rb})`);
  rimGrad.addColorStop(1, `rgb(${Math.round(rr * 0.38)},${Math.round(rg * 0.36)},${Math.round(rb * 0.34)})`);

  g.strokeStyle = rimGrad;
  g.lineWidth = rimW;
  g.beginPath();
  g.arc(cx, cy, rad, 0, TAU);
  g.stroke();

  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = Math.max(1, rimW * 0.16);
  g.beginPath();
  g.arc(cx, cy, rad - rimW * 0.36, -Math.PI * 0.85, -Math.PI * 0.15);
  g.stroke();

  g.restore();
}

/**
 * Physical cross-section / cutaway chamber with hatched structural wall, ambient occlusion cavity & deterministic pores.
 */
export function drawCutaway(g, x, y, w, h, {
  wallColor = '#3A2E26', coreColor = '#181412', pores = 28, seed = 1, wallThickness = null, alpha = 1,
} = {}) {
  if (!g) return;
  const W = Math.max(8, Number(w) || 320);
  const H = Math.max(8, Number(h) || 180);
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;
  const wt = clamp(Number(wallThickness) || Math.min(W, H) * 0.11, 4, Math.min(W, H) * 0.32);
  const s = Number.isFinite(Number(seed)) ? Number(seed) : 1;
  const poreCount = Math.max(0, Math.round(Number(pores) || 0));

  g.save();
  g.globalAlpha *= a;

  // Outer casing wall
  const [wr, wg, wb] = parseRgbTuple(wallColor, [58, 46, 38]);
  const wallGrad = g.createLinearGradient(x, y, x, y + H);
  wallGrad.addColorStop(0, `rgb(${Math.min(255, wr + 28)},${Math.min(255, wg + 24)},${Math.min(255, wb + 20)})`);
  wallGrad.addColorStop(0.5, `rgb(${wr},${wg},${wb})`);
  wallGrad.addColorStop(1, `rgb(${Math.round(wr * 0.65)},${Math.round(wg * 0.65)},${Math.round(wb * 0.65)})`);
  g.fillStyle = wallGrad;
  g.fillRect(x, y, W, H);

  // Architectural 45-degree cross-section hatching on wall
  g.save();
  g.beginPath();
  g.rect(x, y, W, H);
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = 1;
  const hatchStep = Math.max(8, Math.round(wt * 0.55));
  g.beginPath();
  for (let d = -H; d < W + H; d += hatchStep) {
    g.moveTo(x + d, y);
    g.lineTo(x + d - H, y + H);
  }
  g.stroke();
  g.restore();

  // Recessed interior cavity
  const ix = x + wt;
  const iy = y + wt;
  const iw = Math.max(2, W - wt * 2);
  const ih = Math.max(2, H - wt * 2);
  g.fillStyle = coreColor;
  g.fillRect(ix, iy, iw, ih);

  // Inner cavity top/bottom ambient occlusion
  const aoTop = g.createLinearGradient(ix, iy, ix, iy + Math.min(ih * 0.45, wt * 2.2));
  aoTop.addColorStop(0, 'rgba(0,0,0,0.62)');
  aoTop.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = aoTop;
  g.fillRect(ix, iy, iw, ih);

  const aoBot = g.createLinearGradient(ix, iy + ih, ix, iy + ih - Math.min(ih * 0.35, wt * 1.8));
  aoBot.addColorStop(0, 'rgba(0,0,0,0.48)');
  aoBot.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = aoBot;
  g.fillRect(ix, iy, iw, ih);

  // Deterministic porous cavities/vesicles inside the core
  if (poreCount > 0) {
    g.save();
    g.beginPath();
    g.rect(ix, iy, iw, ih);
    g.clip();
    const minDim = Math.min(iw, ih);
    for (let i = 0; i < poreCount; i += 1) {
      const h1 = seededRandom(s * 173 + i * 29.3);
      const h2 = seededRandom(s * 241 + i * 47.7);
      const h3 = seededRandom(s * 313 + i * 61.1);
      const h4 = seededRandom(s * 409 + i * 83.9);
      const px = ix + (0.06 + h1 * 0.88) * iw;
      const py = iy + (0.08 + h2 * 0.84) * ih;
      const rx = Math.max(2.5, (0.03 + h3 * 0.085) * minDim);
      const ry = rx * (0.65 + h4 * 0.55);
      const rot = (h4 - 0.5) * 1.4;

      g.fillStyle = 'rgba(0,0,0,0.56)';
      g.beginPath();
      g.ellipse(px, py, rx, ry, rot, 0, TAU);
      g.fill();

      // Subtle rim highlight along lower-right edge of each pore
      g.strokeStyle = 'rgba(255,240,215,0.14)';
      g.lineWidth = Math.max(0.8, rx * 0.14);
      g.beginPath();
      g.ellipse(px + rx * 0.08, py + ry * 0.08, rx * 0.92, ry * 0.92, rot, 0.2, Math.PI * 0.95);
      g.stroke();
    }
    g.restore();
  }

  // Crisp inner/outer bevel edges
  g.strokeStyle = 'rgba(255,244,225,0.22)';
  g.lineWidth = 1.2;
  g.strokeRect(x + 0.6, y + 0.6, W - 1.2, H - 1.2);
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);

  g.restore();
}

/**
 * Faceless humanist silhouette figure with dual-color theatrical rim lights (left & right).
 * Poses: 'stand' | 'walk' | 'think' | 'reach' | 'sit'
 */
export function drawSilhouetteFigure(g, cx, cy, height, {
  rimLeft = '#64E3F6', rimRight = '#F8D893', pose = 'stand', alpha = 1, fill = '#0B0E14',
} = {}) {
  if (!g) return;
  const H = Math.max(20, Number(height) || 260);
  const a = clamp(Number(alpha), 0, 1);
  if (a <= 0.002) return;
  const p = String(pose || 'stand').trim().toLowerCase();
  const u = H / 260;

  const traceBody = (ctx) => {
    ctx.beginPath();
    // Head
    const headY = -104 * u;
    const headR = 20 * u;
    const headX = p === 'think' ? 4 * u : (p === 'walk' ? 5 * u : 0);
    ctx.arc(headX, headY, headR, 0, TAU);
    ctx.moveTo(headX - 8 * u, headY + headR - 2 * u);

    if (p === 'sit') {
      // Torso + seated thighs + lower legs
      ctx.moveTo(-22 * u, -72 * u);
      ctx.quadraticCurveTo(0, -79 * u, 22 * u, -72 * u);
      ctx.quadraticCurveTo(32 * u, -42 * u, 26 * u, 10 * u);
      ctx.lineTo(66 * u, 16 * u);
      ctx.quadraticCurveTo(78 * u, 20 * u, 74 * u, 36 * u);
      ctx.lineTo(62 * u, 118 * u);
      ctx.lineTo(44 * u, 118 * u);
      ctx.lineTo(48 * u, 42 * u);
      ctx.lineTo(-14 * u, 38 * u);
      ctx.quadraticCurveTo(-30 * u, 32 * u, -28 * u, -20 * u);
      ctx.closePath();
      return;
    }

    // Neck & shoulders to coat/torso hem
    const lean = p === 'walk' ? 6 * u : (p === 'reach' ? 4 * u : 0);
    ctx.moveTo(lean - 9 * u, -84 * u);
    ctx.lineTo(lean + 9 * u, -84 * u);
    ctx.quadraticCurveTo(lean + 30 * u, -78 * u, lean + 34 * u, -56 * u);

    // Right arm
    if (p === 'reach' || p === 'point') {
      ctx.lineTo(lean + 84 * u, -78 * u);
      ctx.quadraticCurveTo(lean + 92 * u, -76 * u, lean + 88 * u, -66 * u);
      ctx.lineTo(lean + 34 * u, -36 * u);
    } else if (p === 'think') {
      ctx.quadraticCurveTo(lean + 44 * u, -34 * u, lean + 26 * u, -58 * u);
      ctx.lineTo(lean + 16 * u, -78 * u);
      ctx.lineTo(lean + 24 * u, -42 * u);
    } else if (p === 'walk') {
      ctx.lineTo(lean + 44 * u, -6 * u);
      ctx.lineTo(lean + 31 * u, -2 * u);
      ctx.lineTo(lean + 22 * u, -38 * u);
    } else {
      ctx.quadraticCurveTo(lean + 38 * u, -18 * u, lean + 31 * u, 16 * u);
      ctx.lineTo(lean + 21 * u, 14 * u);
      ctx.lineTo(lean + 22 * u, -36 * u);
    }

    // Right torso & leg
    ctx.lineTo(lean + 22 * u, 24 * u);
    if (p === 'walk') {
      ctx.lineTo(38 * u, 126 * u);
      ctx.lineTo(20 * u, 128 * u);
      ctx.lineTo(2 * u, 42 * u);
      ctx.lineTo(-22 * u, 126 * u);
      ctx.lineTo(-39 * u, 124 * u);
    } else {
      ctx.lineTo(22 * u, 128 * u);
      ctx.lineTo(6 * u, 128 * u);
      ctx.lineTo(1 * u, 40 * u);
      ctx.lineTo(-6 * u, 128 * u);
      ctx.lineTo(-22 * u, 128 * u);
    }

    // Left torso & arm
    ctx.lineTo(lean - 22 * u, 24 * u);
    if (p === 'walk') {
      ctx.lineTo(lean - 22 * u, -34 * u);
      ctx.lineTo(lean - 42 * u, 4 * u);
      ctx.lineTo(lean - 52 * u, -2 * u);
      ctx.lineTo(lean - 34 * u, -56 * u);
    } else {
      ctx.lineTo(lean - 22 * u, -36 * u);
      ctx.lineTo(lean - 24 * u, 14 * u);
      ctx.lineTo(lean - 34 * u, 16 * u);
      ctx.quadraticCurveTo(lean - 38 * u, -18 * u, lean - 34 * u, -56 * u);
    }
    ctx.quadraticCurveTo(lean - 30 * u, -78 * u, lean - 9 * u, -84 * u);
    ctx.closePath();
  };

  g.save();
  g.translate(cx, cy);
  g.globalAlpha *= a;

  // Ground contact shadow
  const shGrad = g.createRadialGradient(0, 128 * u, 2, 0, 128 * u, 48 * u);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.48)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = shGrad;
  g.beginPath();
  g.ellipse(0, 128 * u, 48 * u, 9 * u, 0, 0, TAU);
  g.fill();

  // Left rim glow (offset slightly left)
  if (rimLeft) {
    g.save();
    g.translate(-2.4 * u, 0);
    g.shadowColor = rimLeft;
    g.shadowBlur = 12 * u;
    g.fillStyle = rgbStr(rimLeft, 0.78);
    traceBody(g);
    g.fill();
    g.restore();
  }

  // Right rim glow (offset slightly right)
  if (rimRight) {
    g.save();
    g.translate(2.4 * u, 0);
    g.shadowColor = rimRight;
    g.shadowBlur = 12 * u;
    g.fillStyle = rgbStr(rimRight, 0.78);
    traceBody(g);
    g.fill();
    g.restore();
  }

  // Core opaque silhouette body
  g.fillStyle = fill;
  traceBody(g);
  g.fill();

  // Subtle dual-color horizontal sheen gradient clipped inside body
  g.save();
  traceBody(g);
  g.clip();
  const rimGrad = g.createLinearGradient(-42 * u, 0, 42 * u, 0);
  rimGrad.addColorStop(0, rimLeft ? rgbStr(rimLeft, 0.34) : 'rgba(0,0,0,0)');
  rimGrad.addColorStop(0.22, 'rgba(0,0,0,0)');
  rimGrad.addColorStop(0.78, 'rgba(0,0,0,0)');
  rimGrad.addColorStop(1, rimRight ? rgbStr(rimRight, 0.34) : 'rgba(0,0,0,0)');
  g.fillStyle = rimGrad;
  g.fillRect(-100 * u, -140 * u, 200 * u, 280 * u);
  g.restore();

  g.restore();
}

// Cached paper stock textures for zero-cost per-frame paper rendering
const paperTextureCache = new Map();

function paintPaperDirect(ctx, W, H, { tone, fiberAlpha, deckle, seed }) {
  const [tr, tg, tb] = parseRgbTuple(tone, [244, 239, 230]);
  const s = Number.isFinite(Number(seed)) ? Number(seed) : 1;
  const fa = clamp(Number.isFinite(Number(fiberAlpha)) ? Number(fiberAlpha) : 0.08, 0, 0.6);

  // Subtle organic paper mottling clouds
  for (let i = 0; i < 14; i += 1) {
    const h1 = seededRandom(s * 97 + i * 19.1);
    const h2 = seededRandom(s * 131 + i * 31.7);
    const h3 = seededRandom(s * 173 + i * 47.3);
    const px = h1 * W;
    const py = h2 * H;
    const r = Math.min(W, H) * (0.18 + h3 * 0.28);
    const delta = i % 2 === 0 ? -16 : 12;
    const cr = clamp(tr + delta, 0, 255);
    const cg = clamp(tg + delta - 2, 0, 255);
    const cb = clamp(tb + delta - 6, 0, 255);
    const mg = ctx.createRadialGradient(px, py, 0, px, py, r);
    mg.addColorStop(0, `rgba(${cr},${cg},${cb},${(fa * 0.72).toFixed(4)})`);
    mg.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, TAU);
    ctx.fill();
  }

  // Fine organic cellulose fibers
  const fiberCount = Math.min(420, Math.max(90, Math.round((W * H) / 7200)));
  ctx.lineCap = 'round';
  for (let i = 0; i < fiberCount; i += 1) {
    const h1 = seededRandom(s * 311 + i * 13.7);
    const h2 = seededRandom(s * 409 + i * 23.9);
    const h3 = seededRandom(s * 521 + i * 37.1);
    const h4 = seededRandom(s * 613 + i * 53.3);
    const x0 = h1 * W;
    const y0 = h2 * H;
    const ang = h3 * TAU;
    const len = 6 + h4 * 20;
    const bend = (h3 - 0.5) * 6;
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;
    const cx = (x0 + x1) * 0.5 - Math.sin(ang) * bend;
    const cy = (y0 + y1) * 0.5 + Math.cos(ang) * bend;
    const dark = i % 3 !== 0;
    ctx.strokeStyle = dark
      ? `rgba(${Math.max(0, tr - 78)},${Math.max(0, tg - 80)},${Math.max(0, tb - 82)},${(fa * (0.45 + h4 * 0.55)).toFixed(4)})`
      : `rgba(255,252,244,${(fa * 0.8).toFixed(4)})`;
    ctx.lineWidth = 0.6 + h4 * 0.7;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
  }

  // Micro ink/mineral flecks
  const speckCount = Math.min(180, Math.round(fiberCount * 0.45));
  for (let i = 0; i < speckCount; i += 1) {
    const sx = seededRandom(s * 733 + i * 17.3) * W;
    const sy = seededRandom(s * 827 + i * 29.9) * H;
    const r = 0.5 + seededRandom(s * 911 + i * 41.1) * 1.1;
    ctx.fillStyle = `rgba(${Math.max(0, tr - 95)},${Math.max(0, tg - 92)},${Math.max(0, tb - 86)},${(fa * 0.65).toFixed(4)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
  }

  // Optional deckled (torn) paper edge border
  if (deckle) {
    const margin = Math.max(10, Math.min(W, H) * 0.018);
    ctx.save();
    ctx.strokeStyle = `rgba(${Math.max(0, tr - 65)},${Math.max(0, tg - 68)},${Math.max(0, tb - 72)},${clamp(fa * 2.4, 0.14, 0.52).toFixed(4)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const stepsX = Math.max(24, Math.round(W / 32));
    const stepsY = Math.max(24, Math.round(H / 32));
    for (let i = 0; i <= stepsX; i += 1) {
      const px = (i / stepsX) * W;
      const py = margin + (seededRandom(s * 1009 + i * 7.1) - 0.5) * 6;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = 0; i <= stepsY; i += 1) {
      const py = (i / stepsY) * H;
      const px = W - margin + (seededRandom(s * 1103 + i * 11.3) - 0.5) * 6;
      ctx.lineTo(px, py);
    }
    for (let i = stepsX; i >= 0; i -= 1) {
      const px = (i / stepsX) * W;
      const py = H - margin + (seededRandom(s * 1201 + i * 13.7) - 0.5) * 6;
      ctx.lineTo(px, py);
    }
    for (let i = stepsY; i >= 0; i -= 1) {
      const py = (i / stepsY) * H;
      const px = margin + (seededRandom(s * 1307 + i * 17.9) - 0.5) * 6;
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Deterministic archival/xuan paper fiber texture with optional deckled border.
 * Automatically caches baked offscreen surface when available for high-fps rendering.
 */
export function drawPaperTexture(g, w, h, {
  tone = '#F4EFE6', fiberAlpha = 0.08, deckle = false, seed = 1, alpha = 1,
} = {}) {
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
  if (cached) {
    g.drawImage(cached, 0, 0, W, H);
  } else {
    paintPaperDirect(g, W, H, { tone, fiberAlpha, deckle, seed });
  }
  g.restore();
}

// ============================================================================
// VKF Cross-Magnitude Logarithmic Zoom Camera (drift-free 1/s focus weighting)
// ============================================================================

/**
 * Cross-magnitude logarithmic zoom camera.
 * Uses `s = exp(lerp(ln(s0), ln(s1), k))` and `1/s` focus weighting so zooming across
 * multiple orders of magnitude stays optically linear with zero apparent center drift.
 */
export function createLogCamera({
  s0 = 1, s1 = 10, x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 1920, height = 1080,
} = {}) {
  const scale0 = Math.max(1e-9, Number.isFinite(Number(s0)) && Number(s0) > 0 ? Number(s0) : 1);
  const scale1 = Math.max(1e-9, Number.isFinite(Number(s1)) && Number(s1) > 0 ? Number(s1) : scale0);
  const startX = Number.isFinite(Number(x0)) ? Number(x0) : 0;
  const startY = Number.isFinite(Number(y0)) ? Number(y0) : 0;
  const endX = Number.isFinite(Number(x1)) ? Number(x1) : startX;
  const endY = Number.isFinite(Number(y1)) ? Number(y1) : startY;
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const lnS0 = Math.log(scale0);
  const lnS1 = Math.log(scale1);
  const inv0 = 1 / scale0;
  const inv1 = 1 / scale1;
  const invSpan = inv1 - inv0;

  const evalState = (k) => {
    const u = clamp(Number(k) || 0, 0, 1);
    const s = Math.exp(lerp(lnS0, lnS1, u));
    const focusWeight = Math.abs(invSpan) > 1e-12 ? ((1 / s) - inv0) / invSpan : u;
    const x = lerp(startX, endX, focusWeight);
    const y = lerp(startY, endY, focusWeight);
    return { k: u, s, scale: s, x, y, width: W, height: H };
  };

  const resolveState = (state) => (typeof state === 'number' ? evalState(state) : (state && Number.isFinite(state.s) ? state : evalState(0)));

  const project = (lx, ly, state) => {
    const st = resolveState(state);
    return {
      x: st.width * 0.5 + (Number(lx) - st.x) * st.s,
      y: st.height * 0.5 + (Number(ly) - st.y) * st.s,
    };
  };

  const screenScale = (state) => resolveState(state).s;

  return Object.freeze({
    eval: evalState,
    project,
    screenScale,
  });
}

/**
 * Deterministic 12fps hand-drawn chalk stroke with dry-media bristle layers,
 * chalk dust grain noise, and stepped boil jitter via `stepFps` / `stepJitter`.
 */
export function drawChalkStroke(g, pts, {
  progress = 1,
  color = '#F2EFE4',
  width = 4,
  t = 0,
  fps = 12,
  seed = 1,
  alpha = 1,
  amp = 1,
  grain = 0.75,
  closed = false,
} = {}) {
  if (!g || !Array.isArray(pts) || pts.length < 2) return;
  const prog = clamp(Number.isFinite(Number(progress)) ? Number(progress) : 1, 0, 1);
  const a = clamp(Number.isFinite(Number(alpha)) ? Number(alpha) : 1, 0, 1);
  if (prog <= 0.001 || a <= 0.001) return;

  const normPts = [];
  for (const pt of pts) {
    if (Array.isArray(pt) && pt.length >= 2) {
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) normPts.push({ x, y });
    } else if (pt && typeof pt === 'object') {
      const x = Number(pt.x);
      const y = Number(pt.y);
      if (Number.isFinite(x) && Number.isFinite(y)) normPts.push({ x, y });
    }
  }
  if (normPts.length < 2) return;
  if (closed && normPts.length >= 3) {
    normPts.push({ x: normPts[0].x, y: normPts[0].y });
  }

  const rate = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : 12;
  const qt = stepFps(t, rate);
  const frameIdx = Math.round(qt * rate);
  const baseSeed = typeof seed === 'string'
    ? Math.floor(seededRandom(seed) * 1e6)
    : (Number.isFinite(Number(seed)) ? Number(seed) : 1);
  const lw = Math.max(0.8, Number.isFinite(Number(width)) ? Number(width) : 4);
  const jitterScale = Math.max(0, Number.isFinite(Number(amp)) ? Number(amp) : 1) * Math.max(0.55, lw * 0.28);
  const grainAmt = clamp(Number.isFinite(Number(grain)) ? Number(grain) : 0.75, 0, 2);

  // Compute cumulative arc length & clip polyline precisely to `progress`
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
    if (list.length === 2) {
      ctx.lineTo(list[1].x, list[1].y);
      return;
    }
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
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // Pass 1: Soft chalk dust under-glow
  g.strokeStyle = rgbStr(color, 0.22 * a);
  g.lineWidth = lw * 1.38;
  traceSmooth(g, jitteredPrimary);
  g.stroke();

  // Pass 2: Main chalk body stroke
  g.strokeStyle = rgbStr(color, 0.84 * a);
  g.lineWidth = lw * 0.92;
  traceSmooth(g, jitteredPrimary);
  g.stroke();

  // Pass 3: Offset dry-bristle texture highlight
  g.strokeStyle = rgbStr(color, 0.48 * a);
  g.lineWidth = Math.max(0.7, lw * 0.44);
  traceSmooth(g, jitteredBristle);
  g.stroke();

  // Pass 4: Deterministic 12fps chalk grain specks along active arc length
  if (grainAmt > 0.01) {
    const speckCount = Math.min(140, Math.max(8, Math.round((targetLen / Math.max(5, lw * 1.6)) * grainAmt)));
    for (let k = 0; k < speckCount; k += 1) {
      const hPos = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 1);
      const hOff = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 7) * 2 - 1;
      const hRad = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 13);
      const hAlp = seededRandom(baseSeed * 997 + frameIdx * 131 + k * 29 + 19);
      const dist = hPos * targetLen;
      // Locate segment containing `dist`
      let segIdx = 0;
      for (let i = 1; i < cumLen.length; i += 1) {
        if (cumLen[i] >= dist) {
          segIdx = i - 1;
          break;
        }
      }
      const p0 = normPts[segIdx];
      const p1 = normPts[Math.min(normPts.length - 1, segIdx + 1)];
      const segLen = Math.max(1e-6, cumLen[segIdx + 1] - cumLen[segIdx]);
      const frac = clamp((dist - cumLen[segIdx]) / segLen, 0, 1);
      const sx = lerp(p0.x, p1.x, frac);
      const sy = lerp(p0.y, p1.y, frac);
      const tx = (p1.x - p0.x) / segLen;
      const ty = (p1.y - p0.y) / segLen;
      const nx = -ty;
      const ny = tx;
      const spread = hOff * lw * 0.72;
      const px = sx + nx * spread;
      const py = sy + ny * spread;
      const r = Math.max(0.55, (0.28 + hRad * 0.55) * Math.min(lw * 0.45, 3.2));
      g.fillStyle = rgbStr(color, (0.16 + hAlp * 0.46) * a);
      g.beginPath();
      g.arc(px, py, r, 0, TAU);
      g.fill();
    }
  }

  g.restore();
}

export const CINEMA_LOOK = Object.freeze({
  worlds: CINEMA_WORLDS,
  worldNames: CINEMA_WORLD_NAMES,
  worldDefaults: CINEMA_WORLD_DEFAULTS,
  getWorld,
  resolveCinemaConfig,
  resolveSceneCinemaConfig,
  parseCinemaMarkup,
  applyHalation,
  applyFilmGrainAndVignette,
  drawCinemaBackdrop,
  drawStarfield,
  drawComet,
  drawLightShafts,
  drawBokeh,
  drawCinemaSubtitles,
  drawYearOdometerHud,
  drawChapterTagCinema,
  drawCinemaMonitorHud,
  drawTitleCard,
  createRoomPlate,
  drawRoomPlate,
  drawBrassRing,
  drawHotCurve,
  drawLoupe,
  drawCutaway,
  drawSilhouetteFigure,
  drawPaperTexture,
  createLogCamera,
  drawChalkStroke,
});
