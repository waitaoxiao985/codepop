// 《没有爱因斯坦，你的导航每天会飘走 11 公里》—— CodePop custom 双层渲染模块
// 100% 确定性纯函数：仅依赖 ctx.lt / ctx.timeSec / ctx.beatEnergy / ctx.beatGrid
// 严禁 Date.now() / Math.random() / requestAnimationFrame / CSS @keyframes / 外网 URL
// 实体层 drawUnder（不吃 Halation）+ 发光层 draw（仅此层吃双级阈值泛光）

const TAU = Math.PI * 2;

const FONT_SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, 'Times New Roman', serif";
const FONT_SANS = "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', system-ui, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'SF Mono', ui-monospace, monospace";

// 语义三色（颜色即词汇，全片不串色）
const ICE = '#64E3F6';     // 秩序 / 基准 / 地面钟
const ICE_HI = '#C8F7FF';
const GOLD = '#F8D893';    // 规律 / 关键量 / 信号
const GOLD_HI = '#FFF3CC';
const CORAL = '#FC593F';   // 误差 / 撕裂 / 漂移
const INK = '#F6F8FA';
const SUB = '#C2CCD8';
const MUTE = '#7F8C9E';

const BEAT_SEC = 60 / 112.5;

function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
function seg(t, a, b) { return b <= a ? (t >= b ? 1 : 0) : clamp01((t - a) / (b - a)); }
function smooth(u) { const x = clamp01(u); return x * x * (3 - 2 * x); }
function sstep(t, a, b) { return smooth(seg(t, a, b)); }
function lerp(a, b, u) { return a + (b - a) * u; }
function easeOutCubic(u) { const x = clamp01(u); return 1 - Math.pow(1 - x, 3); }
function easeInOutCubic(u) { const x = clamp01(u); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

// ---------------------------------------------------------------------------
// 双画幅安全区（9:16 严格视觉中轴 cx = W * 0.50 + 左右对称 12–13% 留白）
// ---------------------------------------------------------------------------
function getLayout(W, H) {
  const portrait = H > W;
  const s = Math.min(W, H) / 1080;
  if (portrait) {
    const left = W * 0.13;
    const right = W * 0.87;
    const top = H * 0.155;     // 让开顶部 12% HUD 行
    const bottom = H * 0.688;  // 让开 72% 字幕带
    return { W, H, portrait, s, left, right, top, bottom, cw: right - left, ch: bottom - top, cx: W * 0.5, cy: (top + bottom) / 2 };
  }
  const left = W * 0.06;
  const right = W * 0.94;
  const top = H * 0.13;
  const bottom = H * 0.775;
  return { W, H, portrait, s, left, right, top, bottom, cw: right - left, ch: bottom - top, cx: W * 0.5, cy: (top + bottom) / 2 };
}

// ---------------------------------------------------------------------------
// 离线房间 Plate（一次烘焙 + 景深模糊，每帧零开销视差）
// ---------------------------------------------------------------------------
const plateCache = new Map();

function getPlate(look, W, H, variant, builder, blurPx = 8, seed = 7) {
  const key = `${variant}:${W}x${H}`;
  let plate = plateCache.get(key);
  if (!plate) {
    plate = look.createRoomPlate(W, H, builder, { blurPx, seed });
    plateCache.set(key, plate);
  }
  return plate;
}

function buildSpacePlate(pg, info) {
  const { width: w, height: h, rand } = info;
  pg.fillStyle = '#010104';
  pg.fillRect(0, 0, w, h);

  const pool = pg.createRadialGradient(w * 0.5, h * 0.40, 0, w * 0.5, h * 0.40, Math.max(w, h) * 0.68);
  pool.addColorStop(0, 'rgba(14, 30, 62, 0.92)');
  pool.addColorStop(0.42, 'rgba(9, 18, 38, 0.55)');
  pool.addColorStop(1, 'rgba(1, 1, 4, 0)');
  pg.fillStyle = pool;
  pg.fillRect(0, 0, w, h);

  for (let i = 0; i < 9; i += 1) {
    const x = rand(i * 3 + 1) * w;
    const y = rand(i * 3 + 2) * h;
    const rr = (0.12 + rand(i * 3 + 3) * 0.2) * Math.max(w, h);
    const tint = i % 3 === 0 ? '22, 46, 84' : (i % 3 === 1 ? '14, 40, 70' : '10, 30, 58');
    const neb = pg.createRadialGradient(x, y, 0, x, y, rr);
    neb.addColorStop(0, `rgba(${tint}, 0.20)`);
    neb.addColorStop(1, `rgba(${tint}, 0)`);
    pg.fillStyle = neb;
    pg.fillRect(0, 0, w, h);
  }
}

// ---------------------------------------------------------------------------
// 物理材质：卫星 / 黄铜原子钟
// ---------------------------------------------------------------------------
function drawSatellite(g, kit, x, y, s, tiltRad, alpha) {
  const a = clamp01(alpha);
  if (a <= 0.002) return;
  g.save();
  g.globalAlpha *= a;
  g.translate(x, y);
  g.rotate(tiltRad);

  const pw = s * 1.18;
  const ph = s * 0.44;
  const gap = s * 0.56;

  // 太阳能帆板（实体，放 drawUnder 防泛光发白）
  for (const dir of [-1, 1]) {
    const x0 = dir < 0 ? -gap - pw : gap;
    const grad = g.createLinearGradient(x0, -ph * 0.5, x0 + pw, ph * 0.5);
    grad.addColorStop(0, '#0E2A4E');
    grad.addColorStop(0.5, '#1B4C82');
    grad.addColorStop(1, '#0C2444');
    g.fillStyle = grad;
    g.fillRect(x0, -ph * 0.5, pw, ph);
    g.strokeStyle = kit.alphaColor(ICE, 0.62);
    g.lineWidth = Math.max(1, s * 0.045);
    g.strokeRect(x0, -ph * 0.5, pw, ph);
    g.strokeStyle = kit.alphaColor(ICE, 0.28);
    g.lineWidth = Math.max(0.8, s * 0.025);
    for (let i = 1; i < 4; i += 1) {
      const cx = x0 + (pw / 4) * i;
      g.beginPath();
      g.moveTo(cx, -ph * 0.5);
      g.lineTo(cx, ph * 0.5);
      g.stroke();
    }
  }

  // 金箔主体
  const bw = s * 0.92;
  const bh = s * 0.86;
  const body = g.createLinearGradient(-bw * 0.5, -bh * 0.5, bw * 0.5, bh * 0.5);
  body.addColorStop(0, '#6E4E1C');
  body.addColorStop(0.45, '#E6C67C');
  body.addColorStop(0.62, '#FFF2CC');
  body.addColorStop(1, '#4A3213');
  g.fillStyle = body;
  g.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
  g.strokeStyle = 'rgba(24, 14, 4, 0.85)';
  g.lineWidth = Math.max(1, s * 0.05);
  g.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);

  // 对地天线
  g.strokeStyle = kit.alphaColor(GOLD_HI, 0.9);
  g.lineWidth = Math.max(1.2, s * 0.07);
  g.beginPath();
  g.moveTo(0, bh * 0.5);
  g.lineTo(0, bh * 0.5 + s * 0.34);
  g.stroke();
  g.fillStyle = kit.alphaColor(GOLD_HI, 0.92);
  g.beginPath();
  g.arc(0, bh * 0.5 + s * 0.40, s * 0.13, 0, TAU);
  g.fill();

  g.restore();
}

