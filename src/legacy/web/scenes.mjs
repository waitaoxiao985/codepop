// Ultra-lively deterministic motion-graphics scene library for CodePop (19 scene types)
// Pure ESM module: returns deterministic HTML+SVG markup strings (works in Node & Browser)

import { clamp, lerp, remap, easeOutCubic, easeInOutCubic, spring, popScale, floatWave, wiggle } from './spring.mjs';
import { getTheme } from './themes.mjs';
import { resolveStyleConfig } from './styles.mjs';
import {
  escapeHtml, resolveAsset, getSafeFrame, getEffectiveLayout, tokenizeKineticText,
  isHighlightToken, stripEmphasis, normalizeTextMotion, renderMotionText, alphaColor, SVG_ICONS, renderIcon,
  renderSvgIconPaths, renderSparkleStar, renderTopHeader, renderCardFrame,
  renderStyleTag, renderWindowChrome, renderSplitShell, highlightCodeLine, evalCameraRig,
  renderHandCircle, renderHandUnderline,
} from './scene-kit.mjs';
import { renderComparisonTable, renderLeaderboardRace, renderChapterCover } from './scenes-data.mjs';
import { renderFileTreeTour, renderCodeSpotlight, renderDeviceMockup } from './scenes-dev.mjs';
import { computeMontageSchedule, pickMontageSlice } from './rhythm.mjs';

export { escapeHtml, resolveAsset, getSafeFrame, tokenizeKineticText, computeMontageSchedule, normalizeTextMotion, renderMotionText };

export const SCENE_TYPES = [
  'hook-burst', 'chat-clash', 'terminal-pop', 'vector-flow', 'bento-cards', 'before-after',
  'counter-surge', 'media-stage', 'kinetic-quote', 'cta-finale', 'code-diff', 'timeline-steps',
  'comparison-table', 'file-tree-tour', 'device-mockup', 'code-spotlight', 'leaderboard-race', 'chapter-cover',
  'montage', 'custom',
];

const VALID_LAYOUTS = ['center', 'split-left', 'split-right', 'editorial'];

function contrastInk(hex, darkInk = '#090B12', lightInk = '#FFFFFF') {
  if (typeof hex !== 'string') return lightInk;
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  if (full.length !== 6) return darkInk;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  if (rgb.some(Number.isNaN)) return darkInk;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.45 ? darkInk : lightInk;
}

const styleRadius = (sc, u, scale = 1) => Math.max(0, Math.round(sc.spec.radius * scale * u));
const styleBadgeRadius = (sc, u) => (sc.spec.badgeRadius >= 999 ? 999 : Math.max(2, Math.round(sc.spec.badgeRadius * u)));
const styleBorderWidth = (sc, u, scale = 1) => Math.max(1, Number((sc.spec.borderWidth * scale * u).toFixed(2)));
const styleBlurCss = (sc, u) =>
  sc.spec.blurPx ? `backdrop-filter:blur(${Math.round(sc.spec.blurPx * u)}px);-webkit-backdrop-filter:blur(${Math.round(sc.spec.blurPx * u)}px);` : '';
const allowStickers = (sc) => sc.style === 'kinetic-neon' || sc.style === 'neo-brutal';
const allowSparkles = (sc) => Boolean(sc.spec.useGlow) && sc.style === 'kinetic-neon';
const bobOf = (sc, lt, amp, freq, phase = 0) => (sc.style === 'swiss-editorial' ? 0 : floatWave(lt, amp, freq, phase));

function getStyleShadowCss(sc, theme, u, accentCol, { strong = false, darkSurface = false } = {}) {
  const col = accentCol || theme.accent;
  if (sc.style === 'neo-brutal') {
    const off = Math.round(sc.spec.hardShadowOffset * (strong ? 1.15 : 1) * u);
    const shCol = theme.isLight ? (darkSurface ? col : sc.palette.shadowColor) : col || sc.palette.shadowColor;
    return `${off}px ${off}px 0 ${shCol}`;
  }
  if (sc.style === 'swiss-editorial') return 'none';
  if (sc.style === 'retro-crt') {
    const crtCol = theme.isLight ? col : accentCol || theme.accent2 || theme.accent;
    return theme.isLight
      ? `0 ${Math.round(4 * u)}px 0 ${alphaColor(theme.text, 0.16)}`
      : `0 0 ${Math.round((strong ? 28 : 18) * u)}px ${alphaColor(crtCol, 0.24)}, inset 0 0 ${Math.round(14 * u)}px ${alphaColor(crtCol, 0.08)}`;
  }
  if (sc.style === 'keynote-aurora') return sc.palette.cardShadow;
  return `0 ${Math.round((strong ? 30 : 18) * u)}px ${Math.round((strong ? 72 : 42) * u)}px ${theme.shadow}, 0 0 ${Math.round((strong ? 36 : 22) * u)}px ${alphaColor(col, theme.isLight ? 0.14 : 0.26)}`;
}

function renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent, sc, textMotion }) {
  const u = safe.u;
  const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent, align: 'left', styleConfig: sc, textMotion });
  if (!headerHtml || sc.style === 'swiss-editorial') return headerHtml;
  const ruleP = clamp(spring(lt, { stiffness: 220, damping: 24, delay: 0.12 }), 0, 1);
  const ruleH = sc.style === 'neo-brutal' ? Math.max(3, Math.round(3.5 * u)) : Math.max(1, Math.round(2 * u));
  return `<div style="width:100%;display:flex;flex-direction:column;margin-bottom:${Math.round(16 * u)}px;">${headerHtml.replace(/margin-bottom:[^;"]+;?/i, `margin-bottom:${Math.round(10 * u)}px;`)}<div style="width:100%;height:${ruleH}px;background:${sc.palette.ruleColor};position:relative;transform-origin:left center;transform:scaleX(${ruleP.toFixed(3)});"><span style="position:absolute;left:0;top:0;width:${Math.round(92 * u)}px;height:${Math.round(ruleH * 1.8)}px;background:${accent || theme.accent};transform:translateY(-22%);"></span></div></div>`;
}

function renderSheenSweep(sc, lt, speed = 44) {
  if (!sc.spec.useGlow && sc.style !== 'keynote-aurora') return '';
  const sheenX = ((lt * speed) % 160) - 30;
  return `<div style="position:absolute;top:-30%;left:${sheenX.toFixed(1)}%;width:24%;height:170%;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.06),transparent);transform:rotate(20deg);pointer-events:none;z-index:2;"></div>`;
}

function renderAnimatedTag(text, sc, theme, u, col, lt, delay, { bobAmp = 4, bobFreq = 1.25, bobPhase = 0, rotDeg = 0, tagOpts = {} } = {}) {
  const p = popScale(lt, delay);
  const bob = bobOf(sc, lt, bobAmp * u, bobFreq, bobPhase);
  const rotCss = rotDeg ? ` rotate(${rotDeg.toFixed(1)}deg)` : '';
  return `<div style="transform:translate3d(0,${bob.toFixed(1)}px,0) scale(${p.toFixed(3)})${rotCss};opacity:${clamp(p * 1.48).toFixed(3)};">${renderStyleTag(text, sc, theme, u, col, tagOpts)}</div>`;
}

function renderSceneShell(className, ctx, { badge = '', title = '', sub = '', splitTitle, edTitle, accent, sideRatio = 0.36, splitSideExtra = '', mainHtml = '', editorialLeftHtml, editorialRightHtml = '', gridTemplate = '1.35fr 0.85fr', centerFooterHtml = '', centerGap = 18, centerAlign = 'center', splitGap, extraBackdrop = '', extraStyle = '' } = {}) {
  const { scene, lt, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const textMotion = scene?.props?.textMotion;
  const u = safe.u;
  const effLayout = getEffectiveLayout(layout, safe);
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';

  let bodyHtml = '';
  if (isSplit) {
    const hdr = renderTopHeader({ badge, title: splitTitle ?? title, sub, lt, beat, theme, safe, accent, align: 'left', styleConfig: sc, textMotion });
    bodyHtml = renderSplitShell({ effectiveLayout: effLayout, safe, u, headerHtml: `${hdr}${splitSideExtra}`, mainHtml, sideRatio, gapPx: splitGap ?? Math.round(34 * u) });
  } else if (isEditorial && editorialRightHtml) {
    const masthead = renderEditorialMasthead({ badge, title: edTitle ?? title, sub, lt, beat, theme, safe, accent, sc, textMotion });
    bodyHtml = renderSplitShell({ effectiveLayout: 'editorial', safe, u, headerHtml: masthead, mainHtml: editorialLeftHtml ?? mainHtml, editorialRightHtml, gridTemplate, gapPx: Math.round(24 * u) });
  } else {
    const hdr = isEditorial
      ? renderEditorialMasthead({ badge, title: edTitle ?? title, sub, lt, beat, theme, safe, accent, sc, textMotion })
      : renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent, styleConfig: sc, textMotion });
    return `<div class="cp-scene cp-scene-${className}" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:${isEditorial ? 'flex-start' : centerAlign};justify-content:center;gap:${Math.round(centerGap * u)}px;perspective:1300px;${extraStyle}">${extraBackdrop}${hdr}${mainHtml}${centerFooterHtml}</div>`;
  }
  return `<div class="cp-scene cp-scene-${className}" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;perspective:1300px;${extraStyle}">${extraBackdrop}${bodyHtml}</div>`;
}

