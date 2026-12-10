// CodePop Flagship Vibe Knowledge Film: 《一张纸对折 42 次，如何捅穿月球？》
// Pure deterministic Canvas 2D dual-layer renderer (`drawUnder` solid physical craft + `draw` optical glow).
// Zero npm dependencies, 100% pure functions of `ctx.lt` / `ctx.timeSec` / `ctx.beatEnergy` / `ctx.beatGrid`.
// Dual-aspect responsive: 16:9 (1920x1080) & 9:16 (1080x2060 Douyin safe zones).

const TAU = Math.PI * 2;
const FONT_SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, serif";
const FONT_LATIN = "'Cormorant Garamond', 'Baskerville', Georgia, 'Times New Roman', serif";
const FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', 'Consolas', ui-monospace, monospace";

// Locked 3-line Color-as-Vocabulary palette for `vibe-gilded` (low-saturation neutrals prevent FLOOD >6%)
const COL = Object.freeze({
  bgWarm: '#090604',
  deskDark: '#16100B',
  deskMid: '#231A13',
  paperLight: '#E8E2D4',    // max-min = 20 (<65, never triggers FLOOD)
  paperMid: '#D4CCB9',      // max-min = 27
  paperShadow: '#9B9281',   // max-min = 26
  paperEdge: '#6E6659',
  ink: '#E8E3D9',
  dim: '#B8B0A3',
  mute: '#7F786E',
  brass: '#DDBD74',         // Focal accent 1: measurement & 2^n truth
  brassHi: '#F3DFB4',
  brassLo: '#8D6E39',
  slate: '#7D92A6',         // Quiet baseline: human linear intuition
  slateDim: '#4E5E6E',
  vermilion: '#D9583C',     // Focal accent 2: breakthrough / error contrast
  earthDark: '#131E2B',
  earthAtm: '#5B7C99',
  moonBase: '#D9D5CC',
  moonShadow: '#494744',
});

// Immutable size-keyed offscreen room plates (baked once per resolution, 100% deterministic)
const roomPlateCache = new Map();

function seg(t, a, b) {
  if (b <= a) return t >= b ? 1 : 0;
  return Math.max(0, Math.min(1, (t - a) / (b - a)));
}

function smooth(u) {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
}

function smoothstep(t, a, b) {
  return smooth(seg(t, a, b));
}

function getLayout(W, H) {
  const portrait = H > W;
  const s = Math.min(W, H) / 1080;
  if (portrait) {
    // Douyin 9:16 (1080x2060): top 12%, bottom 22% (subtitles at 72%-79%), symmetric 12% sides
    // Keeps optical center strictly at W * 0.50 while clearing Douyin's right action buttons
    const side = W * 0.12;
    const left = side;
    const right = W - side;
    const top = H * 0.13;
    const bottom = H * 0.695;
    return {
      W, H, portrait, s,
      left, right, top, bottom,
      cw: right - left,
      ch: bottom - top,
      cx: W * 0.5,
      cy: top + (bottom - top) * 0.50,
    };
  }
  const left = W * 0.06;
  const right = W * 0.94;
  const top = H * 0.11;
  const bottom = H * 0.79;
  return {
    W, H, portrait, s,
    left, right, top, bottom,
    cw: right - left,
    ch: bottom - top,
    cx: W * 0.5,
    cy: top + (bottom - top) * 0.49,
  };
}

