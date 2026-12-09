// Custom Scene 01: WebGL GLSL Neon Plasma Vortex + Kinetic DOM Typography
// 100% deterministic pure function of ctx.lt / ctx.beat

export const fragmentShader = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform float u_progress;
uniform float u_beat;
uniform vec2 u_resolution;
uniform vec3 u_accent;
uniform vec3 u_accent2;
uniform vec3 u_accent3;

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_resolution.xy) / min(u_resolution.x, u_resolution.y);
  float t = u_time * 0.95;
  float r = length(uv);
  float a = atan(uv.y, uv.x);

  // Domain-warped cosmic plasma ribbon
  vec2 p = uv * (1.85 - 0.18 * u_beat);
  p *= rot(t * 0.28 + r * 1.15);
  float field = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 4; i++) {
    p = abs(p) / max(dot(p, p), 0.18) - 0.82;
    p *= rot(0.45 + t * 0.14);
    field += exp(-abs(p.y) * 5.2) * amp;
    amp *= 0.62;
  }

  // Beat-synced shockwave rings
  float ring1 = exp(-abs(r - fract(t * 0.55) * 1.35) * 26.0) * (0.45 + 0.75 * u_beat);
  float ring2 = exp(-abs(r - (0.34 + 0.06 * sin(t * 3.14159))) * 32.0) * 0.55;
  float rays = pow(0.5 + 0.5 * cos(a * 8.0 - t * 2.4 + r * 5.0), 6.0) * exp(-r * 1.9);

  // Deep obsidian void + vibrant multi-accent luminescence
  vec3 col = vec3(0.02, 0.015, 0.06);
  col += u_accent * field * 0.52;
  col += u_accent2 * pow(field, 1.45) * 0.46;
  col += u_accent3 * rays * (0.58 + 0.42 * u_beat);
  col += mix(u_accent2, vec3(1.0), 0.5) * (ring1 + ring2) * 1.15;

  // Glowing event horizon core
  float core = 0.068 / (r + 0.06);
  col += mix(u_accent2, vec3(1.0), 0.55) * core * (0.42 + 0.35 * u_beat);

  // Subtle vignette so typography stays razor-legible
  float vig = smoothstep(1.38, 0.18, r);
  col *= (0.38 + 0.62 * vig);
  col = 1.0 - exp(-col * 1.45);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function render(ctx) {
  const { lt, beat, safe, theme, styleConfig: sc, kit } = ctx;
  const u = safe.u;
  const enter = kit.spring(lt, { stiffness: 230, damping: 20, delay: 0.06 });
  const subP = kit.spring(lt, { stiffness: 210, damping: 22, delay: 0.32 });
  const headlineHtml = kit.renderMotionText({
    text: '打破模板上限\n用代码造片',
    lt,
    u,
    textMotion: { unit: 'char', stagger: 0.032, delay: 0.08, y: 28, scale: 0.88, rotate: 0, maxTotal: 0.45 },
    align: 'center',
  });

  const pillBorder = kit.alphaColor(theme.accent2, 0.72);
  const cardBg = 'rgba(8, 10, 22, 0.64)';
  return `
    <div style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(28 * u)}px;text-align:center;">
      <div style="display:inline-flex;align-items:center;gap:${Math.round(10 * u)}px;padding:${Math.round(10 * u)}px ${Math.round(22 * u)}px;border-radius:999px;background:${cardBg};border:1.5px solid ${pillBorder};backdrop-filter:blur(12px);font-family:${sc.spec.fontMono};font-size:${Math.round(20 * u)}px;font-weight:800;letter-spacing:0.14em;color:${theme.accent2};transform:scale(${(kit.lerp(0.85, 1, enter) * (1 + beat * 0.04)).toFixed(3)});opacity:${kit.clamp(enter * 1.5, 0, 1).toFixed(3)};">
        <span style="width:${Math.round(10 * u)}px;height:${Math.round(10 * u)}px;border-radius:50%;background:${theme.accent};box-shadow:0 0 14px ${theme.accent};"></span>
        <span>01 · WEBGL GLSL SHADER</span>
      </div>

      <div style="font-family:${sc.spec.fontDisplay};font-size:${Math.round(88 * u)}px;font-weight:950;line-height:1.08;letter-spacing:-0.03em;color:#FFFFFF;text-shadow:0 12px 42px rgba(0,0,0,0.72), 0 0 ${Math.round((24 + beat * 20) * u)}px ${kit.alphaColor(theme.accent, 0.55)};max-width:96%;">
        ${headlineHtml}
      </div>

      <div style="padding:${Math.round(16 * u)}px ${Math.round(28 * u)}px;border-radius:${Math.round(16 * u)}px;background:${cardBg};border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(14px);font-family:${sc.spec.fontMono};font-size:${Math.round(22 * u)}px;font-weight:700;color:rgba(248,250,252,0.92);letter-spacing:0.04em;transform:translate3d(0,${kit.lerp(24 * u, 0, subP).toFixed(1)}px,0);opacity:${kit.clamp(subP * 1.4, 0, 1).toFixed(3)};">
        type: "custom" · GLSL + Canvas 2D + DOM · u_beat=${beat.toFixed(2)}
      </div>
    </div>
  `;
}
