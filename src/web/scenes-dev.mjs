// Developer & product showcase scene renderers for CodePop
// Exports: renderFileTreeTour, renderCodeSpotlight, renderDeviceMockup
// Pure deterministic functions of time (no Date.now, no Math.random, no CSS @keyframes)

import { clamp, lerp, remap, easeOutCubic, easeInOutCubic, spring, popScale, floatWave, wiggle } from './spring.mjs';
import { getTheme } from './themes.mjs';
import { resolveStyleConfig } from './styles.mjs';
import {
  escapeHtml,
  resolveAsset,
  getSafeFrame,
  getEffectiveLayout,
  alphaColor,
  renderIcon,
  renderTopHeader,
  renderCardFrame,
  renderStyleTag,
  renderWindowChrome,
  highlightCodeLine,
  evalCameraRig,
  SVG_ICONS,
} from './scene-kit.mjs';

const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);

function prep(ctx = {}, defAccent = null) {
  const scene = ctx?.scene && typeof ctx.scene === 'object' ? ctx.scene : {};
  const props = scene.props && typeof scene.props === 'object' ? scene.props : {};
  const width = num(ctx.width, 0) > 0 ? Number(ctx.width) : 1080;
  const height = num(ctx.height, 0) > 0 ? Number(ctx.height) : 1920;
  const rawDur = Number(ctx.duration ?? scene.duration);
  const duration = Number.isFinite(rawDur) && rawDur > 0 ? Math.max(0.2, rawDur) : 3;
  const lt = clamp(num(ctx.lt, 0), 0, duration);
  const beat = clamp(num(ctx.beat, 0), 0, 1);
  const theme = getTheme(ctx.theme);
  const safe = ctx.safe || getSafeFrame(width, height);
  const u = num(safe.u, 0) > 0 ? Number(safe.u) : 1;
  const isPortrait = ctx.isPortrait !== undefined ? Boolean(ctx.isPortrait) : Boolean(safe.isPortrait);
  const sc = resolveStyleConfig(ctx.styleConfig ?? scene.style, theme);
  const layout = isPortrait ? 'center' : getEffectiveLayout(ctx.layout ?? scene.layout, safe);
  const assets = ctx.assets && typeof ctx.assets === 'object' ? ctx.assets : {};
  const baseAc = props.accent || defAccent?.(theme) || theme.accent;
  const effAccent = sc.style === 'retro-crt' && !theme.isLight ? props.accent || defAccent?.(theme) || theme.accent2 || theme.accent : baseAc;
  const rad = (max = 999) => Math.round(Math.min(sc.spec.radius, max) * u);
  const br = (max = 999) => Math.round(Math.min(sc.spec.badgeRadius, max) * u);
  const codeBg = sc.palette.codeBg || theme.codeBg || '#0F172A';
  return { props, lt, duration, theme, beat, assets, isPortrait, safe, u, sc, layout, effAccent, rad, br, codeBg };
}

const crtScan = (sc) => (sc.style === 'retro-crt'
  ? '<div style="position:absolute;inset:0;background:repeating-linear-gradient(0deg,transparent 0px,transparent 3px,rgba(0,0,0,0.14) 3px,rgba(0,0,0,0.14) 4px);pointer-events:none;z-index:4;"></div>'
  : '');

function winBoxStyle(sc, theme, effAccent, u) {
  const bw = Math.max(1, Number((sc.spec.borderWidth * u).toFixed(2)));
  const off = Math.round((sc.spec.hardShadowOffset || 0) * u);
  const spec = {
    'neo-brutal': [`${Math.max(2, Math.round(3 * u))}px solid ${sc.palette.border}`, `${off}px ${off}px 0 ${sc.palette.shadowColor}`],
    'swiss-editorial': [`${Math.max(1, Math.round(1.5 * u))}px solid ${theme.isLight ? 'rgba(17,24,39,0.22)' : sc.palette.borderStrong}`, 'none'],
    'retro-crt': [`${Math.max(1.5, Math.round(2 * u))}px solid ${alphaColor(effAccent, 0.72)}`, `0 0 ${Math.round(26 * u)}px ${alphaColor(effAccent, 0.24)}, inset 0 0 ${Math.round(18 * u)}px ${alphaColor(effAccent, 0.08)}`],
    'keynote-aurora': [`1px solid ${theme.isLight ? 'rgba(17,24,39,0.18)' : 'rgba(255,255,255,0.2)'}`, `0 ${Math.round(24 * u)}px ${Math.round(56 * u)}px ${sc.palette.shadowColor}`],
  }[sc.style];
  return {
    border: spec?.[0] || `${bw}px solid ${alphaColor(effAccent, 0.52)}`,
    shadow: spec?.[1] || `0 ${Math.round(24 * u)}px ${Math.round(58 * u)}px ${theme.shadow}, 0 0 ${Math.round(30 * u)}px ${alphaColor(effAccent, 0.22)}`,
  };
}

// ---------------------------------------------------------------------------
// 14. FILE-TREE-TOUR: Expanding directory explorer + sliding cursor + preview
// ---------------------------------------------------------------------------
const FALLBACK_TREE_ITEMS = [
  { path: 'bin/codepop.mjs', kind: 'file', depth: 0, tag: 'CLI', desc: 'Zero-dependency CLI entrypoint & subcommands' },
  { path: 'src/', kind: 'dir', depth: 0, tag: 'CORE', desc: 'Deterministic video, audio & studio modules' },
  { path: 'src/web/scenes.mjs', kind: 'file', depth: 1, highlight: true, tag: 'ENGINE', desc: 'Frame-accurate HTML/SVG scene renderers' },
  { path: 'src/web/styles.mjs', kind: 'file', depth: 1, tag: 'STYLE', desc: 'Visual presets, patterns & palette tokens' },
  { path: 'src/renderer.mjs', kind: 'file', depth: 1, highlight: true, tag: 'CDP', desc: '60fps headless browser capture & ffmpeg encode' },
];

function normalizeTreeItems(rawItems) {
  const source = Array.isArray(rawItems) && rawItems.length > 0 ? rawItems : FALLBACK_TREE_ITEMS;
  const knownDirs = new Set();
  const prelim = source.slice(0, 12).map((raw, idx) => {
    const obj = raw && typeof raw === 'object' ? raw : { path: String(raw ?? `item-${idx + 1}`) };
    const pathStr = String(obj.path || obj.name || obj.label || `item-${idx + 1}`).trim() || `item-${idx + 1}`;
    const kind = String(obj.kind || '').toLowerCase() === 'dir' || (!obj.kind && pathStr.endsWith('/')) ? 'dir' : 'file';
    if (kind === 'dir') knownDirs.add(pathStr.replace(/\/+$/, ''));
    return {
      path: pathStr,
      kind,
      explicitDepth: Number.isFinite(Number(obj.depth)) ? clamp(Math.round(Number(obj.depth)), 0, 5) : null,
      explicitLabel: obj.label || obj.name || '',
      desc: String(obj.desc || obj.description || obj.summary || '').trim(),
      tag: String(obj.tag || obj.badge || '').trim(),
      highlight: Boolean(obj.highlight),
    };
  });
  return prelim.map((item) => {
    const parts = item.path.replace(/\/+$/, '').split('/').filter(Boolean);
    let ancestorDepth = 0;
    let hasParent = false;
    for (let i = 1; i < parts.length; i += 1) {
      if (knownDirs.has(parts.slice(0, i).join('/'))) {
        ancestorDepth += 1;
        if (i === parts.length - 1) hasParent = true;
      }
    }
    const depth = item.explicitDepth !== null ? item.explicitDepth : clamp(ancestorDepth, 0, 5);
    const leaf = parts[parts.length - 1];
    const displayLabel = item.explicitLabel
      ? String(item.explicitLabel)
      : parts.length > 1 && (hasParent || item.explicitDepth !== null)
        ? (item.kind === 'dir' ? `${leaf}/` : leaf)
        : item.path;
    return { path: item.path, displayLabel, kind: item.kind, depth, desc: item.desc, tag: item.tag, highlight: item.highlight };
  });
}

