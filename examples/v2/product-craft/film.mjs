// 《FOCUS — 一次勾选》 — product-craft study.
// Native HTML/CSS/SVG UI, a physically sprung cursor, a log-zoom local camera push,
// and an equalizer driven by ctx.audioLevel. Every value is a pure function of time.

import { clamp, lerp, spring, createLogCamera } from '@waitaoxiao985/codepop';

export const meta = { width: 1920, height: 1080, fps: 30, duration: 12, title: 'product-craft' };

// UI foley only: clicks, a palette pop, a camera whoosh, a completion ding.
export const audio = { tracks: [
  { type: 'sfx', sfx: 'tick', start: 1.95, gain: 0.14, duration: 0.3 },
  { type: 'sfx', sfx: 'click', start: 2.0, gain: 0.35, duration: 0.4 },
  { type: 'sfx', sfx: 'pop', start: 4.2, gain: 0.28, duration: 0.6 },
  { type: 'sfx', sfx: 'click', start: 6.4, gain: 0.3, duration: 0.4 },
  { type: 'sfx', sfx: 'whoosh', start: 7.15, gain: 0.24, duration: 0.9 },
  { type: 'sfx', sfx: 'click', start: 9.0, gain: 0.32, duration: 0.4 },
  { type: 'sfx', sfx: 'ding', start: 9.06, gain: 0.22, duration: 1.0 },
] };

const INK = '#1C1A17';
const MUTED = '#8A8278';
const APP = '#FBFAF7';
const ACCENT = '#2F6B4F';
const LINE = 'rgba(28, 26, 23, 0.08)';
const FONT = 'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';

const seg = (a, b, t) => clamp((t - a) / (b - a), 0, 1);
const smooth = (a, b, t) => { const x = seg(a, b, t); return x * x * (3 - 2 * x); };
const CLICKS = [2.0, 4.2, 6.4, 9.0];
const WAYPOINTS = [
  { t: 0.3, x: 1500, y: 980 },
  { t: 1.35, x: 437, y: 565 },
  { t: 2.25, x: 437, y: 565 },
  { t: 3.5, x: 1713, y: 137 },
  { t: 4.35, x: 1713, y: 137 },
  { t: 5.7, x: 960, y: 543 },
  { t: 6.55, x: 960, y: 543 },
  { t: 7.9, x: 1500, y: 917 },
  { t: 9.15, x: 1500, y: 917 },
  { t: 10.3, x: 1560, y: 820 },
  { t: 12, x: 1580, y: 800 },
];

const TASKS = [
  { title: '设计评审 · 品牌系统', tag: '设计' },
  { title: '发布 CodePop v2.0 清单', tag: '发布' },
  { title: '整理访谈记录', tag: '研究' },
  { title: '更新动效规范', tag: '设计' },
  { title: '录制产品演示', tag: '视频' },
];
const RESULTS = [
  ['发布 CodePop v2.0 清单', '任务 · 今天'],
  ['发布说明撰写', '项目 · 官网'],
  ['设计评审 · 品牌系统', '任务 · 今天'],
  ['整理访谈记录', '任务 · 研究'],
];

function node(tag, style, text) {
  const el = document.createElement(tag);
  if (style) el.style.cssText = style;
  if (text !== undefined) el.textContent = text;
  return el;
}

function svgNode(size, viewBox, inner, style = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', viewBox);
  if (style) svg.setAttribute('style', style);
  svg.innerHTML = inner;
  return svg;
}

