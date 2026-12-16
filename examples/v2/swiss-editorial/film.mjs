// 《秩序 / ORDER》 — Swiss editorial print study.
// Warm paper, ink black, one vermillion accent; architectural grid, restrained type motion.
// Four "pages" revealed top-down like a press sheet. render(t) is a pure function of time.

import {
  clamp, lerp, easeOutCubic, easeInOutCubic,
  drawPaperTexture, applyFilmGrainAndVignette,
} from '@waitaoxiao985/codepop';

export const meta = { width: 1080, height: 2060, fps: 30, duration: 12, title: 'swiss-editorial' };

// Sparse print-room foley: page turns + ticks. Built-in synthesis, no external files.
export const audio = { tracks: [
  { type: 'sfx', sfx: 'page', start: 0.05, gain: 0.32, duration: 1.2 },
  { type: 'sfx', sfx: 'tick', start: 0.65, gain: 0.18, duration: 0.4 },
  { type: 'sfx', sfx: 'page', start: 3.2, gain: 0.3, duration: 1.2 },
  { type: 'sfx', sfx: 'tick', start: 4.25, gain: 0.16, duration: 0.4 },
  { type: 'sfx', sfx: 'page', start: 6.7, gain: 0.3, duration: 1.2 },
  { type: 'sfx', sfx: 'tick', start: 7.6, gain: 0.16, duration: 0.4 },
  { type: 'sfx', sfx: 'page', start: 9.8, gain: 0.3, duration: 1.2 },
  { type: 'sfx', sfx: 'ding', start: 10.9, gain: 0.12, duration: 1.0 },
] };

const M = 96;
const CW = 1080 - M * 2;
const PAPER = '#F2EDE4';
const INK = '#171512';
const RED = '#D93A26';
const MUTED = '#8B8378';
const HAIR = 'rgba(23, 21, 18, 0.16)';
const SANS = '"Helvetica Neue", Helvetica, Arial, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const SERIF = 'Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif';
const PAGE_STARTS = [0, 3.2, 6.7, 9.8];

const seg = (a, b, t) => clamp((t - a) / (b - a), 0, 1);
const smooth = (a, b, t) => { const x = seg(a, b, t); return x * x * (3 - 2 * x); };
const reveal = (a, b, t) => easeOutCubic(seg(a, b, t));

function tracked(g, text, x, y, tracking) {
  let cx = x;
  for (const ch of text) {
    g.fillText(ch, cx, y);
    cx += g.measureText(ch).width + tracking;
  }
  return cx;
}

function trackedWidth(g, text, tracking) {
  let w = 0;
  for (const ch of text) w += g.measureText(ch).width + tracking;
  return Math.max(0, w - tracking);
}

function trackedRight(g, text, xRight, y, tracking) {
  const w = trackedWidth(g, text, tracking);
  return tracked(g, text, xRight - w, y, tracking);
}

/** Baseline-masked line reveal: the line rises out of its own type box. */
function masked(g, text, x, y, font, color, p, align = 'left', tracking = 0) {
  if (p <= 0.001) return;
  g.save();
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  const px = Number((font.match(/(\d+(?:\.\d+)?)px/) || [0, 64])[1]);
  const width = (tracking ? trackedWidth(g, text, tracking) : g.measureText(text).width) + 24;
  const bx = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  g.beginPath();
  g.rect(bx - 12, y - px * 0.98, width + 24, px * 1.26);
  g.clip();
  const dy = (1 - p) * px * 1.24;
  if (tracking) {
    g.save();
    g.translate(0, dy);
    tracked(g, text, x, y, tracking);
    g.restore();
  } else {
    g.fillText(text, x, y + dy);
  }
  g.restore();
}

/** Greedy CJK-aware wrap (wrapText splits on spaces only). */
function cjkLines(g, text, maxWidth, font) {
  const prev = g.font;
  g.font = font;
  const lines = [];
  let line = '';
  for (const ch of String(text)) {
    const candidate = line + ch;
    if (g.measureText(candidate).width <= maxWidth || !line) line = candidate;
    else { lines.push(line); line = ch; }
  }
  if (line) lines.push(line);
  g.font = prev;
  return lines;
}