function getAtelierPlate(look, W, H, variant = 'desk') {
  const key = `${variant}:${W}x${H}`;
  if (roomPlateCache.has(key)) return roomPlateCache.get(key);
  const plate = look.createRoomPlate(W, H, (pg, info) => {
    const pw = info.width;
    const ph = info.height;
    const rand = info.rand;
    const portrait = ph > pw;
    const sc = Math.min(pw, ph) / 1080;

    if (variant === 'desk') {
      // Warm dark watchmaker/scholar workbench with architectural shelving along flanks
      const bgGrad = pg.createRadialGradient(pw * 0.5, ph * (portrait ? 0.38 : 0.44), 0, pw * 0.5, ph * 0.46, Math.max(pw, ph) * 0.72);
      bgGrad.addColorStop(0, '#241B14');
      bgGrad.addColorStop(0.45, '#15100C');
      bgGrad.addColorStop(1, '#070504');
      pg.fillStyle = bgGrad;
      pg.fillRect(0, 0, pw, ph);

      // Subtle architectural arched alcoves & shelving silhouettes at outer edges (center stays clean)
      pg.fillStyle = '#0D0907';
      const flankW = pw * (portrait ? 0.11 : 0.15);
      pg.fillRect(0, 0, flankW, ph);
      pg.fillRect(pw - flankW, 0, flankW, ph);

      // Horizontal workbench wood planks & subtle grain streaks
      pg.strokeStyle = 'rgba(210,196,174,0.032)';
      pg.lineWidth = Math.max(1, 1.5 * sc);
      for (let i = 0; i < 36; i += 1) {
        const y = (i / 36) * ph + (rand(i * 3) - 0.5) * 14 * sc;
        pg.beginPath();
        pg.moveTo(0, y);
        pg.lineTo(pw, y + (rand(i * 3 + 1) - 0.5) * 8 * sc);
        pg.stroke();
      }

      // Faint dark drafting mat frame centered on workbench
      const matW = pw * (portrait ? 0.80 : 0.72);
      const matH = ph * (portrait ? 0.54 : 0.66);
      const matX = (pw - matW) * 0.5;
      const matY = ph * (portrait ? 0.14 : 0.12);
      pg.fillStyle = 'rgba(12,10,9,0.52)';
      pg.fillRect(matX, matY, matW, matH);
      pg.strokeStyle = 'rgba(218,195,150,0.075)';
      pg.lineWidth = Math.max(1, 1.4 * sc);
      pg.strokeRect(matX, matY, matW, matH);

      // Soft brass-colored table lamp falloff pool from top-left
      const lamp = pg.createRadialGradient(pw * 0.24, ph * 0.12, 0, pw * 0.35, ph * 0.32, Math.max(pw, ph) * 0.62);
      lamp.addColorStop(0, 'rgba(130,108,82,0.16)');
      lamp.addColorStop(0.55, 'rgba(72,58,42,0.06)');
      lamp.addColorStop(1, 'rgba(0,0,0,0)');
      pg.fillStyle = lamp;
      pg.fillRect(0, 0, pw, ph);
    } else if (variant === 'studio') {
      // Cool-warm slate drafting table for Act 2 microscopic loupe & exponential graph
      const bgGrad = pg.createRadialGradient(pw * 0.5, ph * 0.42, 0, pw * 0.5, ph * 0.45, Math.max(pw, ph) * 0.75);
      bgGrad.addColorStop(0, '#1B1A1D');
      bgGrad.addColorStop(0.55, '#101014');
      bgGrad.addColorStop(1, '#060609');
      pg.fillStyle = bgGrad;
      pg.fillRect(0, 0, pw, ph);

      // Architectural window mullions in distant out-of-focus background
      pg.strokeStyle = 'rgba(200,192,178,0.045)';
      pg.lineWidth = Math.max(2, 4 * sc);
      for (let i = 1; i <= 4; i += 1) {
        const x = (i / 5) * pw;
        pg.beginPath();
        pg.moveTo(x, 0);
        pg.lineTo(x, ph);
        pg.stroke();
      }
      // Subtle drafting desk horizon line
      const horY = ph * (portrait ? 0.68 : 0.78);
      pg.fillStyle = 'rgba(8,7,6,0.55)';
      pg.fillRect(0, horY, pw, ph - horY);
    } else {
      // Deep atmospheric stratosphere-to-lunar space gradient for Acts 3 & 4
      const bgGrad = pg.createLinearGradient(0, 0, 0, ph);
      bgGrad.addColorStop(0, '#04060B');
      bgGrad.addColorStop(0.55, '#090D16');
      bgGrad.addColorStop(1, '#12151C');
      pg.fillStyle = bgGrad;
      pg.fillRect(0, 0, pw, ph);

      // Subtle atmospheric horizon band
      const glow = pg.createRadialGradient(pw * 0.5, ph * 0.92, 0, pw * 0.5, ph * 0.92, Math.max(pw, ph) * 0.65);
      glow.addColorStop(0, 'rgba(62,84,108,0.22)');
      glow.addColorStop(0.55, 'rgba(34,46,62,0.08)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      pg.fillStyle = glow;
      pg.fillRect(0, 0, pw, ph);
    }
  }, { blurPx: 5, seed: variant === 'desk' ? 11 : variant === 'studio' ? 23 : 37 });
  if (roomPlateCache.size > 12) roomPlateCache.clear();
  roomPlateCache.set(key, plate);
  return plate;
}

// Helper: draw an archival fibrous paper rectangle with soft shadow, lighting gradient & crisp bevel
function drawPaperSheet(g, look, x, y, w, h, {
  shade = 1, seed = 7, creaseV = 0, creaseH = 0, stackLayers = 1, s = 1, alpha = 1,
} = {}) {
  if (w < 2 || h < 2 || alpha <= 0.002) return;
  g.save();
  g.globalAlpha *= alpha;

  // Stacked paper edge thickness beneath sheet (shows physical thickness growth!)
  const edgeDepth = Math.min(28 * s, Math.max(2 * s, Math.log2(Math.max(1, stackLayers)) * 3.8 * s));
  // Soft contact shadow on dark desk
  g.fillStyle = 'rgba(0,0,0,0.48)';
  g.beginPath();
  g.roundRect(x + 6 * s, y + edgeDepth + 8 * s, w, h, 3 * s);
  g.fill();

  // Layered side block (shows stratified edge pages)
  if (edgeDepth > 2.2 * s) {
    const edgeGrad = g.createLinearGradient(x, y + h, x, y + h + edgeDepth);
    edgeGrad.addColorStop(0, '#C7BFA9');
    edgeGrad.addColorStop(1, '#6D6659');
    g.fillStyle = edgeGrad;
    g.fillRect(x + 1 * s, y + h - 1 * s, w - 2 * s, edgeDepth);

    const lines = Math.min(12, Math.max(2, Math.round(edgeDepth / (2.4 * s))));
    g.strokeStyle = 'rgba(35,28,20,0.34)';
    g.lineWidth = Math.max(0.7, 0.9 * s);
    for (let i = 1; i < lines; i += 1) {
      const ly = y + h + (i / lines) * edgeDepth;
      g.beginPath();
      g.moveTo(x + 2 * s, ly);
      g.lineTo(x + w - 2 * s, ly);
      g.stroke();
    }
  }

  // Main paper face clipped for fiber texture
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  const faceGrad = g.createLinearGradient(x, y, x + w, y + h);
  const c0 = shade >= 0.9 ? '#EDE7D8' : '#CFC7B6';
  const c1 = shade >= 0.9 ? '#DDD5C4' : '#B8AF9C';
  const c2 = shade >= 0.9 ? '#CEC5B2' : '#A19784';
  faceGrad.addColorStop(0, c0);
  faceGrad.addColorStop(0.55, c1);
  faceGrad.addColorStop(1, c2);
  g.fillStyle = faceGrad;
  g.fillRect(x, y, w, h);

  // Authentic cellulose paper fiber texture
  g.save();
  g.translate(x, y);
  look.drawPaperTexture(g, Math.max(16, Math.round(w)), Math.max(16, Math.round(h)), {
    tone: c1,
    fiberAlpha: 0.16,
    deckle: true,
    seed,
    alpha: 0.85,
  });
  g.restore();

  // Subtle folded crease lines already pressed into the sheet
  if (creaseV > 0.01) {
    const mx = x + w * 0.5;
    const cg = g.createLinearGradient(mx - 12 * s, 0, mx + 12 * s, 0);
    cg.addColorStop(0, 'rgba(40,32,22,0)');
    cg.addColorStop(0.46, `rgba(40,32,22,${(0.24 * creaseV).toFixed(3)})`);
    cg.addColorStop(0.52, `rgba(255,252,245,${(0.32 * creaseV).toFixed(3)})`);
    cg.addColorStop(1, 'rgba(40,32,22,0)');
    g.fillStyle = cg;
    g.fillRect(mx - 12 * s, y, 24 * s, h);
  }
  if (creaseH > 0.01) {
    const my = y + h * 0.5;
    const cg = g.createLinearGradient(0, my - 10 * s, 0, my + 10 * s);
    cg.addColorStop(0, 'rgba(40,32,22,0)');
    cg.addColorStop(0.46, `rgba(40,32,22,${(0.22 * creaseH).toFixed(3)})`);
    cg.addColorStop(0.52, `rgba(255,252,245,${(0.28 * creaseH).toFixed(3)})`);
    cg.addColorStop(1, 'rgba(40,32,22,0)');
    g.fillStyle = cg;
    g.fillRect(x, my - 10 * s, w, 20 * s);
  }
  g.restore();

  // Crisp lit top-left edge bevel
  g.strokeStyle = 'rgba(255,252,244,0.55)';
  g.lineWidth = Math.max(1, 1.3 * s);
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  g.restore();
}

// Helper: draw an active physical origami fold flap sweeping 0 -> 1 smoothly
function drawFoldingFlap(g, look, x, y, w, h, foldP, axis, seed, s) {
  const p = Math.max(0, Math.min(1, foldP));
  if (p <= 0.001 || p >= 0.999) return;
  const ang = p * Math.PI;
  const cosA = Math.cos(ang); // 1 -> 0 -> -1
  const lift = Math.sin(ang); // 0 -> 1 -> 0

  g.save();
  if (axis === 'vertical') {
    // Right half folds leftward over the left half around x + w * 0.5
    const hingeX = x + w * 0.5;
    const halfW = w * 0.5;

    // Cast shadow across left half as flap swings overhead
    const shW = halfW * Math.max(0.08, lift * 0.85);
    const shGrad = g.createLinearGradient(hingeX, 0, hingeX - shW, 0);
    shGrad.addColorStop(0, `rgba(18,13,9,${(0.44 * lift).toFixed(3)})`);
    shGrad.addColorStop(1, 'rgba(18,13,9,0)');
    g.fillStyle = shGrad;
    g.fillRect(hingeX - shW, y, shW, h);

    // Turning paper flap polygon with foreshortening & slight vertical perspective rise
    const tipX = hingeX + halfW * cosA;
    const rise = lift * 22 * s;
    g.beginPath();
    g.moveTo(hingeX, y);
    g.lineTo(tipX, y - rise);
    g.lineTo(tipX, y + h + rise * 0.35);
    g.lineTo(hingeX, y + h);
    g.closePath();

    const lit = cosA > 0 ? 0.95 - lift * 0.25 : 0.72 + (1 - lift) * 0.22;
    const gFlap = g.createLinearGradient(hingeX, y, tipX, y);
    gFlap.addColorStop(0, cosA > 0 ? '#DDD5C4' : '#B7AEA0');
    gFlap.addColorStop(1, lit > 0.82 ? '#F2ECE0' : '#CBC2B0');
    g.fillStyle = gFlap;
    g.fill();

    g.strokeStyle = 'rgba(255,250,238,0.65)';
    g.lineWidth = Math.max(1, 1.4 * s);
    g.stroke();
  } else {
    // Bottom half folds upward over top half around y + h * 0.5
    const hingeY = y + h * 0.5;
    const halfH = h * 0.5;

    const shH = halfH * Math.max(0.08, lift * 0.85);
    const shGrad = g.createLinearGradient(0, hingeY, 0, hingeY - shH);
    shGrad.addColorStop(0, `rgba(18,13,9,${(0.42 * lift).toFixed(3)})`);
    shGrad.addColorStop(1, 'rgba(18,13,9,0)');
    g.fillStyle = shGrad;
    g.fillRect(x, hingeY - shH, w, shH);

    const tipY = hingeY + halfH * cosA;
    const widen = lift * 16 * s;
    g.beginPath();
    g.moveTo(x, hingeY);
    g.lineTo(x + w, hingeY);
    g.lineTo(x + w + widen, tipY);
    g.lineTo(x - widen, tipY);
    g.closePath();

    const gFlap = g.createLinearGradient(x, hingeY, x, tipY);
    gFlap.addColorStop(0, cosA > 0 ? '#DDD5C4' : '#B6ACA0');
    gFlap.addColorStop(1, cosA > 0 ? '#EFE8DA' : '#CFC7B7');
    g.fillStyle = gFlap;
    g.fill();

    g.strokeStyle = 'rgba(255,250,238,0.62)';
    g.lineWidth = Math.max(1, 1.4 * s);
    g.stroke();
  }
  g.restore();
}

// Helper: clean physical thickness readout gauge docked cleanly inside safe zone
function drawThicknessBadge(g, x, y, foldNum, thicknessLabel, subLabel, s, alpha = 1) {
  if (alpha <= 0.002) return;
  g.save();
  g.globalAlpha *= alpha;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // Hairline brass rule above readout
  const ruleW = 190 * s;
  g.strokeStyle = 'rgba(221,189,116,0.34)';
  g.lineWidth = Math.max(1, 1.2 * s);
  g.beginPath();
  g.moveTo(x - ruleW * 0.5, y - 34 * s);
  g.lineTo(x + ruleW * 0.5, y - 34 * s);
  g.stroke();

  // Fold counter
  g.font = `600 ${Math.round(18 * s)}px ${FONT_MONO}`;
  g.fillStyle = COL.brass;
  g.fillText(foldNum, x, y - 14 * s);

  // Main numeric measurement
  g.font = `700 ${Math.round(42 * s)}px ${FONT_LATIN}`;
  g.fillStyle = COL.ink;
  g.fillText(thicknessLabel, x, y + 24 * s);

  if (subLabel) {
    g.font = `500 ${Math.round(17 * s)}px ${FONT_SERIF}`;
    g.fillStyle = COL.dim;
    g.fillText(subLabel, x, y + 58 * s);
  }
  g.restore();
}

// Helper: compute Act 1 fold state purely from lt (0 -> 9.6s)
function evalAct1State(lt, kit) {
  // Continuous physical fold timeline right inside 0-3s hook window!
  // Fold 1: 0.25 - 1.15s (vertical, 0.1 -> 0.2 mm)
  // Fold 2: 1.30 - 2.15s (horizontal, 0.2 -> 0.4 mm)
  // Fold 3: 2.30 - 3.10s (vertical, 0.4 -> 0.8 mm)
  // Rapid cadence folds 4..7: 3.4 - 6.0s (0.8 -> 12.8 mm)
  // Moon jump preview shimmer: 6.4 - 9.6s (shows 42nd fold target)
  const f1 = kit.easeInOutCubic(seg(lt, 0.25, 1.15));
  const f2 = kit.easeInOutCubic(seg(lt, 1.30, 2.15));
  const f3 = kit.easeInOutCubic(seg(lt, 2.30, 3.10));
  const f4 = kit.easeInOutCubic(seg(lt, 3.45, 4.10));
  const f5 = kit.easeInOutCubic(seg(lt, 4.25, 4.85));
  const f6 = kit.easeInOutCubic(seg(lt, 5.00, 5.55));
  const f7 = kit.easeInOutCubic(seg(lt, 5.70, 6.20));

  const continuousFolds = f1 + f2 + f3 + f4 + f5 + f6 + f7;
  const completed = Math.floor(continuousFolds + 0.02);
  const layers = Math.pow(2, completed);
  const thicknessMm = 0.1 * Math.pow(2, continuousFolds);

  return { f1, f2, f3, f4, f5, f6, f7, continuousFolds, completed, layers, thicknessMm };
}

// ============================================================================
// ACT 1: GOLDEN HOOK (0.00 - 9.60s)
// Huge archival paper sheet inside beveled brass micrometer ring on warm desk.
// ============================================================================
function drawAct1Under(g, ctx) {
  const { width: W, height: H, lt, kit, look, beatEnergy } = ctx;
  const L = getLayout(W, H);
  const st = evalAct1State(lt, kit);

  // 1. Pre-baked dark atelier workbench room plate with gentle parallax zoom
  const plate = getAtelierPlate(look, W, H, 'desk');
  const camZoom = 1.03 + 0.04 * smoothstep(lt, 0, 9.6);
  const parX = Math.sin(lt * 0.35) * 14 * L.s;
  const parY = Math.cos(lt * 0.28) * 8 * L.s;
  look.drawRoomPlate(g, plate, W, H, { parallaxX: parX, parallaxY: parY, zoom: camZoom, alpha: 1 });

  // Center of hero stage (raised slightly for generous clearance above big subtitles)
  const cx = L.cx;
  const cy = L.portrait ? L.top + L.ch * 0.40 : L.top + L.ch * 0.42;
  const baseR = Math.min(L.cw, L.ch) * (L.portrait ? 0.36 : 0.365);

  // Subtle brass measurement crosshair ticks on desk mat around caliper
  g.save();
  g.strokeStyle = 'rgba(221,189,116,0.16)';
  g.lineWidth = Math.max(1, 1.2 * L.s);
  const extR = baseR * 1.18;
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * (baseR * 1.08), cy + Math.sin(a) * (baseR * 1.08));
    g.lineTo(cx + Math.cos(a) * extR, cy + Math.sin(a) * extR);
    g.stroke();
  }
  g.restore();

  // 2. Hero Brass Micrometer Ring (contracts subtly with each fold, ticks rotate smoothly)
  const ringScale = 1.0 - 0.14 * smoothstep(st.continuousFolds, 0, 7) + (beatEnergy || 0) * 0.008;
  const ringR = baseR * ringScale;
  look.drawBrassRing(g, cx, cy, ringR, {
    thickness: Math.round((L.portrait ? 16 : 20) * L.s),
    ticks: 72,
    angle: -0.3 + st.continuousFolds * 0.32 + lt * 0.04,
    highlightAngle: -Math.PI * 0.32,
    alpha: 0.96,
  });

  // 3. Physical Archival Paper Sheet (HUGE at Frame 0, visibly folding across 0-3s!)
  const maxW = ringR * 1.38;
  const maxH = ringR * 1.02;

  // Determine current visible folded sheet dimensions smoothly
  let curW = maxW;
  let curH = maxH;
  if (st.f1 >= 0.999) curW *= 0.56;
  if (st.f2 >= 0.999) curH *= 0.62;
  if (st.f3 >= 0.999) curW *= 0.68;
  if (st.f4 >= 0.999) curH *= 0.74;
  if (st.f5 >= 0.999) curW *= 0.80;
  if (st.f6 >= 0.999) curH *= 0.84;
  if (st.f7 >= 0.999) curW *= 0.86;

  // Smooth continuous contraction during folds (stays substantial and tactile inside ring)
  const smoothW = maxW
    * (1 - 0.36 * st.f1)
    * (1 - 0.20 * st.f3)
    * (1 - 0.12 * st.f5)
    * (1 - 0.08 * st.f7);
  const smoothH = maxH
    * (1 - 0.28 * st.f2)
    * (1 - 0.16 * st.f4)
    * (1 - 0.10 * st.f6);

  // During active fold, draw full pre-fold footprint on one side + sweeping flap on top
  const isF1 = st.f1 > 0.001 && st.f1 < 0.999;
  const isF2 = st.f2 > 0.001 && st.f2 < 0.999;
  const isF3 = st.f3 > 0.001 && st.f3 < 0.999;
  const isF4 = st.f4 > 0.001 && st.f4 < 0.999;

  // Base static body of paper
  const drawW = isF1 ? maxW : isF3 ? maxW * 0.64 : smoothW;
  const drawH = isF2 ? maxH : isF4 ? maxH * 0.72 : smoothH;
  const sx = cx - drawW * 0.5;
  const sy = cy - drawH * 0.5;

  if (isF1) {
    // Left half stays anchored while right half folds over it
    drawPaperSheet(g, look, sx, sy, drawW * 0.5, drawH, { seed: 7, creaseV: 0, stackLayers: 1, s: L.s });
    if (st.f1 < 0.5) {
      drawPaperSheet(g, look, sx + drawW * 0.5, sy, drawW * 0.5, drawH, { seed: 8, shade: 0.96, stackLayers: 1, s: L.s, alpha: 1 - st.f1 * 1.9 });
    }
    drawFoldingFlap(g, look, sx, sy, drawW, drawH, st.f1, 'vertical', 7, L.s);
  } else if (isF2) {
    drawPaperSheet(g, look, sx, sy, drawW, drawH * 0.5, { seed: 9, creaseV: 0.7, stackLayers: 2, s: L.s });
    drawFoldingFlap(g, look, sx, sy, drawW, drawH, st.f2, 'horizontal', 9, L.s);
  } else if (isF3) {
    drawPaperSheet(g, look, sx, sy, drawW * 0.5, drawH, { seed: 11, creaseH: 0.7, stackLayers: 4, s: L.s });
    drawFoldingFlap(g, look, sx, sy, drawW, drawH, st.f3, 'vertical', 11, L.s);
  } else if (isF4) {
    drawPaperSheet(g, look, sx, sy, drawW, drawH * 0.5, { seed: 13, creaseV: 0.6, stackLayers: 8, s: L.s });
    drawFoldingFlap(g, look, sx, sy, drawW, drawH, st.f4, 'horizontal', 13, L.s);
  } else {
    drawPaperSheet(g, look, sx, sy, drawW, drawH, {
      seed: 7 + st.completed,
      creaseV: st.completed >= 1 ? 0.65 : 0,
      creaseH: st.completed >= 2 ? 0.55 : 0,
      stackLayers: Math.max(1, st.layers),
      s: L.s,
    });
  }

  // 4. Caliper measurement ticks & live numeric readout docked cleanly beneath ring
  const readoutY = L.portrait ? cy + baseR + 68 * L.s : cy + baseR + 50 * L.s;
  const isMoonReveal = smoothstep(lt, 6.4, 7.1);
  const foldTitle = isMoonReveal > 0.5
    ? 'FOLD 42 · 2⁴² LAYERS'
    : `FOLD ${String(st.completed).padStart(2, '0')} · ${st.layers} LAYER${st.layers > 1 ? 'S' : ''}`;
  const thickStr = isMoonReveal > 0.5
    ? '439,805 km'
    : (st.thicknessMm < 10 ? `${st.thicknessMm.toFixed(1)} mm` : `${(st.thicknessMm / 10).toFixed(2)} cm`);
  const subStr = isMoonReveal > 0.5
    ? '超过地月距离 384,400 km'
    : (st.completed === 0 ? '普通打印纸厚度' : '每次对折，厚度翻倍');

  drawThicknessBadge(g, cx, Math.min(L.bottom - 74 * L.s, readoutY), foldTitle, thickStr, subStr, L.s, 0.96);

  // Subtle brass pointer triangle on top of brass ring
  g.save();
  g.fillStyle = COL.brassHi;
  const py = cy - ringR - 14 * L.s;
  g.beginPath();
  g.moveTo(cx, py + 11 * L.s);
  g.lineTo(cx - 7 * L.s, py - 2 * L.s);
  g.lineTo(cx + 7 * L.s, py - 2 * L.s);
  g.closePath();
  g.fill();
  g.restore();
}

