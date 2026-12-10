// Pure Canvas 2D compositor & scene renderers for CodePop's WebCodecs high-speed engine
// Zero DOM layout/paint dependency: renders directly into a 2D canvas for 100+ fps VideoEncoder capture.

import {
  clamp, lerp, remap, easeOutCubic, easeInOutCubic,
  spring, popScale, floatWave, wiggle, seededRandom,
} from './spring.mjs';
import { getSafeFrame, tokenizeKineticText, isHighlightToken, stripEmphasis, alphaColor } from './scene-kit.mjs';
import { computeMontageSchedule, pickMontageSlice } from './rhythm.mjs';

function roundRectPath(g, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) * 0.5));
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function contrastInk(hex, darkInk = '#090B12', lightInk = '#FFFFFF') {
  if (typeof hex !== 'string') return lightInk;
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  if (full.length !== 6) return darkInk;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  if (rgb.some(Number.isNaN)) return darkInk;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.45 ? darkInk : lightInk;
}

function wrapTextLines(g, text, maxW) {
  const paragraphs = String(text ?? '').split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const tokens = para.match(/[\u3400-\u9FFF\uF900-\uFAFF]|[^\s\u3400-\u9FFF\uF900-\uFAFF]+|\s+/g) || [para];
    let cur = '';
    for (const tok of tokens) {
      const candidate = cur + tok;
      if (g.measureText(candidate).width > maxW && cur.trim()) {
        lines.push(cur.trimEnd());
        cur = tok.trimStart();
      } else {
        cur = candidate;
      }
    }
    if (cur.trim()) lines.push(cur.trimEnd());
  }
  return lines.length ? lines : [''];
}

export function drawCanvasBg(g, { timeSec, beat, theme, styleConfig: sc, width: W, height: H, u }) {
  const pattern = sc.bgPattern || 'grid';
  const bgGrad = g.createLinearGradient(0, 0, W * 0.4, H);
  bgGrad.addColorStop(0, theme.bgAlt || theme.bg);
  bgGrad.addColorStop(1, theme.bg);
  g.fillStyle = bgGrad;
  g.fillRect(0, 0, W, H);

  if (pattern === 'clean') return;

  if (pattern === 'dots') {
    const step = Math.max(20, Math.round(28 * u));
    const ox = (timeSec * 12) % step;
    const oy = (timeSec * 9) % step;
    g.fillStyle = alphaColor(theme.isLight ? '#111827' : theme.text, 0.14);
    for (let x = ox - step; x < W + step; x += step) {
      for (let y = oy - step; y < H + step; y += step) {
        g.beginPath();
        g.arc(x, y, Math.max(1.5, 2.2 * u), 0, Math.PI * 2);
        g.fill();
      }
    }
    return;
  }

  if (pattern === 'aurora' || pattern === 'grid') {
    const orbs = [
      [W * (0.18 + Math.sin(timeSec * 0.45) * 0.14), H * (0.2 + Math.cos(timeSec * 0.38) * 0.12), Math.max(W, H) * 0.42, theme.accent, 0.28 + beat * 0.12],
      [W * (0.82 + Math.cos(timeSec * 0.42 + 1.2) * 0.14), H * (0.72 + Math.sin(timeSec * 0.36 + 0.8) * 0.14), Math.max(W, H) * 0.38, theme.accent2, 0.24 + beat * 0.1],
    ];
    for (const [ox, oy, r, col, op] of orbs) {
      const rg = g.createRadialGradient(ox, oy, 0, ox, oy, r * (1 + beat * 0.1));
      rg.addColorStop(0, alphaColor(col, theme.isLight ? op * 0.6 : op));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, W, H);
    }
  }

  if (pattern === 'grid' || pattern === 'blueprint') {
    const step = pattern === 'blueprint' ? Math.round(24 * u) : 72;
    const ox = (timeSec * (pattern === 'blueprint' ? 8 : 22)) % step;
    const oy = (timeSec * (pattern === 'blueprint' ? 6 : 16)) % step;
    g.strokeStyle = pattern === 'blueprint' ? alphaColor(theme.accent, 0.14) : theme.grid || 'rgba(255,255,255,0.06)';
    g.lineWidth = 1.2;
    g.beginPath();
    for (let x = ox; x < W; x += step) {
      g.moveTo(x, 0);
      g.lineTo(x, H);
    }
    for (let y = oy; y < H; y += step) {
      g.moveTo(0, y);
      g.lineTo(W, y);
    }
    g.stroke();
  }

  if (pattern === 'scanlines') {
    g.fillStyle = theme.isLight ? 'rgba(17,24,39,0.06)' : 'rgba(0,0,0,0.32)';
    for (let y = 0; y < H; y += 4) g.fillRect(0, y + 3, W, 1);
  }
}

