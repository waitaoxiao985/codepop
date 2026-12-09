// Ultra-lively deterministic motion-graphics scene library for CodePop (18 scene types)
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
} from './spring.mjs';
import { getTheme } from './themes.mjs';
import { resolveStyleConfig } from './styles.mjs';
import {
  escapeHtml,
  resolveAsset,
  getSafeFrame,
  tokenizeKineticText,
  isHighlightToken,
  stripEmphasis,
  alphaColor,
  SVG_ICONS,
  renderIcon,
  renderSvgIconPaths,
  renderSparkleStar,
  renderTopHeader,
  renderCardFrame,
} from './scene-kit.mjs';
import {
  renderComparisonTable,
  renderLeaderboardRace,
  renderChapterCover,
} from './scenes-data.mjs';
import {
  renderFileTreeTour,
  renderCodeSpotlight,
  renderDeviceMockup,
} from './scenes-dev.mjs';

export { escapeHtml, resolveAsset, getSafeFrame, tokenizeKineticText };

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
  'comparison-table',
  'file-tree-tour',
  'device-mockup',
  'code-spotlight',
  'leaderboard-race',
  'chapter-cover',
];

const VALID_LAYOUTS = ['center', 'split-left', 'split-right', 'editorial'];

// ---------------------------------------------------------------------------
// Shared Style & Layout Primitives (local to scenes.mjs)
// ---------------------------------------------------------------------------
function getEffectiveLayout(layout, safe) {
  if (safe && safe.isPortrait) return 'center';
  return VALID_LAYOUTS.includes(layout) ? layout : 'center';
}

