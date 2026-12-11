// Data-driven & editorial breather scene renderers for CodePop
// Exports: renderComparisonTable, renderLeaderboardRace, renderChapterCover
// Pure deterministic functions of ctx (no Date.now, no Math.random, no CSS @keyframes)

import { clamp, lerp, remap, spring, popScale, floatWave, wiggle } from './spring.mjs';
import { getTheme } from './themes.mjs';
import { resolveStyleConfig } from './styles.mjs';
import {
  escapeHtml,
  getSafeFrame,
  getEffectiveLayout,
  alphaColor,
  renderIcon,
  renderTopHeader,
  normalizeTextMotion,
  renderMotionText,
  renderCardFrame,
  renderStyleTag,
  renderSplitShell,
  renderSparkleStar,
} from './scene-kit.mjs';

const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);

function prep(rawCtx = {}) {
  const scene = rawCtx?.scene && typeof rawCtx.scene === 'object' ? rawCtx.scene : {};
  const props = scene.props && typeof scene.props === 'object' ? scene.props : {};
  const width = Math.max(120, num(rawCtx.width, 1080));
  const height = Math.max(120, num(rawCtx.height, 2060));
  const safe = rawCtx.safe && Number.isFinite(Number(rawCtx.safe.width)) ? rawCtx.safe : getSafeFrame(width, height);
  const theme = getTheme(rawCtx.theme);
  const sc = resolveStyleConfig(rawCtx.styleConfig || scene.style || 'kinetic-neon', theme);
  const duration = Math.max(0.1, num(rawCtx.duration ?? scene.duration, 3));
  const lt = clamp(num(rawCtx.lt, 0), 0, duration);
  const beat = clamp(num(rawCtx.beat, 0), 0, 1);
  const isPortrait = rawCtx.isPortrait !== undefined ? Boolean(rawCtx.isPortrait) : Boolean(safe.isPortrait);
  const isSquare = Boolean(safe.isSquare);
  const rawLay = isPortrait ? 'center' : getEffectiveLayout(rawCtx.layout || scene.layout || props.layout, safe);
  const canSplit = !isPortrait && !isSquare && safe.width >= 1120;
  const effectiveLayout = !canSplit && (rawLay === 'split-left' || rawLay === 'split-right') ? 'center' : rawLay;
  return { props, lt, duration, theme, beat, safe, u: num(safe.u, 1), sc, isPortrait, isSquare, effectiveLayout };
}

function renderCrownSvg(size, color = '#FFD23F') {
  const s = Math.max(10, Math.round(num(size, 20)));
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle;flex-shrink:0;"><path d="M3 18h18v2.2H3V18zm0-2L1.5 6.8l5.8 4.1L12 4.2l4.7 6.7 5.8-4.1L21 16H3z" fill="${color}"/></svg>`;
}

const TONE_KEY = { good: 'good', success: 'good', positive: 'good', bad: 'bad', danger: 'bad', negative: 'bad', warn: 'warn', warning: 'warn', caution: 'warn' };
const TONE_CFG = {
  good: ['success', '#047857', 0.14, 0.18, 0.45, 0.52],
  bad: ['danger', '#B91C1C', 0.12, 0.16, 0.42, 0.48],
  warn: ['accent2', '#B45309', 0.16, 0.18, 0.48, 0.52],
};

function getToneStyle(tone, theme, sc) {
  const kind = TONE_KEY[String(tone || '').trim().toLowerCase()];
  if (!kind) return { fg: sc.palette.ink || theme.text, bg: 'transparent', border: 'transparent', kind: 'neutral' };
  const [key, lightFg, aL, aD, bL, bD] = TONE_CFG[kind];
  const base = theme[key] || '#F59E0B';
  const isLight = Boolean(theme.isLight);
  return { fg: isLight ? lightFg : base, bg: alphaColor(base, isLight ? aL : aD), border: alphaColor(base, isLight ? bL : bD), kind };
}

function renderStatusCell(isOk, size, theme, sc, u, soft = false) {
  const base = isOk ? theme.success : theme.danger;
  const fg = theme.isLight ? (isOk ? '#047857' : '#B91C1C') : base;
  const bg = alphaColor(base, soft ? 0.18 : isOk ? (theme.isLight ? 0.16 : 0.22) : theme.isLight ? 0.1 : 0.14);
  const rad = soft ? 999 : sc.style === 'swiss-editorial' ? Math.round(5 * u) : 999;
  const bdr = soft
    ? 'none'
    : sc.style === 'neo-brutal'
      ? `${isOk ? 2 : 1.5}px solid ${isOk ? sc.palette.border : alphaColor(sc.palette.border, 0.55)}`
      : `1px solid ${alphaColor(base, isOk ? 0.52 : 0.34)}`;
  const iconSz = Math.round(size * (soft ? 0.55 : isOk ? 0.58 : 0.52));
  return `<div style="width:${size}px;height:${size}px;border-radius:${rad}px;background:${bg};border:${bdr};display:inline-flex;align-items:center;justify-content:center;${isOk || soft ? '' : 'opacity:0.88;'}">${renderIcon(isOk ? 'check' : 'x', fg, iconSz)}</div>`;
}

function wrapTableScene({ className, badge, title, sub, footnote, accent, cardHtml, c }) {
  const { props, lt, beat, theme, safe, u, sc, effectiveLayout } = c;
  const isSplit = effectiveLayout === 'split-left' || effectiveLayout === 'split-right';
  const align = isSplit || effectiveLayout === 'editorial' ? 'left' : undefined;
  const headerHtml = renderTopHeader({ badge, title, sub, lt, beat, theme, safe, accent, align, styleConfig: sc, textMotion: props.textMotion });
  let footHtml = '';
  if (footnote) {
    const p = spring(lt, { stiffness: 210, damping: 24, delay: 0.48 });
    const fAlign = align || 'center';
    const isMono = sc.style === 'retro-crt' || sc.style === 'swiss-editorial';
    footHtml = `<div style="width:100%;display:flex;justify-content:${fAlign === 'left' ? 'flex-start' : 'center'};margin-top:${Math.round(10 * u)}px;transform:translate3d(0,${lerp(10 * u, 0, p).toFixed(1)}px,0);opacity:${clamp(p * 1.4).toFixed(3)};"><div style="font-family:${isMono ? sc.spec.fontMono : sc.spec.fontDisplay};font-size:${Math.round(18 * u)}px;font-weight:${sc.style === 'neo-brutal' ? 800 : 600};color:${theme.muted};text-align:${fAlign};line-height:1.35;letter-spacing:${sc.style === 'swiss-editorial' ? '0.03em' : '0'};">${sc.style === 'retro-crt' ? `// ${escapeHtml(footnote)}` : escapeHtml(footnote)}</div></div>`;
  }
  return renderSplitShell({
    effectiveLayout,
    safe,
    u,
    sideRatio: 0.32,
    className,
    headerHtml: isSplit ? `${headerHtml}${footHtml}` : headerHtml,
    mainHtml: isSplit ? cardHtml : `${cardHtml}${footHtml}`,
  });
}