function resolveTourCursor(items, explicitActiveIndex, lt, duration) {
  const count = items.length;
  if (count === 0) return { cursorFloat: 0, activeIdx: 0, stops: [0], stepPop: 1 };
  const highlighted = items.map((it, i) => (it.highlight ? i : -1)).filter((i) => i >= 0);
  const expIdx = explicitActiveIndex != null && Number.isFinite(Number(explicitActiveIndex))
    ? clamp(Math.round(Number(explicitActiveIndex)), 0, count - 1)
    : -1;
  let stops;
  if (highlighted.length > 1) stops = highlighted;
  else if (highlighted.length === 1) stops = highlighted[0] > 0 ? [0, highlighted[0]] : [0];
  else if (expIdx >= 0) stops = expIdx > 1 ? [0, Math.floor(expIdx / 2), expIdx] : expIdx === 1 ? [0, 1] : [0];
  else {
    const annotated = items.map((it, i) => (it.desc || it.tag ? i : -1)).filter((i) => i >= 0);
    stops = (annotated.length > 0 ? annotated : items.map((_, i) => i)).slice(0, 4);
  }
  if (stops.length <= 1) return { cursorFloat: stops[0] ?? 0, activeIdx: stops[0] ?? 0, stops, stepPop: spring(lt, { stiffness: 260, damping: 20, delay: 0.08 }) };

  const tourStart = Math.min(0.24, duration * 0.1);
  const tourEnd = Math.max(tourStart + 0.35, duration * 0.86);
  const segDur = (tourEnd - tourStart) / stops.length;
  if (lt <= tourStart) return { cursorFloat: stops[0], activeIdx: stops[0], stops, stepPop: spring(lt, { stiffness: 260, damping: 20, delay: 0.05 }) };
  if (lt >= tourEnd) {
    const lastIdx = stops[stops.length - 1];
    return { cursorFloat: lastIdx, activeIdx: lastIdx, stops, stepPop: spring(lt - (tourEnd - segDur), { stiffness: 260, damping: 20 }) };
  }
  const rawSeg = (lt - tourStart) / segDur;
  const segIdx = clamp(Math.floor(rawSeg), 0, stops.length - 1);
  const moveFrac = segIdx === 0 ? 1 : clamp((rawSeg - segIdx) / 0.36, 0, 1);
  const cursorFloat = lerp(segIdx === 0 ? stops[0] : stops[segIdx - 1], stops[segIdx], easeInOutCubic(moveFrac));
  return { cursorFloat, activeIdx: stops[segIdx], stops, stepPop: spring(lt - (tourStart + segIdx * segDur), { stiffness: 280, damping: 20 }) };
}