function drawAct1Glow(g, ctx) {
  const { width: W, height: H, lt, duration, look } = ctx;
  const L = getLayout(W, H);

  // Warm atelier desk light shafts + floating bokeh dust (catches subtle Halation)
  look.drawLightShafts(g, lt, {
    x: W * 0.14, y: -40 * L.s, angle: 0.52, len: Math.max(W, H) * 1.05,
    w0: 44 * L.s, w1: 210 * L.s, count: 3, color: '#E8D5B5', a: 0.048, motes: 28, seed: 3,
  });
  look.drawBokeh(g, W, H, lt, {
    count: 14, color: '#DFC592', alpha: 0.042, minRadius: 12 * L.s, maxRadius: 42 * L.s, vx: 5, vy: -4, seed: 17,
  });

  // At 6.5-9.2s: core concept hook arc glowing softly around the brass ring
  const revealA = smoothstep(lt, 6.4, 7.2) * (1 - smoothstep(lt, duration - 0.6, duration));
  if (revealA > 0.005) {
    const cx = L.cx;
    const cy = L.portrait ? L.top + L.ch * 0.40 : L.top + L.ch * 0.42;
    const ringR = Math.min(L.cw, L.ch) * (L.portrait ? 0.36 : 0.365) * 0.88;
    const pts = [];
    for (let i = 0; i <= 40; i += 1) {
      const u = i / 40;
      const a = -Math.PI * 0.85 + u * Math.PI * 1.7;
      pts.push([cx + Math.cos(a) * (ringR * 1.12), cy + Math.sin(a) * (ringR * 1.12)]);
    }
    look.drawHotCurve(g, pts, {
      progress: smoothstep(lt, 6.4, 7.9),
      heat: Math.max(0.25, 1 - smoothstep(lt, 7.6, 9.2) * 0.72),
      width: 3.2 * L.s,
      coolColor: '#DDBD74',
      alpha: revealA * 0.85,
    });
  }

  // Quiet top-left chapter marker
  const hudA = smoothstep(lt, 0.3, 1.0) * (1 - smoothstep(lt, duration - 0.5, duration));
  look.drawChapterTagCinema(g, {
    num: '01', zh: '折', en: 'THE FOLD', alpha: hudA, width: W, height: H, progress: smoothstep(lt, 0.3, 1.3),
  });
}

