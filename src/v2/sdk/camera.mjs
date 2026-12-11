// CodePop v2 neutral SDK — logarithmic zoom camera with 1/s focus weighting.
// Zooming across orders of magnitude stays optically linear with zero center drift.

import { clamp, lerp } from './motion.mjs';

/**
 * Cross-magnitude logarithmic zoom camera.
 * `s = exp(lerp(ln(s0), ln(s1), k))`; focus pans weighted by 1/s so the subject
 * stays put while the scale changes. Pure function of the normalized progress k.
 */
export function createLogCamera({
  s0 = 1, s1 = 10, x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 1920, height = 1080,
} = {}) {
  const scale0 = Math.max(1e-9, Number.isFinite(Number(s0)) && Number(s0) > 0 ? Number(s0) : 1);
  const scale1 = Math.max(1e-9, Number.isFinite(Number(s1)) && Number(s1) > 0 ? Number(s1) : scale0);
  const startX = Number.isFinite(Number(x0)) ? Number(x0) : 0;
  const startY = Number.isFinite(Number(y0)) ? Number(y0) : 0;
  const endX = Number.isFinite(Number(x1)) ? Number(x1) : startX;
  const endY = Number.isFinite(Number(y1)) ? Number(y1) : startY;
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const lnS0 = Math.log(scale0);
  const lnS1 = Math.log(scale1);
  const inv0 = 1 / scale0;
  const inv1 = 1 / scale1;
  const invSpan = inv1 - inv0;

  const evalState = (k) => {
    const u = clamp(Number(k) || 0, 0, 1);
    const s = Math.exp(lerp(lnS0, lnS1, u));
    const focusWeight = Math.abs(invSpan) > 1e-12 ? ((1 / s) - inv0) / invSpan : u;
    const x = lerp(startX, endX, focusWeight);
    const y = lerp(startY, endY, focusWeight);
    return { k: u, s, scale: s, x, y, width: W, height: H };
  };

  const resolveState = (state) => (typeof state === 'number' ? evalState(state) : (state && Number.isFinite(state.s) ? state : evalState(0)));

  const project = (lx, ly, state) => {
    const st = resolveState(state);
    return {
      x: st.width * 0.5 + (Number(lx) - st.x) * st.s,
      y: st.height * 0.5 + (Number(ly) - st.y) * st.s,
    };
  };

  const screenScale = (state) => resolveState(state).s;

  return Object.freeze({ eval: evalState, project, screenScale });
}