export function renderFileTreeTour(ctx = {}) {
  const c = prep(ctx);
  const { props, lt, duration, theme, beat, isPortrait, safe, u, sc, layout, effAccent, rad, br } = c;
  const badge = props.badge !== undefined ? props.badge : 'REPO TOUR';
  const title = props.title || props.headline || 'Repository Explorer';
  const sub = props.subtitle ?? props.sub ?? '';
  const rootName = String(props.rootName || props.root || 'workspace/').trim() || 'workspace/';

  const items = normalizeTreeItems(props.items || props.entries || props.files);
  const { cursorFloat, activeIdx, stops, stepPop } = resolveTourCursor(items, props.activeIndex, lt, duration);
  const activeItem = items[activeIdx] || items[0];

  const rawPrev = props.codePreview && typeof props.codePreview === 'object' ? props.codePreview : null;
  const prevLines = rawPrev
    ? Array.isArray(rawPrev.lines) ? rawPrev.lines.map((l) => String(l ?? '')) : typeof rawPrev.code === 'string' ? rawPrev.code.split(/\r?\n/) : []
    : [];
  const hasCodePreview = Boolean(rawPrev && prevLines.length > 0);
  const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: effAccent, align: layout === 'editorial' ? 'left' : undefined, styleConfig: sc, textMotion: props.textMotion });

  const bodyAvailH = Math.max(250 * u, safe.height - (badge || title || sub ? Math.round((isPortrait ? 205 : 192) * u) : 0));
  const treePanelBudgetH = Math.round(bodyAvailH * (isPortrait ? (hasCodePreview ? 0.42 : 0.54) : 0.88));
  const rowGap = Math.round(4 * u);
  const rowH = Math.round(clamp((Math.max(120 * u, treePanelBudgetH - Math.round(76 * u)) - Math.max(0, items.length - 1) * rowGap) / Math.max(items.length, 1), 30 * u, 50 * u));
  const treeFont = Math.round(clamp(rowH * 0.44, 15 * u, 21 * u));
  const indentStep = Math.round(22 * u);

  const enterP = spring(lt, { stiffness: 230, damping: 19, delay: 0.03 });
  const containerTx = `transform:translate3d(0,${lerp(26 * u, 0, enterP).toFixed(1)}px,0);opacity:${clamp(0.15 + enterP * 0.85, 0, 1).toFixed(3)};`;

  const cursorBg = alphaColor(effAccent, sc.style === 'neo-brutal' ? (theme.isLight ? 0.22 : 0.28) : sc.style === 'swiss-editorial' ? (theme.isLight ? 0.1 : 0.16) : sc.style === 'retro-crt' ? 0.2 : theme.isLight ? 0.14 : 0.22);
  const cursorBdr = sc.style === 'neo-brutal' ? `2px solid ${sc.palette.border}` : sc.style === 'swiss-editorial' ? `1px solid ${alphaColor(effAccent, 0.5)}` : `1.5px solid ${alphaColor(effAccent, 0.78)}`;
  const cursorGlow = sc.style === 'kinetic-neon' || sc.style === 'retro-crt' ? `box-shadow:0 0 ${Math.round(18 * u)}px ${alphaColor(effAccent, 0.28)};` : '';
  const cursorBarHtml = `<div style="position:absolute;left:0;right:0;top:${(cursorFloat * (rowH + rowGap)).toFixed(1)}px;height:${rowH}px;border-radius:${rad(10)}px;background:${cursorBg};border:${cursorBdr};${cursorGlow}pointer-events:none;z-index:1;"><span style="position:absolute;left:0;top:${Math.round(6 * u)}px;bottom:${Math.round(6 * u)}px;width:${Math.round(4 * u)}px;border-radius:999px;background:${effAccent};"></span></div>`;

  const rowsHtml = items.map((item, idx) => {
    const delay = 0.04 + idx * 0.055;
    const rowP = spring(lt, { stiffness: 270, damping: 20, delay });
    const isAct = idx === activeIdx;
    const isDir = item.kind === 'dir';
    const chevAngle = isDir ? lerp(0, 90, easeOutCubic(remap(lt, delay, delay + 0.22))) : 0;
    const iconCol = isAct ? effAccent : isDir ? theme.accent2 : theme.muted;
    const textCol = isAct ? (theme.isLight ? '#0F172A' : '#FFFFFF') : isDir ? sc.palette.ink : theme.muted;
    let guidesHtml = '';
    for (let d = 0; d < item.depth; d += 1) {
      const gx = Math.round(d * indentStep + 10 * u);
      guidesHtml += `<span style="position:absolute;left:${gx}px;top:0;bottom:0;width:1px;background:${sc.palette.ruleColor};transform-origin:top center;transform:scaleY(${clamp(rowP * 1.2, 0, 1).toFixed(3)});"></span>`;
      if (d === item.depth - 1) guidesHtml += `<span style="position:absolute;left:${gx}px;top:50%;width:${Math.round(10 * u)}px;height:1px;background:${sc.palette.ruleColor};"></span>`;
    }
    const chev = isDir
      ? `<svg width="${Math.round(12 * u)}" height="${Math.round(12 * u)}" viewBox="0 0 12 12" style="flex-shrink:0;color:${theme.muted};transform:rotate(${chevAngle.toFixed(1)}deg);"><path d="M4 2.5L8.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
      : `<span style="width:${Math.round(12 * u)}px;flex-shrink:0;"></span>`;
    const tagChip = item.tag
      ? `<span style="padding:${Math.round(2 * u)}px ${Math.round(8 * u)}px;border-radius:${br(8)}px;background:${isAct ? effAccent : sc.palette.badgeBg};color:${isAct ? sc.palette.onAccent : sc.palette.badgeText};border:1px solid ${isAct ? effAccent : sc.palette.badgeBorder};font-family:${sc.spec.fontMono};font-size:${Math.round(Math.max(12, treeFont * 0.72))}px;font-weight:800;">${escapeHtml(item.tag)}</span>`
      : '';
    const dot = item.highlight ? `<span style="width:${Math.round(8 * u)}px;height:${Math.round(8 * u)}px;border-radius:50%;background:${isAct ? effAccent : theme.accent2};"></span>` : '';
    return `<div style="position:relative;z-index:2;height:${rowH}px;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;padding-left:${Math.round(item.depth * indentStep + 10 * u)}px;padding-right:${Math.round(12 * u)}px;transform:translate3d(${lerp(-18 * u, 0, rowP).toFixed(1)}px,0,0);opacity:${clamp(rowP * 1.45, 0, 1).toFixed(3)};overflow:hidden;">${guidesHtml}<div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;flex:1;">${chev}<svg width="${Math.round(treeFont * 1.05)}" height="${Math.round(treeFont * 1.05)}" viewBox="0 0 24 24" style="flex-shrink:0;color:${iconCol};">${isDir ? SVG_ICONS.folder : SVG_ICONS.file}</svg><span style="font-family:${sc.spec.fontMono};font-size:${treeFont}px;font-weight:${isAct || isDir ? 800 : 600};color:${textCol};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.displayLabel)}</span></div><div style="display:flex;align-items:center;gap:${Math.round(6 * u)}px;flex-shrink:0;">${tagChip}${dot}</div></div>`;
  }).join('');

  const treePanel = renderCardFrame({
    styleConfig: sc, theme, safe, accent: effAccent, padding: 0,
    styleAttr: `flex:${isPortrait ? '0 0 auto' : '1.05'};min-width:0;overflow:hidden;${containerTx}`,
    innerHtml: `<div style="display:flex;flex-direction:column;height:100%;min-height:0;"><div style="height:${Math.round(48 * u)}px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;padding:0 ${Math.round(20 * u)}px;border-bottom:1px solid ${sc.palette.ruleColor};background:${sc.palette.surfaceAlt};border-radius:${Math.round(sc.spec.radius * u)}px ${Math.round(sc.spec.radius * u)}px 0 0;"><div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;">${renderIcon('folder', effAccent, Math.round(18 * u))}<span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(rootName)}</span></div><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:${theme.muted};">${items.length} ITEMS</span></div><div style="position:relative;display:flex;flex-direction:column;gap:${rowGap}px;margin:${Math.round(14 * u)}px ${Math.round(18 * u)}px ${Math.round(16 * u)}px;">${cursorBarHtml}${rowsHtml}</div></div>`,
  });

  const activeStepPos = Math.max(1, stops.indexOf(activeIdx) + 1);
  const stepBadge = `${String(activeStepPos).padStart(2, '0')}/${String(Math.max(1, stops.length)).padStart(2, '0')}`;
  const kindLabel = activeItem.kind === 'dir' ? 'DIRECTORY' : 'FILE';
  const activeDesc = activeItem.desc || (activeItem.kind === 'dir' ? 'Directory grouping related modules in the workspace.' : 'Selected source module in the tour.');

  let codePreviewHtml = '';
  if (hasCodePreview) {
    const prevFont = Math.round((isPortrait ? 16 : 17) * u);
    const prevH = Math.round(prevFont * 1.5);
    const codeRows = prevLines.slice(0, isPortrait ? 6 : 8).map((line, li) => {
      const lp = spring(lt, { stiffness: 260, damping: 20, delay: 0.14 + li * 0.04 });
      return `<div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;height:${prevH}px;font-family:${sc.spec.fontMono};font-size:${prevFont}px;color:${sc.style === 'retro-crt' ? '#E6FFF6' : '#E2E8F0'};opacity:${clamp(lp * 1.4, 0, 1).toFixed(3)};overflow:hidden;"><span style="width:${Math.round(28 * u)}px;text-align:right;color:#94A3B8;font-weight:700;flex-shrink:0;user-select:none;">${li + 1}</span><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;">${highlightCodeLine(line, theme, sc)}</span></div>`;
    }).join('');
    codePreviewHtml = renderWindowChrome({
      title: rawPrev.filename || activeItem.path,
      rightHtml: rawPrev.lang ? renderStyleTag({ text: rawPrev.lang, styleConfig: sc, theme, u, accent: effAccent, fontSize: 13, padX: 8, padY: 2 }) : '',
      styleConfig: sc, theme, u, accent: effAccent, lt, showScanlines: true,
      styleAttr: `margin-top:${Math.round(10 * u)}px;flex:1;min-height:0;`,
      innerHtml: `<div style="padding:${Math.round(10 * u)}px ${Math.round(14 * u)}px;display:flex;flex-direction:column;">${codeRows}</div>`,
    });
  } else {
    const segs = activeItem.path.replace(/\/+$/, '').split('/').filter(Boolean);
    const crumbsHtml = segs.map((seg, si) => `${si > 0 ? `<span style="color:${theme.muted};font-weight:700;">/</span>` : ''}<span style="padding:${Math.round(4 * u)}px ${Math.round(10 * u)}px;border-radius:${br(8)}px;background:${si === segs.length - 1 ? alphaColor(effAccent, 0.18) : sc.palette.surfaceAlt};border:1px solid ${si === segs.length - 1 ? alphaColor(effAccent, 0.6) : sc.palette.border};font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:700;color:${sc.palette.ink};">${escapeHtml(seg)}</span>`).join('');
    const stopsChips = stops.slice(0, 5).map((sIdx, si) => {
      const cur = sIdx === activeIdx;
      return `<div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(7 * u)}px ${Math.round(12 * u)}px;border-radius:${rad(10)}px;background:${cur ? alphaColor(effAccent, 0.16) : sc.palette.surfaceAlt};border:1px solid ${cur ? alphaColor(effAccent, 0.72) : sc.palette.border};"><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:900;color:${cur ? effAccent : theme.muted};">${String(si + 1).padStart(2, '0')}</span><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:${cur ? 800 : 600};color:${cur ? sc.palette.ink : theme.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(items[sIdx]?.path || '')}</span></div>`;
    }).join('');
    codePreviewHtml = `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:${Math.round(6 * u)}px;margin-top:${Math.round(6 * u)}px;">${crumbsHtml}</div><div style="display:flex;flex-direction:column;gap:${Math.round(7 * u)}px;margin-top:${Math.round(12 * u)}px;">${stopsChips}</div>`;
  }

  const inspectorPanel = renderCardFrame({
    styleConfig: sc, theme, safe, accent: effAccent,
    styleAttr: `flex:${isPortrait ? '0 0 auto' : '0.95'};min-width:0;overflow:hidden;${containerTx}`,
    innerHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;height:100%;min-height:0;transform:translate3d(0,${lerp(12 * u, 0, clamp(stepPop, 0, 1)).toFixed(1)}px,0) scale(${lerp(0.96, 1, clamp(stepPop, 0, 1.06)).toFixed(3)});opacity:${clamp(0.25 + stepPop * 0.75, 0, 1).toFixed(3)};"><div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;"><div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;">${renderStyleTag({ text: activeItem.tag || kindLabel, styleConfig: sc, theme, u, accent: effAccent, solid: true, fontSize: 15, padX: 10, padY: 4 })}<span style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:${theme.muted};">${kindLabel}</span></div><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:800;color:${effAccent};">${stepBadge}</span></div><div style="padding:${Math.round(9 * u)}px ${Math.round(13 * u)}px;border-radius:${rad(10)}px;background:${sc.palette.surfaceAlt};border-left:${Math.round(4 * u)}px solid ${effAccent};font-family:${sc.spec.fontMono};font-size:${Math.round((isPortrait ? 20 : 19) * u)}px;font-weight:800;color:${sc.palette.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(activeItem.path)}</div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPortrait ? 23 : 21) * u)}px;font-weight:600;line-height:1.38;color:${theme.muted};">${escapeHtml(activeDesc)}</div>${codePreviewHtml}</div>`,
  });

  const orderedCols = !isPortrait && layout === 'split-right' ? `${inspectorPanel}${treePanel}` : `${treePanel}${inspectorPanel}`;
  return `<div class="cp-scene cp-scene-file-tree-tour" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(14 * u)}px;">${headerHtml}<div style="width:100%;display:flex;flex-direction:${isPortrait ? 'column' : 'row'};align-items:stretch;gap:${Math.round(18 * u)}px;min-height:0;">${orderedCols}</div></div>`;
}