// ============================================================================
// ACT 2: MICROSCOPIC LOUPE + LINEAR VS EXPONENTIAL HOT CURVE (9.60 - 16.80s)
// ============================================================================
function drawAct2Under(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look } = ctx;
  const L = getLayout(W, H);

  const plate = getAtelierPlate(look, W, H, 'studio');
  look.drawRoomPlate(g, plate, W, H, {
    parallaxX: -Math.sin(lt * 0.3) * 12 * L.s,
    parallaxY: Math.cos(lt * 0.25) * 6 * L.s,
    zoom: 1.04 + 0.02 * smoothstep(lt, 0, duration),
    alpha: 1,
  });

  // Top HUD: Rolling gilded fold odometer + factual benchmark citation
  const chapters = [
    {
      t: 0,
      year: '10',
      place: '第 10 折 · 1,024 层 = 10.2 cm',
      src: { la: 't(n) = 0.1 mm × 2^n', zh: '指数倍增律', by: '80g 标准打印纸实测基准', at: 0.25 },
    },
  ];
  look.drawYearOdometerHud(g, lt, chapters, {
    width: W, height: H, end: duration + 0.5, world: 'vibe-gilded', sealText: ['实', '测'],
  });

  // Responsive dual-zone layout: landscape side-by-side / portrait stacked
  const stageTop = L.portrait ? L.top + 175 * L.s : L.top + 135 * L.s;
  const stageBot = L.bottom - 18 * L.s;
  const stageH = Math.max(200 * L.s, stageBot - stageTop);

  const leftCx = L.portrait ? L.cx - L.cw * 0.16 : L.left + L.cw * 0.24;
  const leftCy = L.portrait ? stageTop + stageH * 0.24 : stageTop + stageH * 0.52;
  const loupeCx = L.portrait ? L.cx + L.cw * 0.22 : L.left + L.cw * 0.41;
  const loupeCy = L.portrait ? stageTop + stageH * 0.24 : stageTop + stageH * 0.44;
  const loupeR = Math.min(L.cw, stageH) * (L.portrait ? 0.19 : 0.22);

  // Fold progression 2 -> 10 across 0.2..5.4s (substantial visual block from first frame!)
  const foldF = kit.lerp(2, 10, kit.easeInOutCubic(seg(lt, 0.15, 5.2)));
  const foldInt = Math.round(foldF);
  const stackW = (L.portrait ? 175 : 215) * L.s;
  const stackH = kit.lerp(36, L.portrait ? 124 : 162, (foldF - 2) / 8) * L.s;

  // Draw physical side-cutaway of folded paper block resting on brass baseplate
  const baseY = leftCy + (L.portrait ? 65 : 95) * L.s;
  g.save();
  // Brass reference platform
  g.fillStyle = '#382B1D';
  g.fillRect(leftCx - stackW * 0.68, baseY, stackW * 1.36, 10 * L.s);
  g.strokeStyle = 'rgba(221,189,116,0.55)';
  g.lineWidth = Math.max(1, 1.4 * L.s);
  g.strokeRect(leftCx - stackW * 0.68, baseY, stackW * 1.36, 10 * L.s);

  // Paper stack block (solid ivory neutral so zero FLOOD)
  const bx = leftCx - stackW * 0.5;
  const by = baseY - stackH;
  g.fillStyle = COL.paperLight;
  g.fillRect(bx, by, stackW, stackH);
  // Subtle fiber texture on stack block
  g.save();
  g.translate(bx, by);
  look.drawPaperTexture(g, Math.max(8, Math.round(stackW)), Math.max(8, Math.round(stackH)), {
    tone: COL.paperLight, fiberAlpha: 0.14, deckle: false, seed: 31, alpha: 0.75,
  });
  g.restore();

  // Visible stratum creases on the paper edge
  const visLayers = Math.min(32, Math.max(2, Math.round(Math.pow(2, Math.min(5, foldF)))));
  g.strokeStyle = 'rgba(42,35,28,0.34)';
  g.lineWidth = Math.max(0.7, 1.0 * L.s);
  for (let i = 1; i < visLayers; i += 1) {
    const ly = by + (i / visLayers) * stackH;
    g.beginPath();
    g.moveTo(bx + 2 * L.s, ly);
    g.lineTo(bx + stackW - 2 * L.s, ly);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,250,240,0.45)';
  g.strokeRect(bx, by, stackW, stackH);

  // Palm-height comparison bracket (10.2 cm)
  const brX = bx - 22 * L.s;
  g.strokeStyle = 'rgba(221,189,116,0.55)';
  g.lineWidth = Math.max(1, 1.4 * L.s);
  g.beginPath();
  g.moveTo(brX - 6 * L.s, by);
  g.lineTo(brX, by);
  g.lineTo(brX, baseY);
  g.lineTo(brX - 6 * L.s, baseY);
  g.stroke();

  g.font = `600 ${Math.round(18 * L.s)}px ${FONT_MONO}`;
  g.fillStyle = COL.ink;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  const curCm = (0.01 * Math.pow(2, foldF));
  g.fillText(`${curCm < 1 ? `${(curCm * 10).toFixed(1)} mm` : `${curCm.toFixed(1)} cm`}`, leftCx, baseY + 18 * L.s);
  g.font = `500 ${Math.round(16 * L.s)}px ${FONT_SERIF}`;
  g.fillStyle = COL.dim;
  g.fillText(`第 ${foldInt} 折 · ${Math.round(Math.pow(2, foldInt)).toLocaleString()} 层`, leftCx, baseY + 44 * L.s);
  g.restore();

  // Connecting leader line from paper edge to Brass Magnifying Loupe (crisp right after transition)
  const loupeIn = smoothstep(lt, 0.18, 0.85);
  if (loupeIn > 0.01) {
    g.save();
    g.globalAlpha = loupeIn * 0.5;
    g.strokeStyle = COL.brass;
    g.setLineDash([5 * L.s, 5 * L.s]);
    g.lineWidth = Math.max(1, 1.3 * L.s);
    g.beginPath();
    g.moveTo(bx + stackW, by + stackH * 0.45);
    g.lineTo(loupeCx - loupeR * 0.82, loupeCy);
    g.stroke();
    g.restore();

    // Optical Brass Magnifying Loupe zooming x4.5 into microscopic folded paper strata
    look.drawLoupe(g, loupeCx, loupeCy, loupeR, (lg, info) => {
      // Inside loupe: dark cavity + crisp stacked micro-sheets splitting exponentially!
      lg.fillStyle = '#120F0D';
      lg.fillRect(info.cx - info.r, info.cy - info.r, info.r * 2, info.r * 2);

      const microCount = Math.min(44, Math.max(4, Math.round(4 + (foldF - 1) * 4.4)));
      const span = info.r * 1.15;
      const yStart = info.cy - span * 0.5;
      const step = span / microCount;
      for (let i = 0; i < microCount; i += 1) {
        const ly = yStart + i * step;
        const isGoldFold = i % 8 === 0;
        lg.fillStyle = isGoldFold ? '#DFC285' : (i % 2 === 0 ? '#E4DDD0' : '#BDB5A6');
        lg.fillRect(info.cx - info.r * 0.65, ly, info.r * 1.3, Math.max(0.7, step * 0.56));
      }
      // Subtle folded U-turn loop arcs on the right side of microscopic strata
      lg.strokeStyle = 'rgba(221,189,116,0.55)';
      lg.lineWidth = 0.8;
      for (let i = 0; i < microCount - 1; i += 2) {
        const yMid = yStart + (i + 0.5) * step;
        lg.beginPath();
        lg.arc(info.cx + info.r * 0.65, yMid, Math.max(0.8, step * 0.52), -Math.PI * 0.5, Math.PI * 0.5);
        lg.stroke();
      }
    }, {
      zoom: 2.2,
      rimColor: COL.brass,
      handleAngle: Math.PI * 0.28,
      alpha: loupeIn,
    });

    // Small crisp loupe caption below bezel
    g.save();
    g.globalAlpha = loupeIn;
    g.font = `600 ${Math.round(15 * L.s)}px ${FONT_MONO}`;
    g.fillStyle = COL.brass;
    g.textAlign = 'center';
    g.fillText('×4.5 纸页微层', loupeCx, loupeCy + loupeR + 24 * L.s);
    g.restore();
  }

  // Right / Bottom Chart Panel: Linear Intuition vs Exponential Reality (axes & baseline in drawUnder)
  const gx = L.portrait ? L.left + 32 * L.s : L.left + L.cw * 0.56;
  const gy = L.portrait ? stageTop + stageH * 0.56 : stageTop + stageH * 0.14;
  const gw = L.portrait ? L.cw - 64 * L.s : L.cw * 0.40;
  const gh = L.portrait ? stageH * 0.38 : stageH * 0.72;

  g.save();
  // Quiet dark slate plot bed
  g.fillStyle = 'rgba(14,14,18,0.68)';
  g.fillRect(gx, gy, gw, gh);
  g.strokeStyle = 'rgba(200,192,178,0.16)';
  g.lineWidth = Math.max(1, 1.2 * L.s);
  g.strokeRect(gx, gy, gw, gh);

  // Horizontal subtle grid lines
  g.strokeStyle = 'rgba(200,192,178,0.07)';
  for (let i = 1; i < 4; i += 1) {
    const yy = gy + (i / 4) * gh;
    g.beginPath();
    g.moveTo(gx, yy);
    g.lineTo(gx + gw, yy);
    g.stroke();
  }

  // Linear intuition dashed line (nearly flat at bottom!)
  const linProg = smoothstep(lt, 0.5, 3.0);
  g.strokeStyle = COL.slate;
  g.lineWidth = Math.max(1.8, 2.4 * L.s);
  g.setLineDash([8 * L.s, 6 * L.s]);
  g.beginPath();
  g.moveTo(gx + 16 * L.s, gy + gh - 22 * L.s);
  g.lineTo(gx + 16 * L.s + (gw - 32 * L.s) * linProg, gy + gh - 22 * L.s - (gh * 0.11) * linProg);
  g.stroke();
  g.setLineDash([]);

  // Human-language axis & curve labels
  g.font = `500 ${Math.round(16 * L.s)}px ${FONT_SERIF}`;
  g.fillStyle = COL.slate;
  g.textAlign = 'right';
  g.fillText('直觉估算（线性加法）', gx + gw - 14 * L.s, gy + gh - 34 * L.s);

  g.fillStyle = COL.brassHi;
  g.textAlign = 'left';
  g.fillText('真实厚度 2ⁿ', gx + 16 * L.s, gy + 26 * L.s);

  g.font = `500 ${Math.round(14 * L.s)}px ${FONT_MONO}`;
  g.fillStyle = COL.mute;
  g.textAlign = 'right';
  g.fillText('对折次数 n →', gx + gw - 12 * L.s, gy + gh + 20 * L.s);
  g.restore();
}