// ---------------------------------------------------------------------------
// 1. HOOK-BURST: Kinetic headline pop + style-aware burst backdrop + hero card
// ---------------------------------------------------------------------------
function renderHookBurst(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const isDanger = props.mood === 'alarm' || props.mood === 'danger' || props.alert === true;
  const primaryAccent = props.accent || (isDanger ? theme.danger : theme.accent);
  const badge = props.badge || props.pill || props.eyebrow || props.tag || '';
  const headline = props.headline || props.title || props.text || scene.caption || 'CodePop!';
  const sub = props.sub || props.subtitle || props.subheadline || props.desc || '';
  const imageUrl = resolveAsset(props.image || props.src || '', assets);
  const stickers = [props.stickers, props.icons, props.tags, props.chips].find(Array.isArray) || ['⚡', '🔥', '💥', '✨'];

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const showStickers = allowStickers(sc);

  let backdropSvg = '';
  if (sc.style === 'kinetic-neon') {
    const rings = [0, 0.35, 0.72].map((phase, idx) => {
      const cycle = (lt * 0.72 + phase) % 1;
      const r = lerp(120 * u, (safe.isPortrait ? 560 : 640) * u, easeOutCubic(cycle));
      const op = (1 - cycle) * (idx === 0 ? 0.52 : 0.34) * (0.78 + beat * 0.35);
      return `<circle cx="50%" cy="46%" r="${r.toFixed(1)}" fill="none" stroke="${idx % 2 === 0 ? primaryAccent : theme.accent2}" stroke-width="${(4.5 - cycle * 3).toFixed(2)}" opacity="${op.toFixed(3)}"/>`;
    }).join('');
    const rays = Array.from({ length: 12 }, (_, i) => `<rect x="49.7%" y="6%" width="0.6%" height="40%" fill="${alphaColor(primaryAccent, 0.11)}" transform="rotate(${i * 30} 500 500)"/>`).join('');
    backdropSvg = `<svg viewBox="0 0 1000 1000" style="position:absolute;inset:-14%;width:128%;height:128%;pointer-events:none;overflow:visible;z-index:0;"><g style="transform-origin:500px 500px;transform:rotate(${((lt * 12) % 360).toFixed(2)}deg);">${rays}</g>${rings}</svg>`;
  } else if (sc.style === 'neo-brutal') {
    backdropSvg = `<svg viewBox="0 0 1000 1000" style="position:absolute;inset:-10%;width:120%;height:120%;pointer-events:none;overflow:visible;z-index:0;"><circle cx="500" cy="500" r="360" fill="none" stroke="${alphaColor(sc.palette.border, 0.12)}" stroke-width="5" stroke-dasharray="28 18" style="transform-origin:500px 500px;transform:rotate(${((lt * 8) % 360).toFixed(1)}deg);"/><circle cx="500" cy="500" r="245" fill="none" stroke="${alphaColor(primaryAccent, 0.2)}" stroke-width="4"/></svg>`;
  } else if (sc.style === 'retro-crt') {
    const scanY = (((lt * 0.45) % 1) * 1000).toFixed(0);
    backdropSvg = `<svg viewBox="0 0 1000 1000" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:0;"><rect x="30" y="30" width="940" height="940" fill="none" stroke="${alphaColor(primaryAccent, 0.22)}" stroke-width="2" stroke-dasharray="14 10"/><line x1="0" y1="${scanY}" x2="1000" y2="${scanY}" stroke="${alphaColor(theme.accent2, 0.25)}" stroke-width="3"/></svg>`;
  } else if (sc.style === 'swiss-editorial') {
    backdropSvg = `<svg viewBox="0 0 1000 1000" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:0;"><line x1="0" y1="500" x2="1000" y2="500" stroke="${sc.palette.ruleColor}" stroke-width="1" stroke-dasharray="6 10"/><line x1="500" y1="0" x2="500" y2="1000" stroke="${sc.palette.ruleColor}" stroke-width="1" stroke-dasharray="6 10"/></svg>`;
  } else {
    backdropSvg = `<div style="position:absolute;left:50%;top:46%;width:${Math.round(760 * u)}px;height:${Math.round(460 * u)}px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(ellipse,${alphaColor(primaryAccent, 0.16)},${alphaColor(theme.accent2, 0.08)} 48%,transparent 74%);pointer-events:none;z-index:0;"></div>`;
  }

  const tokens = tokenizeKineticText(headline);
  const baseFont = safe.isPortrait
    ? (imageUrl ? 66 : tokens.length > 10 ? 70 : 82) * u
    : isSplit ? (safe.isSquare ? 46 : 56) * u : isEditorial ? (safe.isSquare ? 54 : 66) * u : (imageUrl ? 62 : 76) * u;

  const getHookHiStyle = (tokText) => {
    const isHi = isHighlightToken(tokText);
    const crtCol = theme.isLight ? primaryAccent : theme.accent2 || primaryAccent;
    return !isHi
      ? (sc.spec.useGlow ? `color:${theme.text};text-shadow:0 10px 28px ${theme.shadow};` : sc.style === 'neo-brutal' ? `color:${theme.text};text-shadow:${Math.round(3 * u)}px ${Math.round(3 * u)}px 0 ${sc.palette.shadowColor};` : `color:${theme.text};`)
      : {
          'neo-brutal': `background:${primaryAccent};color:${contrastInk(primaryAccent)};padding:${Math.round(3 * u)}px ${Math.round(16 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border};box-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};`,
          'swiss-editorial': `background:${alphaColor(primaryAccent, theme.isLight ? 0.12 : 0.22)};color:${theme.isLight ? primaryAccent : theme.text};padding:${Math.round(2 * u)}px ${Math.round(12 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;border-bottom:${Math.round(4 * u)}px solid ${primaryAccent};`,
          'retro-crt': `background:${alphaColor(crtCol, 0.18)};color:${theme.isLight ? '#111827' : crtCol};padding:${Math.round(3 * u)}px ${Math.round(14 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;border:1.5px solid ${crtCol};font-family:${sc.spec.fontMono};box-shadow:${theme.isLight ? 'none' : `0 0 16px ${alphaColor(crtCol, 0.3)}`};`,
          'keynote-aurora': `background:linear-gradient(135deg,${primaryAccent},${theme.accent2});-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:${primaryAccent};`,
          'kinetic-neon': `background:linear-gradient(135deg,${primaryAccent},${theme.accent2});color:${contrastInk(primaryAccent)};padding:${Math.round(4 * u)}px ${Math.round(18 * u)}px;border-radius:${Math.round(18 * u)}px;box-shadow:0 10px 30px ${alphaColor(primaryAccent, 0.42)};`,
        }[sc.style];
  };

  const hookTm = normalizeTextMotion(props.textMotion);
  let wordIdx = 0;
  const wordsHtml = hookTm
    ? renderMotionText({
        text: headline,
        lt,
        u,
        textMotion: hookTm,
        align: isSplit || isEditorial || sc.spec.headerAlignDefault === 'left' ? 'left' : 'center',
        stripMarkup: true,
        inlineGapPx: Math.round(12 * u),
        tokenStyleFn: (tokText) => `font-family:${sc.spec.fontDisplay};${hookTm.unit === 'line' ? `color:${theme.text};` : getHookHiStyle(tokText)}`,
      })
    : tokens.map((tok) => {
        if (tok.lineBreak) return '<div style="flex-basis:100%;height:0;"></div>';
        const idx = wordIdx++;
        const delay = 0.08 + idx * 0.07;
        const scPop = popScale(lt, delay);
        const rotBase = sc.style === 'swiss-editorial' || sc.style === 'keynote-aurora' ? 0 : (idx % 2 === 0 ? -2.4 : 2.4) * (1 - clamp((lt - delay) * 2.5));
        const floatY = sc.style === 'swiss-editorial' ? lerp(14 * u, 0, clamp(scPop)) : floatWave(lt, (sc.style === 'keynote-aurora' ? 1.8 : 3.6) * u, 1.15, idx * 0.65);
        const isHi = isHighlightToken(tok.text);
        const hiStyle = getHookHiStyle(tok.text);
        return `<span style="display:inline-block;font-family:${sc.spec.fontDisplay};${hiStyle}transform:translate3d(0,${floatY.toFixed(1)}px,0) scale(${(scPop * (isHi ? 1 + beat * 0.05 : 1)).toFixed(3)}) rotate(${rotBase.toFixed(2)}deg);opacity:${clamp(scPop * 1.5).toFixed(3)};will-change:transform;">${escapeHtml(stripEmphasis(tok.text))}</span>`;
      }).join('');

  const underlineP = remap(lt, 0.5, 1.4);
  const underlineW = Math.round(Math.min((isSplit ? 300 : isEditorial ? 360 : 420) * u, safe.width * 0.8));
  const underlineH = Math.round(26 * u);
  const underlineHtml = `<svg width="${underlineW}" height="${underlineH}" viewBox="0 0 ${underlineW} ${underlineH}" style="display:block;overflow:visible;margin-top:${Math.round(-8 * u)}px;pointer-events:none;" aria-hidden="true">${renderHandUnderline({ x1: Math.round(10 * u), x2: underlineW - Math.round(10 * u), y: Math.round(13 * u), progress: underlineP, stroke: primaryAccent, width: Math.max(3, Math.round(7 * u)) })}</svg>`;

  const pillP = popScale(lt, 0.01);
  const pillWig = showStickers ? wiggle(lt, isDanger ? 3.8 : 2.0, isDanger ? 7.0 : 3.8) : 0;
  const badgeHtml = badge
    ? `<div style="display:inline-block;transform:scale(${(pillP * (1 + beat * 0.05)).toFixed(3)}) rotate(${pillWig.toFixed(2)}deg);opacity:${clamp(pillP * 1.5).toFixed(3)};">${renderStyleTag(badge, sc, theme, u, primaryAccent, { icon: isDanger ? 'alarm' : 'bolt', iconSize: 24, fontSize: isSplit ? 22 : 25, padX: 24, padY: 11, solid: showStickers })}</div>`
    : '';

  const swooshP = easeOutCubic(remap(lt, 0.22, 0.82));
  const ruleW = Math.round((isSplit ? 240 : 340) * u);
  const ruleHtml = sc.style === 'kinetic-neon'
    ? `<svg width="${Math.round((isSplit ? 280 : 380) * u)}" height="${Math.round(24 * u)}" viewBox="0 0 420 28" style="overflow:visible;margin-top:${Math.round(-8 * u)}px;"><path d="M 10 20 Q 190 2 410 15" fill="none" stroke="url(#hb-grad)" stroke-width="8" stroke-linecap="round" stroke-dasharray="420" stroke-dashoffset="${(420 * (1 - swooshP)).toFixed(1)}"/><defs><linearGradient id="hb-grad" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="${primaryAccent}"/><stop offset="55%" stop-color="${theme.accent2}"/><stop offset="100%" stop-color="${theme.accent3}"/></linearGradient></defs></svg>`
    : sc.style === 'neo-brutal'
      ? `<div style="width:${Math.round((isSplit ? 220 : 300) * u)}px;height:${Math.round(8 * u)}px;background:${primaryAccent};border:${Math.round(2 * u)}px solid ${sc.palette.border};box-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};transform-origin:left center;transform:scaleX(${swooshP.toFixed(3)});"></div>`
      : sc.style === 'retro-crt'
        ? `<div style="width:${ruleW}px;height:${Math.round(3 * u)}px;border-top:3px dashed ${primaryAccent};transform-origin:left center;transform:scaleX(${swooshP.toFixed(3)});"></div>`
        : `<div style="width:${Math.round((isSplit ? 220 : 320) * u)}px;height:${Math.round(2 * u)}px;background:${sc.palette.ruleColor};position:relative;transform-origin:${effLayout === 'center' && sc.spec.headerAlignDefault === 'center' ? 'center' : 'left'} center;transform:scaleX(${swooshP.toFixed(3)});"><span style="position:absolute;left:0;top:0;width:38%;height:${Math.round(3 * u)}px;background:${primaryAccent};"></span></div>`;

  const subP = spring(lt, { stiffness: 210, damping: 17, delay: 0.34 });
  const subHtml = sub ? renderCardFrame({
    styleConfig: sc, theme, safe, accent: primaryAccent, padding: `${Math.round(14 * u)}px ${Math.round(24 * u)}px`, radiusScale: 0.85,
    styleAttr: `max-width:96%;transform:translate3d(0,${(lerp(24 * u, 0, subP) + bobOf(sc, lt, 2.6 * u, 0.85, 2.2)).toFixed(1)}px,0) scale(${lerp(0.94, 1, subP).toFixed(3)});opacity:${clamp(subP * 1.4).toFixed(3)};`,
    innerHtml: `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 28 : isSplit ? 24 : 26) * u)}px;font-weight:700;color:${theme.text};line-height:1.38;">${escapeHtml(sub)}</div>`,
  }) : '';

  let heroImgHtml = '';
  if (imageUrl) {
    const imgP = spring(lt, { stiffness: 220, damping: 16, delay: 0.24 });
    const kb = lerp(1.02, 1.1, clamp(lt / Math.max(duration, 0.5)));
    const crop = props.crop || 'full';
    const imgStyle = crop === 'left' || crop === 'right'
      ? `position:absolute;top:0;left:${crop === 'right' ? '-100%' : '0'};width:200%;height:100%;max-width:none;object-fit:cover;object-position:${crop} center;transform:scale(${kb.toFixed(4)});transform-origin:${crop === 'left' ? 25 : 75}% 50%;`
      : `position:relative;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});`;
    heroImgHtml = renderCardFrame({
      styleConfig: sc, theme, safe, accent: primaryAccent, padding: 0,
      styleAttr: `width:${safe.isPortrait ? '92%' : isSplit || isEditorial ? '100%' : '46%'};height:${Math.round((safe.isPortrait ? 420 : isEditorial ? 360 : 440) * u)}px;overflow:hidden;background:${sc.palette.codeBg};flex-shrink:0;transform:translate3d(0,${(lerp(42 * u, 0, imgP) + bobOf(sc, lt, 6 * u, 0.95, 1.1)).toFixed(1)}px,0) scale(${lerp(0.88, 1, imgP).toFixed(3)}) rotate(${(showStickers ? floatWave(lt, 1.6, 0.65, 0.3) : 0).toFixed(2)}deg);opacity:${clamp(imgP * 1.4).toFixed(3)};`,
      innerHtml: `<img src="${escapeHtml(imageUrl)}" alt="" style="${imgStyle}"/><div style="position:absolute;inset:0;background:linear-gradient(180deg,transparent 60%,${alphaColor(theme.bg, 0.4)} 100%);pointer-events:none;"></div>`,
    });
  }

  const chipList = stickers.slice(0, 6).map((item, i) => ({
    label: String((typeof item === 'object' ? item.label || item.text || item.icon : item) ?? ''),
    col: [primaryAccent, theme.accent2, theme.accent3][i % 3],
    i,
  }));

  const inlineChipsHtml = chipList.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;justify-content:${isSplit || isEditorial || sc.spec.headerAlignDefault === 'left' ? 'flex-start' : 'center'};">${chipList.slice(0, 4).map(({ label, col, i }) => {
      const ik = SVG_ICONS[label.toLowerCase()] ? label.toLowerCase() : '';
      return renderAnimatedTag(ik ? label.toUpperCase() : label, sc, theme, u, col, lt, 0.24 + i * 0.08, { bobAmp: 0, tagOpts: { icon: ik, fontSize: 20, padX: 16, padY: 8 } });
    }).join('')}</div>`
    : '';

  const buildHighlightsPanel = () => {
    const shown = chipList.slice(0, 4);
    const cols = shown.length === 3 ? 3 : Math.min(Math.max(shown.length, 1), 2);
    return renderCardFrame({
      styleConfig: sc, theme, safe, accent: primaryAccent, padding: `${Math.round(26 * u)}px`,
      styleAttr: `display:flex;flex-direction:column;justify-content:center;gap:${Math.round(18 * u)}px;z-index:2;`,
      innerHtml: `<div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;"><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;letter-spacing:0.1em;color:${sc.palette.kickerColor};text-transform:uppercase;">HIGHLIGHTS</span><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:700;color:${theme.muted};">${escapeHtml(sc.spec.label.toUpperCase())}</span></div><div style="display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${Math.round(14 * u)}px;">${shown.map(({ label, col, i }) => {
        const p = popScale(lt, 0.2 + i * 0.09);
        const ik = Boolean(SVG_ICONS[label.toLowerCase()]);
        const isEmoji = !ik && [...label].length <= 3;
        return renderCardFrame({
          styleConfig: sc, theme, safe, accent: col, radiusScale: 0.75, padding: `${Math.round(18 * u)}px ${Math.round(14 * u)}px`,
          styleAttr: `display:flex;align-items:center;justify-content:center;text-align:center;background:${sc.palette.surfaceAlt};transform:scale(${p.toFixed(3)});opacity:${clamp(p * 1.4).toFixed(3)};`,
          innerHtml: `<span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isEmoji ? 36 : ik ? 22 : 24) * u)}px;font-weight:900;color:${theme.text};line-height:1.2;">${ik ? renderIcon(label, col, Math.round(32 * u)) : escapeHtml(label)}</span>`,
        });
      }).join('')}</div>`,
    });
  };

  if (isSplit) {
    const leftText = `<div style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:${Math.round(20 * u)}px;width:100%;z-index:2;">${badgeHtml}<div style="display:flex;flex-wrap:wrap;justify-content:flex-start;align-items:center;gap:${Math.round(10 * u)}px ${Math.round(12 * u)}px;font-size:${Math.round(baseFont)}px;font-weight:950;line-height:1.15;letter-spacing:-0.02em;max-width:100%;">${wordsHtml}</div>${underlineHtml}${ruleHtml}${subHtml}</div>`;
    const visualPanel = heroImgHtml
      ? `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;align-items:stretch;width:100%;z-index:2;">${heroImgHtml}${inlineChipsHtml}</div>`
      : buildHighlightsPanel();
    const shell = renderSplitShell({ effectiveLayout: effLayout, safe, u, headerHtml: leftText, mainHtml: visualPanel, sideRatio: safe.isSquare ? 0.45 : 0.44, gapPx: Math.round(36 * u) });
    return `<div class="cp-scene cp-scene-hook-burst" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;overflow:visible;">${backdropSvg}<div style="position:relative;z-index:2;flex:1;min-height:0;display:flex;flex-direction:column;">${shell}</div></div>`;
  }

  if (isEditorial) {
    const ruleP = clamp(spring(lt, { stiffness: 220, damping: 24, delay: 0.14 }), 0, 1);
    const masthead = `<div style="width:100%;display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(14 * u)}px;margin-bottom:${Math.round(10 * u)}px;z-index:2;">${badgeHtml}<div style="display:flex;flex-wrap:wrap;justify-content:flex-start;align-items:center;gap:${Math.round(10 * u)}px ${Math.round(14 * u)}px;font-size:${Math.round(baseFont)}px;font-weight:950;line-height:1.12;letter-spacing:-0.025em;max-width:100%;">${wordsHtml}</div>${underlineHtml}<div style="width:100%;height:${sc.style === 'neo-brutal' ? 3 : 2}px;background:${sc.palette.ruleColor};position:relative;transform-origin:left center;transform:scaleX(${ruleP.toFixed(3)});"><span style="position:absolute;left:0;top:0;width:${Math.round(110 * u)}px;height:${Math.round(4 * u)}px;background:${primaryAccent};transform:translateY(-25%);"></span></div></div>`;
    const leadFallback = renderCardFrame({
      styleConfig: sc, theme, safe, accent: primaryAccent, padding: `${Math.round(22 * u)}px`,
      styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;`,
      innerHtml: `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">EDITION // ${escapeHtml(theme.label.toUpperCase())}</div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(26 * u)}px;font-weight:800;color:${theme.text};line-height:1.3;">${escapeHtml(props.desc || sc.spec.label)}</div>`,
    });
    const edLeft = `<div style="display:flex;flex-direction:column;gap:${Math.round(18 * u)}px;align-items:flex-start;justify-content:center;">${subHtml || leadFallback}${heroImgHtml ? inlineChipsHtml : ''}</div>`;
    const shell = renderSplitShell({ effectiveLayout: 'editorial', safe, u, headerHtml: masthead, mainHtml: edLeft, editorialRightHtml: heroImgHtml || buildHighlightsPanel(), gridTemplate: '1.25fr 0.85fr', gapPx: Math.round(24 * u) });
    return `<div class="cp-scene cp-scene-hook-burst" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;overflow:visible;">${backdropSvg}<div style="position:relative;z-index:2;width:100%;display:flex;flex-direction:column;">${shell}</div></div>`;
  }

  const floatPos = safe.isPortrait
    ? [[10, 6], [90, 6], [10, 90], [90, 90], [50, 4], [50, 95]]
    : [[6, 8], [94, 8], [6, 90], [94, 90], [50, 5], [50, 95]];
  const floatingStickersHtml = showStickers ? chipList.map(({ label, col, i }) => {
    const [fx, fy] = floatPos[i % floatPos.length];
    const p = popScale(lt, 0.16 + i * 0.09);
    const isShort = [...label].length <= 3;
    const ik = SVG_ICONS[label.toLowerCase()] ? label.toLowerCase() : '';
    const bdr = sc.style === 'neo-brutal' ? `${styleBorderWidth(sc, u)}px solid ${sc.palette.border}` : `2px solid ${alphaColor(col, 0.78)}`;
    const sh = sc.style === 'neo-brutal' ? `${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${theme.isLight ? sc.palette.shadowColor : col}` : `0 12px 28px ${theme.shadow}, 0 0 22px ${alphaColor(col, 0.28)}`;
    return `<div style="position:absolute;left:${fx}%;top:${fy}%;transform:translate(-50%,-50%) translate3d(${floatWave(lt, 4 * u, 0.75, i * 2.1).toFixed(1)}px,${floatWave(lt, 10 * u, 1.1 + i * 0.14, i * 1.4).toFixed(1)}px,0) scale(${(p * (1 + beat * 0.06)).toFixed(3)}) rotate(${wiggle(lt, 8, 1.3 + i * 0.2, i * 0.9).toFixed(1)}deg);opacity:${clamp(p * 1.4).toFixed(3)};padding:${Math.round((isShort ? 11 : 9) * u)}px ${Math.round((isShort ? 15 : 19) * u)}px;border-radius:${isShort ? styleRadius(sc, u, 0.85) : styleBadgeRadius(sc, u)}px;background:${sc.palette.surfaceStrong};border:${bdr};color:${theme.text};font-family:${sc.spec.fontDisplay};font-size:${Math.round((isShort ? 32 : 22) * u)}px;font-weight:800;box-shadow:${sh};white-space:nowrap;pointer-events:none;z-index:3;">${ik ? renderIcon(ik, col, Math.round(28 * u)) : escapeHtml(label)}</div>`;
  }).join('') : '';

  const textAlign = (imageUrl && !safe.isPortrait) || sc.spec.headerAlignDefault === 'left' ? 'left' : 'center';
  const alignFlex = textAlign === 'left' ? 'flex-start' : 'center';
  const rowLayout = imageUrl && !safe.isPortrait
    ? 'flex-direction:row;align-items:center;justify-content:space-between;gap:48px;'
    : `flex-direction:column;align-items:${alignFlex};justify-content:center;gap:${Math.round(24 * u)}px;`;
  return `<div class="cp-scene cp-scene-hook-burst" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;align-items:center;justify-content:center;overflow:visible;">${backdropSvg}${floatingStickersHtml}<div style="position:relative;z-index:2;width:100%;height:100%;display:flex;${rowLayout}"><div style="display:flex;flex-direction:column;justify-content:center;align-items:${alignFlex};text-align:${textAlign};gap:${Math.round(22 * u)}px;flex:1;max-width:100%;">${badgeHtml}<div style="display:flex;flex-wrap:wrap;justify-content:${alignFlex};align-items:center;gap:${Math.round(12 * u)}px ${Math.round(14 * u)}px;font-size:${Math.round(baseFont)}px;font-weight:950;line-height:1.18;letter-spacing:-0.02em;max-width:100%;">${wordsHtml}</div>${underlineHtml}${ruleHtml}${subHtml}${!showStickers ? inlineChipsHtml : ''}</div>${heroImgHtml}</div></div>`;
}

// ---------------------------------------------------------------------------
// 2. CHAT-CLASH: Style-aware chat window + elastic bubbles + lost context pills
// ---------------------------------------------------------------------------
function renderChatClash(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const title = props.title || props.headline || props.header || '';
  const badge = props.badge || props.pill || '';
  const rawMessages = props.messages || props.bubbles || props.chats || [
    { side: 'right', sender: 'Dev', text: '继续修刚才那个登录 Bug 吧！' },
    { side: 'left', sender: 'New AI', text: '请问这个项目是做什么的？🤔', mood: 'confused' },
    { side: 'right', sender: 'Dev', text: '？？？刚聊了 2 小时全忘了？！', mood: 'angry' },
  ];
  const reactions = Array.isArray(props.reactions) ? props.reactions : ['???', '😵‍💫', '💢', '❓'];
  const files = [props.files, props.tags, props.pills].find(Array.isArray) || ['CONTEXT.md ?', 'BUG_FIX ?', 'ARCHITECTURE ?'];
  const counterRaw = props.counter || props.chaos || { label: '失忆指数', value: 99, suffix: '%' };
  const counterLabel = typeof counterRaw === 'object' ? counterRaw.label || 'CHAOS' : 'CHAOS';
  const counterTarget = typeof counterRaw === 'object' ? Number(counterRaw.value ?? 99) : Number(counterRaw) || 99;
  const counterSuffix = typeof counterRaw === 'object' ? counterRaw.suffix || '' : '';
  const counterVal = Math.round(lerp(0, counterTarget, easeOutCubic(clamp(lt / Math.max(duration * 0.72, 0.5)))));
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';

  const msgSpan = Math.max(0.42, (duration * 0.68) / Math.max(rawMessages.length, 1));
  const messagesHtml = rawMessages.map((m, idx) => {
    const sideRaw = String(m.side || m.role || (idx % 2 === 0 ? 'right' : 'left')).toLowerCase();
    const isRight = sideRaw === 'right' || sideRaw === 'user' || sideRaw === 'me' || sideRaw === 'dev';
    const delay = 0.14 + idx * msgSpan;
    if (lt < delay - 0.24) return '';
    if (lt < delay) {
      return `<div style="display:flex;justify-content:${isRight ? 'flex-end' : 'flex-start'};width:100%;"><div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(14 * u)}px ${Math.round(22 * u)}px;border-radius:${styleRadius(sc, u, 0.85)}px;background:${sc.palette.surfaceAlt};border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border};">${[0, 1, 2].map((d) => `<span style="width:${Math.round(10 * u)}px;height:${Math.round(10 * u)}px;border-radius:50%;background:${isRight ? theme.accent : theme.accent2};transform:translateY(${floatWave(lt * 2.5, 5 * u, 2.2, d * 1.1).toFixed(1)}px);"></span>`).join('')}</div></div>`;
    }
    const p = spring(lt, { stiffness: 310, damping: 13, delay });
    const squashEnv = Math.exp(-(lt - delay) * 8.5);
    const scaleX = sc.style === 'swiss-editorial' ? p : p * (1 + Math.sin((lt - delay) * 24) * 0.1 * squashEnv);
    const scaleY = sc.style === 'swiss-editorial' ? p : p * (1 - Math.sin((lt - delay) * 24) * 0.08 * squashEnv);
    const isDangerMsg = ['angry', 'error', 'panic'].includes(m.mood);
    const isConfused = m.mood === 'confused' || m.mood === 'amnesia';
    const msgAccent = isDangerMsg ? theme.danger : m.accent || theme.accent;
    let [bg, fg, bdr] = [sc.palette.surfaceStrong, theme.text, isConfused ? theme.danger : sc.palette.border];
    if (isRight || isDangerMsg) {
      if (sc.style === 'swiss-editorial') [bg, fg, bdr] = [isDangerMsg ? alphaColor(theme.danger, 0.12) : sc.palette.surfaceAlt, theme.text, msgAccent];
      else if (sc.style === 'retro-crt') [bg, fg, bdr] = [sc.palette.codeBg, theme.isLight ? '#F8FAFC' : isDangerMsg ? theme.danger : theme.accent2, msgAccent];
      else if (sc.style === 'neo-brutal') [bg, fg, bdr] = [msgAccent, contrastInk(msgAccent), sc.palette.border];
      else [bg, fg, bdr] = [`linear-gradient(135deg,${msgAccent},${isDangerMsg ? '#FF7A59' : theme.accent2})`, contrastInk(msgAccent), alphaColor(msgAccent, 0.78)];
    }
    const tail = sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? '' : `border-bottom-${isRight ? 'right' : 'left'}-radius:${Math.round(5 * u)}px;`;
    const bw = styleBorderWidth(sc, u);
    const avSz = Math.round((isSplit ? 48 : 54) * u);
    const avCol = isRight ? theme.accent : theme.accent2;
    return `<div style="display:flex;flex-direction:${isRight ? 'row-reverse' : 'row'};align-items:flex-end;gap:${Math.round(12 * u)}px;width:100%;transform:translate3d(0,${bobOf(sc, lt, 2.8 * u, 1.05, idx * 1.2).toFixed(1)}px,0);"><div style="width:${avSz}px;height:${avSz}px;border-radius:${sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? styleRadius(sc, u, 0.5) : 999}px;background:${alphaColor(avCol, 0.18)};border:${bw}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : avCol};display:flex;align-items:center;justify-content:center;font-size:${Math.round((isSplit ? 24 : 28) * u)}px;flex-shrink:0;transform:scale(${clamp(p, 0, 1.25).toFixed(3)});">${escapeHtml(m.avatar || (isRight ? '🧑‍💻' : '🤖'))}</div><div style="max-width:80%;display:flex;flex-direction:column;align-items:${isRight ? 'flex-end' : 'flex-start'};gap:${Math.round(5 * u)}px;transform-origin:bottom ${isRight ? 'right' : 'left'};transform:scale(${scaleX.toFixed(3)},${scaleY.toFixed(3)});opacity:${clamp(p * 1.5).toFixed(3)};"><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:700;color:${theme.muted};padding:0 ${Math.round(6 * u)}px;">${escapeHtml(m.sender || m.name || (isRight ? 'You' : 'AI'))}</span><div style="padding:${Math.round((isSplit ? 14 : 16) * u)}px ${Math.round((isSplit ? 18 : 22) * u)}px;border-radius:${styleRadius(sc, u, 0.9)}px;${tail}background:${bg};color:${fg};border:${bw}px solid ${bdr};font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 28 : isSplit ? 23 : 26) * u)}px;font-weight:800;line-height:1.36;box-shadow:${getStyleShadowCss(sc, theme, u, msgAccent)};">${escapeHtml(m.text || '')}</div></div></div>`;
  }).join('');

  const winP = spring(lt, { stiffness: 220, damping: 16, delay: 0.04 });
  const tiltY = sc.style === 'kinetic-neon' ? floatWave(lt, 2.0, 0.55, 0.2) : 0;
  const counterJitter = allowStickers(sc) ? wiggle(lt, 3.4, 8.8) : 0;
  const chaosPill = renderStyleTag(`${counterLabel} ${counterVal}${counterSuffix}`, sc, theme, u, theme.danger, {
    fontSize: 20, padX: 14, padY: 6, solid: sc.style === 'neo-brutal',
    extraStyle: `font-variant-numeric:tabular-nums;transform:rotate(${counterJitter.toFixed(1)}deg) scale(${(1 + beat * 0.05).toFixed(3)});`,
  });

  const chatWindowHtml = renderWindowChrome({
    title: props.chatTitle || 'New AI Session', rightHtml: chaosPill, styleConfig: sc, theme, u, accent: theme.danger, darkSurface: false, lt,
    styleAttr: `width:${effLayout === 'center' && !safe.isPortrait ? '82%' : '100%'};flex:1;min-height:0;max-height:${Math.round((safe.isPortrait ? 720 : isSplit || isEditorial ? 620 : 490) * u)}px;transform:translate3d(0,${(lerp(36 * u, 0, winP) + bobOf(sc, lt, 4.5 * u, 0.8, 0.5)).toFixed(1)}px,0) rotateY(${tiltY.toFixed(2)}deg) scale(${lerp(0.93, 1, winP).toFixed(3)});opacity:${clamp(winP * 1.4).toFixed(3)};`,
    innerHtml: `<div style="height:100%;padding:${Math.round((isSplit ? 18 : 22) * u)}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round((isSplit ? 14 : 18) * u)}px;">${messagesHtml}</div>`,
  });

  const filesHtml = files.slice(0, 5).map((f, i) => {
    const label = typeof f === 'object' ? f.label || f.name || f.text : String(f);
    const tumble = allowStickers(sc) ? wiggle(lt, 5, 1.3 + i * 0.18, i * 1.7) + (i % 2 === 0 ? -3 : 3) : 0;
    return renderAnimatedTag(label, sc, theme, u, theme.danger, lt, 0.55 + i * 0.12, { bobAmp: 5, bobFreq: 1.15, bobPhase: i * 1.1, rotDeg: tumble, tagOpts: { icon: 'file', fontSize: 19, padX: 14, padY: 7 } });
  }).join('');

  const reactSlots = safe.isPortrait ? [[10, 6], [90, 6], [9, 93], [91, 93]] : [[7, 12], [93, 12], [7, 86], [93, 86]];
  const floatingReactions = allowStickers(sc) && !isSplit && !isEditorial ? reactions.slice(0, 4).map((r, i) => {
    const [sx, sy] = reactSlots[i % reactSlots.length];
    const p = popScale(lt, 0.45 + i * 0.22);
    const col = i % 2 === 0 ? theme.danger : theme.accent2;
    const sh = sc.style === 'neo-brutal' ? `${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${sc.palette.shadowColor};border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border}` : `0 12px 28px ${alphaColor(col, 0.42)}`;
    return `<div style="position:absolute;left:${sx}%;top:${sy}%;transform:translate(-50%,-50%) translate3d(0,${floatWave(lt, 8 * u, 1.5 + i * 0.2, i * 1.5).toFixed(1)}px,0) scale(${(p * (1 + beat * 0.08)).toFixed(3)}) rotate(${wiggle(lt, 12, 3.0, i * 0.8).toFixed(1)}deg);opacity:${clamp(p * 1.4).toFixed(3)};padding:${Math.round(8 * u)}px ${Math.round(16 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;background:${col};color:${contrastInk(col)};font-family:${sc.spec.fontDisplay};font-size:${Math.round(26 * u)}px;font-weight:950;box-shadow:${sh};pointer-events:none;z-index:5;">${escapeHtml(r)}</div>`;
  }).join('') : '';

  const dossierCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.danger, padding: `${Math.round(18 * u)}px ${Math.round(20 * u)}px`,
    styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;`,
    innerHtml: `<div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;"><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${theme.muted};">${escapeHtml(counterLabel)}</span><span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(34 * u)}px;font-weight:950;color:${theme.danger};font-variant-numeric:tabular-nums;">${counterVal}${escapeHtml(counterSuffix)}</span></div><div style="display:flex;flex-wrap:wrap;gap:${Math.round(8 * u)}px;">${filesHtml}</div>`,
  });
  const edSideCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.danger, padding: `${Math.round(22 * u)}px`,
    styleAttr: `height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.round(16 * u)}px;`,
    innerHtml: `<div><div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${theme.danger};text-transform:uppercase;">${escapeHtml(counterLabel)}</div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(62 * u)}px;font-weight:950;line-height:1;color:${theme.danger};font-variant-numeric:tabular-nums;margin-top:${Math.round(6 * u)}px;">${counterVal}${escapeHtml(counterSuffix)}</div></div><div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;"><div style="font-family:${sc.spec.fontMono};font-size:${Math.round(17 * u)}px;font-weight:700;color:${theme.muted};">MISSING CONTEXT</div><div style="display:flex;flex-wrap:wrap;gap:${Math.round(8 * u)}px;">${filesHtml}</div></div>`,
  });

  return renderSceneShell('chat-clash', ctx, {
    badge, title, sub: props.sub || props.subtitle || '', edTitle: title || 'Session Context Lost', accent: theme.danger,
    sideRatio: safe.isSquare ? 0.42 : 0.38, splitSideExtra: dossierCard, mainHtml: chatWindowHtml,
    editorialRightHtml: edSideCard, gridTemplate: '1.42fr 0.78fr', extraBackdrop: floatingReactions, centerGap: 0,
    centerFooterHtml: `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(10 * u)}px;margin-top:${Math.round(18 * u)}px;max-width:${safe.isPortrait ? '76%' : '84%'};">${filesHtml}</div>`,
  });
}

