// Custom Scene 03: Tri-Modal (GLSL Ambient Glow + Canvas 2D Energy Curves + Custom DOM Cards)
// Demonstrates combining all 3 layers in a single custom scene

export const fragmentShader = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform float u_beat;
uniform vec3 u_accent;
uniform vec3 u_accent2;

void main() {
  vec2 p = v_uv;
  float glow1 = exp(-length(p - vec2(0.22 + 0.08 * sin(u_time), 0.28)) * 3.1);
  float glow2 = exp(-length(p - vec2(0.78 - 0.08 * cos(u_time * 0.9), 0.72)) * 3.1);
  vec3 col = vec3(0.035, 0.04, 0.085);
  col += u_accent * glow1 * (0.36 + 0.18 * u_beat);
  col += u_accent2 * glow2 * (0.34 + 0.18 * u_beat);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function draw(g, ctx) {
  const { lt, beat, theme, safe, kit } = ctx;
  const u = safe.u;
  const startX = safe.left + safe.width * 0.5;
  const startY = safe.top + Math.round(234 * u);
  const targetY = safe.top + safe.height - Math.round(256 * u);
  const targets = [
    { x: safe.left + safe.width * 0.165, y: targetY, col: theme.accent },
    { x: safe.left + safe.width * 0.50, y: targetY, col: theme.accent2 },
    { x: safe.left + safe.width * 0.835, y: targetY, col: theme.accent3 },
  ];

  const drawProg = kit.easeOutCubic(kit.remap(lt, 0.18, 0.95));
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const cp1y = startY + (t.y - startY) * 0.55;
    g.save();
    g.strokeStyle = kit.alphaColor(t.col, 0.65);
    g.lineWidth = Math.max(2, 4 * u);
    g.setLineDash([12 * u, 10 * u]);
    g.lineDashOffset = -lt * 110 * u;
    g.beginPath();
    g.moveTo(startX, startY);
    g.bezierCurveTo(startX, cp1y, t.x, cp1y, t.x, t.y);
    g.stroke();

    // Traveling energy pulse along bezier
    const uBead = (lt * 0.75 + i * 0.28) % 1;
    if (drawProg > 0.15) {
      const mt = 1 - uBead;
      const bx = mt * mt * mt * startX + 3 * mt * mt * uBead * startX + 3 * mt * uBead * uBead * t.x + uBead * uBead * uBead * t.x;
      const by = mt * mt * mt * startY + 3 * mt * mt * uBead * cp1y + 3 * mt * uBead * uBead * cp1y + uBead * uBead * uBead * t.y;
      g.setLineDash([]);
      g.fillStyle = '#FFFFFF';
      g.shadowColor = t.col;
      g.shadowBlur = 20 * u;
      g.beginPath();
      g.arc(bx, by, (6.5 + beat * 3) * u, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
}

export function render(ctx) {
  const { lt, beat, safe, theme, styleConfig: sc, kit } = ctx;
  const u = safe.u;
  const promptP = kit.spring(lt, { stiffness: 240, damping: 20, delay: 0.05 });
  const cards = [
    { icon: 'sparkle', title: 'GLSL Shader', sub: 'u_time · u_beat · 全屏光影', col: theme.accent, delay: 0.22 },
    { icon: 'cpu', title: 'Canvas 2D', sub: '3D 投影 · 粒子 · 频谱', col: theme.accent2, delay: 0.34 },
    { icon: 'code', title: 'DOM + SVG', sub: 'ctx.kit · 弹簧 · 遮罩排版', col: theme.accent3, delay: 0.46 },
  ];

  const promptText = '“帮我写一个踩 120 BPM 的赛博黑洞 + 3D 线框粒子开场”';
  const typedLen = Math.max(4, Math.floor(kit.clamp(kit.remap(lt, 0.06, 0.85), 0, 1) * [...promptText].length));
  const typed = [...promptText].slice(0, typedLen).join('');

  const cardsHtml = cards.map((c) => {
    const p = kit.spring(lt, { stiffness: 260, damping: 18, delay: c.delay });
    return `
      <div style="flex:1;min-width:0;padding:${Math.round(22 * u)}px ${Math.round(16 * u)}px;border-radius:${Math.round(18 * u)}px;background:rgba(10,13,28,0.82);border:2px solid ${kit.alphaColor(c.col, 0.72)};box-shadow:0 16px 36px rgba(0,0,0,0.45), 0 0 ${Math.round((16 + beat * 12) * u)}px ${kit.alphaColor(c.col, 0.24)};display:flex;flex-direction:column;align-items:center;gap:${Math.round(10 * u)}px;text-align:center;transform:translate3d(0,${kit.lerp(28 * u, 0, p).toFixed(1)}px,0) scale(${kit.lerp(0.9, 1, p).toFixed(3)});opacity:${kit.clamp(p * 1.4, 0, 1).toFixed(3)};">
        <div style="width:${Math.round(52 * u)}px;height:${Math.round(52 * u)}px;border-radius:${Math.round(14 * u)}px;background:${kit.alphaColor(c.col, 0.18)};border:1.5px solid ${c.col};display:flex;align-items:center;justify-content:center;">
          ${kit.renderIcon(c.icon, c.col, Math.round(28 * u))}
        </div>
        <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(24 * u)}px;font-weight:900;color:#FFFFFF;">${kit.escapeHtml(c.title)}</div>
        <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(16 * u)}px;color:rgba(248,250,252,0.74);line-height:1.35;">${kit.escapeHtml(c.sub)}</div>
      </div>
    `;
  }).join('');

  return `
    <div style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:${Math.round(48 * u)}px 0 ${Math.round(56 * u)}px;">
      <div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:${Math.round(16 * u)}px;">
        <div style="padding:${Math.round(8 * u)}px ${Math.round(20 * u)}px;border-radius:999px;background:rgba(10,13,28,0.78);border:1.5px solid ${kit.alphaColor(theme.accent3, 0.72)};font-family:${sc.spec.fontMono};font-size:${Math.round(19 * u)}px;font-weight:800;letter-spacing:0.14em;color:${theme.accent3};">
          03 · PROMPT → CUSTOM MODULE
        </div>
        <div style="width:100%;padding:${Math.round(24 * u)}px ${Math.round(26 * u)}px;border-radius:${Math.round(20 * u)}px;background:rgba(8,11,24,0.86);border:2px solid ${kit.alphaColor(theme.accent2, 0.75)};box-shadow:0 20px 50px rgba(0,0,0,0.5);transform:translate3d(0,${kit.lerp(20 * u, 0, promptP).toFixed(1)}px,0);opacity:${kit.clamp(promptP * 1.4, 0, 1).toFixed(3)};">
          <div style="font-family:${sc.spec.fontMono};font-size:${Math.round(17 * u)}px;color:${theme.accent2};margin-bottom:${Math.round(10 * u)}px;letter-spacing:0.08em;">&gt; AGENT PROMPT</div>
          <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(30 * u)}px;font-weight:800;color:#FFFFFF;line-height:1.38;">
            ${kit.escapeHtml(typed)}<span style="display:inline-block;width:${Math.round(14 * u)}px;height:${Math.round(30 * u)}px;background:${theme.accent};vertical-align:-4px;margin-left:4px;opacity:${Math.floor(lt * 4) % 2 === 0 ? 1 : 0.2};"></span>
          </div>
        </div>
      </div>

      <div style="width:100%;display:flex;gap:${Math.round(14 * u)}px;align-items:stretch;">
        ${cardsHtml}
      </div>
    </div>
  `;
}