function folio(g, num, alpha = 0.12) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = INK;
  g.font = `800 150px ${SANS}`;
  g.textAlign = 'right';
  g.fillText(num, 1080 - M, 1980);
  g.restore();
}

/** Opaque paper stock: base tone + fiber texture. Each page repaints it so wipes cover cleanly. */
function paperBase(g) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, 1080, 2060);
  drawPaperTexture(g, 1080, 2060, { tone: PAPER, fiberAlpha: 0.06, seed: 11 });
}

function drawCover(g, t) {
  paperBase(g);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = `600 26px ${SANS}`;
  g.fillStyle = INK;
  tracked(g, 'CODEPOP QUARTERLY', M, 152, 6);

  g.font = `500 21px ${SANS}`;
  g.fillStyle = MUTED;
  g.textAlign = 'right';
  trackedRight(g, 'NO. 02 — 2026', 1080 - M, 150, 2.6);
  g.textAlign = 'left';

  g.fillStyle = INK;
  g.fillRect(M, 186, CW, 2);

  g.font = `500 15px ${SANS}`;
  g.fillStyle = MUTED;
  tracked(g, 'A JOURNAL OF CODE, TYPE & MOTION', M, 232, 3.2);

  const barH = reveal(0.15, 0.85, t) * 420;
  if (barH > 0.5) {
    g.fillStyle = RED;
    g.fillRect(M, 300, 14, barH);
  }

  masked(g, '秩序', M - 8, 900, `800 340px ${SANS}`, INK, reveal(0.35, 1.15, t));
  masked(g, 'ORDER', M + 2, 1000, `700 92px ${SANS}`, RED, reveal(0.65, 1.35, t), 'left', 20);
  masked(g, '一部关于网格、留白与节奏的作品', M + 2, 1072, `400 24px ${SANS}`, MUTED, reveal(1.0, 1.6, t));

  const cr = reveal(0.95, 1.75, t) * 168;
  if (cr > 0.5) {
    g.beginPath();
    g.arc(792, 1300, cr, 0, Math.PI * 2);
    g.fillStyle = RED;
    g.fill();
  }

  const metaP = reveal(1.2, 1.8, t);
  g.globalAlpha = metaP;
  const cols = [
    ['CODE-FIRST', '不是模板，是作品'],
    ['ISSUE 02', '2026 · 12 SEC'],
    ['TYPE', 'SYSTEM SANS + SERIF'],
  ];
  cols.forEach(([key, value], i) => {
    const x = M + i * 296;
    g.fillStyle = HAIR;
    g.fillRect(x, 1710, 240, 1);
    g.fillStyle = INK;
    g.font = `600 18px ${SANS}`;
    tracked(g, key, x, 1762, 2.2);
    g.fillStyle = MUTED;
    g.font = `400 16px ${SANS}`;
    g.fillText(value, x, 1798);
  });
  g.globalAlpha = 1;

  folio(g, '01');
}

