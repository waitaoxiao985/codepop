// Developer & product showcase scene renderers for CodePop
// Zero dependencies, 100% deterministic pure functions of time (lt/duration/beat)
// Offline-first, style-aware, multi-aspect (9:16, 16:9, 1:1) & layout-aware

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
  alphaColor,
  renderIcon,
  renderTopHeader,
  renderCardFrame,
  SVG_ICONS,
} from './scene-kit.mjs';

const VALID_LAYOUTS = new Set(['center', 'split-left', 'split-right', 'editorial']);

function normalizeLayout(raw) {
  if (typeof raw !== 'string') return 'center';
  const clean = raw.trim().toLowerCase();
  return VALID_LAYOUTS.has(clean) ? clean : 'center';
}

function normalizeSceneCtx(ctx = {}) {
  const scene = ctx && typeof ctx.scene === 'object' && ctx.scene ? ctx.scene : {};
  const props = scene.props && typeof scene.props === 'object' ? scene.props : {};
  const width = Number.isFinite(Number(ctx.width)) && Number(ctx.width) > 0 ? Number(ctx.width) : 1080;
  const height = Number.isFinite(Number(ctx.height)) && Number(ctx.height) > 0 ? Number(ctx.height) : 1920;
  const rawDur = Number(ctx.duration ?? scene.duration);
  const duration = Number.isFinite(rawDur) && rawDur > 0 ? Math.max(0.2, rawDur) : 3;
  const rawLt = Number(ctx.lt);
  const lt = clamp(Number.isFinite(rawLt) ? rawLt : 0, 0, duration);
  const rawProg = Number(ctx.progress);
  const progress = Number.isFinite(rawProg) ? clamp(rawProg, 0, 1) : clamp(lt / duration, 0, 1);
  const rawBeat = Number(ctx.beat);
  const beat = clamp(Number.isFinite(rawBeat) ? rawBeat : 0, 0, 1);
  const theme = getTheme(ctx.theme);
  const safe = ctx.safe || getSafeFrame(width, height);
  const u = Number.isFinite(Number(safe.u)) && Number(safe.u) > 0 ? Number(safe.u) : 1;
  const isPortrait = ctx.isPortrait !== undefined ? Boolean(ctx.isPortrait) : Boolean(safe.isPortrait);
  const styleConfig = resolveStyleConfig(ctx.styleConfig ?? scene.style, theme);
  const layout = normalizeLayout(ctx.layout ?? scene.layout);
  const assets = ctx.assets && typeof ctx.assets === 'object' ? ctx.assets : {};
  const aspect = ctx.aspect || (safe.isPortrait ? '9:16' : safe.isSquare ? '1:1' : '16:9');

  return {
    scene,
    props,
    lt,
    duration,
    progress,
    width,
    height,
    aspect,
    theme,
    beat,
    assets,
    isPortrait,
    safe,
    u,
    styleConfig,
    layout,
  };
}

function getStyleDecor(sc, theme, accent, u) {
  const style = sc.style;
  const isNeo = style === 'neo-brutal';
  const isSwiss = style === 'swiss-editorial';
  const isCrt = style === 'retro-crt';
  const isAurora = style === 'keynote-aurora';
  const isNeon = style === 'kinetic-neon';
  const effAccent = isCrt && !theme.isLight ? accent || theme.accent2 || theme.accent : accent || theme.accent;
  const radius = Math.round(sc.spec.radius * u);
  const badgeRadius = Math.round(Math.min(sc.spec.badgeRadius, 999) * u);
  const borderW = Math.max(1, Number((sc.spec.borderWidth * u).toFixed(2)));
  const hardOff = Math.round((sc.spec.hardShadowOffset || 0) * u);

  let codeBorder = `${borderW}px solid ${alphaColor(effAccent, 0.52)}`;
  let codeShadow = `0 ${Math.round(24 * u)}px ${Math.round(58 * u)}px ${theme.shadow}, 0 0 ${Math.round(30 * u)}px ${alphaColor(effAccent, 0.22)}`;
  let codeHeaderBg = 'rgba(255,255,255,0.045)';

  if (isNeo) {
    codeBorder = `${Math.max(2, Math.round(3 * u))}px solid ${sc.palette.border}`;
    codeShadow = `${hardOff}px ${hardOff}px 0 ${sc.palette.shadowColor}`;
    codeHeaderBg = alphaColor(effAccent, 0.2);
  } else if (isSwiss) {
    codeBorder = `${Math.max(1, Math.round(1.5 * u))}px solid ${theme.isLight ? 'rgba(17,24,39,0.22)' : sc.palette.borderStrong}`;
    codeShadow = 'none';
    codeHeaderBg = 'rgba(255,255,255,0.03)';
  } else if (isCrt) {
    codeBorder = `${Math.max(1.5, Math.round(2 * u))}px solid ${alphaColor(effAccent, 0.72)}`;
    codeShadow = `0 0 ${Math.round(26 * u)}px ${alphaColor(effAccent, 0.24)}, inset 0 0 ${Math.round(18 * u)}px ${alphaColor(effAccent, 0.08)}`;
    codeHeaderBg = alphaColor(effAccent, 0.11);
  } else if (isAurora) {
    codeBorder = `1px solid ${theme.isLight ? 'rgba(17,24,39,0.18)' : 'rgba(255,255,255,0.2)'}`;
    codeShadow = `0 ${Math.round(24 * u)}px ${Math.round(56 * u)}px ${sc.palette.shadowColor}`;
    codeHeaderBg = 'rgba(255,255,255,0.055)';
  }

  return {
    style,
    isNeo,
    isSwiss,
    isCrt,
    isAurora,
    isNeon,
    effAccent,
    radius,
    badgeRadius,
    borderW,
    hardOff,
    codeBorder,
    codeShadow,
    codeHeaderBg,
    codeBg: sc.palette.codeBg || theme.codeBg || '#0F172A',
    codeFg: isCrt ? '#E6FFF6' : '#E2E8F0',
    codeMuted: '#94A3B8',
  };
}