function drawAct2Glow(g, ctx) {
  const { width: W, height: H, lt, duration, look } = ctx;
  const L = getLayout(W, H);

  look.drawLightShafts(g, lt, {
    x: W * 0.82, y: -30 * L.s, angle: 2.38, len: Math.max(W, H) * 0.9,
    w0: 36 * L.s, w1: 165 * L.s, count: 2, color: '#DDD0B8', a: 0.038, motes: 20, seed: 29,
  });

  // Molten-iron `drawHotCurve` for the exponential 2^n surge (lives on glow layer to catch Halation!)
  const stageTop = L.portrait ? L.top + 175 * L.s : L.top + 135 * L.s;
  const stageBot = L.bottom - 18 * L.s;
  const stageH = Math.max(200 * L.s, stageBot - stageTop);
  const gx = L.portrait ? L.left + 32 * L.s : L.left + L.cw * 0.56;
  const gy = L.portrait ? stageTop + stageH * 0.56 : stageTop + stageH * 0.14;
  const gw = L.portrait ? L.cw - 64 * L.s : L.cw * 0.40;
  const gh = L.portrait ? stageH * 0.38 : stageH * 0.72;

  const pts = [];
  const N = 48;
  for (let i = 0; i <= N; i += 1) {
    const u = i / N;
    const x = gx + 16 * L.s + u * (gw - 32 * L.s);
    // Exponential knee: flat for first 45%, then shoots vertically!
    const expVal = (Math.pow(2, u * 10) - 1) / (1024 - 1);
    const y = gy + gh - 22 * L.s - expVal * (gh - 52 * L.s);
    pts.push([x, y]);
  }
  const curveProg = smoothstep(lt, 0.7, 5.6);
  const heat = Math.max(0.32, 1 - smoothstep(lt, 5.5, 7.0) * 0.62);
  look.drawHotCurve(g, pts, {
    progress: curveProg,
    heat,
    width: 4.0 * L.s,
    coolColor: '#DDBD74',
    alpha: 0.96,
  });

  // Gentle golden dust bokeh for continuous ambient life (top-left owned by odometer HUD)
  look.drawBokeh(g, W, H, lt, {
    count: 10, color: '#DFC592', alpha: 0.036, minRadius: 10 * L.s, maxRadius: 34 * L.s, vx: 7, vy: -5, seed: 31,
  });
}

// ============================================================================
// ACT 3: 12-ORDER-OF-MAGNITUDE LOG CAMERA ASCENT (16.80 - 25.60s)
// Human silhouette (1.7m) -> Skyscraper (105m) -> Mt Everest (8,848.86m) -> Space (100km)
// ============================================================================
function drawAct3Under(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look } = ctx;
  const L = getLayout(W, H);

  // Atmospheric space backdrop plate
  const plate = getAtelierPlate(look, W, H, 'space');
  look.drawRoomPlate(g, plate, W, H, {
    parallaxX: 0,
    parallaxY: smoothstep(lt, 0, duration) * 28 * L.s,
    zoom: 1.05,
    alpha: 1,
  });

  // Cross-magnitude logarithmic zoom camera:
  // Continuous blend (35% linear + 65% easeInOutCubic) across full scene duration so zoom never stalls!
  const rawU = seg(lt, 0.0, duration);
  const kCam = 0.35 * rawU + 0.65 * kit.easeInOutCubic(rawU);
  const basePxPerM = L.portrait ? 140 * L.s : 155 * L.s;
  const endPxPerM = L.portrait ? 0.014 * L.s : 0.016 * L.s;
  const cam = look.createLogCamera({
    s0: basePxPerM,
    s1: endPxPerM,
    x0: 0,
    y0: -1.1,
    x1: 0,
    y1: -9500,
    width: W,
    height: H,
  });
  const st = cam.eval(kCam);

  // Ground line Y anchored cleanly in lower third of safe stage
  const groundY = L.portrait ? L.bottom - 52 * L.s : L.bottom - 32 * L.s;
  const pxPerMeter = st.s;
  const meterToY = (m) => groundY - m * pxPerMeter;

  // Current live fold count climbing continuously from 14 -> 30.8 synchronized with logarithmic camera!
  const stageSpanPx = groundY - (L.portrait ? L.top + 165 * L.s : L.top + 125 * L.s);
  const targetMeters = (stageSpanPx * (0.60 + 0.16 * rawU)) / Math.max(1e-6, pxPerMeter);
  const liveFold = kit.clamp(Math.log2(targetMeters / 0.0001), 14, 31);
  const foldInt = Math.round(liveFold);

  // Subtle horizontal logarithmic altitude scale grid
  const ticksMeters = [1, 2, 10, 100, 1000, 8848.86, 10000, 100000];
  g.save();
  for (const tm of ticksMeters) {
    const ty = meterToY(tm);
    if (ty < L.top + 80 * L.s || ty > groundY - 8 * L.s) continue;
    const visA = smoothstep(ty, L.top + 80 * L.s, L.top + 150 * L.s) * smoothstep(groundY - ty, 14 * L.s, 46 * L.s);
    if (visA <= 0.01) continue;
    g.strokeStyle = tm === 8848.86 ? `rgba(221,189,116,${(0.32 * visA).toFixed(3)})` : `rgba(180,190,205,${(0.11 * visA).toFixed(3)})`;
    g.lineWidth = Math.max(1, (tm === 8848.86 ? 1.5 : 1.0) * L.s);
    g.setLineDash(tm === 8848.86 ? [6 * L.s, 5 * L.s] : [3 * L.s, 8 * L.s]);
    g.beginPath();
    g.moveTo(L.left, ty);
    g.lineTo(L.right, ty);
    g.stroke();
    g.setLineDash([]);

    const lbl = tm === 8848.86 ? '8,849 m'
      : tm >= 1000 ? `${(tm / 1000).toLocaleString()} km` : `${tm} m`;
    g.font = `500 ${Math.round(15 * L.s)}px ${FONT_MONO}`;
    g.fillStyle = tm === 8848.86 ? `rgba(243,223,180,${(0.75 * visA).toFixed(3)})` : `rgba(165,178,192,${(0.58 * visA).toFixed(3)})`;
    g.textAlign = 'right';
    g.textBaseline = 'bottom';
    g.fillText(lbl, L.right - 8 * L.s, ty - 5 * L.s);
  }
  g.restore();

  // 1. Landmark A: Dual-rim-lit Human Silhouette (1.70 m) via `drawSilhouetteFigure`!
  const humanPx = 1.70 * pxPerMeter;
  const colX = L.portrait ? L.cx - L.cw * 0.14 : L.cx - L.cw * 0.10;
  const refX = L.portrait ? L.cx + L.cw * 0.16 : L.cx + L.cw * 0.14;
  if (humanPx > 14 * L.s && humanPx < H * 1.6) {
    const hAlpha = smoothstep(humanPx, 14 * L.s, 45 * L.s) * (1 - smoothstep(humanPx, H * 0.9, H * 1.4));
    look.drawSilhouetteFigure(g, refX, groundY - humanPx * 0.5, humanPx, {
      rimLeft: '#89A8C4',
      rimRight: '#DDBD74',
      pose: 'stand',
      alpha: hAlpha,
      fill: '#0E1218',
    });
    if (humanPx > 65 * L.s) {
      g.save();
      g.globalAlpha = hAlpha * 0.9;
      g.font = `500 ${Math.round(17 * L.s)}px ${FONT_SERIF}`;
      g.fillStyle = COL.dim;
      g.textAlign = 'center';
      g.fillText('人类身高 1.7 m', refX, groundY - humanPx - 18 * L.s);
      g.restore();
    }
  }

  // 2. Landmark B: 35-story Skyscraper silhouette (105 m, fold 20)
  const bldgPx = 105 * pxPerMeter;
  if (bldgPx > 12 * L.s && bldgPx < H * 1.8) {
    const bAlpha = smoothstep(bldgPx, 12 * L.s, 40 * L.s) * (1 - smoothstep(bldgPx, H * 0.85, H * 1.6));
    const bw = Math.max(14 * L.s, bldgPx * 0.28);
    const bx = refX + 18 * L.s - bw * 0.5;
    const by = groundY - bldgPx;
    g.save();
    g.globalAlpha = bAlpha;
    g.fillStyle = '#181E27';
    g.fillRect(bx, by, bw, bldgPx);
    g.strokeStyle = 'rgba(145,170,196,0.42)';
    g.lineWidth = Math.max(1, 1.2 * L.s);
    g.strokeRect(bx, by, bw, bldgPx);
    // Warm lit window slits
    const floors = Math.min(18, Math.max(4, Math.floor(bldgPx / (16 * L.s))));
    g.fillStyle = 'rgba(221,189,116,0.28)';
    for (let f = 1; f < floors; f += 1) {
      const wy = by + (f / floors) * bldgPx;
      g.fillRect(bx + bw * 0.18, wy, bw * 0.64, Math.max(1.5, 2.2 * L.s));
    }
    if (bldgPx > 55 * L.s) {
      g.font = `500 ${Math.round(16 * L.s)}px ${FONT_SERIF}`;
      g.fillStyle = COL.dim;
      g.textAlign = 'center';
      g.fillText('摩天楼 105 m (20折)', bx + bw * 0.5, by - 14 * L.s);
    }
    g.restore();
  }

  // 3. Landmark C: Sculpted Mount Everest silhouette (8,848.86 m, surpassed at fold 27 = 13.4 km!)
  const everestPx = 8848.86 * pxPerMeter;
  if (everestPx > 22 * L.s && everestPx < H * 2.2) {
    const eAlpha = smoothstep(everestPx, 22 * L.s, 80 * L.s);
    const peakX = L.portrait ? L.cx + L.cw * 0.14 : L.cx + L.cw * 0.15;
    const peakY = groundY - everestPx;
    const halfBase = Math.max(110 * L.s, everestPx * 1.15);

    g.save();
    g.globalAlpha = eAlpha;
    const mGrad = g.createLinearGradient(peakX, peakY, peakX, groundY);
    mGrad.addColorStop(0, '#333C4A');
    mGrad.addColorStop(0.28, '#1B212B');
    mGrad.addColorStop(1, '#0F131A');
    g.fillStyle = mGrad;
    g.beginPath();
    g.moveTo(peakX - halfBase, groundY);
    g.lineTo(peakX - halfBase * 0.42, groundY - everestPx * 0.64);
    g.lineTo(peakX - halfBase * 0.18, groundY - everestPx * 0.80);
    g.lineTo(peakX, peakY);
    g.lineTo(peakX + halfBase * 0.24, groundY - everestPx * 0.72);
    g.lineTo(peakX + halfBase * 0.56, groundY - everestPx * 0.45);
    g.lineTo(peakX + halfBase, groundY);
    g.closePath();
    g.fill();

    // Subtle sunlit snow ridge on left shoulder of Everest
    g.strokeStyle = 'rgba(232,227,217,0.45)';
    g.lineWidth = Math.max(1.2, 1.8 * L.s);
    g.beginPath();
    g.moveTo(peakX - halfBase * 0.42, groundY - everestPx * 0.64);
    g.lineTo(peakX - halfBase * 0.18, groundY - everestPx * 0.80);
    g.lineTo(peakX, peakY);
    g.stroke();

    g.font = `600 ${Math.round(18 * L.s)}px ${FONT_SERIF}`;
    g.fillStyle = COL.ink;
    g.textAlign = 'center';
    g.fillText('珠穆朗玛峰 · 8,848.86 m', peakX, peakY - 16 * L.s);
    g.restore();
  }

  // 4. The Rising Folded Paper Monolith Column (ivory solid pillar with stratified lines)
  const colW = (L.portrait ? 54 : 68) * L.s;
  const colH = Math.min(stageSpanPx * 0.84, targetMeters * pxPerMeter);
  const colTop = groundY - colH;

  g.save();
  const pGrad = g.createLinearGradient(colX - colW * 0.5, 0, colX + colW * 0.5, 0);
  pGrad.addColorStop(0, '#B9B09E');
  pGrad.addColorStop(0.32, '#EAE4D6');
  pGrad.addColorStop(0.78, '#D5CDBB');
  pGrad.addColorStop(1, '#8C8475');
  g.fillStyle = pGrad;
  g.fillRect(colX - colW * 0.5, colTop, colW, colH);

  // Horizontal paper strata ticks along monolith
  g.strokeStyle = 'rgba(30,24,18,0.22)';
  g.lineWidth = Math.max(0.7, 0.9 * L.s);
  const strataN = Math.min(40, Math.max(8, Math.floor(colH / (12 * L.s))));
  for (let i = 1; i < strataN; i += 1) {
    const sy = colTop + (i / strataN) * colH;
    g.beginPath();
    g.moveTo(colX - colW * 0.5, sy);
    g.lineTo(colX + colW * 0.5, sy);
    g.stroke();
  }

  // Brass cap & live altitude tag at top of paper column
  g.fillStyle = COL.brass;
  g.fillRect(colX - colW * 0.56, colTop - 4 * L.s, colW * 1.12, 6 * L.s);

  const curMeters = 0.0001 * Math.pow(2, liveFold);
  const altStr = curMeters < 1000 ? `${curMeters.toFixed(1)} m` : `${(curMeters / 1000).toFixed(1)} km`;
  g.font = `700 ${Math.round(24 * L.s)}px ${FONT_MONO}`;
  g.fillStyle = COL.brassHi;
  g.textAlign = 'center';
  g.fillText(`第 ${foldInt} 折`, colX, colTop - 38 * L.s);
  g.font = `600 ${Math.round(20 * L.s)}px ${FONT_MONO}`;
  g.fillStyle = COL.ink;
  g.fillText(altStr, colX, colTop - 14 * L.s);

  // Ground horizon bar
  g.fillStyle = '#201C18';
  g.fillRect(L.left, groundY, L.cw, 3 * L.s);
  g.restore();

  // Top Rolling Odometer HUD (tracks 14 -> 27 folds with Everest citation)
  const hudChapters = [
    {
      t: 0,
      year: '14',
      place: '第 14 折 · 1.64 m 对照人类身高',
      src: { la: '2^14 × 0.1 mm = 1.64 m', zh: '尺度跃迁 · 理论示意', by: '对数相机跨数量级推拉', at: 0.2 },
    },
    {
      t: 3.6,
      year: '27',
      place: '第 27 折 · 13.42 km 越过珠峰',
      src: { la: 'Mt. Everest: 8,848.86 m', zh: '珠峰联合测绘高程', by: '2020 中尼联合公告 · 理论示意', at: 0.2 },
    },
  ];
  look.drawYearOdometerHud(g, lt, hudChapters, {
    width: W, height: H, end: duration + 0.5, world: 'vibe-gilded', sealText: ['尺', '度'],
  });
}