function contrastInk(hex, darkInk = '#090B12', lightInk = '#FFFFFF') {
  if (typeof hex !== 'string') return lightInk;
  const clean = hex.trim().replace(/^#/, '');
  let r = 0;
  let g = 0;
  let b = 0;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length === 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  } else {
    return darkInk;
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return darkInk;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.45 ? darkInk : lightInk;
}

function styleRadius(sc, u, scale = 1) {
  return Math.max(0, Math.round(sc.spec.radius * scale * u));
}

function styleBadgeRadius(sc, u) {
  return sc.spec.badgeRadius >= 999 ? 999 : Math.max(2, Math.round(sc.spec.badgeRadius * u));
}

function styleBorderWidth(sc, u, scale = 1) {
  return Math.max(1, Number((sc.spec.borderWidth * scale * u).toFixed(2)));
}

function styleBlurCss(sc, u) {
  if (!sc.spec.blurPx) return '';
  const px = Math.round(sc.spec.blurPx * u);
  return `backdrop-filter:blur(${px}px);-webkit-backdrop-filter:blur(${px}px);`;
}

function getStyleShadowCss(sc, theme, u, accentCol, { strong = false, darkSurface = false } = {}) {
  const col = accentCol || theme.accent;
  if (sc.style === 'neo-brutal') {
    const off = Math.round(sc.spec.hardShadowOffset * (strong ? 1.15 : 1) * u);
    const shCol = theme.isLight
      ? darkSurface
        ? col
        : sc.palette.shadowColor
      : col || sc.palette.shadowColor;
    return `${off}px ${off}px 0 ${shCol}`;
  }
  if (sc.style === 'swiss-editorial') {
    return 'none';
  }
  if (sc.style === 'retro-crt') {
    const crtCol = theme.isLight ? col : accentCol || theme.accent2 || theme.accent;
    return theme.isLight
      ? `0 ${Math.round(4 * u)}px 0 ${alphaColor(theme.text, 0.16)}`
      : `0 0 ${Math.round((strong ? 28 : 18) * u)}px ${alphaColor(crtCol, 0.24)}, inset 0 0 ${Math.round(14 * u)}px ${alphaColor(crtCol, 0.08)}`;
  }
  if (sc.style === 'keynote-aurora') {
    return sc.palette.cardShadow;
  }
  // kinetic-neon
  return `0 ${Math.round((strong ? 30 : 18) * u)}px ${Math.round((strong ? 72 : 42) * u)}px ${theme.shadow}, 0 0 ${Math.round((strong ? 36 : 22) * u)}px ${alphaColor(col, theme.isLight ? 0.14 : 0.26)}`;
}

function allowStickersForStyle(sc) {
  return sc.style === 'kinetic-neon' || sc.style === 'neo-brutal';
}

function allowSparklesForStyle(sc) {
  return Boolean(sc.spec.useGlow) && sc.style === 'kinetic-neon';
}

function renderCrtReticles(u, color) {
  const tickSize = Math.round(12 * u);
  const tickW = Math.max(2, Math.round(2.5 * u));
  const off = Math.round(5 * u);
  const base = `position:absolute;width:${tickSize}px;height:${tickSize}px;pointer-events:none;z-index:6;`;
  return `
    <span style="${base}top:${off}px;left:${off}px;border-top:${tickW}px solid ${color};border-left:${tickW}px solid ${color};"></span>
    <span style="${base}top:${off}px;right:${off}px;border-top:${tickW}px solid ${color};border-right:${tickW}px solid ${color};"></span>
    <span style="${base}bottom:${off}px;left:${off}px;border-bottom:${tickW}px solid ${color};border-left:${tickW}px solid ${color};"></span>
    <span style="${base}bottom:${off}px;right:${off}px;border-bottom:${tickW}px solid ${color};border-right:${tickW}px solid ${color};"></span>
  `;
}

function renderStyleTag(
  text,
  sc,
  theme,
  u,
  accentCol,
  { icon = '', iconSize = 18, fontSize = 21, padX = 18, padY = 8, solid = false, extraStyle = '' } = {}
) {
  const col = accentCol || theme.accent;
  const br = styleBadgeRadius(sc, u);
  const bw = styleBorderWidth(sc, u, sc.style === 'neo-brutal' ? 0.85 : 1);
  const label = String(text ?? '');
  const iconHtml = icon ? renderIcon(icon, solid ? contrastInk(col) : col, Math.round(iconSize * u)) : '';

  if (sc.style === 'swiss-editorial') {
    const bg = solid ? col : sc.palette.badgeBg;
    const fg = solid ? contrastInk(col) : theme.isLight ? col : theme.text;
    const bdr = solid ? col : alphaColor(col, 0.48);
    return `
      <span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(padY * u)}px ${Math.round(padX * u)}px;border-radius:${br}px;background:${bg};border:${Math.max(1, Math.round(bw))}px solid ${bdr};color:${fg};font-family:${sc.spec.fontMono};font-size:${Math.round(fontSize * u)}px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;${extraStyle}">
        ${iconHtml}
        <span>${escapeHtml(label)}</span>
      </span>
    `;
  }

  if (sc.style === 'neo-brutal') {
    const bg = solid ? col : sc.palette.surfaceStrong;
    const fg = solid ? contrastInk(col) : sc.palette.ink;
    const sh = Math.round(3.5 * u);
    const shCol = theme.isLight ? sc.palette.shadowColor : col;
    return `
      <span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(padY * u)}px ${Math.round(padX * u)}px;border-radius:${br}px;background:${bg};border:${bw}px solid ${sc.palette.border};color:${fg};font-family:${sc.spec.fontDisplay};font-size:${Math.round(fontSize * u)}px;font-weight:900;letter-spacing:0.03em;box-shadow:${sh}px ${sh}px 0 ${shCol};${extraStyle}">
        ${icon ? renderIcon(icon, fg, Math.round(iconSize * u)) : ''}
        <span>${escapeHtml(label)}</span>
      </span>
    `;
  }

  if (sc.style === 'retro-crt') {
    const crtCol = theme.isLight ? col : accentCol || theme.accent2 || theme.accent;
    const bg = solid ? crtCol : sc.palette.badgeBg;
    const fg = solid ? contrastInk(crtCol) : theme.isLight ? '#111827' : crtCol;
    const glow = theme.isLight ? 'none' : `0 0 ${Math.round(12 * u)}px ${alphaColor(crtCol, 0.28)}`;
    return `
      <span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(padY * u)}px ${Math.round(padX * u)}px;border-radius:${br}px;background:${bg};border:${bw}px solid ${alphaColor(crtCol, 0.72)};color:${fg};font-family:${sc.spec.fontMono};font-size:${Math.round(fontSize * u)}px;font-weight:800;letter-spacing:0.04em;box-shadow:${glow};${extraStyle}">
        ${icon ? renderIcon(icon, fg, Math.round(iconSize * u)) : ''}
        <span>[${escapeHtml(label)}]</span>
      </span>
    `;
  }

  if (sc.style === 'keynote-aurora') {
    const bg = solid ? col : sc.palette.badgeBg;
    const fg = solid ? contrastInk(col) : theme.text;
    return `
      <span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(padY * u)}px ${Math.round(padX * u)}px;border-radius:999px;background:${bg};border:1px solid ${solid ? alphaColor(col, 0.4) : sc.palette.border};${styleBlurCss(sc, u)}color:${fg};font-family:${sc.spec.fontDisplay};font-size:${Math.round(fontSize * u)}px;font-weight:700;${extraStyle}">
        ${iconHtml}
        <span>${escapeHtml(label)}</span>
      </span>
    `;
  }

  // kinetic-neon
  const bg = solid ? `linear-gradient(135deg, ${col}, ${theme.accent2})` : alphaColor(col, 0.2);
  const fg = solid ? contrastInk(col) : theme.text;
  const glow = solid
    ? `0 ${Math.round(10 * u)}px ${Math.round(28 * u)}px ${alphaColor(col, 0.42)}`
    : `0 ${Math.round(8 * u)}px ${Math.round(22 * u)}px ${theme.shadow}`;
  return `
    <span style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(padY * u)}px ${Math.round(padX * u)}px;border-radius:999px;background:${bg};border:${solid ? 'none' : `1.5px solid ${alphaColor(col, 0.78)}`};color:${fg};font-family:${sc.spec.fontDisplay};font-size:${Math.round(fontSize * u)}px;font-weight:800;box-shadow:${glow};${extraStyle}">
      ${icon ? renderIcon(icon, fg, Math.round(iconSize * u)) : ''}
      <span>${escapeHtml(label)}</span>
    </span>
  `;
}

function renderWindowChrome({ title, rightHtml = '', sc, theme, u, accentCol, lt = 0, darkSurface = true }) {
  const accent = accentCol || theme.accent;
  const fgTitle = darkSurface ? 'rgba(248,250,252,0.82)' : theme.text;
  const mutedFg = darkSurface ? 'rgba(248,250,252,0.58)' : theme.muted;
  const borderBottom = darkSurface
    ? '1px solid rgba(255,255,255,0.1)'
    : `${styleBorderWidth(sc, u, 0.7)}px solid ${sc.palette.border}`;

  if (sc.style === 'swiss-editorial') {
    const bg = darkSurface ? 'rgba(255,255,255,0.03)' : sc.palette.surfaceAlt;
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(12 * u)}px;padding:${Math.round(14 * u)}px ${Math.round(22 * u)}px;background:${bg};border-bottom:${borderBottom};">
        <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;min-width:0;">
          <span style="width:${Math.round(10 * u)}px;height:${Math.round(10 * u)}px;background:${accent};flex-shrink:0;"></span>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${fgTitle};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(title)}</span>
        </div>
        ${rightHtml}
      </div>
    `;
  }

  if (sc.style === 'neo-brutal') {
    const bg = darkSurface ? 'rgba(255,255,255,0.05)' : sc.palette.surfaceAlt;
    const bdr = darkSurface && theme.isLight ? accent : sc.palette.border;
    const sw = styleBorderWidth(sc, u);
    const chips = [theme.danger, theme.accent2, theme.success]
      .map(
        (c) =>
          `<span style="width:${Math.round(14 * u)}px;height:${Math.round(14 * u)}px;border-radius:3px;background:${c};border:1.5px solid ${darkSurface ? '#090B12' : sc.palette.border};"></span>`
      )
      .join('');
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(12 * u)}px;padding:${Math.round(14 * u)}px ${Math.round(22 * u)}px;background:${bg};border-bottom:${sw}px solid ${bdr};">
        <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;">
          ${chips}
          <span style="margin-left:${Math.round(6 * u)}px;font-family:${sc.spec.fontDisplay};font-size:${Math.round(21 * u)}px;font-weight:900;color:${fgTitle};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(title)}</span>
        </div>
        ${rightHtml}
      </div>
    `;
  }

  if (sc.style === 'retro-crt') {
    const crtCol = theme.isLight && !darkSurface ? accent : theme.accent2 || accent;
    const blink = Math.floor(lt * 3.2) % 2 === 0 ? 1 : 0.3;
    const bg = darkSurface ? 'rgba(255,255,255,0.03)' : sc.palette.surfaceAlt;
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(12 * u)}px;padding:${Math.round(14 * u)}px ${Math.round(22 * u)}px;background:${bg};border-bottom:1.5px solid ${alphaColor(crtCol, 0.45)};">
        <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;min-width:0;">
          <span style="width:${Math.round(9 * u)}px;height:${Math.round(16 * u)}px;background:${crtCol};opacity:${blink.toFixed(2)};flex-shrink:0;"></span>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:800;color:${darkSurface ? crtCol : fgTitle};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">[ ${escapeHtml(title)} ]</span>
        </div>
        ${rightHtml}
      </div>
    `;
  }

  if (sc.style === 'keynote-aurora') {
    const bg = darkSurface ? 'rgba(255,255,255,0.04)' : sc.palette.surfaceAlt;
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(12 * u)}px;padding:${Math.round(15 * u)}px ${Math.round(22 * u)}px;background:${bg};border-bottom:${borderBottom};">
        <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;">
          ${['rgba(255,95,86,0.72)', 'rgba(255,189,46,0.72)', 'rgba(39,201,63,0.72)']
            .map((c) => `<span style="width:${Math.round(12 * u)}px;height:${Math.round(12 * u)}px;border-radius:50%;background:${c};"></span>`)
            .join('')}
        </div>
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(20 * u)}px;font-weight:600;color:${mutedFg};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(title)}</div>
        ${rightHtml || `<span style="width:${Math.round(44 * u)}px;"></span>`}
      </div>
    `;
  }

  // kinetic-neon
  const dots = ['#FF5F56', '#FFBD2E', '#27C93F']
    .map((c, idx) => {
      const dp = popScale(lt, 0.04 + idx * 0.05);
      return `<span style="width:${Math.round(14 * u)}px;height:${Math.round(14 * u)}px;border-radius:50%;background:${c};box-shadow:0 0 10px ${alphaColor(c, 0.55)};transform:scale(${dp.toFixed(3)});"></span>`;
    })
    .join('');
  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(12 * u)}px;padding:${Math.round(16 * u)}px ${Math.round(22 * u)}px;background:${darkSurface ? 'rgba(255,255,255,0.045)' : alphaColor(theme.bgAlt, 0.72)};border-bottom:${borderBottom};">
      <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;">${dots}</div>
      <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(20 * u)}px;font-weight:700;color:${fgTitle};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(title)}</div>
      ${rightHtml}
    </div>
  `;
}

function renderDarkWindow({
  innerHtml,
  sc,
  theme,
  u,
  accentCol,
  transform = 'none',
  opacity = '1',
  styleAttr = '',
}) {
  const accent = accentCol || theme.accent;
  const r = styleRadius(sc, u);
  const bw = styleBorderWidth(sc, u);
  const bdr =
    sc.style === 'neo-brutal'
      ? theme.isLight
        ? sc.palette.border
        : accent
      : sc.style === 'swiss-editorial'
        ? alphaColor(accent, 0.42)
        : sc.style === 'retro-crt'
          ? alphaColor(accent, 0.65)
          : sc.style === 'keynote-aurora'
            ? sc.palette.border
            : alphaColor(accent, 0.55);
  const shadow = getStyleShadowCss(sc, theme, u, accent, { strong: true, darkSurface: true });
  const reticles = sc.style === 'retro-crt' ? renderCrtReticles(u, theme.isLight ? accent : theme.accent2 || accent) : '';

  return `
    <div style="position:relative;border-radius:${r}px;background:${sc.palette.codeBg};border:${bw}px solid ${bdr};box-shadow:${shadow};overflow:hidden;transform:${transform};opacity:${opacity};${styleAttr}">
      ${reticles}
      ${innerHtml}
    </div>
  `;
}

function renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent, sc }) {
  const u = safe.u;
  const headerHtml = renderTopHeader({
    badge,
    title,
    sub,
    lt,
    beat,
    theme,
    safe,
    accent,
    align: 'left',
    styleConfig: sc,
  });
  if (!headerHtml) return '';
  if (sc.style === 'swiss-editorial') {
    return headerHtml;
  }
  const ruleP = spring(lt, { stiffness: 220, damping: 24, delay: 0.12 });
  const ruleH = sc.style === 'neo-brutal' ? Math.max(3, Math.round(3.5 * u)) : Math.max(1, Math.round(2 * u));
  return `
    <div style="width:100%;display:flex;flex-direction:column;margin-bottom:${Math.round(16 * u)}px;">
      ${headerHtml.replace(/margin-bottom:[^;"]+;?/i, `margin-bottom:${Math.round(10 * u)}px;`)}
      <div style="width:100%;height:${ruleH}px;background:${sc.palette.ruleColor};position:relative;transform-origin:left center;transform:scaleX(${clamp(ruleP, 0, 1).toFixed(3)});">
        <span style="position:absolute;left:0;top:0;width:${Math.round(92 * u)}px;height:${Math.round(ruleH * 1.8)}px;background:${accent || theme.accent};transform:translateY(-22%);"></span>
      </div>
    </div>
  `;
}

function renderSplitContainer({
  className,
  safe,
  layout,
  u,
  textHtml,
  visualHtml,
  textRatio = 0.4,
  gap = 34,
  alignItems = 'center',
}) {
  const pct = Math.round(textRatio * 100);
  const textCol = `<div style="flex:0 0 ${pct}%;min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:${Math.round(16 * u)}px;">${textHtml}</div>`;
  const visualCol = `<div style="flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:center;align-items:stretch;">${visualHtml}</div>`;
  const children = layout === 'split-right' ? `${visualCol}${textCol}` : `${textCol}${visualCol}`;

  return `
    <div class="cp-scene cp-scene-${className}" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:row;align-items:${alignItems};justify-content:space-between;gap:${Math.round(gap * u)}px;perspective:1300px;">
      ${children}
    </div>
  `;
}

function renderEditorialContainer({
  className,
  safe,
  u,
  mastheadHtml,
  leftHtml,
  rightHtml,
  gridTemplate = '1.35fr 0.85fr',
  gap = 24,
}) {
  return `
    <div class="cp-scene cp-scene-${className}" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:flex-start;perspective:1300px;">
      ${mastheadHtml}
      <div style="flex:1;min-height:0;width:100%;display:grid;grid-template-columns:${gridTemplate};gap:${Math.round(gap * u)}px;align-items:stretch;">
        <div style="min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;">${leftHtml}</div>
        <div style="min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;">${rightHtml}</div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 1. HOOK-BURST: Kinetic headline pop + style-aware burst backdrop + hero card
// ---------------------------------------------------------------------------
function renderHookBurst(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const showStickers = allowStickersForStyle(sc);
  const useGlow = Boolean(sc.spec.useGlow);

  // Style-distinct SVG backdrop motif
  let backdropSvg = '';
  if (sc.style === 'kinetic-neon') {
    const rayRot = (lt * 12) % 360;
    const rings = [0, 0.35, 0.72].map((phase, idx) => {
      const cycle = (lt * 0.72 + phase) % 1;
      const r = lerp(120 * u, (safe.isPortrait ? 560 : 640) * u, easeOutCubic(cycle));
      const opacity = (1 - cycle) * (idx === 0 ? 0.52 : 0.34) * (0.78 + beat * 0.35);
      const col = idx % 2 === 0 ? primaryAccent : theme.accent2;
      return `<circle cx="50%" cy="46%" r="${r.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${(4.5 - cycle * 3).toFixed(2)}" opacity="${opacity.toFixed(3)}" />`;
    });
    const rays = Array.from({ length: 12 }, (_, i) => {
      return `<rect x="49.7%" y="6%" width="0.6%" height="40%" fill="${alphaColor(primaryAccent, 0.11)}" transform="rotate(${i * 30} 500 500)"/>`;
    }).join('');
    backdropSvg = `
      <svg viewBox="0 0 1000 1000" style="position:absolute;inset:-14%;width:128%;height:128%;pointer-events:none;overflow:visible;z-index:0;">
        <g style="transform-origin:500px 500px;transform:rotate(${rayRot.toFixed(2)}deg);">${rays}</g>
        ${rings.join('')}
      </svg>
    `;
  } else if (sc.style === 'neo-brutal') {
    const spin = (lt * 8) % 360;
    backdropSvg = `
      <svg viewBox="0 0 1000 1000" style="position:absolute;inset:-10%;width:120%;height:120%;pointer-events:none;overflow:visible;z-index:0;">
        <circle cx="500" cy="500" r="360" fill="none" stroke="${alphaColor(sc.palette.border, 0.12)}" stroke-width="5" stroke-dasharray="28 18" style="transform-origin:500px 500px;transform:rotate(${spin.toFixed(1)}deg);"/>
        <circle cx="500" cy="500" r="245" fill="none" stroke="${alphaColor(primaryAccent, 0.2)}" stroke-width="4"/>
      </svg>
    `;
  } else if (sc.style === 'retro-crt') {
    const scanP = (lt * 0.45) % 1;
    backdropSvg = `
      <svg viewBox="0 0 1000 1000" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:0;">
        <rect x="30" y="30" width="940" height="940" fill="none" stroke="${alphaColor(primaryAccent, 0.22)}" stroke-width="2" stroke-dasharray="14 10"/>
        <line x1="0" y1="${(scanP * 1000).toFixed(0)}" x2="1000" y2="${(scanP * 1000).toFixed(0)}" stroke="${alphaColor(theme.accent2, 0.25)}" stroke-width="3"/>
      </svg>
    `;
  } else if (sc.style === 'swiss-editorial') {
    backdropSvg = `
      <svg viewBox="0 0 1000 1000" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:0;">
        <line x1="0" y1="500" x2="1000" y2="500" stroke="${sc.palette.ruleColor}" stroke-width="1" stroke-dasharray="6 10"/>
        <line x1="500" y1="0" x2="500" y2="1000" stroke="${sc.palette.ruleColor}" stroke-width="1" stroke-dasharray="6 10"/>
      </svg>
    `;
  } else {
    // keynote-aurora: whisper-soft luminous orb
    backdropSvg = `
      <div style="position:absolute;left:50%;top:46%;width:${Math.round(760 * u)}px;height:${Math.round(460 * u)}px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(ellipse, ${alphaColor(primaryAccent, 0.16)}, ${alphaColor(theme.accent2, 0.08)} 48%, transparent 74%);pointer-events:none;z-index:0;"></div>
    `;
  }

  // Kinetic headline word/chunk pop-in
  const tokens = tokenizeKineticText(headline);
  const baseFont = safe.isPortrait
    ? imageUrl
      ? 66 * u
      : tokens.length > 10
        ? 70 * u
        : 82 * u
    : isSplit
      ? (safe.isSquare ? 46 : 56) * u
      : isEditorial
        ? (safe.isSquare ? 54 : 66) * u
        : imageUrl
          ? 62 * u
          : 76 * u;

  let wordIdx = 0;
  const wordsHtml = tokens
    .map((tok) => {
      if (tok.lineBreak) return '<div style="flex-basis:100%;height:0;"></div>';
      const idx = wordIdx;
      wordIdx += 1;
      const delay = 0.08 + idx * 0.07;
      const scPop = popScale(lt, delay);
      const rotBase =
        sc.style === 'swiss-editorial' || sc.style === 'keynote-aurora'
          ? 0
          : (idx % 2 === 0 ? -2.4 : 2.4) * (1 - clamp((lt - delay) * 2.5));
      const floatY =
        sc.style === 'swiss-editorial'
          ? lerp(14 * u, 0, clamp(scPop))
          : floatWave(lt, (sc.style === 'keynote-aurora' ? 1.8 : 3.6) * u, 1.15, idx * 0.65);
      const isHi = isHighlightToken(tok.text);
      const cleanWord = stripEmphasis(tok.text);

      let hiStyle = `color:${theme.text};`;
      if (isHi) {
        if (sc.style === 'neo-brutal') {
          const sh = Math.round(4 * u);
          hiStyle = `background:${primaryAccent};color:${contrastInk(primaryAccent)};padding:${Math.round(3 * u)}px ${Math.round(16 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border};box-shadow:${sh}px ${sh}px 0 ${sc.palette.shadowColor};`;
        } else if (sc.style === 'swiss-editorial') {
          hiStyle = `background:${alphaColor(primaryAccent, theme.isLight ? 0.12 : 0.22)};color:${theme.isLight ? primaryAccent : theme.text};padding:${Math.round(2 * u)}px ${Math.round(12 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;border-bottom:${Math.round(4 * u)}px solid ${primaryAccent};`;
        } else if (sc.style === 'retro-crt') {
          const crtCol = theme.isLight ? primaryAccent : theme.accent2 || primaryAccent;
          hiStyle = `background:${alphaColor(crtCol, 0.18)};color:${theme.isLight ? '#111827' : crtCol};padding:${Math.round(3 * u)}px ${Math.round(14 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;border:1.5px solid ${crtCol};font-family:${sc.spec.fontMono};box-shadow:${theme.isLight ? 'none' : `0 0 16px ${alphaColor(crtCol, 0.3)}`};`;
        } else if (sc.style === 'keynote-aurora') {
          hiStyle = `background:linear-gradient(135deg, ${primaryAccent}, ${theme.accent2});-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:${primaryAccent};`;
        } else {
          hiStyle = `background:linear-gradient(135deg, ${primaryAccent}, ${theme.accent2});color:${contrastInk(primaryAccent)};padding:${Math.round(4 * u)}px ${Math.round(18 * u)}px;border-radius:${Math.round(18 * u)}px;box-shadow:0 10px 30px ${alphaColor(primaryAccent, 0.42)};`;
        }
      } else if (useGlow) {
        hiStyle = `color:${theme.text};text-shadow:0 10px 28px ${theme.shadow};`;
      } else if (sc.style === 'neo-brutal') {
        const sh = Math.round(3 * u);
        hiStyle = `color:${theme.text};text-shadow:${sh}px ${sh}px 0 ${sc.palette.shadowColor};`;
      }

      const beatPop = isHi ? 1 + beat * 0.05 : 1;
      return `<span style="display:inline-block;font-family:${sc.spec.fontDisplay};${hiStyle}transform:translate3d(0,${floatY.toFixed(1)}px,0) scale(${(scPop * beatPop).toFixed(3)}) rotate(${rotBase.toFixed(2)}deg);opacity:${clamp(scPop * 1.5).toFixed(3)};will-change:transform;">${escapeHtml(cleanWord)}</span>`;
    })
    .join('');

  // Style-aware badge
  const pillP = popScale(lt, 0.01);
  const pillWig = allowStickersForStyle(sc) ? wiggle(lt, isDanger ? 3.8 : 2.0, isDanger ? 7.0 : 3.8) : 0;
  const badgeHtml = badge
    ? `<div style="display:inline-block;transform:scale(${(pillP * (1 + beat * 0.05)).toFixed(3)}) rotate(${pillWig.toFixed(2)}deg);opacity:${clamp(pillP * 1.5).toFixed(3)};">
        ${renderStyleTag(badge, sc, theme, u, primaryAccent, {
          icon: isDanger ? 'alarm' : 'bolt',
          iconSize: 24,
          fontSize: isSplit ? 22 : 25,
          padX: 24,
          padY: 11,
          solid: sc.style === 'kinetic-neon' || sc.style === 'neo-brutal',
        })}
      </div>`
    : '';

  // Style-aware accent rule / swoosh under headline
  const swooshP = easeOutCubic(remap(lt, 0.22, 0.82));
  let ruleHtml = '';
  if (sc.style === 'kinetic-neon') {
    ruleHtml = `
      <svg width="${Math.round((isSplit ? 280 : 380) * u)}" height="${Math.round(24 * u)}" viewBox="0 0 420 28" style="overflow:visible;margin-top:${Math.round(-8 * u)}px;">
        <path d="M 10 20 Q 190 2 410 15" fill="none" stroke="url(#hb-grad)" stroke-width="8" stroke-linecap="round" stroke-dasharray="420" stroke-dashoffset="${(420 * (1 - swooshP)).toFixed(1)}" />
        <defs><linearGradient id="hb-grad" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="${primaryAccent}"/><stop offset="55%" stop-color="${theme.accent2}"/><stop offset="100%" stop-color="${theme.accent3}"/></linearGradient></defs>
      </svg>
    `;
  } else if (sc.style === 'neo-brutal') {
    ruleHtml = `<div style="width:${Math.round((isSplit ? 220 : 300) * u)}px;height:${Math.round(8 * u)}px;background:${primaryAccent};border:${Math.round(2 * u)}px solid ${sc.palette.border};box-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};transform-origin:left center;transform:scaleX(${swooshP.toFixed(3)});"></div>`;
  } else if (sc.style === 'retro-crt') {
    ruleHtml = `<div style="width:${Math.round((isSplit ? 240 : 340) * u)}px;height:${Math.round(3 * u)}px;border-top:3px dashed ${primaryAccent};transform-origin:left center;transform:scaleX(${swooshP.toFixed(3)});"></div>`;
  } else {
    ruleHtml = `<div style="width:${Math.round((isSplit ? 220 : 320) * u)}px;height:${Math.round(2 * u)}px;background:${sc.palette.ruleColor};position:relative;transform-origin:${effLayout === 'center' && sc.spec.headerAlignDefault === 'center' ? 'center' : 'left'} center;transform:scaleX(${swooshP.toFixed(3)});"><span style="position:absolute;left:0;top:0;width:38%;height:${Math.round(3 * u)}px;background:${primaryAccent};"></span></div>`;
  }

  // Subtitle wrapped in renderCardFrame
  const subP = spring(lt, { stiffness: 210, damping: 17, delay: 0.34 });
  const subBob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 2.6 * u, 0.85, 2.2);
  const subHtml = sub
    ? renderCardFrame({
        styleConfig: sc,
        theme,
        safe,
        accent: primaryAccent,
        padding: `${Math.round(14 * u)}px ${Math.round(24 * u)}px`,
        radiusScale: 0.85,
        styleAttr: `max-width:96%;transform:translate3d(0,${(lerp(24 * u, 0, subP) + subBob).toFixed(1)}px,0) scale(${lerp(0.94, 1, subP).toFixed(3)});opacity:${clamp(subP * 1.4).toFixed(3)};`,
        innerHtml: `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 28 : isSplit ? 24 : 26) * u)}px;font-weight:700;color:${theme.text};line-height:1.38;">${escapeHtml(sub)}</div>`,
      })
    : '';

  // Optional Hero Image Card wrapped cleanly with styleConfig
  let heroImgHtml = '';
  if (imageUrl) {
    const imgP = spring(lt, { stiffness: 220, damping: 16, delay: 0.24 });
    const kb = lerp(1.02, 1.1, clamp(lt / Math.max(duration, 0.5)));
    const imgBob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 6 * u, 0.95, 1.1);
    const tilt = allowStickersForStyle(sc) ? floatWave(lt, 1.6, 0.65, 0.3) : 0;
    const crop = props.crop || 'full';
    const imgStyle =
      crop === 'left'
        ? `position:absolute;top:0;left:0;width:200%;height:100%;max-width:none;object-fit:cover;object-position:left center;transform:scale(${kb.toFixed(4)});transform-origin:25% 50%;`
        : crop === 'right'
          ? `position:absolute;top:0;left:-100%;width:200%;height:100%;max-width:none;object-fit:cover;object-position:right center;transform:scale(${kb.toFixed(4)});transform-origin:75% 50%;`
          : `position:relative;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});`;

    const wCss = safe.isPortrait ? '92%' : isSplit || isEditorial ? '100%' : '46%';
    const hPx = Math.round((safe.isPortrait ? 420 : isEditorial ? 360 : 440) * u);
    heroImgHtml = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: primaryAccent,
      padding: 0,
      styleAttr: `width:${wCss};height:${hPx}px;overflow:hidden;background:${sc.palette.codeBg};flex-shrink:0;transform:translate3d(0,${(lerp(42 * u, 0, imgP) + imgBob).toFixed(1)}px,0) scale(${lerp(0.88, 1, imgP).toFixed(3)}) rotate(${tilt.toFixed(2)}deg);opacity:${clamp(imgP * 1.4).toFixed(3)};`,
      innerHtml: `
        <img src="${escapeHtml(imageUrl)}" alt="" style="${imgStyle}" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, transparent 60%, ${alphaColor(theme.bg, 0.4)} 100%);pointer-events:none;"></div>
      `,
    });
  }

  // Stickers: corner floating stickers ONLY for kinetic-neon / neo-brutal in center mode;
  // for swiss-editorial / retro-crt / keynote-aurora (or inside split/editorial side rail), crisp inline chips!
  const chipList = stickers.slice(0, 6).map((item, i) => {
    const label = typeof item === 'object' ? item.label || item.text || item.icon : String(item);
    const col = i % 3 === 0 ? primaryAccent : i % 3 === 1 ? theme.accent2 : theme.accent3;
    return { label: String(label ?? ''), col, i };
  });

  const inlineChipsHtml = chipList.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;justify-content:${isSplit || isEditorial || sc.spec.headerAlignDefault === 'left' ? 'flex-start' : 'center'};">
        ${chipList
          .slice(0, 4)
          .map(({ label, col, i }) => {
            const p = popScale(lt, 0.24 + i * 0.08);
            const isIconKey = Boolean(SVG_ICONS[label.toLowerCase()]);
            return `<div style="transform:scale(${p.toFixed(3)});opacity:${clamp(p * 1.4).toFixed(3)};">
              ${renderStyleTag(isIconKey ? label.toUpperCase() : label, sc, theme, u, col, {
                icon: isIconKey ? label.toLowerCase() : '',
                fontSize: 20,
                padX: 16,
                padY: 8,
              })}
            </div>`;
          })
          .join('')}
      </div>`
    : '';

  const floatingPositions = safe.isPortrait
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

  const floatingStickersHtml =
    showStickers && !isSplit && !isEditorial
      ? chipList
          .map(({ label, col, i }) => {
            const pos = floatingPositions[i % floatingPositions.length];
            const p = popScale(lt, 0.16 + i * 0.09);
            const bobY = floatWave(lt, 10 * u, 1.1 + i * 0.14, i * 1.4);
            const bobX = floatWave(lt, 4 * u, 0.75, i * 2.1);
            const rot = wiggle(lt, 8, 1.3 + i * 0.2, i * 0.9);
            const isShort = [...label].length <= 3;
            const iconKey = SVG_ICONS[label.toLowerCase()] ? label.toLowerCase() : '';
            const cardShadow =
              sc.style === 'neo-brutal'
                ? `${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${theme.isLight ? sc.palette.shadowColor : col}`
                : `0 12px 28px ${theme.shadow}, 0 0 22px ${alphaColor(col, 0.28)}`;
            const bdr =
              sc.style === 'neo-brutal'
                ? `${styleBorderWidth(sc, u)}px solid ${sc.palette.border}`
                : `2px solid ${alphaColor(col, 0.78)}`;
            return `
              <div style="position:absolute;left:${pos.x}%;top:${pos.y}%;transform:translate(-50%,-50%) translate3d(${bobX.toFixed(1)}px,${bobY.toFixed(1)}px,0) scale(${(p * (1 + beat * 0.06)).toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${clamp(p * 1.4).toFixed(3)};padding:${isShort ? Math.round(11 * u) : Math.round(9 * u)}px ${isShort ? Math.round(15 * u) : Math.round(19 * u)}px;border-radius:${isShort ? styleRadius(sc, u, 0.85) : styleBadgeRadius(sc, u)}px;background:${sc.palette.surfaceStrong};border:${bdr};color:${theme.text};font-family:${sc.spec.fontDisplay};font-size:${Math.round((isShort ? 32 : 22) * u)}px;font-weight:800;box-shadow:${cardShadow};white-space:nowrap;pointer-events:none;z-index:3;">
                ${iconKey ? renderIcon(iconKey, col, Math.round(28 * u)) : escapeHtml(label)}
              </div>
            `;
          })
          .join('')
      : '';

  const buildHighlightsPanel = () => {
    const shownChips = chipList.slice(0, 4);
    const gridCols = shownChips.length === 3 ? 3 : Math.min(Math.max(shownChips.length, 1), 2);
    return renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: primaryAccent,
      padding: `${Math.round(26 * u)}px`,
      styleAttr: `display:flex;flex-direction:column;justify-content:center;gap:${Math.round(18 * u)}px;z-index:2;`,
      innerHtml: `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;">
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;letter-spacing:0.1em;color:${sc.palette.kickerColor};text-transform:uppercase;">HIGHLIGHTS</span>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:700;color:${theme.muted};">${escapeHtml(sc.spec.label.toUpperCase())}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(${gridCols}, minmax(0, 1fr));gap:${Math.round(14 * u)}px;">
          ${shownChips
            .map(({ label, col, i }) => {
              const p = popScale(lt, 0.2 + i * 0.09);
              const isIconKey = Boolean(SVG_ICONS[label.toLowerCase()]);
              const isEmojiOnly = !isIconKey && [...label].length <= 3;
              return renderCardFrame({
                styleConfig: sc,
                theme,
                safe,
                accent: col,
                radiusScale: 0.75,
                padding: `${Math.round(18 * u)}px ${Math.round(14 * u)}px`,
                styleAttr: `display:flex;align-items:center;justify-content:center;text-align:center;background:${sc.palette.surfaceAlt};transform:scale(${p.toFixed(3)});opacity:${clamp(p * 1.4).toFixed(3)};`,
                innerHtml: `<span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isEmojiOnly ? 36 : isIconKey ? 22 : 24) * u)}px;font-weight:900;color:${theme.text};line-height:1.2;">${isIconKey ? renderIcon(label, col, Math.round(32 * u)) : escapeHtml(label)}</span>`,
              });
            })
            .join('')}
        </div>
      `,
    });
  };

  // Split-left / Split-right layout
  if (isSplit) {
    const leftText = `
      <div style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:${Math.round(20 * u)}px;width:100%;z-index:2;">
        ${badgeHtml}
        <div style="display:flex;flex-wrap:wrap;justify-content:flex-start;align-items:center;gap:${Math.round(10 * u)}px ${Math.round(12 * u)}px;font-size:${Math.round(baseFont)}px;font-weight:950;line-height:1.15;letter-spacing:-0.02em;max-width:100%;">
          ${wordsHtml}
        </div>
        ${ruleHtml}
        ${subHtml}
      </div>
    `;
    const visualPanel = heroImgHtml
      ? `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;align-items:stretch;width:100%;z-index:2;">${heroImgHtml}${inlineChipsHtml}</div>`
      : buildHighlightsPanel();

    return `
      <div class="cp-scene cp-scene-hook-burst" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;overflow:visible;">
        ${backdropSvg}
        <div style="position:relative;z-index:2;width:100%;height:100%;display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:${Math.round(36 * u)}px;">
          ${effLayout === 'split-right' ? `<div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;">${visualPanel}</div><div style="flex:0 0 ${safe.isSquare ? 45 : 44}%;min-width:0;">${leftText}</div>` : `<div style="flex:0 0 ${safe.isSquare ? 45 : 44}%;min-width:0;">${leftText}</div><div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;">${visualPanel}</div>`}
        </div>
      </div>
    `;
  }

  // Editorial layout: left-aligned big headline + rule at top, asymmetric grid below
  if (isEditorial) {
    const ruleP = spring(lt, { stiffness: 220, damping: 24, delay: 0.14 });
    const masthead = `
      <div style="width:100%;display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(14 * u)}px;margin-bottom:${Math.round(22 * u)}px;z-index:2;">
        ${badgeHtml}
        <div style="display:flex;flex-wrap:wrap;justify-content:flex-start;align-items:center;gap:${Math.round(10 * u)}px ${Math.round(14 * u)}px;font-size:${Math.round(baseFont)}px;font-weight:950;line-height:1.12;letter-spacing:-0.025em;max-width:100%;">
          ${wordsHtml}
        </div>
        <div style="width:100%;height:${sc.style === 'neo-brutal' ? 3 : 2}px;background:${sc.palette.ruleColor};position:relative;transform-origin:left center;transform:scaleX(${clamp(ruleP, 0, 1).toFixed(3)});">
          <span style="position:absolute;left:0;top:0;width:${Math.round(110 * u)}px;height:${Math.round(4 * u)}px;background:${primaryAccent};transform:translateY(-25%);"></span>
        </div>
      </div>
    `;
    const fallbackLeadCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: primaryAccent,
      padding: `${Math.round(22 * u)}px`,
      styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;`,
      innerHtml: `
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">EDITION // ${escapeHtml(theme.label.toUpperCase())}</div>
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(26 * u)}px;font-weight:800;color:${theme.text};line-height:1.3;">${escapeHtml(props.desc || sc.spec.label)}</div>
      `,
    });
    const edLeft = `
      <div style="display:flex;flex-direction:column;gap:${Math.round(18 * u)}px;align-items:flex-start;justify-content:center;">
        ${subHtml || fallbackLeadCard}
        ${heroImgHtml ? inlineChipsHtml : ''}
      </div>
    `;
    const edRight = heroImgHtml || buildHighlightsPanel();
    return `
      <div class="cp-scene cp-scene-hook-burst" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;overflow:visible;">
        ${backdropSvg}
        <div style="position:relative;z-index:2;width:100%;display:flex;flex-direction:column;">
          ${masthead}
          <div style="width:100%;display:grid;grid-template-columns:1.25fr 0.85fr;gap:${Math.round(24 * u)}px;align-items:center;">
            ${edLeft}
            ${edRight}
          </div>
        </div>
      </div>
    `;
  }

  // Center / Portrait layout
  const isLeftAlignedCenter = sc.spec.headerAlignDefault === 'left';
  const textAlignCss = imageUrl && !safe.isPortrait ? 'left' : isLeftAlignedCenter ? 'left' : 'center';
  const alignFlex = textAlignCss === 'left' ? 'flex-start' : 'center';
  const contentLayout =
    imageUrl && !safe.isPortrait
      ? 'flex-direction:row;align-items:center;justify-content:space-between;gap:48px;'
      : `flex-direction:column;align-items:${alignFlex};justify-content:center;gap:${Math.round(24 * u)}px;`;

  return `
    <div class="cp-scene cp-scene-hook-burst" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;align-items:center;justify-content:center;overflow:visible;">
      ${backdropSvg}
      ${floatingStickersHtml}
      <div style="position:relative;z-index:2;width:100%;height:100%;display:flex;${contentLayout}">
        <div style="display:flex;flex-direction:column;justify-content:center;align-items:${alignFlex};text-align:${textAlignCss};gap:${Math.round(22 * u)}px;flex:1;max-width:100%;">
          ${badgeHtml}
          <div style="display:flex;flex-wrap:wrap;justify-content:${alignFlex};align-items:center;gap:${Math.round(12 * u)}px ${Math.round(14 * u)}px;font-size:${Math.round(baseFont)}px;font-weight:950;line-height:1.18;letter-spacing:-0.02em;max-width:100%;">
            ${wordsHtml}
          </div>
          ${ruleHtml}
          ${subHtml}
          ${!showStickers ? inlineChipsHtml : ''}
        </div>
        ${heroImgHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 2. CHAT-CLASH: Style-aware chat window + elastic bubbles + lost context pills
// ---------------------------------------------------------------------------
function renderChatClash(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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
  const counterLabel = typeof counterRaw === 'object' ? counterRaw.label || 'CHAOS' : 'CHAOS';
  const counterTarget =
    typeof counterRaw === 'object' ? Number(counterRaw.value ?? 99) : Number(counterRaw) || 99;
  const counterSuffix = typeof counterRaw === 'object' ? counterRaw.suffix || '' : '';
  const counterVal = Math.round(
    lerp(0, counterTarget, easeOutCubic(clamp(lt / Math.max(duration * 0.72, 0.5))))
  );
  const counterJitter = allowStickersForStyle(sc) ? wiggle(lt, 3.4, 8.8) : 0;

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const winP = spring(lt, { stiffness: 220, damping: 16, delay: 0.04 });
  const swayY = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4.5 * u, 0.8, 0.5);
  const tiltY = sc.style === 'kinetic-neon' ? floatWave(lt, 2.0, 0.55, 0.2) : 0;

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
        const dotBounce = (d) => floatWave(lt * 2.5, 5 * u, 2.2, d * 1.1);
        return `
          <div style="display:flex;justify-content:${isRight ? 'flex-end' : 'flex-start'};width:100%;">
            <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(14 * u)}px ${Math.round(22 * u)}px;border-radius:${styleRadius(sc, u, 0.85)}px;background:${sc.palette.surfaceAlt};border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border};">
              ${[0, 1, 2]
                .map(
                  (d) =>
                    `<span style="width:${Math.round(10 * u)}px;height:${Math.round(10 * u)}px;border-radius:50%;background:${isRight ? theme.accent : theme.accent2};transform:translateY(${dotBounce(d).toFixed(1)}px);"></span>`
                )
                .join('')}
            </div>
          </div>
        `;
      }

      const dt = lt - delay;
      const squashEnv = Math.exp(-dt * 8.5);
      const scaleX = sc.style === 'swiss-editorial' ? p : p * (1 + Math.sin(dt * 24) * 0.1 * squashEnv);
      const scaleY = sc.style === 'swiss-editorial' ? p : p * (1 - Math.sin(dt * 24) * 0.08 * squashEnv);
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 2.8 * u, 1.05, idx * 1.2);
      const isDangerMsg = m.mood === 'angry' || m.mood === 'error' || m.mood === 'panic';
      const isConfused = m.mood === 'confused' || m.mood === 'amnesia';

      const msgAccent = isDangerMsg ? theme.danger : m.accent || theme.accent;
      let bubbleBg = sc.palette.surfaceStrong;
      let bubbleText = theme.text;
      let borderCol = isConfused ? theme.danger : sc.palette.border;
      let bubbleShadow = getStyleShadowCss(sc, theme, u, msgAccent);

      if (isRight || isDangerMsg) {
        if (sc.style === 'swiss-editorial') {
          bubbleBg = isDangerMsg ? alphaColor(theme.danger, 0.12) : sc.palette.surfaceAlt;
          bubbleText = theme.text;
          borderCol = msgAccent;
        } else if (sc.style === 'retro-crt') {
          bubbleBg = sc.palette.codeBg;
          bubbleText = theme.isLight ? '#F8FAFC' : isDangerMsg ? theme.danger : theme.accent2;
          borderCol = msgAccent;
        } else if (sc.style === 'neo-brutal') {
          bubbleBg = msgAccent;
          bubbleText = contrastInk(msgAccent);
          borderCol = sc.palette.border;
        } else {
          bubbleBg = isDangerMsg
            ? `linear-gradient(135deg, ${theme.danger}, #FF7A59)`
            : `linear-gradient(135deg, ${msgAccent}, ${theme.accent2})`;
          bubbleText = contrastInk(msgAccent);
          borderCol = alphaColor(msgAccent, 0.78);
        }
      }

      const bRadius = styleRadius(sc, u, 0.9);
      const cornerTail =
        sc.style === 'swiss-editorial' || sc.style === 'retro-crt'
          ? ''
          : isRight
            ? `border-bottom-right-radius:${Math.round(5 * u)}px;`
            : `border-bottom-left-radius:${Math.round(5 * u)}px;`;
      const sender = m.sender || m.name || (isRight ? 'You' : 'AI');
      const avatar = m.avatar || (isRight ? '🧑‍💻' : '🤖');
      const bw = styleBorderWidth(sc, u);

      return `
        <div style="display:flex;flex-direction:${isRight ? 'row-reverse' : 'row'};align-items:flex-end;gap:${Math.round(12 * u)}px;width:100%;transform:translate3d(0,${bob.toFixed(1)}px,0);">
          <div style="width:${Math.round((isSplit ? 48 : 54) * u)}px;height:${Math.round((isSplit ? 48 : 54) * u)}px;border-radius:${sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? styleRadius(sc, u, 0.5) : 999}px;background:${alphaColor(isRight ? theme.accent : theme.accent2, 0.18)};border:${bw}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : isRight ? theme.accent : theme.accent2};display:flex;align-items:center;justify-content:center;font-size:${Math.round((isSplit ? 24 : 28) * u)}px;flex-shrink:0;transform:scale(${clamp(p, 0, 1.25).toFixed(3)});">
            ${escapeHtml(avatar)}
          </div>
          <div style="max-width:80%;display:flex;flex-direction:column;align-items:${isRight ? 'flex-end' : 'flex-start'};gap:${Math.round(5 * u)}px;transform-origin:${isRight ? 'bottom right' : 'bottom left'};transform:scale(${scaleX.toFixed(3)},${scaleY.toFixed(3)});opacity:${clamp(p * 1.5).toFixed(3)};">
            <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:700;color:${theme.muted};padding:0 ${Math.round(6 * u)}px;">${escapeHtml(sender)}</span>
            <div style="padding:${Math.round((isSplit ? 14 : 16) * u)}px ${Math.round((isSplit ? 18 : 22) * u)}px;border-radius:${bRadius}px;${cornerTail}background:${bubbleBg};color:${bubbleText};border:${bw}px solid ${borderCol};font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 28 : isSplit ? 23 : 26) * u)}px;font-weight:800;line-height:1.36;box-shadow:${bubbleShadow};">
              ${escapeHtml(m.text || '')}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  // Floating corner reaction stickers ONLY when allowStickersForStyle(sc)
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
  const floatingReactionsHtml =
    allowStickersForStyle(sc) && !isSplit && !isEditorial
      ? reactions
          .slice(0, 4)
          .map((r, i) => {
            const slot = reactSlots[i % reactSlots.length];
            const p = popScale(lt, 0.45 + i * 0.22);
            const bob = floatWave(lt, 8 * u, 1.5 + i * 0.2, i * 1.5);
            const rot = wiggle(lt, 12, 3.0, i * 0.8);
            const col = i % 2 === 0 ? theme.danger : theme.accent2;
            const sh =
              sc.style === 'neo-brutal'
                ? `${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${sc.palette.shadowColor};border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border}`
                : `0 12px 28px ${alphaColor(col, 0.42)}`;
            return `
              <div style="position:absolute;left:${slot.x}%;top:${slot.y}%;transform:translate(-50%,-50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${(p * (1 + beat * 0.08)).toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${clamp(p * 1.4).toFixed(3)};padding:${Math.round(8 * u)}px ${Math.round(16 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;background:${col};color:${contrastInk(col)};font-family:${sc.spec.fontDisplay};font-size:${Math.round(26 * u)}px;font-weight:950;box-shadow:${sh};pointer-events:none;z-index:5;">
                ${escapeHtml(r)}
              </div>
            `;
          })
          .join('')
      : '';

  const chaosCounterPill = renderStyleTag(`${counterLabel} ${counterVal}${counterSuffix}`, sc, theme, u, theme.danger, {
    fontSize: 20,
    padX: 14,
    padY: 6,
    solid: sc.style === 'neo-brutal',
    extraStyle: `font-variant-numeric:tabular-nums;transform:rotate(${counterJitter.toFixed(1)}deg) scale(${(1 + beat * 0.05).toFixed(3)});`,
  });

  const chatWindowHtml = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: theme.danger,
    padding: 0,
    styleAttr: `width:${effLayout === 'center' && !safe.isPortrait ? '82%' : '100%'};flex:1;min-height:0;max-height:${Math.round((safe.isPortrait ? 720 : isSplit || isEditorial ? 620 : 490) * u)}px;display:flex;flex-direction:column;overflow:hidden;transform:translate3d(0,${(lerp(36 * u, 0, winP) + swayY).toFixed(1)}px,0) rotateY(${tiltY.toFixed(2)}deg) scale(${lerp(0.93, 1, winP).toFixed(3)});opacity:${clamp(winP * 1.4).toFixed(3)};`,
    innerHtml: `
      ${renderWindowChrome({
        title: props.chatTitle || 'New AI Session',
        rightHtml: chaosCounterPill,
        sc,
        theme,
        u,
        accentCol: theme.danger,
        lt,
        darkSurface: false,
      })}
      <div style="flex:1;padding:${Math.round((isSplit ? 18 : 22) * u)}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round((isSplit ? 14 : 18) * u)}px;">
        ${messagesHtml}
      </div>
    `,
  });

  const filesHtml = files
    .slice(0, 5)
    .map((f, i) => {
      const p = popScale(lt, 0.55 + i * 0.12);
      const tumble = allowStickersForStyle(sc)
        ? wiggle(lt, 5, 1.3 + i * 0.18, i * 1.7) + (i % 2 === 0 ? -3 : 3)
        : 0;
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 5 * u, 1.15, i * 1.1);
      const label = typeof f === 'object' ? f.label || f.name || f.text : String(f);
      return `<div style="transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)}) rotate(${tumble.toFixed(1)}deg);opacity:${clamp(p * 1.4).toFixed(3)};">
        ${renderStyleTag(label, sc, theme, u, theme.danger, { icon: 'file', fontSize: 19, padX: 14, padY: 7 })}
      </div>`;
    })
    .join('');

  if (isSplit) {
    const headerHtml = renderTopHeader({
      badge,
      title,
      sub: props.sub || props.subtitle || '',
      lt,
      beat,
      theme,
      safe,
      accent: theme.danger,
      align: 'left',
      styleConfig: sc,
    });
    const dossierCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.danger,
      padding: `${Math.round(18 * u)}px ${Math.round(20 * u)}px`,
      styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;`,
      innerHtml: `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;">
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${theme.muted};">${escapeHtml(counterLabel)}</span>
          <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(34 * u)}px;font-weight:950;color:${theme.danger};font-variant-numeric:tabular-nums;">${counterVal}${escapeHtml(counterSuffix)}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:${Math.round(8 * u)}px;">${filesHtml}</div>
      `,
    });
    return renderSplitContainer({
      className: 'chat-clash',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.42 : 0.38,
      textHtml: `${headerHtml}${dossierCard}`,
      visualHtml: chatWindowHtml,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({
      badge,
      title: title || 'Session Context Lost',
      sub: props.sub || props.subtitle || '',
      lt,
      beat,
      theme,
      safe,
      accent: theme.danger,
      sc,
    });
    const sideCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.danger,
      padding: `${Math.round(22 * u)}px`,
      styleAttr: `height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.round(16 * u)}px;`,
      innerHtml: `
        <div>
          <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${theme.danger};text-transform:uppercase;">${escapeHtml(counterLabel)}</div>
          <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(62 * u)}px;font-weight:950;line-height:1;color:${theme.danger};font-variant-numeric:tabular-nums;margin-top:${Math.round(6 * u)}px;">${counterVal}${escapeHtml(counterSuffix)}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;">
          <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(17 * u)}px;font-weight:700;color:${theme.muted};">MISSING CONTEXT</div>
          <div style="display:flex;flex-wrap:wrap;gap:${Math.round(8 * u)}px;">${filesHtml}</div>
        </div>
      `,
    });
    return renderEditorialContainer({
      className: 'chat-clash',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: chatWindowHtml,
      rightHtml: sideCard,
      gridTemplate: '1.42fr 0.78fr',
    });
  }

  return `
    <div class="cp-scene cp-scene-chat-clash" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1200px;">
      ${renderTopHeader({ badge, title, sub: props.sub || props.subtitle || '', lt, beat, theme, safe, accent: theme.danger, styleConfig: sc })}
      ${floatingReactionsHtml}
      ${chatWindowHtml}
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(10 * u)}px;margin-top:${Math.round(18 * u)}px;max-width:${safe.isPortrait ? '76%' : '84%'};">
        ${filesHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 3. TERMINAL-POP: Style-aware terminal typing command + streaming lines
// ---------------------------------------------------------------------------
function renderTerminalPop(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const enterP = spring(lt, { stiffness: 210, damping: 16, delay: 0.04 });
  const rotX = sc.style === 'kinetic-neon' ? lerp(14, 0, enterP) + floatWave(lt, 2.0, 0.55, 0.2) : 0;
  const rotY = sc.style === 'kinetic-neon' ? lerp(-12, 0, enterP) + floatWave(lt, 2.6, 0.45, 1.0) : 0;
  const bobY = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 5 * u, 0.85, 0.4);

  const typeStart = 0.15;
  const typeEnd = Math.max(0.75, Math.min(duration * 0.34, 1.55));
  const typeT = clamp((lt - typeStart) / Math.max(typeEnd - typeStart, 0.2));
  const typedCmd = command.slice(0, Math.floor(command.length * typeT));
  const cursorVisible = Math.floor(lt * 5.2) % 2 === 0 || typeT < 1;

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
      const x = lerp(-32 * u, 0, p);
      return `
        <div style="display:flex;align-items:flex-start;gap:${Math.round(12 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round((safe.isPortrait ? 26 : isSplit ? 21 : 24) * u)}px;font-weight:700;line-height:1.45;color:${color};transform:translate3d(${x.toFixed(1)}px,0,0);opacity:${clamp(p * 1.4).toFixed(3)};">
          <span style="opacity:0.45;user-select:none;">${String(i + 1).padStart(2, '0')}</span>
          <span style="word-break:break-word;">${escapeHtml(rawText)}</span>
        </div>
      `;
    })
    .join('');

  const execPct = clamp(remap(lt, streamStart, streamEnd, 0, 100));
  const successDelay = Math.max(streamEnd + 0.06, duration * 0.65);
  const succP = popScale(lt, successDelay);
  const succBob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4 * u, 1.4, 0.6);
  const sheenX = ((lt * 46) % 160) - 30;
  const showSheen = sc.spec.useGlow || sc.style === 'keynote-aurora';

  const cmdFont = Math.round(
    (command.length > 52 ? 21 : command.length > 34 ? 24 : command.length > 22 ? 27 : safe.isPortrait ? 32 : isSplit ? 26 : 30) * u
  );
  const barRadius = styleBadgeRadius(sc, u);
  const barGlow = sc.spec.useGlow ? `box-shadow:0 0 16px ${theme.success};` : '';

  const winInner = `
    ${showSheen ? `<div style="position:absolute;top:-30%;left:${sheenX.toFixed(1)}%;width:24%;height:170%;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.06), transparent);transform:rotate(20deg);pointer-events:none;z-index:2;"></div>` : ''}
    ${renderWindowChrome({
      title: winTitle,
      rightHtml: `<div style="width:${Math.round(11 * u)}px;height:${Math.round(11 * u)}px;border-radius:${sc.style === 'retro-crt' ? 2 : 999}px;background:${theme.success};opacity:${(0.45 + beat * 0.55).toFixed(2)};${sc.spec.useGlow ? `box-shadow:0 0 12px ${theme.success};` : ''}"></div>`,
      sc,
      theme,
      u,
      accentCol: theme.accent3,
      lt,
      darkSurface: true,
    })}
    <div style="padding:${Math.round((isSplit ? 22 : 26) * u)}px;min-height:${Math.round((safe.isPortrait ? 450 : isSplit || isEditorial ? 320 : 340) * u)}px;display:flex;flex-direction:column;gap:${Math.round(18 * u)}px;">
      <div style="display:block;padding:${Math.round(14 * u)}px ${Math.round(20 * u)}px;border-radius:${styleRadius(sc, u, 0.6)}px;background:rgba(255,255,255,0.055);border:${styleBorderWidth(sc, u, 0.75)}px solid ${alphaColor(theme.accent, 0.55)};font-family:${sc.spec.fontMono};font-size:${cmdFont}px;font-weight:800;line-height:1.45;color:#FFFFFF;overflow-wrap:break-word;word-break:normal;">
        <span style="color:${theme.accent2};margin-right:${Math.round(10 * u)}px;">${escapeHtml(prompt)}</span><span style="color:${theme.accent3};">${escapeHtml(typedCmd)}</span><span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(12 * u)}px;height:${Math.round(cmdFont * 0.92)}px;border-radius:2px;background:${theme.accent};opacity:${cursorVisible ? 1 : 0.15};"></span>
      </div>
      <div style="height:${Math.round(6 * u)}px;width:100%;border-radius:${barRadius}px;background:rgba(255,255,255,0.08);overflow:hidden;">
        <div style="height:100%;width:${execPct.toFixed(1)}%;border-radius:${barRadius}px;background:linear-gradient(90deg, ${theme.accent}, ${theme.accent2}, ${theme.success});${barGlow}"></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;">
        ${linesHtml}
      </div>
    </div>
  `;

  const terminalWindow = renderDarkWindow({
    innerHtml: winInner,
    sc,
    theme,
    u,
    accentCol: theme.accent3,
    transform: `translate3d(0,${(lerp(38 * u, 0, enterP) + bobY).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.88, 1, enterP).toFixed(3)})`,
    opacity: clamp(enterP * 1.4).toFixed(3),
    styleAttr: `width:${effLayout === 'center' && !safe.isPortrait ? '82%' : '100%'};`,
  });

  const successBadgeHtml = `<div style="display:inline-block;transform:translate3d(0,${succBob.toFixed(1)}px,0) scale(${(succP * (1 + beat * 0.05)).toFixed(3)});opacity:${clamp(succP * 1.5).toFixed(3)};">
    ${renderStyleTag(successText, sc, theme, u, theme.success, {
      icon: 'check',
      iconSize: 24,
      fontSize: safe.isPortrait ? 28 : isSplit ? 23 : 26,
      padX: 28,
      padY: 14,
      solid: true,
    })}
  </div>`;

  if (isSplit) {
    const headerHtml = renderTopHeader({
      badge,
      title: title || 'CLI Execution',
      sub: props.sub || '',
      lt,
      beat,
      theme,
      safe,
      accent: theme.accent3,
      align: 'left',
      styleConfig: sc,
    });
    const metaCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent3,
      padding: `${Math.round(18 * u)}px`,
      styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;`,
      innerHtml: `
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:700;color:${theme.muted};">EXECUTION STATUS // ${Math.round(execPct)}%</div>
        ${successBadgeHtml}
      `,
    });
    return renderSplitContainer({
      className: 'terminal-pop',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.4 : 0.37,
      textHtml: `${headerHtml}${metaCard}`,
      visualHtml: terminalWindow,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({
      badge,
      title: title || 'Terminal Output',
      sub: props.sub || '',
      lt,
      beat,
      theme,
      safe,
      accent: theme.accent3,
      sc,
    });
    const sideTelemetry = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent3,
      padding: `${Math.round(22 * u)}px`,
      styleAttr: `height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.round(16 * u)}px;`,
      innerHtml: `
        <div style="display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">
          <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">SHELL // ${escapeHtml(winTitle)}</div>
          <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(48 * u)}px;font-weight:950;color:${theme.accent3};font-variant-numeric:tabular-nums;">${Math.round(execPct)}%</div>
          <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;color:${theme.muted};">${lines.length} log entries streamed</div>
        </div>
        ${successBadgeHtml}
      `,
    });
    return renderEditorialContainer({
      className: 'terminal-pop',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: terminalWindow,
      rightHtml: sideTelemetry,
      gridTemplate: '1.46fr 0.74fr',
    });
  }

  return `
    <div class="cp-scene cp-scene-terminal-pop" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1300px;">
      ${renderTopHeader({ badge, title, sub: props.sub || '', lt, beat, theme, safe, accent: theme.accent3, styleConfig: sc })}
      ${terminalWindow}
      <div style="margin-top:${Math.round(24 * u)}px;">
        ${successBadgeHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 4. VECTOR-FLOW: Style-aware animated SVG diagram with traveling beads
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
        node.px = lerp(padX, vbW - padX, rowFrac);
        node.py = lerp(vbH * 0.3, vbH * 0.7, rIdx % 2 === 0 ? 0 : 1);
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
  const { scene, lt, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const compactGraph = isSplit || isEditorial;
  const vbW = safe.isPortrait ? 880 : compactGraph && safe.isSquare ? 880 : compactGraph ? 1160 : 1620;
  const vbH = safe.isPortrait ? 920 : compactGraph && safe.isSquare ? 780 : compactGraph ? 620 : 560;
  const { nodes, byId } = layoutVectorGraph(rawNodes, rawEdges, vbW, vbH, safe.isPortrait || (compactGraph && safe.isSquare));
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC'];

  const gridTicks = [];
  if (sc.style !== 'keynote-aurora') {
    const strokeCol = sc.style === 'swiss-editorial' ? sc.palette.ruleColor : theme.grid;
    const dash = sc.style === 'retro-crt' ? ' stroke-dasharray="6 8"' : '';
    for (let gx = 80; gx < vbW; gx += 120) {
      gridTicks.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${vbH}" stroke="${strokeCol}" stroke-width="1"${dash}/>`);
    }
    for (let gy = 80; gy < vbH; gy += 120) {
      gridTicks.push(`<line x1="0" y1="${gy}" x2="${vbW}" y2="${gy}" stroke="${strokeCol}" stroke-width="1"${dash}/>`);
    }
  }

  const nodeRx = Math.max(4, Math.round(sc.spec.radius * 0.85));
  const nodeStrokeW = sc.style === 'neo-brutal' ? 3.5 : sc.style === 'swiss-editorial' ? 1.8 : 2.8;
  const labelRx = sc.spec.badgeRadius >= 999 ? 17 : Math.max(4, sc.spec.badgeRadius);

  const edgeLabelsList = [];
  const edgesSvg = rawEdges
    .map((e, eIdx) => {
      const src = byId.get(String(e.from));
      const dst = byId.get(String(e.to));
      if (!src || !dst) return '';

      const dx = dst.px - src.px;
      const dy = dst.py - src.py;
      const horizontal = !(safe.isPortrait || (compactGraph && safe.isSquare)) && Math.abs(dx) >= Math.abs(dy) * 0.65;

      const p0 = horizontal
        ? { x: src.px + Math.sign(dx || 1) * (src.w / 2), y: src.py }
        : { x: src.px, y: src.py + Math.sign(dy || 1) * (src.h / 2) };
      const p3 = horizontal
        ? { x: dst.px - Math.sign(dx || 1) * (dst.w / 2), y: dst.py }
        : { x: dst.px, y: dst.py - Math.sign(dy || 1) * (dst.h / 2) };

      const longPortraitJump = (safe.isPortrait || (compactGraph && safe.isSquare)) && dst.visualRow - src.visualRow >= 2;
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

      let beads = '';
      if (drawP > 0.35) {
        for (let b = 0; b < 2; b += 1) {
          const uPos = (lt * 0.62 + eIdx * 0.19 + b * 0.5) % 1;
          if (uPos <= drawP) {
            const pt = evalCubicBezier(p0, p1, p2, p3, uPos);
            const rOuter = 12 + beat * 4;
            beads += `
              ${sc.spec.useGlow ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${rOuter.toFixed(1)}" fill="${alphaColor(edgeCol, 0.32)}"/>` : ''}
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="6" fill="${theme.isLight ? sc.palette.ink : '#FFFFFF'}"/>
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="${edgeCol}"/>
            `;
          }
        }
      }

      if (e.label && drawP > 0.55) {
        const labelU = longPortraitJump ? 0.78 : 0.5;
        const mid = evalCubicBezier(p0, p1, p2, p3, labelU);
        const lp = popScale(lt, edgeDelay + 0.32);
        const labelW = Math.max(88, String(e.label).length * 15 + 26);
        edgeLabelsList.push(`
          <g transform="translate(${mid.x.toFixed(1)}, ${mid.y.toFixed(1)}) scale(${lp.toFixed(3)})">
            ${sc.style === 'neo-brutal' ? `<rect x="${(-labelW / 2 + 4).toFixed(1)}" y="-13" width="${labelW}" height="34" rx="${labelRx}" fill="${sc.palette.shadowColor}"/>` : ''}
            <rect x="${(-labelW / 2).toFixed(1)}" y="-17" width="${labelW}" height="34" rx="${labelRx}" fill="${sc.palette.surfaceStrong}" stroke="${sc.style === 'neo-brutal' ? sc.palette.border : edgeCol}" stroke-width="${sc.style === 'neo-brutal' ? 2.5 : 2}"/>
            <text x="0" y="6" text-anchor="middle" fill="${theme.text}" font-size="18" font-weight="800" font-family="${sc.spec.fontMono}">${escapeHtml(e.label)}</text>
          </g>
        `);
      }

      const glowStroke = sc.spec.useGlow
        ? `<path d="${dPath}" fill="none" stroke="${alphaColor(edgeCol, 0.25)}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${approxLen.toFixed(1)}" stroke-dashoffset="${(approxLen * (1 - drawP)).toFixed(1)}"/>`
        : '';

      return `
        <g>
          ${glowStroke}
          <path d="${dPath}" fill="none" stroke="${edgeCol}" stroke-width="${sc.style === 'swiss-editorial' ? 3.2 : 4.2}" stroke-linecap="round" stroke-dasharray="${approxLen.toFixed(1)}" stroke-dashoffset="${(approxLen * (1 - drawP)).toFixed(1)}"/>
          ${beads}
        </g>
      `;
    })
    .join('');

  const measureVisualLen = (str) =>
    [...String(str || '')].reduce((acc, ch) => acc + (/[^\x00-\x7F]/.test(ch) ? 1.55 : 1), 0);

  const nodesSvg = nodes
    .map((n, idx) => {
      const col = n.color || palette[idx % palette.length];
      const delay = 0.08 + (n.layerOrder || 0) * 0.2 + (idx % 4) * 0.055;
      const scPop = popScale(lt, delay);
      const hoverY = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 5.5, 1.0 + (idx % 3) * 0.18, idx * 1.15);
      const pulse = 1 + beat * 0.028;
      const x0 = -n.w / 2;
      const y0 = -n.h / 2;
      const iconBox = 52;
      const iconCx = x0 + 42;
      const textX = x0 + 80;
      const availTextW = n.w - 94;
      const hasSub = Boolean(n.sub);
      const labelVLen = Math.max(1, measureVisualLen(n.label));
      const subVLen = Math.max(1, measureVisualLen(n.sub));
      const labelFont = clamp(Math.floor(availTextW / (labelVLen * 0.62)), 16, n.w < 315 ? 22 : 26);
      const subFont = clamp(Math.floor(availTextW / (subVLen * 0.58)), 13, n.w < 315 ? 16 : 19);

      const haloOrShadow =
        sc.style === 'neo-brutal'
          ? `<rect x="${(x0 + 7).toFixed(1)}" y="${(y0 + 7).toFixed(1)}" width="${n.w}" height="${n.h}" rx="${nodeRx}" fill="${theme.isLight ? sc.palette.shadowColor : col}"/>`
          : sc.spec.useGlow
            ? `<rect x="${(x0 - 4).toFixed(1)}" y="${(y0 - 4).toFixed(1)}" width="${(n.w + 8).toFixed(1)}" height="${(n.h + 8).toFixed(1)}" rx="${nodeRx + 4}" fill="${alphaColor(col, 0.16 + beat * 0.08)}"/>`
            : '';

      return `
        <g transform="translate(${n.px.toFixed(1)}, ${(n.py + hoverY).toFixed(1)}) scale(${(scPop * pulse).toFixed(3)})" opacity="${clamp(scPop * 1.45).toFixed(3)}">
          ${haloOrShadow}
          <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${n.w}" height="${n.h}" rx="${nodeRx}" fill="${sc.palette.surfaceStrong}" stroke="${sc.style === 'neo-brutal' ? sc.palette.border : col}" stroke-width="${nodeStrokeW}"/>
          <rect x="${(iconCx - iconBox / 2).toFixed(1)}" y="${(-iconBox / 2).toFixed(1)}" width="${iconBox}" height="${iconBox}" rx="${Math.max(4, Math.round(nodeRx * 0.72))}" fill="${alphaColor(col, 0.2)}"/>
          ${renderSvgIconPaths(n.icon, iconCx, 0, 28, col)}
          <text x="${textX.toFixed(1)}" y="${hasSub ? -6 : 9}" fill="${theme.text}" font-size="${labelFont}" font-weight="900" font-family="${sc.spec.fontDisplay}">${escapeHtml(n.label)}</text>
          ${hasSub ? `<text x="${textX.toFixed(1)}" y="24" fill="${theme.muted}" font-size="${subFont}" font-weight="600" font-family="${sc.spec.fontDisplay}">${escapeHtml(n.sub)}</text>` : ''}
        </g>
      `;
    })
    .join('');

  const stageFrame = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: theme.accent2,
    padding: `${Math.round(14 * u)}px`,
    styleAttr: 'width:100%;flex:1;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;',
    innerHtml: `
      <svg viewBox="0 0 ${vbW} ${vbH}" style="width:100%;height:100%;overflow:visible;">
        ${gridTicks.join('')}
        ${edgesSvg}
        ${nodesSvg}
        ${edgeLabelsList.join('')}
      </svg>
    `,
  });

  const pipelineIndexHtml = nodes
    .slice(0, 5)
    .map((n, idx) => {
      const col = n.color || palette[idx % palette.length];
      const p = popScale(lt, 0.14 + idx * 0.08);
      return `<div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(8 * u)}px ${Math.round(12 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;background:${sc.palette.surfaceAlt};border:1px solid ${alphaColor(col, 0.38)};transform:scale(${p.toFixed(3)});opacity:${clamp(p * 1.4).toFixed(3)};">
        <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:900;color:${col};">${String(idx + 1).padStart(2, '0')}</span>
        <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(20 * u)}px;font-weight:800;color:${theme.text};">${escapeHtml(n.label)}</span>
      </div>`;
    })
    .join('');

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, align: 'left', styleConfig: sc });
    const indexCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent2,
      padding: `${Math.round(16 * u)}px`,
      styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;`,
      innerHtml: `
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(17 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">TOPOLOGY // ${nodes.length} NODES</div>
        ${pipelineIndexHtml}
      `,
    });
    return renderSplitContainer({
      className: 'vector-flow',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.37 : 0.34,
      textHtml: `${headerHtml}${indexCard}`,
      visualHtml: stageFrame,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, sc });
    const sideCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent2,
      padding: `${Math.round(18 * u)}px`,
      styleAttr: `height:100%;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(10 * u)}px;`,
      innerHtml: `
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">FLOW INDEX</div>
        ${pipelineIndexHtml}
      `,
    });
    return renderEditorialContainer({
      className: 'vector-flow',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: stageFrame,
      rightHtml: sideCard,
      gridTemplate: '1.52fr 0.68fr',
    });
  }

  return `
    <div class="cp-scene cp-scene-vector-flow" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, styleConfig: sc })}
      ${stageFrame}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 5. BENTO-CARDS: Style-aware flipping cards + scanner sweep + status tags
// ---------------------------------------------------------------------------
function renderBentoCards(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';

  const cols = safe.isPortrait
    ? cards.length <= 5
      ? 1
      : 2
    : isSplit
      ? safe.isSquare && cards.length <= 3
        ? 1
        : cards.length <= 2
          ? 1
          : 2
      : cards.length <= 2
        ? 2
        : cards.length === 4
          ? 2
          : 3;

  const scanStart = Math.min(0.55, duration * 0.22);
  const scanEnd = Math.max(scanStart + 0.8, duration * 0.82);
  const scanPct = remap(lt, scanStart, scanEnd, -6, 108);
  const scanActive = lt >= scanStart && lt <= scanEnd + 0.15;

  const renderCard = (card, i, { featured = false } = {}) => {
    const col = card.accent || card.color || palette[i % palette.length];
    const delay = 0.08 + i * 0.09;
    const p = spring(lt, { stiffness: 250, damping: 16, delay });
    const flipDeg =
      sc.style === 'swiss-editorial'
        ? 0
        : lerp(safe.isPortrait ? -42 : 46, 0, p);
    const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 3.2 * u, 1.05 + (i % 3) * 0.15, i * 0.9);

    const rowIdx = Math.floor(i / Math.max(cols, 1));
    const totalRows = Math.ceil(cards.length / Math.max(cols, 1));
    const cardCenterPct = ((rowIdx + 0.5) / Math.max(totalRows, 1)) * 100;
    const scanTimeForCard = lerp(scanStart, scanEnd, clamp(cardCenterPct / 100));
    const okPop = popScale(lt, scanTimeForCard);
    const scanGlow = Math.exp(-Math.pow((scanPct - cardCenterPct) / 14, 2));

    const cardTitle = card.title || card.name || `Item ${i + 1}`;
    const cardDesc = card.desc || card.subtitle || card.text || '';
    const cardTag = card.tag || card.badge || '';
    const compact = (safe.isPortrait && cards.length >= 5) || (isSplit && cards.length >= 4);

    const iconRadius = styleRadius(sc, u, 0.65);
    const iconBoxSize = Math.round((compact ? 52 : featured ? 76 : 64) * u);

    return renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: col,
      padding: `${Math.round((compact ? 16 : featured ? 26 : 21) * u)}px ${Math.round((compact ? 18 : 22) * u)}px`,
      styleAttr: `display:flex;${featured ? 'flex-direction:column;align-items:flex-start;justify-content:space-between;grid-row:span 2;' : 'flex-direction:row;align-items:center;'}gap:${Math.round((compact ? 14 : 18) * u)}px;overflow:hidden;transform:translate3d(0,${bob.toFixed(1)}px,0) rotateX(${(safe.isPortrait ? flipDeg : 0).toFixed(1)}deg) rotateY(${(!safe.isPortrait ? flipDeg : 0).toFixed(1)}deg) scale(${(lerp(0.86, 1, p) * (1 + scanGlow * 0.03)).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};`,
      innerHtml: `
        <div style="width:${iconBoxSize}px;height:${iconBoxSize}px;border-radius:${iconRadius}px;background:${alphaColor(col, 0.18)};border:${styleBorderWidth(sc, u, 0.8)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : alphaColor(col, 0.65)};display:flex;align-items:center;justify-content:center;flex-shrink:0;transform:scale(${(1 + beat * 0.05).toFixed(3)});">
          ${renderIcon(card.icon || 'file', col, Math.round((compact ? 26 : 32) * u))}
        </div>
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:${Math.round(5 * u)}px;">
          <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;flex-wrap:wrap;">
            <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 24 : featured ? 34 : 29) * u)}px;font-weight:900;color:${theme.text};line-height:1.18;">${escapeHtml(cardTitle)}</span>
            ${cardTag ? renderStyleTag(cardTag, sc, theme, u, col, { fontSize: 16, padX: 10, padY: 3 }) : ''}
          </div>
          ${cardDesc ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 19 : 22) * u)}px;font-weight:600;color:${theme.muted};line-height:1.32;">${escapeHtml(cardDesc)}</div>` : ''}
        </div>
        <div style="transform:scale(${okPop.toFixed(3)});opacity:${clamp(okPop * 1.5).toFixed(3)};flex-shrink:0;">
          ${renderStyleTag(card.status || 'OK', sc, theme, u, theme.success, { icon: 'check', iconSize: 16, fontSize: 18, padX: 14, padY: 7, solid: true })}
        </div>
      `,
    });
  };

  let scannerHtml = '';
  if (scanActive && !isEditorial) {
    if (sc.spec.useGlow) {
      scannerHtml = `<div style="position:absolute;left:-2%;right:-2%;top:${scanPct.toFixed(2)}%;height:${Math.round(5 * u)}px;border-radius:999px;background:linear-gradient(90deg, transparent, ${theme.accent2}, #FFFFFF, ${theme.accent}, transparent);box-shadow:0 0 26px ${theme.accent2}, 0 0 52px ${theme.accent};pointer-events:none;z-index:6;"></div>`;
    } else if (sc.style === 'neo-brutal') {
      scannerHtml = `<div style="position:absolute;left:0;right:0;top:${scanPct.toFixed(2)}%;height:${Math.round(4 * u)}px;background:${theme.accent};pointer-events:none;z-index:6;"></div>`;
    } else if (sc.style === 'swiss-editorial') {
      scannerHtml = `<div style="position:absolute;left:0;right:0;top:${scanPct.toFixed(2)}%;height:${Math.max(1, Math.round(2 * u))}px;background:${theme.accent};pointer-events:none;z-index:6;"></div>`;
    } else {
      scannerHtml = `<div style="position:absolute;left:0;right:0;top:${scanPct.toFixed(2)}%;height:${Math.round(3 * u)}px;background:linear-gradient(90deg, transparent, ${alphaColor(theme.accent, 0.5)}, transparent);pointer-events:none;z-index:6;"></div>`;
    }
  }

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, align: 'left', styleConfig: sc });
    const countCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent,
      padding: `${Math.round(16 * u)}px ${Math.round(20 * u)}px`,
      styleAttr: 'width:100%;display:flex;align-items:center;justify-content:space-between;',
      innerHtml: `
        <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${theme.muted};">MODULES</span>
        <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(32 * u)}px;font-weight:950;color:${theme.accent};">${String(cards.length).padStart(2, '0')}</span>
      `,
    });
    const gridVisual = `
      <div style="position:relative;width:100%;display:grid;grid-template-columns:repeat(${cols}, minmax(0, 1fr));gap:${Math.round(14 * u)}px;">
        ${cards.map((c, i) => renderCard(c, i)).join('')}
        ${scannerHtml}
      </div>
    `;
    return renderSplitContainer({
      className: 'bento-cards',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.38 : 0.34,
      textHtml: `${headerHtml}${countCard}`,
      visualHtml: gridVisual,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, sc });
    const hasFeatured = cards.length >= 3;
    const edGridCols = hasFeatured ? '1.15fr 1fr' : 'repeat(2, minmax(0, 1fr))';
    return `
      <div class="cp-scene cp-scene-bento-cards" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;perspective:1200px;">
        ${masthead}
        <div style="position:relative;flex:1;min-height:0;width:100%;display:grid;grid-template-columns:${edGridCols};gap:${Math.round(18 * u)}px;align-content:center;">
          ${cards.map((c, i) => renderCard(c, i, { featured: hasFeatured && i === 0 })).join('')}
        </div>
      </div>
    `;
  }

  return `
    <div class="cp-scene cp-scene-bento-cards" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1200px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, styleConfig: sc })}
      <div style="position:relative;width:100%;flex:1;display:flex;align-items:center;justify-content:center;">
        <div style="width:100%;display:grid;grid-template-columns:repeat(${cols}, minmax(0, 1fr));gap:${Math.round((safe.isPortrait && cards.length >= 5 ? 16 : 20) * u)}px;">
          ${cards.map((c, i) => renderCard(c, i)).join('')}
        </div>
        ${scannerHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 6. BEFORE-AFTER: Style-aware wipe stage + comparison cards
// ---------------------------------------------------------------------------
function renderBeforeAfter(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const wipeT = easeInOutCubic(remap(lt, duration * 0.18, duration * 0.66));
  const afterRevealPct = lerp(14, 86, wipeT);
  const splitX = 100 - afterRevealPct;
  const afterSparkle = clamp(remap(lt, duration * 0.55, duration * 0.78));
  const showSparkles = allowSparklesForStyle(sc);

  let mediaBlock = '';
  if (hasVisual) {
    const frameH = Math.round((safe.isPortrait ? 420 : isSplit || isEditorial ? 320 : 390) * u);
    const frameP = spring(lt, { stiffness: 220, damping: 16, delay: 0.06 });
    const kb = lerp(1.01, 1.07, clamp(lt / Math.max(duration, 0.5)));
    const wipePos = sharedSingleImg ? lerp(92, 50, wipeT) : splitX;

    const dividerGlow = sc.spec.useGlow ? `box-shadow:0 0 22px ${theme.accent2}, 0 0 40px ${theme.success};` : '';
    const handleBorder = sc.style === 'neo-brutal' ? `3px solid ${sc.palette.border}` : `3px solid ${theme.accent2}`;
    const handleShadow =
      sc.style === 'neo-brutal'
        ? `${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor}`
        : sc.spec.useGlow
          ? `0 0 26px ${alphaColor(theme.accent2, 0.65)}`
          : `0 6px 18px ${theme.shadow}`;

    mediaBlock = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent2,
      padding: 0,
      styleAttr: `width:100%;height:${frameH}px;overflow:hidden;background:${sc.palette.codeBg};transform:scale(${lerp(0.92, 1, frameP).toFixed(3)});opacity:${clamp(frameP * 1.4).toFixed(3)};flex-shrink:0;`,
      innerHtml: `
        <img src="${escapeHtml(beforeImg || afterImg)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});filter:saturate(${sharedSingleImg ? 0.55 : 0.65}) contrast(1.05);" />
        <div style="position:absolute;inset:0;background:linear-gradient(135deg, ${alphaColor(theme.danger, 0.24)}, transparent 65%);pointer-events:none;"></div>
        <div style="position:absolute;inset:0;clip-path:inset(0 0 0 ${wipePos.toFixed(2)}%);">
          <img src="${escapeHtml(afterImg || beforeImg)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});filter:saturate(1.18) brightness(1.05);" />
          <div style="position:absolute;inset:0;background:linear-gradient(315deg, ${alphaColor(theme.success, 0.2)}, transparent 58%);pointer-events:none;"></div>
        </div>
        <div style="position:absolute;top:0;bottom:0;left:${wipePos.toFixed(2)}%;width:${Math.round(5 * u)}px;transform:translateX(-50%);background:linear-gradient(180deg, ${theme.accent2}, #FFFFFF, ${theme.success});${dividerGlow}z-index:4;">
          <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(${(1 + beat * 0.08).toFixed(3)});width:${Math.round(58 * u)}px;height:${Math.round(58 * u)}px;border-radius:${sc.style === 'neo-brutal' || sc.style === 'retro-crt' ? styleBadgeRadius(sc, u) : 999}px;background:${sc.palette.surfaceStrong};border:${handleBorder};color:${theme.text};display:flex;align-items:center;justify-content:center;font-size:${Math.round(26 * u)}px;font-weight:900;box-shadow:${handleShadow};">
            ⇄
          </div>
        </div>
        <div style="position:absolute;left:${Math.round(16 * u)}px;top:${Math.round(16 * u)}px;z-index:5;">
          ${renderStyleTag(before.label || before.title || 'BEFORE', sc, theme, u, theme.danger, { icon: 'x', iconSize: 16, fontSize: 19, padX: 16, padY: 7, solid: true })}
        </div>
        <div style="position:absolute;right:${Math.round(16 * u)}px;top:${Math.round(16 * u)}px;transform:scale(${(0.9 + afterSparkle * 0.12 + beat * 0.04).toFixed(3)});z-index:5;">
          ${renderStyleTag(after.label || after.title || 'AFTER', sc, theme, u, theme.success, { icon: 'check', iconSize: 16, fontSize: 19, padX: 16, padY: 7, solid: true })}
        </div>
        ${showSparkles && afterSparkle > 0.05 ? renderSparkleStar(78, 22, Math.round(30 * u), theme.accent2, lt, 0.2) : ''}
        ${showSparkles && afterSparkle > 0.05 ? renderSparkleStar(88, 72, Math.round(26 * u), theme.success, lt, 0.7) : ''}
      `,
    });
  }

  const beforeItems = Array.isArray(before.items) ? before.items : Array.isArray(before.points) ? before.points : [];
  const afterItems = Array.isArray(after.items) ? after.items : Array.isArray(after.points) ? after.points : [];

  const beforeP = spring(lt, { stiffness: 240, damping: 16, delay: 0.12 });
  const afterP = spring(lt, { stiffness: 260, damping: 14, delay: Math.min(0.45, duration * 0.32) });
  const beforeShake = allowStickersForStyle(sc) ? wiggle(lt, 1.8, 5.5) * (1 - wipeT * 0.7) : 0;
  const afterFloat = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4.5 * u, 1.15, 0.8);

  const renderBullets = (items, isAfter) =>
    items
      .slice(0, 4)
      .map((item, idx) => {
        const delay = (isAfter ? duration * 0.36 : 0.18) + idx * 0.09;
        const p = popScale(lt, delay);
        const col = isAfter ? theme.success : theme.danger;
        return `
          <div style="display:flex;align-items:flex-start;gap:${Math.round(10 * u)}px;font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait && hasVisual ? 21 : isSplit ? 20 : 23) * u)}px;font-weight:700;color:${theme.text};line-height:1.32;transform:translate3d(${lerp(isAfter ? 20 * u : -20 * u, 0, clamp(p)).toFixed(1)}px,0,0);opacity:${clamp(p * 1.4).toFixed(3)};">
            <span style="width:${Math.round(24 * u)}px;height:${Math.round(24 * u)}px;margin-top:${Math.round(2 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;background:${alphaColor(col, 0.2)};border:1.5px solid ${col};display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">
              ${renderIcon(isAfter ? 'check' : 'x', col, Math.round(14 * u))}
            </span>
            <span>${escapeHtml(typeof item === 'object' ? item.text || item.label : item)}</span>
          </div>
        `;
      })
      .join('');

  const beforeCard = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: theme.danger,
    padding: `${Math.round((isSplit ? 18 : 22) * u)}px`,
    styleAttr: `display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;transform:translate3d(${beforeShake.toFixed(1)}px,0,0) scale(${lerp(0.9, 1, beforeP).toFixed(3)});opacity:${clamp(beforeP * 1.4).toFixed(3)};`,
    innerHtml: `
      <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;font-family:${sc.spec.fontDisplay};font-size:${Math.round(24 * u)}px;font-weight:900;color:${theme.danger};">
        ${renderIcon('warning', theme.danger, Math.round(22 * u))}
        <span>${escapeHtml(before.label || before.title || 'Before')}</span>
      </div>
      ${renderBullets(beforeItems.length ? beforeItems : ['手忙脚乱', '上下文丢失'], false)}
    `,
  });

  const afterCard = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: theme.success,
    padding: `${Math.round((isSplit ? 18 : 22) * u)}px`,
    styleAttr: `display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;transform:translate3d(0,${afterFloat.toFixed(1)}px,0) scale(${(lerp(0.88, 1, afterP) * (1 + beat * 0.025)).toFixed(3)});opacity:${clamp(afterP * 1.4).toFixed(3)};`,
    innerHtml: `
      <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;font-family:${sc.spec.fontDisplay};font-size:${Math.round(24 * u)}px;font-weight:900;color:${theme.success};">
        ${renderIcon('sparkle', theme.success, Math.round(22 * u))}
        <span>${escapeHtml(after.label || after.title || 'After')}</span>
      </div>
      ${renderBullets(afterItems.length ? afterItems : ['一键瞬间接力', '丝滑高效交付'], true)}
      ${showSparkles && afterSparkle > 0.1 ? renderSparkleStar(92, 14, Math.round(24 * u), theme.accent2, lt, 0.5) : ''}
    `,
  });

  const cardsRow =
    beforeItems.length || afterItems.length || !hasVisual
      ? `<div style="display:grid;grid-template-columns:${safe.isPortrait && !hasVisual ? '1fr' : '1fr 1fr'};gap:${Math.round(18 * u)}px;width:100%;">${beforeCard}${afterCard}</div>`
      : '';

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge, title, sub: props.sub || '', lt, beat, theme, safe, accent: theme.accent2, align: 'left', styleConfig: sc });
    const visualSide = hasVisual
      ? `<div style="display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;width:100%;">${mediaBlock}${cardsRow}</div>`
      : cardsRow;
    return renderSplitContainer({
      className: 'before-after',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.36 : 0.34,
      textHtml: headerHtml,
      visualHtml: visualSide,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title, sub: props.sub || '', lt, beat, theme, safe, accent: theme.accent2, sc });
    if (hasVisual) {
      return renderEditorialContainer({
        className: 'before-after',
        safe,
        u,
        mastheadHtml: masthead,
        leftHtml: mediaBlock,
        rightHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;">${beforeCard}${afterCard}</div>`,
        gridTemplate: '1.28fr 0.92fr',
      });
    }
    return renderEditorialContainer({
      className: 'before-after',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: beforeCard,
      rightHtml: afterCard,
      gridTemplate: '0.86fr 1.14fr',
    });
  }

  return `
    <div class="cp-scene cp-scene-before-after" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(20 * u)}px;">
      ${renderTopHeader({ badge, title, sub: props.sub || '', lt, beat, theme, safe, accent: theme.accent2, styleConfig: sc })}
      ${mediaBlock}
      ${cardsRow}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 7. COUNTER-SURGE: Style-aware rolling odometer numbers + rising SVG chart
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
  return { num: Number.isFinite(num) ? num : 0, decimals: Math.min(dec, 2), extraSuffix: m[2] || '' };
}

function renderCounterSurge(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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
            { value: 18, suffix: '+', label: 'Motion Scenes' },
          ];
  const tags = Array.isArray(props.tags)
    ? props.tags
    : Array.isArray(props.pills)
      ? props.pills
      : ['Zero Build', '100% Offline', 'Beat Synced'];

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA'];
  const slicedMetrics = metrics.slice(0, 4);
  const cols = safe.isPortrait
    ? slicedMetrics.length === 2
      ? 2
      : slicedMetrics.length >= 4
        ? 2
        : 1
    : isSplit
      ? Math.min(slicedMetrics.length, 2)
      : isEditorial
        ? slicedMetrics.length >= 3
          ? 2
          : 1
        : Math.min(slicedMetrics.length, 4);

  const metricsHtml = slicedMetrics
    .map((m, idx) => {
      const col = m.color || palette[idx % palette.length];
      const delay = 0.08 + idx * 0.11;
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
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4 * u, 1.05 + idx * 0.12, idx * 1.3);
      const hitPulse = countT > 0.96 ? 1 + beat * 0.04 : 1;

      const numSize = Math.round((safe.isPortrait && cols === 1 ? 82 : isSplit || isEditorial ? 56 : 70) * u);
      const sufSize = Math.round(numSize * 0.56);
      const numFont = sc.style === 'retro-crt' ? sc.spec.fontMono : sc.spec.fontDisplay;
      const numShadow = sc.spec.useGlow
        ? `text-shadow:0 0 26px ${alphaColor(col, 0.35)};`
        : sc.style === 'neo-brutal'
          ? `text-shadow:${Math.round(3 * u)}px ${Math.round(3 * u)}px 0 ${sc.palette.shadowColor};`
          : '';
      const alignDir = sc.style === 'swiss-editorial' ? 'flex-start' : 'center';
      const textAlign = sc.style === 'swiss-editorial' ? 'left' : 'center';

      return renderCardFrame({
        styleConfig: sc,
        theme,
        safe,
        accent: col,
        padding: `${Math.round((isSplit || isEditorial ? 18 : 24) * u)}px ${Math.round(20 * u)}px`,
        styleAttr: `display:flex;flex-direction:column;align-items:${alignDir};justify-content:center;text-align:${textAlign};gap:${Math.round(6 * u)}px;transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${(cardP * hitPulse).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};`,
        innerHtml: `
          <div style="font-family:${numFont};font-size:${numSize}px;font-weight:950;line-height:1.02;font-variant-numeric:tabular-nums;color:${sc.style === 'neo-brutal' && theme.isLight ? sc.palette.ink : col};${numShadow}">
            ${escapeHtml(prefix)}${escapeHtml(formatted)}<span style="font-size:${sufSize}px;">${escapeHtml(suffix)}</span>
          </div>
          <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isSplit ? 21 : 24) * u)}px;font-weight:800;color:${theme.text};">${escapeHtml(m.label || '')}</div>
          ${m.sub ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(18 * u)}px;font-weight:600;color:${theme.muted};">${escapeHtml(m.sub)}</div>` : ''}
        `,
      });
    })
    .join('');

  const rawBars =
    Array.isArray(props.bars) && props.bars.length
      ? props.bars
      : Array.isArray(props.series) && props.series.length
        ? props.series
        : [18, 28, 40, 52, 68, 84, 100];
  const maxBar = Math.max(...rawBars.map((v) => Number(v) || 0), 1);
  const chartW = 860;
  const chartH = safe.isPortrait ? 260 : isEditorial ? 240 : 200;
  const padX = 48;
  const padBottom = 26;
  const padTop = 34;
  const usableH = chartH - padBottom - padTop;
  const barStep = (chartW - padX * 2) / rawBars.length;
  const barW = barStep * 0.56;
  const barRx = sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? 3 : sc.style === 'neo-brutal' ? 4 : 12;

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
      const barStroke = sc.style === 'neo-brutal' ? ` stroke="${sc.palette.border}" stroke-width="2.5"` : '';
      return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, bh).toFixed(1)}" rx="${barRx}" fill="${alphaColor(col, 0.88)}"${barStroke}/>`;
    })
    .join('');

  const sparkD = linePts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
  const sparkP = easeInOutCubic(remap(lt, 0.35, Math.min(duration * 0.78, 1.6)));
  const lastPt = linePts[linePts.length - 1] || { x: chartW - padX, y: padTop };
  const sparkCol = theme.isLight ? sc.palette.ink : '#FFFFFF';
  const sparkGlow = sc.spec.useGlow ? ` style="filter:drop-shadow(0 0 10px ${theme.accent2});"` : '';

  const chartCard = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: theme.accent2,
    padding: `${Math.round(14 * u)}px`,
    styleAttr: 'width:100%;',
    innerHtml: `
      <svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:${Math.round((safe.isPortrait ? 240 : isEditorial ? 240 : isSplit ? 165 : 185) * u)}px;overflow:visible;">
        <line x1="${padX}" y1="${chartH - padBottom}" x2="${chartW - padX}" y2="${chartH - padBottom}" stroke="${sc.palette.border}" stroke-width="2"/>
        ${barsSvg}
        <path d="${sparkD}" fill="none" stroke="${sparkCol}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1400" stroke-dashoffset="${(1400 * (1 - sparkP)).toFixed(1)}"${sparkGlow}/>
        ${
          sparkP > 0.9
            ? `${sc.spec.useGlow ? `<circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="${(14 + beat * 7).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.32)}"/>` : ''}
               <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="7" fill="${theme.accent2}"/>`
            : ''
        }
      </svg>
    `,
  });

  const tagsHtml = tags
    .slice(0, 5)
    .map((tag, i) => {
      const p = popScale(lt, 0.42 + i * 0.09);
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4 * u, 1.25, i * 1.1);
      const col = palette[i % palette.length];
      return `<div style="transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)});opacity:${clamp(p * 1.5).toFixed(3)};">
        ${renderStyleTag(tag, sc, theme, u, col, { icon: 'sparkle', fontSize: 20, padX: 18, padY: 8 })}
      </div>`;
    })
    .join('');

  const metricsGrid = `<div style="width:100%;display:grid;grid-template-columns:repeat(${cols}, minmax(0, 1fr));gap:${Math.round(16 * u)}px;">${metricsHtml}</div>`;

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, align: 'left', styleConfig: sc });
    return renderSplitContainer({
      className: 'counter-surge',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.38 : 0.35,
      textHtml: `${headerHtml}<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${tagsHtml}</div>`,
      visualHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;width:100%;">${metricsGrid}${chartCard}</div>`,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, sc });
    return renderEditorialContainer({
      className: 'counter-surge',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: metricsGrid,
      rightHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;">${chartCard}<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${tagsHtml}</div></div>`,
      gridTemplate: '0.95fr 1.25fr',
    });
  }

  return `
    <div class="cp-scene cp-scene-counter-surge" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(20 * u)}px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, styleConfig: sc })}
      ${metricsGrid}
      ${chartCard}
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(12 * u)}px;">
        ${tagsHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 8. MEDIA-STAGE: Style-aware artwork showcase + Ken Burns + callouts
// ---------------------------------------------------------------------------
function renderMediaStage(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const stageP = spring(lt, { stiffness: 210, damping: 16, delay: 0.05 });
  const tNorm = clamp(lt / Math.max(duration, 0.5));
  const kbScale = lerp(1.02, 1.1, easeInOutCubic(tNorm)) + beat * 0.012;
  const panX = floatWave(lt, 8 * u, 0.42, 0.4);
  const panY = floatWave(lt, 5 * u, 0.55, 1.2);
  const frameBob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 5 * u, 0.82, 0.2);
  const frameTilt = allowStickersForStyle(sc) ? floatWave(lt, 1.2, 0.5, 0.8) : 0;

  let imgInner = '';
  if (imageUrl) {
    if (crop === 'left') {
      imgInner = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:0;width:200%;height:100%;max-width:none;object-fit:cover;object-position:left center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);transform-origin:25% 50%;" />`;
    } else if (crop === 'right') {
      imgInner = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:-100%;width:200%;height:100%;max-width:none;object-fit:cover;object-position:right center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);transform-origin:75% 50%;" />`;
    } else if (props.fit === 'cover') {
      imgInner = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);" />`;
    } else {
      imgInner = `
        <img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;filter:blur(26px) brightness(0.58) saturate(1.25);opacity:0.88;" />
        <img src="${escapeHtml(imageUrl)}" alt="" style="position:relative;width:100%;height:100%;object-fit:contain;transform:scale(${kbScale.toFixed(4)}) translate3d(${(panX * 0.5).toFixed(1)}px,${(panY * 0.5).toFixed(1)}px,0);filter:drop-shadow(0 18px 36px rgba(0,0,0,0.45));" />
      `;
    }
  } else {
    imgInner = `
      <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(16 * u)}px;background:radial-gradient(circle at 50% 45%, ${alphaColor(accent, 0.25)}, ${sc.palette.codeBg});color:#F8FAFC;">
        ${renderIcon('video', accent, Math.round(70 * u))}
        <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(26 * u)}px;font-weight:800;color:rgba(248,250,252,0.72);">Media Stage Preview</span>
      </div>
    `;
  }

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
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 7 * u, 1.25 + i * 0.15, i * 1.4);
      const wig = allowStickersForStyle(sc) ? wiggle(lt, 2.0, 2.2, i * 0.7) : 0;
      return `
        <div style="position:absolute;left:${clamp(cx, 12, 88).toFixed(1)}%;top:${clamp(cy, 10, 90).toFixed(1)}%;transform:translate(-50%,-50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${(p * (1 + beat * 0.04)).toFixed(3)}) rotate(${wig.toFixed(1)}deg);opacity:${clamp(p * 1.45).toFixed(3)};z-index:5;">
          ${renderStyleTag(label, sc, theme, u, col, { icon: 'sparkle', fontSize: 21, padX: 18, padY: 9 })}
        </div>
      `;
    })
    .join('');

  const pillsHtml = pills
    .slice(0, 6)
    .map((pill, i) => {
      const p = popScale(lt, 0.3 + i * 0.09);
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4 * u, 1.3, i * 0.9);
      const col = palette[i % palette.length];
      const text = typeof pill === 'object' ? pill.label || pill.text : String(pill);
      return `<div style="transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};">
        ${renderStyleTag(text, sc, theme, u, col, { icon: typeof pill === 'object' ? pill.icon : 'sparkle', fontSize: 21, padX: 18, padY: 8 })}
      </div>`;
    })
    .join('');

  const cornerBrackets =
    sc.style === 'kinetic-neon' || sc.style === 'retro-crt'
      ? `
        <div style="position:absolute;left:16px;top:16px;width:28px;height:28px;border-top:4px solid ${accent};border-left:4px solid ${accent};border-radius:4px 0 0 0;z-index:4;"></div>
        <div style="position:absolute;right:16px;top:16px;width:28px;height:28px;border-top:4px solid ${accent};border-right:4px solid ${accent};border-radius:0 4px 0 0;z-index:4;"></div>
        <div style="position:absolute;left:16px;bottom:16px;width:28px;height:28px;border-bottom:4px solid ${accent};border-left:4px solid ${accent};border-radius:0 0 0 4px;z-index:4;"></div>
        <div style="position:absolute;right:16px;bottom:16px;width:28px;height:28px;border-bottom:4px solid ${accent};border-right:4px solid ${accent};border-radius:0 0 4px 0;z-index:4;"></div>
      `
      : '';

  const mediaFrame = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent,
    padding: 0,
    styleAttr: `width:100%;flex:1;min-height:${Math.round((safe.isPortrait ? 500 : isSplit || isEditorial ? 360 : 380) * u)}px;overflow:hidden;background:${sc.palette.codeBg};transform:translate3d(0,${(lerp(34 * u, 0, stageP) + frameBob).toFixed(1)}px,0) scale(${lerp(0.9, 1, stageP).toFixed(3)}) rotate(${frameTilt.toFixed(2)}deg);opacity:${clamp(stageP * 1.4).toFixed(3)};`,
    innerHtml: `
      ${imgInner}
      ${sc.style !== 'swiss-editorial' && sc.style !== 'neo-brutal' ? '<div style="position:absolute;inset:0;box-shadow:inset 0 0 44px rgba(0,0,0,0.38);pointer-events:none;z-index:3;"></div>' : ''}
      ${cornerBrackets}
      ${!isSplit && !isEditorial ? calloutsHtml : ''}
    `,
  });

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge, title: title || 'Visual Spotlight', sub, lt, beat, theme, safe, accent, align: 'left', styleConfig: sc });
    const calloutListHtml = callouts.slice(0, 4).map((c, i) => {
      const label = typeof c === 'object' ? c.text || c.label || c.title || '' : String(c);
      const col = palette[i % palette.length];
      return renderStyleTag(label, sc, theme, u, col, { icon: 'sparkle', fontSize: 19, padX: 14, padY: 7 });
    }).join('');
    const railHtml =
      calloutListHtml || pillsHtml
        ? `<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${calloutListHtml}${pillsHtml}</div>`
        : '';
    return renderSplitContainer({
      className: 'media-stage',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.38 : 0.35,
      textHtml: `${headerHtml}${railHtml}`,
      visualHtml: mediaFrame,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title: title || 'Media Showcase', sub, lt, beat, theme, safe, accent, sc });
    const railCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent,
      padding: `${Math.round(22 * u)}px`,
      styleAttr: `height:100%;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(14 * u)}px;`,
      innerHtml: `
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">ANNOTATIONS</div>
        ${sub ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(23 * u)}px;font-weight:700;color:${theme.text};line-height:1.4;">${escapeHtml(sub)}</div>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">
          ${callouts.slice(0, 4).map((c, i) => renderStyleTag(typeof c === 'object' ? c.text || c.label || '' : String(c), sc, theme, u, palette[i % palette.length], { fontSize: 18, padX: 14, padY: 6 })).join('')}
          ${pillsHtml}
        </div>
      `,
    });
    return renderEditorialContainer({
      className: 'media-stage',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: mediaFrame,
      rightHtml: railCard,
      gridTemplate: '1.42fr 0.78fr',
    });
  }

  return `
    <div class="cp-scene cp-scene-media-stage" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(18 * u)}px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent, styleConfig: sc })}
      ${mediaFrame}
      ${pillsHtml ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(12 * u)}px;width:100%;">${pillsHtml}</div>` : ''}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 9. KINETIC-QUOTE: Style-aware bold typography + highlighter marker sweeps