function drawSpread(g, t) {
  paperBase(g);
  const headP = reveal(3.25, 3.8, t);
  g.globalAlpha = headP;
  g.fillStyle = INK;
  g.font = `700 36px ${SANS}`;
  g.textAlign = 'left';
  g.fillText('网格作为秩序', M, 180);
  g.font = `500 18px ${SANS}`;
  g.fillStyle = MUTED;
  g.textAlign = 'right';
  trackedRight(g, '02 — GRID', 1080 - M, 178, 2.4);
  g.textAlign = 'left';
  g.globalAlpha = 1;

  g.fillStyle = INK;
  g.fillRect(M, 214, CW * headP, 2);

  const colX = [M, M + 324, M + 648];
  const colW = 240;
  colX.forEach((x, i) => {
    const p = reveal(3.35 + i * 0.12, 4.15 + i * 0.12, t);
    g.fillStyle = HAIR;
    g.fillRect(x, 270, 1, 1290 * p);
  });

  const titles = [['GRID', '网格'], ['AIR', '留白'], ['RHYTHM', '节奏']];
  const bodies = [
    '栏宽、边距与基线构成看不见的骨架。规则先于装饰，结构先于风格。',
    '留白不是空白，是让眼睛休息的节奏。呼吸发生在字与字之间。',
    '动效只做一件事：让秩序被看见。克制，比炫技更难。',
  ];
  titles.forEach(([en, zh], i) => {
    const x = colX[i];
    const p = reveal(3.5 + i * 0.12, 4.2 + i * 0.12, t);
    g.globalAlpha = p;
    g.fillStyle = INK;
    g.font = `700 46px ${SANS}`;
    tracked(g, en, x, 350, 3);
    g.fillStyle = RED;
    g.font = `500 19px ${SANS}`;
    g.fillText(zh, x, 392);

    const font = `400 17px ${SANS}`;
    const lines = cjkLines(g, bodies[i], colW, font);
    g.font = font;
    lines.forEach((line, li) => {
      const lp = reveal(3.9 + i * 0.12 + li * 0.05, 4.5 + i * 0.12 + li * 0.05, t);
      g.globalAlpha = lp;
      g.fillStyle = 'rgba(23, 21, 18, 0.78)';
      g.fillText(line, x, 456 + li * 30);
    });
  });
  g.globalAlpha = 1;

  const quote = '留白不是空，是让秩序呼吸。';
  const qp = reveal(4.5, 5.5, t);
  g.save();
  g.beginPath();
  g.rect(M, 1070, CW * qp, 100);
  g.clip();
  g.font = `400 58px ${SERIF}`;
  g.fillStyle = INK;
  g.textAlign = 'left';
  g.fillText(quote, M, 1150);
  g.restore();
  if (qp > 0.001) {
    g.fillStyle = RED;
    g.fillRect(M, 1174, 380 * qp, 4);
  }

  const dp = reveal(5.2, 6.0, t);
  if (dp > 0.001) {
    g.globalAlpha = dp;
    g.strokeStyle = RED;
    g.lineWidth = 3;
    g.strokeRect(744, 1260, 180, 180);
    const bx = 744 + 180 * easeInOutCubic(seg(5.3, 6.4, t));
    g.fillStyle = INK;
    g.beginPath();
    g.arc(bx, 1260, 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = MUTED;
    g.font = `500 14px ${SANS}`;
    g.fillText('A', 744, 1242);
    g.fillText('B', 924, 1242);
    g.globalAlpha = 1;
  }

  folio(g, '02');
}

function drawDiagram(g, t) {
  paperBase(g);
  const gp = reveal(6.75, 7.4, t);
  g.strokeStyle = 'rgba(23, 21, 18, 0.12)';
  g.lineWidth = 1;
  for (let i = 0; i <= 6; i++) {
    const x = M + i * 148;
    g.beginPath();
    g.moveTo(x, 300);
    g.lineTo(x, 300 + 1300 * gp);
    g.stroke();
  }
  for (let j = 0; j <= 8; j++) {
    const y = 300 + j * 160;
    g.beginPath();
    g.moveTo(M, y);
    g.lineTo(M + CW, y);
    g.stroke();
  }

  g.save();
  g.globalAlpha = 0.07 * gp;
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.font = `800 620px ${SANS}`;
  g.textAlign = 'right';
  g.strokeText('03', 900, 960);
  g.restore();

  const sp = easeInOutCubic(seg(7.0, 8.0, t));
  const sx = lerp(220, 360, sp);
  const sy = lerp(600, 740, sp);
  g.fillStyle = INK;
  g.fillRect(sx, sy, 320, 320);

  const cr = reveal(7.3, 8.2, t) * 138;
  if (cr > 0.5) {
    g.beginPath();
    g.arc(720, 900, cr, 0, Math.PI * 2);
    g.fillStyle = RED;
    g.fill();
  }

  const lp = reveal(7.6, 8.6, t);
  if (lp > 0.001) {
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + (720 - sx) * lp, sy + (900 - sy) * lp);
    g.stroke();
  }

  g.fillStyle = PAPER;
  g.font = `700 16px ${SANS}`;
  g.fillText('A', sx + 14, sy + 30);
  g.fillStyle = PAPER;
  g.fillText('B', 706, 890);

  const cp = reveal(8.0, 8.8, t);
  g.fillStyle = INK;
  g.fillRect(M, 1720, CW * cp, 2);
  masked(g, 'FIG. 1 — 秩序不是限制，是关系。', M, 1782, `400 26px ${SERIF}`, INK, cp);

  folio(g, '03');
}

