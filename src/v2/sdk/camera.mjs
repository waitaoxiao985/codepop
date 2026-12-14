// CodePop v2 neutral SDK — logarithmic zoom camera with 1/s focus weighting.
// Zooming across orders of magnitude stays optically linear with zero center drift.

import { clamp, lerp, progress, smoothstep } from './motion.mjs';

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

function normalizeCameraPose(pose, fallback = { x: 0, y: 0, zoom: 1, rotation: 0 }) {
  const p = pose && typeof pose === 'object' ? pose : {};
  const rawZoom = p.zoom ?? p.s ?? p.scale;
  const zoom = Math.max(1e-9, Number.isFinite(Number(rawZoom)) && Number(rawZoom) > 0 ? Number(rawZoom) : fallback.zoom);
  const x = p.x !== undefined && Number.isFinite(Number(p.x)) ? Number(p.x) : fallback.x;
  const y = p.y !== undefined && Number.isFinite(Number(p.y)) ? Number(p.y) : fallback.y;
  const rotation = p.rotation !== undefined && Number.isFinite(Number(p.rotation)) ? Number(p.rotation) : fallback.rotation;
  return { x, y, zoom, rotation };
}

function makeCameraState(pose, segmentIndex, segProgress) {
  return {
    x: pose.x,
    y: pose.y,
    zoom: pose.zoom,
    s: pose.zoom,
    scale: pose.zoom,
    rotation: pose.rotation,
    segmentIndex,
    progress: segProgress,
  };
}

/**
 * Multi-segment logarithmic camera track.
 * Accepts either:
 * - range segments: `[{ start, end, from: { x, y, zoom }, to: { x, y, zoom }, ease? }]`
 * - keyframe list:  `[{ t, x, y, zoom, ease? }, ...]`
 *
 * Returns a pure evaluator `(t) => ({ x, y, zoom, s, scale, rotation, segmentIndex, progress })`
 * using exponential log-zoom interpolation and `1/s` focus weighting across every segment.
 */
export function createCameraTrack(specs, opts = {}) {
  const list = Array.isArray(specs) ? specs : [];
  const defaultEase = typeof opts.ease === 'function' ? opts.ease : smoothstep;

  if (list.length === 0) {
    return () => makeCameraState({ x: 0, y: 0, zoom: 1, rotation: 0 }, -1, 0);
  }

  const isRangeSpec = list.some(
    (item) => item && typeof item === 'object' && ('from' in item || 'to' in item || ('start' in item && 'end' in item)),
  );

  const segments = [];
  if (isRangeSpec) {
    const sorted = list
      .map((item, idx) => ({ item: item && typeof item === 'object' ? item : {}, idx, start: Number(item?.start) || 0 }))
      .sort((a, b) => (a.start !== b.start ? a.start - b.start : a.idx - b.idx));
    let prevPose = { x: 0, y: 0, zoom: 1, rotation: 0 };
    for (const { item, start } of sorted) {
      const end = item.end !== undefined && Number.isFinite(Number(item.end)) ? Number(item.end) : start;
      const from = normalizeCameraPose(item.from, prevPose);
      const to = normalizeCameraPose(item.to, from);
      const ease = typeof item.ease === 'function' ? item.ease : defaultEase;
      segments.push({ start, end, from, to, ease });
      prevPose = to;
    }
  } else {
    const sorted = list
      .map((item, idx) => ({ item: item && typeof item === 'object' ? item : {}, idx, t: Number(item?.t) || 0 }))
      .sort((a, b) => (a.t !== b.t ? a.t - b.t : a.idx - b.idx));
    const poses = [];
    let prevPose = { x: 0, y: 0, zoom: 1, rotation: 0 };
    for (const { item, t } of sorted) {
      const pose = normalizeCameraPose(item, prevPose);
      poses.push({ t, pose, ease: typeof item.ease === 'function' ? item.ease : null });
      prevPose = pose;
    }
    if (poses.length === 1) {
      const only = poses[0].pose;
      return () => makeCameraState(only, 0, 1);
    }
    for (let i = 0; i < poses.length - 1; i += 1) {
      segments.push({
        start: poses[i].t,
        end: poses[i + 1].t,
        from: poses[i].pose,
        to: poses[i + 1].pose,
        ease: poses[i + 1].ease || poses[i].ease || defaultEase,
      });
    }
  }

  return (t) => {
    const time = Number(t) || 0;
    if (time <= segments[0].start) return makeCameraState(segments[0].from, 0, 0);
    const lastIdx = segments.length - 1;
    if (time >= segments[lastIdx].end) return makeCameraState(segments[lastIdx].to, lastIdx, 1);

    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      if (time < seg.start) {
        // Gap between previous segment's end and this segment's start: hold previous end pose.
        const prevSeg = segments[i - 1];
        return makeCameraState(prevSeg.to, i - 1, 1);
      }
      if (time <= seg.end) {
        const u = progress(time, seg.start, seg.end);
        const k = seg.ease(u);
        const lnS0 = Math.log(seg.from.zoom);
        const lnS1 = Math.log(seg.to.zoom);
        const zoom = Math.exp(lerp(lnS0, lnS1, k));
        const inv0 = 1 / seg.from.zoom;
        const inv1 = 1 / seg.to.zoom;
        const invSpan = inv1 - inv0;
        const focusWeight = Math.abs(invSpan) > 1e-12 ? ((1 / zoom) - inv0) / invSpan : k;
        const x = lerp(seg.from.x, seg.to.x, focusWeight);
        const y = lerp(seg.from.y, seg.to.y, focusWeight);
        const rotation = lerp(seg.from.rotation, seg.to.rotation, k);
        return makeCameraState({ x, y, zoom, rotation }, i, u);
      }
    }
    return makeCameraState(segments[lastIdx].to, lastIdx, 1);
  };
}