function highlightCodeLine(rawLine, theme, sc) {
  const line = String(rawLine ?? '');
  if (!line) return '&nbsp;';

  const isCrt = sc?.style === 'retro-crt';
  const isSwiss = sc?.style === 'swiss-editorial';
  const kwCol = isCrt ? theme.accent2 || theme.accent : theme.accent;
  const strCol = isCrt ? theme.success : theme.accent2;
  const numCol = isSwiss ? '#93C5FD' : '#C084FC';
  const fnCol = isCrt ? '#7DD3FC' : '#60A5FA';
  const comCol = '#8B9AB5';

  const tokenRe =
    /(\/\/.*$|(?<=^|\s)#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(import|export|from|const|let|var|async|await|function|return|if|else|for|while|class|new|try|catch|throw|default|def|fn|pub|struct|impl|use|type|interface|match|case|switch|break|continue|true|false|null|npx|node)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)(?=\s*\()/gm;

  let out = '';
  let lastIdx = 0;
  for (const m of line.matchAll(tokenRe)) {
    const idx = m.index ?? 0;
    if (idx > lastIdx) {
      out += escapeHtml(line.slice(lastIdx, idx));
    }
    const full = m[0];
    if (m[1]) {
      out += `<span style="color:${comCol};font-style:italic;">${escapeHtml(full)}</span>`;
    } else if (m[2]) {
      out += `<span style="color:${strCol};">${escapeHtml(full)}</span>`;
    } else if (m[3]) {
      out += `<span style="color:${kwCol};font-weight:800;">${escapeHtml(full)}</span>`;
    } else if (m[4]) {
      out += `<span style="color:${numCol};font-weight:700;">${escapeHtml(full)}</span>`;
    } else if (m[5]) {
      out += `<span style="color:${fnCol};">${escapeHtml(full)}</span>`;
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

function renderWindowDots(decor, u) {
  const dotSz = Math.round(12 * u);
  if (decor.isCrt) {
    return `
      <span style="padding:${Math.round(3 * u)}px ${Math.round(8 * u)}px;border-radius:3px;border:1px solid ${alphaColor(decor.effAccent, 0.7)};color:${decor.effAccent};font-size:${Math.round(14 * u)}px;font-weight:800;letter-spacing:0.06em;">TTY</span>
    `;
  }
  if (decor.isSwiss) {
    const ring = `width:${dotSz}px;height:${dotSz}px;border-radius:50%;border:1.5px solid rgba(255,255,255,0.42);`;
    return `<span style="${ring}"></span><span style="${ring}"></span><span style="${ring}"></span>`;
  }
  const r = decor.isNeo ? '2px' : '50%';
  const b = decor.isNeo ? 'border:1.5px solid #0B0D14;' : '';
  return `
    <span style="width:${dotSz}px;height:${dotSz}px;border-radius:${r};background:#FF5F56;${b}"></span>
    <span style="width:${dotSz}px;height:${dotSz}px;border-radius:${r};background:#FFBD2E;${b}"></span>
    <span style="width:${dotSz}px;height:${dotSz}px;border-radius:${r};background:#27C93F;${b}"></span>
  `;
}

function renderScanlineLayer(decor) {
  if (!decor.isCrt) return '';
  return '<div style="position:absolute;inset:0;background:repeating-linear-gradient(0deg, transparent 0px, transparent 3px, rgba(0,0,0,0.14) 3px, rgba(0,0,0,0.14) 4px);pointer-events:none;z-index:4;"></div>';
}

function renderCodeWindowShell({
  decor,
  sc,
  u,
  filename,
  lang,
  rightHtml = '',
  bodyHtml = '',
  extraStyle = '',
  headerHeight = 46,
}) {
  const padH = Math.round(18 * u);
  const hPx = Math.round(headerHeight * u);
  return `
    <div style="position:relative;border-radius:${decor.radius}px;background:${decor.codeBg};border:${decor.codeBorder};box-shadow:${decor.codeShadow};overflow:hidden;display:flex;flex-direction:column;${extraStyle}">
      ${renderScanlineLayer(decor)}
      <div style="position:relative;z-index:2;height:${hPx}px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;padding:0 ${padH}px;background:${decor.codeHeaderBg};border-bottom:1px solid ${decor.isCrt ? alphaColor(decor.effAccent, 0.36) : 'rgba(255,255,255,0.1)'};font-family:${sc.spec.fontMono};">
        <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;">
          ${renderWindowDots(decor, u)}
          <span style="margin-left:${Math.round(6 * u)}px;padding:${Math.round(3 * u)}px ${Math.round(10 * u)}px;border-radius:${Math.round(Math.min(8, decor.badgeRadius) * u)}px;background:rgba(255,255,255,0.08);font-size:${Math.round(16 * u)}px;font-weight:700;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(filename || 'snippet.mjs')}</span>
        </div>
        <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;flex-shrink:0;">
          ${rightHtml}
          ${
            lang
              ? `<span style="padding:${Math.round(3 * u)}px ${Math.round(9 * u)}px;border-radius:${Math.round(Math.min(6, decor.badgeRadius) * u)}px;background:${alphaColor(decor.effAccent, 0.2)};color:${decor.effAccent};font-size:${Math.round(15 * u)}px;font-weight:800;">${escapeHtml(lang)}</span>`
              : ''
          }
        </div>
      </div>
      <div style="position:relative;z-index:2;flex:1;min-height:0;overflow:hidden;">
        ${bodyHtml}
      </div>
    </div>
  `;
}

function renderSplitHeaderOrBadge({ badge, title, sub, lt, beat, theme, safe, accent, align, sc }) {
  if (!badge && !title && !sub) return '';
  return renderTopHeader({
    badge,
    title,
    sub,
    lt,
    beat,
    theme,
    safe,
    accent,
    align,
    styleConfig: sc,
  });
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

  const preliminary = source.slice(0, 12).map((raw, idx) => {
    const obj = raw && typeof raw === 'object' ? raw : { path: String(raw ?? `item-${idx + 1}`) };
    const pathStr = String(obj.path || obj.name || obj.label || `item-${idx + 1}`).trim() || `item-${idx + 1}`;
    const kind =
      String(obj.kind || '').toLowerCase() === 'dir' ||
      (!obj.kind && pathStr.endsWith('/'))
        ? 'dir'
        : 'file';
    if (kind === 'dir') {
      knownDirs.add(pathStr.replace(/\/+$/, ''));
    }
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

  return preliminary.map((item) => {
    const cleanNoTrail = item.path.replace(/\/+$/, '');
    const parts = cleanNoTrail.split('/').filter(Boolean);
    let ancestorDepth = 0;
    let hasDirectParentDir = false;
    for (let i = 1; i < parts.length; i += 1) {
      const prefix = parts.slice(0, i).join('/');
      if (knownDirs.has(prefix)) {
        ancestorDepth += 1;
        if (i === parts.length - 1) hasDirectParentDir = true;
      }
    }
    const depth = item.explicitDepth !== null ? item.explicitDepth : clamp(ancestorDepth, 0, 5);
    let displayLabel = item.explicitLabel ? String(item.explicitLabel) : item.path;
    if (!item.explicitLabel && parts.length > 1 && (hasDirectParentDir || item.explicitDepth !== null)) {
      const leaf = parts[parts.length - 1];
      displayLabel = item.kind === 'dir' ? `${leaf}/` : leaf;
    }
    return {
      path: item.path,
      displayLabel,
      kind: item.kind,
      depth,
      desc: item.desc,
      tag: item.tag,
      highlight: item.highlight,
    };
  });
}

function resolveTourCursor(items, explicitActiveIndex, lt, duration) {
  const count = items.length;
  if (count === 0) return { cursorFloat: 0, activeIdx: 0, stops: [0], stepPop: 1 };

  const highlighted = [];
  for (let i = 0; i < count; i += 1) {
    if (items[i].highlight) highlighted.push(i);
  }
  const hasExplicit =
    explicitActiveIndex !== undefined &&
    explicitActiveIndex !== null &&
    Number.isFinite(Number(explicitActiveIndex));
  const expIdx = hasExplicit ? clamp(Math.round(Number(explicitActiveIndex)), 0, count - 1) : -1;

  let stops = [];
  if (highlighted.length > 1) {
    stops = highlighted;
  } else if (highlighted.length === 1) {
    const target = highlighted[0];
    stops = target > 0 ? [0, target] : [0];
  } else if (expIdx >= 0) {
    stops = expIdx > 1 ? [0, Math.floor(expIdx / 2), expIdx] : expIdx === 1 ? [0, 1] : [0];
  } else {
    const annotated = [];
    for (let i = 0; i < count; i += 1) {
      if (items[i].desc || items[i].tag) annotated.push(i);
    }
    stops = (annotated.length > 0 ? annotated : items.map((_, i) => i)).slice(0, 4);
  }

  if (stops.length <= 1) {
    const idx = stops[0] ?? 0;
    return { cursorFloat: idx, activeIdx: idx, stops, stepPop: spring(lt, { stiffness: 260, damping: 20, delay: 0.08 }) };
  }

  const tourStart = Math.min(0.24, duration * 0.1);
  const tourEnd = Math.max(tourStart + 0.35, duration * 0.86);
  const segDur = (tourEnd - tourStart) / stops.length;

  if (lt <= tourStart) {
    return {
      cursorFloat: stops[0],
      activeIdx: stops[0],
      stops,
      stepPop: spring(lt, { stiffness: 260, damping: 20, delay: 0.05 }),
    };
  }
  if (lt >= tourEnd) {
    const lastIdx = stops[stops.length - 1];
    return {
      cursorFloat: lastIdx,
      activeIdx: lastIdx,
      stops,
      stepPop: spring(lt - (tourEnd - segDur), { stiffness: 260, damping: 20 }),
    };
  }

  const rawSeg = (lt - tourStart) / segDur;
  const segIdx = clamp(Math.floor(rawSeg), 0, stops.length - 1);
  const localFrac = rawSeg - segIdx;
  const moveFrac = segIdx === 0 ? 1 : clamp(localFrac / 0.36, 0, 1);
  const prevStop = segIdx === 0 ? stops[0] : stops[segIdx - 1];
  const currStop = stops[segIdx];
  const cursorFloat = lerp(prevStop, currStop, easeInOutCubic(moveFrac));
  const segElapsed = lt - (tourStart + segIdx * segDur);
  const stepPop = spring(segElapsed, { stiffness: 280, damping: 20 });

  return { cursorFloat, activeIdx: currStop, stops, stepPop };
}

export function renderFileTreeTour(ctx = {}) {
  const { props, lt, duration, theme, beat, isPortrait, safe, u, styleConfig: sc, layout } =
    normalizeSceneCtx(ctx);

  const badge = props.badge !== undefined ? props.badge : 'REPO TOUR';
  const title = props.title || props.headline || 'Repository Explorer';
  const sub = props.subtitle ?? props.sub ?? '';
  const rootName = String(props.rootName || props.root || 'workspace/').trim() || 'workspace/';
  const accent = props.accent || theme.accent;
  const decor = getStyleDecor(sc, theme, accent, u);

  const items = normalizeTreeItems(props.items || props.entries || props.files);
  const { cursorFloat, activeIdx, stops, stepPop } = resolveTourCursor(
    items,
    props.activeIndex,
    lt,
    duration
  );
  const activeItem = items[activeIdx] || items[0];

  const rawPreview = props.codePreview && typeof props.codePreview === 'object' ? props.codePreview : null;
  const previewLines = rawPreview
    ? Array.isArray(rawPreview.lines)
      ? rawPreview.lines.map((l) => String(l ?? ''))
      : typeof rawPreview.code === 'string'
        ? rawPreview.code.split(/\r?\n/)
        : []
    : [];
  const hasCodePreview = Boolean(rawPreview && previewLines.length > 0);

  const headerAlign = layout === 'editorial' ? 'left' : undefined;
  const headerHtml = renderSplitHeaderOrBadge({
    badge,
    title,
    sub,
    lt,
    beat,
    theme,
    safe,
    accent: decor.effAccent,
    align: headerAlign,
    sc,
  });

  const hasHeader = Boolean(badge || title || sub);
  const estHeaderH = hasHeader ? Math.round((isPortrait ? 205 : 192) * u) : 0;
  const bodyAvailH = Math.max(250 * u, safe.height - estHeaderH);
  const treePanelBudgetH = isPortrait
    ? Math.round(bodyAvailH * (hasCodePreview ? 0.42 : 0.54))
    : Math.round(bodyAvailH * 0.88);

  const treeHeaderH = Math.round(48 * u);
  const treePadV = Math.round(14 * u);
  const rowGap = Math.round(4 * u);
  const rowBudget = Math.max(120 * u, treePanelBudgetH - treeHeaderH - treePadV * 2);
  const rowH = Math.round(
    clamp((rowBudget - Math.max(0, items.length - 1) * rowGap) / Math.max(items.length, 1), 30 * u, 50 * u)
  );
  const rowPitch = rowH + rowGap;
  const treeFont = Math.round(clamp(rowH * 0.44, 15 * u, 21 * u));
  const indentStep = Math.round(22 * u);

  const enterP = spring(lt, { stiffness: 230, damping: 19, delay: 0.03 });
  const containerY = lerp(26 * u, 0, enterP);
  const containerOpacity = clamp(0.15 + enterP * 0.85, 0, 1);

  const cursorTopPx = cursorFloat * rowPitch;
  const cursorBg = decor.isNeo
    ? alphaColor(decor.effAccent, theme.isLight ? 0.22 : 0.28)
    : decor.isSwiss
      ? alphaColor(decor.effAccent, theme.isLight ? 0.1 : 0.16)
      : decor.isCrt
        ? alphaColor(decor.effAccent, 0.2)
        : alphaColor(decor.effAccent, theme.isLight ? 0.14 : 0.22);
  const cursorBorder = decor.isNeo
    ? `2px solid ${sc.palette.border}`
    : decor.isSwiss
      ? `1px solid ${alphaColor(decor.effAccent, 0.5)}`
      : `1.5px solid ${alphaColor(decor.effAccent, 0.78)}`;
  const cursorGlow = decor.isNeon || decor.isCrt ? `box-shadow:0 0 ${Math.round(18 * u)}px ${alphaColor(decor.effAccent, 0.28)};` : '';

  const cursorBarHtml = `
    <div style="position:absolute;left:0;right:0;top:${cursorTopPx.toFixed(1)}px;height:${rowH}px;border-radius:${Math.round(Math.min(10, decor.radius) * u)}px;background:${cursorBg};border:${cursorBorder};${cursorGlow}pointer-events:none;z-index:1;">
      <span style="position:absolute;left:0;top:${Math.round(6 * u)}px;bottom:${Math.round(6 * u)}px;width:${Math.round(4 * u)}px;border-radius:999px;background:${decor.effAccent};"></span>
    </div>
  `;

  const rowsHtml = items
    .map((item, idx) => {
      const delay = 0.04 + idx * 0.055;
      const rowP = spring(lt, { stiffness: 270, damping: 20, delay });
      const rowOpacity = clamp(rowP * 1.45, 0, 1);
      const slideX = lerp(-18 * u, 0, rowP);
      const isActive = idx === activeIdx;
      const isDir = item.kind === 'dir';
      const chevAngle = isDir
        ? lerp(0, 90, easeOutCubic(remap(lt, delay, delay + 0.22)))
        : 0;
      const iconCol = isActive
        ? decor.effAccent
        : isDir
          ? theme.accent2
          : theme.muted;
      const textCol = isActive
        ? theme.isLight
          ? '#0F172A'
          : '#FFFFFF'
        : isDir
          ? sc.palette.ink
          : theme.muted;

      let guidesHtml = '';
      for (let d = 0; d < item.depth; d += 1) {
        const gx = Math.round(d * indentStep + 10 * u);
        const guideScale = clamp(rowP * 1.2, 0, 1);
        guidesHtml += `<span style="position:absolute;left:${gx}px;top:0;bottom:0;width:1px;background:${sc.palette.ruleColor};transform-origin:top center;transform:scaleY(${guideScale.toFixed(3)});"></span>`;
        if (d === item.depth - 1) {
          guidesHtml += `<span style="position:absolute;left:${gx}px;top:50%;width:${Math.round(10 * u)}px;height:1px;background:${sc.palette.ruleColor};"></span>`;
        }
      }

      const indentLeft = Math.round(item.depth * indentStep + 10 * u);
      const iconSvg = isDir ? SVG_ICONS.folder : SVG_ICONS.file;
      const iconSz = Math.round(treeFont * 1.05);

      return `
        <div style="position:relative;z-index:2;height:${rowH}px;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;padding-left:${indentLeft}px;padding-right:${Math.round(12 * u)}px;transform:translate3d(${slideX.toFixed(1)}px,0,0);opacity:${rowOpacity.toFixed(3)};overflow:hidden;">
          ${guidesHtml}
          <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;flex:1;">
            ${
              isDir
                ? `<svg width="${Math.round(12 * u)}" height="${Math.round(12 * u)}" viewBox="0 0 12 12" style="flex-shrink:0;color:${theme.muted};transform:rotate(${chevAngle.toFixed(1)}deg);"><path d="M4 2.5L8.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
                : `<span style="width:${Math.round(12 * u)}px;flex-shrink:0;"></span>`
            }
            <svg width="${iconSz}" height="${iconSz}" viewBox="0 0 24 24" style="flex-shrink:0;color:${iconCol};">${iconSvg}</svg>
            <span style="font-family:${sc.spec.fontMono};font-size:${treeFont}px;font-weight:${isActive || isDir ? 800 : 600};color:${textCol};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.displayLabel)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:${Math.round(6 * u)}px;flex-shrink:0;">
            ${
              item.tag
                ? `<span style="padding:${Math.round(2 * u)}px ${Math.round(8 * u)}px;border-radius:${Math.round(Math.min(8, decor.badgeRadius) * u)}px;background:${isActive ? decor.effAccent : sc.palette.badgeBg};color:${isActive ? sc.palette.onAccent : sc.palette.badgeText};border:1px solid ${isActive ? decor.effAccent : sc.palette.badgeBorder};font-family:${sc.spec.fontMono};font-size:${Math.round(Math.max(12, treeFont * 0.72))}px;font-weight:800;">${escapeHtml(item.tag)}</span>`
                : ''
            }
            ${
              item.highlight
                ? `<span style="width:${Math.round(8 * u)}px;height:${Math.round(8 * u)}px;border-radius:50%;background:${isActive ? decor.effAccent : theme.accent2};"></span>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  const treeCardInner = `
    <div style="display:flex;flex-direction:column;height:100%;min-height:0;">
      <div style="height:${treeHeaderH}px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;padding:0 ${Math.round(20 * u)}px;border-bottom:1px solid ${sc.palette.ruleColor};background:${sc.palette.surfaceAlt};border-radius:${Math.round(sc.spec.radius * u)}px ${Math.round(sc.spec.radius * u)}px 0 0;">
        <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;">
          <svg width="${Math.round(18 * u)}" height="${Math.round(18 * u)}" viewBox="0 0 24 24" style="color:${decor.effAccent};flex-shrink:0;">${SVG_ICONS.folder}</svg>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:800;color:${sc.palette.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(rootName)}</span>
        </div>
        <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:${theme.muted};">${items.length} ITEMS</span>
      </div>
      <div style="position:relative;display:flex;flex-direction:column;gap:${rowGap}px;margin:${treePadV}px ${Math.round(18 * u)}px ${Math.round(16 * u)}px;">
        ${cursorBarHtml}
        ${rowsHtml}
      </div>
    </div>
  `;

  const treePanel = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: decor.effAccent,
    padding: 0,
    innerHtml: treeCardInner,
    styleAttr: `flex:${isPortrait ? '0 0 auto' : '1.05'};min-width:0;overflow:hidden;transform:translate3d(0,${containerY.toFixed(1)}px,0);opacity:${containerOpacity.toFixed(3)};`,
  });

  // Inspector + optional codePreview panel
  const activeStepPos = Math.max(1, stops.indexOf(activeIdx) + 1);
  const stepBadgeLabel = `${String(activeStepPos).padStart(2, '0')}/${String(Math.max(1, stops.length)).padStart(2, '0')}`;
  const kindLabel = activeItem.kind === 'dir' ? 'DIRECTORY' : 'FILE';
  const activeDesc =
    activeItem.desc ||
    (activeItem.kind === 'dir'
      ? 'Directory grouping related modules in the workspace.'
      : 'Selected source module in the tour.');

  let codePreviewHtml = '';
  if (hasCodePreview) {
    const maxPreviewLines = isPortrait ? 6 : 8;
    const clippedLines = previewLines.slice(0, maxPreviewLines);
    const prevFont = Math.round((isPortrait ? 16 : 17) * u);
    const prevLineH = Math.round(prevFont * 1.5);
    const codeRows = clippedLines
      .map((line, li) => {
        const lineP = spring(lt, { stiffness: 260, damping: 20, delay: 0.14 + li * 0.04 });
        return `
          <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;height:${prevLineH}px;font-family:${sc.spec.fontMono};font-size:${prevFont}px;color:${decor.codeFg};opacity:${clamp(lineP * 1.4, 0, 1).toFixed(3)};overflow:hidden;">
            <span style="width:${Math.round(28 * u)}px;text-align:right;color:${decor.codeMuted};font-weight:700;flex-shrink:0;user-select:none;">${li + 1}</span>
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;">${highlightCodeLine(line, theme, sc)}</span>
          </div>
        `;
      })
      .join('');
    codePreviewHtml = renderCodeWindowShell({
      decor,
      sc,
      u,
      filename: rawPreview.filename || activeItem.path,
      lang: rawPreview.lang || '',
      headerHeight: 40,
      extraStyle: `margin-top:${Math.round(10 * u)}px;flex:1;min-height:0;`,
      bodyHtml: `<div style="padding:${Math.round(10 * u)}px ${Math.round(14 * u)}px;display:flex;flex-direction:column;">${codeRows}</div>`,
    });
  } else {
    const segs = activeItem.path.replace(/\/+$/, '').split('/').filter(Boolean);
    const crumbsHtml = segs
      .map(
        (seg, si) => `
          ${si > 0 ? `<span style="color:${theme.muted};font-weight:700;">/</span>` : ''}
          <span style="padding:${Math.round(4 * u)}px ${Math.round(10 * u)}px;border-radius:${Math.round(Math.min(8, decor.badgeRadius) * u)}px;background:${si === segs.length - 1 ? alphaColor(decor.effAccent, 0.18) : sc.palette.surfaceAlt};border:1px solid ${si === segs.length - 1 ? alphaColor(decor.effAccent, 0.6) : sc.palette.border};font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:700;color:${sc.palette.ink};">${escapeHtml(seg)}</span>
        `
      )
      .join('');

    const stopsChips = stops
      .slice(0, 5)
      .map((sIdx, si) => {
        const sItem = items[sIdx];
        const cur = sIdx === activeIdx;
        return `
          <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;padding:${Math.round(7 * u)}px ${Math.round(12 * u)}px;border-radius:${Math.round(Math.min(10, decor.radius) * u)}px;background:${cur ? alphaColor(decor.effAccent, 0.16) : sc.palette.surfaceAlt};border:1px solid ${cur ? alphaColor(decor.effAccent, 0.72) : sc.palette.border};">
            <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:900;color:${cur ? decor.effAccent : theme.muted};">${String(si + 1).padStart(2, '0')}</span>
            <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:${cur ? 800 : 600};color:${cur ? sc.palette.ink : theme.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(sItem ? sItem.path : '')}</span>
          </div>
        `;
      })
      .join('');

    codePreviewHtml = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:${Math.round(6 * u)}px;margin-top:${Math.round(6 * u)}px;">
        ${crumbsHtml}
      </div>
      <div style="display:flex;flex-direction:column;gap:${Math.round(7 * u)}px;margin-top:${Math.round(12 * u)}px;">
        ${stopsChips}
      </div>
    `;
  }

  const infoScale = lerp(0.96, 1, clamp(stepPop, 0, 1.06));
  const infoSlide = lerp(12 * u, 0, clamp(stepPop, 0, 1));
  const inspectorInner = `
    <div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;height:100%;min-height:0;transform:translate3d(0,${infoSlide.toFixed(1)}px,0) scale(${infoScale.toFixed(3)});opacity:${clamp(0.25 + stepPop * 0.75, 0, 1).toFixed(3)};">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;">
        <div style="display:inline-flex;align-items:center;gap:${Math.round(8 * u)}px;">
          <span style="padding:${Math.round(4 * u)}px ${Math.round(10 * u)}px;border-radius:${decor.badgeRadius}px;background:${decor.effAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:900;">${escapeHtml(activeItem.tag || kindLabel)}</span>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:${theme.muted};">${kindLabel}</span>
        </div>
        <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:800;color:${decor.effAccent};">${stepBadgeLabel}</span>
      </div>
      <div style="padding:${Math.round(9 * u)}px ${Math.round(13 * u)}px;border-radius:${Math.round(Math.min(10, decor.radius) * u)}px;background:${sc.palette.surfaceAlt};border-left:${Math.round(4 * u)}px solid ${decor.effAccent};font-family:${sc.spec.fontMono};font-size:${Math.round((isPortrait ? 20 : 19) * u)}px;font-weight:800;color:${sc.palette.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${escapeHtml(activeItem.path)}
      </div>
      <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPortrait ? 23 : 21) * u)}px;font-weight:600;line-height:1.38;color:${theme.muted};">
        ${escapeHtml(activeDesc)}
      </div>
      ${codePreviewHtml}
    </div>
  `;

  const inspectorPanel = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: decor.effAccent,
    innerHtml: inspectorInner,
    styleAttr: `flex:${isPortrait ? '0 0 auto' : '0.95'};min-width:0;overflow:hidden;transform:translate3d(0,${containerY.toFixed(1)}px,0);opacity:${containerOpacity.toFixed(3)};`,
  });

  const orderedCols = !isPortrait && layout === 'split-right' ? `${inspectorPanel}${treePanel}` : `${treePanel}${inspectorPanel}`;

  return `
    <div class="cp-scene cp-scene-file-tree-tour" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(14 * u)}px;">
      ${headerHtml}
      <div style="width:100%;display:flex;flex-direction:${isPortrait ? 'column' : 'row'};align-items:${isPortrait ? 'stretch' : 'stretch'};gap:${Math.round(18 * u)}px;min-height:0;">
        ${orderedCols}
      </div>
    </div>
  `;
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
  const { props, lt, duration, theme, beat, isPortrait, safe, u, styleConfig: sc, layout } =
    normalizeSceneCtx(ctx);

  const badge = props.badge !== undefined ? props.badge : 'CODE SPOTLIGHT';
  const title = props.title || props.headline || '';
  const sub = props.subtitle ?? props.sub ?? '';
  const filename = String(props.filename || props.file || 'engine.mjs');
  const lang = String(
    props.lang || (filename.includes('.') ? filename.split('.').pop().toUpperCase() : 'JS')
  );
  const accent = props.accent || theme.accent;
  const decor = getStyleDecor(sc, theme, accent, u);

  const rawLines = Array.isArray(props.lines) && props.lines.length > 0
    ? props.lines
    : typeof props.code === 'string' && props.code.trim()
      ? props.code.split(/\r?\n/)
      : FALLBACK_SPOTLIGHT_LINES;
  const lines = rawLines.map((l) => String(l ?? ''));
  const lineCount = Math.max(1, lines.length);

  const rawSpotlights = Array.isArray(props.spotlights) && props.spotlights.length > 0
    ? props.spotlights
    : [
        {
          fromLine: 1,
          toLine: Math.min(3, lineCount),
          title: 'Deterministic Evaluation',
          desc: 'Every frame computes layout purely from timeSec without side effects.',
        },
      ];

  const spotlights = rawSpotlights.map((sp, idx) => {
    const obj = sp && typeof sp === 'object' ? sp : {};
    const fRaw = Number(obj.fromLine ?? obj.from ?? 1);
    const fromLine = clamp(Number.isFinite(fRaw) ? Math.round(fRaw) : 1, 1, lineCount);
    const tRaw = Number(obj.toLine ?? obj.to ?? fromLine);
    const toLine = clamp(Number.isFinite(tRaw) ? Math.round(tRaw) : fromLine, fromLine, lineCount);
    return {
      fromLine,
      toLine,
      title: String(obj.title || obj.label || `Spotlight ${idx + 1}`),
      desc: String(obj.desc || obj.description || obj.text || ''),
    };
  });

  const K = spotlights.length;
  const slotDur = duration / K;
  const rawIdx = clamp((lt / duration) * K, 0, K - 0.0001);
  const activeIdx = clamp(Math.floor(rawIdx), 0, K - 1);
  const slotStart = activeIdx * slotDur;
  const transWin = Math.min(0.32, slotDur * 0.35);
  const transP =
    activeIdx === 0
      ? 1
      : easeInOutCubic(clamp((lt - slotStart) / Math.max(transWin, 0.04), 0, 1));
  const prevSp = spotlights[Math.max(0, activeIdx - 1)];
  const curSp = spotlights[activeIdx];
  const animFrom = lerp(prevSp.fromLine, curSp.fromLine, transP);
  const animTo = lerp(prevSp.toLine, curSp.toLine, transP);
  const calloutPop = spring(lt - slotStart, { stiffness: 270, damping: 19 });

  const headerAlign = layout === 'editorial' ? 'left' : undefined;
  const headerHtml = renderSplitHeaderOrBadge({
    badge,
    title,
    sub,
    lt,
    beat,
    theme,
    safe,
    accent: decor.effAccent,
    align: headerAlign,
    sc,
  });

  const hasHeader = Boolean(badge || title || sub);
  const estHeaderH = hasHeader ? Math.round((isPortrait ? 205 : 192) * u) : 0;
  const availBodyH = Math.max(250 * u, safe.height - estHeaderH);
  const maxCodeBodyH = isPortrait
    ? Math.round(availBodyH * 0.54)
    : Math.round(availBodyH * 0.76);

  const visibleCount = Math.min(lineCount, isPortrait ? 14 : 11);
  const maxLineLen = Math.max(18, ...lines.map((l) => l.length));
  const lineH = Math.round(clamp(maxCodeBodyH / Math.max(visibleCount, 4), 26 * u, 42 * u));
  const fontScaleLong = maxLineLen > 64 ? 0.84 : maxLineLen > 48 ? 0.92 : 1;
  const codeFontSize = Math.round(clamp(lineH * 0.5 * fontScaleLong, 13 * u, 21 * u));
  const codePadV = Math.round(12 * u);

  // Smooth scroll offset when snippet exceeds visibleCount
  const maxScrollLines = Math.max(0, lineCount - visibleCount);
  const midAnimLine = (animFrom + animTo) * 0.5 - 1;
  const scrollLines = clamp(midAnimLine - (visibleCount - 1) * 0.5, 0, maxScrollLines);
  const scrollY = -scrollLines * lineH;
  const viewportH = visibleCount * lineH + codePadV * 2;

  const focusTop = codePadV + (animFrom - 1) * lineH;
  const focusH = Math.max(lineH, (animTo - animFrom + 1) * lineH);
  const rangeTag = curSp.fromLine === curSp.toLine ? `L${curSp.fromLine}` : `L${curSp.fromLine}–${curSp.toLine}`;

  const focusBoxBg = decor.isNeo
    ? alphaColor(decor.effAccent, 0.18)
    : decor.isSwiss
      ? alphaColor(decor.effAccent, 0.12)
      : alphaColor(decor.effAccent, 0.16);
  const focusBoxBorder = decor.isNeo
    ? `${Math.round(2.5 * u)}px solid ${decor.effAccent}`
    : decor.isSwiss
      ? `1.5px solid ${alphaColor(decor.effAccent, 0.68)}`
      : `1.5px solid ${alphaColor(decor.effAccent, 0.88)}`;
  const focusBoxGlow =
    decor.isNeon || decor.isCrt
      ? `box-shadow:0 0 ${Math.round((20 + beat * 10) * u)}px ${alphaColor(decor.effAccent, 0.34)}, inset 0 0 ${Math.round(14 * u)}px ${alphaColor(decor.effAccent, 0.14)};`
      : '';

  const focusBoxHtml = `
    <div style="position:absolute;left:${Math.round(10 * u)}px;right:${Math.round(10 * u)}px;top:${focusTop.toFixed(1)}px;height:${focusH.toFixed(1)}px;border-radius:${Math.round(Math.min(10, decor.radius) * u)}px;background:${focusBoxBg};border:${focusBoxBorder};${focusBoxGlow}pointer-events:none;z-index:1;">
      <span style="position:absolute;left:0;top:${Math.round(4 * u)}px;bottom:${Math.round(4 * u)}px;width:${Math.round(4 * u)}px;border-radius:999px;background:${decor.effAccent};"></span>
      <span style="position:absolute;right:${Math.round(10 * u)}px;top:${Math.round(4 * u)}px;padding:${Math.round(1 * u)}px ${Math.round(7 * u)}px;border-radius:${Math.round(Math.min(6, decor.badgeRadius) * u)}px;background:${decor.effAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(12 * u)}px;font-weight:900;">${rangeTag}</span>
    </div>
  `;

  const linesHtml = lines
    .map((line, i) => {
      const lineNum = i + 1;
      const inPrev = lineNum >= prevSp.fromLine && lineNum <= prevSp.toLine;
      const inCur = lineNum >= curSp.fromLine && lineNum <= curSp.toLine;
      const w = lerp(inPrev ? 1 : 0, inCur ? 1 : 0, transP);
      const lineEnter = spring(lt, { stiffness: 280, damping: 22, delay: 0.03 + Math.min(i, 12) * 0.025 });
      const op = lerp(0.32, 1, w) * clamp(0.25 + lineEnter * 0.75, 0, 1);
      const numCol = w > 0.5 ? decor.effAccent : decor.codeMuted;

      return `
        <div style="position:relative;z-index:2;display:flex;align-items:center;gap:${Math.round(12 * u)}px;height:${lineH}px;padding:0 ${Math.round(18 * u)}px;font-family:${sc.spec.fontMono};font-size:${codeFontSize}px;color:${decor.codeFg};opacity:${op.toFixed(3)};overflow:hidden;">
          <span style="width:${Math.round(32 * u)}px;text-align:right;font-weight:${w > 0.5 ? 900 : 700};color:${numCol};flex-shrink:0;user-select:none;">${lineNum}</span>
          <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${highlightCodeLine(line, theme, sc)}</span>
        </div>
      `;
    })
    .join('');

  const enterP = spring(lt, { stiffness: 220, damping: 18, delay: 0.03 });
  const sheenX = ((lt * 40) % 160) - 30;
  const sheenHtml =
    decor.isNeon || decor.isAurora
      ? `<div style="position:absolute;top:-30%;left:${sheenX.toFixed(1)}%;width:22%;height:170%;background:linear-gradient(90deg, transparent, rgba(255,255,255,0.05), transparent);transform:rotate(20deg);pointer-events:none;z-index:3;"></div>`
      : '';

  const codeWindow = renderCodeWindowShell({
    decor,
    sc,
    u,
    filename,
    lang,
    rightHtml: `<span style="font-size:${Math.round(15 * u)}px;font-weight:700;color:${decor.codeMuted};">${lineCount}L</span>`,
    extraStyle: `flex:${isPortrait ? '0 0 auto' : '1.45'};min-width:0;transform:translate3d(0,${lerp(24 * u, 0, enterP).toFixed(1)}px,0);opacity:${clamp(0.18 + enterP * 0.82, 0, 1).toFixed(3)};`,
    bodyHtml: `
      ${sheenHtml}
      <div style="position:relative;height:${viewportH}px;overflow:hidden;">
        <div style="position:relative;padding:${codePadV}px 0;transform:translate3d(0,${scrollY.toFixed(1)}px,0);">
          ${focusBoxHtml}
          ${linesHtml}
        </div>
      </div>
    `,
  });

  // Annotation callout panel
  const stepChips = spotlights
    .slice(0, 5)
    .map((sp, idx) => {
      const isAct = idx === activeIdx;
      const rTxt = sp.fromLine === sp.toLine ? `L${sp.fromLine}` : `L${sp.fromLine}-${sp.toLine}`;
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;padding:${Math.round(7 * u)}px ${Math.round(12 * u)}px;border-radius:${Math.round(Math.min(10, decor.radius) * u)}px;background:${isAct ? alphaColor(decor.effAccent, 0.16) : sc.palette.surfaceAlt};border:1px solid ${isAct ? alphaColor(decor.effAccent, 0.72) : sc.palette.border};">
          <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;">
            <span style="width:${Math.round(8 * u)}px;height:${Math.round(8 * u)}px;border-radius:50%;background:${isAct ? decor.effAccent : theme.muted};flex-shrink:0;"></span>
            <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(17 * u)}px;font-weight:${isAct ? 800 : 600};color:${isAct ? sc.palette.ink : theme.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(sp.title)}</span>
          </div>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:800;color:${isAct ? decor.effAccent : theme.muted};flex-shrink:0;">${rTxt}</span>
        </div>
      `;
    })
    .join('');

  const calloutSlideY = lerp(14 * u, 0, clamp(calloutPop, 0, 1));
  const calloutScale = lerp(0.95, 1, clamp(calloutPop, 0, 1.05));
  const stepLabel = `${String(activeIdx + 1).padStart(2, '0')} / ${String(K).padStart(2, '0')}`;
  const calloutInner = `
    <div style="display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;height:100%;justify-content:space-between;transform:translate3d(0,${calloutSlideY.toFixed(1)}px,0) scale(${calloutScale.toFixed(3)});opacity:${clamp(0.25 + calloutPop * 0.75, 0, 1).toFixed(3)};">
      <div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(8 * u)}px;">
          <span style="padding:${Math.round(5 * u)}px ${Math.round(12 * u)}px;border-radius:${decor.badgeRadius}px;background:${decor.effAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:900;">${rangeTag}</span>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;font-weight:800;color:${theme.muted};">BEAT ${stepLabel}</span>
        </div>
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPortrait ? 31 : 28) * u)}px;font-weight:900;line-height:1.18;color:${sc.palette.ink};">
          ${escapeHtml(curSp.title)}
        </div>
        ${
          curSp.desc
            ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPortrait ? 22 : 20) * u)}px;font-weight:600;line-height:1.42;color:${theme.muted};">${escapeHtml(curSp.desc)}</div>`
            : ''
        }
      </div>
      ${
        K > 1
          ? `<div style="display:flex;flex-direction:column;gap:${Math.round(7 * u)}px;padding-top:${Math.round(8 * u)}px;border-top:1px solid ${sc.palette.ruleColor};">${stepChips}</div>`
          : ''
      }
    </div>
  `;

  const calloutCard = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: decor.effAccent,
    innerHtml: calloutInner,
    styleAttr: `flex:${isPortrait ? '0 0 auto' : '0.85'};min-width:0;overflow:hidden;transform:translate3d(0,${lerp(24 * u, 0, enterP).toFixed(1)}px,0);opacity:${clamp(0.18 + enterP * 0.82, 0, 1).toFixed(3)};`,
  });

  const orderedCols = !isPortrait && layout === 'split-right' ? `${calloutCard}${codeWindow}` : `${codeWindow}${calloutCard}`;

  return `
    <div class="cp-scene cp-scene-code-spotlight" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(14 * u)}px;">
      ${headerHtml}
      <div style="width:100%;display:flex;flex-direction:${isPortrait ? 'column' : 'row'};align-items:stretch;gap:${Math.round(18 * u)}px;min-height:0;">
        ${orderedCols}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 15. DEVICE-MOCKUP: Browser / Phone / Desktop hardware frames + callout pins