function drawAtomicClock(g, kit, look, x, y, r, o) {
  const a = clamp01(o.alpha === undefined ? 1 : o.alpha);
  if (a <= 0.002) return;
  g.save();
  g.globalAlpha *= a;

  // 红蓝撕裂残影（色散偏移随误差变大）
  const chroma = clamp01(o.chroma || 0);
  if (chroma > 0.01) {
    const off = chroma * r * 0.16;
    g.lineWidth = Math.max(2, r * 0.06);
    g.strokeStyle = kit.alphaColor(CORAL, 0.42 * chroma);
    g.beginPath();
    g.arc(x - off, y, r * 0.98, 0, TAU);
    g.stroke();
    g.strokeStyle = kit.alphaColor(ICE, 0.42 * chroma);
    g.beginPath();
    g.arc(x + off, y, r * 0.98, 0, TAU);
    g.stroke();
  }

  // 表盘
  const face = g.createRadialGradient(x - r * 0.26, y - r * 0.3, r * 0.08, x, y, r * 0.96);
  face.addColorStop(0, '#182644');
  face.addColorStop(0.6, '#0A1424');
  face.addColorStop(1, '#04070E');
  g.fillStyle = face;
  g.beginPath();
  g.arc(x, y, r * 0.93, 0, TAU);
  g.fill();

  // 黄铜刻度环
  look.drawBrassRing(g, x, y, r, {
    thickness: Math.max(4, r * 0.15),
    ticks: 60,
    angle: o.ringAngle || 0,
    highlightAngle: -0.78,
    alpha: 0.97,
  });

  // 刻度
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * TAU - Math.PI * 0.5;
    const major = i % 3 === 0;
    const r0 = r * (major ? 0.66 : 0.74);
    const r1 = r * 0.82;
    g.strokeStyle = kit.alphaColor(major ? GOLD_HI : SUB, major ? 0.85 : 0.45);
    g.lineWidth = Math.max(1, r * (major ? 0.035 : 0.02));
    g.beginPath();
    g.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
    g.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1);
    g.stroke();
  }

  // 指针
  const drawHand = (ang, len, color, width, alpha) => {
    g.strokeStyle = kit.alphaColor(color, alpha);
    g.lineWidth = Math.max(1.5, width);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - Math.cos(ang) * len * 0.16, y - Math.sin(ang) * len * 0.16);
    g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.stroke();
  };
  if (o.ghostAngle !== undefined) drawHand(o.ghostAngle, r * 0.62, ICE, r * 0.05, 0.85);
  drawHand(o.handAngle, r * 0.66, o.handColor || ICE, r * 0.065, 1);
  g.fillStyle = kit.alphaColor(GOLD_HI, 0.95);
  g.beginPath();
  g.arc(x, y, Math.max(2, r * 0.075), 0, TAU);
  g.fill();

  // 读数（带深色衬底，避免与指针重叠时糊成一团）
  if (o.readout) {
    const fs = Math.round(r * 0.25);
    g.font = `700 ${fs}px ${FONT_MONO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tw = g.measureText(o.readout).width;
    const bw = tw + fs * 0.8;
    const bh = fs * 1.55;
    const by = y + r * 0.44;
    g.fillStyle = 'rgba(4, 8, 16, 0.84)';
    roundRectPath(g, x - bw * 0.5, by - bh * 0.5, bw, bh, bh * 0.32);
    g.fill();
    g.fillStyle = kit.alphaColor(o.readoutColor || INK, 0.97);
    g.fillText(o.readout, x, by);
  }

  g.restore();
}

function roundRectPath(g, x, y, w, h, rad) {
  const rr = Math.max(0, Math.min(rad, w * 0.5, h * 0.5));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.arcTo(x + w, y, x + w, y + rr, rr);
  g.lineTo(x + w, y + h - rr);
  g.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  g.lineTo(x + rr, y + h);
  g.arcTo(x, y + h, x, y + h - rr, rr);
  g.lineTo(x, y + rr);
  g.arcTo(x, y, x + rr, y, rr);
  g.closePath();
}

// ---------------------------------------------------------------------------
// Act 1｜前 3 秒黄金钩子：3D 地球 + 轨道卫星 + 双黄铜原子钟撕裂 + 误差狂飙
// ---------------------------------------------------------------------------
function getHookGeom(L) {
  if (L.portrait) {
    const r = Math.min(L.cw * 0.36, L.ch * 0.262);
    return {
      globe: { x: L.cx, y: L.top + L.ch * 0.315, r },
      sat: Math.round(L.cw * 0.054),
      clockR: Math.min(L.cw * 0.122, L.ch * 0.088),
      clockY: L.top + L.ch * 0.755,
      clockDx: L.cw * 0.27,
      clockCx: L.cx,
      odoY: L.top + L.ch * 0.925,
      odoFs: Math.round(L.cw * 0.078),
    };
  }
  const r = Math.min(L.ch * 0.42, L.W * 0.185);
  return {
    globe: { x: L.W * 0.31, y: L.top + L.ch * 0.5, r },
    sat: Math.round(L.H * 0.046),
    clockR: Math.min(L.ch * 0.2, L.W * 0.062),
    clockY: L.top + L.ch * 0.42,
    clockDx: L.W * 0.115,
    clockCx: L.W * 0.72,
    odoY: L.top + L.ch * 0.83,
    odoFs: Math.round(L.H * 0.07),
  };
}

function hookState(lt, duration) {
  const tear = easeInOutCubic(seg(lt, 0.45, 2.9));          // 0–3s 红蓝撕裂
  const errU = easeInOutCubic(seg(lt, 0.5, 2.95));          // 误差狂飙包络
  const heroU = sstep(lt, 8.1, 8.7);                         // 8.6s 核心概念大字
  return {
    tear,
    errorKm: 11.4 * errU,
    heroU,
    groundAngle: -Math.PI * 0.5 + lt * 0.85,
    satAngle: -Math.PI * 0.5 + lt * 0.85 + 0.8 * tear + 0.07 * lt,
    satOrbitAngle: lerp(-2.44, -0.70, clamp01(lt / Math.max(0.001, duration))),
  };
}

function drawHookUnder(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look, sim } = ctx;
  const L = getLayout(W, H);
  const A = getHookGeom(L);
  const st = hookState(lt, duration);

  // 1. 房间打光 Plate + 星野（先画，地球自然遮挡星点）
  const plate = getPlate(look, W, H, 'space', buildSpacePlate);
  const camK = easeInOutCubic(seg(lt, 0, duration));
  look.drawRoomPlate(g, plate, W, H, { parallaxX: -8 * camK, parallaxY: 10 * camK, zoom: 1.04 + 0.06 * camK, alpha: 1 });
  look.drawStarfield(g, W, H, lt, { count: 260, seed: 911, glowAlpha: 0 });

  // 2. 3D 离线地球（Frame 0 单一巨大主体）
  const arcP = easeInOutCubic(seg(lt, 0.12, 2.7));
  const globe = sim.drawGlobeArc(g, A.globe.x, A.globe.y, A.globe.r, lt, {
    width: W,
    height: H,
    from: { lat: 31.23, lon: 121.47, label: '' },
    to: { lat: 39.9, lon: 116.4, label: '' },
    progress: arcP,
    centerLat: 35.4,
    centerLon: 119.2,
    idleSpin: 2.4,
    arcHeight: 0.24,
    arcColor: GOLD,
    arcHiColor: GOLD_HI,
    atmosphereColor: ICE,
    coastColor: kit.alphaColor(ICE_HI, 0.86),
    showLabels: false,
    showTelemetry: false,
    showCompassRing: true,
    alpha: 1,
  });

  // 3. 轨道弧线 + 卫星（沿真实轨道匀速运行，非 Idle Wobble）
  const orbitR = A.globe.r * 1.16;
  const sx = A.globe.x + Math.cos(st.satOrbitAngle) * orbitR;
  const sy = A.globe.y + Math.sin(st.satOrbitAngle) * orbitR;
  g.save();
  g.setLineDash([5, 9]);
  g.strokeStyle = kit.alphaColor(ICE, 0.30);
  g.lineWidth = Math.max(1.2, 1.6 * L.s);
  g.beginPath();
  g.arc(A.globe.x, A.globe.y, orbitR, -2.78, -0.36);
  g.stroke();
  g.restore();
  drawSatellite(g, kit, sx, sy, A.sat, st.satOrbitAngle + Math.PI * 0.5, 1);

  // 4. 定位点：蓝色理想位置固定，红色真实位置随钟差漂移（示意放大）
  if (globe && globe.toPos && globe.toPos.z > 0.05) {
    const bx = globe.toPos.sx;
    const by = globe.toPos.sy;
    const dx = bx - A.globe.x;
    const dy = by - A.globe.y;
    const dLen = Math.hypot(dx, dy) || 1;
    const drift = A.globe.r * 0.15 * st.tear;
    const rx = bx + (dx / dLen) * drift;
    const ry = by + (dy / dLen) * drift;
    ctx.__hookLanding = { bx, by, rx, ry };
  } else {
    ctx.__hookLanding = { bx: A.globe.x, by: A.globe.y, rx: A.globe.x, ry: A.globe.y };
  }

  // 5. 双黄铜原子钟（地面 = 冰蓝单针；卫星 = 红蓝双针撕裂）
  const labelFs = Math.round(Math.max(18, A.clockR * 0.26));
  const leftX = A.clockCx - A.clockDx;
  const rightX = A.clockCx + A.clockDx;
  const labelY = A.clockY - A.clockR - labelFs * 0.95;

  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${labelFs}px ${FONT_SANS}`;
  g.fillStyle = kit.alphaColor(ICE, 0.92);
  g.fillText('地面钟', leftX, labelY);
  g.fillStyle = kit.alphaColor(CORAL, 0.95);
  g.fillText('卫星钟', rightX, labelY);
  g.font = `600 ${Math.round(labelFs * 0.72)}px ${FONT_MONO}`;
  g.fillStyle = kit.alphaColor(MUTE, 0.9);
  g.fillText('GROUND', leftX, labelY - labelFs * 1.05);
  g.fillText('SATELLITE', rightX, labelY - labelFs * 1.05);
  g.restore();

  drawAtomicClock(g, kit, look, leftX, A.clockY, A.clockR, {
    ringAngle: lt * 0.12,
    handAngle: st.groundAngle,
    handColor: ICE,
    readout: '0.0 μs',
    readoutColor: ICE,
    alpha: 1,
    chroma: 0,
  });
  drawAtomicClock(g, kit, look, rightX, A.clockY, A.clockR, {
    ringAngle: lt * 0.12 + 0.2,
    handAngle: st.satAngle,
    handColor: CORAL,
    ghostAngle: st.groundAngle,
    readout: `+${(38 * st.tear).toFixed(1)} μs`,
    readoutColor: CORAL,
    alpha: 1,
    chroma: st.tear,
  });

  // 6. 钟差标尺（两钟之间，随撕裂生长）
  const gapL = leftX + A.clockR * 1.02;
  const gapR = rightX - A.clockR * 1.02;
  const gapC = (gapL + gapR) * 0.5;
  const arrowY = A.clockY + A.clockR * 0.32;
  const span = (gapR - gapL) * 0.5 * (0.18 + 0.82 * st.tear);
  g.save();
  g.strokeStyle = kit.alphaColor(CORAL, 0.75 * (0.25 + 0.75 * st.tear));
  g.lineWidth = Math.max(1.5, 2.4 * L.s);
  g.beginPath();
  g.moveTo(gapC - span, arrowY);
  g.lineTo(gapC + span, arrowY);
  g.stroke();
  g.fillStyle = kit.alphaColor(CORAL, 0.9 * (0.25 + 0.75 * st.tear));
  for (const dir of [-1, 1]) {
    const ax = gapC + dir * span;
    g.beginPath();
    g.moveTo(ax + dir * 9 * L.s, arrowY);
    g.lineTo(ax, arrowY - 6 * L.s);
    g.lineTo(ax, arrowY + 6 * L.s);
    g.closePath();
    g.fill();
  }
  g.restore();

  // 小读数（8.6s 前）
  const smallA = 1 - sstep(lt, 8.0, 8.5);
  if (smallA > 0.002) {
    g.save();
    g.globalAlpha *= smallA;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(A.clockR * 0.30)}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(CORAL, 0.95);
    g.fillText(`+${(38 * st.tear).toFixed(1)} μs`, gapC, A.clockY - A.clockR * 0.34);
    g.restore();
  }

  // 7. 定位误差滚轮计数（0.0 → 11.4 km）
  const scaled = st.errorKm * 10;
  const fl = Math.floor(scaled + 1e-9);
  const roll = scaled - fl;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(Math.max(18, A.odoFs * 0.36))}px ${FONT_SANS}`;
  g.fillStyle = kit.alphaColor(SUB, 0.92);
  g.fillText('定位误差 · 示意放大', A.clockCx, A.odoY - A.odoFs * 1.02);
  g.restore();
  sim.drawOdometerCounter(g, A.clockCx, A.odoY, `${(fl / 10).toFixed(1)} km`, {
    width: W,
    height: H,
    fontSize: A.odoFs,
    color: CORAL,
    rollPhase: roll,
    alpha: 1,
  });
}

function drawHookGlow(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look } = ctx;
  const L = getLayout(W, H);
  const A = getHookGeom(L);
  const st = hookState(lt, duration);

  // 光学氛围：镜头散景（不使用硬边光束，避免出现可见四边形边界）
  look.drawBokeh(g, W, H, lt, { count: 12, color: '#1C4E7A', alpha: 0.04, minRadius: 30, maxRadius: 90, seed: 23 });

  const landing = ctx.__hookLanding || { bx: A.globe.x, by: A.globe.y, rx: A.globe.x, ry: A.globe.y };
  const orbitR = A.globe.r * 1.16;
  const sx = A.globe.x + Math.cos(st.satOrbitAngle) * orbitR;
  const sy = A.globe.y + Math.sin(st.satOrbitAngle) * orbitR;
  const s = L.s;

  // 信号束（卫星 → 漂移落点）
  g.save();
  g.strokeStyle = kit.alphaColor(ICE, 0.22);
  g.lineWidth = Math.max(1, 1.4 * s);
  g.setLineDash([3, 7]);
  g.beginPath();
  g.moveTo(sx, sy);
  g.lineTo(landing.rx, landing.ry);
  g.stroke();
  g.restore();

  // 帧级对齐脉冲（每拍一发）
  for (let k = 0; k < 26; k += 1) {
    const t0 = 0.1 + k * BEAT_SEC;
    const u = (lt - t0) / 0.46;
    if (u <= 0 || u >= 1.7) continue;
    if (u <= 1) {
      const px = lerp(sx, landing.rx, u);
      const py = lerp(sy, landing.ry, u);
      const rr = 13 * s;
      const glow = g.createRadialGradient(px, py, 0, px, py, rr);
      glow.addColorStop(0, kit.alphaColor(GOLD_HI, 0.95));
      glow.addColorStop(0.35, kit.alphaColor(GOLD, 0.55));
      glow.addColorStop(1, kit.alphaColor(GOLD, 0));
      g.fillStyle = glow;
      g.beginPath();
      g.arc(px, py, rr, 0, TAU);
      g.fill();
    } else {
      const v = (u - 1) / 0.7;
      g.strokeStyle = kit.alphaColor(GOLD, (1 - v) * 0.8);
      g.lineWidth = Math.max(1.2, 2 * s);
      g.beginPath();
      g.arc(landing.rx, landing.ry, (5 + v * 26) * s, 0, TAU);
      g.stroke();
    }
  }

  // 蓝色理想定位点 + 红色真实漂移点
  const dot = (x, y, color, r) => {
    const glow = g.createRadialGradient(x, y, 0, x, y, r * 3.2);
    glow.addColorStop(0, kit.alphaColor(color, 0.85));
    glow.addColorStop(1, kit.alphaColor(color, 0));
    g.fillStyle = glow;
    g.beginPath();
    g.arc(x, y, r * 3.2, 0, TAU);
    g.fill();
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(x, y, r * 0.62, 0, TAU);
    g.fill();
  };
  dot(landing.bx, landing.by, ICE, 4.2 * s);
  // 理想定位点（固定不动）：冰蓝细环
  g.save();
  g.strokeStyle = kit.alphaColor(ICE_HI, 0.92);
  g.lineWidth = Math.max(1.5, 2.2 * s);
  g.beginPath();
  g.arc(landing.bx, landing.by, 13 * s, 0, TAU);
  g.stroke();
  g.restore();
  if (st.tear > 0.01) {
    g.save();
    g.strokeStyle = kit.alphaColor(CORAL, 0.8);
    g.lineWidth = Math.max(1.5, 2.2 * s);
    g.beginPath();
    g.moveTo(landing.bx, landing.by);
    g.lineTo(landing.rx, landing.ry);
    g.stroke();
    g.restore();
    dot(landing.rx, landing.ry, CORAL, 6.5 * s);
  }

  // 8.6s 核心概念大字：+38 μs / DAY
  if (st.heroU > 0.002) {
    const gapC = A.clockCx;
    const heroY = A.clockY - A.clockR * 0.36;
    const fs = Math.round(A.clockR * 0.46 * (0.82 + 0.18 * st.heroU));
    g.save();
    g.globalAlpha *= st.heroU;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${fs}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(GOLD_HI, 0.98);
    g.fillText('+38 μs', gapC, heroY);
    g.font = `700 ${Math.round(fs * 0.46)}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(GOLD, 0.95);
    g.fillText('每天 / DAY', gapC, heroY + fs * 0.72);
    g.restore();
  }
}