// ---------------------------------------------------------------------------
// 16. CODE-SPOTLIGHT: Syntax-tinted code walkthrough with sliding focus box
// ---------------------------------------------------------------------------
const FALLBACK_SPOTLIGHT_LINES = [
  'export function renderFrame(timeSec, scene) {',
  '  // Pure deterministic timeline evaluation',
  '  const progress = clamp(timeSec / scene.duration);',
  '  const scale = popScale(timeSec, 0.12);',
  '  const offsetY = floatWave(timeSec, 8, 1.2);',
  '  return composeLayer({ progress, scale, offsetY });',
  '}',
];

export function renderCodeSpotlight(ctx = {}) {
  const c = prep(ctx);
  const { props, lt, duration, theme, beat, isPortrait, safe, u, sc, layout, effAccent, rad, br } = c;
  const badge = props.badge !== undefined ? props.badge : 'CODE SPOTLIGHT';
  const title = props.title || props.headline || '';
  const sub = props.subtitle ?? props.sub ?? '';
  const filename = String(props.filename || props.file || 'engine.mjs');
  const lang = String(props.lang || (filename.includes('.') ? filename.split('.').pop().toUpperCase() : 'JS'));

  const rawLines = Array.isArray(props.lines) && props.lines.length > 0
    ? props.lines
    : typeof props.code === 'string' && props.code.trim() ? props.code.split(/\r?\n/) : FALLBACK_SPOTLIGHT_LINES;
  const lines = rawLines.map((l) => String(l ?? ''));
  const lineCount = Math.max(1, lines.length);

  const rawSpotlights = Array.isArray(props.spotlights) && props.spotlights.length > 0
    ? props.spotlights
    : [{ fromLine: 1, toLine: Math.min(3, lineCount), title: 'Deterministic Evaluation', desc: 'Every frame computes layout purely from timeSec without side effects.' }];
  const spotlights = rawSpotlights.map((sp, idx) => {
    const obj = sp && typeof sp === 'object' ? sp : {};
    const fromLine = clamp(Number.isFinite(Number(obj.fromLine ?? obj.from)) ? Math.round(Number(obj.fromLine ?? obj.from)) : 1, 1, lineCount);
    const toLine = clamp(Number.isFinite(Number(obj.toLine ?? obj.to)) ? Math.round(Number(obj.toLine ?? obj.to)) : fromLine, fromLine, lineCount);
    return { fromLine, toLine, title: String(obj.title || obj.label || `Spotlight ${idx + 1}`), desc: String(obj.desc || obj.description || obj.text || '') };
  });

  const K = spotlights.length;
  const slotDur = duration / K;
  const activeIdx = clamp(Math.floor(clamp((lt / duration) * K, 0, K - 0.0001)), 0, K - 1);
  const slotStart = activeIdx * slotDur;
  const transP = activeIdx === 0 ? 1 : easeInOutCubic(clamp((lt - slotStart) / Math.max(Math.min(0.32, slotDur * 0.35), 0.04), 0, 1));
  const prevSp = spotlights[Math.max(0, activeIdx - 1)];
  const curSp = spotlights[activeIdx];
  const animFrom = lerp(prevSp.fromLine, curSp.fromLine, transP);
  const animTo = lerp(prevSp.toLine, curSp.toLine, transP);
  const calloutPop = spring(lt - slotStart, { stiffness: 270, damping: 19 });

  const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: effAccent, align: layout === 'editorial' ? 'left' : undefined, styleConfig: sc, textMotion: props.textMotion });
  const availBodyH = Math.max(250 * u, safe.height - (badge || title || sub ? Math.round((isPortrait ? 205 : 192) * u) : 0));
  const maxCodeBodyH = Math.round(availBodyH * (isPortrait ? 0.54 : 0.76));
  const visibleCount = Math.min(lineCount, isPortrait ? 14 : 11);
  const maxLineLen = Math.max(18, ...lines.map((l) => l.length));
  const lineH = Math.round(clamp(maxCodeBodyH / Math.max(visibleCount, 4), 26 * u, 42 * u));
  const codeFontSize = Math.round(clamp(lineH * 0.5 * (maxLineLen > 64 ? 0.84 : maxLineLen > 48 ? 0.92 : 1), 13 * u, 21 * u));
  const codePadV = Math.round(12 * u);

  const scrollLines = clamp((animFrom + animTo) * 0.5 - 1 - (visibleCount - 1) * 0.5, 0, Math.max(0, lineCount - visibleCount));
  const scrollY = -scrollLines * lineH;
  const viewportH = visibleCount * lineH + codePadV * 2;
  const focusTop = codePadV + (animFrom - 1) * lineH;
  const focusH = Math.max(lineH, (animTo - animFrom + 1) * lineH);
  const rangeTag = curSp.fromLine === curSp.toLine ? `L${curSp.fromLine}` : `L${curSp.fromLine}–${curSp.toLine}`;

  const focusBg = alphaColor(effAccent, sc.style === 'neo-brutal' ? 0.18 : sc.style === 'swiss-editorial' ? 0.12 : 0.16);
  const focusBdr = sc.style === 'neo-brutal' ? `${Math.round(2.5 * u)}px solid ${effAccent}` : `1.5px solid ${alphaColor(effAccent, sc.style === 'swiss-editorial' ? 0.68 : 0.88)}`;
  const focusGlow = sc.style === 'kinetic-neon' || sc.style === 'retro-crt' ? `box-shadow:0 0 ${Math.round((20 + beat * 10) * u)}px ${alphaColor(effAccent, 0.34)}, inset 0 0 ${Math.round(14 * u)}px ${alphaColor(effAccent, 0.14)};` : '';
  const focusBoxHtml = `<div style="position:absolute;left:${Math.round(10 * u)}px;right:${Math.round(10 * u)}px;top:${focusTop.toFixed(1)}px;height:${focusH.toFixed(1)}px;border-radius:${rad(10)}px;background:${focusBg};border:${focusBdr};${focusGlow}pointer-events:none;z-index:1;"><span style="position:absolute;left:0;top:${Math.round(4 * u)}px;bottom:${Math.round(4 * u)}px;width:${Math.round(4 * u)}px;border-radius:999px;background:${effAccent};"></span><span style="position:absolute;right:${Math.round(10 * u)}px;top:${Math.round(4 * u)}px;padding:${Math.round(1 * u)}px ${Math.round(7 * u)}px;border-radius:${br(6)}px;background:${effAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(12 * u)}px;font-weight:900;">${rangeTag}</span></div>`;

  const codeFg = sc.style === 'retro-crt' ? '#E6FFF6' : '#E2E8F0';
  const linesHtml = lines.map((line, i) => {
    const lineNum = i + 1;
    const w = lerp(lineNum >= prevSp.fromLine && lineNum <= prevSp.toLine ? 1 : 0, lineNum >= curSp.fromLine && lineNum <= curSp.toLine ? 1 : 0, transP);
    const lineEnter = spring(lt, { stiffness: 280, damping: 22, delay: 0.03 + Math.min(i, 12) * 0.025 });
    const op = lerp(0.32, 1, w) * clamp(0.25 + lineEnter * 0.75, 0, 1);
    return `<div style="position:relative;z-index:2;display:flex;align-items:center;gap:${Math.round(12 * u)}px;height:${lineH}px;padding:0 ${Math.round(18 * u)}px;font-family:${sc.spec.fontMono};font-size:${codeFontSize}px;color:${codeFg};opacity:${op.toFixed(3)};overflow:hidden;"><span style="width:${Math.round(32 * u)}px;text-align:right;font-weight:${w > 0.5 ? 900 : 700};color:${w > 0.5 ? effAccent : '#94A3B8'};flex-shrink:0;user-select:none;">${lineNum}</span><span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${highlightCodeLine(line, theme, sc)}</span></div>`;
  }).join('');

  const enterP = spring(lt, { stiffness: 220, damping: 18, delay: 0.03 });
  const enterTx = `transform:translate3d(0,${lerp(24 * u, 0, enterP).toFixed(1)}px,0);opacity:${clamp(0.18 + enterP * 0.82, 0, 1).toFixed(3)};`;
  const sheenHtml = sc.style === 'kinetic-neon' || sc.style === 'keynote-aurora'
    ? `<div style="position:absolute;top:-30%;left:${(((lt * 40) % 160) - 30).toFixed(1)}%;width:22%;height:170%;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.05),transparent);transform:rotate(20deg);pointer-events:none;z-index:3;"></div>`
    : '';
  const langTag = lang ? renderStyleTag({ text: lang, styleConfig: sc, theme, u, accent: effAccent, fontSize: 14, padX: 9, padY: 3 }) : '';
  const codeWindow = renderWindowChrome({
    title: filename,
    rightHtml: `<div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;flex-shrink:0;"><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:#94A3B8;">${lineCount}L</span>${langTag}</div>`,
    styleConfig: sc, theme, u, accent: effAccent, lt, showScanlines: true,
    styleAttr: `flex:${isPortrait ? '0 0 auto' : '1.45'};min-width:0;${enterTx}`,
    innerHtml: `<div style="position:relative;height:${viewportH}px;overflow:hidden;">${sheenHtml}<div style="position:relative;padding:${codePadV}px 0;transform:translate3d(0,${scrollY.toFixed(1)}px,0);">${focusBoxHtml}${linesHtml}</div></div>`,
  });

  const stepChips = spotlights.slice(0, 5).map((sp, idx) => {
    const isAct = idx === activeIdx;
    const rTxt = sp.fromLine === sp.toLine ? `L${sp.fromLine}` : `L${sp.fromLine}-${sp.toLine}`;
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;padding:${Math.round(7 * u)}px ${Math.round(12 * u)}px;border-radius:${rad(10)}px;background:${isAct ? alphaColor(effAccent, 0.16) : sc.palette.surfaceAlt};border:1px solid ${isAct ? alphaColor(effAccent, 0.72) : sc.palette.border};"><div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;"><span style="width:${Math.round(8 * u)}px;height:${Math.round(8 * u)}px;border-radius:50%;background:${isAct ? effAccent : theme.muted};flex-shrink:0;"></span><span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(17 * u)}px;font-weight:${isAct ? 800 : 600};color:${isAct ? sc.palette.ink : theme.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(sp.title)}</span></div><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:800;color:${isAct ? effAccent : theme.muted};flex-shrink:0;">${rTxt}</span></div>`;
  }).join('');

  const stepLabel = `${String(activeIdx + 1).padStart(2, '0')} / ${String(K).padStart(2, '0')}`;
  const calloutCard = renderCardFrame({
    styleConfig: sc, theme, safe, accent: effAccent,
    styleAttr: `flex:${isPortrait ? '0 0 auto' : '0.85'};min-width:0;overflow:hidden;${enterTx}`,
    innerHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;height:100%;justify-content:space-between;transform:translate3d(0,${lerp(14 * u, 0, clamp(calloutPop, 0, 1)).toFixed(1)}px,0) scale(${lerp(0.95, 1, clamp(calloutPop, 0, 1.05)).toFixed(3)});opacity:${clamp(0.25 + calloutPop * 0.75, 0, 1).toFixed(3)};"><div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;"><div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;">${renderStyleTag({ text: rangeTag, styleConfig: sc, theme, u, accent: effAccent, solid: true, fontSize: 15, padX: 12, padY: 5 })}<span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:800;color:${theme.muted};">BEAT ${stepLabel}</span></div><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPortrait ? 31 : 28) * u)}px;font-weight:900;line-height:1.18;color:${sc.palette.ink};">${escapeHtml(curSp.title)}</div>${curSp.desc ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPortrait ? 22 : 20) * u)}px;font-weight:600;line-height:1.42;color:${theme.muted};">${escapeHtml(curSp.desc)}</div>` : ''}</div>${K > 1 ? `<div style="display:flex;flex-direction:column;gap:${Math.round(7 * u)}px;padding-top:${Math.round(8 * u)}px;border-top:1px solid ${sc.palette.ruleColor};">${stepChips}</div>` : ''}</div>`,
  });

  const orderedCols = !isPortrait && layout === 'split-right' ? `${calloutCard}${codeWindow}` : `${codeWindow}${calloutCard}`;
  return `<div class="cp-scene cp-scene-code-spotlight" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(14 * u)}px;">${headerHtml}<div style="width:100%;display:flex;flex-direction:${isPortrait ? 'column' : 'row'};align-items:stretch;gap:${Math.round(18 * u)}px;min-height:0;">${orderedCols}</div></div>`;
}