// ---------------------------------------------------------------------------
// 1. COMPARISON-TABLE: Animated matrix with winner column sweep & toned cells
// ---------------------------------------------------------------------------
export function renderComparisonTable(rawCtx = {}) {
  const c = prep(rawCtx);
  const { props, lt, beat, theme, safe, u, sc, isPortrait, isSquare } = c;
  const badge = props.badge ? String(props.badge) : '';
  const title = props.title ? String(props.title) : props.headline ? String(props.headline) : 'Feature Comparison';
  const sub = props.subtitle ? String(props.subtitle) : props.sub ? String(props.sub) : '';
  const footnote = props.footnote ? String(props.footnote) : '';

  const palette = [theme.accent2, theme.accent, theme.accent3, '#60A5FA'];
  const rawCols = Array.isArray(props.columns) && props.columns.length
    ? props.columns
    : [{ label: 'Legacy' }, { label: 'Typical CLI' }, { label: 'CodePop', winner: true }];
  const columns = rawCols.slice(0, 4).map((col, idx) => (col && typeof col === 'object'
    ? { label: col.label != null ? String(col.label) : `Option ${idx + 1}`, accent: col.accent || col.color || palette[idx % palette.length], winner: Boolean(col.winner) }
    : { label: String(col ?? `Option ${idx + 1}`), accent: palette[idx % palette.length], winner: false }));

  const rawRows = Array.isArray(props.rows) && props.rows.length
    ? props.rows
    : [
        { feature: 'Deterministic Frame', values: [false, false, true] },
        { feature: 'Zero npm Deps', values: [false, true, true] },
        { feature: '9:16 + 16:9 + 1:1', values: ['Manual', { text: 'Partial', tone: 'warn' }, { text: 'Auto', tone: 'good' }] },
        { feature: 'Audio Beat Sync', values: [{ text: 'None', tone: 'bad' }, false, true] },
      ];
  const rows = rawRows.slice(0, 6).map((row, rIdx) => {
    const obj = row && typeof row === 'object' ? row : { feature: String(row ?? `Row ${rIdx + 1}`), values: [] };
    return { feature: obj.feature != null ? String(obj.feature) : `Feature ${rIdx + 1}`, values: Array.isArray(obj.values) ? obj.values : [] };
  });

  const colCount = Math.max(1, columns.length);
  const rowCount = Math.max(1, rows.length);
  const winnerIndices = columns.map((col, i) => (col.winner ? i : -1)).filter((i) => i >= 0);
  const isDenseCols = colCount >= 4;
  const isDenseRows = rowCount >= 5;
  const isTightHeight = isSquare || (isPortrait && isDenseRows);
  const featFr = isPortrait ? (isDenseCols ? '1.28fr' : '1.36fr') : isDenseCols ? '1.32fr' : '1.45fr';
  const hdrFont = Math.round((isPortrait ? (isDenseCols ? 18 : 22) : isDenseCols ? 20 : 23) * u);
  const featFont = Math.round((isPortrait ? (isDenseCols ? 19 : 22) : isDenseCols ? 20 : 22) * u);
  const cellFont = Math.round((isPortrait ? (isDenseCols ? 17 : 20) : isDenseCols ? 19 : 21) * u);
  const cellPadY = Math.round((isTightHeight ? 11 : isDenseRows ? 13 : 16) * u);
  const cellPadX = Math.round((isPortrait && isDenseCols ? 7 : 12) * u);
  const iconBadgeSize = Math.round((isPortrait && isDenseCols ? 30 : 34) * u);

  const cornerHeader = `<div style="grid-column:1;grid-row:1;z-index:2;display:flex;align-items:flex-end;padding:${Math.round(12 * u)}px ${cellPadX}px ${Math.round(14 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(15 * u)}px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:${theme.muted};">${escapeHtml(props.featureLabel || 'CAPABILITY')}</div>`;
  const badgeRadius = sc.style === 'swiss-editorial' ? Math.round(3 * u) : sc.style === 'neo-brutal' ? Math.round(6 * u) : 999;
  const neoPillBdr = sc.style === 'neo-brutal' ? `border:${Math.max(1.5, Math.round(2 * u))}px solid ${sc.palette.border};box-shadow:${Math.round(3 * u)}px ${Math.round(3 * u)}px 0 ${sc.palette.shadowColor};` : '';

  const colHeadersHtml = columns.map((col, cIdx) => {
    const p = spring(lt, { stiffness: 250, damping: 20, delay: 0.06 + cIdx * 0.085 });
    const colAccent = col.winner ? col.accent || theme.accent : col.accent || theme.muted;
    const winPop = col.winner ? popScale(lt, 0.24 + cIdx * 0.06) : 0;
    const winnerPill = col.winner
      ? `<div style="display:inline-flex;align-items:center;gap:${Math.round(5 * u)}px;padding:${Math.round(3 * u)}px ${Math.round(10 * u)}px;border-radius:${badgeRadius}px;background:${colAccent};color:${sc.palette.onAccent};font-family:${sc.spec.fontMono};font-size:${Math.round(13 * u)}px;font-weight:900;letter-spacing:0.08em;${neoPillBdr}transform:scale(${(clamp(winPop, 0, 1.15) * (1 + beat * 0.05)).toFixed(3)}) rotate(${sc.style === 'neo-brutal' ? '-2deg' : '0deg'});opacity:${clamp(winPop * 1.6).toFixed(3)};margin-bottom:${Math.round(4 * u)}px;">${renderCrownSvg(14 * u, sc.palette.onAccent)}<span>${sc.style === 'retro-crt' ? 'TOP' : 'BEST'}</span></div>`
      : '';
    return `<div style="grid-column:${cIdx + 2};grid-row:1;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;text-align:center;padding:${Math.round(10 * u)}px ${Math.round(6 * u)}px ${Math.round(14 * u)}px;transform:translate3d(${lerp(26 * u, 0, p).toFixed(1)}px,0,0);opacity:${clamp(p * 1.45).toFixed(3)};">${winnerPill}<div style="font-family:${sc.spec.fontDisplay};font-size:${hdrFont}px;font-weight:${col.winner ? 900 : 800};line-height:1.18;color:${col.winner && theme.isLight ? colAccent : theme.text};letter-spacing:${sc.style === 'swiss-editorial' ? '-0.02em' : '0'};word-break:break-word;">${escapeHtml(col.label)}</div></div>`;
  }).join('');

  const winnerBandsHtml = winnerIndices.map((wIdx) => {
    const colAccent = columns[wIdx].accent || theme.accent;
    const bandP = spring(lt, { stiffness: 190, damping: 24, delay: 0.18 + wIdx * 0.06 });
    const sweepPct = remap(lt, 0.42, 1.35, -70, 170);
    const bandRadius = Math.round((sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? 4 : sc.style === 'neo-brutal' ? 8 : 16) * u);
    const bandBg = alphaColor(colAccent, sc.style === 'neo-brutal' ? (theme.isLight ? 0.16 : 0.2) : sc.style === 'swiss-editorial' ? (theme.isLight ? 0.07 : 0.12) : (theme.isLight ? 0.11 : 0.16));
    const bandBorder = sc.style === 'neo-brutal'
      ? `${Math.round(3 * u)}px solid ${sc.palette.border}`
      : sc.style === 'swiss-editorial'
        ? `1px solid ${alphaColor(colAccent, 0.38)}`
        : `${Math.round(1.5 * u)}px solid ${alphaColor(colAccent, 0.68)}`;
    const bandGlow = sc.spec.useGlow
      ? `box-shadow:0 0 ${Math.round((22 + beat * 12) * u)}px ${alphaColor(colAccent, 0.24)}, inset 0 0 ${Math.round(18 * u)}px ${alphaColor(colAccent, 0.08)};`
      : sc.style === 'neo-brutal' ? `box-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};` : '';
    const innerBand = sc.style === 'swiss-editorial'
      ? `<div style="position:absolute;top:0;left:0;right:0;height:${Math.round(4 * u)}px;background:${colAccent};"></div>`
      : `<div style="position:absolute;inset:0;background:linear-gradient(125deg, transparent ${(sweepPct - 24).toFixed(1)}%, ${alphaColor('#FFFFFF', theme.isLight ? 0.45 : 0.2)} ${sweepPct.toFixed(1)}%, transparent ${(sweepPct + 24).toFixed(1)}%);"></div>`;
    return `<div style="grid-column:${wIdx + 2};grid-row:1 / ${rowCount + 2};z-index:1;position:relative;border-radius:${bandRadius}px;background:${bandBg};border:${bandBorder};${bandGlow}overflow:hidden;pointer-events:none;transform-origin:top center;transform:scaleY(${clamp(bandP, 0, 1).toFixed(3)});opacity:${clamp(bandP * 1.4).toFixed(3)};">${innerBand}</div>`;
  }).join('');

  const dividerCol = sc.style === 'neo-brutal' ? alphaColor(sc.palette.border, 0.35) : sc.palette.ruleColor;
  const rowRadius = sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? 0 : Math.round(10 * u);

  const rowsHtml = rows.map((row, rIdx) => {
    const gridRow = rIdx + 2;
    const rowP = spring(lt, { stiffness: 245, damping: 20, delay: 0.14 + rIdx * 0.08 });
    const slideY = lerp(20 * u, 0, rowP);
    const rowOp = clamp(rowP * 1.45);
    const stripeBg = rIdx % 2 === 0 ? alphaColor(theme.isLight ? '#0F172A' : '#FFFFFF', theme.isLight ? 0.032 : 0.036) : 'transparent';
    const bandDiv = `<div style="grid-column:1 / ${colCount + 2};grid-row:${gridRow};z-index:0;background:${stripeBg};border-top:1px solid ${dividerCol};border-radius:${rowRadius}px;opacity:${rowOp.toFixed(3)};pointer-events:none;"></div>`;
    const crtPrefix = sc.style === 'retro-crt' ? `<span style="color:${sc.palette.kickerColor};margin-right:${Math.round(6 * u)}px;font-family:${sc.spec.fontMono};">&gt;</span>` : '';
    const featureCell = `<div style="grid-column:1;grid-row:${gridRow};z-index:2;display:flex;align-items:center;padding:${cellPadY}px ${cellPadX}px;font-family:${sc.spec.fontDisplay};font-size:${featFont}px;font-weight:${sc.style === 'neo-brutal' ? 800 : 700};line-height:1.25;color:${theme.text};transform:translate3d(0,${slideY.toFixed(1)}px,0);opacity:${rowOp.toFixed(3)};word-break:break-word;">${crtPrefix}<span>${escapeHtml(row.feature)}</span></div>`;

    const valueCells = columns.map((col, cIdx) => {
      const rawVal = row.values[cIdx];
      const cellPop = popScale(lt, 0.2 + rIdx * 0.08 + cIdx * 0.045);
      let innerHtml = '';
      if (rawVal === true || rawVal === false || (typeof rawVal === 'string' && /^[✓✔✗✕]$/.test(rawVal.trim()))) {
        const isOk = rawVal === true || (typeof rawVal === 'string' && (rawVal.trim() === '✓' || rawVal.trim() === '✔'));
        innerHtml = renderStatusCell(isOk, iconBadgeSize, theme, sc, u);
      } else if (rawVal && typeof rawVal === 'object') {
        if (rawVal.text === true || rawVal.text === false) {
          innerHtml = renderStatusCell(Boolean(rawVal.text), iconBadgeSize, theme, sc, u, true);
        } else {
          const tone = getToneStyle(rawVal.tone, theme, sc);
          const pillRadius = sc.style === 'swiss-editorial' ? Math.round(4 * u) : sc.style === 'neo-brutal' ? Math.round(6 * u) : 999;
          const pillBorder = tone.kind === 'neutral' ? 'none' : sc.style === 'neo-brutal' ? `1.5px solid ${sc.palette.border}` : `1px solid ${tone.border}`;
          const pillPad = tone.kind === 'neutral' ? '0' : `${Math.round(4 * u)}px ${Math.round(10 * u)}px`;
          innerHtml = `<span style="display:inline-flex;align-items:center;justify-content:center;gap:${Math.round(5 * u)}px;padding:${pillPad};border-radius:${pillRadius}px;background:${tone.bg};border:${pillBorder};font-family:${sc.spec.fontDisplay};font-size:${cellFont}px;font-weight:${tone.kind === 'neutral' ? 600 : 800};color:${tone.fg};line-height:1.2;text-align:center;word-break:break-word;">${escapeHtml(rawVal.text != null ? String(rawVal.text) : '—')}</span>`;
        }
      } else if (rawVal == null || rawVal === '') {
        innerHtml = `<span style="font-family:${sc.spec.fontMono};font-size:${cellFont}px;color:${theme.muted};opacity:0.65;">—</span>`;
      } else {
        const textColor = col.winner ? (theme.isLight ? sc.palette.ink : theme.text) : theme.muted;
        innerHtml = `<span style="font-family:${sc.spec.fontDisplay};font-size:${cellFont}px;font-weight:${col.winner ? 800 : 600};color:${textColor};line-height:1.22;text-align:center;word-break:break-word;">${escapeHtml(String(rawVal))}</span>`;
      }
      return `<div style="grid-column:${cIdx + 2};grid-row:${gridRow};z-index:2;display:flex;align-items:center;justify-content:center;padding:${cellPadY}px ${Math.round(cellPadX * 0.75)}px;transform:translate3d(0,${slideY.toFixed(1)}px,0) scale(${clamp(cellPop, 0, 1.16).toFixed(3)});opacity:${clamp(cellPop * 1.5).toFixed(3)};">${innerHtml}</div>`;
    }).join('');
    return `${bandDiv}${featureCell}${valueCells}`;
  }).join('');

  const cardAccent = winnerIndices.length ? columns[winnerIndices[0]].accent : theme.accent;
  const framedTableHtml = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: cardAccent,
    padding: `${Math.round((isTightHeight ? 14 : 18) * u)}px ${Math.round((isPortrait && isDenseCols ? 12 : 18) * u)}px`,
    innerHtml: `<div style="position:relative;width:100%;display:grid;grid-template-columns:${featFr} repeat(${colCount}, minmax(0, 1fr));column-gap:${Math.round((isPortrait && isDenseCols ? 4 : 8) * u)}px;align-items:stretch;">${winnerBandsHtml}${cornerHeader}${colHeadersHtml}${rowsHtml}</div>`,
  });

  return wrapTableScene({ className: 'comparison-table', badge, title, sub, footnote, accent: cardAccent, cardHtml: framedTableHtml, c });
}