// ---------------------------------------------------------------------------
function normalizeDeviceType(raw) {
  const clean = String(raw || 'browser').trim().toLowerCase();
  if (clean === 'phone' || clean === 'mobile' || clean === 'ios' || clean === 'android') return 'phone';
  if (clean === 'desktop' || clean === 'monitor' || clean === 'mac' || clean === 'imac') return 'desktop';
  return 'browser';
}

function renderScreenViewport({
  imageUrl,
  crop,
  fit,
  scrollPreview,
  headline,
  lines,
  lt,
  duration,
  beat,
  theme,
  sc,
  decor,
  u,
  device,
}) {
  const tNorm = clamp(lt / Math.max(duration, 0.2), 0, 1);
  const kbScale = lerp(1.02, 1.1, easeInOutCubic(tNorm)) + beat * 0.01;
  const scrollProg = easeInOutCubic(remap(tNorm, 0.08, 0.92));

  let mediaHtml = '';
  if (imageUrl) {
    if (crop === 'left') {
      const panX = floatWave(lt, 6 * u, 0.45, 0.3);
      const scrollY = scrollPreview ? lerp(4, -12, scrollProg) : 0;
      mediaHtml = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:0;width:200%;height:100%;max-width:none;object-fit:cover;object-position:left center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${scrollY.toFixed(1)}%,0);transform-origin:25% 50%;" />`;
    } else if (crop === 'right') {
      const panX = floatWave(lt, 6 * u, 0.45, 0.3);
      const scrollY = scrollPreview ? lerp(4, -12, scrollProg) : 0;
      mediaHtml = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;top:0;left:-100%;width:200%;height:100%;max-width:none;object-fit:cover;object-position:right center;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${scrollY.toFixed(1)}%,0);transform-origin:75% 50%;" />`;
    } else if (scrollPreview || fit === 'cover') {
      const panX = floatWave(lt, 5 * u, 0.4, 0.2);
      const scrollShift = scrollPreview ? lerp(5, -13, scrollProg) : floatWave(lt, 2, 0.5, 0.8);
      const scaleScroll = scrollPreview ? 1.16 : kbScale;
      mediaHtml = `<img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center ${scrollPreview ? 'top' : 'center'};transform:scale(${scaleScroll.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${scrollShift.toFixed(2)}%,0);" />`;
    } else {
      const panX = floatWave(lt, 6 * u, 0.42, 0.4);
      const panY = floatWave(lt, 4 * u, 0.55, 1.1);
      mediaHtml = `
        <img src="${escapeHtml(imageUrl)}" alt="" style="position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;filter:blur(22px) brightness(0.62) saturate(1.2);opacity:0.86;" />
        <img src="${escapeHtml(imageUrl)}" alt="" style="position:relative;width:100%;height:100%;object-fit:contain;transform:scale(${kbScale.toFixed(4)}) translate3d(${panX.toFixed(1)}px,${panY.toFixed(1)}px,0);" />
      `;
    }
  } else {
    // Generated responsive UI skeleton from headline + lines
    const isPhone = device === 'phone';
    const skelBg = theme.isLight ? '#F8FAFC' : decor.codeBg;
    const skelCardBg = theme.isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)';
    const skelBorder = theme.isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)';
    const skelInk = theme.isLight ? '#0F172A' : '#F8FAFC';
    const skelMuted = theme.isLight ? '#475569' : '#94A3B8';
    const scrollPx = scrollPreview ? lerp(0, -68 * u, scrollProg) : 0;
    const headFont = Math.round((isPhone ? 24 : 28) * u);
    const lineFont = Math.round((isPhone ? 16 : 19) * u);

    const rowsHtml = lines
      .slice(0, 5)
      .map((line, i) => {
        const lp = spring(lt, { stiffness: 260, damping: 18, delay: 0.1 + i * 0.08 });
        const rowCol = i % 2 === 0 ? decor.effAccent : theme.accent2;
        return `
          <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(13 * u)}px;border-radius:${Math.round(Math.min(12, decor.radius) * u)}px;background:${skelCardBg};border:1px solid ${skelBorder};transform:translate3d(${lerp(18 * u, 0, lp).toFixed(1)}px,0,0);opacity:${clamp(lp * 1.4, 0, 1).toFixed(3)};">
            <span style="width:${Math.round(24 * u)}px;height:${Math.round(24 * u)}px;border-radius:${Math.round(7 * u)}px;background:${alphaColor(rowCol, 0.2)};color:${rowCol};display:flex;align-items:center;justify-content:center;flex-shrink:0;">${renderIcon('check', rowCol, Math.round(15 * u))}</span>
            <span style="font-family:${sc.spec.fontDisplay};font-size:${lineFont}px;font-weight:700;color:${skelInk};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;">${escapeHtml(line)}</span>
          </div>
        `;
      })
      .join('');

    const navChips = isPhone
      ? `<span style="width:${Math.round(44 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${alphaColor(decor.effAccent, 0.35)};"></span>`
      : `
        <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;">
          <span style="width:${Math.round(48 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${skelBorder};"></span>
          <span style="width:${Math.round(38 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${skelBorder};"></span>
          <span style="width:${Math.round(52 * u)}px;height:${Math.round(8 * u)}px;border-radius:999px;background:${alphaColor(decor.effAccent, 0.65)};"></span>
        </div>
      `;

    mediaHtml = `
      <div style="position:relative;width:100%;height:100%;background:${skelBg};overflow:hidden;padding:${Math.round((isPhone ? 14 : 18) * u)}px;">
        <div style="display:flex;flex-direction:column;gap:${Math.round(12 * u)}px;transform:translate3d(0,${scrollPx.toFixed(1)}px,0);">
          <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:${Math.round(8 * u)}px;border-bottom:1px solid ${skelBorder};">
            <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;">
              <span style="width:${Math.round(14 * u)}px;height:${Math.round(14 * u)}px;border-radius:4px;background:${decor.effAccent};"></span>
              <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:800;color:${skelMuted};">APP // LIVE</span>
            </div>
            ${navChips}
          </div>
          <div style="padding:${Math.round(14 * u)}px ${Math.round(16 * u)}px;border-radius:${Math.round(Math.min(14, decor.radius) * u)}px;background:linear-gradient(135deg, ${alphaColor(decor.effAccent, 0.16)}, ${alphaColor(theme.accent2, 0.1)});border:1px solid ${alphaColor(decor.effAccent, 0.35)};display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">
            <div style="font-family:${sc.spec.fontDisplay};font-size:${headFont}px;font-weight:900;line-height:1.18;color:${skelInk};">${escapeHtml(headline)}</div>
            <div style="display:flex;align-items:center;gap:${Math.round(8 * u)}px;">
              <span style="padding:${Math.round(4 * u)}px ${Math.round(11 * u)}px;border-radius:${decor.badgeRadius}px;background:${decor.effAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(13 * u)}px;font-weight:900;">READY</span>
              <span style="height:${Math.round(8 * u)}px;flex:1;border-radius:999px;background:${skelBorder};overflow:hidden;"><span style="display:block;width:${Math.round(45 + beat * 35)}%;height:100%;background:${theme.accent2};border-radius:999px;"></span></span>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">
            ${rowsHtml}
          </div>
        </div>
      </div>
    `;
  }

  const scrollIndicator = scrollPreview
    ? `<div style="position:absolute;right:${Math.round(6 * u)}px;top:${Math.round(10 * u)}px;bottom:${Math.round(10 * u)}px;width:${Math.round(4 * u)}px;border-radius:999px;background:rgba(148,163,184,0.22);z-index:5;pointer-events:none;">
         <div style="position:absolute;left:0;right:0;top:${(scrollProg * 68).toFixed(1)}%;height:32%;border-radius:999px;background:${decor.effAccent};"></div>
       </div>`
    : '';

  return `
    <div style="position:relative;width:100%;height:100%;overflow:hidden;">
      ${mediaHtml}
      ${scrollIndicator}
      ${renderScanlineLayer(decor)}
    </div>
  `;
}