// ---------------------------------------------------------------------------
// 3. TERMINAL-POP: Style-aware terminal typing command + streaming lines
// ---------------------------------------------------------------------------
function renderTerminalPop(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const title = props.title || props.headline || '';
  const badge = props.badge || '';
  const winTitle = props.windowTitle || props.header || 'zsh — codepop';
  const command = String(props.command || props.cmd || '/continue');
  const lines = [props.lines, props.output].find(Array.isArray) || ['✓ Loaded AGENTS.md & CONTEXT.md', '✓ Restored 5 active tasks', '⚡ Ready in 0.4s'];
  const successRaw = props.success || props.result || props.status || '上下文瞬间满血复活！';
  const successText = typeof successRaw === 'object' ? successRaw.text || successRaw.label : String(successRaw);

  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const enterP = spring(lt, { stiffness: 210, damping: 16, delay: 0.04 });
  const rotX = sc.style === 'kinetic-neon' ? lerp(14, 0, enterP) + floatWave(lt, 2.0, 0.55, 0.2) : 0;
  const rotY = sc.style === 'kinetic-neon' ? lerp(-12, 0, enterP) + floatWave(lt, 2.6, 0.45, 1.0) : 0;

  const typeEnd = Math.max(0.75, Math.min(duration * 0.34, 1.55));
  const typeT = clamp((lt - 0.15) / Math.max(typeEnd - 0.15, 0.2));
  const streamStart = typeEnd + 0.14;
  const streamEnd = Math.max(streamStart + 0.5, duration * 0.66);
  const lineStep = (streamEnd - streamStart) / Math.max(lines.length, 1);

  const typeCol = { success: theme.success, warn: theme.accent2, accent: theme.accent, error: theme.danger };
  const linesHtml = lines.map((line, i) => {
    const lineDelay = streamStart + i * lineStep;
    if (lt < lineDelay) return '';
    const p = spring(lt, { stiffness: 280, damping: 17, delay: lineDelay });
    const rawText = typeof line === 'object' ? line.text || line.label || '' : String(line);
    const lType = typeof line === 'object' ? line.type : '';
    const color = (typeof line === 'object' && line.color) || typeCol[lType]
      || (/^[✓✔✅]/.test(rawText) ? theme.success : /^[⚡★▶→]/.test(rawText) ? theme.accent2 : /^\[/.test(rawText) ? theme.accent : /^[✕✖❌]/.test(rawText) ? theme.danger : [null, theme.accent2, theme.accent3][i % 3] || '#E2E8F0');
    return `<div style="display:flex;align-items:flex-start;gap:${Math.round(12 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round((safe.isPortrait ? 26 : isSplit ? 21 : 24) * u)}px;font-weight:700;line-height:1.45;color:${color};transform:translate3d(${lerp(-32 * u, 0, p).toFixed(1)}px,0,0);opacity:${clamp(p * 1.4).toFixed(3)};"><span style="opacity:0.45;user-select:none;">${String(i + 1).padStart(2, '0')}</span><span style="word-break:break-word;">${escapeHtml(rawText)}</span></div>`;
  }).join('');

  const execPct = clamp(remap(lt, streamStart, streamEnd, 0, 100));
  const succP = popScale(lt, Math.max(streamEnd + 0.06, duration * 0.65));
  const cmdFont = Math.round((command.length > 52 ? 21 : command.length > 34 ? 24 : command.length > 22 ? 27 : safe.isPortrait ? 32 : isSplit ? 26 : 30) * u);
  const barRadius = styleBadgeRadius(sc, u);

  const terminalWindow = renderWindowChrome({
    title: winTitle, styleConfig: sc, theme, u, accent: theme.accent3, darkSurface: true, lt, showScanlines: true,
    rightHtml: `<div style="width:${Math.round(11 * u)}px;height:${Math.round(11 * u)}px;border-radius:${sc.style === 'retro-crt' ? 2 : 999}px;background:${theme.success};opacity:${(0.45 + beat * 0.55).toFixed(2)};${sc.spec.useGlow ? `box-shadow:0 0 12px ${theme.success};` : ''}"></div>`,
    styleAttr: `width:${effLayout === 'center' && !safe.isPortrait ? '82%' : '100%'};transform:translate3d(0,${(lerp(38 * u, 0, enterP) + bobOf(sc, lt, 5 * u, 0.85, 0.4)).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.88, 1, enterP).toFixed(3)});opacity:${clamp(enterP * 1.4).toFixed(3)};`,
    innerHtml: `${renderSheenSweep(sc, lt, 46)}<div style="padding:${Math.round((isSplit ? 22 : 26) * u)}px;min-height:${Math.round((safe.isPortrait ? 450 : isSplit || isEditorial ? 320 : 340) * u)}px;display:flex;flex-direction:column;gap:${Math.round(18 * u)}px;"><div style="display:block;padding:${Math.round(14 * u)}px ${Math.round(20 * u)}px;border-radius:${styleRadius(sc, u, 0.6)}px;background:rgba(255,255,255,0.055);border:${styleBorderWidth(sc, u, 0.75)}px solid ${alphaColor(theme.accent, 0.55)};font-family:${sc.spec.fontMono};font-size:${cmdFont}px;font-weight:800;line-height:1.45;color:#FFFFFF;overflow-wrap:break-word;word-break:normal;"><span style="color:${theme.accent2};margin-right:${Math.round(10 * u)}px;">${escapeHtml(props.prompt || '$')}</span><span style="color:${theme.accent3};">${escapeHtml(command.slice(0, Math.floor(command.length * typeT)))}</span><span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(12 * u)}px;height:${Math.round(cmdFont * 0.92)}px;border-radius:2px;background:${theme.accent};opacity:${Math.floor(lt * 5.2) % 2 === 0 || typeT < 1 ? 1 : 0.15};"></span></div><div style="height:${Math.round(6 * u)}px;width:100%;border-radius:${barRadius}px;background:rgba(255,255,255,0.08);overflow:hidden;"><div style="height:100%;width:${execPct.toFixed(1)}%;border-radius:${barRadius}px;background:linear-gradient(90deg,${theme.accent},${theme.accent2},${theme.success});${sc.spec.useGlow ? `box-shadow:0 0 16px ${theme.success};` : ''}"></div></div><div style="display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;">${linesHtml}</div></div>`,
  });

  const successBadge = `<div style="display:inline-block;transform:translate3d(0,${bobOf(sc, lt, 4 * u, 1.4, 0.6).toFixed(1)}px,0) scale(${(succP * (1 + beat * 0.05)).toFixed(3)});opacity:${clamp(succP * 1.5).toFixed(3)};">${renderStyleTag(successText, sc, theme, u, theme.success, { icon: 'check', iconSize: 24, fontSize: safe.isPortrait ? 28 : isSplit ? 23 : 26, padX: 28, padY: 14, solid: true })}</div>`;
  const metaCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.accent3, padding: `${Math.round(18 * u)}px`,
    styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;`,
    innerHtml: `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:700;color:${theme.muted};">EXECUTION STATUS // ${Math.round(execPct)}%</div>${successBadge}`,
  });
  const edSideCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.accent3, padding: `${Math.round(22 * u)}px`,
    styleAttr: `height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.round(16 * u)}px;`,
    innerHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;"><div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">SHELL // ${escapeHtml(winTitle)}</div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(48 * u)}px;font-weight:950;color:${theme.accent3};font-variant-numeric:tabular-nums;">${Math.round(execPct)}%</div><div style="font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;color:${theme.muted};">${lines.length} log entries streamed</div></div>${successBadge}`,
  });

  return renderSceneShell('terminal-pop', ctx, {
    badge, title, splitTitle: title || 'CLI Execution', edTitle: title || 'Terminal Output', sub: props.sub || '', accent: theme.accent3,
    sideRatio: safe.isSquare ? 0.4 : 0.37, splitSideExtra: metaCard, mainHtml: terminalWindow,
    editorialRightHtml: edSideCard, gridTemplate: '1.46fr 0.74fr', centerGap: 0,
    centerFooterHtml: `<div style="margin-top:${Math.round(24 * u)}px;">${successBadge}</div>`,
  });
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
    id: String(n.id ?? `n${idx}`), label: n.label || n.title || n.name || String(n.id ?? `Node ${idx + 1}`),
    sub: n.sub || n.subtitle || n.desc || '', icon: n.icon || 'sparkle', color: n.color || n.accent || '',
    x: typeof n.x === 'number' ? n.x : null, y: typeof n.y === 'number' ? n.y : null, index: idx,
  }));
  const byId = new Map(nList.map((n) => [n.id, n]));
  const inDeg = new Map(nList.map((n) => [n.id, 0]));
  const adj = new Map(nList.map((n) => [n.id, []]));
  for (const e of edges) {
    const [from, to] = [String(e.from), String(e.to)];
    if (byId.has(from) && byId.has(to)) { adj.get(from).push(to); inDeg.set(to, (inDeg.get(to) || 0) + 1); }
  }
  const layerMap = new Map();
  const queue = nList.filter((n) => !inDeg.get(n.id)).map((n) => (layerMap.set(n.id, 0), n.id));
  if (!queue.length && nList.length) { layerMap.set(nList[0].id, 0); queue.push(nList[0].id); }
  while (queue.length) {
    const cur = queue.shift();
    const nextL = (layerMap.get(cur) || 0) + 1;
    for (const nxt of adj.get(cur) || []) {
      if ((layerMap.get(nxt) ?? -1) < nextL && nextL < nList.length) { layerMap.set(nxt, nextL); queue.push(nxt); }
    }
  }
  const rawLayers = [];
  for (const n of nList) {
    const l = layerMap.get(n.id) ?? 0;
    while (rawLayers.length <= l) rawLayers.push([]);
    rawLayers[l].push(n);
  }
  const visualRows = [];
  for (const layer of rawLayers) {
    const baseL = layerMap.get(layer[0].id) ?? 0;
    if (isPortrait && layer.length >= 4) {
      const half = Math.ceil(layer.length / 2);
      visualRows.push({ nodes: layer.slice(0, half), logicalLayer: baseL }, { nodes: layer.slice(half), logicalLayer: baseL + 0.35 });
    } else visualRows.push({ nodes: layer, logicalLayer: baseL });
  }
  const maxPerRow = Math.max(...visualRows.map((r) => r.nodes.length), 1);
  const isLinearLand = !isPortrait && maxPerRow === 1 && visualRows.length >= 4;
  const nodeH = isPortrait ? (visualRows.length >= 4 ? 126 : 146) : isLinearLand ? 138 : maxPerRow >= 4 ? 112 : 132;
  const padY = nodeH / 2 + 28;
  visualRows.forEach((row, rIdx) => {
    const len = row.nodes.length;
    const w = isPortrait ? (len === 1 ? 470 : len === 2 ? 392 : 274) : isLinearLand ? 308 : visualRows.length <= 3 ? 340 : 278;
    const padX = w / 2 + 22;
    const rowFrac = visualRows.length === 1 ? 0.5 : rIdx / (visualRows.length - 1);
    row.nodes.forEach((node, cIdx) => {
      const colFrac = len === 1 ? 0.5 : cIdx / (len - 1);
      if (node.x !== null && node.y !== null) {
        node.px = lerp(padX, vbW - padX, clamp(node.x));
        node.py = lerp(padY, vbH - padY, clamp(node.y));
      } else if (isPortrait) {
        node.px = lerp(padX, vbW - padX, colFrac);
        node.py = lerp(padY, vbH - padY, rowFrac);
      } else if (isLinearLand) {
        node.px = lerp(padX, vbW - padX, rowFrac);
        node.py = lerp(vbH * 0.3, vbH * 0.7, rIdx % 2 === 0 ? 0 : 1);
      } else {
        node.px = lerp(padX, vbW - padX, rowFrac);
        node.py = lerp(padY, vbH - padY, colFrac);
      }
      Object.assign(node, { w, h: nodeH, layerOrder: row.logicalLayer, visualRow: rIdx });
    });
  });
  return { nodes: nList, byId };
}

