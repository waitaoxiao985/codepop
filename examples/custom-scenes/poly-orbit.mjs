// Custom Scene 02: Canvas 2D Real 3D Wireframe Icosahedron + Orbiting Particles + Radial Spectrum
// 100% deterministic pure function of ctx.lt / ctx.beat

const PHI = (1 + Math.sqrt(5)) / 2;
const RAW_VERTS = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
].map(([x, y, z]) => {
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
});

const ICO_EDGES = [];
for (let i = 0; i < RAW_VERTS.length; i++) {
  for (let j = i + 1; j < RAW_VERTS.length; j++) {
    const d = Math.hypot(
      RAW_VERTS[i][0] - RAW_VERTS[j][0],
      RAW_VERTS[i][1] - RAW_VERTS[j][1],
      RAW_VERTS[i][2] - RAW_VERTS[j][2],
    );
    if (d < 1.15) ICO_EDGES.push([i, j]);
  }
}

const OCTA_VERTS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const OCTA_EDGES = [
  [0, 2], [0, 3], [0, 4], [0, 5],
  [1, 2], [1, 3], [1, 4], [1, 5],
  [2, 4], [4, 3], [3, 5], [5, 2],
];

function project3D([x, y, z], ax, ay, az, cx, cy, scale, fov = 3.2) {
  // Rotate Y -> X -> Z
  const cy1 = Math.cos(ay), sy1 = Math.sin(ay);
  const x1 = x * cy1 + z * sy1;
  const z1 = -x * sy1 + z * cy1;
  const cx1 = Math.cos(ax), sx1 = Math.sin(ax);
  const y2 = y * cx1 - z1 * sx1;
  const z2 = y * sx1 + z1 * cx1;
  const cz1 = Math.cos(az), sz1 = Math.sin(az);
  const x3 = x1 * cz1 - y2 * sz1;
  const y3 = x1 * sz1 + y2 * cz1;
  const persp = fov / (fov + z2 + 1.4);
  return { x: cx + x3 * scale * persp, y: cy + y3 * scale * persp, z: z2, persp };
}