function renderFloatingCallouts(callouts, lt, beat, theme, sc, decor, u) {
  if (!Array.isArray(callouts) || callouts.length === 0) return '';
  const palette = [decor.effAccent, theme.accent2, theme.accent3, theme.accent];
  const fallbackCoords = [
    { x: 0.24, y: 0.25 },
    { x: 0.76, y: 0.34 },
    { x: 0.28, y: 0.72 },
    { x: 0.72, y: 0.78 },
  ];

  return callouts
    .slice(0, 5)
    .map((c, i) => {
      const obj = c && typeof c === 'object' ? c : { label: String(c ?? '') };
      const label = String(obj.label || obj.text || obj.title || `Pin ${i + 1}`);
      const def = fallbackCoords[i % fallbackCoords.length];
      const rawX = Number(obj.x);
      const rawY = Number(obj.y);
      const cx = clamp((Number.isFinite(rawX) ? rawX : def.x) * 100, 8, 92);
      const cy = clamp((Number.isFinite(rawY) ? rawY : def.y) * 100, 12, 88);
      const col = obj.accent || palette[i % palette.length];
      const p = popScale(lt, 0.24 + i * 0.16);
      const op = clamp(p * 1.45, 0, 1);
      const bob = floatWave(lt, 5 * u, 1.2 + i * 0.14, i * 1.1);
      const wig = decor.isNeo ? wiggle(lt, 1.8, 2.2, i * 0.6) : 0;
      const flipLeft = cx > 54;
      const stemW = Math.round(18 * u);
      const dotSz = Math.round(12 * u);
      const ringSz = Math.round((24 + beat * 8) * u);

      const pillShadow = decor.isNeo
        ? `${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor}`
        : `0 ${Math.round(10 * u)}px ${Math.round(24 * u)}px rgba(0,0,0,0.38)`;

      const pillHtml = `
        <div style="padding:${Math.round(7 * u)}px ${Math.round(14 * u)}px;border-radius:${decor.badgeRadius}px;background:${sc.palette.surfaceStrong};border:${decor.isNeo ? `${Math.round(2.5 * u)}px solid ${sc.palette.border}` : `1.5px solid ${col}`};color:${sc.palette.ink};font-family:${sc.spec.fontDisplay};font-size:${Math.round(18 * u)}px;font-weight:800;white-space:nowrap;box-shadow:${pillShadow};">
          ${escapeHtml(label)}
        </div>
      `;

      const dotHtml = `
        <div style="position:relative;width:${dotSz}px;height:${dotSz}px;flex-shrink:0;">
          <span style="position:absolute;left:50%;top:50%;width:${ringSz}px;height:${ringSz}px;border-radius:50%;background:${alphaColor(col, 0.26)};border:1.5px solid ${alphaColor(col, 0.72)};transform:translate(-50%,-50%);"></span>
          <span style="position:relative;display:block;width:${dotSz}px;height:${dotSz}px;border-radius:50%;background:${col};border:2px solid #FFFFFF;"></span>
        </div>
      `;

      const stemHtml = `<span style="width:${stemW}px;height:2px;background:${col};flex-shrink:0;"></span>`;
      const anchorTranslate = flipLeft ? `calc(-100% + ${Math.round(dotSz * 0.5)}px)` : `${Math.round(-dotSz * 0.5)}px`;

      return `
        <div style="position:absolute;left:${cx.toFixed(1)}%;top:${cy.toFixed(1)}%;z-index:6;pointer-events:none;transform:translate(${anchorTranslate}, -50%) translate3d(0,${bob.toFixed(1)}px,0) scale(${clamp(p, 0, 1.15).toFixed(3)}) rotate(${wig.toFixed(1)}deg);opacity:${op.toFixed(3)};display:inline-flex;align-items:center;gap:0;">
          ${flipLeft ? `${pillHtml}${stemHtml}${dotHtml}` : `${dotHtml}${stemHtml}${pillHtml}`}
        </div>
      `;
    })
    .join('');
}