function renderVectorFlow(ctx) {
  const { scene, lt, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const title = props.title || props.headline || 'Architecture Flow';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || 'VECTOR FLOW';
  const rawNodes = Array.isArray(props.nodes) && props.nodes.length ? props.nodes : [
    { id: 'src', label: 'Source', sub: 'Single Truth', icon: 'folder' },
    { id: 'hub', label: 'Sync Hub', sub: 'Hardlink / Engine', icon: 'link' },
    { id: 'a', label: 'Claude', sub: 'Agent A', icon: 'bot' },
    { id: 'b', label: 'Codex', sub: 'Agent B', icon: 'cpu' },
  ];
  const rawEdges = Array.isArray(props.edges) && props.edges.length ? props.edges : rawNodes.slice(1).map((n, i) => ({ from: rawNodes[i === 0 ? 0 : 1].id, to: n.id }));

  const compactGraph = effLayout !== 'center';
  const verticalMode = safe.isPortrait || (compactGraph && safe.isSquare);
  const vbW = safe.isPortrait ? 880 : compactGraph && safe.isSquare ? 880 : compactGraph ? 1160 : 1620;
  const vbH = safe.isPortrait ? 920 : compactGraph && safe.isSquare ? 780 : compactGraph ? 620 : 560;
  const { nodes, byId } = layoutVectorGraph(rawNodes, rawEdges, vbW, vbH, verticalMode);
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC'];

  const gridTicks = [];
  if (sc.style !== 'keynote-aurora') {
    const strokeCol = sc.style === 'swiss-editorial' ? sc.palette.ruleColor : theme.grid;
    const dash = sc.style === 'retro-crt' ? ' stroke-dasharray="6 8"' : '';
    for (let gx = 80; gx < vbW; gx += 120) gridTicks.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${vbH}" stroke="${strokeCol}" stroke-width="1"${dash}/>`);
    for (let gy = 80; gy < vbH; gy += 120) gridTicks.push(`<line x1="0" y1="${gy}" x2="${vbW}" y2="${gy}" stroke="${strokeCol}" stroke-width="1"${dash}/>`);
  }

  const labelRx = sc.spec.badgeRadius >= 999 ? 17 : Math.max(4, sc.spec.badgeRadius);
  const edgeLabels = [];
  const edgesSvg = rawEdges.map((e, eIdx) => {
    const [src, dst] = [byId.get(String(e.from)), byId.get(String(e.to))];
    if (!src || !dst) return '';
    const [dx, dy] = [dst.px - src.px, dst.py - src.py];
    const horiz = !verticalMode && Math.abs(dx) >= Math.abs(dy) * 0.65;
    const p0 = horiz ? { x: src.px + Math.sign(dx || 1) * (src.w / 2), y: src.py } : { x: src.px, y: src.py + Math.sign(dy || 1) * (src.h / 2) };
    const p3 = horiz ? { x: dst.px - Math.sign(dx || 1) * (dst.w / 2), y: dst.py } : { x: dst.px, y: dst.py - Math.sign(dy || 1) * (dst.h / 2) };
    const longJump = verticalMode && dst.visualRow - src.visualRow >= 2;
    const p1 = horiz ? { x: lerp(p0.x, p3.x, 0.52), y: p0.y } : longJump ? { x: clamp(src.px + (dst.px < vbW / 2 ? -vbW * 0.44 : vbW * 0.44), 18, vbW - 18), y: lerp(p0.y, p3.y, 0.28) } : { x: p0.x, y: lerp(p0.y, p3.y, 0.52) };
    const p2 = horiz ? { x: lerp(p0.x, p3.x, 0.48), y: p3.y } : longJump ? { x: clamp(dst.px + (dst.px < vbW / 2 ? -140 : 140), 18, vbW - 18), y: lerp(p0.y, p3.y, 0.78) } : { x: p3.x, y: lerp(p0.y, p3.y, 0.48) };

    const edgeDelay = 0.24 + (src.layerOrder || 0) * 0.22 + eIdx * 0.06;
    const drawP = easeInOutCubic(remap(lt, edgeDelay, edgeDelay + 0.55));
    const edgeCol = e.color || palette[eIdx % palette.length];
    const approxLen = Math.hypot(p3.x - p0.x, p3.y - p0.y) * 1.38 + 40;
    const dPath = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}, ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`;
    let beads = '';
    if (drawP > 0.35) {
      for (let b = 0; b < 2; b++) {
        const uPos = (lt * 0.62 + eIdx * 0.19 + b * 0.5) % 1;
        if (uPos <= drawP) {
          const pt = evalCubicBezier(p0, p1, p2, p3, uPos);
          beads += `${sc.spec.useGlow ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${(12 + beat * 4).toFixed(1)}" fill="${alphaColor(edgeCol, 0.32)}"/>` : ''}<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="6" fill="${theme.isLight ? sc.palette.ink : '#FFFFFF'}"/><circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="${edgeCol}"/>`;
        }
      }
    }
    if (e.label && drawP > 0.55) {
      const mid = evalCubicBezier(p0, p1, p2, p3, longJump ? 0.78 : 0.5);
      const lw = Math.max(88, String(e.label).length * 15 + 26);
      edgeLabels.push(`<g transform="translate(${mid.x.toFixed(1)},${mid.y.toFixed(1)}) scale(${popScale(lt, edgeDelay + 0.32).toFixed(3)})">${sc.style === 'neo-brutal' ? `<rect x="${(-lw / 2 + 4).toFixed(1)}" y="-13" width="${lw}" height="34" rx="${labelRx}" fill="${sc.palette.shadowColor}"/>` : ''}<rect x="${(-lw / 2).toFixed(1)}" y="-17" width="${lw}" height="34" rx="${labelRx}" fill="${sc.palette.surfaceStrong}" stroke="${sc.style === 'neo-brutal' ? sc.palette.border : edgeCol}" stroke-width="${sc.style === 'neo-brutal' ? 2.5 : 2}"/><text x="0" y="6" text-anchor="middle" fill="${theme.text}" font-size="18" font-weight="800" font-family="${sc.spec.fontMono}">${escapeHtml(e.label)}</text></g>`);
    }
    const dash = `stroke-dasharray="${approxLen.toFixed(1)}" stroke-dashoffset="${(approxLen * (1 - drawP)).toFixed(1)}"`;
    return `<g>${sc.spec.useGlow ? `<path d="${dPath}" fill="none" stroke="${alphaColor(edgeCol, 0.25)}" stroke-width="11" stroke-linecap="round" ${dash}/>` : ''}<path d="${dPath}" fill="none" stroke="${edgeCol}" stroke-width="${sc.style === 'swiss-editorial' ? 3.2 : 4.2}" stroke-linecap="round" ${dash}/>${beads}</g>`;
  }).join('');

  const nodeRx = Math.max(4, Math.round(sc.spec.radius * 0.85));
  const nodeSw = sc.style === 'neo-brutal' ? 3.5 : sc.style === 'swiss-editorial' ? 1.8 : 2.8;
  const visLen = (s) => [...String(s || '')].reduce((a, ch) => a + (/[^\x00-\x7F]/.test(ch) ? 1.55 : 1), 0);
  const nodesSvg = nodes.map((n, idx) => {
    const col = n.color || palette[idx % palette.length];
    const scPop = popScale(lt, 0.08 + (n.layerOrder || 0) * 0.2 + (idx % 4) * 0.055);
    const [x0, y0] = [-n.w / 2, -n.h / 2];
    const availW = n.w - 94;
    const labelFont = clamp(Math.floor(availW / (Math.max(1, visLen(n.label)) * 0.62)), 16, n.w < 315 ? 22 : 26);
    const subFont = clamp(Math.floor(availW / (Math.max(1, visLen(n.sub)) * 0.58)), 13, n.w < 315 ? 16 : 19);
    const halo = sc.style === 'neo-brutal'
      ? `<rect x="${(x0 + 7).toFixed(1)}" y="${(y0 + 7).toFixed(1)}" width="${n.w}" height="${n.h}" rx="${nodeRx}" fill="${theme.isLight ? sc.palette.shadowColor : col}"/>`
      : sc.spec.useGlow ? `<rect x="${(x0 - 4).toFixed(1)}" y="${(y0 - 4).toFixed(1)}" width="${(n.w + 8).toFixed(1)}" height="${(n.h + 8).toFixed(1)}" rx="${nodeRx + 4}" fill="${alphaColor(col, 0.16 + beat * 0.08)}"/>` : '';
    return `<g transform="translate(${n.px.toFixed(1)},${(n.py + bobOf(sc, lt, 5.5, 1.0 + (idx % 3) * 0.18, idx * 1.15)).toFixed(1)}) scale(${(scPop * (1 + beat * 0.028)).toFixed(3)})" opacity="${clamp(scPop * 1.45).toFixed(3)}">${halo}<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${n.w}" height="${n.h}" rx="${nodeRx}" fill="${sc.palette.surfaceStrong}" stroke="${sc.style === 'neo-brutal' ? sc.palette.border : col}" stroke-width="${nodeSw}"/><rect x="${(x0 + 16).toFixed(1)}" y="-26" width="52" height="52" rx="${Math.max(4, Math.round(nodeRx * 0.72))}" fill="${alphaColor(col, 0.2)}"/>${renderSvgIconPaths(n.icon, x0 + 42, 0, 28, col)}<text x="${(x0 + 80).toFixed(1)}" y="${n.sub ? -6 : 9}" fill="${theme.text}" font-size="${labelFont}" font-weight="900" font-family="${sc.spec.fontDisplay}">${escapeHtml(n.label)}</text>${n.sub ? `<text x="${(x0 + 80).toFixed(1)}" y="24" fill="${theme.muted}" font-size="${subFont}" font-weight="600" font-family="${sc.spec.fontDisplay}">${escapeHtml(n.sub)}</text>` : ''}</g>`;
  }).join('');

  const stageFrame = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.accent2, padding: `${Math.round(14 * u)}px`,
    styleAttr: `width:100%;flex:1;min-height:${effLayout === 'split-left' || effLayout === 'split-right' ? Math.round((safe.isSquare ? 480 : 460) * u) : 0}px;overflow:hidden;display:flex;align-items:center;justify-content:center;`,
    innerHtml: `<svg viewBox="0 0 ${vbW} ${vbH}" style="width:100%;height:100%;overflow:visible;">${gridTicks.join('')}${edgesSvg}${nodesSvg}${edgeLabels.join('')}</svg>`,
  });

  const indexRows = nodes.slice(0, 5).map((n, idx) => {
    const col = n.color || palette[idx % palette.length];
    const p = popScale(lt, 0.14 + idx * 0.08);
    return `<div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(8 * u)}px ${Math.round(12 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;background:${sc.palette.surfaceAlt};border:1px solid ${alphaColor(col, 0.38)};transform:scale(${p.toFixed(3)});opacity:${clamp(p * 1.4).toFixed(3)};"><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:900;color:${col};">${String(idx + 1).padStart(2, '0')}</span><span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(20 * u)}px;font-weight:800;color:${theme.text};">${escapeHtml(n.label)}</span></div>`;
  }).join('');

  const mkIndexCard = (hdr, fullH) => renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.accent2, padding: `${Math.round((fullH ? 18 : 16) * u)}px`,
    styleAttr: `${fullH ? 'height:100%;justify-content:center;' : 'width:100%;'}display:flex;flex-direction:column;gap:${Math.round((fullH ? 10 : 8) * u)}px;`,
    innerHtml: `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round((fullH ? 18 : 17) * u)}px;font-weight:800;color:${sc.palette.kickerColor};">${hdr}</div>${indexRows}`,
  });

  return renderSceneShell('vector-flow', ctx, {
    badge, title, sub, accent: theme.accent2, sideRatio: safe.isSquare ? 0.37 : 0.34,
    splitSideExtra: mkIndexCard(`TOPOLOGY // ${nodes.length} NODES`, false), mainHtml: stageFrame,
    editorialRightHtml: mkIndexCard('FLOW INDEX', true), gridTemplate: '1.52fr 0.68fr', centerGap: 0,
  });
}

// ---------------------------------------------------------------------------
// 5. BENTO-CARDS: Style-aware flipping cards + scanner sweep + status tags
// ---------------------------------------------------------------------------
function renderBentoCards(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const title = props.title || props.headline || 'Key Highlights';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || '';
  const cards = [props.cards, props.items].find((a) => Array.isArray(a) && a.length) || [
    { title: 'AGENTS.md', desc: 'Cross-agent rules & workspace contract', tag: 'RULES', icon: 'shield' },
    { title: 'CONTEXT.md', desc: 'Architecture & active technical truth', tag: 'MEMORY', icon: 'brain' },
    { title: 'TASKS.md', desc: 'Ordered milestones & live progress', tag: 'TRACK', icon: 'layers' },
    { title: 'HANDOFF.md', desc: 'Zero-amnesia instant session relay', tag: 'RELAY', icon: 'rocket' },
  ];

  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC', '#FF7B54'];
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const cols = safe.isPortrait ? (cards.length <= 5 ? 1 : 2)
    : isSplit ? ((safe.isSquare && cards.length <= 3) || cards.length <= 2 ? 1 : 2)
      : cards.length <= 2 || cards.length === 4 ? 2 : 3;

  const scanStart = Math.min(0.55, duration * 0.22);
  const scanEnd = Math.max(scanStart + 0.8, duration * 0.82);
  const scanPct = remap(lt, scanStart, scanEnd, -6, 108);

  const renderCard = (card, i, featured = false) => {
    const col = card.accent || card.color || palette[i % palette.length];
    const p = spring(lt, { stiffness: 250, damping: 16, delay: 0.08 + i * 0.09 });
    const flipDeg = sc.style === 'swiss-editorial' ? 0 : lerp(safe.isPortrait ? -42 : 46, 0, p);
    const cardPct = ((Math.floor(i / Math.max(cols, 1)) + 0.5) / Math.max(Math.ceil(cards.length / Math.max(cols, 1)), 1)) * 100;
    const okPop = popScale(lt, lerp(scanStart, scanEnd, clamp(cardPct / 100)));
    const scanGlow = Math.exp(-Math.pow((scanPct - cardPct) / 14, 2));
    const compact = (safe.isPortrait && cards.length >= 5) || (isSplit && cards.length >= 4);
    const iconBoxSz = Math.round((compact ? 52 : featured ? 76 : 64) * u);
    const cardTag = card.tag || card.badge || '';
    const cardDesc = card.desc || card.subtitle || card.text || '';

    return renderCardFrame({
      styleConfig: sc, theme, safe, accent: col,
      padding: `${Math.round((compact ? 16 : featured ? 26 : 21) * u)}px ${Math.round((compact ? 18 : 22) * u)}px`,
      styleAttr: `display:flex;${featured ? 'flex-direction:column;align-items:flex-start;justify-content:space-between;grid-row:span 2;' : 'flex-direction:row;align-items:center;'}gap:${Math.round((compact ? 14 : 18) * u)}px;overflow:hidden;transform:translate3d(0,${bobOf(sc, lt, 3.2 * u, 1.05 + (i % 3) * 0.15, i * 0.9).toFixed(1)}px,0) rotateX(${(safe.isPortrait ? flipDeg : 0).toFixed(1)}deg) rotateY(${(!safe.isPortrait ? flipDeg : 0).toFixed(1)}deg) scale(${(lerp(0.86, 1, p) * (1 + scanGlow * 0.03)).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};`,
      innerHtml: `<div style="width:${iconBoxSz}px;height:${iconBoxSz}px;border-radius:${styleRadius(sc, u, 0.65)}px;background:${alphaColor(col, 0.18)};border:${styleBorderWidth(sc, u, 0.8)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : alphaColor(col, 0.65)};display:flex;align-items:center;justify-content:center;flex-shrink:0;transform:scale(${(1 + beat * 0.05).toFixed(3)});">${renderIcon(card.icon || 'file', col, Math.round((compact ? 26 : 32) * u))}</div><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:${Math.round(5 * u)}px;"><div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;flex-wrap:wrap;"><span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 24 : featured ? 34 : 29) * u)}px;font-weight:900;color:${theme.text};line-height:1.18;">${escapeHtml(card.title || card.name || `Item ${i + 1}`)}</span>${cardTag ? renderStyleTag(cardTag, sc, theme, u, col, { fontSize: 16, padX: 10, padY: 3 }) : ''}</div>${cardDesc ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 19 : 22) * u)}px;font-weight:600;color:${theme.muted};line-height:1.32;">${escapeHtml(cardDesc)}</div>` : ''}</div><div style="transform:scale(${okPop.toFixed(3)});opacity:${clamp(okPop * 1.5).toFixed(3)};flex-shrink:0;">${renderStyleTag(card.status || 'OK', sc, theme, u, theme.success, { icon: 'check', iconSize: 16, fontSize: 18, padX: 14, padY: 7, solid: true })}</div>`,
    });
  };

  let scannerHtml = '';
  if (lt >= scanStart && lt <= scanEnd + 0.15 && !isEditorial) {
    const scanStyle = sc.spec.useGlow
      ? `left:-2%;right:-2%;height:${Math.round(5 * u)}px;border-radius:999px;background:linear-gradient(90deg,transparent,${theme.accent2},#FFFFFF,${theme.accent},transparent);box-shadow:0 0 26px ${theme.accent2},0 0 52px ${theme.accent};`
      : sc.style === 'neo-brutal' ? `left:0;right:0;height:${Math.round(4 * u)}px;background:${theme.accent};`
        : sc.style === 'swiss-editorial' ? `left:0;right:0;height:${Math.max(1, Math.round(2 * u))}px;background:${theme.accent};`
          : `left:0;right:0;height:${Math.round(3 * u)}px;background:linear-gradient(90deg,transparent,${alphaColor(theme.accent, 0.5)},transparent);`;
    scannerHtml = `<div style="position:absolute;${scanStyle}top:${scanPct.toFixed(2)}%;pointer-events:none;z-index:6;"></div>`;
  }

  const countCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.accent, padding: `${Math.round(16 * u)}px ${Math.round(20 * u)}px`,
    styleAttr: 'width:100%;display:flex;align-items:center;justify-content:space-between;',
    innerHtml: `<span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${theme.muted};">MODULES</span><span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(32 * u)}px;font-weight:950;color:${theme.accent};">${String(cards.length).padStart(2, '0')}</span>`,
  });
  const hasFeatured = isEditorial && cards.length >= 3;
  const gridCols = isEditorial ? (hasFeatured ? '1.15fr 1fr' : 'repeat(2,minmax(0,1fr))') : `repeat(${cols},minmax(0,1fr))`;
  const gridGap = Math.round((isEditorial ? 18 : isSplit ? 14 : safe.isPortrait && cards.length >= 5 ? 16 : 20) * u);
  const gridHtml = `<div style="position:relative;width:100%;${effLayout === 'center' ? 'flex:1;display:flex;align-items:center;justify-content:center;' : isEditorial ? 'flex:1;min-height:0;' : ''}"><div style="width:100%;display:grid;grid-template-columns:${gridCols};gap:${gridGap}px;${isEditorial ? 'align-content:center;' : ''}">${cards.map((c, i) => renderCard(c, i, hasFeatured && i === 0)).join('')}</div>${scannerHtml}</div>`;

  return renderSceneShell('bento-cards', ctx, {
    badge, title, sub, accent: theme.accent, sideRatio: safe.isSquare ? 0.38 : 0.34,
    splitSideExtra: countCard, mainHtml: gridHtml, centerGap: 0, centerAlign: isEditorial ? 'flex-start' : 'center',
  });
}