function navIcon(index) {
  const c = index === 0 ? ACCENT : 'rgba(28,26,23,0.42)';
  const shapes = [
    '<circle cx="9" cy="9" r="6" fill="none" stroke="' + c + '" stroke-width="1.5"/><path d="M6.4 9.2 L8.2 11 L11.8 7" fill="none" stroke="' + c + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    '<rect x="2.8" y="4" width="12.4" height="10" rx="2" fill="none" stroke="' + c + '" stroke-width="1.5"/><path d="M2.8 8.2 H15.2" stroke="' + c + '" stroke-width="1.5"/>',
    '<path d="M2.8 6.2 C2.8 5.1 3.7 4.2 4.8 4.2 H7.2 L8.8 6 H13.2 C14.3 6 15.2 6.9 15.2 8 V12.4 C15.2 13.5 14.3 14.4 13.2 14.4 H4.8 C3.7 14.4 2.8 13.5 2.8 12.4 Z" fill="none" stroke="' + c + '" stroke-width="1.5"/>',
    '<rect x="2.8" y="4.2" width="12.4" height="3.4" rx="1" fill="none" stroke="' + c + '" stroke-width="1.5"/><path d="M4 7.6 V13.4 C4 14 4.5 14.4 5.1 14.4 H12.9 C13.5 14.4 14 14 14 13.4 V7.6" fill="none" stroke="' + c + '" stroke-width="1.5"/><path d="M7.4 10.4 H10.6" stroke="' + c + '" stroke-width="1.5" stroke-linecap="round"/>',
  ];
  return svgNode(18, '0 0 18 18', shapes[index]);
}

function chip(text) {
  return node('div', `font-size:12px;color:${MUTED};background:rgba(28,26,23,0.05);padding:4px 9px;border-radius:6px;`, text);
}

function cursorAt(t) {
  let i = 0;
  while (i < WAYPOINTS.length - 1 && t >= WAYPOINTS[i + 1].t) i++;
  const a = WAYPOINTS[i];
  const b = WAYPOINTS[Math.min(i + 1, WAYPOINTS.length - 1)];
  if (a === b) return { x: a.x, y: a.y };
  const local = Math.max(0, t - a.t);
  const k = clamp(spring(local, { stiffness: 160, damping: 17 }), 0, 1.03);
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
}