export function drawCanvasMontage(g, ctx) {
  const { scene, lt, duration, theme, safe, styleConfig: sc, pace } = ctx;
  const props = scene.props || {};
  const u = safe.u;
  const cards = (Array.isArray(props.cards) ? props.cards : []).filter((c) => c && typeof c === 'object');
  const list = cards.length ? cards : [{ title: props.title || scene.caption || 'MONTAGE', subtitle: props.subtitle || '', kind: 'poster' }];
  const count = list.length;
  const sceneDur = Math.max(0.1, Number(duration) || 0.1);
  const schedule = computeMontageSchedule(list, sceneDur, { pace });
  const { index: idx, cardLt } = pickMontageSlice(schedule, lt);
  const card = list[idx] || {};
  const rawKind = String(card.kind ?? '').trim().toLowerCase();
  const kind = rawKind === 'neon' || rawKind === 'film' ? rawKind : 'poster';
  const fallbackAccent = kind === 'poster' ? '#E03A2F' : kind === 'neon' ? '#4FD1C5' : '#D8A15C';
  const accent = typeof card.accent === 'string' && card.accent.trim() ? card.accent.trim() : fallbackAccent;
  const title = String(card.title ?? card.text ?? card.label ?? props.title ?? scene.caption ?? 'MONTAGE');
  const subtitle = String(card.subtitle ?? card.sub ?? card.desc ?? props.subtitle ?? '');

  g.save();
  g.beginPath();
  g.rect(safe.left, safe.top, safe.width, safe.height);
  g.clip();
  g.translate(safe.left, safe.top);

  const W = safe.width;
  const H = safe.height;
  const pad = Math.round((safe.isPortrait ? 44 : 38) * u);
  const stripW = Math.round(Math.max(46 * u, W * 0.062));
  const filmInset = kind === 'film' ? stripW + Math.round(18 * u) : 0;
  const contentW = Math.max(1, W - pad * 2 - filmInset * 2);

  if (kind === 'neon') {
    g.fillStyle = '#060912';
    g.fillRect(0, 0, W, H);
    const rg1 = g.createRadialGradient(W * 0.76, H * 0.32, 0, W * 0.76, H * 0.32, W * 0.68);
    rg1.addColorStop(0, alphaColor(accent, 0.42));
    rg1.addColorStop(0.4, alphaColor(accent, 0.14));
    rg1.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg1;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = alphaColor(accent, 0.3);
    g.lineWidth = Math.max(1.5, 2 * u);
    g.beginPath();
    g.arc(W - contentW * 0.12 + contentW * 0.31, -contentW * 0.18 + contentW * 0.31, contentW * 0.31, 0, Math.PI * 2);
    g.stroke();
  } else if (kind === 'film') {
    g.fillStyle = '#211410';
    g.fillRect(0, 0, W, H);
    const vig = g.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.2, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.65)');
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);

    const holeH = Math.round(20 * u);
    const holeGap = Math.round(22 * u);
    for (const sx of [0, W - stripW]) {
      g.fillStyle = '#0C0704';
      g.fillRect(sx, 0, stripW, H);
      g.fillStyle = 'rgba(244,233,216,0.88)';
      for (let y = 0; y < H; y += holeH + holeGap) g.fillRect(sx, y, stripW, holeH);
    }
  } else {
    g.fillStyle = '#F4F1EA';
    g.fillRect(0, 0, W, H);
    const cSz = Math.round(Math.min(W, H) * 0.64);
    g.fillStyle = accent;
    g.beginPath();
    g.arc(W + cSz * 0.12 - cSz * 0.5, -cSz * 0.24 + cSz * 0.5, cSz * 0.5, 0, Math.PI * 2);
    g.fill();
  }

  // Fit & draw title (with optional textMotion mask wipe based on cardLt)
  const textX = pad + filmInset;
  const maxTitleW = contentW * (kind === 'poster' ? 0.76 : 0.9);
  const titleFontFamily = kind === 'film' ? "Georgia, 'Songti SC', serif" : "'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif";
  let fontSize = Math.round(Math.min(contentW * 0.36, 152 * u));
  let lines = [title];
  while (fontSize > Math.round(24 * u)) {
    g.font = `${kind === 'film' ? 700 : 900} ${fontSize}px ${titleFontFamily}`;
    lines = wrapTextLines(g, title, maxTitleW);
    if (lines.length * fontSize * 1.06 <= H * 0.52) break;
    fontSize = Math.floor(fontSize * 0.92);
  }

  const cardTm = card.textMotion ?? props.textMotion;
  const maskProg = cardTm ? easeOutCubic(clamp(cardLt / (cardTm.duration || 0.24), 0, 1)) : 1;

  const lineH = fontSize * 1.04;
  const totalTextH = lines.length * lineH + (subtitle ? Math.round(52 * u) : 0);
  let y = Math.round((H - totalTextH) * 0.5 + fontSize * 0.82);

  if (kind === 'film') {
    g.fillStyle = accent;
    g.fillRect(textX, y - fontSize - Math.round(14 * u), Math.round(64 * u), Math.max(2, Math.round(3 * u)));
  }

  g.save();
  if (cardTm && maskProg < 0.999) {
    g.beginPath();
    g.rect(textX - 10, 0, (maxTitleW + 40) * maskProg, H);
    g.clip();
  }
  g.fillStyle = kind === 'neon' ? '#F8FAFC' : kind === 'film' ? '#F2E6D2' : '#17130F';
  if (kind === 'neon') {
    g.shadowColor = accent;
    g.shadowBlur = Math.round(30 * u);
  }
  g.font = `${kind === 'film' ? 700 : 900} ${fontSize}px ${titleFontFamily}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  for (const ln of lines) {
    g.fillText(ln, textX, y);
    y += lineH;
  }
  g.restore();

  if (subtitle) {
    const subSize = Math.round((safe.isPortrait ? 30 : 25) * u);
    g.font = `${kind === 'film' ? 'italic ' : ''}600 ${subSize}px ${titleFontFamily}`;
    g.fillStyle = kind === 'neon' ? 'rgba(248,250,252,0.74)' : kind === 'film' ? 'rgba(242,230,210,0.68)' : 'rgba(23,19,15,0.68)';
    g.fillText(subtitle, textX, y + Math.round(16 * u), contentW * 0.92);
  }

  // Bottom metadata bar
  const metaY = H - pad;
  const metaSize = Math.round(18 * u);
  if (kind === 'neon') {
    g.fillStyle = alphaColor(accent, 0.5);
    g.fillRect(textX, metaY - Math.round(28 * u), contentW * 0.7, 1.5);
  }
  g.fillStyle = accent;
  g.fillRect(textX, metaY - Math.round(12 * u), Math.round(9 * u), Math.round(9 * u));
  g.font = `700 ${metaSize}px Consolas, ui-monospace, monospace`;
  g.fillStyle = kind === 'neon' ? 'rgba(248,250,252,0.64)' : kind === 'film' ? 'rgba(242,230,210,0.56)' : 'rgba(23,19,15,0.6)';
  const metaLabel = `CARD ${String(idx + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')} · ${kind.toUpperCase()} · ${sc.spec.label.toUpperCase()}`;
  g.fillText(metaLabel, textX + Math.round(20 * u), metaY - Math.round(2 * u));

  g.restore();
}

export function drawCanvasHookBurst(g, ctx) {
  const { scene, lt, beat, theme, safe, styleConfig: sc } = ctx;
  const props = scene.props || {};
  const u = safe.u;
  const isDanger = props.mood === 'alarm' || props.mood === 'danger' || props.alert === true;
  const primaryAccent = props.accent || (isDanger ? theme.danger : theme.accent);
  const badge = props.badge || props.pill || props.eyebrow || props.tag || '';
  const headline = props.headline || props.title || props.text || scene.caption || 'CodePop!';
  const sub = props.sub || props.subtitle || props.subheadline || props.desc || '';
  const cx = safe.left + safe.width * 0.5;
  const cy = safe.top + safe.height * 0.48;

  // Animated concentric shockwave rings
  g.save();
  for (const [idx, phase] of [0, 0.35, 0.72].entries()) {
    const cycle = (lt * 0.72 + phase) % 1;
    const r = lerp(110 * u, (safe.isPortrait ? 440 : 520) * u, easeOutCubic(cycle));
    g.strokeStyle = alphaColor(idx % 2 === 0 ? primaryAccent : theme.accent2, (1 - cycle) * 0.42 * (0.78 + beat * 0.35));
    g.lineWidth = Math.max(1.5, (4.5 - cycle * 3) * u);
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();

  // Badge pill
  let curY = cy - Math.round(145 * u);
  if (badge) {
    const bp = popScale(lt, 0.01);
    const bFont = Math.round(24 * u);
    g.save();
    g.font = `900 ${bFont}px 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif`;
    const bw = g.measureText(badge).width + Math.round(52 * u);
    const bh = Math.round(48 * u);
    g.translate(cx, curY);
    g.scale(bp * (1 + beat * 0.04), bp * (1 + beat * 0.04));
    g.globalAlpha = clamp(bp * 1.5, 0, 1);
    roundRectPath(g, -bw * 0.5, -bh * 0.5, bw, bh, sc.style === 'neo-brutal' ? Math.round(10 * u) : bh * 0.5);
    g.fillStyle = primaryAccent;
    g.fill();
    if (sc.style === 'neo-brutal') {
      g.lineWidth = Math.max(2, 3 * u);
      g.strokeStyle = sc.palette.border;
      g.stroke();
    }
    g.fillStyle = contrastInk(primaryAccent);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(badge, 0, 1);
    g.restore();
    curY += Math.round(92 * u);
  }

  // Headline tokens (staggered spring pop)
  const tokens = tokenizeKineticText(headline);
  const hFont = Math.round((safe.isPortrait ? (tokens.length > 9 ? 68 : 80) : 74) * u);
  g.font = `900 ${hFont}px 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif`;
  const maxW = safe.width * 0.92;
  const rows = [];
  let row = [];
  let rowW = 0;
  const spaceW = Math.round(10 * u);
  for (const tok of tokens) {
    if (tok.lineBreak) {
      if (row.length) rows.push({ items: row, width: rowW });
      row = [];
      rowW = 0;
      continue;
    }
    const clean = stripEmphasis(tok.text);
    const isHi = isHighlightToken(tok.text);
    const padX = isHi ? Math.round(28 * u) : 0;
    const tw = g.measureText(clean).width + padX;
    if (row.length && rowW + spaceW + tw > maxW) {
      rows.push({ items: row, width: rowW });
      row = [{ text: clean, isHi, w: tw }];
      rowW = tw;
    } else {
      rowW += (row.length ? spaceW : 0) + tw;
      row.push({ text: clean, isHi, w: tw });
    }
  }
  if (row.length) rows.push({ items: row, width: rowW });

  let wordIdx = 0;
  const lineStep = Math.round(hFont * 1.24);
  for (const r of rows) {
    let x = cx - r.width * 0.5;
    for (const item of r.items) {
      const idx = wordIdx++;
      const delay = 0.06 + idx * 0.06;
      const p = spring(lt, { stiffness: 260, damping: 22, delay });
      const ty = lerp(24 * u, 0, p) + floatWave(lt, 2.5 * u, 1.1, idx * 0.65);
      const scVal = lerp(0.9, 1, p) * (item.isHi ? 1 + beat * 0.04 : 1);
      g.save();
      g.translate(x + item.w * 0.5, curY + ty);
      g.scale(scVal, scVal);
      g.globalAlpha = clamp(p * 1.5, 0, 1);
      if (item.isHi) {
        roundRectPath(g, -item.w * 0.5, -hFont * 0.58, item.w, hFont * 1.16, Math.round(14 * u));
        g.fillStyle = primaryAccent;
        g.fill();
        g.fillStyle = contrastInk(primaryAccent);
      } else {
        g.fillStyle = theme.text;
        g.shadowColor = sc.style === 'neo-brutal' ? sc.palette.shadowColor : theme.shadow;
        g.shadowOffsetX = sc.style === 'neo-brutal' ? Math.round(3 * u) : 0;
        g.shadowOffsetY = sc.style === 'neo-brutal' ? Math.round(3 * u) : Math.round(6 * u);
        g.shadowBlur = sc.style === 'neo-brutal' ? 0 : Math.round(18 * u);
      }
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(item.text, 0, 0);
      g.restore();
      x += item.w + spaceW;
    }
    curY += lineStep;
  }

  // Animated accent underline
  const ulP = easeOutCubic(remap(lt, 0.35, 1.0));
  const ulW = Math.round(340 * u * ulP);
  if (ulW > 2) {
    g.save();
    g.strokeStyle = primaryAccent;
    g.lineWidth = Math.max(3, Math.round(6 * u));
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - ulW * 0.5, curY - Math.round(14 * u));
    g.lineTo(cx + ulW * 0.5, curY - Math.round(14 * u));
    g.stroke();
    g.restore();
  }

  // Subheadline card
  if (sub) {
    const subP = spring(lt, { stiffness: 210, damping: 18, delay: 0.3 });
    const sFont = Math.round((safe.isPortrait ? 26 : 24) * u);
    g.save();
    g.font = `700 ${sFont}px 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif`;
    const subLines = wrapTextLines(g, sub, safe.width * 0.82);
    const boxW = Math.min(safe.width * 0.92, Math.max(...subLines.map((l) => g.measureText(l).width)) + Math.round(52 * u));
    const boxH = subLines.length * Math.round(sFont * 1.42) + Math.round(28 * u);
    const sy = curY + Math.round(42 * u) + boxH * 0.5 + lerp(24 * u, 0, subP);
    g.translate(cx, sy);
    g.scale(lerp(0.94, 1, subP), lerp(0.94, 1, subP));
    g.globalAlpha = clamp(subP * 1.4, 0, 1);
    roundRectPath(g, -boxW * 0.5, -boxH * 0.5, boxW, boxH, Math.round(16 * u));
    g.fillStyle = sc.palette.surfaceStrong;
    g.fill();
    g.lineWidth = Math.max(1.5, 2 * u);
    g.strokeStyle = sc.palette.border;
    g.stroke();
    g.fillStyle = theme.text;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const startY = -((subLines.length - 1) * sFont * 1.42) * 0.5;
    subLines.forEach((ln, li) => g.fillText(ln, 0, startY + li * sFont * 1.42));
    g.restore();
  }
}

export function drawCanvasCaptionsAndHud(g, {
  plan, scene, index, timeSec, lt, duration, beat, theme, styleConfig: sc, safe, width: W, height: H, totalDuration,
}) {
  const u = safe.u;
  const meta = plan?.meta || {};

  // Bottom beat waveform bars
  if (meta.showWaveform !== false) {
    const barCount = safe.isPortrait ? 28 : 40;
    const waveW = safe.width;
    const step = waveW / barCount;
    const baseY = safe.captionTop - Math.round(26 * u);
    for (let i = 0; i < barCount; i++) {
      const h = (8 + (0.25 + 0.75 * Math.abs(Math.sin(i * 0.48 + timeSec * 5.4))) * (12 + beat * 28)) * u;
      g.fillStyle = [theme.accent, theme.accent2, theme.accent3][i % 3];
      g.globalAlpha = 0.72;
      roundRectPath(g, safe.left + i * step + step * 0.16, baseY - h * 0.5, step * 0.68, Math.max(4, h * 0.5), 3 * u);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  // Caption pill
  const rawText = String(scene.caption || '').trim();
  if (meta.showCaptions !== false && rawText) {
    const enterP = spring(lt, { stiffness: 300, damping: 18, delay: 0.04 });
    const fontSize = Math.round((safe.isPortrait ? 31 : 28) * u);
    g.save();
    g.font = `900 ${fontSize}px 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif`;
    const maxW = W - safe.captionLeft - safe.captionRight - Math.round(48 * u);
    const lines = wrapTextLines(g, rawText, maxW).slice(0, 2);
    const textW = Math.max(...lines.map((l) => g.measureText(l).width));
    const padX = Math.round(26 * u);
    const padY = Math.round(14 * u);
    const boxW = Math.min(W - safe.captionLeft - safe.captionRight, textW + padX * 2);
    const boxH = lines.length * Math.round(fontSize * 1.35) + padY * 2;
    const cx = safe.captionLeft + (W - safe.captionLeft - safe.captionRight) * 0.5;
    const cy = safe.captionTop + boxH * 0.5 + lerp(22 * u, 0, enterP);
    g.translate(cx, cy);
    g.scale(lerp(0.92, 1, enterP), lerp(0.92, 1, enterP));
    g.globalAlpha = clamp(enterP * 1.5, 0, 1);
    roundRectPath(g, -boxW * 0.5, -boxH * 0.5, boxW, boxH, Math.round(18 * u));
    g.fillStyle = sc.palette.captionHighlightBg || theme.accent;
    g.fill();
    g.lineWidth = Math.max(1.5, 2 * u);
    g.strokeStyle = sc.palette.captionBorder || theme.accent2;
    g.stroke();
    g.fillStyle = sc.palette.captionHighlightText || contrastInk(theme.accent);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const startY = -((lines.length - 1) * fontSize * 1.35) * 0.5;
    lines.forEach((ln, li) => g.fillText(ln, 0, startY + li * fontSize * 1.35));
    g.restore();
  }

  // Top progress bar & brand chip
  if (meta.showProgress !== false) {
    const barTop = Math.round((safe.isPortrait ? 20 : 18) * u);
    const sidePad = Math.round((safe.isPortrait ? 40 : 48) * u);
    const barW = W - sidePad * 2;
    const barH = Math.max(5, Math.round(7 * u));
    const pct = clamp(timeSec / Math.max(0.1, totalDuration), 0, 1);

    roundRectPath(g, sidePad, barTop, barW, barH, barH * 0.5);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fill();

    if (pct > 0.002) {
      const grad = g.createLinearGradient(sidePad, 0, sidePad + barW, 0);
      grad.addColorStop(0, theme.accent);
      grad.addColorStop(0.5, theme.accent2);
      grad.addColorStop(1, theme.accent3);
      roundRectPath(g, sidePad, barTop, Math.max(barH, barW * pct), barH, barH * 0.5);
      g.fillStyle = grad;
      g.fill();
    }

    const brand = meta.brand || meta.title || 'CodePop';
    const chipY = barTop + Math.round(22 * u);
    const chipFont = Math.round(19 * u);
    g.save();
    g.font = `800 ${chipFont}px Consolas, ui-monospace, monospace`;
    const cw = Math.min(barW * 0.55, g.measureText(brand).width + Math.round(42 * u));
    const ch = Math.round(34 * u);
    roundRectPath(g, sidePad, chipY, cw, ch, ch * 0.5);
    g.fillStyle = 'rgba(10,12,24,0.72)';
    g.fill();
    g.strokeStyle = alphaColor(theme.accent, 0.55);
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = theme.accent;
    g.beginPath();
    g.arc(sidePad + Math.round(16 * u), chipY + ch * 0.5, Math.round(4.5 * u), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#F8FAFC';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(brand, sidePad + Math.round(28 * u), chipY + ch * 0.5 + 1, cw - Math.round(36 * u));
    g.restore();
  }

  // Optional chapter tag
  if (meta.chapterTag) {
    const label = String(scene?.props?.kicker || scene.type || 'scene').toUpperCase();
    const total = Math.max(1, (plan?.scenes || []).length);
    const tagY = safe.captionTop - Math.round(12 * u);
    g.save();
    g.font = `700 ${Math.round(14 * u)}px Consolas, ui-monospace, monospace`;
    g.fillStyle = alphaColor(theme.muted || '#CBD5E1', 0.78);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillText(`${String(index + 1).padStart(2, '0')} · ${label}`, safe.captionLeft, tagY);
    g.textAlign = 'right';
    g.fillText(`STYLE ${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, W - safe.captionRight, tagY);
    g.restore();
  }
}

export function compositeSceneWithTransition(mainCtx, sceneCanvas, { scene, index, lt, duration, theme, width: W, height: H, totalScenes }) {
  const rawTr = String(scene.transition || '').toLowerCase();
  const tr = index === 0 && (!rawTr || rawTr === 'none') ? 'pop-zoom' : (rawTr || 'pop-zoom');
  const enterDur = tr === 'none' ? 0 : (['iris-circle', 'curtain-split', 'blur-morph', 'mask-wipe'].includes(tr) ? 0.34 : (tr === 'flash' || tr === 'flash-burst' ? 0.22 : (tr === 'whip-pan' ? 0.2 : 0.28)));
  const u = enterDur > 0 ? clamp(lt / enterDur, 0, 1) : 1;

  mainCtx.save();
  let overlayFn = null;

  if (tr !== 'none' && lt < enterDur) {
    if (tr === 'whip-pan') {
      const e = easeOutCubic(u);
      mainCtx.globalAlpha = clamp(0.55 + e * 0.45, 0, 1);
      mainCtx.translate(lerp(W * 0.18, 0, e), 0);
      const blurPx = 18 * Math.sin(Math.PI * u);
      if (blurPx > 0.5) mainCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
    } else if (tr === 'zoom-blur' || tr === 'blur-morph') {
      const e = easeOutCubic(u);
      const sc = lerp(tr === 'zoom-blur' ? 1.18 : 1.08, 1, e);
      mainCtx.globalAlpha = clamp(0.25 + e * 0.75, 0, 1);
      mainCtx.translate(W * 0.5, H * 0.5);
      mainCtx.scale(sc, sc);
      mainCtx.translate(-W * 0.5, -H * 0.5);
      const blurPx = lerp(tr === 'zoom-blur' ? 14 : 18, 0, e);
      if (blurPx > 0.5) mainCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
    } else if (tr === 'mask-wipe') {
      const e = easeInOutCubic(u);
      mainCtx.beginPath();
      mainCtx.rect(0, 0, W * e, H);
      mainCtx.clip();
      overlayFn = () => {
        mainCtx.fillStyle = alphaColor(theme.accent2, (1 - u) * 0.85);
        mainCtx.fillRect(W * e - 8, 0, 16, H);
      };
    } else if (tr === 'iris-circle') {
      const r = lerp(24, Math.hypot(W * 0.5, H * 0.5) + 4, easeOutCubic(u));
      mainCtx.beginPath();
      mainCtx.arc(W * 0.5, H * 0.5, r, 0, Math.PI * 2);
      mainCtx.clip();
    } else if (tr === 'flash' || tr === 'flash-burst') {
      const sc = lerp(1.03, 1, easeOutCubic(clamp(lt / 0.22, 0, 1)));
      mainCtx.translate(W * 0.5, H * 0.5);
      mainCtx.scale(sc, sc);
      mainCtx.translate(-W * 0.5, -H * 0.5);
      overlayFn = () => {
        const op = lerp(0.95, 0, easeOutCubic(clamp((lt - 0.03) / 0.18, 0, 1)));
        if (op > 0.01) {
          mainCtx.fillStyle = `rgba(255,255,255,${op.toFixed(3)})`;
          mainCtx.fillRect(0, 0, W, H);
        }
      };
    } else if (tr === 'wipe-slide') {
      const e = easeOutCubic(u);
      mainCtx.globalAlpha = clamp(u * 1.9, 0.15, 1);
      mainCtx.translate(lerp(W * 0.24, 0, e), 0);
    } else if (tr === 'glitch') {
      const dx = (seededRandom(Math.floor(lt * 60) + index * 31) - 0.5) * 34 * (1 - u);
      const dy = (seededRandom(Math.floor(lt * 60) + index * 97 + 7) - 0.5) * 14 * (1 - u);
      mainCtx.translate(dx, dy);
    } else if (tr === 'flash-drop') {
      const sp = spring(lt, { stiffness: 420, damping: 16 });
      const sc = lerp(1.12, 1, sp);
      mainCtx.translate(W * 0.5, H * 0.5 + lerp(-70, 0, sp));
      mainCtx.scale(sc, sc);
      mainCtx.translate(-W * 0.5, -H * 0.5);
      overlayFn = () => {
        const op = Math.pow(1 - u, 1.8) * 0.65;
        if (op > 0.01) {
          mainCtx.fillStyle = `rgba(255,255,255,${op.toFixed(3)})`;
          mainCtx.fillRect(0, 0, W, H);
        }
      };
    } else {
      // pop-zoom / curtain-split fallback
      const sp = spring(lt, { stiffness: 360, damping: 18 });
      const sc = lerp(index === 0 ? 0.9 : 1.12, 1, sp);
      mainCtx.globalAlpha = clamp(u * 2.4, 0.2, 1);
      mainCtx.translate(W * 0.5, H * 0.5);
      mainCtx.scale(sc, sc);
      mainCtx.translate(-W * 0.5, -H * 0.5);
    }
  } else if (tr !== 'none' && duration - lt < 0.1 && index < totalScenes - 1) {
    const outU = clamp((duration - lt) / 0.1, 0, 1);
    const sc = lerp(0.975, 1, outU);
    mainCtx.globalAlpha = lerp(0.86, 1, outU);
    mainCtx.translate(W * 0.5, H * 0.5);
    mainCtx.scale(sc, sc);
    mainCtx.translate(-W * 0.5, -H * 0.5);
  }

  mainCtx.drawImage(sceneCanvas, 0, 0);
  mainCtx.restore();

  if (overlayFn) {
    mainCtx.save();
    overlayFn();
    mainCtx.restore();
  }
}