// ---------------------------------------------------------------------------
// 6. BEFORE-AFTER: Style-aware wipe stage + comparison cards
// ---------------------------------------------------------------------------
function renderBeforeAfter(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const title = props.title || props.headline || 'Before vs After';
  const badge = props.badge || 'TRANSFORMATION';
  const before = props.before || { label: 'Before', items: ['重复解释上下文', '熬夜抓狂调试'] };
  const after = props.after || { label: 'After', items: ['一条指令无缝接力', '优雅喝咖啡交付'] };
  const beforeImg = resolveAsset(before.image || props.image || '', assets);
  const afterImg = resolveAsset(after.image || props.image || '', assets);
  const sharedImg = Boolean(beforeImg && beforeImg === afterImg);
  const hasVisual = Boolean(beforeImg || afterImg);
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const wipeT = easeInOutCubic(remap(lt, duration * 0.18, duration * 0.66));
  const afterSparkle = clamp(remap(lt, duration * 0.55, duration * 0.78));
  const showSparkles = allowSparkles(sc);

  let mediaBlock = '';
  if (hasVisual) {
    const frameP = spring(lt, { stiffness: 220, damping: 16, delay: 0.06 });
    const kb = lerp(1.01, 1.07, clamp(lt / Math.max(duration, 0.5)));
    const wipePos = sharedImg ? lerp(92, 50, wipeT) : 100 - lerp(14, 86, wipeT);
    const handleSh = sc.style === 'neo-brutal' ? `${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor}` : sc.spec.useGlow ? `0 0 26px ${alphaColor(theme.accent2, 0.65)}` : `0 6px 18px ${theme.shadow}`;
    mediaBlock = renderCardFrame({
      styleConfig: sc, theme, safe, accent: theme.accent2, padding: 0,
      styleAttr: `width:100%;height:${Math.round((safe.isPortrait ? 420 : isSplit || isEditorial ? 320 : 390) * u)}px;overflow:hidden;background:${sc.palette.codeBg};transform:scale(${lerp(0.92, 1, frameP).toFixed(3)});opacity:${clamp(frameP * 1.4).toFixed(3)};flex-shrink:0;`,
      innerHtml: `<img src="${escapeHtml(beforeImg || afterImg)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});filter:saturate(${sharedImg ? 0.55 : 0.65}) contrast(1.05);"/><div style="position:absolute;inset:0;background:linear-gradient(135deg,${alphaColor(theme.danger, 0.24)},transparent 65%);pointer-events:none;"></div><div style="position:absolute;inset:0;clip-path:inset(0 0 0 ${wipePos.toFixed(2)}%);"><img src="${escapeHtml(afterImg || beforeImg)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kb.toFixed(4)});filter:saturate(1.18) brightness(1.05);"/><div style="position:absolute;inset:0;background:linear-gradient(315deg,${alphaColor(theme.success, 0.2)},transparent 58%);pointer-events:none;"></div></div><div style="position:absolute;top:0;bottom:0;left:${wipePos.toFixed(2)}%;width:${Math.round(5 * u)}px;transform:translateX(-50%);background:linear-gradient(180deg,${theme.accent2},#FFFFFF,${theme.success});${sc.spec.useGlow ? `box-shadow:0 0 22px ${theme.accent2},0 0 40px ${theme.success};` : ''}z-index:4;"><div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(${(1 + beat * 0.08).toFixed(3)});width:${Math.round(58 * u)}px;height:${Math.round(58 * u)}px;border-radius:${sc.style === 'neo-brutal' || sc.style === 'retro-crt' ? styleBadgeRadius(sc, u) : 999}px;background:${sc.palette.surfaceStrong};border:3px solid ${sc.style === 'neo-brutal' ? sc.palette.border : theme.accent2};color:${theme.text};display:flex;align-items:center;justify-content:center;font-size:${Math.round(26 * u)}px;font-weight:900;box-shadow:${handleSh};">⇄</div></div><div style="position:absolute;left:${Math.round(16 * u)}px;top:${Math.round(16 * u)}px;z-index:5;">${renderStyleTag(before.label || before.title || 'BEFORE', sc, theme, u, theme.danger, { icon: 'x', iconSize: 16, fontSize: 19, padX: 16, padY: 7, solid: true })}</div><div style="position:absolute;right:${Math.round(16 * u)}px;top:${Math.round(16 * u)}px;transform:scale(${(0.9 + afterSparkle * 0.12 + beat * 0.04).toFixed(3)});z-index:5;">${renderStyleTag(after.label || after.title || 'AFTER', sc, theme, u, theme.success, { icon: 'check', iconSize: 16, fontSize: 19, padX: 16, padY: 7, solid: true })}</div>${showSparkles && afterSparkle > 0.05 ? renderSparkleStar(78, 22, Math.round(30 * u), theme.accent2, lt, 0.2) + renderSparkleStar(88, 72, Math.round(26 * u), theme.success, lt, 0.7) : ''}`,
    });
  }

  const [beforeItems, afterItems] = [before, after].map((side) => (Array.isArray(side.items) ? side.items : Array.isArray(side.points) ? side.points : []));
  const mkSideCard = (side, items, fallbackItems, isAfter) => {
    const col = isAfter ? theme.success : theme.danger;
    const p = spring(lt, isAfter ? { stiffness: 260, damping: 14, delay: Math.min(0.45, duration * 0.32) } : { stiffness: 240, damping: 16, delay: 0.12 });
    const tx = isAfter ? `translate3d(0,${bobOf(sc, lt, 4.5 * u, 1.15, 0.8).toFixed(1)}px,0) scale(${(lerp(0.88, 1, p) * (1 + beat * 0.025)).toFixed(3)})`
      : `translate3d(${(allowStickers(sc) ? wiggle(lt, 1.8, 5.5) * (1 - wipeT * 0.7) : 0).toFixed(1)}px,0,0) scale(${lerp(0.9, 1, p).toFixed(3)})`;
    const list = (items.length ? items : fallbackItems).slice(0, 4).map((item, idx) => {
      const bp = popScale(lt, (isAfter ? duration * 0.36 : 0.18) + idx * 0.09);
      return `<div style="display:flex;align-items:flex-start;gap:${Math.round(10 * u)}px;font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait && hasVisual ? 21 : isSplit ? 20 : 23) * u)}px;font-weight:700;color:${theme.text};line-height:1.32;transform:translate3d(${lerp(isAfter ? 20 * u : -20 * u, 0, clamp(bp)).toFixed(1)}px,0,0);opacity:${clamp(bp * 1.4).toFixed(3)};"><span style="width:${Math.round(24 * u)}px;height:${Math.round(24 * u)}px;margin-top:${Math.round(2 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;background:${alphaColor(col, 0.2)};border:1.5px solid ${col};display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">${renderIcon(isAfter ? 'check' : 'x', col, Math.round(14 * u))}</span><span>${escapeHtml(typeof item === 'object' ? item.text || item.label : item)}</span></div>`;
    }).join('');
    return renderCardFrame({
      styleConfig: sc, theme, safe, accent: col, padding: `${Math.round((isSplit ? 18 : 22) * u)}px`,
      styleAttr: `display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;transform:${tx};opacity:${clamp(p * 1.4).toFixed(3)};`,
      innerHtml: `<div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;font-family:${sc.spec.fontDisplay};font-size:${Math.round(24 * u)}px;font-weight:900;color:${col};">${renderIcon(isAfter ? 'sparkle' : 'warning', col, Math.round(22 * u))}<span>${escapeHtml(side.label || side.title || (isAfter ? 'After' : 'Before'))}</span></div>${list}${isAfter && showSparkles && afterSparkle > 0.1 ? renderSparkleStar(92, 14, Math.round(24 * u), theme.accent2, lt, 0.5) : ''}`,
    });
  };

  const beforeCard = mkSideCard(before, beforeItems, ['手忙脚乱', '上下文丢失'], false);
  const afterCard = mkSideCard(after, afterItems, ['一键瞬间接力', '丝滑高效交付'], true);
  const cardsRow = beforeItems.length || afterItems.length || !hasVisual
    ? `<div style="display:grid;grid-template-columns:${safe.isPortrait && !hasVisual ? '1fr' : '1fr 1fr'};gap:${Math.round(18 * u)}px;width:100%;">${beforeCard}${afterCard}</div>` : '';
  const combinedMain = hasVisual ? `<div style="display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;width:100%;">${mediaBlock}${cardsRow}</div>` : cardsRow;

  return renderSceneShell('before-after', ctx, {
    badge, title, sub: props.sub || '', accent: theme.accent2, sideRatio: safe.isSquare ? 0.36 : 0.34,
    mainHtml: isSplit ? combinedMain : `${mediaBlock}${cardsRow}`,
    editorialLeftHtml: hasVisual ? mediaBlock : beforeCard,
    editorialRightHtml: hasVisual ? `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;">${beforeCard}${afterCard}</div>` : afterCard,
    gridTemplate: hasVisual ? '1.28fr 0.92fr' : '0.86fr 1.14fr', centerGap: 20,
  });
}

// ---------------------------------------------------------------------------
// 7. COUNTER-SURGE: Style-aware rolling odometer numbers + rising SVG chart
// ---------------------------------------------------------------------------
function parseNumericMetric(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return { num: raw, decimals: Number.isInteger(raw) ? 0 : 1, extraSuffix: '' };
  const str = String(raw ?? '0');
  const m = str.match(/(-?\d+(?:\.\d+)?)(.*)/);
  if (!m) return { num: 0, decimals: 0, extraSuffix: str };
  const n = parseFloat(m[1]);
  return { num: Number.isFinite(n) ? n : 0, decimals: Math.min(m[1].includes('.') ? m[1].split('.')[1].length : 0, 2), extraSuffix: m[2] || '' };
}

function renderCounterSurge(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const title = props.title || props.headline || 'By The Numbers';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || 'PERFORMANCE';
  const metrics = [props.metrics, props.stats].find((a) => Array.isArray(a) && a.length) || [
    { value: 0, suffix: ' deps', label: 'Pure Node ESM' },
    { value: 60, suffix: 'fps', label: 'Deterministic CDP' },
    { value: 18, suffix: '+', label: 'Motion Scenes' },
  ];
  const tags = [props.tags, props.pills].find(Array.isArray) || ['Zero Build', '100% Offline', 'Beat Synced'];
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA'];
  const sliced = metrics.slice(0, 4);
  const cols = safe.isPortrait ? (sliced.length === 2 || sliced.length >= 4 ? 2 : 1)
    : isSplit ? Math.min(sliced.length, 2) : isEditorial ? (sliced.length >= 3 ? 2 : 1) : Math.min(sliced.length, 4);

  const metricsGrid = `<div style="width:100%;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${Math.round(16 * u)}px;">${sliced.map((m, idx) => {
    const col = m.color || palette[idx % palette.length];
    const delay = 0.08 + idx * 0.11;
    const cardP = popScale(lt, delay);
    const countT = easeOutCubic(remap(lt, delay + 0.06, Math.min(duration * 0.72, delay + 1.1)));
    const parsed = parseNumericMetric(m.value);
    const curVal = lerp(0, parsed.num, countT);
    const formatted = parsed.decimals > 0 ? curVal.toFixed(parsed.decimals) : Math.round(curVal).toLocaleString('en-US');
    const numSz = Math.round((safe.isPortrait && cols === 1 ? 82 : isSplit || isEditorial ? 56 : 70) * u);
    const numSh = sc.spec.useGlow ? `text-shadow:0 0 26px ${alphaColor(col, 0.35)};` : sc.style === 'neo-brutal' ? `text-shadow:${Math.round(3 * u)}px ${Math.round(3 * u)}px 0 ${sc.palette.shadowColor};` : '';
    const isSwiss = sc.style === 'swiss-editorial';
    return renderCardFrame({
      styleConfig: sc, theme, safe, accent: col, padding: `${Math.round((isSplit || isEditorial ? 18 : 24) * u)}px ${Math.round(20 * u)}px`,
      styleAttr: `display:flex;flex-direction:column;align-items:${isSwiss ? 'flex-start' : 'center'};justify-content:center;text-align:${isSwiss ? 'left' : 'center'};gap:${Math.round(6 * u)}px;transform:translate3d(0,${bobOf(sc, lt, 4 * u, 1.05 + idx * 0.12, idx * 1.3).toFixed(1)}px,0) scale(${(cardP * (countT > 0.96 ? 1 + beat * 0.04 : 1)).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};`,
      innerHtml: `<div style="font-family:${sc.style === 'retro-crt' ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${numSz}px;font-weight:950;line-height:1.02;font-variant-numeric:tabular-nums;color:${sc.style === 'neo-brutal' && theme.isLight ? sc.palette.ink : col};${numSh}">${escapeHtml(m.prefix || '')}${escapeHtml(formatted)}<span style="font-size:${Math.round(numSz * 0.56)}px;">${escapeHtml((m.suffix ?? '') + parsed.extraSuffix)}</span></div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isSplit ? 21 : 24) * u)}px;font-weight:800;color:${theme.text};">${escapeHtml(m.label || '')}</div>${m.sub ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(18 * u)}px;font-weight:600;color:${theme.muted};">${escapeHtml(m.sub)}</div>` : ''}`,
    });
  }).join('')}</div>`;

  const rawBars = [props.bars, props.series].find((a) => Array.isArray(a) && a.length) || [18, 28, 40, 52, 68, 84, 100];
  const maxBar = Math.max(...rawBars.map((v) => Number(v) || 0), 1);
  const [chartW, chartH, padX, padB, padT] = [860, safe.isPortrait ? 260 : isEditorial ? 240 : 200, 48, 26, 34];
  const usableH = chartH - padB - padT;
  const step = (chartW - padX * 2) / rawBars.length;
  const barW = step * 0.56;
  const barRx = sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? 3 : sc.style === 'neo-brutal' ? 4 : 12;
  const pts = [];
  const barsSvg = rawBars.map((val, i) => {
    const ratio = clamp((Number(val) || 0) / maxBar, 0.08, 1);
    const bh = usableH * ratio * clamp(spring(lt, { stiffness: 210, damping: 16, delay: 0.22 + i * 0.07 }), 0, 1.14) * (1 + beat * 0.04);
    const bx = padX + i * step + (step - barW) / 2;
    pts.push({ x: bx + barW / 2, y: chartH - padB - usableH * ratio - 10 });
    return `<rect x="${bx.toFixed(1)}" y="${(chartH - padB - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, bh).toFixed(1)}" rx="${barRx}" fill="${alphaColor(palette[i % palette.length], 0.88)}"${sc.style === 'neo-brutal' ? ` stroke="${sc.palette.border}" stroke-width="2.5"` : ''}/>`;
  }).join('');

  const sparkP = easeInOutCubic(remap(lt, 0.35, Math.min(duration * 0.78, 1.6)));
  const lastPt = pts[pts.length - 1] || { x: chartW - padX, y: padT };
  const chartCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.accent2, padding: `${Math.round(14 * u)}px`, styleAttr: 'width:100%;',
    innerHtml: `<svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:${Math.round((safe.isPortrait || isEditorial ? 240 : isSplit ? 165 : 185) * u)}px;overflow:visible;"><line x1="${padX}" y1="${chartH - padB}" x2="${chartW - padX}" y2="${chartH - padB}" stroke="${sc.palette.border}" stroke-width="2"/>${barsSvg}<path d="${pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ')}" fill="none" stroke="${theme.isLight ? sc.palette.ink : '#FFFFFF'}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1400" stroke-dashoffset="${(1400 * (1 - sparkP)).toFixed(1)}"${sc.spec.useGlow ? ` style="filter:drop-shadow(0 0 10px ${theme.accent2});"` : ''}/>${sparkP > 0.9 ? `${sc.spec.useGlow ? `<circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="${(14 + beat * 7).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.32)}"/>` : ''}<circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="7" fill="${theme.accent2}"/>` : ''}</svg>`,
  });

  const tagsHtml = tags.slice(0, 5).map((tag, i) => renderAnimatedTag(tag, sc, theme, u, palette[i % palette.length], lt, 0.42 + i * 0.09, { bobPhase: i * 1.1, tagOpts: { icon: 'sparkle', fontSize: 20, padX: 18, padY: 8 } })).join('');
  const tagFlex = `<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${tagsHtml}</div>`;

  return renderSceneShell('counter-surge', ctx, {
    badge, title, sub, accent: theme.accent, sideRatio: safe.isSquare ? 0.38 : 0.35, splitSideExtra: tagFlex,
    mainHtml: isSplit ? `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;width:100%;">${metricsGrid}${chartCard}</div>` : `${metricsGrid}${chartCard}`,
    editorialLeftHtml: metricsGrid, editorialRightHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(16 * u)}px;">${chartCard}${tagFlex}</div>`,
    gridTemplate: '0.95fr 1.25fr', centerGap: 20,
    centerFooterHtml: `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(12 * u)}px;">${tagsHtml}</div>`,
  });
}

// ---------------------------------------------------------------------------
// 8. MEDIA-STAGE: Style-aware artwork showcase + Ken Burns + callouts
// ---------------------------------------------------------------------------
function renderMediaStage(ctx) {
  const { scene, lt, duration, beat, theme, assets, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const title = props.title || props.headline || '';
  const sub = props.sub || props.subtitle || '';
  const badge = props.badge || '';
  const imageUrl = resolveAsset(props.image || props.src || props.media || '', assets);
  const crop = String(props.crop || 'full').toLowerCase();
  const callouts = Array.isArray(props.callouts) ? props.callouts : [];
  const pills = [props.pills, props.badges, props.tags].find(Array.isArray) || [];
  const accent = props.accent || (props.mood === 'alarm' ? theme.danger : theme.accent2);
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';

  const stageP = spring(lt, { stiffness: 210, damping: 16, delay: 0.05 });
  const rig = evalCameraRig({ keyframes: props.cameraKeyframes, callouts, cursor: props.cursor, cameraZoom: props.cameraZoom, lt, duration, u, accent, styleConfig: sc });
  const kbScale = rig.active ? 1 : lerp(1.02, 1.1, easeInOutCubic(clamp(lt / Math.max(duration, 0.5)))) + beat * 0.012;
  const [panX, panY] = rig.active ? [0, 0] : [floatWave(lt, 8 * u, 0.42, 0.4), floatWave(lt, 5 * u, 0.55, 1.2)];
  const imgInner = !imageUrl
    ? `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(16 * u)}px;background:radial-gradient(circle at 50% 45%,${alphaColor(accent, 0.25)},${sc.palette.codeBg});color:#F8FAFC;">${renderIcon('video', accent, Math.round(70 * u))}<span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(26 * u)}px;font-weight:800;color:rgba(248,250,252,0.72);">Media Stage Preview</span></div>`
    : crop === 'left' || crop === 'right'
      ? `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:${crop === 'right' ? '-100%' : '0'};width:200%;height:100%;max-width:none;object-fit:cover;object-position:${crop} center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);transform-origin:${crop === 'left' ? 25 : 75}% 50%;"/>`
      : props.fit === 'cover'
        ? `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);"/>`
        : `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;filter:blur(26px) brightness(0.58) saturate(1.25);opacity:0.88;"/><img src="${escapeHtml(imageUrl)}" alt="" style="position:relative;width:100%;height:100%;object-fit:contain;transform:scale(${kbScale.toFixed(4)}) translate3d(${(panX * 0.5).toFixed(1)}px,${(panY * 0.5).toFixed(1)}px,0);filter:drop-shadow(0 18px 36px rgba(0,0,0,0.45));"/>`;
  const stageVisual = rig.active ? `<div style="${rig.wrapStyle}">${imgInner}${rig.overlayHtml}</div>` : imgInner;

  const palette = [accent, theme.accent, theme.accent2, theme.accent3];
  const defaultCoords = [[18, 16], [80, 24], [22, 82], [78, 78]];
  const calloutsHtml = callouts.slice(0, 4).map((c, i) => {
    const isObj = c && typeof c === 'object';
    const label = isObj ? c.text || c.label || c.title || '' : String(c);
    const [dx, dy] = defaultCoords[i % 4];
    const cx = clamp(isObj && typeof c.x === 'number' ? c.x * 100 : dx, 12, 88);
    const cy = clamp(isObj && typeof c.y === 'number' ? c.y * 100 : dy, 10, 90);
    const col = (isObj && c.accent) || palette[i % 4];
    const p = popScale(lt, 0.24 + i * 0.16);
    const wig = allowStickers(sc) ? wiggle(lt, 2.0, 2.2, i * 0.7) : 0;
    return `<div style="position:absolute;left:${cx.toFixed(1)}%;top:${cy.toFixed(1)}%;transform:translate(-50%,-50%) translate3d(0,${bobOf(sc, lt, 7 * u, 1.25 + i * 0.15, i * 1.4).toFixed(1)}px,0) scale(${(p * (1 + beat * 0.04)).toFixed(3)}) rotate(${wig.toFixed(1)}deg);opacity:${clamp(p * 1.45).toFixed(3)};z-index:5;">${renderStyleTag(label, sc, theme, u, col, { icon: 'sparkle', fontSize: 21, padX: 18, padY: 9 })}</div>`;
  }).join('');

  const pillsHtml = pills.slice(0, 6).map((pill, i) => renderAnimatedTag(
    typeof pill === 'object' ? pill.label || pill.text : String(pill), sc, theme, u, palette[i % 4], lt, 0.3 + i * 0.09,
    { bobFreq: 1.3, bobPhase: i * 0.9, tagOpts: { icon: typeof pill === 'object' ? pill.icon : 'sparkle', fontSize: 21, padX: 18, padY: 8 } }
  )).join('');

  const brackets = sc.style === 'kinetic-neon' || sc.style === 'retro-crt'
    ? [['top', 'left', '4px 0 0 0'], ['top', 'right', '0 4px 0 0'], ['bottom', 'left', '0 0 0 4px'], ['bottom', 'right', '0 0 4px 0']].map(([v, h, br]) => `<div style="position:absolute;${h}:16px;${v}:16px;width:28px;height:28px;border-${v}:4px solid ${accent};border-${h}:4px solid ${accent};border-radius:${br};z-index:4;"></div>`).join('') : '';

  const mediaFrame = renderCardFrame({
    styleConfig: sc, theme, safe, accent, padding: 0,
    styleAttr: `width:100%;flex:1;min-height:${Math.round((safe.isPortrait ? 500 : isSplit || isEditorial ? 360 : 380) * u)}px;overflow:hidden;background:${sc.palette.codeBg};transform:translate3d(0,${(lerp(34 * u, 0, stageP) + bobOf(sc, lt, 5 * u, 0.82, 0.2)).toFixed(1)}px,0) scale(${lerp(0.9, 1, stageP).toFixed(3)}) rotate(${(allowStickers(sc) ? floatWave(lt, 1.2, 0.5, 0.8) : 0).toFixed(2)}deg);opacity:${clamp(stageP * 1.4).toFixed(3)};`,
    innerHtml: `${stageVisual}${sc.style !== 'swiss-editorial' && sc.style !== 'neo-brutal' ? '<div style="position:absolute;inset:0;box-shadow:inset 0 0 44px rgba(0,0,0,0.38);pointer-events:none;z-index:3;"></div>' : ''}${brackets}${!isSplit && !isEditorial ? calloutsHtml : ''}`,
  });

  const calloutTags = callouts.slice(0, 4).map((c, i) => renderStyleTag(typeof c === 'object' ? c.text || c.label || c.title || '' : String(c), sc, theme, u, palette[i % 4], { icon: 'sparkle', fontSize: 19, padX: 14, padY: 7 })).join('');
  const edRail = renderCardFrame({
    styleConfig: sc, theme, safe, accent, padding: `${Math.round(22 * u)}px`,
    styleAttr: `height:100%;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(14 * u)}px;`,
    innerHtml: `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">ANNOTATIONS</div>${sub ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(23 * u)}px;font-weight:700;color:${theme.text};line-height:1.4;">${escapeHtml(sub)}</div>` : ''}<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${calloutTags}${pillsHtml}</div>`,
  });

  return renderSceneShell('media-stage', ctx, {
    badge, title, splitTitle: title || 'Visual Spotlight', edTitle: title || 'Media Showcase', sub, accent,
    sideRatio: safe.isSquare ? 0.38 : 0.35, mainHtml: mediaFrame,
    splitSideExtra: calloutTags || pillsHtml ? `<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${calloutTags}${pillsHtml}</div>` : '',
    editorialRightHtml: edRail, gridTemplate: '1.42fr 0.78fr', centerGap: 18,
    centerFooterHtml: pillsHtml ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(12 * u)}px;width:100%;">${pillsHtml}</div>` : '',
  });
}