// ---------------------------------------------------------------------------
// 2. LEADERBOARD-RACE: Horizontal spring-growing bars + rolling numbers + crown
// ---------------------------------------------------------------------------
export function renderLeaderboardRace(rawCtx = {}) {
  const c = prep(rawCtx);
  const { props, lt, beat, theme, safe, u, sc, effectiveLayout, isPortrait, isSquare } = c;
  const badge = props.badge ? String(props.badge) : '';
  const title = props.title ? String(props.title) : props.headline ? String(props.headline) : 'Performance Leaderboard';
  const sub = props.subtitle ? String(props.subtitle) : props.sub ? String(props.sub) : '';
  const unitRaw = props.unit != null ? String(props.unit).trim() : '';
  const unitJoin = unitRaw ? (/^[%xX倍秒点]$/.test(unitRaw) ? unitRaw : ` ${unitRaw}`) : '';
  const footnote = props.footnote ? String(props.footnote) : '';

  const palette = [theme.accent, theme.accent2, theme.accent3, '#60A5FA', '#C084FC', '#FF7B54'];
  const rawItems = Array.isArray(props.items) && props.items.length
    ? props.items
    : [
        { label: 'CodePop Engine', value: 98, max: 100, tag: 'FASTEST', winner: true },
        { label: 'Runner B', value: 74, max: 100, tag: 'STABLE' },
        { label: 'Runner C', value: 56, max: 100 },
        { label: 'Legacy Render', value: 32, max: 100 },
      ];

  const normalized = rawItems.slice(0, 6).map((item, idx) => {
    const obj = item && typeof item === 'object' ? item : { label: `Item ${idx + 1}`, value: 0 };
    const rawStr = obj.value != null ? String(obj.value) : '0';
    const decPart = rawStr.includes('.') ? rawStr.split('.')[1] : '';
    return {
      idx,
      label: obj.label != null ? String(obj.label) : `Item ${idx + 1}`,
      value: Math.max(0, num(obj.value, 0)),
      decimals: Math.min(2, /^[0-9]+$/.test(decPart) ? decPart.length : 0),
      explicitMax: num(obj.max, 0),
      tag: obj.tag ? String(obj.tag) : '',
      winner: Boolean(obj.winner),
      color: obj.color || obj.accent || '',
    };
  });

  const values = normalized.map((n) => n.value);
  const highestVal = values.length ? Math.max(...values) : 1;
  const lowestVal = values.length ? Math.min(...values) : 0;
  const explicitWinner = normalized.find((n) => n.winner);
  const lowerWins = Boolean(explicitWinner && explicitWinner.value === lowestVal && lowestVal < highestVal);

  const ranked = [...normalized].sort((a, b) => {
    if (a.value !== b.value) return lowerWins ? a.value - b.value : b.value - a.value;
    return Number(b.winner) - Number(a.winner) || a.idx - b.idx;
  });

  const maxCandidates = ranked.map((r) => r.explicitMax).filter((m) => m > 0);
  const sharedMax = maxCandidates.length ? Math.max(...maxCandidates, highestVal, 1) : Math.max(highestVal, 1);
  const compact = ranked.length >= 5 || isSquare;
  const winnerAccent = (ranked[0] && ranked[0].color) || theme.accent;
  const hasAnyTag = ranked.some((r) => Boolean(r.tag));
  const landscapeLabelWidth = isSquare
    ? Math.round((hasAnyTag ? 310 : 250) * u)
    : effectiveLayout === 'split-left' || effectiveLayout === 'split-right'
      ? Math.round((hasAnyTag ? 380 : 310) * u)
      : Math.round((hasAnyTag ? 460 : 380) * u);

  const axisHeader = sc.style === 'swiss-editorial'
    ? `<div style="display:flex;justify-content:space-between;padding:0 ${Math.round(8 * u)}px ${Math.round(6 * u)}px;border-bottom:1px solid ${sc.palette.ruleColor};margin-bottom:${Math.round(6 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(14 * u)}px;font-weight:700;color:${theme.muted};letter-spacing:0.06em;"><span>RANK // CONTENDER</span><span>SCORE${unitRaw ? ` (${escapeHtml(unitRaw)})` : ''}</span></div>`
    : '';

  const rowsHtml = ranked.map((item, rankIdx) => {
    const isWinner = item.winner || (!explicitWinner && rankIdx === 0);
    const itemMax = Math.max(item.explicitMax > 0 ? item.explicitMax : sharedMax, item.value, 0.0001);
    const ratio = clamp(item.value / itemMax, 0, 1);
    const barCol = item.color || (isWinner ? theme.accent : palette[(rankIdx + 1) % palette.length]);
    const entryP = spring(lt, { stiffness: 250, damping: 20, delay: 0.05 + rankIdx * 0.075 });
    const barDelay = 0.14 + rankIdx * 0.085;
    const barSpring = clamp(spring(lt, { stiffness: 165, damping: 18, delay: barDelay }), 0, 1);
    const fillPct = barSpring > 0.005 && ratio > 0 ? Math.max(2, ratio * 100 * barSpring) : 0;
    const currentVal = item.value * barSpring;
    const valText = `${item.decimals > 0 ? currentVal.toFixed(item.decimals) : Math.round(currentVal)}${unitJoin}`;
    const slideX = lerp(-26 * u, 0, entryP);
    const rowOp = clamp(entryP * 1.45);
    const rankLabel = sc.style === 'swiss-editorial' || sc.style === 'retro-crt' ? String(rankIdx + 1).padStart(2, '0') : `#${rankIdx + 1}`;
    const crownPop = isWinner ? popScale(lt, barDelay + 0.18) : 0;
    const crownPulse = isWinner ? 1 + beat * 0.055 : 1;

    const rowBg = isWinner ? sc.palette.surfaceStrong : alphaColor(theme.isLight ? '#0F172A' : '#FFFFFF', theme.isLight ? 0.035 : 0.045);
    const rowRadius = Math.round(Math.min(18, Math.max(4, sc.spec.radius * 0.72)) * u);
    const rowBorder = sc.style === 'neo-brutal'
      ? `${Math.round((isWinner ? 3 : 2) * u)}px solid ${isWinner ? sc.palette.border : alphaColor(sc.palette.border, 0.55)}`
      : isWinner ? `1.5px solid ${alphaColor(barCol, 0.75)}` : `1px solid ${sc.palette.border}`;
    const rowShadow = isWinner
      ? sc.style === 'neo-brutal'
        ? `box-shadow:${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${sc.palette.shadowColor};`
        : sc.spec.useGlow ? `box-shadow:0 ${Math.round(10 * u)}px ${Math.round(26 * u)}px ${alphaColor(barCol, 0.24)};` : ''
      : '';

    const rankRadius = Math.round((sc.style === 'swiss-editorial' ? 4 : sc.style === 'neo-brutal' ? 6 : 12) * u);
    const rankFg = isWinner ? sc.palette.onAccent : (theme.isLight ? sc.palette.ink : theme.text);
    const rankBadge = `<div style="min-width:${Math.round((compact ? 44 : 50) * u)}px;height:${Math.round((compact ? 38 : 44) * u)}px;padding:0 ${Math.round(8 * u)}px;border-radius:${rankRadius}px;background:${isWinner ? barCol : alphaColor(barCol, theme.isLight ? 0.14 : 0.2)};${sc.style === 'neo-brutal' ? `border:2px solid ${sc.palette.border};` : ''}display:flex;align-items:center;justify-content:center;gap:${Math.round(4 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round((compact ? 17 : 19) * u)}px;font-weight:900;color:${rankFg};flex-shrink:0;transform:scale(${isWinner ? crownPulse.toFixed(3) : '1'});">${isWinner ? `<span style="display:inline-flex;transform:scale(${clamp(crownPop, 0, 1.15).toFixed(3)});">${renderCrownSvg((compact ? 15 : 17) * u, rankFg)}</span>` : ''}<span>${rankLabel}</span></div>`;

    const tagHtml = item.tag
      ? renderStyleTag({ text: item.tag, styleConfig: sc, theme, u, accent: barCol, fontSize: 14, padX: 9, padY: 2, extraStyle: 'flex-shrink:0;white-space:nowrap;' })
      : '';

    const trackH = Math.round((compact ? 18 : isPortrait ? 22 : 20) * u);
    const trackRad = sc.style === 'swiss-editorial' ? Math.round(3 * u) : sc.style === 'retro-crt' ? Math.round(2 * u) : 999;
    const barFillBg = sc.style === 'retro-crt'
      ? `repeating-linear-gradient(90deg, ${barCol} 0px, ${barCol} ${Math.round(10 * u)}px, transparent ${Math.round(10 * u)}px, transparent ${Math.round(13 * u)}px)`
      : sc.style === 'swiss-editorial' || sc.style === 'neo-brutal'
        ? barCol
        : `linear-gradient(90deg, ${alphaColor(barCol, 0.85)}, ${barCol}, ${isWinner ? (theme.accent2 || barCol) : barCol})`;
    const barGlow = isWinner && sc.spec.useGlow ? `box-shadow:0 0 ${Math.round((16 + beat * 10) * u)}px ${alphaColor(barCol, 0.55)};` : '';
    const tipSpark = sc.style === 'kinetic-neon' && fillPct > 5
      ? `<span style="position:absolute;right:0;top:50%;width:${Math.round(10 * u)}px;height:${Math.round(10 * u)}px;border-radius:50%;background:#FFFFFF;transform:translate(40%,-50%);box-shadow:0 0 ${Math.round(12 * u)}px #FFFFFF;"></span>`
      : '';
    const trackHtml = `<div style="position:relative;flex:1;min-width:0;height:${trackH}px;border-radius:${trackRad}px;background:${sc.palette.hudTrackBg};${sc.style === 'neo-brutal' ? `border:2px solid ${sc.palette.border};` : ''}overflow:hidden;"><div style="position:relative;height:100%;width:${fillPct.toFixed(2)}%;border-radius:${trackRad}px;background:${barFillBg};${barGlow}">${tipSpark}</div></div>`;

    const valueHtml = `<div style="min-width:${Math.round(104 * u)}px;text-align:right;font-family:${sc.spec.fontMono};font-size:${Math.round((compact ? 22 : 25) * u)}px;font-weight:900;color:${isWinner && theme.isLight ? barCol : theme.text};font-variant-numeric:tabular-nums;flex-shrink:0;">${escapeHtml(valText)}</div>`;
    const rowPad = `${Math.round((compact ? 11 : 14) * u)}px ${Math.round(16 * u)}px`;
    const labelSpan = `<span style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((compact ? (isPortrait ? 24 : 21) : isPortrait ? 27 : 24) * u)}px;font-weight:${isWinner ? 900 : 800};color:${theme.text};line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.label)}</span>`;

    if (isPortrait) {
      return `<div style="display:flex;flex-direction:column;gap:${Math.round((compact ? 8 : 10) * u)}px;padding:${rowPad};border-radius:${rowRadius}px;background:${rowBg};border:${rowBorder};${rowShadow}transform:translate3d(${slideX.toFixed(1)}px,0,0);opacity:${rowOp.toFixed(3)};"><div style="display:flex;align-items:center;justify-content:space-between;gap:${Math.round(10 * u)}px;"><div style="display:flex;align-items:center;gap:${Math.round(10 * u)}px;min-width:0;flex:1;">${rankBadge}${labelSpan}${tagHtml}</div>${valueHtml}</div>${trackHtml}</div>`;
    }
    return `<div style="display:flex;align-items:center;gap:${Math.round(14 * u)}px;padding:${rowPad};border-radius:${rowRadius}px;background:${rowBg};border:${rowBorder};${rowShadow}transform:translate3d(${slideX.toFixed(1)}px,0,0);opacity:${rowOp.toFixed(3)};">${rankBadge}<div style="width:${landscapeLabelWidth}px;flex-shrink:0;display:flex;align-items:center;gap:${Math.round(8 * u)}px;min-width:0;">${labelSpan}${tagHtml}</div>${trackHtml}${valueHtml}</div>`;
  }).join('');

  const boardHtml = renderCardFrame({
    styleConfig: sc,
    theme,
    safe,
    accent: winnerAccent,
    padding: `${Math.round((compact ? 14 : 18) * u)}px ${Math.round(18 * u)}px`,
    innerHtml: `<div style="display:flex;flex-direction:column;gap:${Math.round((compact ? 9 : 12) * u)}px;width:100%;">${axisHeader}${rowsHtml}</div>`,
  });

  return wrapTableScene({ className: 'leaderboard-race', badge, title, sub, footnote, accent: winnerAccent, cardHtml: boardHtml, c });
}