// ---------------------------------------------------------------------------
// 15. DEVICE-MOCKUP: Browser / Phone / Desktop hardware frames + callout pins
// ---------------------------------------------------------------------------
function normalizeDeviceType(raw) {
  const clean = String(raw || 'browser').trim().toLowerCase();
  if (/^(phone|mobile|ios|android)$/.test(clean)) return 'phone';
  if (/^(desktop|monitor|mac|imac)$/.test(clean)) return 'desktop';
  return 'browser';
}

function renderScreenViewport({ imageUrl, crop, fit, scrollPreview, headline, lines, lt, duration, beat, theme, sc, effAccent, codeBg, rad, br, u, device, rig }) {
  const tNorm = clamp(lt / Math.max(duration, 0.2), 0, 1);
  const kbScale = rig?.active ? 1 : lerp(1.02, 1.1, easeInOutCubic(tNorm)) + beat * 0.01;
  const scrollProg = easeInOutCubic(remap(tNorm, 0.08, 0.92));

  let mediaHtml = '';
  if (imageUrl) {
    if (crop === 'left' || crop === 'right') {
      const isL = crop === 'left';
      const panX = floatWave(lt, 6 * u, 0.45, 0.3);
      const scrollY = scrollPreview ? lerp(4, -12, scrollProg) : 0;
      mediaHtml = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:${isL ? '0' : '-100%'};width:200%;height:100%;max-width:none;object-fit:cover;object-position:${isL ? 'left' : 'right'} center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${scrollY.toFixed(1)}%,0);transform-origin:${isL ? '25%' : '75%'} 50%;" />`;
    } else if (scrollPreview || fit === 'cover') {
      const panX = floatWave(lt, 5 * u, 0.4, 0.2);
      const scrollShift = scrollPreview ? lerp(5, -13, scrollProg) : floatWave(lt, 2, 0.5, 0.8);
      mediaHtml = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center ${scrollPreview ? 'top' : 'center'};transform:scale(${(scrollPreview ? 1.16 : kbScale).toFixed(4)}) translate3d(${panX.toFixed(1)}px,${scrollShift.toFixed(2)}%,0);" />`;
    } else {
      mediaHtml = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;filter:blur(22px) brightness(0.62) saturate(1.2);opacity:0.86;" /><img src="${escapeHtml(imageUrl)}" alt="" style="position:relative;width:100%;height:100%;object-fit:contain;transform:scale(${kbScale.toFixed(4)}) translate3d(${floatWave(lt, 6 * u, 0.42, 0.4).toFixed(1)}px,${floatWave(lt, 4 * u, 0.55, 1.1).toFixed(1)}px,0);" />`;
    }
  } else {
    const isPhone = device === 'phone';
    const skelBg = theme.isLight ? '#F8FAFC' : codeBg;
    const skelCardBg = theme.isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)';
    const skelBorder = theme.isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)';
    const skelInk = theme.isLight ? '#0F172A' : '#F8FAFC';
    const skelMuted = theme.isLight ? '#475569' : '#94A3B8';
    const scrollPx = scrollPreview ? lerp(0, -68 * u, scrollProg) : 0;
    const rowsHtml = lines.slice(0, 5).map((line, i) => {
      const lp = spring(lt, { stiffness: 260, damping: 18, delay: 0.1 + i * 0.08 });
      const rowCol = i % 2 === 0 ? effAccent : theme.accent2;
      return `<div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(13 * u)}px;border-radius:${rad(12)}px;background:${skelCardBg};border:1px solid ${skelBorder};transform:translate3d(${lerp(18 * u, 0, lp).toFixed(1)}px,0,0);opacity:${clamp(lp * 1.4, 0, 1).toFixed(3)};"><span style="width:${Math.round(24 * u)}px;height:${Math.round(24 * u)}px;border-radius:${Math.round(7 * u)}px;background:${alphaColor(rowCol, 0.2)};color:${rowCol};display:flex;align-items:center;justify-content:center;flex-shrink:0;">${renderIcon('check', rowCol, Math.round(15 * u))}</span><span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPhone ? 16 : 19) * u)}px;font-weight:700;color:${skelInk};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;">${escapeHtml(line)}</span></div>`;
    }).join('');
    const navChips = isPhone
      ? `<span style="width:${Math.round(44 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${alphaColor(effAccent, 0.35)};"></span>`
      : `<div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;"><span style="width:${Math.round(48 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${skelBorder};"></span><span style="width:${Math.round(38 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${skelBorder};"></span><span style="width:${Math.round(52 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${alphaColor(effAccent, 0.65)};"></span></div>`;
    mediaHtml = `<div style="position:relative;width:100%;height:100%;background:${skelBg};overflow:hidden;padding:${Math.round((isPhone ? 14 : 18) * u)}px;"><div style="display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;transform:translate3d(0,${scrollPx.toFixed(1)}px,0);"><div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:${Math.round(8 * u)}px;border-bottom:1px solid ${skelBorder};"><div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;"><span style="width:${Math.round(14 * u)}px;height:${Math.round(14 * u)}px;border-radius:4px;background:${effAccent};"></span><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:800;color:${skelMuted};">APP // LIVE</span></div>${navChips}</div><div style="padding:${Math.round(14 * u)}px ${Math.round(16 * u)}px;border-radius:${rad(14)}px;background:linear-gradient(135deg,${alphaColor(effAccent, 0.16)},${alphaColor(theme.accent2, 0.1)});border:1px solid ${alphaColor(effAccent, 0.35)};display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;"><div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPhone ? 24 : 28) * u)}px;font-weight:900;line-height:1.18;color:${skelInk};">${escapeHtml(headline)}</div><div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;"><span style="padding:${Math.round(4 * u)}px ${Math.round(11 * u)}px;border-radius:${br()}px;background:${effAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(13 * u)}px;font-weight:900;">READY</span><span style="height:${Math.round(8 * u)}px;flex:1;border-radius:999px;background:${skelBorder};overflow:hidden;"><span style="display:block;width:${Math.round(45 + beat * 35)}%;height:100%;background:${theme.accent2};border-radius:999px;"></span></span></div></div><div style="display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">${rowsHtml}</div></div></div>`;
  }

  const scrollIndicator = scrollPreview
    ? `<div style="position:absolute;right:${Math.round(6 * u)}px;top:${Math.round(10 * u)}px;bottom:${Math.round(10 * u)}px;width:${Math.round(4 * u)}px;border-radius:999px;background:rgba(148,163,184,0.22);z-index:5;pointer-events:none;"><div style="position:absolute;left:0;right:0;top:${(scrollProg * 68).toFixed(1)}%;height:32%;border-radius:999px;background:${effAccent};"></div></div>`
    : '';
  const body = rig?.active ? `<div style="${rig.wrapStyle}">${mediaHtml}${rig.overlayHtml}</div>` : mediaHtml;
  return `<div style="position:relative;width:100%;height:100%;overflow:hidden;">${body}${scrollIndicator}${crtScan(sc)}</div>`;
}