// ---------------------------------------------------------------------------
// 9. KINETIC-QUOTE: Style-aware bold typography + highlighter marker sweeps
// ---------------------------------------------------------------------------
function renderKineticQuote(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const badge = props.badge || props.eyebrow || '';
  const rawPhrases = [props.phrases, props.lines].find((a) => Array.isArray(a) && a.length) || [props.text || props.quote || 'Motion That Feels Alive.'];
  const author = props.author || props.sub || props.footer || '';
  const icons = Array.isArray(props.icons) ? props.icons : ['sparkle', 'bolt', 'star', 'rocket'];
  const palette = [theme.accent, theme.accent2, theme.accent3];
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const leftAlign = isSplit || isEditorial || sc.spec.headerAlignDefault === 'left';

  const quoteTm = normalizeTextMotion(props.textMotion);
  const step = Math.max(0.28, (duration * 0.56) / Math.max(rawPhrases.length, 1));
  const phrasesHtml = rawPhrases.map((pItem, idx) => {
    const isObj = pItem && typeof pItem === 'object';
    const text = isObj ? pItem.text ?? pItem.label ?? '' : String(pItem ?? '');
    const highlight = isObj ? pItem.highlight !== false : idx === rawPhrases.length - 1 || idx % 2 === 1;
    const col = (isObj && pItem.accent) || palette[idx % 3];
    const delay = quoteTm && quoteTm.unit === 'line' ? quoteTm.delay + idx * quoteTm.stagger : 0.08 + idx * step;
    const sp = spring(lt, { stiffness: 270, damping: 15, delay });
    const brushW = `${(easeOutCubic(remap(lt, delay + 0.12, delay + 0.52)) * 100).toFixed(1)}%`;
    const fs = Math.round((safe.isPortrait ? (rawPhrases.length >= 4 ? 52 : 64) : isSplit || isEditorial ? (rawPhrases.length >= 4 ? 40 : 50) : (rawPhrases.length >= 4 ? 50 : 62)) * u);
    const crtCol = theme.isLight ? col : theme.accent2 || col;
    const brush = !highlight ? ['', theme.text] : {
      'neo-brutal': [`<div style="position:absolute;left:0;top:8%;bottom:4%;width:${brushW};border-radius:${styleBadgeRadius(sc, u)}px;background:${col};border:${styleBorderWidth(sc, u)}px solid ${sc.palette.border};box-shadow:${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${sc.palette.shadowColor};z-index:0;"></div>`, contrastInk(col)],
      'swiss-editorial': [`<div style="position:absolute;left:0;bottom:2%;height:${Math.round(6 * u)}px;width:${brushW};background:${col};z-index:0;"></div>`, theme.text],
      'retro-crt': [`<div style="position:absolute;left:0;top:10%;bottom:6%;width:${brushW};border-radius:${styleBadgeRadius(sc, u)}px;background:${alphaColor(crtCol, 0.2)};border:1.5px solid ${crtCol};z-index:0;"></div>`, theme.isLight ? '#111827' : crtCol],
      'keynote-aurora': [`<div style="position:absolute;left:0;top:14%;bottom:8%;width:${brushW};border-radius:999px;background:${alphaColor(col, theme.isLight ? 0.16 : 0.28)};${styleBlurCss(sc, u)}z-index:0;"></div>`, theme.text],
      'kinetic-neon': [`<div style="position:absolute;left:0;top:14%;bottom:8%;width:${brushW};border-radius:${Math.round(16 * u)}px;background:linear-gradient(90deg,${alphaColor(col, theme.isLight ? 0.28 : 0.88)},${alphaColor(theme.accent2, theme.isLight ? 0.22 : 0.78)});transform:skewX(-6deg);box-shadow:0 10px 30px ${alphaColor(col, 0.35)};z-index:0;"></div>`, theme.isLight ? theme.text : contrastInk(col)],
    }[sc.style];

    const phraseBody = quoteTm
      ? renderMotionText({ text, lt, u, textMotion: quoteTm, align: leftAlign ? 'left' : 'center', baseDelay: delay })
      : escapeHtml(text);
    const outerStyle = quoteTm
      ? `position:relative;display:inline-flex;align-items:center;justify-content:${leftAlign ? 'flex-start' : 'center'};padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;max-width:100%;`
      : `position:relative;display:inline-flex;align-items:center;justify-content:${leftAlign ? 'flex-start' : 'center'};padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;transform:translate3d(${lerp(idx % 2 === 0 ? -48 * u : 48 * u, 0, sp).toFixed(1)}px,${bobOf(sc, lt, 3.2 * u, 1.0 + idx * 0.15, idx * 1.1).toFixed(1)}px,0) scale(${(lerp(0.88, 1, sp) * (highlight ? 1 + beat * 0.03 : 1)).toFixed(3)});opacity:${clamp(sp * 1.45).toFixed(3)};max-width:100%;`;
    return `<div style="${outerStyle}">${brush[0]}<span style="position:relative;z-index:1;font-family:${sc.style === 'retro-crt' ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${fs}px;font-weight:950;line-height:1.22;letter-spacing:-0.02em;color:${brush[1]};text-align:${leftAlign ? 'left' : 'center'};">${phraseBody}</span></div>`;
  }).join('');

  const authP = popScale(lt, Math.min(duration * 0.58, 1.1));
  const authorHtml = author ? `<div style="margin-top:${Math.round(10 * u)}px;transform:scale(${authP.toFixed(3)});opacity:${clamp(authP * 1.4).toFixed(3)};">${renderStyleTag(`— ${author}`, sc, theme, u, theme.accent, { fontSize: 22, padX: 24, padY: 10 })}</div>` : '';

  const spots = [[10, 18], [90, 22], [12, 80], [88, 78]];
  const floatingIcons = allowStickers(sc) && !isSplit && !isEditorial ? icons.slice(0, 4).map((ic, i) => {
    const [sx, sy] = spots[i % 4];
    const p = popScale(lt, 0.2 + i * 0.12);
    const col = palette[i % 3];
    return `<div style="position:absolute;left:${sx}%;top:${sy}%;transform:translate(-50%,-50%) translate3d(0,${floatWave(lt, 12 * u, 1.15 + i * 0.15, i * 1.6).toFixed(1)}px,0) scale(${(p * (1 + beat * 0.08)).toFixed(3)}) rotate(${wiggle(lt, 10, 1.4, i).toFixed(1)}deg);opacity:${clamp(p * 1.4).toFixed(3)};width:${Math.round(62 * u)}px;height:${Math.round(62 * u)}px;border-radius:${styleRadius(sc, u, 0.78)}px;background:${sc.palette.surfaceStrong};border:${styleBorderWidth(sc, u)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : alphaColor(col, 0.75)};display:flex;align-items:center;justify-content:center;box-shadow:${getStyleShadowCss(sc, theme, u, col)};pointer-events:none;">${renderIcon(ic, col, Math.round(30 * u))}</div>`;
  }).join('') : '';

  const quoteBob = bobOf(sc, lt, 7 * u, 0.7, 0.3);
  const markFs = Math.round((sc.style === 'retro-crt' ? 120 : 200) * u);
  const centerMarks = `${floatingIcons}<div style="position:absolute;left:4%;top:6%;font-family:${sc.spec.fontDisplay};font-size:${markFs}px;font-weight:950;line-height:0.8;color:${alphaColor(theme.accent, 0.14)};transform:translateY(${quoteBob.toFixed(1)}px);pointer-events:none;user-select:none;">${sc.style === 'retro-crt' ? '&gt;&gt;' : '“'}</div><div style="position:absolute;right:4%;bottom:6%;font-family:${sc.spec.fontDisplay};font-size:${markFs}px;font-weight:950;line-height:0.8;color:${alphaColor(theme.accent2, 0.14)};transform:translateY(${(-quoteBob).toFixed(1)}px);pointer-events:none;user-select:none;">${sc.style === 'retro-crt' ? '&lt;&lt;' : '”'}</div>`;

  const phrasesStack = `<div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:${leftAlign ? 'flex-start' : 'center'};justify-content:center;gap:${Math.round((isSplit || isEditorial ? 14 : 18) * u)}px;${isSplit ? 'width:100%;' : 'max-width:96%;'}">${phrasesHtml}</div>`;
  const splitQuoteCard = renderCardFrame({ styleConfig: sc, theme, safe, accent: theme.accent, padding: `${Math.round(26 * u)}px`, styleAttr: 'width:100%;display:flex;flex-direction:column;gap:14px;', innerHtml: `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(120 * u)}px;font-weight:950;line-height:0.8;color:${theme.accent};">${sc.style === 'retro-crt' ? '&gt;&gt;' : '“'}</div>${authorHtml}` });
  const edAttrCard = renderCardFrame({ styleConfig: sc, theme, safe, accent: theme.accent2, padding: `${Math.round(24 * u)}px`, styleAttr: 'height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:16px;', innerHtml: `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(140 * u)}px;font-weight:950;line-height:0.75;color:${alphaColor(theme.accent, 0.35)};">${sc.style === 'retro-crt' ? '&gt;_' : '”'}</div>${authorHtml || `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:700;color:${theme.muted};">EDITORIAL NOTE</div>`}` });

  return renderSceneShell('kinetic-quote', ctx, {
    badge: isSplit ? badge || 'QUOTE' : isEditorial ? badge || 'PULL QUOTE' : badge,
    accent: theme.accent, sideRatio: safe.isSquare ? 0.36 : 0.34, splitSideExtra: splitQuoteCard,
    mainHtml: phrasesStack, editorialRightHtml: edAttrCard, gridTemplate: '1.46fr 0.72fr',
    extraBackdrop: !isSplit && !isEditorial ? centerMarks : '', centerAlign: leftAlign ? 'flex-start' : 'center',
    centerGap: 20, centerFooterHtml: authorHtml,
  });
}

// ---------------------------------------------------------------------------
// 10. CTA-FINALE: Style-aware project card + typewriter command + CTA button
// ---------------------------------------------------------------------------
function renderCtaFinale(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const badge = props.badge || 'OPEN SOURCE';
  const title = props.title || props.headline || 'CodePop';
  const sub = props.sub || props.subtitle || 'Zero-Dependency Motion Graphics Video Engine';
  const command = String(props.command || props.cmd || props.install || 'npx @waitaoxiao985/codepop render demo.json');
  const badges = [props.badges, props.pills, props.tags].find(Array.isArray) || ['Zero Deps', '60fps CDP', 'MIT License'];
  const repo = props.repo || props.url || props.github || '';
  const cta = props.cta || props.button || props.action || 'Star on GitHub ★';
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';

  const cardP = spring(lt, { stiffness: 210, damping: 15, delay: 0.04 });
  const cardBob = bobOf(sc, lt, 6 * u, 0.9, 0.3);
  const typeT = clamp(remap(lt, 0.25, Math.min(duration * 0.52, 1.45)));
  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA'];
  const badgesHtml = badges.slice(0, 6).map((b, i) => renderAnimatedTag(
    typeof b === 'object' ? b.label || b.text : String(b), sc, theme, u, palette[i % 4], lt, 0.32 + i * 0.09,
    { bobFreq: 1.35 + i * 0.1, bobPhase: i * 1.1, tagOpts: { icon: 'sparkle', fontSize: isSplit ? 19 : 21, padX: 16, padY: 8 } }
  )).join('');

  const logoP = popScale(lt, 0.08);
  const logoSz = Math.round((isSplit ? 74 : 84) * u);
  const emblemBox = `<div style="width:${logoSz}px;height:${logoSz}px;border-radius:${styleRadius(sc, u)}px;background:${sc.style === 'retro-crt' ? sc.palette.codeBg : `linear-gradient(135deg,${theme.accent},${theme.accent2})`};border:${styleBorderWidth(sc, u)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : sc.style === 'retro-crt' ? theme.accent2 : 'transparent'};box-shadow:${getStyleShadowCss(sc, theme, u, theme.accent)};display:flex;align-items:center;justify-content:center;transform:scale(${(logoP * (1 + beat * 0.05)).toFixed(3)}) rotate(${(allowStickers(sc) ? wiggle(lt, 5, 1.2, 0.4) : 0).toFixed(1)}deg);">${renderIcon(props.logo || props.icon || 'rocket', sc.style === 'retro-crt' ? theme.accent2 : contrastInk(theme.accent), Math.round((isSplit ? 38 : 44) * u))}</div>`;

  const cmdOuter = sc.spec.useGlow
    ? `padding:3px;border-radius:${styleRadius(sc, u, 0.85)}px;background:linear-gradient(90deg,${theme.accent},${theme.accent2} ${(((lt * 70) % 200) - 50).toFixed(0)}%,${theme.accent3});box-shadow:0 14px 36px ${alphaColor(theme.accent, 0.28)};`
    : `padding:0;border-radius:${styleRadius(sc, u, 0.85)}px;border:${styleBorderWidth(sc, u)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : sc.palette.borderStrong};box-shadow:${getStyleShadowCss(sc, theme, u, theme.accent, { darkSurface: true })};`;
  const cmdBox = `<div style="position:relative;width:100%;${cmdOuter}"><div style="display:block;text-align:${isSplit || isEditorial ? 'left' : 'center'};padding:${Math.round(16 * u)}px ${Math.round(20 * u)}px;border-radius:${Math.max(4, styleRadius(sc, u, 0.75) - 2)}px;background:${sc.palette.codeBg};font-family:${sc.spec.fontMono};font-size:${Math.round((command.length > 42 ? 20 : command.length > 32 ? 22 : safe.isPortrait ? 25 : isSplit ? 22 : 26) * u)}px;font-weight:800;line-height:1.42;color:#F8FAFC;overflow-wrap:break-word;word-break:normal;"><span style="color:${theme.accent2};margin-right:${Math.round(10 * u)}px;">$</span><span style="color:${theme.accent3};">${escapeHtml(command.slice(0, Math.floor(command.length * typeT)))}</span><span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(11 * u)}px;height:${Math.round(24 * u)}px;border-radius:2px;background:${theme.accent};opacity:${Math.floor(lt * 5.5) % 2 === 0 || typeT < 1 ? 1 : 0.12};"></span></div></div>`;

  const ctaP = popScale(lt, 0.52);
  const ctaPulse = sc.style === 'swiss-editorial' ? 1 : 1 + beat * 0.055 + Math.sin(lt * 4.5) * 0.018;
  const ctaBg = sc.style === 'swiss-editorial' ? sc.palette.ink : sc.style === 'retro-crt' ? sc.palette.codeBg : sc.style === 'neo-brutal' ? theme.accent : `linear-gradient(135deg,${theme.accent},${theme.accent2})`;
  const ctaFg = sc.style === 'swiss-editorial' ? (theme.isLight ? '#FFFFFF' : '#090B12') : sc.style === 'retro-crt' ? (theme.isLight ? '#F8FAFC' : theme.accent2) : contrastInk(theme.accent);
  const ctaBdr = sc.style === 'neo-brutal' ? `${styleBorderWidth(sc, u)}px solid ${sc.palette.border}` : sc.style === 'retro-crt' ? `2px solid ${theme.accent2}` : 'none';
  const ctaFs = Math.round((safe.isPortrait ? 29 : isSplit ? 25 : 27) * u);
  const ctaLabel = sc.style === 'retro-crt' ? `[ ${cta} ]` : cta;
  const ctaTextUnits = Array.from(ctaLabel).reduce((sum, ch) => sum + (/[\u3400-\u9FFF\uF900-\uFAFF]/.test(ch) ? 1 : 0.58), 0);
  const ctaBtnW = Math.round(ctaTextUnits * ctaFs + 112 * u);
  const ctaBtnH = Math.round(ctaFs * 1.2 + 32 * u);
  const ringPad = Math.round(10 * u);
  const ringW = ctaBtnW + ringPad * 2;
  const ringH = ctaBtnH + ringPad * 2;
  const ringP = remap(lt, 1.0, 2.0);
  const ringHtml = `<svg width="${ringW}" height="${ringH}" viewBox="0 0 ${ringW} ${ringH}" style="position:absolute;left:${-ringPad}px;top:${-ringPad}px;overflow:visible;pointer-events:none;z-index:3;" aria-hidden="true">${renderHandCircle({ cx: ringW / 2, cy: ringH / 2, rx: ctaBtnW / 2 + Math.round(6 * u), ry: ctaBtnH / 2 + Math.round(2 * u), progress: ringP, stroke: theme.accent2 || theme.accent, width: Math.max(3, Math.round(6 * u)) })}</svg>`;
  const ctaBlock = `<div style="display:flex;flex-direction:column;align-items:${isSplit || isEditorial ? 'flex-start' : 'center'};gap:${Math.round(10 * u)}px;margin-top:${Math.round(4 * u)}px;"><div style="position:relative;display:inline-flex;align-items:center;justify-content:center;"><div style="position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${Math.round(16 * u)}px ${Math.round(36 * u)}px;border-radius:${styleBadgeRadius(sc, u)}px;background:${ctaBg};border:${ctaBdr};color:${ctaFg};font-family:${sc.style === 'retro-crt' ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${ctaFs}px;font-weight:950;box-shadow:${getStyleShadowCss(sc, theme, u, theme.accent, { strong: true })};transform:scale(${(ctaP * ctaPulse).toFixed(3)});opacity:${clamp(ctaP * 1.5).toFixed(3)};">${sc.style === 'kinetic-neon' || sc.style === 'keynote-aurora' ? `<div style="position:absolute;top:-20%;left:${(((lt * 90) % 220) - 60).toFixed(1)}%;width:30%;height:150%;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.42),transparent);transform:rotate(22deg);pointer-events:none;"></div>` : ''}${renderIcon('github', ctaFg, Math.round(28 * u))}<span>${escapeHtml(ctaLabel)}</span></div>${ringHtml}</div>${repo ? `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(21 * u)}px;font-weight:700;color:${theme.accent2};opacity:${clamp(ctaP * 1.4).toFixed(3)};">${escapeHtml(repo)}</div>` : ''}</div>`;

  if (isSplit) {
    const leftText = `<div style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:${Math.round(16 * u)}px;">${emblemBox}${renderStyleTag(badge, sc, theme, u, theme.accent2, { fontSize: 19, padX: 16, padY: 6 })}<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isSquare ? 50 : 58) * u)}px;font-weight:950;line-height:1.08;letter-spacing:-0.025em;color:${theme.text};">${escapeHtml(title)}</div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(23 * u)}px;font-weight:600;color:${theme.muted};line-height:1.38;">${escapeHtml(sub)}</div><div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${badgesHtml}</div></div>`;
    const actionPanel = renderCardFrame({
      styleConfig: sc, theme, safe, accent: theme.accent, padding: `${Math.round(28 * u)}px`,
      styleAttr: `width:100%;display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(22 * u)}px;transform:translate3d(0,${(lerp(36 * u, 0, cardP) + cardBob).toFixed(1)}px,0) scale(${lerp(0.9, 1, cardP).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};`,
      innerHtml: `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">QUICK START</div>${cmdBox}${ctaBlock}`,
    });
    return renderSplitShell({ effectiveLayout: effLayout, safe, u, headerHtml: leftText, mainHtml: actionPanel, sideRatio: safe.isSquare ? 0.44 : 0.42, gapPx: Math.round(34 * u), className: 'cta-finale' });
  }

  if (isEditorial) {
    const masthead = renderEditorialMasthead({ badge, title, sub, lt, beat, theme, safe, accent: theme.accent, sc });
    const leftPanel = renderCardFrame({ styleConfig: sc, theme, safe, accent: theme.accent, padding: `${Math.round(24 * u)}px`, styleAttr: 'height:100%;display:flex;flex-direction:column;justify-content:center;gap:18px;', innerHtml: `${cmdBox}<div style="display:flex;flex-wrap:wrap;gap:${Math.round(10 * u)}px;">${badgesHtml}</div>` });
    const rightPanel = renderCardFrame({ styleConfig: sc, theme, safe, accent: theme.accent2, padding: `${Math.round(24 * u)}px`, styleAttr: 'height:100%;display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;gap:18px;', innerHtml: `${emblemBox}${ctaBlock}` });
    return renderSplitShell({ effectiveLayout: 'editorial', safe, u, headerHtml: masthead, mainHtml: leftPanel, editorialRightHtml: rightPanel, gridTemplate: '1.3fr 0.9fr', gapPx: Math.round(24 * u), className: 'cta-finale' });
  }

  const spStars = allowSparkles(sc)
    ? renderSparkleStar(10, 14, Math.round(28 * u), theme.accent2, lt, 0.1) + renderSparkleStar(90, 18, Math.round(26 * u), theme.accent3, lt, 0.6) + renderSparkleStar(88, 84, Math.round(24 * u), theme.accent, lt, 1.1) : '';
  const rotX = sc.style === 'kinetic-neon' ? floatWave(lt, 2.4, 0.6, 0.5) : 0;
  const rotY = sc.style === 'kinetic-neon' ? floatWave(lt, 3.0, 0.5, 1.3) : 0;
  const heroCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.accent, radiusScale: 1.2, padding: `${Math.round((safe.isPortrait ? 40 : 34) * u)}px ${Math.round(32 * u)}px`,
    styleAttr: `width:${safe.isPortrait ? '100%' : '82%'};display:flex;flex-direction:column;align-items:center;text-align:center;gap:${Math.round(22 * u)}px;overflow:hidden;transform:translate3d(0,${(lerp(44 * u, 0, cardP) + cardBob).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.86, 1, cardP).toFixed(3)});opacity:${clamp(cardP * 1.45).toFixed(3)};`,
    innerHtml: `${spStars}<div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(12 * u)}px;">${emblemBox}${renderStyleTag(badge, sc, theme, u, theme.accent2, { fontSize: 19, padX: 18, padY: 6 })}</div><div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(10 * u)}px;"><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 64 : 60) * u)}px;font-weight:950;line-height:1.1;letter-spacing:-0.025em;color:${theme.text};">${escapeHtml(title)}</div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((safe.isPortrait ? 26 : 24) * u)}px;font-weight:600;color:${theme.muted};max-width:92%;line-height:1.38;">${escapeHtml(sub)}</div></div>${cmdBox}<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:${Math.round(10 * u)}px;width:100%;">${badgesHtml}</div>${ctaBlock}`,
  });
  return `<div class="cp-scene cp-scene-cta-finale" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:1300px;">${heroCard}</div>`;
}