// ---------------------------------------------------------------------------
// 3. CHAPTER-COVER: Minimal cinematic section breather (1.5-2.2s ideal)
// ---------------------------------------------------------------------------
export function renderChapterCover(rawCtx = {}) {
  const c = prep(rawCtx);
  const { props, lt, beat, theme, safe, u, sc, effectiveLayout, isPortrait, isSquare } = c;
  const rawChap = props.chapter != null && String(props.chapter).trim() !== '' ? String(props.chapter).trim() : '01';
  const chapter = /^\d$/.test(rawChap) ? rawChap.padStart(2, '0') : rawChap;
  const kicker = props.kicker ? String(props.kicker) : props.badge ? String(props.badge) : '';
  const title = props.title ? String(props.title) : props.headline ? String(props.headline) : 'Next Chapter';
  const subtitle = props.subtitle ? String(props.subtitle) : props.sub ? String(props.sub) : '';
  const ruleText = props.ruleText ? String(props.ruleText) : props.footnote ? String(props.footnote) : '';
  const accent = props.accent || theme.accent;
  const accent2 = theme.accent2 || accent;
  const crtCol = theme.isLight ? accent : accent2;

  const chapP = spring(lt, { stiffness: 220, damping: 22, delay: 0.02 });
  const kickerP = spring(lt, { stiffness: 240, damping: 24, delay: 0.07 });
  const titleP = spring(lt, { stiffness: 220, damping: 22, delay: 0.12 });
  const ruleProg = clamp(spring(lt, { stiffness: 170, damping: 25, delay: 0.2 }), 0, 1);
  const subP = spring(lt, { stiffness: 200, damping: 24, delay: 0.25 });
  const ruleTextP = spring(lt, { stiffness: 200, damping: 24, delay: 0.3 });

  const isSplit = effectiveLayout === 'split-left' || effectiveLayout === 'split-right';
  const textAlign = isSplit || effectiveLayout === 'editorial' ? 'left' : 'center';
  const flexAlign = textAlign === 'center' ? 'center' : 'flex-start';

  const chapScale = chapter.length > 6 ? 0.5 : chapter.length > 3 ? 0.68 : 1;
  const chapFs = Math.round((isPortrait ? 136 : isSplit ? 168 : 132) * chapScale * u);
  const gradEnd = theme.isLight ? accent : accent2;
  const chapterHtml = {
    'swiss-editorial': `<div style="font-family:${sc.spec.fontMono};font-size:${chapFs}px;font-weight:900;line-height:0.9;letter-spacing:-0.05em;color:${alphaColor(accent, theme.isLight ? 0.92 : 0.95)};font-variant-numeric:tabular-nums;transform:translate3d(0,${lerp(24 * u, 0, chapP).toFixed(1)}px,0);opacity:${clamp(chapP * 1.4).toFixed(3)};">${escapeHtml(chapter)}</div>`,
    'neo-brutal': `<div style="display:inline-flex;align-items:center;justify-content:center;padding:${Math.round(10 * u)}px ${Math.round(28 * u)}px;border-radius:${Math.round(10 * u)}px;background:${accent2};border:${Math.round(3.5 * u)}px solid ${sc.palette.border};box-shadow:${Math.round(8 * u)}px ${Math.round(8 * u)}px 0 ${sc.palette.shadowColor};color:${sc.palette.onAccent2};font-family:${sc.spec.fontDisplay};font-size:${Math.round(chapFs * 0.72)}px;font-weight:950;line-height:0.98;letter-spacing:-0.04em;transform:translate3d(0,${lerp(28 * u, 0, chapP).toFixed(1)}px,0) rotate(${lerp(-5, -2.5, chapP).toFixed(2)}deg) scale(${lerp(0.86, 1, chapP).toFixed(3)});opacity:${clamp(chapP * 1.45).toFixed(3)};">${escapeHtml(chapter)}</div>`,
    'retro-crt': `<div style="display:inline-flex;align-items:baseline;gap:${Math.round(10 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(chapFs * 0.78)}px;font-weight:900;line-height:0.95;color:${crtCol};text-shadow:${theme.isLight ? 'none' : `0 0 ${Math.round((18 + beat * 10) * u)}px ${alphaColor(crtCol, 0.45)}`};transform:translate3d(${lerp(-18 * u, 0, chapP).toFixed(1)}px,0,0);opacity:${clamp(chapP * 1.5).toFixed(3)};"><span style="font-size:${Math.round(chapFs * 0.36)}px;opacity:0.75;">[CH_</span><span>${escapeHtml(chapter)}</span><span style="font-size:${Math.round(chapFs * 0.36)}px;opacity:0.75;">]</span><span style="display:inline-block;width:${Math.round(16 * u)}px;height:${Math.round(chapFs * 0.56)}px;background:${crtCol};opacity:${(Math.floor(lt * 3.2) % 2 === 0 ? 1 : 0.2).toFixed(2)};"></span></div>`,
    'keynote-aurora': `<div style="font-family:${sc.spec.fontDisplay};font-size:${chapFs}px;font-weight:800;line-height:0.92;letter-spacing:-0.04em;color:${alphaColor(theme.text, 0.22)};background:linear-gradient(180deg, ${alphaColor(accent, 0.65)} 0%, ${alphaColor(gradEnd, 0.16)} 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;transform:translate3d(0,${lerp(22 * u, 0, chapP).toFixed(1)}px,0);opacity:${clamp(chapP * 1.35).toFixed(3)};">${escapeHtml(chapter)}</div>`,
    'kinetic-neon': `<div style="font-family:${sc.spec.fontDisplay};font-size:${chapFs}px;font-weight:950;line-height:0.92;letter-spacing:-0.04em;color:transparent;-webkit-text-stroke:${Math.round(3 * u)}px ${accent};text-shadow:0 0 ${Math.round((26 + beat * 14) * u)}px ${alphaColor(accent, 0.52)};transform:translate3d(0,${(lerp(26 * u, 0, chapP) + floatWave(lt, 3.2 * u, 0.85, 0.2)).toFixed(1)}px,0) scale(${(lerp(0.88, 1, chapP) * (1 + beat * 0.025)).toFixed(3)});opacity:${clamp(chapP * 1.45).toFixed(3)};">${escapeHtml(chapter)}</div>`,
  }[sc.style];

  let kickerHtml = '';
  if (kicker) {
    const kSpec = {
      'swiss-editorial': { css: `gap:${Math.round(10 * u)}px;font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:800;letter-spacing:0.16em;color:${sc.palette.kickerColor};`, dot: `<span style="width:${Math.round(10 * u)}px;height:${Math.round(10 * u)}px;background:${accent};"></span>`, dy: 12, op: 1.4 },
      'neo-brutal': { css: `gap:${Math.round(8 * u)}px;padding:${Math.round(6 * u)}px ${Math.round(16 * u)}px;border-radius:${Math.round(6 * u)}px;background:${sc.palette.surface};border:${Math.round(2.5 * u)}px solid ${sc.palette.border};box-shadow:${Math.round(4 * u)}px ${Math.round(4 * u)}px 0 ${sc.palette.shadowColor};font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:900;letter-spacing:0.08em;color:${sc.palette.ink};`, dy: 14, op: 1.45 },
      'retro-crt': { css: `font-family:${sc.spec.fontMono};font-size:${Math.round(20 * u)}px;font-weight:800;letter-spacing:0.1em;color:${sc.palette.kickerColor};`, txt: `&gt;&gt; BOOT // ${escapeHtml(kicker)}`, dx: -14, op: 1.45 },
      'keynote-aurora': { css: `gap:${Math.round(8 * u)}px;padding:${Math.round(6 * u)}px ${Math.round(18 * u)}px;border-radius:999px;background:${sc.palette.badgeBg};border:1px solid ${sc.palette.badgeBorder};font-family:${sc.spec.fontDisplay};font-size:${Math.round(20 * u)}px;font-weight:600;letter-spacing:0.08em;color:${sc.palette.badgeText};`, dot: `<span style="width:${Math.round(7 * u)}px;height:${Math.round(7 * u)}px;border-radius:50%;background:${accent};"></span>`, dy: 12, op: 1.35 },
      'kinetic-neon': { css: `gap:${Math.round(8 * u)}px;padding:${Math.round(7 * u)}px ${Math.round(18 * u)}px;border-radius:999px;background:${alphaColor(accent, theme.isLight ? 0.14 : 0.2)};border:1.5px solid ${alphaColor(accent, 0.72)};font-family:${sc.spec.fontMono};font-size:${Math.round(20 * u)}px;font-weight:800;letter-spacing:0.1em;color:${theme.isLight ? accent : theme.text};`, dy: 12, op: 1.4 },
    }[sc.style];
    const tx = kSpec.dx ? `translate3d(${lerp(kSpec.dx * u, 0, kickerP).toFixed(1)}px,0,0)` : `translate3d(0,${lerp(kSpec.dy * u, 0, kickerP).toFixed(1)}px,0)`;
    kickerHtml = `<div style="display:inline-flex;align-items:center;text-transform:uppercase;${kSpec.css}transform:${tx};opacity:${clamp(kickerP * kSpec.op).toFixed(3)};">${kSpec.dot || ''}<span>${kSpec.txt || escapeHtml(kicker)}</span></div>`;
  }

  const baseTitleFs = Math.round((isPortrait ? 66 : isSquare ? 62 : 72) * u);
  const titleCss = {
    'keynote-aurora': `font-size:${Math.round(baseTitleFs * 1.04)}px;font-weight:750;line-height:1.08;letter-spacing:-0.032em;background:linear-gradient(135deg, ${theme.text} 28%, ${gradEnd} 130%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;`,
    'neo-brutal': `font-size:${baseTitleFs}px;font-weight:900;line-height:1.08;letter-spacing:-0.03em;text-shadow:${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${sc.palette.shadowColor};`,
    'retro-crt': `font-size:${Math.round(baseTitleFs * 0.92)}px;font-weight:800;line-height:1.12;letter-spacing:-0.015em;text-shadow:${theme.isLight ? 'none' : `0 0 ${Math.round(16 * u)}px ${alphaColor(crtCol, 0.35)}`};`,
  }[sc.style] || `font-size:${baseTitleFs}px;font-weight:900;line-height:1.08;letter-spacing:-0.03em;`;
  const coverTm = normalizeTextMotion(props.textMotion);
  const coverPrefix = sc.style === 'retro-crt' ? `<span style="color:${crtCol};margin-right:${Math.round(10 * u)}px;">&gt;</span>` : '';
  const titleHtml = coverTm
    ? `<div style="font-family:${sc.spec.fontDisplay};color:${theme.text};${sc.style === 'keynote-aurora' ? `font-size:${Math.round(baseTitleFs * 1.04)}px;font-weight:750;line-height:1.08;letter-spacing:-0.032em;` : titleCss}text-align:${textAlign};max-width:${isSplit ? '100%' : '94%'};width:100%;">${coverPrefix}${renderMotionText({
        text: title, lt, u, textMotion: coverTm, align: textAlign, baseDelay: 0.12,
        tokenStyleFn: sc.style === 'keynote-aurora' ? () => `background:linear-gradient(135deg, ${theme.text} 28%, ${gradEnd} 130%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;` : null,
      })}</div>`
    : `<div style="font-family:${sc.spec.fontDisplay};color:${theme.text};${titleCss}text-align:${textAlign};max-width:${isSplit ? '100%' : '94%'};transform:translate3d(0,${lerp(24 * u, 0, titleP).toFixed(1)}px,0) scale(${lerp(0.95, 1, titleP).toFixed(3)});opacity:${clamp(titleP * 1.4).toFixed(3)};">${coverPrefix}${escapeHtml(title)}</div>`;

  const ruleH = sc.style === 'neo-brutal' ? Math.round(5 * u) : sc.style === 'kinetic-neon' ? Math.round(3 * u) : Math.max(1.5, Math.round(2 * u));
  const ruleBg = {
    'kinetic-neon': `linear-gradient(90deg, ${accent}, ${accent2}, ${theme.accent3 || accent})`,
    'keynote-aurora': `linear-gradient(90deg, ${alphaColor(accent, 0.8)}, ${alphaColor(theme.text, 0.14)})`,
    'neo-brutal': sc.palette.border,
    'retro-crt': crtCol,
  }[sc.style] || sc.palette.ruleColor;
  const ruleGlow = sc.style === 'kinetic-neon' || (sc.style === 'retro-crt' && !theme.isLight) ? `box-shadow:0 0 ${Math.round(14 * u)}px ${alphaColor(accent, 0.5)};` : '';
  const ruleMarker = sc.style === 'swiss-editorial'
    ? `<span style="position:absolute;left:0;top:50%;width:${Math.round(88 * u)}px;height:${Math.round(4 * u)}px;background:${accent};transform:translateY(-50%);"></span>`
    : sc.style === 'neo-brutal'
      ? `<span style="position:absolute;left:0;top:50%;width:${Math.round(22 * u)}px;height:${Math.round(12 * u)}px;background:${accent};border:2px solid ${sc.palette.border};transform:translateY(-50%);"></span>`
      : '';
  const ruleSectionHtml = `<div style="width:${effectiveLayout === 'center' ? '76%' : '100%'};display:flex;flex-direction:column;align-items:${flexAlign};gap:${Math.round(10 * u)}px;margin:${Math.round(6 * u)}px 0;"><div style="position:relative;width:100%;height:${ruleH}px;background:${ruleBg};${ruleGlow}transform-origin:${textAlign === 'center' ? 'center center' : 'left center'};transform:scaleX(${ruleProg.toFixed(3)});border-radius:${sc.style === 'kinetic-neon' ? 999 : 0}px;">${ruleMarker}</div>${ruleText ? `<div style="width:100%;display:flex;justify-content:${textAlign === 'center' ? 'center' : 'space-between'};align-items:center;font-family:${sc.spec.fontMono};font-size:${Math.round(18 * u)}px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${sc.palette.kickerColor};transform:translate3d(0,${lerp(8 * u, 0, ruleTextP).toFixed(1)}px,0);opacity:${clamp(ruleTextP * 1.4).toFixed(3)};"><span>${escapeHtml(ruleText)}</span></div>` : ''}</div>`;

  const subHtml = subtitle
    ? `<div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round((isPortrait ? 30 : 28) * u)}px;font-weight:${sc.style === 'neo-brutal' ? 700 : 500};line-height:1.4;color:${theme.muted};text-align:${textAlign};max-width:${isSplit ? '95%' : '84%'};transform:translate3d(0,${lerp(16 * u, 0, subP).toFixed(1)}px,0);opacity:${clamp(subP * 1.35).toFixed(3)};">${escapeHtml(subtitle)}</div>`
    : '';

  const corners = [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']];
  const gridCol = alphaColor(theme.text, theme.isLight ? 0.14 : 0.16);
  const bCol = alphaColor(crtCol, 0.45);
  const bLen = Math.round(28 * u);
  const bThick = Math.max(2, Math.round(2 * u));
  const ambientDecor = {
    'swiss-editorial': `<div style="position:absolute;inset:0;pointer-events:none;border-top:1px solid ${gridCol};border-bottom:1px solid ${gridCol};">${corners.map(([v, h]) => `<span style="position:absolute;${v}:${Math.round(-10 * u)}px;${h}:0;font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;color:${gridCol};">+</span>`).join('')}</div>`,
    'keynote-aurora': `<div style="position:absolute;left:50%;top:46%;width:${Math.round(580 * u)}px;height:${Math.round(320 * u)}px;transform:translate(-50%,-50%) scale(${(1 + 0.05 * Math.sin(lt * 2.2)).toFixed(3)});background:radial-gradient(ellipse at center, ${alphaColor(accent, theme.isLight ? 0.14 : 0.2)} 0%, ${alphaColor(accent2, theme.isLight ? 0.07 : 0.1)} 48%, transparent 74%);filter:blur(${Math.round(28 * u)}px);pointer-events:none;z-index:0;"></div>`,
    'kinetic-neon': `<div style="position:absolute;inset:0;pointer-events:none;z-index:0;">${renderSparkleStar(12, 20, Math.round(22 * u), accent, lt, 0.15)}${renderSparkleStar(88, 26, Math.round(18 * u), accent2, lt, 0.62)}${renderSparkleStar(82, 78, Math.round(20 * u), theme.accent3 || accent, lt, 1.1)}</div>`,
    'retro-crt': `<div style="position:absolute;inset:${Math.round(8 * u)}px;pointer-events:none;z-index:0;">${corners.map(([v, h]) => `<span style="position:absolute;${v}:0;${h}:0;width:${bLen}px;height:${bLen}px;border-${v}:${bThick}px solid ${bCol};border-${h}:${bThick}px solid ${bCol};"></span>`).join('')}</div>`,
    'neo-brutal': `<div style="position:absolute;right:${Math.round(18 * u)}px;top:${Math.round(18 * u)}px;width:${Math.round(44 * u)}px;height:${Math.round(44 * u)}px;background:${accent};border:${Math.round(3 * u)}px solid ${sc.palette.border};box-shadow:${Math.round(5 * u)}px ${Math.round(5 * u)}px 0 ${sc.palette.shadowColor};transform:rotate(${(12 + wiggle(lt, 2, 0.8, 0.2)).toFixed(1)}deg);pointer-events:none;z-index:0;"></div>`,
  }[sc.style] || '';

  const bodyHtml = isSplit
    ? `<div style="position:relative;z-index:1;width:100%;display:flex;flex-direction:${effectiveLayout === 'split-right' ? 'row-reverse' : 'row'};align-items:center;justify-content:center;gap:${Math.round(44 * u)}px;padding:${Math.round(32 * u)}px ${Math.round(24 * u)}px;"><div style="flex:0 0 32%;display:flex;flex-direction:column;align-items:${effectiveLayout === 'split-right' ? 'flex-end' : 'flex-start'};justify-content:center;gap:${Math.round(16 * u)}px;">${chapterHtml}${kickerHtml}</div><div style="width:1px;align-self:stretch;background:${sc.palette.ruleColor};transform:scaleY(${ruleProg.toFixed(3)});transform-origin:top center;"></div><div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:${Math.round(18 * u)}px;">${titleHtml}${ruleSectionHtml}${subHtml}</div></div>`
    : `<div style="position:relative;z-index:1;width:100%;display:flex;flex-direction:column;align-items:${flexAlign};justify-content:center;gap:${Math.round(18 * u)}px;padding:${Math.round(36 * u)}px ${Math.round(24 * u)}px;${effectiveLayout === 'editorial' ? `border-left:${Math.round(4 * u)}px solid ${alphaColor(accent, 0.78)};padding-left:${Math.round(32 * u)}px;` : ''}">${kickerHtml}${chapterHtml}${titleHtml}${ruleSectionHtml}${subHtml}</div>`;

  return `<div class="cp-scene cp-scene-chapter-cover" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;">${ambientDecor}${bodyHtml}</div>`;
}
