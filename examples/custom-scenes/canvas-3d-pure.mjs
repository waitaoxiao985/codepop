// Pure Canvas 2D + WebGL custom scene (zero DOM render() — 100% WebCodecs 100+ fps eligible!)
// Draws a 3D rotating icosahedron + inner octahedron + 110 seeded particles + 48-bar beat spectrum + Canvas title.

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

export const fragmentShader = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform float u_beat;
uniform vec2 u_resolution;
uniform vec3 u_accent;
uniform vec3 u_accent2;

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_resolution.xy) / min(u_resolution.x, u_resolution.y);
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  float swirl = 0.5 + 0.5 * sin(r * 12.0 - u_time * 3.2 + sin(a * 4.0 + u_time));
  float ring = exp(-abs(r - (0.42 + 0.05 * u_beat)) * 22.0);
  vec3 col = vec3(0.025, 0.024, 0.068);
  col += u_accent * swirl * exp(-r * 1.4) * 0.28;
  col += u_accent2 * ring * (0.28 + 0.32 * u_beat);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function draw(g, ctx) {
  const { lt, beat, theme, safe, kit } = ctx;
  const u = safe.u;
  const cx = safe.left + safe.width * 0.5;
  const cy = safe.top + safe.height * 0.52;
  const enter = kit.spring(lt, { stiffness: 200, damping: 18, delay: 0.04 });

  // 48-bar radial beat spectrum
  const bars = 48;
  const ringR = 300 * u * kit.lerp(0.75, 1, enter);
  for (let i = 0; i < bars; i++) {
    const ang = (i / bars) * Math.PI * 2 - Math.PI * 0.5 + lt * 0.28;
    const wave = 0.3 + 0.7 * Math.abs(Math.sin(i * 0.55 + lt * 5.2));
    const len = (18 + wave * (54 + beat * 68)) * u;
    g.strokeStyle = i % 3 === 0 ? theme.accent : i % 3 === 1 ? theme.accent2 : theme.accent3;
    g.globalAlpha = 0.38 + wave * 0.55;
    g.lineWidth = Math.max(2, 5 * u);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx + Math.cos(ang) * ringR, cy + Math.sin(ang) * ringR);
    g.lineTo(cx + Math.cos(ang) * (ringR + len), cy + Math.sin(ang) * (ringR + len));
    g.stroke();
  }
  g.globalAlpha = 1;

  // 110 seeded 3D orbiting particles
  for (let i = 0; i < 110; i++) {
    const sA = kit.seededRandom(i * 19.3 + 7);
    const sB = kit.seededRandom(i * 43.1 + 13);
    const sC = kit.seededRandom(i * 71.7 + 29);
    const rad = 1.15 + sA * 1.4;
    const theta = sB * Math.PI * 2 + lt * (0.45 + sC * 0.9);
    const phi = (sC - 0.5) * Math.PI * 0.85;
    const pt = project3D(
      [rad * Math.cos(phi) * Math.cos(theta), rad * Math.sin(phi), rad * Math.cos(phi) * Math.sin(theta)],
      0.35, lt * 0.35, 0, cx, cy, 240 * u,
    );
    g.fillStyle = i % 3 === 0 ? theme.accent : i % 3 === 1 ? theme.accent2 : '#FFFFFF';
    g.globalAlpha = kit.clamp(0.25 + pt.persp * 0.65, 0.14, 0.95);
    g.beginPath();
    g.arc(pt.x, pt.y, Math.max(1.5, (2.2 + sA * 4.2) * u * pt.persp), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // Inner octahedron + outer icosahedron
  const innerPts = OCTA_VERTS.map((v) => project3D(v, -lt * 1.35, -lt * 1.8, lt * 0.6, cx, cy, 150 * u * kit.lerp(0.4, 1, enter) * (1 + beat * 0.12)));
  g.strokeStyle = theme.accent3;
  g.lineWidth = Math.max(2, 3 * u);
  for (const [a, b] of OCTA_EDGES) {
    g.beginPath();
    g.moveTo(innerPts[a].x, innerPts[a].y);
    g.lineTo(innerPts[b].x, innerPts[b].y);
    g.stroke();
  }

  const icoPts = RAW_VERTS.map((v) => project3D(v, lt * 0.85, lt * 1.15, lt * 0.32, cx, cy, 305 * u * kit.lerp(0.55, 1, enter) * (1 + beat * 0.09)));
  for (const [a, b] of ICO_EDGES) {
    const pa = icoPts[a], pb = icoPts[b];
    const grad = g.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
    grad.addColorStop(0, theme.accent);
    grad.addColorStop(1, theme.accent2);
    g.strokeStyle = grad;
    g.lineWidth = Math.max(2, 3.6 * u);
    g.beginPath();
    g.moveTo(pa.x, pa.y);
    g.lineTo(pb.x, pb.y);
    g.stroke();
  }
  for (const pt of icoPts) {
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(pt.x, pt.y, Math.max(3, 6 * u * pt.persp), 0, Math.PI * 2);
    g.fill();
  }

  // Canvas-drawn header (zero DOM!)
  g.fillStyle = '#FFFFFF';
  g.font = `900 ${Math.round(54 * u)}px 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.fillText('WebCodecs · 100+ FPS', cx, safe.top + Math.round(28 * u));
  g.fillStyle = theme.accent2;
  g.font = `700 ${Math.round(21 * u)}px Consolas, ui-monospace, monospace`;
  g.fillText('WEBGL + CANVAS 3D · DIRECT H.264 ANNEX-B', cx, safe.top + Math.round(98 * u));
}