export function renderDeviceMockup(ctx = {}) {
  const { props, lt, duration, theme, beat, assets, isPortrait, safe, u, styleConfig: sc, layout } =
    normalizeSceneCtx(ctx);

  const badge = props.badge !== undefined ? props.badge : 'LIVE PREVIEW';
  const title = props.title || '';
  const sub = props.subtitle ?? props.sub ?? '';
  const device = normalizeDeviceType(props.device);
  const url = String(props.url || 'https://codepop.dev/studio');
  const imageUrl = resolveAsset(props.image || props.src || props.media || '', assets);
  const crop = String(props.crop || 'full').toLowerCase();
  const fit = String(props.fit || '').toLowerCase();
  const headline = String(props.headline || props.screenTitle || 'Ship Motion Graphics in 1 Command');
  const lines = Array.isArray(props.lines) && props.lines.length > 0
    ? props.lines.map((l) => String(l ?? ''))
    : [
        'Zero npm dependencies · pure ESM render pipeline',
        '5 orthogonal styles × 9:16 / 16:9 / 1:1',
        'Deterministic 60fps HTML & SVG timeline',
      ];
  const callouts = Array.isArray(props.callouts) ? props.callouts : [];
  const scrollPreview = Boolean(props.scrollPreview);
  const accent = props.accent || theme.accent2 || theme.accent;
  const decor = getStyleDecor(sc, theme, accent, u);

  const isSplit = !isPortrait && (layout === 'split-left' || layout === 'split-right' || layout === 'editorial');
  const hasTopText = Boolean(badge || title || sub);
  const headerAllowance = !isSplit && hasTopText ? Math.round((isPortrait ? 205 : 175) * u) : 0;
  const availH = Math.max(280 * u, safe.height - headerAllowance);
  const availW = isSplit ? Math.round(safe.width * 0.56) : isPortrait ? safe.width : Math.round(safe.width * 0.88);

  const enterP = spring(lt, { stiffness: 215, damping: 18, delay: 0.04 });
  const frameBob = floatWave(lt, 4.5 * u, 0.78, 0.3);
  const frameScale = lerp(0.9, 1, enterP);
  const frameY = lerp(28 * u, 0, enterP) + frameBob;
  const frameOp = clamp(0.18 + enterP * 0.82, 0, 1);

  const screenInner = renderScreenViewport({
    imageUrl,
    crop,
    fit,
    scrollPreview,
    headline,
    lines,
    lt,
    duration,
    beat,
    theme,
    sc,
    decor,
    u,
    device,
  });
  const calloutsOverlay = renderFloatingCallouts(callouts, lt, beat, theme, sc, decor, u);

  let deviceHtml = '';
  if (device === 'phone') {
    const devH = Math.round(clamp(availH * 0.94, 320 * u, isPortrait ? 860 * u : 680 * u));
    const devW = Math.round(clamp(devH * 0.58, 290 * u, Math.min(availW * 0.92, isPortrait ? 580 * u : 430 * u)));
    const outerR = Math.round((decor.isNeo ? 28 : decor.isCrt ? 18 : 44) * u);
    const bezelPad = Math.round(11 * u);
    const innerR = Math.max(8, outerR - bezelPad);
    const bezelBg = decor.isNeo ? sc.palette.surfaceStrong : '#121723';
    const bezelBorder = decor.isNeo
      ? `${Math.max(3, Math.round(3.5 * u))}px solid ${sc.palette.border}`
      : `${Math.max(2, Math.round(2.5 * u))}px solid ${alphaColor(decor.effAccent, decor.isCrt ? 0.72 : 0.45)}`;

    deviceHtml = `
      <div style="position:relative;width:${devW}px;height:${devH}px;flex-shrink:0;border-radius:${outerR}px;padding:${bezelPad}px;background:${bezelBg};border:${bezelBorder};box-shadow:${decor.codeShadow};transform:translate3d(0,${frameY.toFixed(1)}px,0) scale(${frameScale.toFixed(3)});opacity:${frameOp.toFixed(3)};display:flex;flex-direction:column;">
        <span style="position:absolute;left:${Math.round(-5 * u)}px;top:${Math.round(devH * 0.22)}px;width:${Math.round(4 * u)}px;height:${Math.round(36 * u)}px;border-radius:3px 0 0 3px;background:${alphaColor(decor.effAccent, 0.75)};"></span>
        <span style="position:absolute;right:${Math.round(-5 * u)}px;top:${Math.round(devH * 0.28)}px;width:${Math.round(4 * u)}px;height:${Math.round(52 * u)}px;border-radius:0 3px 3px 0;background:${alphaColor(decor.effAccent, 0.75)};"></span>
        <div style="position:relative;flex:1;width:100%;border-radius:${innerR}px;overflow:hidden;background:${decor.codeBg};display:flex;flex-direction:column;">
          <div style="height:${Math.round(34 * u)}px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;padding:0 ${Math.round(18 * u)}px;background:${decor.codeBg};z-index:4;border-bottom:1px solid rgba(255,255,255,0.06);">
            <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(13 * u)}px;font-weight:800;color:#CBD5E1;">09:41</span>
            <div style="width:${Math.round(88 * u)}px;height:${Math.round(20 * u)}px;border-radius:999px;background:#05070B;border:1px solid rgba(255,255,255,0.12);display:flex;align-items:center;justify-content:space-between;padding:0 ${Math.round(10 * u)}px;">
              <span style="width:${Math.round(28 * u)}px;height:${Math.round(4 * u)}px;border-radius:999px;background:rgba(255,255,255,0.22);"></span>
              <span style="width:${Math.round(7 * u)}px;height:${Math.round(7 * u)}px;border-radius:50%;background:${decor.effAccent};"></span>
            </div>
            <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(12 * u)}px;font-weight:800;color:${decor.effAccent};">5G</span>
          </div>
          <div style="position:relative;flex:1;min-height:0;overflow:hidden;">
            ${screenInner}
          </div>
          <div style="height:${Math.round(18 * u)}px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:${decor.codeBg};border-top:1px solid rgba(255,255,255,0.06);">
            <span style="width:${Math.round(84 * u)}px;height:${Math.round(4 * u)}px;border-radius:999px;background:rgba(255,255,255,0.35);"></span>
          </div>
        </div>
        <div style="position:absolute;left:${bezelPad}px;right:${bezelPad}px;top:${bezelPad + Math.round(34 * u)}px;bottom:${bezelPad + Math.round(18 * u)}px;pointer-events:none;z-index:6;">
          ${calloutsOverlay}
        </div>
      </div>
    `;
  } else if (device === 'desktop') {
    const standH = Math.round(62 * u);
    const maxScreenH = Math.max(230 * u, availH - standH);
    const devW = Math.round(clamp(Math.min(availW, maxScreenH * 1.68), 340 * u, availW));
    const screenH = Math.round(clamp(devW * (isPortrait ? 0.72 : 0.6), 240 * u, maxScreenH));
    const bezelR = Math.round(Math.min(22, decor.radius) * u);
    const padSide = Math.round(11 * u);
    const chinH = Math.round(24 * u);
    const neckW = Math.round(clamp(devW * 0.14, 68 * u, 130 * u));
    const neckH = Math.round(30 * u);
    const baseW = Math.round(clamp(devW * 0.36, 160 * u, 340 * u));
    const baseH = Math.round(12 * u);
    const standCol = decor.isNeo ? sc.palette.border : '#1E293B';

    deviceHtml = `
      <div style="display:flex;flex-direction:column;align-items:center;width:${devW}px;flex-shrink:0;transform:translate3d(0,${frameY.toFixed(1)}px,0) scale(${frameScale.toFixed(3)});opacity:${frameOp.toFixed(3)};">
        <div style="position:relative;width:100%;height:${screenH}px;border-radius:${bezelR}px;padding:${padSide}px ${padSide}px ${chinH}px;background:#0F172A;border:${decor.codeBorder};box-shadow:${decor.codeShadow};display:flex;flex-direction:column;">
          <span style="position:absolute;top:${Math.round(3 * u)}px;left:50%;transform:translateX(-50%);width:${Math.round(6 * u)}px;height:${Math.round(6 * u)}px;border-radius:50%;background:${decor.effAccent};"></span>
          <div style="position:relative;flex:1;min-height:0;border-radius:${Math.max(4, bezelR - 8)}px;overflow:hidden;background:${decor.codeBg};">
            ${screenInner}
          </div>
          <div style="position:absolute;left:${padSide}px;right:${padSide}px;top:${padSide}px;bottom:${chinH}px;pointer-events:none;z-index:6;">
            ${calloutsOverlay}
          </div>
          <span style="position:absolute;bottom:${Math.round(7 * u)}px;left:50%;transform:translateX(-50%);width:${Math.round(36 * u)}px;height:${Math.round(5 * u)}px;border-radius:999px;background:rgba(255,255,255,0.22);"></span>
        </div>
        <div style="width:${neckW}px;height:${neckH}px;background:linear-gradient(180deg, ${standCol}, ${alphaColor(standCol, 0.72)});border-left:1px solid ${alphaColor(decor.effAccent, 0.3)};border-right:1px solid ${alphaColor(decor.effAccent, 0.3)};"></div>
        <div style="width:${baseW}px;height:${baseH}px;border-radius:${Math.round(6 * u)}px;background:${standCol};border:1px solid ${alphaColor(decor.effAccent, 0.45)};box-shadow:${decor.isNeo ? `${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor}` : `0 ${Math.round(10 * u)}px ${Math.round(24 * u)}px ${theme.shadow}`};"></div>
      </div>
    `;
  } else {
    // 'browser'
    const devW = Math.round(clamp(availW, 340 * u, availW));
    const devH = Math.round(clamp(Math.min(availH * 0.94, isPortrait ? 780 * u : devW * 0.65), 290 * u, availH));
    const barH = Math.round(50 * u);

    deviceHtml = `
      <div style="position:relative;width:${devW}px;height:${devH}px;flex-shrink:0;border-radius:${decor.radius}px;background:${decor.codeBg};border:${decor.codeBorder};box-shadow:${decor.codeShadow};display:flex;flex-direction:column;transform:translate3d(0,${frameY.toFixed(1)}px,0) scale(${frameScale.toFixed(3)});opacity:${frameOp.toFixed(3)};">
        <div style="height:${barH}px;flex-shrink:0;display:flex;align-items:center;gap:${Math.round(12 * u)}px;padding:0 ${Math.round(16 * u)}px;background:${decor.codeHeaderBg};border-bottom:1px solid ${decor.isCrt ? alphaColor(decor.effAccent, 0.36) : 'rgba(255,255,255,0.1)'};border-radius:${decor.radius}px ${decor.radius}px 0 0;">
          <div style="display:flex;align-items:center;gap:${Math.round(7 * u)}px;flex-shrink:0;">
            ${renderWindowDots(decor, u)}
          </div>
          <div style="flex:1;min-width:0;height:${Math.round(30 * u)}px;border-radius:${Math.round(Math.min(10, decor.badgeRadius) * u)}px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.12);padding:0 ${Math.round(12 * u)}px;display:flex;align-items:center;gap:${Math.round(8 * u)}px;">
            <svg width="${Math.round(13 * u)}" height="${Math.round(13 * u)}" viewBox="0 0 24 24" style="color:${decor.effAccent};flex-shrink:0;"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 11V7a4 4 0 018 0v4" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>
            <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:#E2E8F0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(url)}</span>
          </div>
          <span style="font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:800;color:${decor.effAccent};flex-shrink:0;">HTTPS</span>
        </div>
        <div style="position:relative;flex:1;min-height:0;overflow:hidden;border-radius:0 0 ${decor.radius}px ${decor.radius}px;">
          ${screenInner}
        </div>
        <div style="position:absolute;left:0;right:0;top:${barH}px;bottom:0;pointer-events:none;z-index:6;">
          ${calloutsOverlay}
        </div>
      </div>
    `;
  }

  if (isSplit) {
    const infoTitle = title || (imageUrl ? headline : `${device.toUpperCase()} Showcase`);
    const infoHeader = renderTopHeader({
      badge,
      title: infoTitle,
      sub: sub || (title && imageUrl ? headline : ''),
      lt,
      beat,
      theme,
      safe,
      accent: decor.effAccent,
      align: 'left',
      styleConfig: sc,
    });

    const summaryItems = callouts.length > 0
      ? callouts.slice(0, 4).map((c, idx) => ({
          tag: `0${idx + 1}`,
          text: typeof c === 'object' ? c.label || c.text || c.title : String(c),
        }))
      : lines.slice(0, 3).map((l, idx) => ({ tag: `0${idx + 1}`, text: l }));

    const listHtml = summaryItems
      .map((item, idx) => {
        const ip = spring(lt, { stiffness: 250, damping: 20, delay: 0.14 + idx * 0.08 });
        return `
          <div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(9 * u)}px ${Math.round(12 * u)}px;border-radius:${Math.round(Math.min(12, decor.radius) * u)}px;background:${sc.palette.surfaceAlt};border:1px solid ${sc.palette.border};opacity:${clamp(ip * 1.4, 0, 1).toFixed(3)};transform:translate3d(${lerp(16 * u, 0, ip).toFixed(1)}px,0,0);">
            <span style="padding:${Math.round(3 * u)}px ${Math.round(8 * u)}px;border-radius:${decor.badgeRadius}px;background:${decor.effAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:900;flex-shrink:0;">${item.tag}</span>
            <span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(19 * u)}px;font-weight:700;color:${sc.palette.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.text)}</span>
          </div>
        `;
      })
      .join('');

    const infoCard = renderCardFrame({
      styleConfig: sc,
      theme,
      safe,
      accent: decor.effAccent,
      innerHtml: `
        <div style="display:flex;flex-direction:column;gap:${Math.round(10 * u)}px;">
          ${infoHeader}
          <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:700;color:${theme.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(url)}</div>
          <div style="display:flex;flex-direction:column;gap:${Math.round(8 * u)}px;">${listHtml}</div>
        </div>
      `,
      styleAttr: `flex:1;min-width:0;transform:translate3d(0,${lerp(24 * u, 0, enterP).toFixed(1)}px,0);opacity:${frameOp.toFixed(3)};`,
    });

    const cols = layout === 'split-left' ? `${deviceHtml}${infoCard}` : `${infoCard}${deviceHtml}`;
    return `
      <div class="cp-scene cp-scene-device-mockup" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:${Math.round(24 * u)}px;">
        ${cols}
      </div>
    `;
  }

  const topHeaderHtml = hasTopText
    ? renderTopHeader({
        badge,
        title,
        sub,
        lt,
        beat,
        theme,
        safe,
        accent: decor.effAccent,
        styleConfig: sc,
      })
    : '';

  return `
    <div class="cp-scene cp-scene-device-mockup" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(14 * u)}px;">
      ${topHeaderHtml}
      ${deviceHtml}
    </div>
  `;
}