/**
 * Apply camera state `{ x, y, zoom|s|scale, rotation? }` onto a Canvas 2D context so
 * world point `(cam.x, cam.y)` projects to viewport center `(width / 2, height / 2)`
 * at magnification `zoom`.
 */
export function applyCamera(ctx, cam, width = 1920, height = 1080) {
  if (!ctx || !cam) return;
  const W = Math.max(1, Number(width ?? cam.width) || 1920);
  const H = Math.max(1, Number(height ?? cam.height) || 1080);
  const s = Math.max(1e-9, Number(cam.zoom ?? cam.s ?? cam.scale) || 1);
  const cx = Number(cam.x) || 0;
  const cy = Number(cam.y) || 0;
  const rot = Number(cam.rotation) || 0;
  ctx.translate(W * 0.5, H * 0.5);
  if (rot !== 0) ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
}

function fmtNum(n) {
  const rounded = Math.round(n * 1e6) / 1e6;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Convert a camera state `{ x, y, zoom|s|scale, rotation? }` into a CSS `transform`
 * string mathematically equivalent to Canvas `applyCamera` / `createLogCamera.project`:
 *   `sx = width / 2 + (lx - cam.x) * s`, `sy = height / 2 + (ly - cam.y) * s`.
 *
 * Convention: apply on a DOM container with `transform-origin: 0 0` (`transformOrigin = '0 0'`).
 */
export function toCssTransform(cam, width, height) {
  const c = cam && typeof cam === 'object' ? cam : {};
  const W = Math.max(1, Number(width ?? c.width) || 1920);
  const H = Math.max(1, Number(height ?? c.height) || 1080);
  const s = Math.max(1e-9, Number(c.zoom ?? c.s ?? c.scale) || 1);
  const cx = Number(c.x) || 0;
  const cy = Number(c.y) || 0;
  const rot = Number(c.rotation) || 0;
  if (rot !== 0) {
    return `translate3d(${fmtNum(W * 0.5)}px, ${fmtNum(H * 0.5)}px, 0) rotate(${fmtNum(rot)}rad) scale(${fmtNum(s)}) translate3d(${fmtNum(-cx)}px, ${fmtNum(-cy)}px, 0)`;
  }
  const tx = W * 0.5 - cx * s;
  const ty = H * 0.5 - cy * s;
  return `translate3d(${fmtNum(tx)}px, ${fmtNum(ty)}px, 0) scale(${fmtNum(s)})`;
}