function renderFloatingCallouts(callouts, lt, beat, theme, sc, effAccent, br, u) {
  if (!Array.isArray(callouts) || callouts.length === 0) return '';
  const palette = [effAccent, theme.accent2, theme.accent3, theme.accent];
  const fallback = [{ x: 0.24, y: 0.25 }, { x: 0.76, y: 0.34 }, { x: 0.28, y: 0.72 }, { x: 0.72, y: 0.78 }];
  return callouts.slice(0, 5).map((raw, i) => {
    const obj = raw && typeof raw === 'object' ? raw : { label: String(raw ?? '') };
    const label = String(obj.label || obj.text || obj.title || `Pin ${i + 1}`);
    const def = fallback[i % fallback.length];
    const cx = clamp((Number.isFinite(Number(obj.x)) ? Number(obj.x) : def.x) * 100, 8, 92);
    const cy = clamp((Number.isFinite(Number(obj.y)) ? Number(obj.y) : def.y) * 100, 12, 88);
    const col = obj.accent || palette[i % palette.length];
    const p = popScale(lt, 0.24 + i * 0.16);
    const bob = floatWave(lt, 5 * u, 1.2 + i * 0.14, i * 1.1);
    const wig = sc.style === 'neo-brutal' ? wiggle(lt, 1.8, 2.2, i * 0.6) : 0;
    const flipLeft = cx > 54;
    const dotSz = Math.round(12 * u);
    const ringSz = Math.round((24 + beat * 8) * u);
    const pillSh = sc.style === 'neo-brutal' ? `${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor}` : `0 ${Math.round(10 * u)}px ${Math.round(24 * u)}px rgba(0,0,0,0.38)`;
    const pillHtml = `<div style="padding:${Math.round(7 * u)}px ${Math.round(14 * u)}px;border-radius:${br()}px;background:${sc.palette.surfaceStrong};border:${sc.style === 'neo-brutal' ? `${Math.round(2.5 * u)}px solid ${sc.palette.border}` : `1.5px solid ${col}`};color:${sc.palette.ink};font-family:${sc.spec.fontDisplay};font-size:${Math.round(18 * u)}px;font-weight:800;white-space:nowrap;box-shadow:${pillSh};">${escapeHtml(label)}</div>`;
    const dotHtml = `<div style="position:relative;width:${dotSz}px;height:${dotSz}px;flex-shrink:0;"><span style="position:absolute;left:50%;top:50%;width:${ringSz}px;height:${ringSz}px;border-radius:50%;background:${alphaColor(col, 0.26)};border:1.5px solid ${alphaColor(col, 0.72)};transform:translate(-50%,-50%);"></span><span style="position:relative;display:block;width:${dotSz}px;height:${dotSz}px;border-radius:50%;background:${col};border:2px solid #FFFFFF;"></span></div>`;
    const stemHtml = `<span style="width:${Math.round(18 * u)}px;height:2px;background:${col};flex-shrink:0;"></span>`;
    const anchorX = flipLeft ? `calc(-100% + ${Math.round(dotSz * 0.5)}px)` : `${Math.round(-dotSz * 0.5)}px`;
    return `<div style="position:absolute;left:${cx.toFixed(1)}%;top:${cy.toFixed(1)}%;z-index:6;pointer-events:none;transform:translate(${anchorX},-50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${clamp(p, 0, 1.15).toFixed(3)}) rotate(${wig.toFixed(1)}deg);opacity:${clamp(p * 1.45, 0, 1).toFixed(3)};display:inline-flex;align-items:center;">${flipLeft ? `${pillHtml}${stemHtml}${dotHtml}` : `${dotHtml}${stemHtml}${pillHtml}`}</div>`;
  }).join('');
}