// ---------------------------------------------------------------------------
// Act 2｜跨尺度高速拉升：芯片 10⁻¹ m → 20,200 km 中地球轨道
// ---------------------------------------------------------------------------
const WARP_STOPS = Object.freeze([
  { exp: -1, label: '手机芯片', sub: '0.1 m · 你口袋里的算力', icon: 'chip' },
  { exp: 0, label: '你的手', sub: '1 m · 日常尺度', icon: 'human' },
  { exp: 3, label: '一座城市', sub: '1 km · 地面基准', icon: 'city' },
  { exp: 5, label: '太空边缘', sub: '100 km · 卡门线之上', icon: 'reticle' },
  { exp: 7.305, label: 'GPS 卫星群', sub: '20,200 km · 中地球轨道', icon: 'earth' },
]);

function drawWarpUnder(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look, sim } = ctx;
  const L = getLayout(W, H);

  const plate = getPlate(look, W, H, 'space', buildSpacePlate);
  const camK = easeInOutCubic(seg(lt, 0, duration));
  look.drawRoomPlate(g, plate, W, H, { parallaxX: 6 * camK, parallaxY: -12 * camK, zoom: 1.05 + 0.05 * camK, alpha: 1 });
  look.drawStarfield(g, W, H, lt, { count: 220, seed: 613, glowAlpha: 0 });

  const warpStart = 0.8;
  const warpEnd = Math.min(4.4, duration * 0.66);
  const p = 0.97 * easeInOutCubic(seg(lt, warpStart, warpEnd)) + 0.03 * seg(lt, warpEnd, duration);
  const cy = L.top + L.ch * 0.47;
  const dim = sstep(lt, warpEnd + 0.1, warpEnd + 0.9);
  const fieldW = W;
  const fieldH = L.ch;
  const focusR = Math.min(fieldW, fieldH) * (L.portrait ? 0.30 : 0.28);

  sim.drawScaleWarp(g, L.cx, cy, fieldW, fieldH, lt, {
    width: W,
    height: H,
    fromExp: -1,
    toExp: 7.305,
    progress: p,
    stops: WARP_STOPS,
    showRuler: true,
    ringRatio: 1.62,
    alpha: 1 - 0.6 * dim,
  });

  // 尺度场上下边缘软化：把引擎的矩形裁切边羽化成暗角，避免出现可见硬边
  {
    const topY = cy - fieldH * 0.5;
    const botY = cy + fieldH * 0.5;
    const fade = Math.round(92 * L.s);
    const mTop = g.createLinearGradient(0, topY, 0, topY + fade);
    mTop.addColorStop(0, 'rgba(5, 9, 18, 0.94)');
    mTop.addColorStop(1, 'rgba(5, 9, 18, 0)');
    g.fillStyle = mTop;
    g.fillRect(0, topY, W, fade);
    const fadeB = Math.round(46 * L.s);
    const rulerHalf = Math.min(fieldW * 0.45, 410 * L.s) + 6 * L.s;
    const mBot = g.createLinearGradient(0, botY - fadeB, 0, botY);
    mBot.addColorStop(0, 'rgba(5, 9, 18, 0)');
    mBot.addColorStop(1, 'rgba(5, 9, 18, 0.94)');
    g.fillStyle = mBot;
    // 标尺胶囊两侧的边缘羽化（中间由胶囊本体遮住）
    g.fillRect(0, botY - fadeB, Math.max(0, L.cx - rulerHalf), fadeB);
    g.fillRect(L.cx + rulerHalf, botY - fadeB, Math.max(0, W - (L.cx + rulerHalf)), fadeB);
    // 胶囊下方极窄的一条：直接压暗，消除残留硬边
    g.fillStyle = 'rgba(5, 9, 18, 0.94)';
    g.fillRect(0, botY - 9 * L.s, W, 9 * L.s);
  }

  // 地面 vs 太空：两套时间流速（回场：Act 1 的两只黄铜钟）
  const clk = sstep(lt, warpEnd + 0.05, warpEnd + 0.65);
  if (clk > 0.002) {
    const r = Math.min(L.cw * 0.10, L.ch * 0.072);
    const y = cy + focusR * 0.62 + r * 0.9;
    const dx = L.cw * 0.235;
    const base = -Math.PI * 0.5 + lt * 0.9;
    const labelFs = Math.round(Math.max(18, r * 0.30));

    g.save();
    g.globalAlpha *= clk;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${labelFs}px ${FONT_SANS}`;
    g.fillStyle = kit.alphaColor(ICE, 0.94);
    g.fillText('地面', L.cx - dx, y - r - labelFs * 0.95);
    g.fillStyle = kit.alphaColor(CORAL, 0.96);
    g.fillText('太空', L.cx + dx, y - r - labelFs * 0.95);
    g.restore();

    drawAtomicClock(g, kit, look, L.cx - dx, y, r, {
      ringAngle: lt * 0.12,
      handAngle: base,
      handColor: ICE,
      alpha: clk,
      chroma: 0,
    });
    drawAtomicClock(g, kit, look, L.cx + dx, y, r, {
      ringAngle: lt * 0.12 + 0.2,
      handAngle: base * 2.2,
      handColor: CORAL,
      ghostAngle: base,
      alpha: clk,
      chroma: 0.85 * clk,
    });

    g.save();
    g.globalAlpha *= clk;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${Math.round(r * 0.66)}px ${FONT_SANS}`;
    g.fillStyle = kit.alphaColor(GOLD_HI, 0.96);
    g.fillText('≠', L.cx, y - r * 0.12);
    g.font = `700 ${Math.round(Math.max(17, r * 0.27))}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(CORAL, 0.95);
    g.fillText('+38 μs/天', L.cx, y + r * 0.46);
    g.restore();
  }
}

function drawWarpGlow(g, ctx) {
  const { width: W, height: H, lt, duration, look } = ctx;
  const L = getLayout(W, H);
  look.drawBokeh(g, W, H, lt, { count: 10, color: '#1C4E7A', alpha: 0.035, minRadius: 28, maxRadius: 80, seed: 41 });
}

// ---------------------------------------------------------------------------
// Act 3｜12fps 黑板手绘拔河：狭义相对论 −7 μs/天 vs 广义相对论 +45 μs/天 → 净差 +38 μs/DAY
// ---------------------------------------------------------------------------
const CHALK_INK = '#F2EFE4';
const CHALK_BLUE = '#7CD4FD';
const CHALK_RED = '#F26D6D';
const CHALK_YELLOW = '#F7D774';
const CHALK_DIM = '#9FB0A5';
const FONT_LATIN_SERIF = "'Cormorant Garamond', 'Baskerville', 'Palatino Linotype', Georgia, 'Times New Roman', serif";

function stepFps12(t) { return Math.floor(Math.max(0, t) * 12 + 1e-6) / 12; }

function buildChalkPlate(pg, info) {
  const { width: w, height: h, rand } = info;
  pg.fillStyle = '#121C18';
  pg.fillRect(0, 0, w, h);

  const pool = pg.createRadialGradient(w * 0.44, h * 0.38, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.74);
  pool.addColorStop(0, 'rgba(40, 64, 52, 0.88)');
  pool.addColorStop(0.48, 'rgba(24, 40, 33, 0.55)');
  pool.addColorStop(1, 'rgba(8, 13, 11, 0)');
  pg.fillStyle = pool;
  pg.fillRect(0, 0, w, h);

  // 擦板残痕（粉笔灰）：椭圆软斑，四边全羽化，避免硬边
  for (let i = 0; i < 9; i += 1) {
    const x = rand(i * 7 + 1) * w;
    const y = rand(i * 7 + 2) * h;
    const rw = (0.26 + rand(i * 7 + 3) * 0.42) * w;
    const rh = (0.03 + rand(i * 7 + 4) * 0.05) * h;
    pg.save();
    pg.translate(x, y);
    pg.rotate((rand(i * 7 + 5) - 0.5) * 0.5);
    pg.scale(1, rh / rw);
    const sm = pg.createRadialGradient(0, 0, 0, 0, 0, rw * 0.5);
    sm.addColorStop(0, 'rgba(242, 239, 228, 0.05)');
    sm.addColorStop(0.6, 'rgba(242, 239, 228, 0.022)');
    sm.addColorStop(1, 'rgba(242, 239, 228, 0)');
    pg.fillStyle = sm;
    pg.beginPath();
    pg.arc(0, 0, rw * 0.5, 0, Math.PI * 2);
    pg.fill();
    pg.restore();
  }

  // 板面细颗粒（粉笔灰颗粒感）
  for (let i = 0; i < 420; i += 1) {
    const gx = rand(i * 3 + 201) * w;
    const gy = rand(i * 3 + 202) * h;
    const gr = 0.6 + rand(i * 3 + 203) * 1.6;
    pg.fillStyle = `rgba(242, 239, 228, ${0.03 + rand(i * 3 + 204) * 0.05})`;
    pg.beginPath();
    pg.arc(gx, gy, gr, 0, Math.PI * 2);
    pg.fill();
  }
}

function chalkGeom(L) {
  if (L.portrait) {
    return {
      ropeY: L.top + L.ch * 0.585,
      ropeHalf: L.cw * 0.46,
      knotR: Math.round(L.cw * 0.082),
      pxPerUs: L.cw * 0.0042,
      camY: L.top + L.ch * 0.52,
      titleY: L.top + L.ch * 0.085,
      heroY: L.top + L.ch * 0.235,
      heroFs: Math.round(L.cw * 0.215),
      blockDx: L.cw * 0.30,
      nameDy: -L.ch * 0.150,
      subDy: -L.ch * 0.105,
      numDy: L.ch * 0.125,
      nameFs: Math.round(L.cw * 0.046),
      subFs: Math.round(L.cw * 0.032),
      numFs: Math.round(L.cw * 0.074),
      srLen: L.cw * 0.13,
      grLen: L.cw * 0.16,
    };
  }
  return {
    ropeY: L.top + L.ch * 0.68,
    ropeHalf: L.cw * 0.42,
    knotR: Math.round(L.ch * 0.095),
    pxPerUs: L.cw * 0.0036,
    camY: L.top + L.ch * 0.5,
    titleY: L.top + L.ch * 0.08,
    heroY: L.top + L.ch * 0.24,
    heroFs: Math.round(L.ch * 0.19),
    blockDx: L.cw * 0.30,
    nameDy: -L.ch * 0.21,
    subDy: -L.ch * 0.15,
    numDy: L.ch * 0.17,
    nameFs: Math.round(L.ch * 0.058),
    subFs: Math.round(L.ch * 0.04),
    numFs: Math.round(L.ch * 0.09),
    srLen: L.cw * 0.10,
    grLen: L.cw * 0.13,
  };
}

function chalkState(lt) {
  const q = stepFps12(lt);                                   // 12fps 量化：整幕粉笔沸腾
  const rope = easeOutCubic(seg(q, 0.2, 1.3));
  const srP = easeInOutCubic(seg(q, 1.5, 3.2));             // 狭义相对论：向左拽慢
  const grP = easeInOutCubic(seg(q, 3.9, 6.0));             // 广义相对论：向右推快
  const netP = sstep(q, 6.1, 6.9);                          // 对冲结算
  return {
    q,
    rope,
    srP,
    grP,
    netP,
    knotUs: -7 * srP + 45 * grP,
    heroT: lt - 7.2,
    titleA: sstep(q, 0.3, 0.9) * (1 - sstep(q, 6.8, 7.3)),
    srBlockA: sstep(q, 1.4, 2.0),
    grBlockA: sstep(q, 3.8, 4.4),
  };
}

function drawChalkUnder(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look, sim, cinema } = ctx;
  const L = getLayout(W, H);
  const G = chalkGeom(L);
  const st = chalkState(lt);
  const pal = (cinema && cinema.palette) || {};
  const s = L.s;

  const plate = getPlate(look, W, H, 'chalk', buildChalkPlate, 6, 31);
  const camK = easeInOutCubic(seg(lt, 0, duration));
  look.drawRoomPlate(g, plate, W, H, { parallaxX: -10 * camK, parallaxY: 6 * camK, zoom: 1.03 + 0.05 * camK, alpha: 1 });

  // 30fps 丝滑相机缓推（与 12fps 粉笔沸腾形成反差）
  const cam = 1 + 0.06 * easeInOutCubic(seg(lt, 0.4, duration));
  g.save();
  g.translate(L.cx, G.camY);
  g.scale(cam, cam);
  g.translate(-L.cx, -G.camY);

  // 1. 粉笔标题（7.2s 后让位给净差大字）
  if (st.titleA > 0.002) {
    const j = kit.stepJitter(lt, 12, 401, 1.6 * s);
    g.save();
    g.globalAlpha *= st.titleA;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${Math.round(L.cw * 0.075)}px ${FONT_SANS}`;
    g.fillStyle = kit.alphaColor(CHALK_INK, 0.94);
    g.fillText('相对论拔河', L.cx + j.dx, G.titleY + j.dy);
    g.font = `700 ${Math.round(L.cw * 0.028)}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(CHALK_DIM, 0.9);
    g.fillText('TUG OF WAR · 12 FPS', L.cx + j.dx * 0.6, G.titleY + L.cw * 0.058 + j.dy * 0.6);
    g.restore();
  }

  // 2. 绳 = 卫星钟的 μs 数轴
  const ropeL = L.cx - G.ropeHalf;
  const ropeR = L.cx + G.ropeHalf;
  look.drawChalkStroke(g, [[ropeL, G.ropeY], [ropeR, G.ropeY]], {
    progress: st.rope, color: CHALK_INK, width: 8 * s, t: lt, fps: 12, seed: 11, amp: 1.2, grain: 1.0,
  });

  // 3. 数轴刻度（每 20 μs，0 位金线）
  if (st.rope > 0.55) {
    const tickA = sstep(st.rope, 0.55, 0.95);
    for (let us = -60; us <= 80; us += 20) {
      const tx = L.cx + us * G.pxPerUs;
      if (tx < ropeL + 8 * s || tx > ropeR - 8 * s) continue;
      look.drawChalkStroke(g, [[tx, G.ropeY - 11 * s], [tx, G.ropeY + 11 * s]], {
        progress: 1,
        color: us === 0 ? CHALK_YELLOW : CHALK_DIM,
        width: (us === 0 ? 4.2 : 3) * s,
        t: lt, fps: 12, seed: 60 + us, amp: 0.7, grain: 0.7,
        alpha: tickA * (us === 0 ? 0.95 : 0.65),
      });
    }
  }

  // 4. 卫星钟结（沿绳被两股力拽动）
  const kx = L.cx + st.knotUs * G.pxPerUs;
  const knotPts = [];
  for (let i = 0; i <= 28; i += 1) {
    const a = (i / 28) * TAU - Math.PI * 0.5;
    knotPts.push([kx + Math.cos(a) * G.knotR, G.ropeY + Math.sin(a) * G.knotR]);
  }
  look.drawChalkStroke(g, knotPts, {
    progress: st.rope, color: CHALK_INK, width: 6.5 * s, t: lt, fps: 12, seed: 23, amp: 1.2, grain: 0.9,
  });
  const handAng = -Math.PI * 0.5 + (st.knotUs / 38) * 1.25;
  look.drawChalkStroke(g, [
    [kx, G.ropeY],
    [kx + Math.cos(handAng) * G.knotR * 0.7, G.ropeY + Math.sin(handAng) * G.knotR * 0.7],
  ], { progress: st.rope, color: CHALK_YELLOW, width: 5.5 * s, t: lt, fps: 12, seed: 29, amp: 0.9, grain: 0.8 });
  g.fillStyle = kit.alphaColor(CHALK_YELLOW, 0.95 * st.rope);
  g.beginPath();
  g.arc(kx, G.ropeY, 4.5 * s, 0, TAU);
  g.fill();

  // 5. 两股力箭头（SR 粉笔蓝向左拽 / GR 粉笔红向右推）
  if (st.srP > 0.01) {
    const ay = G.ropeY - 40 * s;
    const x0 = kx - G.knotR * 1.5;
    const x1 = x0 - G.srLen * st.srP;
    look.drawChalkStroke(g, [[x0, ay], [x1, ay]], {
      progress: 1, color: CHALK_BLUE, width: 9 * s, t: lt, fps: 12, seed: 37, amp: 1.2, grain: 1.0,
    });
    const hs = 26 * s;
    look.drawChalkStroke(g, [[x1 + hs, ay - hs * 0.62], [x1, ay], [x1 + hs, ay + hs * 0.62]], {
      progress: 1, color: CHALK_BLUE, width: 9 * s, t: lt, fps: 12, seed: 41, amp: 1.0, grain: 0.9,
    });
  }
  if (st.grP > 0.01) {
    const ay = G.ropeY + 40 * s;
    const x0 = kx + G.knotR * 1.5;
    const x1 = x0 + G.grLen * st.grP;
    look.drawChalkStroke(g, [[x0, ay], [x1, ay]], {
      progress: 1, color: CHALK_RED, width: 9 * s, t: lt, fps: 12, seed: 43, amp: 1.2, grain: 1.0,
    });
    const hs = 26 * s;
    look.drawChalkStroke(g, [[x1 - hs, ay - hs * 0.62], [x1, ay], [x1 - hs, ay + hs * 0.62]], {
      progress: 1, color: CHALK_RED, width: 9 * s, t: lt, fps: 12, seed: 47, amp: 1.0, grain: 0.9,
    });
  }

  // 6. 两侧力标签 + 数值
  const drawBlock = (x, color, name, sub, num, alpha, seed) => {
    if (alpha <= 0.002) return;
    const j = kit.stepJitter(lt, 12, seed, 1.4 * s);
    g.save();
    g.globalAlpha *= alpha;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${G.nameFs}px ${FONT_SANS}`;
    g.fillStyle = kit.alphaColor(color, 0.95);
    g.fillText(name, x + j.dx, G.ropeY + G.nameDy + j.dy);
    g.font = `600 ${G.subFs}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(CHALK_INK, 0.86);
    g.fillText(sub, x + j.dx * 0.7, G.ropeY + G.subDy + j.dy * 0.7);
    g.font = `800 ${G.numFs}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(color, 0.97);
    g.fillText(num, x + j.dx, G.ropeY + G.numDy + j.dy);
    g.restore();
  };
  drawBlock(L.cx - G.blockDx, CHALK_BLUE, '狭义相对论', '速度 14,000 km/h', '−7 μs/天', st.srBlockA, 501);
  drawBlock(L.cx + G.blockDx, CHALK_RED, '广义相对论', '高空弱引力', '+45 μs/天', st.grBlockA, 601);

  // 7. 对冲净差括线（0 → 结）
  if (st.netP > 0.01) {
    const by = G.ropeY - 92 * s;
    look.drawChalkStroke(g, [
      [L.cx, by + 14 * s], [L.cx, by], [kx, by], [kx, by + 14 * s],
    ], { progress: st.netP, color: CHALK_YELLOW, width: 5.5 * s, t: lt, fps: 12, seed: 71, amp: 0.9, grain: 0.8 });
    const j = kit.stepJitter(lt, 12, 77, 1.2 * s);
    g.save();
    g.globalAlpha *= st.netP;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(L.cw * 0.038)}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(CHALK_YELLOW, 0.95);
    g.fillText('净差 +38', (L.cx + kx) * 0.5 + j.dx, by - 32 * s + j.dy);
    g.restore();
  }

  // 8. 净差大字：+38 μs / DAY
  if (st.heroT > 0) {
    sim.drawFormulaHero(g, L.cx, G.heroY, st.heroT, {
      width: W,
      height: H,
      text: '+38 μs',
      fontSize: G.heroFs,
      palette: pal,
      alpha: 1,
    });
    const la = sstep(st.heroT, 0.35, 0.8);
    if (la > 0.002) {
      const j = kit.stepJitter(lt, 12, 901, 1.2 * s);
      g.save();
      g.globalAlpha *= la;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${Math.round(G.heroFs * 0.30)}px ${FONT_MONO}`;
      g.fillStyle = kit.alphaColor(CHALK_YELLOW, 0.95);
      g.fillText('每天 / DAY', L.cx + j.dx, G.heroY + G.heroFs * 0.78 + j.dy);
      g.restore();
    }
  }

  g.restore();
}

function drawChalkGlow(g, ctx) {
  const { width: W, height: H, lt, look } = ctx;
  look.drawBokeh(g, W, H, lt, { count: 8, color: '#F2EFE4', alpha: 0.03, minRadius: 26, maxRadius: 70, seed: 57 });
}

// ---------------------------------------------------------------------------
// Act 4｜One Native Move：+38 μs 笔迹展开为工程蓝图城市坐标网 → 38 μs × 光速 = 11.4 km
// ---------------------------------------------------------------------------
const BP_CYAN = '#38BDF8';
const BP_CYAN_HI = '#7DD3FC';
const BP_GRID = '#255285';
const BP_INK = '#E6F1FF';
const BP_DIM = '#93B4D8';
// 线稿用低饱和蓝白（真蓝图的白线感），避免高饱和青把 audit 的 accent 比例顶爆
const BP_LINE = '#B4D2EC';
const HUSH_AT = 5.867;
const HUSH_END = 8.067;

function buildBlueprintPlate(pg, info) {
  const { width: w, height: h } = info;
  pg.fillStyle = '#0A1D37';
  pg.fillRect(0, 0, w, h);
  const pool = pg.createRadialGradient(w * 0.5, h * 0.46, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  // 聚光池压在 audit 的 accent 阈值（chroma>65 & luma>45）之下，只提亮不拉饱和
  pool.addColorStop(0, 'rgba(20, 44, 78, 0.92)');
  pool.addColorStop(0.5, 'rgba(14, 34, 62, 0.6)');
  pool.addColorStop(1, 'rgba(6, 18, 36, 0)');
  pg.fillStyle = pool;
  pg.fillRect(0, 0, w, h);
}

function blueprintGeom(L) {
  if (L.portrait) {
    return {
      cityY: L.top + L.ch * 0.555,
      cityR: Math.min(L.cw * 0.40, L.ch * 0.30),
      noteY: L.top + L.ch * 0.075,
      odoY: L.top + L.ch * 0.178,
      odoFs: Math.round(L.cw * 0.105),
      odoLabelDy: -L.cw * 0.095,
      heroY: L.top + L.ch * 0.235,
      heroFs: Math.round(L.cw * 0.215),
      noteFs: Math.round(L.cw * 0.040),
      hourFs: Math.round(L.cw * 0.036),
    };
  }
  return {
    cityY: L.top + L.ch * 0.66,
    cityR: Math.min(L.cw * 0.20, L.ch * 0.26),
    noteY: L.top + L.ch * 0.055,
    odoY: L.top + L.ch * 0.26,
    odoFs: Math.round(L.H * 0.085),
    odoLabelDy: -L.H * 0.09,
    heroY: L.top + L.ch * 0.235,
    heroFs: Math.round(L.ch * 0.20),
    noteFs: Math.round(L.H * 0.034),
    hourFs: Math.round(L.H * 0.032),
  };
}

function blueprintState(lt) {
  const hours = 24 * seg(lt, 2.4, 5.75);                   // 逐小时漂移
  const fixP = easeInOutCubic(seg(lt, HUSH_AT, 7.9));     // 静默期内：校正归零
  return {
    morph: easeInOutCubic(seg(lt, 0, 1.5)),
    gridP: easeOutCubic(seg(lt, 0.3, 1.7)),
    cityP: sstep(lt, 0.8, 2.0),
    noteA: sstep(lt, 1.5, 2.0),
    hours,
    fixP,
    lockP: sstep(lt, 8.267, 8.85),
    fixA: sstep(lt, HUSH_AT, HUSH_AT + 0.45),
    errKm: 11.4 * (hours / 24) * (1 - fixP),
  };
}

function drawBlueprintUnder(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look, sim, cinema } = ctx;
  const L = getLayout(W, H);
  const G = blueprintGeom(L);
  const st = blueprintState(lt);
  const pal = (cinema && cinema.palette) || {};
  const s = L.s;

  const plate = getPlate(look, W, H, 'blueprint', buildBlueprintPlate, 6, 53);
  const camK = easeInOutCubic(seg(lt, 0, duration));
  look.drawRoomPlate(g, plate, W, H, { parallaxX: 0, parallaxY: -8 * camK, zoom: 1.03 + 0.04 * camK, alpha: 1 });

  // 1. One Native Move：上幕 +38 μs 笔迹下沉放大并溶解，坐标网自其落点向外展开
  if (st.morph < 0.999) {
    const hy = G.heroY + (G.cityY - G.heroY) * st.morph;
    g.save();
    g.translate(L.cx, hy);
    const k = 1 + 1.6 * st.morph;
    g.scale(k, k);
    sim.drawFormulaHero(g, 0, 0, 3.0, {
      width: W,
      height: H,
      text: '+38 μs',
      fontSize: G.heroFs,
      palette: { ...pal, gold: '#E6F1FF', goldHi: '#FFFFFF', sub: '#9CC4E4' },
      alpha: Math.pow(1 - st.morph, 1.2) * 0.96,
    });
    g.restore();
  }

  // 2. 全幅蓝图底格（细格 + 粗格），强化工程图纸质感
  if (st.gridP > 0.002) {
    const fine = Math.max(40, Math.round(W / 27));
    g.save();
    g.lineWidth = 1;
    for (let i = 0, x = 0; x <= W; i += 1, x = i * fine) {
      const major = i % 4 === 0;
      g.strokeStyle = kit.alphaColor(BP_LINE, (major ? 0.085 : 0.034) * st.gridP);
      g.beginPath();
      g.moveTo(x + 0.5, 0);
      g.lineTo(x + 0.5, H);
      g.stroke();
    }
    for (let i = 0, y = 0; y <= H; i += 1, y = i * fine) {
      const major = i % 4 === 0;
      g.strokeStyle = kit.alphaColor(BP_LINE, (major ? 0.085 : 0.034) * st.gridP);
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(W, y + 0.5);
      g.stroke();
    }
    g.restore();
  }

  // 3. 城市坐标网（圆形裁切 = 蓝图雷达底图）
  g.save();
  g.beginPath();
  g.arc(L.cx, G.cityY, G.cityR, 0, TAU);
  g.clip();

  const step = G.cityR / 3;
  const ext = G.cityR * st.gridP;
  g.strokeStyle = kit.alphaColor(BP_GRID, 0.62);
  g.lineWidth = Math.max(1, 1.2 * s);
  for (let i = -3; i <= 3; i += 1) {
    const off = i * step;
    g.beginPath();
    g.moveTo(L.cx + off, G.cityY - ext);
    g.lineTo(L.cx + off, G.cityY + ext);
    g.stroke();
    g.beginPath();
    g.moveTo(L.cx - ext, G.cityY + off);
    g.lineTo(L.cx + ext, G.cityY + off);
    g.stroke();
  }

  // 3. 街区 + 建筑轮廓（确定性布局）
  if (st.cityP > 0.002) {
    const inset = step * 0.13;
    for (let ix = -3; ix < 3; ix += 1) {
      for (let iy = -3; iy < 3; iy += 1) {
        const dist = Math.hypot(ix + 0.5, iy + 0.5) / 3.2;
        const a = sstep(st.cityP, dist * 0.7, dist * 0.7 + 0.3);
        if (a <= 0.002) continue;
        const x0 = L.cx + ix * step + inset;
        const y0 = G.cityY + iy * step + inset;
        const bw = step - inset * 2;
        const bh = step - inset * 2;
        g.save();
        g.globalAlpha *= a;
        g.fillStyle = kit.alphaColor(BP_CYAN, 0.055);
        g.fillRect(x0, y0, bw, bh);
        g.strokeStyle = kit.alphaColor(BP_LINE, 0.5);
        g.lineWidth = Math.max(1, 1.3 * s);
        g.strokeRect(x0, y0, bw, bh);
        const n = 1 + Math.floor(kit.seededRandom(ix * 31 + iy * 17 + 5) * 2);
        for (let b = 0; b < n; b += 1) {
          const rx = kit.seededRandom(ix * 13 + iy * 7 + b * 3 + 1);
          const ry = kit.seededRandom(ix * 17 + iy * 11 + b * 5 + 2);
          const rw = bw * (0.28 + rx * 0.3);
          const rh = bh * (0.28 + ry * 0.3);
          g.strokeStyle = kit.alphaColor(BP_LINE, 0.3);
          g.strokeRect(x0 + (bw - rw) * rx, y0 + (bh - rh) * ry, rw, rh);
        }
        g.restore();
      }
    }
  }
  g.restore();

  // 4. 城市边界（虚线圆 + 四向刻度）
  if (st.cityP > 0.002) {
    g.save();
    g.setLineDash([10 * s, 8 * s]);
    g.strokeStyle = kit.alphaColor(BP_CYAN, 0.5 * st.cityP);
    g.lineWidth = Math.max(1.2, 1.8 * s);
    g.beginPath();
    g.arc(L.cx, G.cityY, G.cityR, 0, TAU);
    g.stroke();
    g.restore();
    g.save();
    g.strokeStyle = kit.alphaColor(BP_CYAN_HI, 0.7 * st.cityP);
    g.lineWidth = Math.max(1.2, 2 * s);
    for (let q = 0; q < 4; q += 1) {
      const qa = q * Math.PI * 0.5;
      g.beginPath();
      g.moveTo(L.cx + Math.cos(qa) * (G.cityR - 10 * s), G.cityY + Math.sin(qa) * (G.cityR - 10 * s));
      g.lineTo(L.cx + Math.cos(qa) * (G.cityR + 10 * s), G.cityY + Math.sin(qa) * (G.cityR + 10 * s));
      g.stroke();
    }
    g.restore();
  }

  // 5. 红色真实漂移环（每 2 小时一圈，逐圈吞没城市）
  const shrink = 1 - st.fixP;
  const ringN = Math.floor(st.hours / 2);
  for (let k = 1; k <= ringN; k += 1) {
    const rk = (k / 12) * G.cityR * shrink;
    if (rk < 2) continue;
    const newest = k === ringN;
    g.save();
    g.strokeStyle = kit.alphaColor(CORAL, newest ? 0.95 : 0.5);
    g.lineWidth = Math.max(1.2, (newest ? 3 : 1.8) * s);
    g.beginPath();
    g.arc(L.cx, G.cityY, rk, 0, TAU);
    g.stroke();
    g.restore();
  }
  if (ringN >= 1) {
    const rk = (ringN / 12) * G.cityR * shrink;
    if (rk >= 2) {
      const la = -0.72;
      g.save();
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.font = `700 ${G.hourFs}px ${FONT_MONO}`;
      g.fillStyle = kit.alphaColor(CORAL, 0.95);
      g.fillText(`${ringN * 2} h`, L.cx + Math.cos(la) * (rk + 26 * s), G.cityY + Math.sin(la) * (rk + 26 * s));
      g.restore();
    }
  }

  // 6. 蓝色理想定位点（固定不动）+ 红色真实漂移点
  const driftR = (st.hours / 24) * G.cityR * shrink;
  g.save();
  g.strokeStyle = kit.alphaColor(ICE_HI, 0.9);
  g.lineWidth = Math.max(1.5, 2.2 * s);
  g.beginPath();
  g.arc(L.cx, G.cityY, 13 * s, 0, TAU);
  g.stroke();
  g.fillStyle = kit.alphaColor(ICE, 0.95);
  g.beginPath();
  g.arc(L.cx, G.cityY, 4.5 * s, 0, TAU);
  g.fill();
  g.restore();
  if (driftR > 2) {
    const da = 0.62;
    const dx = L.cx + Math.cos(da) * driftR;
    const dy = G.cityY + Math.sin(da) * driftR;
    g.save();
    g.strokeStyle = kit.alphaColor(CORAL, 0.8);
    g.lineWidth = Math.max(1.5, 2.2 * s);
    g.beginPath();
    g.moveTo(L.cx, G.cityY);
    g.lineTo(dx, dy);
    g.stroke();
    g.fillStyle = kit.alphaColor(CORAL, 0.95);
    g.beginPath();
    g.arc(dx, dy, 6.5 * s, 0, TAU);
    g.fill();
    g.restore();
  }

  // 7. 校正锁定脉冲（8.267s 钟声落点）+ 锁定十字括号
  if (st.lockP > 0.002 && st.lockP < 0.999) {
    g.save();
    g.strokeStyle = kit.alphaColor(ICE_HI, (1 - st.lockP) * 0.9);
    g.lineWidth = Math.max(1.5, 2.4 * s);
    g.beginPath();
    g.arc(L.cx, G.cityY, (16 + 64 * st.lockP) * s, 0, TAU);
    g.stroke();
    g.restore();
  }
  if (st.lockP > 0.002) {
    const b = (34 - 10 * (1 - st.lockP)) * s;
    const c = 12 * s;
    g.save();
    g.strokeStyle = kit.alphaColor(ICE_HI, 0.92 * st.lockP);
    g.lineWidth = Math.max(1.8, 2.8 * s);
    for (let q = 0; q < 4; q += 1) {
      const sx = q % 2 === 0 ? -1 : 1;
      const sy = q < 2 ? -1 : 1;
      g.beginPath();
      g.moveTo(L.cx + sx * b, G.cityY + sy * (b - c));
      g.lineTo(L.cx + sx * b, G.cityY + sy * b);
      g.lineTo(L.cx + sx * (b - c), G.cityY + sy * b);
      g.stroke();
    }
    g.restore();
  }

  // 8. 顶部算式 / 校正标注 / 归零标注
  const lockA = sstep(lt, 8.267, 8.7);
  const drawNote = (text, color, alpha) => {
    if (alpha <= 0.002) return;
    g.save();
    g.globalAlpha *= alpha;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${G.noteFs}px ${FONT_MONO}`;
    g.fillStyle = kit.alphaColor(color, 0.95);
    g.fillText(text, L.cx, G.noteY);
    g.restore();
  };
  drawNote('38 μs × 299,792 km/s =', BP_CYAN_HI, st.noteA * (1 - st.fixA));
  drawNote('发射前校正 · 卫星钟 −38 μs', CORAL, st.fixA * (1 - lockA));
  drawNote('误差归零 · 定位锁定', ICE_HI, lockA);

  // 9. 漂移量滚轮（11.4 km → 校正归零）
  if (st.noteA > 0.002) {
    g.save();
    g.globalAlpha *= st.noteA;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(Math.max(18, G.odoFs * 0.34))}px ${FONT_SANS}`;
    g.fillStyle = kit.alphaColor(BP_DIM, 0.92);
    g.fillText(st.lockP > 0.5 ? '漂移已校正' : '每天漂移 · 示意放大', L.cx, G.odoY + G.odoLabelDy);
    g.restore();
    const scaled = st.errKm * 10;
    const fl = Math.floor(scaled + 1e-9);
    const roll = scaled - fl;
    sim.drawOdometerCounter(g, L.cx, G.odoY, `${(fl / 10).toFixed(1)} km`, {
      width: W,
      height: H,
      fontSize: G.odoFs,
      color: st.lockP > 0.5 ? ICE_HI : CORAL,
      rollPhase: roll,
      alpha: st.noteA,
    });
  }
}

function drawBlueprintGlow(g, ctx) {
  const { width: W, height: H, lt, look } = ctx;
  look.drawBokeh(g, W, H, lt, { count: 10, color: '#1C4E7A', alpha: 0.035, minRadius: 28, maxRadius: 80, seed: 67 });
}

// ---------------------------------------------------------------------------
// Act 5｜百年时空轴 + 三张微光卡片 + 尾帧金句（常亮不黑屏）
// ---------------------------------------------------------------------------
const TIMELINE_NODES = Object.freeze([
  { pos: 0.03, label: '1905', sub: '狭义相对论', colorKey: 'ice' },
  { pos: 0.35, label: '1915', sub: '广义相对论', colorKey: 'gold' },
  { pos: 0.67, label: '1978', sub: '首颗 GPS', colorKey: 'coral' },
  { pos: 0.97, label: 'NOW', sub: '你的定位', colorKey: 'coral', isCurrent: true },
]);

const TIMELINE_CARDS = Object.freeze([
  { tag: '1905 · SR', title: '狭义相对论', metric: '−7 μs / 天', body: '卫星时速 14,000 公里，钟被拖慢', accent: 'ice' },
  { tag: '1915 · GR', title: '广义相对论', metric: '+45 μs / 天', body: '两万公里高空引力弱，钟被推快', accent: 'gold' },
  { tag: '1978 · GPS', title: '首颗 GPS 卫星', metric: '净差 +38 μs / 天', body: '工程师提前把卫星钟调慢', accent: 'coral' },
]);

function timelineGeom(L) {
  if (L.portrait) {
    const k = 1.3;
    return {
      k,
      w: L.cw / k,
      spineY: L.top + L.ch * 0.11,
      quoteAt: 6.1,
      quoteY: L.top + L.ch * 0.855,
      quoteFs: Math.round(L.cw * 0.064),
    };
  }
  return {
    k: 1.0,
    w: L.cw * 0.86,
    spineY: L.top + L.ch * 0.16,
    quoteAt: 6.1,
    quoteY: L.top + L.ch * 0.86,
    quoteFs: Math.round(L.H * 0.046),
  };
}

function drawTimelineUnder(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look, sim, cinema } = ctx;
  const L = getLayout(W, H);
  const G = timelineGeom(L);
  const s = L.s;
  const pal = (cinema && cinema.palette) || {};
  const ACCENTS = [pal.ice || '#7CD4FD', pal.gold || '#F7D774', pal.coral || '#FF6B5E'];

  const plate = getPlate(look, W, H, 'space', buildSpacePlate);
  const camK = easeInOutCubic(seg(lt, 0, duration));
  look.drawRoomPlate(g, plate, W, H, { parallaxX: 8 * camK, parallaxY: -6 * camK, zoom: 1.04 + 0.05 * camK, alpha: 1 });
  look.drawStarfield(g, W, H, lt, { count: 240, seed: 733, glowAlpha: 0 });

  // 1. 百年时空轴（放大 1.3× 以保证移动端可读）+ 全程缓慢推进
  const push = 0.975 + 0.025 * easeInOutCubic(seg(lt, 0, duration));
  g.save();
  g.translate(L.cx, G.spineY);
  g.scale(G.k * push, G.k * push);

  // 1. NOW 节点：向外扩散的定位脉冲环（画在时间轴之下，不压标签）
  if (lt > 2.2) {
    const nx = -G.w * 0.5 + G.w * 0.97;
    for (let r = 0; r < 2; r += 1) {
      const ph = (((lt - 2.2) + r * 0.9) % 1.8) / 1.8;
      const rr = (14 + 86 * ph) * s / (G.k * push);
      g.save();
      g.strokeStyle = kit.alphaColor(ACCENTS[2], 0.85 * (1 - ph));
      g.lineWidth = Math.max(1.4, 2.6 * s / (G.k * push));
      g.beginPath();
      g.arc(nx, 0, rr, 0, TAU);
      g.stroke();
      g.restore();
    }
  }

  sim.drawCosmosTimeline(g, -G.w * 0.5, 0, G.w, lt, {
    width: W,
    height: H,
    nodes: TIMELINE_NODES,
    cards: TIMELINE_CARDS,
    lineDuration: 1.7,
    cardStart: 1.5,
    cardStagger: 0.72,
    stackPortrait: L.portrait,
  });

  // 2. 时间光点：沿脊线从 1905 飞向 NOW（循环），尾段持续有戏
  if (lt > 1.75) {
    const ph = ((lt - 1.75) % 2.0) / 1.6;
    if (ph <= 1) {
      const p = easeInOutCubic(ph);
      const hx = -G.w * 0.5 + G.w * (0.03 + 0.94 * p);
      const k = 1 / (G.k * push);
      const tail = 170 * s * k;
      const tg = g.createLinearGradient(hx - tail, 0, hx, 0);
      tg.addColorStop(0, kit.alphaColor(GOLD_HI, 0));
      tg.addColorStop(1, kit.alphaColor(GOLD_HI, 0.8));
      g.strokeStyle = tg;
      g.lineWidth = 5.5 * s * k;
      g.beginPath();
      g.moveTo(hx - tail, 0);
      g.lineTo(hx, 0);
      g.stroke();
      const rr = 34 * s * k;
      const rg = g.createRadialGradient(hx, 0, 0, hx, 0, rr);
      rg.addColorStop(0, kit.alphaColor('#FFFFFF', 0.96));
      rg.addColorStop(0.32, kit.alphaColor(GOLD_HI, 0.6));
      rg.addColorStop(1, kit.alphaColor(GOLD, 0));
      g.fillStyle = rg;
      g.beginPath();
      g.arc(hx, 0, rr, 0, TAU);
      g.fill();
    }
  }

  // 3. 三张卡片按阅读顺序逐张点亮（每 0.75s 一张，循环）
  if (lt > 3.4) {
    const seq = ((lt - 3.4) / 0.75) % 3;
    const idx = Math.floor(seq);
    const a = Math.sin((seq - idx) * Math.PI);
    const top = 78 + idx * 166;
    g.save();
    g.globalAlpha *= a;
    g.fillStyle = kit.alphaColor(ACCENTS[idx], 0.11);
    g.fillRect(-G.w * 0.5, top, G.w, 148);
    g.fillStyle = kit.alphaColor('#FFFFFF', 0.6);
    g.fillRect(-G.w * 0.5 + 16, top, G.w - 32, 4);
    g.restore();
  }
  g.restore();

  // 5. 尾帧金句（常亮不黑屏）
  const qA = sstep(lt, G.quoteAt, G.quoteAt + 0.7);
  if (qA > 0.002) {
    const rise = (1 - easeOutCubic(seg(lt, G.quoteAt, G.quoteAt + 0.9))) * 22 * s;
    const y1 = G.quoteY - G.quoteFs * 0.66 + rise;
    const y2 = G.quoteY + G.quoteFs * 0.66 + rise;
    g.save();
    g.globalAlpha *= qA;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = kit.alphaColor(GOLD, 0.55);
    g.shadowBlur = 22 * s;
    g.font = `800 ${G.quoteFs}px ${FONT_SERIF}`;
    g.fillStyle = kit.alphaColor(GOLD_HI, 0.98);
    g.fillText('你以为最遥远的公式，', L.cx, y1);
    g.fillStyle = kit.alphaColor(INK, 0.98);
    g.fillText('每天都在为你指路。', L.cx, y2);
    g.shadowBlur = 0;
    // 金线
    const lw = L.cw * 0.34 * easeOutCubic(seg(lt, G.quoteAt + 0.3, G.quoteAt + 1.2));
    g.strokeStyle = kit.alphaColor(GOLD, 0.9);
    g.lineWidth = Math.max(1.5, 2.4 * s);
    g.beginPath();
    g.moveTo(L.cx - lw, G.quoteY + G.quoteFs * 1.5);
    g.lineTo(L.cx + lw, G.quoteY + G.quoteFs * 1.5);
    g.stroke();

    // 金句扫光（每 2.2s 一次）
    const sh = ((lt - G.quoteAt - 0.9) % 2.2) / 1.1;
    if (lt > G.quoteAt + 0.9 && sh <= 1) {
      const bx = L.cx - L.cw * 0.5 + L.cw * sh;
      g.save();
      g.beginPath();
      g.rect(bx - 70 * s, y1 - G.quoteFs * 0.8, 140 * s, (y2 - y1) + G.quoteFs * 1.6);
      g.clip();
      g.shadowBlur = 0;
      g.fillStyle = kit.alphaColor('#FFFFFF', 0.92);
      g.fillText('你以为最遥远的公式，', L.cx, y1);
      g.fillText('每天都在为你指路。', L.cx, y2);
      g.restore();
    }
    g.restore();
  }
}

function drawTimelineGlow(g, ctx) {
  const { width: W, height: H, lt, look } = ctx;
  look.drawBokeh(g, W, H, lt, { count: 12, color: '#1C4E7A', alpha: 0.04, minRadius: 30, maxRadius: 90, seed: 89 });
}

// ---------------------------------------------------------------------------
// 抖音封面：9:16 竖版海报（所有关键文字落在中央 3:4 裁切安全区内）
// ---------------------------------------------------------------------------
function coverGeom(W, H) {
  const portrait = H > W;
  const s = Math.min(W, H) / 1080;
  const cx = W * 0.5;
  if (portrait) {
    return {
      s, cx,
      badgeY: H * 0.118,
      badgeFs: Math.round(W * 0.036),
      globeY: H * 0.298,
      globeR: Math.min(W * 0.315, H * 0.121),
      titleY: H * 0.468,
      titleFs: Math.round(W * 0.102),
      subY: H * 0.538,
      subFs: Math.round(W * 0.068),
      numY: H * 0.645,
      numFs: Math.round(W * 0.243),
      unitFs: Math.round(W * 0.104),
      ruleY: H * 0.724,
      tagY: H * 0.761,
      tagFs: Math.round(W * 0.0355),
      footY: H * 0.800,
      footFs: Math.round(W * 0.0300),
    };
  }
  return {
    s, cx,
    badgeY: H * 0.085,
    badgeFs: Math.round(H * 0.030),
    globeY: H * 0.400,
    globeR: Math.min(H * 0.255, W * 0.135),
    titleY: H * 0.170,
    titleFs: Math.round(H * 0.105),
    subY: H * 0.272,
    subFs: Math.round(H * 0.062),
    numY: H * 0.760,
    numFs: Math.round(H * 0.230),
    unitFs: Math.round(H * 0.100),
    ruleY: H * 0.845,
    tagY: H * 0.878,
    tagFs: Math.round(H * 0.034),
    footY: H * 0.930,
    footFs: Math.round(H * 0.029),
  };
}

function drawCoverUnder(g, ctx) {
  const { width: W, height: H, lt, kit, look, sim } = ctx;
  const G = coverGeom(W, H);
  const s = G.s;

  const plate = getPlate(look, W, H, 'space', buildSpacePlate);
  look.drawRoomPlate(g, plate, W, H, { zoom: 1.02, alpha: 1 });
  look.drawStarfield(g, W, H, lt, { count: 300, seed: 517, glowAlpha: 0 });

  // 1. 地球 + 卫星 + 金色定位弧（单一巨大主体）
  const globe = sim.drawGlobeArc(g, G.cx, G.globeY, G.globeR, lt, {
    width: W,
    height: H,
    from: { lat: 31.23, lon: 121.47, label: '' },
    to: { lat: 39.9, lon: 116.4, label: '' },
    progress: 1,
    centerLat: 35.4,
    centerLon: 119.2,
    idleSpin: 1.1,
    arcHeight: 0.26,
    arcColor: GOLD,
    arcHiColor: GOLD_HI,
    atmosphereColor: ICE,
    coastColor: kit.alphaColor(ICE_HI, 0.84),
    showLabels: false,
    showTelemetry: false,
    showCompassRing: true,
    alpha: 1,
  });

  const orbitR = G.globeR * 1.18;
  const satAng = -0.60;
  const sx = G.cx + Math.cos(satAng) * orbitR;
  const sy = G.globeY + Math.sin(satAng) * orbitR;
  g.save();
  g.setLineDash([5 * s, 9 * s]);
  g.strokeStyle = kit.alphaColor(ICE, 0.32);
  g.lineWidth = Math.max(1.2, 1.6 * s);
  g.beginPath();
  g.arc(G.cx, G.globeY, orbitR, -2.86, -0.10);
  g.stroke();
  g.restore();
  drawSatellite(g, kit, sx, sy, Math.round(G.globeR * 0.185), satAng + Math.PI * 0.5, 1);

  // 2. 地面实点：冰蓝理想点 + 珊瑚红漂移点（封面唯一红点，指路）
  const toPos = globe && globe.toPos && globe.toPos.z > 0.05
    ? globe.toPos
    : { sx: G.cx, sy: G.globeY + G.globeR * 0.2 };
  const dxv = toPos.sx - G.cx;
  const dyv = toPos.sy - G.globeY;
  const dl = Math.hypot(dxv, dyv) || 1;
  const drift = G.globeR * 0.20;
  const rx = toPos.sx + (dxv / dl) * drift;
  const ry = toPos.sy + (dyv / dl) * drift;

  g.save();
  g.strokeStyle = kit.alphaColor(ICE_HI, 0.9);
  g.lineWidth = Math.max(1.4, 2 * s);
  g.beginPath();
  g.arc(toPos.sx, toPos.sy, G.globeR * 0.075, 0, TAU);
  g.stroke();
  g.fillStyle = kit.alphaColor(ICE, 0.95);
  g.beginPath();
  g.arc(toPos.sx, toPos.sy, G.globeR * 0.022, 0, TAU);
  g.fill();
  g.strokeStyle = kit.alphaColor(CORAL, 0.9);
  g.lineWidth = Math.max(1.4, 2.2 * s);
  g.beginPath();
  g.moveTo(toPos.sx, toPos.sy);
  g.lineTo(rx, ry);
  g.stroke();
  g.fillStyle = kit.alphaColor(CORAL, 0.98);
  g.beginPath();
  g.arc(rx, ry, G.globeR * 0.038, 0, TAU);
  g.fill();
  g.restore();

  // 3. 顶部系列徽章
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${G.badgeFs}px ${FONT_SANS}`;
  const badgeText = 'VIBE 知识大赏 · 硬核科普';
  const btw = g.measureText(badgeText).width;
  const bpadX = G.badgeFs * 0.95;
  const bpadY = G.badgeFs * 0.62;
  const bw = btw + bpadX * 2;
  const bh = G.badgeFs + bpadY * 2;
  roundRectPath(g, G.cx - bw * 0.5, G.badgeY - bh * 0.5, bw, bh, bh * 0.5);
  g.fillStyle = 'rgba(255, 243, 204, 0.07)';
  g.fill();
  g.strokeStyle = kit.alphaColor(GOLD, 0.62);
  g.lineWidth = Math.max(1, 1.4 * s);
  g.stroke();
  g.fillStyle = kit.alphaColor(GOLD_HI, 0.96);
  g.fillText(badgeText, G.cx, G.badgeY + 0.5 * s);
  g.restore();

  // 4. 主标题（三行，全部在中轴）
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0, 0, 0, 0.55)';
  g.shadowBlur = 18 * s;
  g.font = `900 ${G.titleFs}px ${FONT_SANS}`;
  g.fillStyle = kit.alphaColor(INK, 0.99);
  g.fillText('没有爱因斯坦', G.cx, G.titleY);
  g.shadowBlur = 0;
  g.font = `800 ${G.subFs}px ${FONT_SANS}`;
  g.fillStyle = kit.alphaColor(SUB, 0.96);
  g.fillText('你的导航每天会飘走', G.cx, G.subY);
  g.restore();

  // 5. 巨号答案：11 公里（珊瑚红 + 极细冰蓝错版，印刷质感）
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 ${G.numFs}px ${FONT_SANS}`;
  const numW = g.measureText('11').width;
  g.font = `900 ${G.unitFs}px ${FONT_SANS}`;
  const unitW = g.measureText('公里').width;
  const gapC = G.numFs * 0.06;
  const totalW = numW + gapC + unitW;
  const x0 = G.cx - totalW * 0.5;

  g.textAlign = 'left';
  g.font = `900 ${G.numFs}px ${FONT_SANS}`;
  g.fillStyle = kit.alphaColor(ICE, 0.22);
  g.fillText('11', x0 + 2.4 * s, G.numY - 2.4 * s);
  g.fillStyle = kit.alphaColor(CORAL, 0.99);
  g.shadowColor = 'rgba(252, 89, 63, 0.55)';
  g.shadowBlur = 34 * s;
  g.fillText('11', x0, G.numY);
  g.shadowBlur = 0;

  g.font = `900 ${G.unitFs}px ${FONT_SANS}`;
  g.fillStyle = kit.alphaColor(ICE, 0.20);
  g.fillText('公里', x0 + numW + gapC + 2 * s, G.numY - 2 * s);
  g.fillStyle = kit.alphaColor(GOLD_HI, 0.99);
  g.shadowColor = 'rgba(248, 216, 147, 0.45)';
  g.shadowBlur = 26 * s;
  g.fillText('公里', x0 + numW + gapC, G.numY);
  g.shadowBlur = 0;
  g.restore();

  // 6. 分隔发丝线 + 公式副标
  g.save();
  const lw = W * 0.30;
  g.strokeStyle = kit.alphaColor(GOLD, 0.55);
  g.lineWidth = Math.max(1, 1.7 * s);
  g.beginPath();
  g.moveTo(G.cx - lw, G.ruleY);
  g.lineTo(G.cx - lw * 0.12, G.ruleY);
  g.moveTo(G.cx + lw * 0.12, G.ruleY);
  g.lineTo(G.cx + lw, G.ruleY);
  g.stroke();
  g.fillStyle = kit.alphaColor(GOLD_HI, 0.95);
  g.beginPath();
  g.arc(G.cx, G.ruleY, 3.2 * s, 0, TAU);
  g.fill();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${G.tagFs}px ${FONT_MONO}`;
  g.fillStyle = kit.alphaColor(ICE_HI, 0.92);
  g.fillText('38 μs × 299,792 km/s = 11.4 km', G.cx, G.tagY);
  g.font = `700 ${G.footFs}px ${FONT_SANS}`;
  g.fillStyle = kit.alphaColor(MUTE, 0.95);
  g.fillText('GPS 每天都要用的相对论', G.cx, G.footY);
  g.restore();
}