function drawAct3Glow(g, ctx) {
  const { width: W, height: H, lt, duration, look } = ctx;
  const L = getLayout(W, H);
  const rawU = seg(lt, 0.0, duration);

  // Subtle stars drifting downward as camera ascends into the upper stratosphere
  const starA = 0.28 + smoothstep(lt, 1.5, 6.0) * 0.54;
  g.save();
  g.globalAlpha = starA;
  g.translate(0, rawU * 90 * L.s);
  look.drawStarfield(g, W, H, lt, { count: 180, glowAlpha: 0, seed: 509 });
  g.restore();

  // Rising atmospheric light dust streaks (prevents any static segment during camera glide!)
  look.drawBokeh(g, W, H, lt, {
    count: 14, color: '#CBD6E2', alpha: 0.045, minRadius: 8 * L.s, maxRadius: 28 * L.s, vx: 0, vy: 42 * L.s, seed: 521,
  });

  // Thin luminous golden beacon line + continuously rising light pulse along the paper column
  const colX = L.portrait ? L.cx - L.cw * 0.14 : L.cx - L.cw * 0.10;
  const groundY = L.portrait ? L.bottom - 52 * L.s : L.bottom - 32 * L.s;
  const stageSpanPx = groundY - (L.portrait ? L.top + 165 * L.s : L.top + 125 * L.s);
  const colTop = groundY - stageSpanPx * (0.60 + 0.16 * rawU);

  g.save();
  const beam = g.createLinearGradient(colX, colTop, colX, L.top + 40 * L.s);
  beam.addColorStop(0, 'rgba(243,223,180,0.62)');
  beam.addColorStop(0.45, 'rgba(221,189,116,0.22)');
  beam.addColorStop(1, 'rgba(221,189,116,0)');
  g.strokeStyle = beam;
  g.lineWidth = Math.max(1.5, 2.4 * L.s);
  g.beginPath();
  g.moveTo(colX, colTop);
  g.lineTo(colX, L.top + 40 * L.s);
  g.stroke();

  // Continuous traveling golden pulse bead climbing the beacon
  const pulsePhase = (lt * 0.72) % 1;
  const pulseY = groundY - pulsePhase * (groundY - (L.top + 60 * L.s));
  const pg = g.createRadialGradient(colX, pulseY, 0, colX, pulseY, 26 * L.s);
  pg.addColorStop(0, 'rgba(255,244,214,0.75)');
  pg.addColorStop(1, 'rgba(221,189,116,0)');
  g.fillStyle = pg;
  g.beginPath();
  g.arc(colX, pulseY, 26 * L.s, 0, TAU);
  g.fill();
  g.restore();
}

// ============================================================================
// ACT 4: EARTH TO MOON BREAKTHROUGH + 2.2s HUSH SILENCE SLOT (25.60 - 33.20s)
// Fold 41 stops at 219,902 km (57%). At 3.4s HUSH drops -> Fold 42 surges to 439,805 km!
// ============================================================================
function getAct4Points(L) {
  if (L.portrait) {
    // Vertical Earth (bottom) -> Moon (upper-center) inside Douyin safe frame
    return {
      earthX: L.cx,
      earthY: L.bottom - 34 * L.s,
      earthR: 108 * L.s,
      moonX: L.cx,
      moonY: L.top + 255 * L.s,
      moonR: 62 * L.s,
      overshootX: L.cx,
      overshootY: L.top + 178 * L.s,
    };
  }
  // Horizontal widescreen Earth (left) -> Moon (right)
  return {
    earthX: L.left + 175 * L.s,
    earthY: L.cy + 40 * L.s,
    earthR: 132 * L.s,
    moonX: L.right - 255 * L.s,
    moonY: L.cy - 28 * L.s,
    moonR: 74 * L.s,
    overshootX: L.right - 95 * L.s,
    overshootY: L.cy - 44 * L.s,
  };
}