// ---------------------------------------------------------------------------
function renderKineticQuote(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const leftAlignQuote = isSplit || isEditorial || sc.spec.headerAlignDefault === 'left';

  const step = Math.max(0.28, (duration * 0.56) / Math.max(rawPhrases.length, 1));
  const phrasesHtml = rawPhrases
    .map((pItem, idx) => {
      const isObj = pItem && typeof pItem === 'object';
      const text = isObj ? pItem.text ?? pItem.label ?? '' : String(pItem ?? '');
      const highlight = isObj ? pItem.highlight !== false : idx === rawPhrases.length - 1 || idx % 2 === 1;
      const col = (isObj && pItem.accent) || palette[idx % palette.length];
      const delay = 0.08 + idx * step;
      const sp = spring(lt, { stiffness: 270, damping: 15, delay });
      const brushP = easeOutCubic(remap(lt, delay + 0.12, delay + 0.52));
      const slideX = lerp(idx % 2 === 0 ? -48 * u : 48 * u, 0, sp);
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 3.2 * u, 1.0 + idx * 0.15, idx * 1.1);
      const fontSize = Math.round(
        (safe.isPortrait
          ? rawPhrases.length >= 4
            ? 52
            : 64
          : isSplit || isEditorial
            ? rawPhrases.length >= 4
              ? 40
              : 50
            : rawPhrases.length >= 4
              ? 50
              : 62) * u
      );

      let brushEl = '';
      let textColor = theme.text;
      if (highlight) {
        if (sc.style === 'neo-brutal') {
          const sh = Math.round(5 * u);
          brushEl = `<div style="position:absolute;left:0;top:8%;bottom:4%;width:${(brushP * 100).toFixed(1)}%;border-radius:${styleBadgeRadius(sc, u)}px;background:${col};border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border};box-shadow:${sh}px ${sh}px 0 ${sc.palette.shadowColor};z-index:0;"></div>`;
          textColor = contrastInk(col);
        } else if (sc.style === 'swiss-editorial') {
          brushEl = `<div style="position:absolute;left:0;bottom:2%;height:${Math.round(6 * u)}px;width:${(brushP * 100).toFixed(1)}%;background:${col};z-index:0;"></div>`;
          textColor = theme.text;
        } else if (sc.style === 'retro-crt') {
          const crtCol = theme.isLight ? col : theme.accent2 || col;
          brushEl = `<div style="position:absolute;left:0;top:10%;bottom:6%;width:${(brushP * 100).toFixed(1)}%;border-radius:${styleBadgeRadius(sc, u)}px;background:${alphaColor(crtCol, 0.2)};border:1.5px solid ${crtCol};z-index:0;"></div>`;
          textColor = theme.isLight ? '#111827' : crtCol;
        } else if (sc.style === 'keynote-aurora') {
          brushEl = `<div style="position:absolute;left:0;top:14%;bottom:8%;width:${(brushP * 100).toFixed(1)}%;border-radius:999px;background:${alphaColor(col, theme.isLight ? 0.16 : 0.28)};${styleBlurCss(sc, u)}z-index:0;"></div>`;
          textColor = theme.text;
        } else {
          brushEl = `<div style="position:absolute;left:0;top:14%;bottom:8%;width:${(brushP * 100).toFixed(1)}%;border-radius:${Math.round(16 * u)}px;background:linear-gradient(90deg, ${alphaColor(col, theme.isLight ? 0.28 : 0.88)}, ${alphaColor(theme.accent2, theme.isLight ? 0.22 : 0.78)});transform:skewX(-6deg);box-shadow:0 10px 30px ${alphaColor(col, 0.35)};z-index:0;"></div>`;
          textColor = theme.isLight ? theme.text : contrastInk(col);
        }
      }

      return `
        <div style="position:relative;display:inline-flex;align-items:center;justify-content:${leftAlignQuote ? 'flex-start' : 'center'};padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;transform:translate3d(${slideX.toFixed(1)}px,${bob.toFixed(1)}px,0) scale(${(lerp(0.88, 1, sp) * (highlight ? 1 + beat * 0.03 : 1)).toFixed(3)});opacity:${clamp(sp * 1.45).toFixed(3)};max-width:100%;">
          ${brushEl}
          <span style="position:relative;z-index:1;font-family:${sc.style === 'retro-crt' ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${fontSize}px;font-weight:950;line-height:1.22;letter-spacing:-0.02em;color:${textColor};text-align:${leftAlignQuote ? 'left' : 'center'};">
            ${escapeHtml(text)}
          </span>
        </div>
      `;
    })
    .join('');

  // Floating decorative icons ONLY when allowStickersForStyle(sc) in center mode
  const iconSpots = [
    { x: 10, y: 18 },
    { x: 90, y: 22 },
    { x: 12, y: 80 },
    { x: 88, y: 78 },
  ];
  const floatingIcons =
    allowStickersForStyle(sc) && !isSplit && !isEditorial
      ? icons
          .slice(0, 4)
          .map((ic, i) => {
            const spot = iconSpots[i % iconSpots.length];
            const p = popScale(lt, 0.2 + i * 0.12);
            const bob = floatWave(lt, 12 * u, 1.15 + i * 0.15, i * 1.6);
            const rot = wiggle(lt, 10, 1.4, i);
            const col = palette[i % palette.length];
            return `
              <div style="position:absolute;left:${spot.x}%;top:${spot.y}%;transform:translate(-50%,-50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${(p * (1 + beat * 0.08)).toFixed(3)}) rotate(${rot.toFixed(1)}deg);opacity:${clamp(p * 1.4).toFixed(3)};width:${Math.round(62 * u)}px;height:${Math.round(62 * u)}px;border-radius:${styleRadius(sc, u, 0.78)}px;background:${sc.palette.surfaceStrong};border:${styleBorderWidth(sc, u)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : alphaColor(col, 0.75)};display:flex;align-items:center;justify-content:center;box-shadow:${getStyleShadowCss(sc, theme, u, col)};pointer-events:none;">
                ${renderIcon(ic, col, Math.round(30 * u))}
              </div>
            `;
          })
          .join('')
      : '';

  const authP = popScale(lt, Math.min(duration * 0.58, 1.1));
  const quoteBob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 7 * u, 0.7, 0.3);
  const authorHtml = author
    ? `<div style="margin-top:${Math.round(10 * u)}px;transform:scale(${authP.toFixed(3)});opacity:${clamp(authP * 1.4).toFixed(3)};">
        ${renderStyleTag(`— ${author}`, sc, theme, u, theme.accent, { fontSize: 22, padX: 24, padY: 10 })}
      </div>`
    : '';

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge: badge || 'QUOTE', title: '', sub: '', lt, beat, theme, safe, accent: theme.accent, align: 'left', styleConfig: sc });
    const quoteGlyphCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent,
      padding: `${Math.round(26 * u)}px`,
      styleAttr: 'width:100%;display:flex;flex-direction:column;gap:14px;',
      innerHtml: `
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(120 * u)}px;font-weight:950;line-height:0.8;color:${theme.accent};">${sc.style === 'retro-crt' ? '&gt;&gt;' : '“'}</div>
        ${authorHtml}
      `,
    });
    return renderSplitContainer({
      className: 'kinetic-quote',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.36 : 0.34,
      textHtml: `${headerHtml}${quoteGlyphCard}`,
      visualHtml: `<div style="display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(14 * u)}px;width:100%;">${phrasesHtml}</div>`,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({
      badge: badge || 'PULL QUOTE',
      title: '',
      sub: '',
      lt,
      beat,
      theme,
      safe,
      accent: theme.accent,
      sc,
    });
    const attrCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent2,
      padding: `${Math.round(24 * u)}px`,
      styleAttr: 'height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:16px;',
      innerHtml: `
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(140 * u)}px;font-weight:950;line-height:0.75;color:${alphaColor(theme.accent, 0.35)};">${sc.style === 'retro-crt' ? '&gt;_' : '”'}</div>
        ${authorHtml || `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:700;color:${theme.muted};">EDITORIAL NOTE</div>`}
      `,
    });
    return renderEditorialContainer({
      className: 'kinetic-quote',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: `<div style="display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(14 * u)}px;">${phrasesHtml}</div>`,
      rightHtml: attrCard,
      gridTemplate: '1.46fr 0.72fr',
    });
  }

  const openMark = sc.style === 'retro-crt' ? '&gt;&gt;' : '“';
  const closeMark = sc.style === 'retro-crt' ? '&lt;&lt;' : '”';

  return `
    <div class="cp-scene cp-scene-kinetic-quote" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:${leftAlignQuote ? 'flex-start' : 'center'};justify-content:center;gap:${Math.round(20 * u)}px;">
      <div style="position:absolute;left:4%;top:6%;font-family:${sc.spec.fontDisplay};font-size:${Math.round((sc.style === 'retro-crt' ? 120 : 200) * u)}px;font-weight:950;line-height:0.8;color:${alphaColor(theme.accent, 0.14)};transform:translateY(${quoteBob.toFixed(1)}px);pointer-events:none;user-select:none;">${openMark}</div>
      <div style="position:absolute;right:4%;bottom:6%;font-family:${sc.spec.fontDisplay};font-size:${Math.round((sc.style === 'retro-crt' ? 120 : 200) * u)}px;font-weight:950;line-height:0.8;color:${alphaColor(theme.accent2, 0.14)};transform:translateY(${(-quoteBob).toFixed(1)}px);pointer-events:none;user-select:none;">${closeMark}</div>
      ${floatingIcons}
      ${renderTopHeader({ badge, title: '', sub: '', lt, beat, theme, safe, accent: theme.accent, styleConfig: sc })}
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:${leftAlignQuote ? 'flex-start' : 'center'};justify-content:center;gap:${Math.round(18 * u)}px;max-width:96%;">
        ${phrasesHtml}
      </div>
      ${authorHtml}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 10. CTA-FINALE: Style-aware project card + typewriter command + CTA button
// ---------------------------------------------------------------------------
function renderCtaFinale(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const showSparkles = allowSparklesForStyle(sc);

  const cardP = spring(lt, { stiffness: 210, damping: 15, delay: 0.04 });
  const cardBob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 6 * u, 0.9, 0.3);
  const rotX = sc.style === 'kinetic-neon' ? floatWave(lt, 2.4, 0.6, 0.5) : 0;
  const rotY = sc.style === 'kinetic-neon' ? floatWave(lt, 3.0, 0.5, 1.3) : 0;

  const typeT = clamp(remap(lt, 0.25, Math.min(duration * 0.52, 1.45)));
  const typedCmd = command.slice(0, Math.floor(command.length * typeT));
  const cursorOn = Math.floor(lt * 5.5) % 2 === 0 || typeT < 1;
  const borderSweep = ((lt * 70) % 200) - 50;

  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA'];
  const badgesHtml = badges
    .slice(0, 6)
    .map((b, i) => {
      const p = popScale(lt, 0.32 + i * 0.09);
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4 * u, 1.35 + i * 0.1, i * 1.1);
      const col = palette[i % palette.length];
      const text = typeof b === 'object' ? b.label || b.text : String(b);
      return `<div style="transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)});opacity:${clamp(p * 1.5).toFixed(3)};">
        ${renderStyleTag(text, sc, theme, u, col, { icon: 'sparkle', fontSize: isSplit ? 19 : 21, padX: 16, padY: 8 })}
      </div>`;
    })
    .join('');

  const ctaP = popScale(lt, 0.52);
  const ctaPulse = sc.style === 'swiss-editorial' ? 1 : 1 + beat * 0.055 + Math.sin(lt * 4.5) * 0.018;
  const glareX = ((lt * 90) % 220) - 60;
  const logoP = popScale(lt, 0.08);
  const logoRot = allowStickersForStyle(sc) ? wiggle(lt, 5, 1.2, 0.4) : 0;

  const emblemBox = `
    <div style="width:${Math.round((isSplit ? 74 : 84) * u)}px;height:${Math.round((isSplit ? 74 : 84) * u)}px;border-radius:${styleRadius(sc, u)}px;background:${sc.style === 'retro-crt' ? sc.palette.codeBg : `linear-gradient(135deg, ${theme.accent}, ${theme.accent2})`};border:${styleBorderWidth(sc, u)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : sc.style === 'retro-crt' ? theme.accent2 : 'transparent'};box-shadow:${getStyleShadowCss(sc, theme, u, theme.accent)};display:flex;align-items:center;justify-content:center;transform:scale(${(logoP * (1 + beat * 0.05)).toFixed(3)}) rotate(${logoRot.toFixed(1)}deg);">
      ${renderIcon(props.logo || props.icon || 'rocket', sc.style === 'retro-crt' ? theme.accent2 : contrastInk(theme.accent), Math.round((isSplit ? 38 : 44) * u))}
    </div>
  `;

  const cmdOuterBorder = sc.spec.useGlow
    ? `padding:3px;border-radius:${styleRadius(sc, u, 0.85)}px;background:linear-gradient(90deg, ${theme.accent}, ${theme.accent2} ${borderSweep.toFixed(0)}%, ${theme.accent3});box-shadow:0 14px 36px ${alphaColor(theme.accent, 0.28)};`
    : `padding:0;border-radius:${styleRadius(sc, u, 0.85)}px;border:${styleBorderWidth(sc, u)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : sc.palette.borderStrong};box-shadow:${getStyleShadowCss(sc, theme, u, theme.accent, { darkSurface: true })};`;

  const cmdBox = `
    <div style="position:relative;width:100%;${cmdOuterBorder}">
      <div style="display:block;text-align:${isSplit || isEditorial ? 'left' : 'center'};padding:${Math.round(16 * u)}px ${Math.round(20 * u)}px;border-radius:${Math.max(4, styleRadius(sc, u, 0.75) - 2)}px;background:${sc.palette.codeBg};font-family:${sc.spec.fontMono};font-size:${Math.round((command.length > 42 ? 20 : command.length > 32 ? 22 : safe.isPortrait ? 25 : isSplit ? 22 : 26) * u)}px;font-weight:800;line-height:1.42;color:#F8FAFC;overflow-wrap:break-word;word-break:normal;">
        <span style="color:${theme.accent2};margin-right:${Math.round(10 * u)}px;">$</span><span style="color:${theme.accent3};">${escapeHtml(typedCmd)}</span><span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(11 * u)}px;height:${Math.round(24 * u)}px;border-radius:2px;background:${theme.accent};opacity:${cursorOn ? 1 : 0.12};"></span>
      </div>
    </div>
  `;

  const ctaBtnShadow = getStyleShadowCss(sc, theme, u, theme.accent, { strong: true });
  const ctaBtnRadius = styleBadgeRadius(sc, u);
  const ctaBtnBg =
    sc.style === 'swiss-editorial'
      ? sc.palette.ink
      : sc.style === 'retro-crt'
        ? sc.palette.codeBg
        : sc.style === 'neo-brutal'
          ? theme.accent
          : `linear-gradient(135deg, ${theme.accent}, ${theme.accent2})`;
  const ctaBtnFg =
    sc.style === 'swiss-editorial'
      ? theme.isLight
        ? '#FFFFFF'
        : '#090B12'
      : sc.style === 'retro-crt'
        ? theme.isLight
          ? '#F8FAFC'
          : theme.accent2
        : contrastInk(theme.accent);
  const ctaBtnBorder =
    sc.style === 'neo-brutal'
      ? `${styleBorderWidth(sc, u)}px solid ${sc.palette.border}`
      : sc.style === 'retro-crt'
        ? `2px solid ${theme.accent2}`
        : 'none';
  const showGlare = sc.style === 'kinetic-neon' || sc.style === 'keynote-aurora';

  const ctaButtonBlock = `
    <div style="display:flex;flex-direction:column;align-items:${isSplit || isEditorial ? 'flex-start' : 'center'};gap:${Math.round(10 * u)}px;margin-top:${Math.round(4 * u)}px;">
      <div style="position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${Math.round(16 * u)}px ${Math.round(36 * u)}px;border-radius:${ctaBtnRadius}px;background:${ctaBtnBg};border:${ctaBtnBorder};color:${ctaBtnFg};font-family:${sc.style === 'retro-crt' ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 29 : isSplit ? 25 : 27) * u)}px;font-weight:950;box-shadow:${ctaBtnShadow};transform:scale(${(ctaP * ctaPulse).toFixed(3)});opacity:${clamp(ctaP * 1.5).toFixed(3)};">
        ${showGlare ? `<div style="position:absolute;top:-20%;left:${glareX.toFixed(1)}%;width:30%;height:150%;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.42), transparent);transform:rotate(22deg);pointer-events:none;"></div>` : ''}
        ${renderIcon('github', ctaBtnFg, Math.round(28 * u))}
        <span>${sc.style === 'retro-crt' ? `[ ${escapeHtml(cta)} ]` : escapeHtml(cta)}</span>
      </div>
      ${repo ? `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(21 * u)}px;font-weight:700;color:${theme.accent2};opacity:${clamp(ctaP * 1.4).toFixed(3)};">${escapeHtml(repo)}</div>` : ''}
    </div>
  `;

  if (isSplit) {
    const leftText = `
      <div style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:${Math.round(16 * u)}px;">
        ${emblemBox}
        ${renderStyleTag(badge, sc, theme, u, theme.accent2, { fontSize: 19, padX: 16, padY: 6 })}
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isSquare ? 50 : 58) * u)}px;font-weight:950;line-height:1.08;letter-spacing:-0.025em;color:${theme.text};">${escapeHtml(title)}</div>
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(23 * u)}px;font-weight:600;color:${theme.muted};line-height:1.38;">${escapeHtml(sub)}</div>
        <div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${badgesHtml}</div>
      </div>
    `;
    const actionPanel = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent,
      padding: `${Math.round(28 * u)}px`,
      styleAttr: `width:100%;display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(22 * u)}px;transform:translate3d(0,${(lerp(36 * u, 0, cardP) + cardBob).toFixed(1)}px,0) scale(${lerp(0.9, 1, cardP).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};`,
      innerHtml: `
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">QUICK START</div>
        ${cmdBox}
        ${ctaButtonBlock}
      `,
    });
    return renderSplitContainer({
      className: 'cta-finale',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.44 : 0.42,
      textHtml: leftText,
      visualHtml: actionPanel,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, sc });
    const leftPanel = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent,
      padding: `${Math.round(24 * u)}px`,
      styleAttr: 'height:100%;display:flex;flex-direction:column;justify-content:center;gap:18px;',
      innerHtml: `
        ${cmdBox}
        <div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${badgesHtml}</div>
      `,
    });
    const rightPanel = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent2,
      padding: `${Math.round(24 * u)}px`,
      styleAttr: 'height:100%;display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;gap:18px;',
      innerHtml: `
        ${emblemBox}
        ${ctaButtonBlock}
      `,
    });
    return renderEditorialContainer({
      className: 'cta-finale',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: leftPanel,
      rightHtml: rightPanel,
      gridTemplate: '1.3fr 0.9fr',
    });
  }

  const cardInner = `
    ${showSparkles ? renderSparkleStar(10, 14, Math.round(28 * u), theme.accent2, lt, 0.1) : ''}
    ${showSparkles ? renderSparkleStar(90, 18, Math.round(26 * u), theme.accent3, lt, 0.6) : ''}
    ${showSparkles ? renderSparkleStar(88, 84, Math.round(24 * u), theme.accent, lt, 1.1) : ''}
    <div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(12 * u)}px;">
      ${emblemBox}
      ${renderStyleTag(badge, sc, theme, u, theme.accent2, { fontSize: 19, padX: 18, padY: 6 })}
    </div>
    <div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(10 * u)}px;">
      <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 64 : 60) * u)}px;font-weight:950;line-height:1.1;letter-spacing:-0.025em;color:${theme.text};">
        ${escapeHtml(title)}
      </div>
      <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 26 : 24) * u)}px;font-weight:600;color:${theme.muted};max-width:92%;line-height:1.38;">
        ${escapeHtml(sub)}
      </div>
    </div>
    ${cmdBox}
    <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(10 * u)}px;width:100%;">
      ${badgesHtml}
    </div>
    ${ctaButtonBlock}
  `;

  const heroCard = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: theme.accent,
    radiusScale: 1.2,
    padding: `${Math.round((safe.isPortrait ? 40 : 34) * u)}px ${Math.round(32 * u)}px`,
    styleAttr: `width:${safe.isPortrait ? '100%' : '82%'};display:flex;flex-direction:column;align-items:center;text-align:center;gap:${Math.round(22 * u)}px;overflow:hidden;transform:translate3d(0,${(lerp(44 * u, 0, cardP) + cardBob).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.86, 1, cardP).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};`,
    innerHtml: cardInner,
  });

  return `
    <div class="cp-scene cp-scene-cta-finale" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1300px;">
      ${heroCard}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 11. CODE-DIFF: Style-aware syntax-highlighted animated diff window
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
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const totalLines = beforeLines.length + afterLines.length;
  const maxLineLen = Math.max(12, ...beforeLines.map((l) => String(l).length), ...afterLines.map((l) => String(l).length));
  const codeFontSize = Math.round(
    (safe.isPortrait
      ? maxLineLen > 48
        ? 17
        : maxLineLen > 38
          ? 20
          : totalLines > 8
            ? 20
            : 22
      : isSplit || isEditorial
        ? maxLineLen > 54
          ? 16
          : 19
        : maxLineLen > 68
          ? 19
          : totalLines > 9
            ? 20
            : 22) * u
  );
  const linePadV = Math.round((totalLines > 8 ? 6 : 9) * u);
  const lineRadius = Math.max(3, styleRadius(sc, u, 0.38));

  const enterP = spring(lt, { stiffness: 220, damping: 16, delay: 0.04 });
  const rotX = sc.style === 'kinetic-neon' ? lerp(12, 0, enterP) + floatWave(lt, 1.8, 0.55, 0.2) : 0;
  const rotY = sc.style === 'kinetic-neon' ? lerp(-10, 0, enterP) + floatWave(lt, 2.4, 0.45, 0.9) : 0;
  const bobY = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4.5 * u, 0.85, 0.5);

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
      const slideX = lerp(-24 * u, 0, sp);
      const strikeGlow = sc.spec.useGlow ? `box-shadow:0 0 12px ${theme.danger};` : '';
      return `
        <div style="position:relative;display:flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${linePadV}px ${Math.round(16 * u)}px;border-radius:${lineRadius}px;background:${alphaColor(theme.danger, 0.14)};border-left:4px solid ${alphaColor(theme.danger, 0.88)};font-family:${sc.spec.fontMono};font-size:${codeFontSize}px;line-height:1.4;color:#F1F5F9;transform:translate3d(${slideX.toFixed(1)}px,0,0);opacity:${(clamp(sp * 1.4) * dimOpacity).toFixed(3)};overflow:hidden;">
          <span style="color:${theme.danger};font-weight:900;width:${Math.round(22 * u)}px;text-align:center;flex-shrink:0;">−</span>
          <span style="position:relative;flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:break-word;">${highlightCodeLine(line, theme)}<span style="position:absolute;left:0;top:50%;transform:translateY(-50%);height:${Math.round(3 * u)}px;width:${(strikeP * 100).toFixed(1)}%;background:${theme.danger};${strikeGlow}border-radius:999px;pointer-events:none;"></span></span>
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
      const slideX = lerp(30 * u, 0, clamp(sp, 0, 1.15));
      const isLast = i === afterLines.length - 1;
      const glowPulse = isLast ? 0.22 + beat * 0.12 : 0.16;
      const insetGlow = sc.spec.useGlow ? `box-shadow:inset 4px 0 22px ${alphaColor(theme.success, 0.22)};` : '';
      return `
        <div style="position:relative;display:flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${linePadV}px ${Math.round(16 * u)}px;border-radius:${lineRadius}px;background:${alphaColor(theme.success, glowPulse)};border-left:4px solid ${theme.success};${insetGlow}font-family:${sc.spec.fontMono};font-size:${codeFontSize}px;line-height:1.4;color:#F8FAFC;transform:translate3d(${slideX.toFixed(1)}px,0,0) scale(${(visible ? lerp(0.92, 1, clamp(sp, 0, 1.06)) : 0.92).toFixed(3)});opacity:${visible ? clamp(sp * 1.5).toFixed(3) : '0'};overflow:hidden;">
          <span style="color:${theme.success};font-weight:950;width:${Math.round(22 * u)}px;text-align:center;flex-shrink:0;">+</span>
          <span style="flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:break-word;">${highlightCodeLine(line, theme)}${
            isLast && visible
              ? `<span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(10 * u)}px;height:${Math.round(codeFontSize * 1.06)}px;border-radius:2px;background:${theme.success};opacity:${cursorOn ? 1 : 0.15};"></span>`
              : ''
          }</span>
        </div>
      `;
    })
    .join('');

  const sumDelay = Math.max(afterEnd + 0.06, duration * 0.7);
  const sumP = popScale(lt, sumDelay);
  const sumBob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4 * u, 1.35, 0.7);
  const sheenX = ((lt * 44) % 160) - 30;
  const showSheen = sc.spec.useGlow || sc.style === 'keynote-aurora';
  const statBr = Math.max(4, styleBadgeRadius(sc, u));

  const rightStats = `
    <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:900;">
      <span style="padding:${Math.round(3 * u)}px ${Math.round(9 * u)}px;border-radius:${statBr}px;background:${alphaColor(theme.danger, 0.2)};color:${theme.danger};">-${beforeLines.length}</span>
      <span style="padding:${Math.round(3 * u)}px ${Math.round(9 * u)}px;border-radius:${statBr}px;background:${alphaColor(theme.success, 0.22)};color:${theme.success};">+${afterLines.length}</span>
      <span style="padding:${Math.round(3 * u)}px ${Math.round(9 * u)}px;border-radius:${statBr}px;background:rgba(255,255,255,0.08);color:rgba(248,250,252,0.74);">${escapeHtml(lang)}</span>
    </div>
  `;

  const diffWindow = renderDarkWindow({
    sc,
    theme,
    u,
    accentCol: theme.success,
    transform: `translate3d(0,${(lerp(36 * u, 0, enterP) + bobY).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.89, 1, enterP).toFixed(3)})`,
    opacity: clamp(enterP * 1.45).toFixed(3),
    styleAttr: `width:${effLayout === 'center' && !safe.isPortrait ? '88%' : '100%'};`,
    innerHtml: `
      ${showSheen ? `<div style="position:absolute;top:-30%;left:${sheenX.toFixed(1)}%;width:22%;height:170%;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.055), transparent);transform:rotate(20deg);pointer-events:none;z-index:2;"></div>` : ''}
      ${renderWindowChrome({ title: filename, rightHtml: rightStats, sc, theme, u, accentCol: theme.success, lt, darkSurface: true })}
      <div style="padding:${Math.round((isSplit ? 16 : 20) * u)}px;display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">
        ${beforeHtml}
        <div style="height:1px;margin:${Math.round(4 * u)}px 0;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent);"></div>
        ${afterHtml}
      </div>
    `,
  });

  const summaryPill = summary
    ? `<div style="display:inline-block;transform:translate3d(0,${sumBob.toFixed(1)}px,0) scale(${(sumP * (1 + beat * 0.04)).toFixed(3)});opacity:${clamp(sumP * 1.5).toFixed(3)};">
        ${renderStyleTag(summary, sc, theme, u, theme.success, { icon: 'sparkle', fontSize: isSplit ? 22 : 25, padX: 26, padY: 12, solid: true })}
      </div>`
    : '';

  const diffMetaCard = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: theme.success,
    padding: `${Math.round(20 * u)}px`,
    styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;`,
    innerHtml: `
      <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">${escapeHtml(filename)} · ${escapeHtml(lang)}</div>
      <div style="display:flex;gap:${Math.round(12 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(28 * u)}px;font-weight:900;">
        <span style="color:${theme.danger};">-${beforeLines.length}</span>
        <span style="color:${theme.success};">+${afterLines.length}</span>
      </div>
      ${summaryPill}
    `,
  });

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge, title: title || 'Code Diff', sub, lt, beat, theme, safe, accent: theme.success, align: 'left', styleConfig: sc });
    return renderSplitContainer({
      className: 'code-diff',
      safe,
      layout: effLayout,
      u,
      textRatio: safe.isSquare ? 0.38 : 0.35,
      textHtml: `${headerHtml}${diffMetaCard}`,
      visualHtml: diffWindow,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title: title || 'Code Diff', sub, lt, beat, theme, safe, accent: theme.success, sc });
    return renderEditorialContainer({
      className: 'code-diff',
      safe,
      u,
      mastheadHtml: masthead,
      leftHtml: diffWindow,
      rightHtml: diffMetaCard,
      gridTemplate: '1.48fr 0.72fr',
    });
  }

  return `
    <div class="cp-scene cp-scene-code-diff" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1300px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.success, styleConfig: sc })}
      ${diffWindow}
      ${summaryPill ? `<div style="margin-top:${Math.round(20 * u)}px;">${summaryPill}</div>` : ''}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 12. TIMELINE-STEPS: Style-aware SVG roadmap spine + milestone cards
// ---------------------------------------------------------------------------
function renderTimelineSteps(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig, layout } = ctx;
  const sc = styleConfig || resolveStyleConfig(null, theme);
  const effLayout = getEffectiveLayout(layout, safe);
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
            { step: '01', title: 'Write JSON', desc: 'Pick from 18 bouncy kinetic scene presets', icon: 'code' },
            { step: '02', title: 'Auto Voice + Beats', desc: 'Voiceover reflows timing & syncs beat energy', icon: 'music' },
            { step: '03', title: 'Preview Live', desc: 'Scrub timeline & edit live in CodePop Studio', icon: 'sparkle' },
            { step: '04', title: 'Export 60fps', desc: 'Ship crisp MP4, compact GIF & .srt captions', icon: 'rocket' },
          ];
  const steps = rawSteps.slice(0, 6);
  const count = steps.length;
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC', '#FF7B54'];

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const spineStart = 0.1;
  const spineEnd = Math.max(0.9, duration * 0.78);
  const spineProg = easeInOutCubic(remap(lt, spineStart, spineEnd));
  const useVertical = safe.isPortrait || (safe.isSquare && count >= 4 && !isEditorial);

  if (useVertical) {
    const compact = count >= 5 || (isSplit && safe.isSquare);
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
        const checkInk = contrastInk(theme.success);

        return `
          <g transform="translate(45, ${cy.toFixed(1)})">
            ${sc.spec.useGlow ? `<circle r="${ringPulse.toFixed(1)}" fill="${alphaColor(col, reached ? 0.24 : 0.08)}"/>` : ''}
            <circle r="21" fill="${done ? theme.success : sc.palette.surfaceStrong}" stroke="${done ? theme.success : col}" stroke-width="${sc.style === 'neo-brutal' ? 4 : 3.2}" transform="scale(${clamp(nodePop, 0.2, 1.25).toFixed(3)})"/>
            ${
              done
                ? `<g transform="scale(${checkPop.toFixed(3)})"><path d="M -8 0 L -2 6 L 9 -6" fill="none" stroke="${checkInk}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`
                : `<text y="7" text-anchor="middle" fill="${theme.text}" font-size="18" font-weight="900" font-family="${sc.spec.fontMono}">${escapeHtml(s.step || String(i + 1))}</text>`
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
        const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 3 * u, 1.05 + (i % 3) * 0.15, i * 1.1);
        const slideX = lerp(38 * u, 0, p);
        const stepLabel = s.step || `STEP ${String(i + 1).padStart(2, '0')}`;

        return renderCardFrame({
          styleConfig: sc,
          theme,
          safe,
          accent: done ? col : undefined,
          padding: `${Math.round((compact ? 12 : 18) * u)}px ${Math.round(20 * u)}px`,
          styleAttr: `flex:1;min-height:0;display:flex;align-items:center;gap:${Math.round((compact ? 12 : 16) * u)}px;transform:translate3d(${slideX.toFixed(1)}px,${bob.toFixed(1)}px,0) scale(${lerp(0.88, 1, p).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};`,
          innerHtml: `
            <div style="width:${Math.round((compact ? 48 : 58) * u)}px;height:${Math.round((compact ? 48 : 58) * u)}px;border-radius:${styleRadius(sc, u, 0.6)}px;background:${alphaColor(col, 0.2)};border:${styleBorderWidth(sc, u, 0.8)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : alphaColor(col, 0.65)};display:flex;align-items:center;justify-content:center;flex-shrink:0;transform:scale(${(1 + (done ? beat * 0.05 : 0)).toFixed(3)});">
              ${renderIcon(s.icon || 'sparkle', col, Math.round((compact ? 24 : 28) * u))}
            </div>
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:${Math.round(4 * u)}px;">
              <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;flex-wrap:wrap;">
                ${renderStyleTag(stepLabel, sc, theme, u, col, { fontSize: 15, padX: 9, padY: 2 })}
                <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 23 : 28) * u)}px;font-weight:900;color:${theme.text};line-height:1.18;">${escapeHtml(s.title || `Step ${i + 1}`)}</span>
              </div>
              ${s.desc || s.subtitle ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 18 : 22) * u)}px;font-weight:600;color:${theme.muted};line-height:1.3;">${escapeHtml(s.desc || s.subtitle)}</div>` : ''}
            </div>
          `,
        });
      })
      .join('');

    const verticalVisual = `
      <div style="position:relative;width:100%;flex:1;min-height:0;display:flex;align-items:stretch;gap:${Math.round(14 * u)}px;">
        <div style="width:${Math.round(74 * u)}px;flex-shrink:0;display:flex;">
          <svg viewBox="0 0 ${vbW} ${vbH}" preserveAspectRatio="none" style="width:100%;height:100%;overflow:visible;">
            <defs>
              <linearGradient id="ts-vgrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="${theme.accent}"/>
                <stop offset="50%" stop-color="${theme.accent2}"/>
                <stop offset="100%" stop-color="${theme.success}"/>
              </linearGradient>
            </defs>
            <line x1="45" y1="${yStart.toFixed(1)}" x2="45" y2="${yEnd.toFixed(1)}" stroke="${sc.palette.border}" stroke-width="6" stroke-linecap="round"/>
            <line x1="45" y1="${yStart.toFixed(1)}" x2="45" y2="${yEnd.toFixed(1)}" stroke="url(#ts-vgrad)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${spineLen.toFixed(1)}" stroke-dashoffset="${(spineLen * (1 - spineProg)).toFixed(1)}"/>
            ${sc.spec.useGlow ? `<circle cx="45" cy="${tipY.toFixed(1)}" r="${(12 + beat * 5).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.38)}"/>` : ''}
            <circle cx="45" cy="${tipY.toFixed(1)}" r="6" fill="${theme.isLight ? sc.palette.ink : '#FFFFFF'}"/>
            ${nodesSvg}
          </svg>
        </div>
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.round((compact ? 10 : 16) * u)}px;">
          ${cardsHtml}
        </div>
      </div>
    `;

    if (isSplit) {
      const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, align: 'left', styleConfig: sc });
      return renderSplitContainer({
        className: 'timeline-steps',
        safe,
        layout: effLayout,
        u,
        textRatio: 0.36,
        textHtml: headerHtml,
        visualHtml: verticalVisual,
      });
    }

    return `
      <div class="cp-scene cp-scene-timeline-steps" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;">
        ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, styleConfig: sc })}
        ${verticalVisual}
      </div>
    `;
  }

  // Horizontal Spine + Milestone Cards (16:9 & light 1:1, plus split/editorial horizontal!)
  const vbW = 1600;
  const vbH = 124;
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
      const checkInk = contrastInk(theme.success);

      return `
        <g transform="translate(${cx.toFixed(1)}, 54)">
          <line x1="0" y1="24" x2="0" y2="${(24 + 48 * stemP).toFixed(1)}" stroke="${col}" stroke-width="3.5" stroke-dasharray="6 5" opacity="${(stemP * 0.85).toFixed(2)}"/>
          ${sc.spec.useGlow ? `<circle r="${ringR.toFixed(1)}" fill="${alphaColor(col, reached ? 0.26 : 0.08)}"/>` : ''}
          <circle r="24" fill="${done ? theme.success : sc.palette.surfaceStrong}" stroke="${done ? theme.success : col}" stroke-width="${sc.style === 'neo-brutal' ? 4.5 : 3.6}" transform="scale(${clamp(nodePop, 0.2, 1.25).toFixed(3)})"/>
          ${
            done
              ? `<g transform="scale(${checkPop.toFixed(3)})"><path d="M -9 0 L -2 7 L 10 -7" fill="none" stroke="${checkInk}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g>`
              : `<text y="8" text-anchor="middle" fill="${theme.text}" font-size="20" font-weight="900" font-family="${sc.spec.fontMono}">${escapeHtml(s.step || String(i + 1))}</text>`
          }
        </g>
      `;
    })
    .join('');

  const dense = count >= 5 || isSplit;
  const cardsHtml = steps
    .map((s, i) => {
      const col = s.accent || s.color || palette[i % palette.length];
      const frac = count === 1 ? 0 : i / (count - 1);
      const reachTime = lerp(spineStart, spineEnd, frac);
      const p = spring(lt, { stiffness: 250, damping: 16, delay: Math.max(0.04, reachTime - 0.03) });
      const done = lt >= reachTime + 0.14;
      const bob = sc.style === 'swiss-editorial' ? 0 : floatWave(lt, 4 * u, 1.0 + i * 0.14, i * 1.15);
      const liftY = lerp(34 * u, 0, p);
      const stepLabel = s.step || `STEP ${String(i + 1).padStart(2, '0')}`;

      return renderCardFrame({
        styleConfig: sc,
        theme,
        safe,
        accent: done ? col : undefined,
        padding: `${Math.round((dense ? 18 : 24) * u)}px ${Math.round((dense ? 16 : 22) * u)}px`,
        styleAttr: `display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(12 * u)}px;transform:translate3d(0,${(liftY + bob).toFixed(1)}px,0) scale(${lerp(0.88, 1, p).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};`,
        innerHtml: `
          <div style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;">
            <div style="width:${Math.round((dense ? 46 : 58) * u)}px;height:${Math.round((dense ? 46 : 58) * u)}px;border-radius:${styleRadius(sc, u, 0.6)}px;background:${alphaColor(col, 0.2)};border:${styleBorderWidth(sc, u, 0.8)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : alphaColor(col, 0.7)};display:flex;align-items:center;justify-content:center;transform:scale(${(1 + (done ? beat * 0.05 : 0)).toFixed(3)});">
              ${renderIcon(s.icon || 'sparkle', col, Math.round((dense ? 24 : 30) * u))}
            </div>
            ${renderStyleTag(stepLabel, sc, theme, u, col, { fontSize: 15, padX: 10, padY: 3 })}
          </div>
          <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((dense ? 22 : 28) * u)}px;font-weight:950;color:${theme.text};line-height:1.2;">${escapeHtml(s.title || `Step ${i + 1}`)}</div>
          ${s.desc || s.subtitle ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((dense ? 17 : 21) * u)}px;font-weight:600;color:${theme.muted};line-height:1.35;">${escapeHtml(s.desc || s.subtitle)}</div>` : ''}
        `,
      });
    })
    .join('');

  const spineBlock = `
    <div style="width:100%;height:${Math.round((isSplit ? 96 : 114) * u)}px;flex-shrink:0;">
      <svg viewBox="0 0 ${vbW} ${vbH}" style="width:100%;height:100%;overflow:visible;">
        <defs>
          <linearGradient id="ts-hgrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="${theme.accent}"/>
            <stop offset="50%" stop-color="${theme.accent2}"/>
            <stop offset="100%" stop-color="${theme.success}"/>
          </linearGradient>
        </defs>
        <line x1="${xStart.toFixed(1)}" y1="54" x2="${xEnd.toFixed(1)}" y2="54" stroke="${sc.palette.border}" stroke-width="7" stroke-linecap="round"/>
        <line x1="${xStart.toFixed(1)}" y1="54" x2="${xEnd.toFixed(1)}" y2="54" stroke="url(#ts-hgrad)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${spineLen.toFixed(1)}" stroke-dashoffset="${(spineLen * (1 - spineProg)).toFixed(1)}"/>
        ${sc.spec.useGlow ? `<circle cx="${tipX.toFixed(1)}" cy="54" r="${(14 + beat * 6).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.4)}"/>` : ''}
        <circle cx="${tipX.toFixed(1)}" cy="54" r="7" fill="${theme.isLight ? sc.palette.ink : '#FFFFFF'}"/>
        ${nodesSvg}
      </svg>
    </div>
  `;

  if (isSplit) {
    const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, align: 'left', styleConfig: sc });
    const progressCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: theme.accent2,
      padding: `${Math.round(16 * u)}px`,
      styleAttr: 'width:100%;display:flex;align-items:center;justify-content:space-between;',
      innerHtml: `
        <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(17 * u)}px;font-weight:800;color:${theme.muted};">PIPELINE</span>
        <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(28 * u)}px;font-weight:900;color:${theme.accent2};">${Math.round(spineProg * 100)}%</span>
      `,
    });
    const horizVisual = `
      <div style="width:100%;display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;justify-content:center;">
        ${spineBlock}
        <div style="width:100%;display:grid;grid-template-columns:repeat(${count}, minmax(0, 1fr));gap:${Math.round(14 * u)}px;align-items:stretch;">
          ${cardsHtml}
        </div>
      </div>
    `;
    return renderSplitContainer({
      className: 'timeline-steps',
      safe,
      layout: effLayout,
      u,
      textRatio: 0.34,
      textHtml: `${headerHtml}${progressCard}`,
      visualHtml: horizVisual,
    });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, sc });
    const edGridCols = safe.isSquare && count >= 4
      ? '1.2fr 1fr'
      : steps.map((_, idx) => (idx === 0 && count >= 2 ? '1.35fr' : '1fr')).join(' ');
    return `
      <div class="cp-scene cp-scene-timeline-steps" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(14 * u)}px;">
        ${masthead}
        ${!(safe.isSquare && count >= 4) ? spineBlock : ''}
        <div style="width:100%;display:grid;grid-template-columns:${edGridCols};gap:${Math.round(16 * u)}px;align-items:stretch;">
          ${cardsHtml}
        </div>
      </div>
    `;
  }

  return `
    <div class="cp-scene cp-scene-timeline-steps" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(14 * u)}px;">
      ${renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent2, styleConfig: sc })}
      ${spineBlock}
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
  'comparison-table': renderComparisonTable,
  'file-tree-tour': renderFileTreeTour,
  'device-mockup': renderDeviceMockup,
  'code-spotlight': renderCodeSpotlight,
  'leaderboard-race': renderLeaderboardRace,
  'chapter-cover': renderChapterCover,
};

/**
 * Main entry point: renders any of the 18 CodePop scene types deterministically.
 * @param {object} ctx { scene, lt, duration, progress, width, height, aspect, theme, beat, assets, isPortrait, styleConfig, layout }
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
  const styleConfig = resolveStyleConfig(ctx.styleConfig, theme);
  const rawLayout = scene.layout || ctx.layout || 'center';
  const layout = VALID_LAYOUTS.includes(rawLayout) ? rawLayout : 'center';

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
    styleConfig,
    layout,
  };

  const fn = RENDERERS[scene.type] || renderHookBurst;
  return fn(fullCtx);
}