// ---------------------------------------------------------------------------
// 11. CODE-DIFF: Style-aware syntax-highlighted animated diff window
// ---------------------------------------------------------------------------
function renderCodeDiff(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const badge = props.badge || 'CODE DIFF';
  const title = props.title || props.headline || '';
  const sub = props.sub || props.subtitle || '';
  const filename = props.filename || props.file || 'render.mjs';
  const lang = props.lang || (filename.includes('.') ? filename.split('.').pop().toUpperCase() : 'JS');
  const beforeLines = [props.beforeLines, props.before, props.removed].find(Array.isArray) || [
    '// Old heavy pipeline (400MB node_modules)', 'import { bundle } from "heavy-bundler";', 'await renderWithWebpack(config);',
  ];
  const afterLines = [props.afterLines, props.after, props.added].find(Array.isArray) || [
    '// Zero-dep deterministic CodePop ESM', 'import { renderVideo } from "codepop";', 'await renderVideo({ storyboardPath: "demo.json", fps: 60 });',
  ];
  const summary = props.summary || props.result || '';
  const isSplit = effLayout === 'split-left' || effLayout === 'split-right';
  const isEditorial = effLayout === 'editorial';
  const totalLines = beforeLines.length + afterLines.length;
  const maxLen = Math.max(12, ...beforeLines.map((l) => String(l).length), ...afterLines.map((l) => String(l).length));
  const codeFs = Math.round((safe.isPortrait ? (maxLen > 48 ? 17 : maxLen > 38 || totalLines > 8 ? 20 : 22) : isSplit || isEditorial ? (maxLen > 54 ? 16 : 19) : (maxLen > 68 ? 19 : totalLines > 9 ? 20 : 22)) * u);
  const linePadV = Math.round((totalLines > 8 ? 6 : 9) * u);
  const lineRx = Math.max(3, styleRadius(sc, u, 0.38));

  const enterP = spring(lt, { stiffness: 220, damping: 16, delay: 0.04 });
  const rotX = sc.style === 'kinetic-neon' ? lerp(12, 0, enterP) + floatWave(lt, 1.8, 0.55, 0.2) : 0;
  const rotY = sc.style === 'kinetic-neon' ? lerp(-10, 0, enterP) + floatWave(lt, 2.4, 0.45, 0.9) : 0;

  const [strikeStart, strikeEnd, afterStart, afterEnd] = [duration * 0.24, duration * 0.44, duration * 0.38, duration * 0.68];
  const beforeHtml = beforeLines.map((line, i) => {
    const sp = spring(lt, { stiffness: 280, damping: 17, delay: 0.06 + i * 0.06 });
    const ls = lerp(strikeStart, strikeEnd - 0.14, i / Math.max(beforeLines.length, 1));
    const strikeP = easeInOutCubic(remap(lt, ls, ls + 0.24));
    return `<div style="position:relative;display:flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${linePadV}px ${Math.round(16 * u)}px;border-radius:${lineRx}px;background:${alphaColor(theme.danger, 0.14)};border-left:4px solid ${alphaColor(theme.danger, 0.88)};font-family:${sc.spec.fontMono};font-size:${codeFs}px;line-height:1.4;color:#F1F5F9;transform:translate3d(${lerp(-24 * u, 0, sp).toFixed(1)}px,0,0);opacity:${(clamp(sp * 1.4) * lerp(1, 0.58, strikeP)).toFixed(3)};overflow:hidden;"><span style="color:${theme.danger};font-weight:900;width:${Math.round(22 * u)}px;text-align:center;flex-shrink:0;">−</span><span style="position:relative;flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:break-word;">${highlightCodeLine(line, theme, sc)}<span style="position:absolute;left:0;top:50%;transform:translateY(-50%);height:${Math.round(3 * u)}px;width:${(strikeP * 100).toFixed(1)}%;background:${theme.danger};${sc.spec.useGlow ? `box-shadow:0 0 12px ${theme.danger};` : ''}border-radius:999px;pointer-events:none;"></span></span></div>`;
  }).join('');

  const cursorOn = Math.floor(lt * 5.2) % 2 === 0;
  const afterStep = (afterEnd - afterStart) / Math.max(afterLines.length, 1);
  const afterHtml = afterLines.map((line, i) => {
    const delay = afterStart + i * afterStep;
    const sp = popScale(lt, delay);
    const vis = lt >= delay;
    const isLast = i === afterLines.length - 1;
    const cursor = isLast && vis ? `<span style="display:inline-block;vertical-align:text-bottom;margin-left:${Math.round(6 * u)}px;width:${Math.round(10 * u)}px;height:${Math.round(codeFs * 1.06)}px;border-radius:2px;background:${theme.success};opacity:${cursorOn ? 1 : 0.15};"></span>` : '';
    return `<div style="position:relative;display:flex;align-items:center;gap:${Math.round(12 * u)}px;padding:${linePadV}px ${Math.round(16 * u)}px;border-radius:${lineRx}px;background:${alphaColor(theme.success, isLast ? 0.22 + beat * 0.12 : 0.16)};border-left:4px solid ${theme.success};${sc.spec.useGlow ? `box-shadow:inset 4px 0 22px ${alphaColor(theme.success, 0.22)};` : ''}font-family:${sc.spec.fontMono};font-size:${codeFs}px;line-height:1.4;color:#F8FAFC;transform:translate3d(${lerp(30 * u, 0, clamp(sp, 0, 1.15)).toFixed(1)}px,0,0) scale(${(vis ? lerp(0.92, 1, clamp(sp, 0, 1.06)) : 0.92).toFixed(3)});opacity:${vis ? clamp(sp * 1.5).toFixed(3) : '0'};overflow:hidden;"><span style="color:${theme.success};font-weight:950;width:${Math.round(22 * u)}px;text-align:center;flex-shrink:0;">+</span><span style="flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:break-word;">${highlightCodeLine(line, theme, sc)}${cursor}</span></div>`;
  }).join('');

  const statBr = Math.max(4, styleBadgeRadius(sc, u));
  const rightStats = `<div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:900;"><span style="padding:${Math.round(3 * u)}px ${Math.round(9 * u)}px;border-radius:${statBr}px;background:${alphaColor(theme.danger, 0.2)};color:${theme.danger};">-${beforeLines.length}</span><span style="padding:${Math.round(3 * u)}px ${Math.round(9 * u)}px;border-radius:${statBr}px;background:${alphaColor(theme.success, 0.22)};color:${theme.success};">+${afterLines.length}</span><span style="padding:${Math.round(3 * u)}px ${Math.round(9 * u)}px;border-radius:${statBr}px;background:rgba(255,255,255,0.08);color:rgba(248,250,252,0.74);">${escapeHtml(lang)}</span></div>`;

  const diffWindow = renderWindowChrome({
    title: filename, rightHtml: rightStats, styleConfig: sc, theme, u, accent: theme.success, darkSurface: true, lt, showScanlines: true,
    styleAttr: `width:${effLayout === 'center' && !safe.isPortrait ? '88%' : '100%'};transform:translate3d(0,${(lerp(36 * u, 0, enterP) + bobOf(sc, lt, 4.5 * u, 0.85, 0.5)).toFixed(1)}px,0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${lerp(0.89, 1, enterP).toFixed(3)});opacity:${clamp(enterP * 1.45).toFixed(3)};`,
    innerHtml: `${renderSheenSweep(sc, lt, 44)}<div style="padding:${Math.round((isSplit ? 16 : 20) * u)}px;display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">${beforeHtml}<div style="height:1px;margin:${Math.round(4 * u)}px 0;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.18),transparent);"></div>${afterHtml}</div>`,
  });

  const sumP = popScale(lt, Math.max(afterEnd + 0.06, duration * 0.7));
  const summaryPill = summary ? `<div style="display:inline-block;transform:translate3d(0,${bobOf(sc, lt, 4 * u, 1.35, 0.7).toFixed(1)}px,0) scale(${(sumP * (1 + beat * 0.04)).toFixed(3)});opacity:${clamp(sumP * 1.5).toFixed(3)};">${renderStyleTag(summary, sc, theme, u, theme.success, { icon: 'sparkle', fontSize: isSplit ? 22 : 25, padX: 26, padY: 12, solid: true })}</div>` : '';
  const diffMetaCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: theme.success, padding: `${Math.round(20 * u)}px`,
    styleAttr: `width:100%;display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;`,
    innerHtml: `<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.kickerColor};">${escapeHtml(filename)} · ${escapeHtml(lang)}</div><div style="display:flex;gap:${Math.round(12 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(28 * u)}px;font-weight:900;"><span style="color:${theme.danger};">-${beforeLines.length}</span><span style="color:${theme.success};">+${afterLines.length}</span></div>${summaryPill}`,
  });

  return renderSceneShell('code-diff', ctx, {
    badge, title, splitTitle: title || 'Code Diff', edTitle: title || 'Code Diff', sub, accent: theme.success,
    sideRatio: safe.isSquare ? 0.38 : 0.35, splitSideExtra: diffMetaCard, mainHtml: diffWindow,
    editorialRightHtml: diffMetaCard, gridTemplate: '1.48fr 0.72fr', centerGap: 0,
    centerFooterHtml: summaryPill ? `<div style="margin-top:${Math.round(20 * u)}px;">${summaryPill}</div>` : '',
  });
}

