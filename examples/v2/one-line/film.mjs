// 《一条线，三次升级》 — a free Code-First film (no JSON scene slots, no fixed world).
// One line never leaves the frame; its medium is promoted three times:
// graphite on paper -> wire on blueprint -> light on black. No cuts, only crossfades.
// render(t) is a pure function of time; zero Math.random() / Date.now().

import {
  clamp, lerp, easeInOutCubic, createLogCamera,
  drawPaperTexture, drawChalkStroke, applyHalation, applyFilmGrainAndVignette,
} from '@waitaoxiao985/codepop';

export const meta = { width: 1920, height: 1080, fps: 30, duration: 8, title: 'one-line' };

const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix3 = (c1, c2, c3, w1, w2, w3) => {
  const s = w1 + w2 + w3 || 1;
  const r = Math.round((c1[0] * w1 + c2[0] * w2 + c3[0] * w3) / s);
  const g = Math.round((c1[1] * w1 + c2[1] * w2 + c3[1] * w3) / s);
  const b = Math.round((c1[2] * w1 + c2[2] * w2 + c3[2] * w3) / s);
  return `rgb(${r},${g},${b})`;
};

const PAPER = hex('#F4EFE6');
const BLUE = hex('#0B2A6B');
const BLACK = hex('#04060C');

export function mount(root, ctx) {
  const canvas = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(canvas);
  ctx.canvas = canvas;
  ctx.g = canvas.getContext('2d');
  ctx.cam = createLogCamera({ s0: 1, s1: 1.06, width: ctx.width, height: ctx.height });
}

export function render(t, ctx) {
  const { g, width: W, height: H, duration: T } = ctx;
  const p = clamp(t / T, 0, 1);

  // Three freely-chosen media, crossfaded (no hard switches).
  const w1 = 1 - smooth(0.30, 0.42, p);
  const w2 = smooth(0.30, 0.42, p) * (1 - smooth(0.62, 0.74, p));
  const w3 = smooth(0.62, 0.74, p);

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = mix3(PAPER, BLUE, BLACK, w1, w2, w3);
  g.fillRect(0, 0, W, H);

  // Subtle continuous push-in (log camera), scene drawn under transform.
  const s = ctx.cam.eval(easeInOutCubic(p)).s;
  g.save();
  g.translate(W * 0.5, H * 0.5);
  g.scale(s, s);
  g.translate(-W * 0.5, -H * 0.5);

  if (w1 > 0.01) {
    g.globalAlpha = w1;
    drawPaperTexture(g, W, H, { tone: '#F4EFE6', fiberAlpha: 0.10, seed: 3 });
  }
  if (w2 > 0.01) {
    g.globalAlpha = w2 * 0.5;
    g.strokeStyle = 'rgba(120,170,255,0.35)';
    g.lineWidth = 1;
    for (let x = 0; x <= W; x += 80) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += 80) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  }

  // The motif: one horizontal line, revealed left->right, medium changes with the act.
  const reveal = clamp(t / 1.2, 0, 1);
  const x0 = W * 0.12, x1 = W * 0.88, yMid = H * 0.5;
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    pts.push({ x: lerp(x0, x1, u), y: yMid + Math.sin(u * Math.PI * 2 + p * 1.5) * 10 });
  }
  if (w1 > 0.01) {
    g.globalAlpha = w1;
    drawChalkStroke(g, pts, { progress: reveal, color: '#2A2A2E', lineWidth: 11, t, fps: 12, seed: 7, grainAmount: 0.8 });
  }
  if (w2 > 0.01) {
    g.globalAlpha = w2;
    g.strokeStyle = '#64E3F6'; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath();
    const n = Math.max(2, Math.floor(reveal * pts.length));
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n; i++) g.lineTo(pts[i].x, pts[i].y);
    g.stroke();
  }
  if (w3 > 0.01) {
    g.globalAlpha = w3;
    g.strokeStyle = '#EAFFFF'; g.lineWidth = 5; g.lineCap = 'round';
    g.shadowColor = 'rgba(120,240,255,0.9)'; g.shadowBlur = 28;
    g.beginPath();
    const n = Math.max(2, Math.floor(reveal * pts.length));
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n; i++) g.lineTo(pts[i].x, pts[i].y);
    g.stroke();
    g.shadowBlur = 0;
  }
  g.restore();

  // Optical post in screen space.
  g.globalAlpha = 1;
  if (w3 > 0.05) applyHalation(g, ctx.canvas, { near: 0.45 * w3, far: 0.3 * w3, width: W, height: H });
  applyFilmGrainAndVignette(g, W, H, t, { grain: 0.04, vignette: 0.35 + 0.25 * w3 });

  // Captions: fade out the old line, leave a brief gap, then fade in the new one
  // (no cross-overlap / stacked glyphs at act boundaries).
  const capAlpha = (inA, inB, outA, outB) => smooth(inA, inB, p) * (1 - smooth(outA, outB, p));
  const caps = [
    ['石墨，落在纸上。', capAlpha(0.0, 0.04, 0.26, 0.30), '#2A2A2E'],
    ['同一根线，成为蓝图上的导线。', capAlpha(0.34, 0.38, 0.58, 0.62), '#CFE4FF'],
    ['再成为黑场里的一束光。', capAlpha(0.66, 0.70, 1.01, 1.02), '#EAF6FF'],
  ];
  g.textAlign = 'center';
  g.font = '600 46px "Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif';
  for (const [text, a, color] of caps) {
    if (a <= 0.02) continue;
    g.globalAlpha = a;
    g.fillStyle = color;
    g.fillText(text, W * 0.5, H * 0.86);
  }
  g.globalAlpha = 0.85;
  g.textAlign = 'left';
  g.font = '500 26px ui-monospace,Consolas,monospace';
  g.fillStyle = w1 > 0.5 ? '#6b6257' : '#7fa8d8';
  g.fillText('ONE LINE · THREE PROMOTIONS', W * 0.06, H * 0.08);
  g.globalAlpha = 1;
}