export function draw(g, ctx) {
  const { width: W, height: H, lt, beat, theme, safe, kit } = ctx;
  const u = safe.u;
  const cx = safe.left + safe.width * 0.5;
  const cy = safe.top + safe.height * 0.52;
  const enter = kit.spring(lt, { stiffness: 200, damping: 18, delay: 0.04 });

  // Deep radial studio void
  const bgGrad = g.createRadialGradient(cx, cy, 40 * u, cx, cy, Math.max(W, H) * 0.68);
  bgGrad.addColorStop(0, '#161133');
  bgGrad.addColorStop(0.55, '#09091A');
  bgGrad.addColorStop(1, '#04050C');
  g.fillStyle = bgGrad;
  g.fillRect(0, 0, W, H);

  // Subtle architectural polar grid
  g.save();
  g.strokeStyle = 'rgba(96, 165, 250, 0.09)';
  g.lineWidth = Math.max(1, 1.5 * u);
  for (let r = 140; r <= 480; r += 85) {
    g.beginPath();
    g.arc(cx, cy, r * u * (0.96 + 0.04 * beat), 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();

  // 48-bar radial beat spectrum ring
  const bars = 48;
  const ringR = 310 * u * kit.lerp(0.75, 1, enter);
  for (let i = 0; i < bars; i++) {
    const ang = (i / bars) * Math.PI * 2 - Math.PI * 0.5 + lt * 0.25;
    const wave = 0.3 + 0.7 * Math.abs(Math.sin(i * 0.55 + lt * 5.2));
    const len = (18 + wave * (56 + beat * 68)) * u;
    const x0 = cx + Math.cos(ang) * ringR;
    const y0 = cy + Math.sin(ang) * ringR;
    const x1 = cx + Math.cos(ang) * (ringR + len);
    const y1 = cy + Math.sin(ang) * (ringR + len);
    g.strokeStyle = i % 3 === 0 ? theme.accent : i % 3 === 1 ? theme.accent2 : theme.accent3;
    g.globalAlpha = 0.35 + wave * 0.55;
    g.lineWidth = Math.max(2, 5 * u);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }
  g.globalAlpha = 1;

  // 110 deterministic 3D orbiting particles
  for (let i = 0; i < 110; i++) {
    const seedA = kit.seededRandom(i * 19.3 + 7);
    const seedB = kit.seededRandom(i * 43.1 + 13);
    const seedC = kit.seededRandom(i * 71.7 + 29);
    const rad = 1.15 + seedA * 1.45;
    const theta = seedB * Math.PI * 2 + lt * (0.45 + seedC * 0.9);
    const phi = (seedC - 0.5) * Math.PI * 0.88;
    const px = rad * Math.cos(phi) * Math.cos(theta);
    const py = rad * Math.sin(phi) + Math.sin(lt * 1.8 + i) * 0.14;
    const pz = rad * Math.cos(phi) * Math.sin(theta);
    const pt = project3D([px, py, pz], 0.35, lt * 0.35, 0, cx, cy, 240 * u);
    const size = Math.max(1.5, (2.2 + seedA * 4.5) * u * pt.persp * (1 + beat * 0.25));
    g.fillStyle = i % 3 === 0 ? theme.accent : i % 3 === 1 ? theme.accent2 : '#FFFFFF';
    g.globalAlpha = kit.clamp(0.25 + pt.persp * 0.65, 0.12, 0.95);
    g.beginPath();
    g.arc(pt.x, pt.y, size, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // Inner counter-rotating octahedron
  const innerScale = 155 * u * kit.lerp(0.4, 1, enter) * (1 + beat * 0.12);
  const octaPts = OCTA_VERTS.map((v) => project3D(v, -lt * 1.35, -lt * 1.8, lt * 0.6, cx, cy, innerScale));
  g.save();
  g.strokeStyle = theme.accent3;
  g.lineWidth = Math.max(2, 3 * u);
  g.shadowColor = theme.accent3;
  g.shadowBlur = 18 * u;
  for (const [a, b] of OCTA_EDGES) {
    g.beginPath();
    g.moveTo(octaPts[a].x, octaPts[a].y);
    g.lineTo(octaPts[b].x, octaPts[b].y);
    g.stroke();
  }
  g.restore();

  // Outer rotating icosahedron wireframe + luminous nodes
  const icoScale = 310 * u * kit.lerp(0.55, 1, enter) * (1 + beat * 0.09);
  const icoPts = RAW_VERTS.map((v) => project3D(v, lt * 0.85, lt * 1.15, lt * 0.32, cx, cy, icoScale));
  g.save();
  g.shadowColor = theme.accent2;
  g.shadowBlur = 22 * u;
  for (const [a, b] of ICO_EDGES) {
    const pa = icoPts[a], pb = icoPts[b];
    const depthAlpha = kit.clamp(0.32 + ((pa.persp + pb.persp) * 0.5 - 0.5) * 0.9, 0.22, 0.98);
    const grad = g.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
    grad.addColorStop(0, kit.alphaColor(theme.accent, depthAlpha));
    grad.addColorStop(1, kit.alphaColor(theme.accent2, depthAlpha));
    g.strokeStyle = grad;
    g.lineWidth = Math.max(2, (3.2 + (pa.persp + pb.persp) * 1.2) * u);
    g.beginPath();
    g.moveTo(pa.x, pa.y);
    g.lineTo(pb.x, pb.y);
    g.stroke();
  }
  for (const pt of icoPts) {
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(pt.x, pt.y, Math.max(3, 6.2 * u * pt.persp), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

export function render(ctx) {
  const { lt, safe, theme, styleConfig: sc, kit } = ctx;
  const u = safe.u;
  const titleHtml = kit.renderMotionText({
    text: '3D 几何 · 粒子宇宙',
    lt,
    u,
    textMotion: { unit: 'line', mask: true, delay: 0.08, duration: 0.34, y: 14 },
    align: 'center',
  });
  return `
    <div style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:${Math.round(12 * u)}px 0;text-align:center;">
      <div style="display:flex;flex-direction:column;align-items:center;gap:${Math.round(14 * u)}px;">
        <div style="padding:${Math.round(8 * u)}px ${Math.round(20 * u)}px;border-radius:999px;background:rgba(9,11,26,0.72);border:1.5px solid ${kit.alphaColor(theme.accent, 0.72)};font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:800;letter-spacing:0.14em;color:${theme.accent};">
          02 · CANVAS 2D · 100% DETERMINISTIC
        </div>
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(58 * u)}px;font-weight:900;color:#FFFFFF;letter-spacing:-0.02em;text-shadow:0 8px 30px rgba(0,0,0,0.65);">
          ${titleHtml}
        </div>
      </div>
      <div style="padding:${Math.round(12 * u)}px ${Math.round(22 * u)}px;border-radius:${Math.round(12 * u)}px;background:rgba(9,11,26,0.7);border:1px solid rgba(255,255,255,0.14);font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;color:rgba(248,250,252,0.86);">
        120 Particles + Icosahedron 3D + 48-Bar Beat Ring
      </div>
    </div>
  `;
}