export function renderDeviceMockup(ctx = {}) {
  const c = prep(ctx, (t) => t.accent2 || t.accent);
  const { props, lt, duration, theme, beat, assets, isPortrait, safe, u, sc, layout, effAccent, rad, br, codeBg } = c;

  const badge = props.badge !== undefined ? props.badge : 'LIVE PREVIEW';
  const title = props.title || '';
  const sub = props.subtitle ?? props.sub ?? '';
  const device = normalizeDeviceType(props.device);
  const url = String(props.url || 'https://codepop.dev/studio');
  const imageUrl = resolveAsset(props.image || props.src || props.media || '', assets);
  const headline = String(props.headline || props.screenTitle || 'Ship Motion Graphics in 1 Command');
  const lines = Array.isArray(props.lines) && props.lines.length > 0
    ? props.lines.map((l) => String(l ?? ''))
    : ['Zero npm dependencies · pure ESM render pipeline', '5 orthogonal styles × 9:16 / 16:9 / 1:1', 'Deterministic 60fps HTML & SVG timeline'];
  const callouts = Array.isArray(props.callouts) ? props.callouts : [];
  const scrollPreview = Boolean(props.scrollPreview);
  const isSplit = !isPortrait && (layout === 'split-left' || layout === 'split-right' || layout === 'editorial');
  const hasTopText = Boolean(badge || title || sub);
  const availH = Math.max(280 * u, safe.height - (!isSplit && hasTopText ? Math.round((isPortrait ? 205 : 175) * u) : 0));
  const availW = isSplit ? Math.round(safe.width * 0.56) : isPortrait ? safe.width : Math.round(safe.width * 0.88);

  const enterP = spring(lt, { stiffness: 215, damping: 18, delay: 0.04 });
  const frameTx = `transform:translate3d(0,${(lerp(28 * u, 0, enterP) + floatWave(lt, 4.5 * u, 0.78, 0.3)).toFixed(1)}px,0) scale(${lerp(0.9, 1, enterP).toFixed(3)});opacity:${clamp(0.18 + enterP * 0.82, 0, 1).toFixed(3)};`;
  const winBox = winBoxStyle(sc, theme, effAccent, u);
  const rig = evalCameraRig({ keyframes: props.cameraKeyframes, callouts, cursor: props.cursor, cameraZoom: props.cameraZoom, lt, duration, u, accent: effAccent, styleConfig: sc });
  const screenInner = renderScreenViewport({ imageUrl, crop: String(props.crop || 'full').toLowerCase(), fit: String(props.fit || '').toLowerCase(), scrollPreview, headline, lines, lt, duration, beat, theme, sc, effAccent, codeBg, rad, br, u, device, rig });
  const calloutsOverlay = renderFloatingCallouts(callouts, lt, beat, theme, sc, effAccent, br, u);

  let deviceHtml = '';
  if (device === 'phone') {
    const devH = Math.round(clamp(availH * 0.94, 320 * u, isPortrait ? 860 * u : 680 * u));
    const devW = Math.round(clamp(devH * 0.58, 290 * u, Math.min(availW * 0.92, isPortrait ? 580 * u : 430 * u)));
    const outerR = Math.round((sc.style === 'neo-brutal' ? 28 : sc.style === 'retro-crt' ? 18 : 44) * u);
    const pad = Math.round(11 * u);
    const bdr = sc.style === 'neo-brutal' ? `${Math.max(3, Math.round(3.5 * u))}px solid ${sc.palette.border}` : `${Math.max(2, Math.round(2.5 * u))}px solid ${alphaColor(effAccent, sc.style === 'retro-crt' ? 0.72 : 0.45)}`;
    deviceHtml = `<div style="position:relative;width:${devW}px;height:${devH}px;flex-shrink:0;border-radius:${outerR}px;padding:${pad}px;background:${sc.style === 'neo-brutal' ? sc.palette.surfaceStrong : '#121723'};border:${bdr};box-shadow:${winBox.shadow};${frameTx}display:flex;flex-direction:column;"><span style="position:absolute;left:${Math.round(-5 * u)}px;top:${Math.round(devH * 0.22)}px;width:${Math.round(4 * u)}px;height:${Math.round(36 * u)}px;border-radius:3px 0 0 3px;background:${alphaColor(effAccent, 0.75)};"></span><span style="position:absolute;right:${Math.round(-5 * u)}px;top:${Math.round(devH * 0.28)}px;width:${Math.round(4 * u)}px;height:${Math.round(52 * u)}px;border-radius:0 3px 3px 0;background:${alphaColor(effAccent, 0.75)};"></span><div style="position:relative;flex:1;width:100%;border-radius:${Math.max(8, outerR - pad)}px;overflow:hidden;background:${codeBg};display:flex;flex-direction:column;"><div style="height:${Math.round(34 * u)}px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;padding:0 ${Math.round(18 * u)}px;background:${codeBg};z-index:4;border-bottom:1px solid rgba(255,255,255,0.06);"><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(13 * u)}px;font-weight:800;color:#CBD5E1;">09:41</span><div style="width:${Math.round(88 * u)}px;height:${Math.round(20 * u)}px;border-radius:999px;background:#05070B;border:1px solid rgba(255,255,255,0.12);display:flex;align-items:center;justify-content:space-between;padding:0 ${Math.round(10 * u)}px;"><span style="width:${Math.round(28 * u)}px;height:${Math.round(4 * u)}px;border-radius:999px;background:rgba(255,255,255,0.22);"></span><span style="width:${Math.round(7 * u)}px;height:${Math.round(7 * u)}px;border-radius:50%;background:${effAccent};"></span></div><span style="font-family:${sc.spec.fontMono};font-size:${Math.round(12 * u)}px;font-weight:800;color:${effAccent};">5G</span></div><div style="position:relative;flex:1;min-height:0;overflow:hidden;">${screenInner}</div><div style="height:${Math.round(18 * u)}px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:${codeBg};border-top:1px solid rgba(255,255,255,0.06);"><span style="width:${Math.round(84 * u)}px;height:${Math.round(4 * u)}px;border-radius:999px;background:rgba(255,255,255,0.35);"></span></div></div><div style="position:absolute;left:${pad}px;right:${pad}px;top:${pad + Math.round(34 * u)}px;bottom:${pad + Math.round(18 * u)}px;pointer-events:none;z-index:6;">${calloutsOverlay}</div></div>`;
  } else if (device === 'desktop') {
    const maxScreenH = Math.max(230 * u, availH - Math.round(62 * u));
    const devW = Math.round(clamp(Math.min(availW, maxScreenH * 1.68), 340 * u, availW));
    const screenH = Math.round(clamp(devW * (isPortrait ? 0.72 : 0.6), 240 * u, maxScreenH));
    const bezelR = rad(22);
    const padSide = Math.round(11 * u);
    const chinH = Math.round(24 * u);
    const standCol = sc.style === 'neo-brutal' ? sc.palette.border : '#1E293B';
    const baseSh = sc.style === 'neo-brutal' ? `${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor}` : `0 ${Math.round(10 * u)}px ${Math.round(24 * u)}px ${theme.shadow}`;
    deviceHtml = `<div style="display:flex;flex-direction:column;align-items:center;width:${devW}px;flex-shrink:0;${frameTx}"><div style="position:relative;width:100%;height:${screenH}px;border-radius:${bezelR}px;padding:${padSide}px ${padSide}px ${chinH}px;background:#0F172A;border:${winBox.border};box-shadow:${winBox.shadow};display:flex;flex-direction:column;"><span style="position:absolute;top:${Math.round(3 * u)}px;left:50%;transform:translateX(-50%);width:${Math.round(6 * u)}px;height:${Math.round(6 * u)}px;border-radius:50%;background:${effAccent};"></span><div style="position:relative;flex:1;min-height:0;border-radius:${Math.max(4, bezelR - 8)}px;overflow:hidden;background:${codeBg};">${screenInner}</div><div style="position:absolute;left:${padSide}px;right:${padSide}px;top:${padSide}px;bottom:${chinH}px;pointer-events:none;z-index:6;">${calloutsOverlay}</div><span style="position:absolute;bottom:${Math.round(7 * u)}px;left:50%;transform:translateX(-50%);width:${Math.round(36 * u)}px;height:${Math.round(5 * u)}px;border-radius:999px;background:rgba(255,255,255,0.22);"></span></div><div style="width:${Math.round(clamp(devW * 0.14, 68 * u, 130 * u))}px;height:${Math.round(30 * u)}px;background:linear-gradient(180deg,${standCol},${alphaColor(standCol, 0.72)});border-left:1px solid ${alphaColor(effAccent, 0.3)};border-right:1px solid ${alphaColor(effAccent, 0.3)};"></div><div style="width:${Math.round(clamp(devW * 0.36, 160 * u, 340 * u))}px;height:${Math.round(12 * u)}px;border-radius:${Math.round(6 * u)}px;background:${standCol};border:1px solid ${alphaColor(effAccent, 0.45)};box-shadow:${baseSh};"></div></div>`;
  } else {
    const devW = Math.round(clamp(availW, 340 * u, availW));
    const devH = Math.round(clamp(Math.min(availH * 0.94, isPortrait ? 780 * u : devW * 0.65), 290 * u, availH));
    const lockSvg = `<svg width="${Math.round(13 * u)}" height="${Math.round(13 * u)}" viewBox="0 0 24 24" style="color:${effAccent};flex-shrink:0;"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 11V7a4 4 0 018 0v4" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>`;
    const urlBar = `<div style="flex:1;min-width:0;height:${Math.round(30 * u)}px;border-radius:${br(10)}px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.12);padding:0 ${Math.round(12 * u)}px;display:flex;align-items:center;gap:${Math.round(8 * u)}px;">${lockSvg}<span style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:#E2E8F0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(url)}</span></div>`;
    const chrome = renderWindowChrome({
      titleHtml: urlBar,
      rightHtml: `<span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:800;color:${effAccent};flex-shrink:0;">HTTPS</span>`,
      styleConfig: sc, theme, u, accent: effAccent, lt, styleAttr: 'width:100%;height:100%;', innerHtml: screenInner,
    });
    deviceHtml = `<div style="position:relative;width:${devW}px;height:${devH}px;flex-shrink:0;${frameTx}">${chrome}<div style="position:absolute;left:0;right:0;top:${Math.round(58 * u)}px;bottom:0;pointer-events:none;z-index:6;">${calloutsOverlay}</div></div>`;
  }

  if (isSplit) {
    const infoHeader = renderTopHeader({ badge, title: title || (imageUrl ? headline : `${device.toUpperCase()} Showcase`), sub: sub || (title && imageUrl ? headline : ''), lt, beat, theme, safe, accent: effAccent, align: 'left', styleConfig: sc, textMotion: props.textMotion });
    const summaryItems = callouts.length > 0
      ? callouts.slice(0, 4).map((x, i) => ({ tag: `0${i + 1}`, text: typeof x === 'object' ? x.label || x.text || x.title : String(x) }))
      : lines.slice(0, 3).map((l, i) => ({ tag: `0${i + 1}`, text: l }));
    const listHtml = summaryItems.map((item, idx) => {
      const ip = spring(lt, { stiffness: 250, damping: 20, delay: 0.14 + idx * 0.08 });
      return `<div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(9 * u)}px ${Math.round(12 * u)}px;border-radius:${rad(12)}px;background:${sc.palette.surfaceAlt};border:1px solid ${sc.palette.border};opacity:${clamp(ip * 1.4, 0, 1).toFixed(3)};transform:translate3d(${lerp(16 * u, 0, ip).toFixed(1)}px,0,0);">${renderStyleTag({ text: item.tag, styleConfig: sc, theme, u, accent: effAccent, solid: true, fontSize: 14, padX: 8, padY: 3, extraStyle: 'flex-shrink:0;' })}<span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(19 * u)}px;font-weight:700;color:${sc.palette.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.text)}</span></div>`;
    }).join('');
    const infoCard = renderCardFrame({
      styleConfig: sc, theme, safe, accent: effAccent,
      styleAttr: `flex:1;min-width:0;transform:translate3d(0,${lerp(24 * u, 0, enterP).toFixed(1)}px,0);opacity:${clamp(0.18 + enterP * 0.82, 0, 1).toFixed(3)};`,
      innerHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;">${infoHeader}<div style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:${theme.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(url)}</div><div style="display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">${listHtml}</div></div>`,
    });
    const cols = layout === 'split-left' ? `${deviceHtml}${infoCard}` : `${infoCard}${deviceHtml}`;
    return `<div class="cp-scene cp-scene-device-mockup" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:${Math.round(24 * u)}px;">${cols}</div>`;
  }

  const topHeaderHtml = hasTopText ? renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent: effAccent, styleConfig: sc, textMotion: props.textMotion }) : '';
  return `<div class="cp-scene cp-scene-device-mockup" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(14 * u)}px;">${topHeaderHtml}${deviceHtml}</div>`;
}