// ---------------------------------------------------------------------------
// 12. TIMELINE-STEPS: Style-aware SVG roadmap spine + milestone cards
// ---------------------------------------------------------------------------
function renderTimelineSteps(ctx) {
  const { scene, lt, duration, beat, theme, safe, styleConfig: sc, layout } = ctx;
  const effLayout = getEffectiveLayout(layout, safe);
  const props = scene.props || {};
  const u = safe.u;
  const badge = props.badge || 'ROADMAP';
  const title = props.title || props.headline || 'How It Works';
  const sub = props.subtitle || props.sub || '';
  const rawSteps = [props.steps, props.items].find((a) => Array.isArray(a) && a.length) || [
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
  const [spineStart, spineEnd] = [0.1, Math.max(0.9, duration * 0.78)];
  const spineProg = easeInOutCubic(remap(lt, spineStart, spineEnd));
  const useVertical = safe.isPortrait || (safe.isSquare && count >= 4 && !isEditorial);
  const checkInk = contrastInk(theme.success);

  const mkStepNode = (s, i, pos, vertical) => {
    const col = s.accent || s.color || palette[i % palette.length];
    const reach = lerp(spineStart, spineEnd, count === 1 ? 0 : i / (count - 1));
    const reached = lt >= reach;
    const done = lt >= reach + (vertical ? 0.18 : 0.16);
    const r = vertical ? 21 : 24;
    const sw = sc.style === 'neo-brutal' ? (vertical ? 4 : 4.5) : (vertical ? 3.2 : 3.6);
    const stem = vertical ? '' : `<line x1="0" y1="24" x2="0" y2="${(24 + 48 * easeOutCubic(remap(lt, reach, reach + 0.22))).toFixed(1)}" stroke="${col}" stroke-width="3.5" stroke-dasharray="6 5" opacity="${(easeOutCubic(remap(lt, reach, reach + 0.22)) * 0.85).toFixed(2)}"/>`;
    const checkD = vertical ? 'M -8 0 L -2 6 L 9 -6' : 'M -9 0 L -2 7 L 10 -7';
    const inner = done
      ? `<g transform="scale(${popScale(lt, reach + (vertical ? 0.14 : 0.12)).toFixed(3)})"><path d="${checkD}" fill="none" stroke="${checkInk}" stroke-width="${vertical ? 4 : 4.5}" stroke-linecap="round" stroke-linejoin="round"/></g>`
      : `<text y="${vertical ? 7 : 8}" text-anchor="middle" fill="${theme.text}" font-size="${vertical ? 18 : 20}" font-weight="900" font-family="${sc.spec.fontMono}">${escapeHtml(s.step || String(i + 1))}</text>`;
    return `<g transform="translate(${vertical ? `45,${pos.toFixed(1)}` : `${pos.toFixed(1)},54`})">${stem}${sc.spec.useGlow ? `<circle r="${(reached ? (vertical ? 28 + beat * 8 : 34 + beat * 9) : vertical ? 22 : 26).toFixed(1)}" fill="${alphaColor(col, reached ? 0.25 : 0.08)}"/>` : ''}<circle r="${r}" fill="${done ? theme.success : sc.palette.surfaceStrong}" stroke="${done ? theme.success : col}" stroke-width="${sw}" transform="scale(${clamp(popScale(lt, Math.max(0.02, reach - 0.06)), 0.2, 1.25).toFixed(3)})"/>${inner}</g>`;
  };

  const mkStepCard = (s, i, compact, vertical) => {
    const col = s.accent || s.color || palette[i % palette.length];
    const reach = lerp(spineStart, spineEnd, count === 1 ? 0 : i / (count - 1));
    const p = spring(lt, { stiffness: 250, damping: 16, delay: Math.max(0.04, reach - (vertical ? 0.04 : 0.03)) });
    const done = lt >= reach + 0.14;
    const stepTag = renderStyleTag(s.step || `STEP ${String(i + 1).padStart(2, '0')}`, sc, theme, u, col, { fontSize: 15, padX: vertical ? 9 : 10, padY: vertical ? 2 : 3 });
    const iconSz = Math.round((vertical ? (compact ? 48 : 58) : (compact ? 46 : 58)) * u);
    const iconBox = `<div style="width:${iconSz}px;height:${iconSz}px;border-radius:${styleRadius(sc, u, 0.6)}px;background:${alphaColor(col, 0.2)};border:${styleBorderWidth(sc, u, 0.8)}px solid ${sc.style === 'neo-brutal' ? sc.palette.border : alphaColor(col, vertical ? 0.65 : 0.7)};display:flex;align-items:center;justify-content:center;flex-shrink:0;transform:scale(${(1 + (done ? beat * 0.05 : 0)).toFixed(3)});">${renderIcon(s.icon || 'sparkle', col, Math.round((compact ? 24 : vertical ? 28 : 30) * u))}</div>`;
    const desc = s.desc || s.subtitle;
    const descHtml = desc ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? (vertical ? 18 : 17) : (vertical ? 22 : 21)) * u)}px;font-weight:600;color:${theme.muted};line-height:${vertical ? 1.3 : 1.35};">${escapeHtml(desc)}</div>` : '';
    const tx = vertical ? `${lerp(38 * u, 0, p).toFixed(1)}px,${bobOf(sc, lt, 3 * u, 1.05 + (i % 3) * 0.15, i * 1.1).toFixed(1)}px,0` : `0,${(lerp(34 * u, 0, p) + bobOf(sc, lt, 4 * u, 1.0 + i * 0.14, i * 1.15)).toFixed(1)}px,0`;
    return renderCardFrame({
      styleConfig: sc, theme, safe, accent: done ? col : undefined,
      padding: vertical ? `${Math.round((compact ? 12 : 18) * u)}px ${Math.round(20 * u)}px` : `${Math.round((compact ? 18 : 24) * u)}px ${Math.round((compact ? 16 : 22) * u)}px`,
      styleAttr: `${vertical ? `flex:1;min-height:0;display:flex;align-items:center;gap:${Math.round((compact ? 12 : 16) * u)}px;` : `display:flex;flex-direction:column;align-items:flex-start;gap:${Math.round(12 * u)}px;`}transform:translate3d(${tx}) scale(${lerp(0.88, 1, p).toFixed(3)});opacity:${clamp(p * 1.45).toFixed(3)};`,
      innerHtml: vertical
        ? `${iconBox}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:${Math.round(4 * u)}px;"><div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;flex-wrap:wrap;">${stepTag}<span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 23 : 28) * u)}px;font-weight:900;color:${theme.text};line-height:1.18;">${escapeHtml(s.title || `Step ${i + 1}`)}</span></div>${descHtml}</div>`
        : `<div style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;">${iconBox}${stepTag}</div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? 22 : 28) * u)}px;font-weight:950;color:${theme.text};line-height:1.2;">${escapeHtml(s.title || `Step ${i + 1}`)}</div>${descHtml}`,
    });
  };

  if (useVertical) {
    const compact = count >= 5 || (isSplit && safe.isSquare);
    const [yStart, yEnd] = [1000 / (count * 2), 1000 - 1000 / (count * 2)];
    const len = Math.max(1, yEnd - yStart);
    const tipY = lerp(yStart, yEnd, spineProg);
    const nodesSvg = steps.map((s, i) => mkStepNode(s, i, lerp(yStart, yEnd, count === 1 ? 0 : i / (count - 1)), true)).join('');
    const visual = `<div style="position:relative;width:100%;flex:1;min-height:${isSplit ? Math.round(safe.height * 0.78) : 0}px;display:flex;align-items:stretch;gap:${Math.round(14 * u)}px;"><div style="width:${Math.round(74 * u)}px;flex-shrink:0;display:flex;"><svg viewBox="0 0 90 1000" preserveAspectRatio="none" style="width:100%;height:100%;overflow:visible;"><defs><linearGradient id="ts-vgrad" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${theme.accent}"/><stop offset="50%" stop-color="${theme.accent2}"/><stop offset="100%" stop-color="${theme.success}"/></linearGradient></defs><line x1="45" y1="${yStart.toFixed(1)}" x2="45" y2="${yEnd.toFixed(1)}" stroke="${sc.palette.border}" stroke-width="6" stroke-linecap="round"/><line x1="45" y1="${yStart.toFixed(1)}" x2="45" y2="${yEnd.toFixed(1)}" stroke="url(#ts-vgrad)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)}" stroke-dashoffset="${(len * (1 - spineProg)).toFixed(1)}"/>${sc.spec.useGlow ? `<circle cx="45" cy="${tipY.toFixed(1)}" r="${(12 + beat * 5).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.38)}"/>` : ''}<circle cx="45" cy="${tipY.toFixed(1)}" r="6" fill="${theme.isLight ? sc.palette.ink : '#FFFFFF'}"/>${nodesSvg}</svg></div><div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:space-between;gap:${Math.round((compact ? 10 : 16) * u)}px;">${steps.map((s, i) => mkStepCard(s, i, compact, true)).join('')}</div></div>`;
    return renderSceneShell('timeline-steps', ctx, { badge, title, sub, accent: theme.accent2, sideRatio: 0.36, mainHtml: visual, centerGap: 0 });
  }

  const [xStart, xEnd] = [1600 / (count * 2), 1600 - 1600 / (count * 2)];
  const len = Math.max(1, xEnd - xStart);
  const tipX = lerp(xStart, xEnd, spineProg);
  const nodesSvg = steps.map((s, i) => mkStepNode(s, i, lerp(xStart, xEnd, count === 1 ? 0 : i / (count - 1)), false)).join('');
  const spineBlock = `<div style="width:100%;height:${Math.round((isSplit ? 96 : 114) * u)}px;flex-shrink:0;"><svg viewBox="0 0 1600 124" style="width:100%;height:100%;overflow:visible;"><defs><linearGradient id="ts-hgrad" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="${theme.accent}"/><stop offset="50%" stop-color="${theme.accent2}"/><stop offset="100%" stop-color="${theme.success}"/></linearGradient></defs><line x1="${xStart.toFixed(1)}" y1="54" x2="${xEnd.toFixed(1)}" y2="54" stroke="${sc.palette.border}" stroke-width="7" stroke-linecap="round"/><line x1="${xStart.toFixed(1)}" y1="54" x2="${xEnd.toFixed(1)}" y2="54" stroke="url(#ts-hgrad)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)}" stroke-dashoffset="${(len * (1 - spineProg)).toFixed(1)}"/>${sc.spec.useGlow ? `<circle cx="${tipX.toFixed(1)}" cy="54" r="${(14 + beat * 6).toFixed(1)}" fill="${alphaColor(theme.accent2, 0.4)}"/>` : ''}<circle cx="${tipX.toFixed(1)}" cy="54" r="7" fill="${theme.isLight ? sc.palette.ink : '#FFFFFF'}"/>${nodesSvg}</svg></div>`;
  const cardsHtml = steps.map((s, i) => mkStepCard(s, i, count >= 5 || isSplit, false)).join('');
  const progressCard = renderCardFrame({ styleConfig: sc, theme, safe, accent: theme.accent2, padding: `${Math.round(16 * u)}px`, styleAttr: 'width:100%;display:flex;align-items:center;justify-content:space-between;', innerHtml: `<span style="font-family:${sc.spec.fontMono};font-size:${Math.round(17 * u)}px;font-weight:800;color:${theme.muted};">PIPELINE</span><span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(28 * u)}px;font-weight:900;color:${theme.accent2};">${Math.round(spineProg * 100)}%</span>` });
  const edCols = safe.isSquare && count >= 4 ? '1.2fr 1fr' : steps.map((_, idx) => (idx === 0 && count >= 2 ? '1.35fr' : '1fr')).join(' ');
  const gridCols = isEditorial ? edCols : `repeat(${count},minmax(0,1fr))`;
  const horizVisual = `${isEditorial && safe.isSquare && count >= 4 ? '' : spineBlock}<div style="width:100%;display:grid;grid-template-columns:${gridCols};gap:${Math.round((isSplit ? 14 : isEditorial ? 16 : 18) * u)}px;align-items:stretch;">${cardsHtml}</div>`;

  return renderSceneShell('timeline-steps', ctx, {
    badge, title, sub, accent: theme.accent2, sideRatio: 0.34, splitSideExtra: progressCard,
    mainHtml: isSplit ? `<div style="width:100%;display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;justify-content:center;">${horizVisual}</div>` : horizVisual,
    centerGap: 14, centerAlign: isEditorial ? 'flex-start' : 'center',
  });
}

// ---------------------------------------------------------------------------
// 19. MONTAGE: hard-cut style-card montage (poster / neon / film)
// ---------------------------------------------------------------------------
function fitMontageTitle(title, maxW, maxH, maxFont, minFont) {
  const tokens = title.match(/[\u3400-\u9FFF\uF900-\uFAFF]|[^\s\u3400-\u9FFF\uF900-\uFAFF]+|\s+/g) || [title];
  const isCjk = (token) => /[\u3400-\u9FFF\uF900-\uFAFF]/.test(token);
  const measure = (size) => {
    let lines = 1;
    let lineW = 0;
    let widest = 0;
    for (const token of tokens) {
      if (/^\s+$/.test(token)) {
        lineW += size * 0.28;
        continue;
      }
      const width = isCjk(token) ? size : size * 0.88 * token.length;
      widest = Math.max(widest, width);
      if (lineW + width > maxW && lineW > 0) {
        lines += 1;
        lineW = width;
      } else {
        lineW += width;
      }
      if (width > maxW) lines += Math.ceil(width / maxW) - 1;
    }
    return { height: lines * size * 1.02, widest };
  };
  let size = Math.max(minFont, Math.round(maxFont));
  while (size > minFont) {
    const metrics = measure(size);
    if (metrics.height <= maxH && metrics.widest <= maxW) break;
    size = Math.max(minFont, Math.floor(size * 0.94));
  }
  return size;
}

function renderMontage(ctx) {
  const { scene, lt, duration, theme, safe, styleConfig: sc } = ctx;
  const props = scene.props || {};
  const u = safe.u;
  const cards = (Array.isArray(props.cards) ? props.cards : []).filter((card) => card && typeof card === 'object');
  const list = cards.length ? cards : [{ title: props.title || scene.caption || 'MONTAGE', subtitle: props.subtitle || '', kind: 'poster' }];
  const count = list.length;
  const sceneDur = Math.max(0.1, Number(duration) || 0.1);
  const schedule = computeMontageSchedule(list, sceneDur, { pace: ctx.pace });
  const { index: idx, cardLt } = pickMontageSlice(schedule, lt);
  const card = list[idx] || {};
  const cardTm = normalizeTextMotion(card.textMotion ?? props.textMotion);
  const rawKind = String(card.kind ?? '').trim().toLowerCase();
  const kind = rawKind === 'neon' || rawKind === 'film' ? rawKind : 'poster';
  const fallbackAccent = kind === 'poster' ? '#E03A2F' : kind === 'neon' ? '#4FD1C5' : '#D8A15C';
  const accent = typeof card.accent === 'string' && /^[#(),.%\w\s-]+$/.test(card.accent.trim()) ? card.accent.trim() : fallbackAccent;
  const title = String(card.title ?? card.text ?? card.label ?? props.title ?? scene.caption ?? 'MONTAGE');
  const subtitle = String(card.subtitle ?? card.sub ?? card.desc ?? props.subtitle ?? '');

  const pad = Math.round((safe.isPortrait ? 44 : 38) * u);
  const stripW = Math.round(Math.max(46 * u, safe.width * 0.062));
  const filmInset = kind === 'film' ? stripW + Math.round(18 * u) : 0;
  const contentW = Math.max(1, safe.width - pad * 2 - filmInset * 2);
  const contentH = Math.max(1, safe.height - pad * 2);
  const metaFont = Math.round(18 * u);
  const subGap = subtitle ? Math.round(16 * u) : 0;
  const subFont = Math.round((safe.isPortrait ? 30 : safe.isSquare ? 26 : 25) * u);
  const subH = subtitle ? 2 * subFont * 1.35 + subGap : 0;
  const titleMaxH = Math.max(Math.round(90 * u), contentH - metaFont * 2 - Math.round(18 * u) - subH - Math.round(24 * u));
  const titleWidthRatio = kind === 'poster' ? 0.74 : kind === 'film' ? 0.9 : 0.92;
  const titleMaxW = contentW * titleWidthRatio;
  const maxFont = Math.round(Math.min(contentW * 0.42, titleMaxH * 0.5, 172 * u));
  const titleSize = fitMontageTitle(title, titleMaxW, titleMaxH, maxFont, Math.round(18 * u));
  const meta = `CARD ${String(idx + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')} · ${kind.toUpperCase()} · ${sc.spec.label.toUpperCase()}`;
  const metaHtml = (color) => `<div style="position:relative;z-index:2;display:flex;align-items:center;gap:${Math.round(12 * u)}px;font-family:${sc.spec.fontMono};font-size:${metaFont}px;font-weight:700;letter-spacing:0.13em;color:${color};white-space:nowrap;overflow:hidden;min-width:0;"><span style="display:inline-block;width:${Math.round(9 * u)}px;height:${Math.round(9 * u)}px;flex-shrink:0;background:${accent};"></span><span style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(meta)}</span></div>`;
  const subtitleHtml = (color, family, extra = '') => (subtitle
    ? `<div style="max-width:${Math.round(contentW * 0.82)}px;font-family:${family};font-size:${subFont}px;font-weight:600;line-height:1.35;letter-spacing:0.01em;color:${color};display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;${extra}">${escapeHtml(subtitle)}</div>`
    : '');

  const titleHtmlContent = cardTm
    ? renderMotionText({ text: title, lt: cardLt, u, textMotion: cardTm, align: 'left', baseDelay: cardTm.delay ?? 0 })
    : escapeHtml(title);

  let cardHtml = '';
  if (kind === 'neon') {
    const halo = `radial-gradient(circle at 76% 32%, ${alphaColor(accent, 0.4)} 0%, ${alphaColor(accent, 0.14)} 30%, transparent 64%), radial-gradient(circle at 18% 82%, ${alphaColor(theme.accent2, 0.2)} 0%, transparent 60%)`;
    const glow = `0 0 ${Math.round(14 * u)}px ${alphaColor(accent, 0.95)}, 0 0 ${Math.round(38 * u)}px ${alphaColor(accent, 0.7)}, 0 0 ${Math.round(84 * u)}px ${alphaColor(accent, 0.45)}`;
    cardHtml = `<div style="position:absolute;inset:0;background:#060912;background-image:${halo};padding:${pad}px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;"><div style="position:absolute;top:${Math.round(-contentW * 0.18)}px;right:${Math.round(-contentW * 0.12)}px;width:${Math.round(contentW * 0.62)}px;height:${Math.round(contentW * 0.62)}px;border-radius:50%;border:${Math.max(1, Math.round(2 * u))}px solid ${alphaColor(accent, 0.28)};box-shadow:inset 0 0 ${Math.round(60 * u)}px ${alphaColor(accent, 0.18)};z-index:0;"></div><div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:center;gap:${subGap}px;max-width:${Math.round(titleMaxW)}px;min-width:0;"><div style="font-family:${sc.spec.fontDisplay};font-size:${titleSize}px;font-weight:900;line-height:0.98;letter-spacing:-0.02em;color:#F8FAFC;text-shadow:${glow};overflow-wrap:break-word;text-wrap:balance;">${titleHtmlContent}</div>${subtitleHtml('rgba(248,250,252,0.72)', sc.spec.fontDisplay, `text-shadow:0 0 ${Math.round(18 * u)}px ${alphaColor(accent, 0.35)};`)}</div><div style="position:relative;z-index:2;display:flex;flex-direction:column;gap:${Math.round(14 * u)}px;"><div style="height:1px;background:linear-gradient(90deg,${alphaColor(accent, 0.65)},transparent);"></div>${metaHtml('rgba(248,250,252,0.62)')}</div></div>`;
  } else if (kind === 'film') {
    const holeH = Math.round(20 * u);
    const holeGap = Math.round(22 * u);
    const stripBg = `background-color:#0C0704;background-image:repeating-linear-gradient(180deg, rgba(244,233,216,0.88) 0 ${holeH}px, transparent ${holeH}px ${holeH + holeGap}px);`;
    const strip = (side) => `<div style="position:absolute;${side}:0;top:0;bottom:0;width:${stripW}px;${stripBg}opacity:0.9;z-index:1;"></div>`;
    const filmPadX = pad + stripW + Math.round(18 * u);
    const rule = `<div style="width:${Math.round(64 * u)}px;height:${Math.max(2, Math.round(3 * u))}px;background:${accent};opacity:0.9;margin-bottom:${Math.round(6 * u)}px;"></div>`;
    const filmSerif = "Georgia, 'Times New Roman', 'Songti SC', 'SimSun', serif";
    cardHtml = `<div style="position:absolute;inset:0;background:#211410;box-shadow:inset 0 0 ${Math.round(150 * u)}px rgba(0,0,0,0.68);padding:${pad}px ${filmPadX}px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;">${strip('left')}${strip('right')}<div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:center;gap:${subGap}px;max-width:${Math.round(titleMaxW)}px;min-width:0;">${rule}<div style="font-family:${filmSerif};font-size:${titleSize}px;font-weight:700;line-height:0.98;letter-spacing:-0.01em;color:#F2E6D2;text-shadow:0 ${Math.round(2 * u)}px 0 rgba(0,0,0,0.45);overflow-wrap:break-word;text-wrap:balance;">${titleHtmlContent}</div>${subtitleHtml('rgba(242,230,210,0.64)', filmSerif, 'font-style:italic;')}</div>${metaHtml('rgba(242,230,210,0.52)')}</div>`;
  } else {
    const posterSans = "'Helvetica Neue', Arial, 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif";
    const circleSize = Math.round(Math.min(safe.width, safe.height) * 0.64);
    const circle = `<div style="position:absolute;top:${Math.round(-circleSize * 0.24)}px;right:${Math.round(-circleSize * 0.12)}px;width:${circleSize}px;height:${circleSize}px;border-radius:50%;background:${accent};box-shadow:inset 0 0 0 ${Math.round(12 * u)}px rgba(255,255,255,0.14);z-index:0;"></div>`;
    cardHtml = `<div style="position:absolute;inset:0;background:#F4F1EA;color:#17130F;padding:${pad}px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;">${circle}<div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:center;gap:${subGap}px;max-width:${Math.round(titleMaxW)}px;min-width:0;"><div style="font-family:${posterSans};font-size:${titleSize}px;font-weight:950;line-height:0.95;letter-spacing:-0.035em;overflow-wrap:break-word;text-wrap:balance;">${titleHtmlContent}</div>${subtitleHtml('rgba(23,19,15,0.66)', posterSans)}</div>${metaHtml('rgba(23,19,15,0.58)')}</div>`;
  }

  return `<div class="cp-scene cp-scene-montage" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;overflow:hidden;isolation:isolate;">${cardHtml}</div>`;
}

function renderCustomFallback(ctx) {
  const { scene, safe, width, height, theme, styleConfig: sc } = ctx;
  const props = scene.props || {};
  const fullBleed = props.fullBleed === true;
  const box = fullBleed
    ? `left:0;top:0;width:${width}px;height:${height}px;`
    : `left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;`;
  if (typeof props.html === 'string' && props.html.trim()) {
    return `<div class="cp-scene cp-scene-custom" style="position:absolute;${box}overflow:hidden;">${props.html}</div>`;
  }
  const label = props.module ? `MODULE: ${props.module}` : props.fragmentShader ? 'WEBGL SHADER' : 'CUSTOM SCENE';
  return `<div class="cp-scene cp-scene-custom" style="position:absolute;${box}display:flex;align-items:center;justify-content:center;font-family:${sc.spec.fontMono};color:${theme.text};">${escapeHtml(label)}</div>`;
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
  'montage': renderMontage,
  'custom': renderCustomFallback,
};

/**
 * Main entry point: renders any of the 19 CodePop scene types deterministically.
 * @param {object} ctx { scene, lt, duration, progress, width, height, aspect, theme, beat, assets, isPortrait, styleConfig, layout }
 * @returns {string} HTML+SVG markup string
 */
export function renderScene(ctx = {}) {
  const scene = ctx.scene || { type: 'hook-burst', props: {} };
  const width = Number(ctx.width) || 1080;
  const height = Number(ctx.height) || 2060;
  const duration = Math.max(0.1, Number(ctx.duration ?? scene.duration) || 3);
  const lt = clamp(Number(ctx.lt) || 0, 0, duration);
  const progress = ctx.progress !== undefined ? clamp(Number(ctx.progress), 0, 1) : clamp(lt / duration, 0, 1);
  const beat = clamp(Number(ctx.beat) || 0, 0, 1);
  const theme = getTheme(ctx.theme);
  const safe = getSafeFrame(width, height);
  const styleConfig = resolveStyleConfig(ctx.styleConfig, theme);
  const rawLayout = scene.layout || ctx.layout || 'center';
  const layout = VALID_LAYOUTS.includes(rawLayout) ? rawLayout : 'center';

  return (RENDERERS[scene.type] || renderHookBurst)({
    scene, lt, duration, progress, width, height,
    aspect: ctx.aspect || (safe.isPortrait ? '9:16' : safe.isSquare ? '1:1' : '16:9'),
    theme, beat, assets: ctx.assets || {},
    isPortrait: ctx.isPortrait !== undefined ? Boolean(ctx.isPortrait) : safe.isPortrait,
    safe, styleConfig, layout,
    bpm: Number(ctx.bpm) || 120,
    pace: ctx.pace ?? scene.pace,
  });
}