function drawAct4Under(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look } = ctx;
  const L = getLayout(W, H);
  const P = getAct4Points(L);

  const plate = getAtelierPlate(look, W, H, 'space');
  look.drawRoomPlate(g, plate, W, H, {
    parallaxX: Math.sin(lt * 0.4) * 14 * L.s,
    parallaxY: -12 * L.s * (lt / Math.max(0.1, duration)),
    zoom: 1.02 + 0.035 * (lt / Math.max(0.1, duration)),
    alpha: 1,
  });

  // Orbital distance guide line between Earth and Moon
  g.save();
  g.strokeStyle = 'rgba(200,192,178,0.20)';
  g.lineWidth = Math.max(1, 1.4 * L.s);
  g.setLineDash([7 * L.s, 7 * L.s]);
  g.beginPath();
  g.moveTo(P.earthX, P.earthY);
  g.lineTo(P.moonX, P.moonY);
  g.stroke();
  g.setLineDash([]);

  // Midpoint marker (50% = 192,200 km) & Fold 41 marker (57.2% = 219,902 km)
  const f41U = 219902 / 384400; // 0.572
  const f41X = kit.lerp(P.earthX, P.moonX, f41U);
  const f41Y = kit.lerp(P.earthY, P.moonY, f41U);
  const f41A = smoothstep(lt, 0.7, 1.5);
  if (f41A > 0.01) {
    g.globalAlpha = f41A;
    g.fillStyle = COL.slate;
    g.beginPath();
    g.arc(f41X, f41Y, 5.5 * L.s, 0, TAU);
    g.fill();

    g.font = `600 ${Math.round(18 * L.s)}px ${FONT_MONO}`;
    g.fillStyle = COL.dim;
    g.textAlign = L.portrait ? 'left' : 'center';
    const tx = L.portrait ? f41X + 26 * L.s : f41X;
    const ty = L.portrait ? f41Y - 6 * L.s : f41Y + 42 * L.s;
    g.fillText('第 41 折 · 219,902 km', tx, ty);
    g.font = `500 ${Math.round(15 * L.s)}px ${FONT_SERIF}`;
    g.fillStyle = COL.mute;
    g.fillText('仅走过 57% 距离', tx, ty + 24 * L.s);
  }
  g.restore();

  // 1. Sculpted Earth sphere (muted cool dark ocean + subtle rim so ZERO FLOOD)
  g.save();
  const eGrad = g.createRadialGradient(
    P.earthX - P.earthR * 0.35, P.earthY - P.earthR * 0.35, P.earthR * 0.08,
    P.earthX, P.earthY, P.earthR,
  );
  eGrad.addColorStop(0, '#3D536B');
  eGrad.addColorStop(0.55, '#1D2938');
  eGrad.addColorStop(1, '#090D14');
  g.fillStyle = eGrad;
  g.beginPath();
  g.arc(P.earthX, P.earthY, P.earthR, 0, TAU);
  g.fill();

  // Subtle continental bands clipped inside Earth
  g.save();
  g.beginPath();
  g.arc(P.earthX, P.earthY, P.earthR, 0, TAU);
  g.clip();
  g.fillStyle = 'rgba(138,154,142,0.18)';
  g.beginPath();
  g.ellipse(P.earthX - P.earthR * 0.15, P.earthY - P.earthR * 0.2, P.earthR * 0.42, P.earthR * 0.22, -0.3, 0, TAU);
  g.ellipse(P.earthX + P.earthR * 0.28, P.earthY + P.earthR * 0.15, P.earthR * 0.35, P.earthR * 0.18, 0.4, 0, TAU);
  g.fill();
  g.restore();

  g.strokeStyle = 'rgba(145,176,204,0.42)';
  g.lineWidth = Math.max(1.5, 2.2 * L.s);
  g.beginPath();
  g.arc(P.earthX, P.earthY, P.earthR, 0, TAU);
  g.stroke();

  g.font = `600 ${Math.round(18 * L.s)}px ${FONT_SERIF}`;
  g.fillStyle = COL.dim;
  g.textAlign = 'center';
  g.fillText('地球', P.earthX, P.earthY + 4 * L.s);
  g.restore();

  // 2. Sculpted Cratered Moon inside a Beveled Brass Target Ring (`drawBrassRing` callback!)
  const ringPulse = smoothstep(lt, 4.1, 4.9);
  look.drawBrassRing(g, P.moonX, P.moonY, P.moonR + (18 + 6 * ringPulse) * L.s, {
    thickness: Math.round(8 * L.s),
    ticks: 36,
    angle: lt * 0.16,
    highlightAngle: -0.7,
    alpha: 0.72 + 0.28 * ringPulse,
  });

  g.save();
  const mGrad = g.createRadialGradient(
    P.moonX - P.moonR * 0.32, P.moonY - P.moonR * 0.32, P.moonR * 0.08,
    P.moonX, P.moonY, P.moonR,
  );
  mGrad.addColorStop(0, '#EBE6DA');
  mGrad.addColorStop(0.58, '#B8B3A7');
  mGrad.addColorStop(1, '#44413C');
  g.fillStyle = mGrad;
  g.beginPath();
  g.arc(P.moonX, P.moonY, P.moonR, 0, TAU);
  g.fill();

  // Deterministic lunar maria & craters
  g.save();
  g.beginPath();
  g.arc(P.moonX, P.moonY, P.moonR, 0, TAU);
  g.clip();
  const craters = [
    [-0.26, -0.18, 0.22], [0.22, -0.25, 0.16], [0.05, 0.14, 0.26],
    [-0.34, 0.28, 0.13], [0.35, 0.22, 0.12], [-0.08, -0.42, 0.11],
  ];
  for (const [ox, oy, rr] of craters) {
    g.fillStyle = 'rgba(55,52,48,0.26)';
    g.beginPath();
    g.arc(P.moonX + ox * P.moonR, P.moonY + oy * P.moonR, rr * P.moonR, 0, TAU);
    g.fill();
  }
  g.restore();

  // Moon label + 384,400 km benchmark (clamped cleanly inside right safe zone on portrait)
  g.font = `600 ${Math.round(18 * L.s)}px ${FONT_SERIF}`;
  g.fillStyle = COL.ink;
  g.textAlign = L.portrait ? 'left' : 'center';
  const mLblX = L.portrait ? P.moonX + P.moonR + 28 * L.s : P.moonX;
  const mLblY = L.portrait ? P.moonY - 12 * L.s : P.moonY + P.moonR + 50 * L.s;
  const mMaxW = L.portrait ? Math.max(140 * L.s, L.right - mLblX) : 340 * L.s;
  g.fillText('月球 · 384,400 km', mLblX, mLblY, mMaxW);
  if (ringPulse > 0.05) {
    g.globalAlpha = ringPulse;
    g.font = `700 ${Math.round(20 * L.s)}px ${FONT_MONO}`;
    g.fillStyle = COL.brassHi;
    g.fillText('第 42 折 = 439,805 km', mLblX, mLblY + 28 * L.s, mMaxW);
  }
  g.restore();

  // Top Rolling Odometer HUD: 41 -> 42 right at the HUSH climax!
  const hudChapters = [
    {
      t: 0,
      year: '41',
      place: '第 41 折 · 219,902 km 停在半路',
      src: { la: 'Mean Distance: 384,400 km', zh: '地月平均距离', by: 'NASA Planetary Fact Sheet', at: 0.2 },
    },
    {
      t: 3.55,
      year: '42',
      place: '第 42 折 · 439,805 km 捅穿月球',
      src: { la: '0.1 mm × 2^42 = 439,804.65 km', zh: '指数定理落地', by: '理论厚度 · 净超月球 55,405 km', at: 0.1 },
    },
  ];
  look.drawYearOdometerHud(g, lt, hudChapters, {
    width: W, height: H, end: duration + 0.5, world: 'vibe-gilded', sealText: ['定', '理'],
  });
}