function drawColophon(g, t) {
  paperBase(g);
  const r = 86 * easeOutCubic(seg(9.9, 10.6, t));
  if (r > 0.5) {
    g.beginPath();
    g.arc(840, 520, r, 0, Math.PI * 2);
    g.fillStyle = RED;
    g.fill();
  }

  const p = reveal(10.0, 10.7, t);
  g.globalAlpha = p;
  g.fillStyle = INK;
  g.font = `700 48px ${SANS}`;
  g.textAlign = 'left';
  tracked(g, 'PRINTED IN CODE', M, 760, 5);
  g.fillStyle = MUTED;
  g.font = `400 20px ${SANS}`;
  const lines = [
    'CODEPOP QUARTERLY — ISSUE 02',
    '1080 × 2060 / 30 FPS / 12 SEC',
    'INK #171512 · PAPER #F2EDE4 · ACCENT #D93A26',
    'TYPE: SYSTEM SANS + SERIF',
    'ENGINE: CODE-FIRST / ZERO TEMPLATES',
  ];
  lines.forEach((line, i) => g.fillText(line, M, 830 + i * 38));
  g.fillStyle = HAIR;
  g.fillRect(M, 1080, CW * p, 1);
  g.globalAlpha = 1;

  masked(g, '秩序，然后自由。', M, 1250, `400 78px ${SERIF}`, INK, reveal(10.35, 11.1, t));
  const rp = reveal(10.9, 11.6, t);
  g.fillStyle = RED;
  g.fillRect(M, 1300, CW * rp, 4);

  g.fillStyle = MUTED;
  g.font = `500 16px ${SANS}`;
  tracked(g, 'CODEPOP — 2026', M, 1920, 3);

  folio(g, '04');
}

const PAGE_DRAWERS = [drawCover, drawSpread, drawDiagram, drawColophon];

export function mount(root, ctx) {
  const canvas = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(canvas);
  ctx.canvas = canvas;
  ctx.g = canvas.getContext('2d');
}

export function render(t, ctx) {
  const g = ctx.g;
  const W = ctx.width;
  const H = ctx.height;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  drawPaperTexture(g, W, H, { tone: PAPER, fiberAlpha: 0.06, seed: 11 });

  let page = 0;
  for (let i = 0; i < PAGE_STARTS.length; i++) if (t >= PAGE_STARTS[i]) page = i;
  const start = PAGE_STARTS[page];
  const wipe = page === 0 ? smooth(0.0, 0.55, t) : smooth(start, start + 0.5, t);
  const yCut = H * wipe;

  if (page > 0) PAGE_DRAWERS[page - 1](g, t);
  g.save();
  g.beginPath();
  g.rect(0, 0, W, yCut);
  g.clip();
  PAGE_DRAWERS[page](g, t);
  g.restore();

  if (page > 0 && wipe > 0.002 && wipe < 0.998) {
    g.fillStyle = RED;
    g.fillRect(0, yCut - 2, W, 4);
  }

  applyFilmGrainAndVignette(g, W, H, t, { grain: 0.022, vignette: 0.1 });
}