function drawCoverGlow(g, ctx) {
  const { width: W, height: H, lt, look } = ctx;
  const G = coverGeom(W, H);
  // 地球后方冷光 + 答案数字后方暖红光晕（只在发光层吃 Halation）
  const rg = g.createRadialGradient(G.cx, G.globeY, G.globeR * 0.1, G.cx, G.globeY, G.globeR * 1.9);
  rg.addColorStop(0, 'rgba(40, 110, 150, 0.30)');
  rg.addColorStop(0.55, 'rgba(20, 60, 96, 0.14)');
  rg.addColorStop(1, 'rgba(6, 14, 28, 0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);

  const nr = G.numFs * 1.9;
  const ng = g.createRadialGradient(G.cx, G.numY, 0, G.cx, G.numY, nr);
  ng.addColorStop(0, 'rgba(252, 89, 63, 0.18)');
  ng.addColorStop(0.5, 'rgba(252, 89, 63, 0.06)');
  ng.addColorStop(1, 'rgba(252, 89, 63, 0)');
  g.fillStyle = ng;
  g.fillRect(0, 0, W, H);

  look.drawBokeh(g, W, H, lt, { count: 10, color: '#1C4E7A', alpha: 0.035, minRadius: 26, maxRadius: 78, seed: 71 });
}

// ---------------------------------------------------------------------------
// 导出：按 props.act 分幕
// ---------------------------------------------------------------------------
export function drawUnder(g, ctx) {
  const act = (ctx.props && ctx.props.act) || 'hook';
  if (act === 'cover') drawCoverUnder(g, ctx);
  else if (act === 'hook') drawHookUnder(g, ctx);
  else if (act === 'warp') drawWarpUnder(g, ctx);
  else if (act === 'chalk') drawChalkUnder(g, ctx);
  else if (act === 'blueprint') drawBlueprintUnder(g, ctx);
  else drawTimelineUnder(g, ctx);
}

export function draw(g, ctx) {
  const act = (ctx.props && ctx.props.act) || 'hook';
  if (act === 'cover') drawCoverGlow(g, ctx);
  else if (act === 'hook') drawHookGlow(g, ctx);
  else if (act === 'warp') drawWarpGlow(g, ctx);
  else if (act === 'chalk') drawChalkGlow(g, ctx);
  else if (act === 'blueprint') drawBlueprintGlow(g, ctx);
  else drawTimelineGlow(g, ctx);
}