function drawAct4Glow(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look } = ctx;
  const L = getLayout(W, H);
  const P = getAct4Points(L);

  // Deep starfield + subtle drifting cosmic dust bokeh & lunar orbital rangefinder pulse
  g.save();
  g.globalAlpha = 0.80;
  g.translate(-lt * 6 * L.s, lt * 4 * L.s);
  look.drawStarfield(g, W, H, lt, { count: 220, glowAlpha: 0, seed: 809 });
  g.restore();

  look.drawBokeh(g, W, H, lt, {
    count: 14, color: '#D8DFEB', alpha: 0.042, minRadius: 8 * L.s, maxRadius: 30 * L.s, vx: -12 * L.s, vy: 8 * L.s, seed: 823,
  });

  // Celestial rangefinder pulse radiating gently around the Moon's brass ring (keeps suspense alive!)
  const pingU = (lt * 0.68) % 1;
  const pingR = P.moonR * (1.22 + 0.95 * kit.easeOutCubic(pingU));
  const pingA = Math.sin(pingU * Math.PI) * 0.34;
  g.save();
  g.strokeStyle = `rgba(221,189,116,${pingA.toFixed(3)})`;
  g.lineWidth = Math.max(1.2, 2.0 * L.s * (1 - pingU * 0.5));
  g.beginPath();
  g.arc(P.moonX, P.moonY, pingR, 0, TAU);
  g.stroke();
  g.restore();

  // Subtle distant comet gliding across the upper cosmic backdrop
  const cProg = (lt / Math.max(0.1, duration));
  const comX = kit.lerp(L.left - 80 * L.s, L.right + 120 * L.s, cProg);
  const comY = L.portrait ? L.top + 140 * L.s + cProg * 140 * L.s : L.top + 135 * L.s + cProg * 75 * L.s;
  look.drawComet(g, comX, comY, 1, 0.25, {
    color: '#DDE8F6', radius: 4.5 * L.s, tailLen: 110 * L.s, alpha: 0.45 * Math.sin(cProg * Math.PI),
  });

  // Build trajectory points from Earth edge -> Fold 41 -> Moon -> Overshoot (439,805 km)
  const dx = P.overshootX - P.earthX;
  const dy = P.overshootY - P.earthY;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const startX = P.earthX + ux * P.earthR;
  const startY = P.earthY + uy * P.earthR;

  const pts = [];
  for (let i = 0; i <= 48; i += 1) {
    const u = i / 48;
    pts.push([kit.lerp(startX, P.overshootX, u), kit.lerp(startY, P.overshootY, u)]);
  }

  // Phase A (0.3 -> 2.4s): climbs to Fold 41 (~50% of total overshoot path)
  // Phase B (3.4 -> 4.6s, INSIDE the 2.2s HUSH silence!): surges cleanly through the Moon to 100%!
  const p41 = kit.easeOutCubic(seg(lt, 0.3, 2.3)) * 0.48;
  const p42 = kit.easeInOutCubic(seg(lt, 3.45, 4.65)) * 0.52;
  const beamProg = p41 + p42;

  // Heat flares white-hot during the 42nd-fold surge, then cools smoothly into gilded amber
  const surgeHeat = 0.35 + 0.65 * smoothstep(lt, 3.3, 4.1) * (1 - smoothstep(lt, 4.9, 6.6) * 0.65);

  look.drawHotCurve(g, pts, {
    progress: beamProg,
    heat: surgeHeat,
    width: 4.4 * L.s,
    coolColor: '#DDBD74',
    alpha: 0.98,
  });

  // Concentric golden shockwave ring expanding gently when beam pierces the Moon (~4.25s)
  const hitU = seg(lt, 4.2, 5.8);
  if (hitU > 0.005 && hitU < 0.995) {
    const shockR = P.moonR * (1.1 + 1.45 * kit.easeOutCubic(hitU));
    const shockA = Math.sin(hitU * Math.PI) * 0.62;
    g.save();
    g.strokeStyle = `rgba(244,224,183,${shockA.toFixed(3)})`;
    g.lineWidth = Math.max(1.5, 2.8 * L.s * (1 - hitU * 0.6));
    g.beginPath();
    g.arc(P.moonX, P.moonY, shockR, 0, TAU);
    g.stroke();
    g.restore();
  }
}

// ============================================================================
// ACT 5: CALLBACK TO FRAME 0 ATELIER DESK + MOONLIGHT REVELATION (33.20 - 38.40s)
// Exact Frame 0 sheet & brass ring return — with ONE decisive change: silver-gold
// lunar crescent shadow & etched equation `0.1 mm × 2⁴² = 439,805 km`.
// ============================================================================
function drawAct5Under(g, ctx) {
  const { width: W, height: H, lt, duration, look } = ctx;
  const L = getLayout(W, H);

  // Exact same Frame 0 atelier desk plate, now gently breathing out with continuous parallax
  const plate = getAtelierPlate(look, W, H, 'desk');
  look.drawRoomPlate(g, plate, W, H, {
    parallaxX: Math.sin(lt * 0.55) * 20 * L.s,
    parallaxY: -6 * L.s + Math.cos(lt * 0.45) * 10 * L.s,
    zoom: 1.06 - 0.035 * (lt / Math.max(0.1, duration)),
    alpha: 1,
  });

  const cx = L.cx;
  const cy = L.portrait ? L.top + L.ch * 0.41 : L.top + L.ch * 0.44;
  const ringR = Math.min(L.cw, L.ch) * (L.portrait ? 0.36 : 0.37);

  // Same Brass Micrometer Ring from Frame 0 (continuously turning with traveling highlight)
  look.drawBrassRing(g, cx, cy, ringR, {
    thickness: Math.round((L.portrait ? 15 : 18) * L.s),
    ticks: 72,
    angle: 0.4 + lt * 0.24,
    highlightAngle: -Math.PI * 0.35 + lt * 0.18,
    alpha: 0.95,
  });

  // Same 0.1 mm archival paper sheet unfolded back on the desk — now with soft fold memory creases!
  const pw = ringR * 1.36;
  const ph = ringR * 1.00;
  const sx = cx - pw * 0.5;
  const sy = cy - ph * 0.5;
  drawPaperSheet(g, look, sx, sy, pw, ph, {
    seed: 7, creaseV: 0.72, creaseH: 0.65, stackLayers: 1, s: L.s,
  });

  // THE ONE DECISIVE CALLBACK CHANGE: A quiet cratered lunar disc imprint & stacked formula fit cleanly inside paper!
  const reveal = smoothstep(lt, 0.3, 1.4);
  g.save();
  g.globalAlpha = reveal;

  // Delicate etched lunar crescent circle on the ivory paper (slow lunar shadow phase drift)
  const mR = Math.min(pw, ph) * 0.20;
  const mY = cy - ph * 0.19;
  g.strokeStyle = 'rgba(130,104,58,0.56)';
  g.lineWidth = Math.max(1.2, 1.6 * L.s);
  g.beginPath();
  g.arc(cx, mY, mR, 0, TAU);
  g.stroke();

  const phaseShift = Math.sin(lt * 0.55) * 0.08;
  g.fillStyle = 'rgba(28,24,20,0.16)';
  g.beginPath();
  g.arc(cx + mR * (0.16 + phaseShift), mY - mR * 0.05, mR * 0.86, 0, TAU);
  g.fill();

  // Crisp two-line etched equation strictly fitted inside `pw * 0.86` (zero clipping!)
  const maxTextW = pw * 0.86;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `600 ${Math.round((L.portrait ? 22 : 24) * L.s)}px ${FONT_LATIN}`;
  g.fillStyle = '#4A3F32';
  g.fillText('0.1 mm × 2⁴²', cx, cy + ph * 0.10, maxTextW);

  g.font = `700 ${Math.round((L.portrait ? 30 : 32) * L.s)}px ${FONT_LATIN}`;
  g.fillStyle = '#231C14';
  g.fillText('= 439,805 km', cx, cy + ph * 0.25, maxTextW);

  g.font = `500 ${Math.round((L.portrait ? 14 : 15) * L.s)}px ${FONT_SERIF}`;
  g.fillStyle = '#6A5E4E';
  g.fillText('地月距离 384,400 km · 理论厚度示意', cx, cy + ph * 0.40, maxTextW);
  g.restore();

  // Quiet bottom-of-ring film signature (no watermark, clean editorial colophon)
  const colY = Math.min(L.bottom - 24 * L.s, cy + ringR + 50 * L.s);
  g.save();
  g.globalAlpha = smoothstep(lt, 1.0, 2.0) * 0.84;
  g.font = `500 ${Math.round(16 * L.s)}px ${FONT_MONO}`;
  g.fillStyle = COL.dim;
  g.textAlign = 'center';
  g.fillText('EXPONENTIAL GROWTH · 2^42', cx, colY);
  g.restore();
}

function drawAct5Glow(g, ctx) {
  const { width: W, height: H, lt, look } = ctx;
  const L = getLayout(W, H);
  const cx = L.cx;
  const cy = L.portrait ? L.top + L.ch * 0.41 : L.top + L.ch * 0.44;
  const ringR = Math.min(L.cw, L.ch) * (L.portrait ? 0.36 : 0.37);

  // Sweeping silver-gold moonlight beam falling diagonally across the Frame 0 desk (keeps final hold alive!)
  const sweepX = W * (0.18 + 0.08 * Math.sin(lt * 0.55));
  look.drawLightShafts(g, lt, {
    x: sweepX, y: -40 * L.s, angle: 0.54 + 0.04 * Math.sin(lt * 0.45), len: Math.max(W, H) * 1.08,
    w0: 56 * L.s, w1: 250 * L.s, count: 3, color: '#EAE2CE', a: 0.06, motes: 44, seed: 71,
  });
  look.drawBokeh(g, W, H, lt, {
    count: 18, color: '#E6CFA0', alpha: 0.052, minRadius: 12 * L.s, maxRadius: 42 * L.s, vx: 16 * L.s, vy: -12 * L.s, seed: 91,
  });

  // Living gilded orbital glint gliding continuously around the outer brass micrometer ring
  const orbA = -Math.PI * 0.5 + lt * 0.85;
  const ox = cx + Math.cos(orbA) * (ringR * 1.08);
  const oy = cy + Math.sin(orbA) * (ringR * 1.08);
  look.drawComet(g, ox, oy, -Math.sin(orbA), Math.cos(orbA), {
    color: '#F4E0B7', radius: 5.5 * L.s, tailLen: 95 * L.s, alpha: 0.72,
  });

  const hudA = smoothstep(lt, 0.3, 0.9);
  look.drawChapterTagCinema(g, {
    num: '05', zh: '归', en: 'FINALE', alpha: hudA, width: W, height: H, progress: smoothstep(lt, 0.3, 1.2),
  });
}

// ============================================================================
// PUBLIC DUAL-LAYER EXPORTS (DOM-free -> unlocks 100-145+ fps WebCodecs!)
// ============================================================================
export function drawUnder(g, ctx) {
  const act = String(ctx?.props?.act || 'hook').trim().toLowerCase();
  if (act === 'hook') return drawAct1Under(g, ctx);
  if (act === 'loupe') return drawAct2Under(g, ctx);
  if (act === 'ascent') return drawAct3Under(g, ctx);
  if (act === 'moon') return drawAct4Under(g, ctx);
  return drawAct5Under(g, ctx);
}

export function draw(g, ctx) {
  const act = String(ctx?.props?.act || 'hook').trim().toLowerCase();
  if (act === 'hook') return drawAct1Glow(g, ctx);
  if (act === 'loupe') return drawAct2Glow(g, ctx);
  if (act === 'ascent') return drawAct3Glow(g, ctx);
  if (act === 'moon') return drawAct4Glow(g, ctx);
  return drawAct5Glow(g, ctx);
}