export function mount(root, ctx) {
  const W = ctx.width;
  const H = ctx.height;

  const world = node('div', 'position:absolute;inset:0;transform-origin:0 0;background:#EDE8DF;');
  world.style.backgroundImage = 'radial-gradient(rgba(28,26,23,0.07) 1px, transparent 1px)';
  world.style.backgroundSize = '26px 26px';
  root.appendChild(world);

  const app = node('div', `position:absolute;left:160px;top:110px;width:1600px;height:860px;background:${APP};border-radius:22px;overflow:hidden;box-shadow:0 40px 90px rgba(28,26,23,0.20);font-family:${FONT};color:${INK};transform-origin:0 0;`);
  world.appendChild(app);

  // Title bar
  const bar = node('div', `position:absolute;left:0;top:0;right:0;height:54px;display:flex;align-items:center;gap:8px;padding:0 20px;box-sizing:border-box;border-bottom:1px solid ${LINE};`);
  app.appendChild(bar);
  for (const color of ['#E0645A', '#E2B44D', '#6FBF7C']) {
    bar.appendChild(node('span', `width:12px;height:12px;border-radius:50%;background:${color};display:inline-block;`));
  }
  bar.appendChild(node('div', `position:absolute;left:50%;top:0;height:54px;line-height:54px;transform:translateX(-50%);font-size:14px;font-weight:600;letter-spacing:0.02em;color:${MUTED};`, 'FOCUS — 今天'));

  const eq = node('div', 'position:absolute;right:96px;top:0;height:54px;display:flex;align-items:center;gap:3px;');
  const eqBars = [];
  for (let i = 0; i < 7; i++) {
    const b = node('div', `width:3px;height:4px;border-radius:2px;background:${ACCENT};opacity:0.75;`);
    eq.appendChild(b);
    eqBars.push(b);
  }
  bar.appendChild(eq);
  bar.appendChild(node('div', `position:absolute;right:20px;top:15px;height:24px;line-height:22px;padding:0 8px;box-sizing:border-box;border:1px solid rgba(28,26,23,0.14);border-radius:6px;font-size:11px;color:${MUTED};`, '⌘ K'));

  // Sidebar
  const side = node('div', `position:absolute;left:0;top:54px;bottom:0;width:220px;border-right:1px solid ${LINE};padding:22px 16px;box-sizing:border-box;`);
  app.appendChild(side);
  const logo = node('div', 'display:flex;align-items:center;gap:10px;padding:0 8px 22px;');
  logo.appendChild(node('div', `width:34px;height:34px;border-radius:9px;background:${ACCENT};color:${APP};font-weight:700;font-size:18px;display:flex;align-items:center;justify-content:center;`, 'F'));
  logo.appendChild(node('div', 'font-size:17px;font-weight:700;letter-spacing:0.08em;', 'FOCUS'));
  side.appendChild(logo);
  ['今天', '收件箱', '项目', '归档'].forEach((label, i) => {
    const active = i === 0;
    const row = node('div', `display:flex;align-items:center;gap:10px;height:40px;padding:0 10px;box-sizing:border-box;border-radius:8px;font-size:15px;margin-bottom:4px;color:${active ? INK : MUTED};background:${active ? 'rgba(47,107,79,0.10)' : 'transparent'};`);
    row.appendChild(navIcon(i));
    row.appendChild(node('span', '', label));
    side.appendChild(row);
  });
  side.appendChild(node('div', `position:absolute;left:24px;bottom:22px;font-size:11px;letter-spacing:0.04em;color:${MUTED};`, 'LOCAL-FIRST · v2.0'));

  // Task list
  const list = node('div', `position:absolute;left:220px;top:54px;width:860px;bottom:0;padding:28px 36px;box-sizing:border-box;border-right:1px solid ${LINE};`);
  app.appendChild(list);
  const header = node('div', 'display:flex;align-items:flex-end;justify-content:space-between;');
  const headerLeft = node('div', '');
  headerLeft.appendChild(node('div', 'font-size:30px;font-weight:700;letter-spacing:-0.01em;', '今天'));
  headerLeft.appendChild(node('div', `font-size:13px;color:${MUTED};margin-top:4px;`, '12月11日 · 星期四'));
  header.appendChild(headerLeft);
  header.appendChild(node('div', `font-size:13px;font-weight:600;color:${ACCENT};background:rgba(47,107,79,0.10);padding:7px 12px;border-radius:8px;`, '+ 新建'));
  list.appendChild(header);

  const prog = node('div', 'display:flex;align-items:center;gap:12px;margin-top:24px;');
  prog.appendChild(node('div', `font-size:12px;color:${MUTED};letter-spacing:0.04em;`, '本周进度'));
  const track = node('div', 'width:220px;height:6px;border-radius:3px;background:rgba(28,26,23,0.08);overflow:hidden;');
  const fill = node('div', `width:20%;height:100%;background:${ACCENT};border-radius:3px;`);
  track.appendChild(fill);
  prog.appendChild(track);
  const countEl = node('div', `font-size:12px;color:${MUTED};`, '1 / 5');
  prog.appendChild(countEl);
  list.appendChild(prog);

  const rows = [];
  const rowsWrap = node('div', 'margin-top:18px;');
  for (const task of TASKS) {
    const row = node('div', `height:78px;display:flex;align-items:center;gap:16px;border-bottom:1px solid rgba(28,26,23,0.07);padding:0 8px;box-sizing:border-box;`);
    const box = node('div', 'width:26px;height:26px;border-radius:8px;border:1.5px solid rgba(28,26,23,0.22);position:relative;flex:0 0 auto;box-sizing:border-box;');
    const boxFill = node('div', `position:absolute;inset:-1.5px;border-radius:8px;background:${ACCENT};opacity:0;`);
    box.appendChild(boxFill);
    const check = svgNode(26, '0 0 26 26',
      `<path d="M7 13.5 L11.5 18 L19.5 8" fill="none" stroke="${APP}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="26" stroke-dashoffset="26"/>`,
      'position:absolute;left:-1.5px;top:-1.5px;overflow:visible;');
    box.appendChild(check);
    row.appendChild(box);
    const title = node('div', 'font-size:19px;flex:1;white-space:nowrap;', task.title);
    row.appendChild(title);
    const tag = node('div', `font-size:12px;color:${MUTED};background:rgba(28,26,23,0.05);padding:4px 9px;border-radius:6px;`, task.tag);
    row.appendChild(tag);
    rowsWrap.appendChild(row);
    rows.push({ row, boxFill, check: check.querySelector('path'), title, tag });
  }
  list.appendChild(rowsWrap);

  // Empty detail pane (until a task is selected)
  const empty = node('div', `position:absolute;left:1080px;top:54px;width:520px;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:${MUTED};`);
  empty.appendChild(svgNode(34, '0 0 34 34', '<rect x="4" y="4" width="26" height="26" rx="7" fill="none" stroke="rgba(28,26,23,0.18)" stroke-width="1.5" stroke-dasharray="4 4"/>'));
  empty.appendChild(node('div', 'font-size:13px;letter-spacing:0.02em;', '选择一项任务查看详情'));
  app.appendChild(empty);

  // Detail panel
  const detail = node('div', `position:absolute;left:1080px;top:54px;width:520px;bottom:0;padding:30px;box-sizing:border-box;background:${APP};display:none;`);
  detail.appendChild(node('div', `font-size:11px;letter-spacing:0.12em;color:${MUTED};`, '任务详情'));
  detail.appendChild(node('div', 'font-size:24px;font-weight:700;margin-top:10px;line-height:1.3;', '发布 CodePop v2.0 清单'));
  const chips = node('div', 'display:flex;gap:8px;margin-top:14px;');
  ['发布', '今天', '高优先'].forEach((c) => chips.appendChild(chip(c)));
  detail.appendChild(chips);
  detail.appendChild(node('div', `height:1px;background:${LINE};margin:22px 0;`));
  detail.appendChild(node('div', `font-size:12px;color:${MUTED};margin-bottom:10px;`, '备注'));
  detail.appendChild(node('div', 'font-size:15px;line-height:26px;color:rgba(28,26,23,0.78);', '检查 README、CHANGELOG 与示例；确认零依赖与确定性；打包两条 v2 样片供验收。'));
  const subs = node('div', 'margin-top:18px;');
  for (const [text, done] of [['文档同步', true], ['样片渲染', true], ['发版准备', false]]) {
    const row = node('div', 'display:flex;align-items:center;gap:10px;height:34px;');
    row.appendChild(node('div', `width:16px;height:16px;border-radius:5px;background:${done ? ACCENT : 'transparent'};border:1.5px solid ${done ? ACCENT : 'rgba(28,26,23,0.20)'};`));
    row.appendChild(node('div', `font-size:14px;color:${done ? MUTED : INK};${done ? 'text-decoration:line-through;' : ''}`, text));
    subs.appendChild(row);
  }
  detail.appendChild(subs);
  const markBtn = node('div', `position:absolute;left:30px;right:30px;bottom:30px;height:46px;border-radius:10px;background:${ACCENT};color:${APP};font-size:15px;font-weight:600;display:flex;align-items:center;justify-content:center;`, '标记完成');
  detail.appendChild(markBtn);
  app.appendChild(detail);

  // Command palette
  const palette = node('div', 'position:absolute;left:50%;top:50%;width:640px;transform:translate(-50%,-50%);background:' + APP + ';border-radius:16px;box-shadow:0 24px 60px rgba(28,26,23,0.22);display:none;overflow:hidden;z-index:20;');
  const search = node('div', `display:flex;align-items:center;gap:12px;padding:0 20px;height:64px;box-sizing:border-box;border-bottom:1px solid ${LINE};`);
  search.appendChild(svgNode(20, '0 0 20 20', `<circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="${MUTED}" stroke-width="1.6"/><path d="M12.6 12.6 L17 17" stroke="${MUTED}" stroke-width="1.6" stroke-linecap="round"/>`));
  const input = node('div', `flex:1;font-size:18px;color:${INK};display:flex;align-items:center;gap:2px;height:64px;`);
  const typedEl = node('span', '');
  const caret = node('span', `width:1.5px;height:20px;background:${ACCENT};display:inline-block;`);
  input.appendChild(typedEl);
  input.appendChild(caret);
  search.appendChild(input);
  search.appendChild(node('div', `font-size:11px;color:${MUTED};border:1px solid rgba(28,26,23,0.14);border-radius:6px;padding:3px 7px;`, 'ESC'));
  palette.appendChild(search);
  const resultsWrap = node('div', 'padding:8px;');
  const resultRows = [];
  for (const [title, hint] of RESULTS) {
    const row = node('div', 'display:flex;align-items:center;gap:12px;height:58px;padding:0 12px;box-sizing:border-box;border-radius:9px;');
    row.appendChild(node('div', 'width:28px;height:28px;border-radius:7px;background:rgba(28,26,23,0.06);'));
    const text = node('div', 'flex:1;');
    text.appendChild(node('div', `font-size:16px;color:${INK};`, title));
    text.appendChild(node('div', `font-size:12px;color:${MUTED};margin-top:2px;`, hint));
    row.appendChild(text);
    resultsWrap.appendChild(row);
    resultRows.push(row);
  }
  palette.appendChild(resultsWrap);
  app.appendChild(palette);

  // Toast
  const toast = node('div', `position:absolute;left:50%;top:74px;transform:translate(-50%,-8px);background:${INK};color:#F6F3EC;font-size:14px;padding:11px 18px;border-radius:10px;display:none;z-index:30;box-shadow:0 10px 30px rgba(28,26,23,0.20);white-space:nowrap;`);
  app.appendChild(toast);

  // Cursor + click ring
  const cursor = node('div', 'position:absolute;left:0;top:0;width:28px;height:28px;z-index:40;pointer-events:none;');
  cursor.innerHTML = `<svg width="28" height="28" viewBox="0 0 28 28"><path d="M4 3 L4 21 L9.5 16.5 L13 24 L16.5 22.5 L13 15.5 L21 15.5 Z" fill="${APP}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  const ring = node('div', `position:absolute;left:-20px;top:-20px;width:40px;height:40px;border-radius:50%;border:2px solid ${ACCENT};opacity:0;pointer-events:none;`);
  cursor.appendChild(ring);
  world.appendChild(cursor);

  ctx.world = world;
  ctx.cam = createLogCamera({
    s0: 1, s1: 1.06, x0: W / 2, y0: H / 2, x1: 980, y1: 500, width: W, height: H,
  });
  ctx.ui = {
    world, app, rows, fill, count: countEl, empty, detail, markBtn,
    palette, typed: typedEl, caret, results: resultRows, toast, cursor, ring, eqBars,
  };
}

export function render(t, ctx) {
  const ui = ctx.ui;
  const W = ctx.width;
  const H = ctx.height;

  // Log-zoom local push toward the palette, then a clean pull-back.
  // Applied to the app (which sits inside the stage margins) so no text leaves the frame.
  const push = smooth(3.9, 4.7, t) * (1 - smooth(7.3, 8.1, t));
  const view = ctx.cam.eval(push);
  const intro = smooth(0.0, 0.5, t);
  const camX = W / 2 - view.x * view.s + 160 * (view.s - 1);
  const camY = H / 2 - view.y * view.s + 110 * (view.s - 1);
  ui.app.style.transform = `translate(${camX}px, ${camY + (1 - intro) * 18}px) scale(${view.s})`;

  // Task states: index 2 starts done; index 3 completes at 2.0s; index 1 at 9.0s.
  const doneP = [0, 0, 1, 0, 0];
  doneP[3] = smooth(2.0, 2.35, t);
  doneP[1] = smooth(9.0, 9.35, t);
  ui.rows.forEach((row, i) => {
    const p = clamp(doneP[i], 0, 1);
    row.boxFill.style.opacity = String(p);
    row.check.style.strokeDashoffset = String(26 * (1 - p));
    row.title.style.color = p > 0.5 ? MUTED : INK;
    row.title.style.textDecoration = p > 0.6 ? 'line-through' : 'none';
    row.tag.style.opacity = String(1 - 0.5 * p);
    row.row.style.background = i === 1 && t >= 7.05 ? 'rgba(47,107,79,0.06)' : 'transparent';
  });

  const doneCount = 1 + (t >= 2.35 ? 1 : 0) + (t >= 9.2 ? 1 : 0);
  ui.fill.style.width = `${(doneCount / 5) * 100}%`;
  ui.count.textContent = `${doneCount} / 5`;

  // Detail panel
  ui.empty.style.display = t < 6.95 ? 'flex' : 'none';
  const detailOpen = smooth(7.1, 7.6, t);
  ui.detail.style.display = t >= 7.05 ? 'block' : 'none';
  ui.detail.style.transform = `translateX(${(1 - detailOpen) * -40}px)`;
  const marked = t >= 9.0;
  ui.markBtn.textContent = marked ? '已完成' : '标记完成';
  ui.markBtn.style.background = marked ? 'rgba(47,107,79,0.55)' : ACCENT;

  // Command palette
  const paletteOpen = smooth(4.2, 4.5, t) * (1 - smooth(7.0, 7.3, t));
  const paletteVisible = t >= 4.15 && t < 7.35;
  ui.palette.style.display = paletteVisible ? 'block' : 'none';
  ui.palette.style.opacity = String(paletteOpen);
  ui.palette.style.transform = `translate(-50%, -50%) scale(${0.96 + 0.04 * paletteOpen})`;
  const typed = t < 5.0 ? '' : t < 5.45 ? '发' : '发布';
  ui.typed.textContent = typed;
  ui.caret.style.opacity = paletteVisible && Math.floor(t * 2) % 2 === 0 ? '1' : '0';
  ui.results.forEach((row, i) => {
    row.style.display = typed.length > 0 && i >= 2 ? 'none' : 'flex';
    row.style.background = i === 0 && t >= 6.0 ? 'rgba(47,107,79,0.10)' : 'transparent';
  });

  // Toast
  const toastA = smooth(2.3, 2.5, t) * (1 - smooth(3.9, 4.1, t));
  const toastB = smooth(9.15, 9.35, t) * (1 - smooth(10.8, 11.0, t));
  const toastP = Math.max(toastA, toastB);
  ui.toast.style.display = toastP > 0.001 ? 'block' : 'none';
  ui.toast.style.opacity = String(toastP);
  ui.toast.style.transform = `translate(-50%, ${-8 + 8 * toastP}px)`;
  ui.toast.textContent = toastB > 0 ? '3 / 5 已完成 · 干得漂亮' : '已完成 · 2 / 5';

  // Spring cursor + click ring
  const pos = cursorAt(t);
  let ringScale = 1;
  let ringOpacity = 0;
  let press = 1;
  for (const click of CLICKS) {
    const dt = t - click;
    if (dt >= 0 && dt <= 0.38) {
      const q = dt / 0.38;
      ringScale = 0.4 + q * 2.8;
      ringOpacity = 1 - q;
    }
    if (dt >= 0 && dt < 0.18) press = Math.min(press, 1 - 0.12 * (1 - dt / 0.18));
  }
  ui.cursor.style.transform = `translate(${W / 2 - view.x * view.s + pos.x * view.s - 4}px, ${H / 2 - view.y * view.s + pos.y * view.s - 3}px) scale(${press})`;
  ui.ring.style.transform = `scale(${ringScale})`;
  ui.ring.style.opacity = String(ringOpacity);

  // Audio-reactive equalizer (ctx.audioLevel is the deterministic 30Hz mix level).
  ui.eqBars.forEach((bar, i) => {
    const level = ctx.audioLevelAt(Math.max(0, t - i * 0.045));
    const idle = 0.5 + 0.5 * Math.sin(t * 1.6 + i * 0.9);
    bar.style.height = `${(4 + level * 24 + idle * 3).toFixed(2)}px`;
  });
}
