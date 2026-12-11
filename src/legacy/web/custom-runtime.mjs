// Pure browser/Node ESM runtime for CodePop `type: "custom"` scenes
// Supports DOM (HTML/SVG), Canvas 2D (`draw`), and WebGL GLSL (`fragmentShader`) in any combination.

import * as springMod from './spring.mjs';
import {
  escapeHtml, resolveAsset, alphaColor, renderIcon, renderSparkleStar,
  renderStyleTag, renderCardFrame, renderMotionText, renderHandCircle, renderHandUnderline,
} from './scene-kit.mjs';
import * as rhythmMod from './rhythm.mjs';
import * as cinemaLookMod from './cinema-look.mjs';
import { PHYSICS_KIT } from './physics-kit.mjs';

const {
  clamp, lerp, remap, easeOutCubic, easeInOutCubic,
  spring, popScale, floatWave, wiggle, seededRandom,
} = springMod;

const stepFps = typeof springMod.stepFps === 'function'
  ? springMod.stepFps
  : function fallbackStepFps(t, fps = 12) {
      const rate = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : 12;
      const safeT = Math.max(0, Number.isFinite(Number(t)) ? Number(t) : 0);
      return Math.floor(safeT * rate) / rate;
    };

const stepJitter = typeof springMod.stepJitter === 'function'
  ? springMod.stepJitter
  : function fallbackStepJitter(t, fps = 12, seed = 1, amp = 1) {
      const rate = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : 12;
      const frameIdx = Math.round(stepFps(t, rate) * rate);
      const mag = Math.abs(Number.isFinite(Number(amp)) ? Number(amp) : 1);
      if (mag === 0) return { dx: 0, dy: 0, rot: 0 };
      const base = typeof seed === 'string'
        ? Math.floor(seededRandom(seed) * 1e7)
        : (Number.isFinite(Number(seed)) ? Number(seed) : 1);
      return {
        dx: (seededRandom(base * 1009 + frameIdx * 137 + 17) * 2 - 1) * mag,
        dy: (seededRandom(base * 1009 + frameIdx * 137 + 53) * 2 - 1) * mag,
        rot: (seededRandom(base * 1009 + frameIdx * 137 + 97) * 2 - 1) * mag,
      };
    };

const { CINEMA_LOOK, resolveCinemaConfig, applyHalation } = cinemaLookMod;

export { CINEMA_LOOK, PHYSICS_KIT, stepFps, stepJitter };

export function createSafeBeatGrid(bpm = 120, beatOffset = 0) {
  const safeBpm = Number.isFinite(Number(bpm)) && Number(bpm) > 0 ? Number(bpm) : 120;
  const offset = Number.isFinite(Number(beatOffset)) ? Number(beatOffset) : 0;
  if (typeof rhythmMod.createBeatGrid === 'function') {
    return rhythmMod.createBeatGrid(safeBpm, offset);
  }
  const beatSec = 60 / safeBpm;
  const barSec = beatSec * 4;
  const round4 = (v) => Math.round(v * 10000) / 10000;
  return Object.freeze({
    bpm: safeBpm,
    offset,
    beatSec,
    barSec,
    bar: (n = 0) => round4(offset + Number(n || 0) * barSec),
    beat: (n = 0) => round4(offset + Number(n || 0) * beatSec),
    half: (n = 0) => round4(offset + Number(n || 0) * beatSec * 0.5),
    e8: (n = 0) => round4(offset + Number(n || 0) * beatSec * 0.5),
    snap: (sec = 0, div = 0.5) => {
      const step = beatSec * (Number(div) > 0 ? Number(div) : 0.5);
      return round4(offset + Math.round((Number(sec || 0) - offset) / step) * step);
    },
    phase: (sec = 0) => {
      const rel = (Number(sec || 0) - offset) / beatSec;
      return ((rel % 1) + 1) % 1;
    },
  });
}

export function resolveActiveCinema(metaOrCinema, scene = null) {
  if (!metaOrCinema) return null;
  const isFullMeta = typeof metaOrCinema === 'object'
    && ('cinema' in metaOrCinema || 'hudStyle' in metaOrCinema || 'title' in metaOrCinema || 'aspect' in metaOrCinema);
  const metaCinema = isFullMeta ? metaOrCinema.cinema : metaOrCinema;
  if (!metaCinema) return null;
  if (typeof metaCinema === 'object' && metaCinema.enabled === false) return null;
  if (typeof cinemaLookMod.resolveSceneCinemaConfig === 'function') {
    const metaArg = isFullMeta ? metaOrCinema : { cinema: metaCinema };
    return cinemaLookMod.resolveSceneCinemaConfig(metaArg, scene);
  }
  if (scene && typeof scene.world === 'string' && scene.world.trim()) {
    const base = typeof metaCinema === 'object' ? { ...metaCinema } : {};
    delete base.bg;
    delete base.halation;
    delete base.grain;
    delete base.vignette;
    delete base.warm;
    base.world = scene.world.trim();
    return resolveCinemaConfig(base);
  }
  return resolveCinemaConfig(metaCinema);
}

export function buildCustomSceneContext(ctx = {}, overrides = {}) {
  const scene = ctx.scene || {};
  const props = scene.props || {};
  const meta = ctx.meta && typeof ctx.meta === 'object' ? ctx.meta : {};
  const beatVal = Number.isFinite(Number(ctx.beatEnergy))
    ? clamp(Number(ctx.beatEnergy), 0, 1)
    : (Number.isFinite(Number(ctx.beat)) ? clamp(Number(ctx.beat), 0, 1) : 0);
  const bpm = Number.isFinite(Number(ctx.bpm)) && Number(ctx.bpm) > 0
    ? Number(ctx.bpm)
    : (Number.isFinite(Number(meta.bpm)) && Number(meta.bpm) > 0 ? Number(meta.bpm) : 124);
  const beatOffset = Number.isFinite(Number(meta.beatOffset)) ? Number(meta.beatOffset) : 0;
  const beatGrid = ctx.beatGrid || createSafeBeatGrid(bpm, beatOffset);
  const cinema = ctx.cinema !== undefined ? ctx.cinema : resolveActiveCinema(meta, scene);
  const videoPlate = ctx.videoPlate !== undefined
    ? ctx.videoPlate
    : (scene._videoPlateRuntime || scene.videoPlate || null);
  return {
    ...ctx,
    props,
    meta,
    bpm,
    beat: beatVal,
    beatEnergy: beatVal,
    beatGrid,
    cinema,
    videoPlate,
    kit: CUSTOM_KIT,
    look: CINEMA_LOOK,
    sim: PHYSICS_KIT,
    ...overrides,
  };
}

export function hexToRgb01(color, fallback = [1, 1, 1]) {
  if (typeof color !== 'string') return fallback;
  const s = color.trim();
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      const n = parseInt(hex, 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
  }
  const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  return fallback;
}

export const CUSTOM_KIT = Object.freeze({
  clamp, lerp, remap, easeOutCubic, easeInOutCubic,
  spring, popScale, floatWave, wiggle, seededRandom,
  stepFps, stepJitter,
  escapeHtml, resolveAsset, alphaColor,
  renderIcon, renderSparkleStar, renderStyleTag, renderCardFrame,
  renderMotionText, renderHandCircle, renderHandUnderline,
  hexToRgb01,
});

export function normalizeCustomModuleExports(mod) {
  if (!mod) return {};
  if (typeof mod === 'function') return { render: mod };
  if (typeof mod.default === 'function') {
    return {
      render: mod.render || mod.default,
      drawUnder: mod.drawUnder,
      draw: mod.draw,
      fragmentShader: mod.fragmentShader,
      shader: mod.shader,
      uniforms: mod.uniforms,
    };
  }
  const def = mod.default && typeof mod.default === 'object' ? mod.default : {};
  return {
    render: mod.render || def.render,
    drawUnder: mod.drawUnder || def.drawUnder,
    draw: mod.draw || def.draw,
    fragmentShader: mod.fragmentShader ?? def.fragmentShader,
    shader: mod.shader || def.shader,
    uniforms: mod.uniforms || def.uniforms,
  };
}

export function resolveModuleUrl(rawPath, assetBaseUrl = '/assets/', cacheBust = '') {
  const clean = String(rawPath || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  const base = String(assetBaseUrl || '/assets/').replace(/\/+$/, '');
  const qs = cacheBust ? `?v=${encodeURIComponent(String(cacheBust))}` : '';
  return `${base}/${clean}${qs}`;
}

export async function preloadCustomModules(plan, assetBaseUrl = '/assets/', cacheBust = '') {
  const registry = new Map();
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const modPaths = [...new Set(
    scenes
      .filter((s) => s?.type === 'custom' && typeof s?.props?.module === 'string' && s.props.module.trim())
      .map((s) => s.props.module.trim()),
  )];

  await Promise.all(modPaths.map(async (rawPath) => {
    const url = resolveModuleUrl(rawPath, assetBaseUrl, cacheBust);
    try {
      const imported = await import(url);
      registry.set(rawPath, { ok: true, exports: normalizeCustomModuleExports(imported), url });
    } catch (err) {
      registry.set(rawPath, { ok: false, error: err instanceof Error ? err.message : String(err), url });
    }
  }));
  return registry;
}

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'Shader compile error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

export function createWebGlController(canvas) {
  const gl = canvas.getContext('webgl', {
    alpha: true, antialias: true, depth: false, stencil: false, preserveDrawingBuffer: true, premultipliedAlpha: true,
  });
  if (!gl) return null;

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const programs = new Map();

  function getProgram(fragSource) {
    if (programs.has(fragSource)) return programs.get(fragSource);
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSource);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'Program link error';
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    const entry = { prog, posLoc: gl.getAttribLocation(prog, 'a_pos'), uniforms: new Map() };
    programs.set(fragSource, entry);
    return entry;
  }

  function bindUniform(entry, name, val) {
    let loc = entry.uniforms.get(name);
    if (loc === undefined) {
      loc = gl.getUniformLocation(entry.prog, name);
      entry.uniforms.set(name, loc);
    }
    if (loc === null) return;
    if (typeof val === 'number' && Number.isFinite(val)) {
      gl.uniform1f(loc, val);
    } else if (Array.isArray(val)) {
      if (val.length === 2) gl.uniform2f(loc, val[0], val[1]);
      else if (val.length === 3) gl.uniform3f(loc, val[0], val[1], val[2]);
      else if (val.length === 4) gl.uniform4f(loc, val[0], val[1], val[2], val[3]);
    }
  }

  return {
    render(fragSource, w, h, uniformMap) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const entry = getProgram(fragSource);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(entry.prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      if (entry.posLoc >= 0) {
        gl.enableVertexAttribArray(entry.posLoc);
        gl.vertexAttribPointer(entry.posLoc, 2, gl.FLOAT, false, 0, 0);
      }
      for (const [k, v] of Object.entries(uniformMap)) bindUniform(entry, k, v);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
  };
}

function errorBannerHtml(title, detail, u = 1) {
  return `<div style="position:absolute;inset:${Math.round(24 * u)}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(10 * u)}px;padding:${Math.round(24 * u)}px;background:rgba(15,10,24,0.92);border:2px solid #FF4D6D;border-radius:${Math.round(14 * u)}px;color:#F8FAFC;font-family:ui-monospace,Consolas,monospace;z-index:9;"><div style="font-size:${Math.round(22 * u)}px;font-weight:800;color:#FF4D6D;">${escapeHtml(title)}</div><pre style="white-space:pre-wrap;font-size:${Math.round(16 * u)}px;line-height:1.45;color:rgba(248,250,252,0.85);overflow:hidden;">${escapeHtml(detail)}</pre></div>`;
}

export function createCustomSceneHost({ hostEl, glCanvas, canvas2d, domEl }) {
  let glCtrl = null;
  let glChecked = false;
  const ctx2d = canvas2d.getContext('2d');
  let glowCanvas = null;
  let glowCtx = null;

  return {
    hide() {
      hostEl.style.display = 'none';
      glCanvas.style.display = 'none';
      canvas2d.style.display = 'none';
      domEl.style.display = 'none';
      domEl.innerHTML = '';
    },
    render(ctx, moduleRegistry) {
      const { scene, safe, theme, lt, duration, progress, timeSec, width: stageW, height: stageH } = ctx;
      const props = scene.props || {};
      const fullBleed = props.fullBleed === true;
      const left = fullBleed ? 0 : safe.left;
      const top = fullBleed ? 0 : safe.top;
      const w = Math.max(1, Math.round(fullBleed ? stageW : safe.width));
      const h = Math.max(1, Math.round(fullBleed ? stageH : safe.height));

      hostEl.style.display = 'block';
      hostEl.style.left = `${left}px`;
      hostEl.style.top = `${top}px`;
      hostEl.style.width = `${w}px`;
      hostEl.style.height = `${h}px`;

      const customCtx = buildCustomSceneContext(ctx, {
        props,
        width: w,
        height: h,
        stageWidth: stageW,
        stageHeight: stageH,
      });
      const cinemaCfg = customCtx.cinema;

      let modExports = {};
      let modError = '';
      if (typeof props.module === 'string' && props.module.trim()) {
        const entry = moduleRegistry?.get(props.module.trim());
        if (!entry) modError = `Custom module not preloaded: ${props.module}`;
        else if (!entry.ok) modError = `Failed to load ${props.module}: ${entry.error}`;
        else modExports = entry.exports || {};
      }

      if (modError) {
        glCanvas.style.display = 'none';
        canvas2d.style.display = 'none';
        domEl.style.display = 'block';
        domEl.innerHTML = errorBannerHtml('Custom Scene Module Error', modError, safe.u);
        return;
      }

      let runtimeError = '';

      // 1) WebGL Fragment Shader layer
      let fragSrc = '';
      if (typeof props.fragmentShader === 'string' && props.fragmentShader.trim()) {
        fragSrc = props.fragmentShader;
      } else if (typeof modExports.shader === 'function') {
        try { fragSrc = String(modExports.shader(customCtx) || ''); } catch (e) { runtimeError = e.message; }
      } else if (typeof modExports.fragmentShader === 'string') {
        fragSrc = modExports.fragmentShader;
      }

      if (fragSrc && !runtimeError) {
        glCanvas.style.display = 'block';
        if (!glChecked) {
          glChecked = true;
          glCtrl = createWebGlController(glCanvas);
        }
        if (!glCtrl) {
          runtimeError = 'WebGL context unavailable in this browser environment';
        } else {
          try {
            let extraUniforms = props.uniforms && typeof props.uniforms === 'object' ? { ...props.uniforms } : {};
            if (typeof modExports.uniforms === 'function') {
              const computed = modExports.uniforms(customCtx);
              if (computed && typeof computed === 'object') extraUniforms = { ...extraUniforms, ...computed };
            }
            glCtrl.render(fragSrc, w, h, {
              u_time: lt,
              u_globalTime: timeSec,
              u_duration: duration,
              u_progress: progress,
              u_beat: customCtx.beat,
              u_beatEnergy: customCtx.beatEnergy,
              u_bpm: customCtx.bpm,
              u_resolution: [w, h],
              u_accent: hexToRgb01(theme.accent, [1, 0.3, 0.6]),
              u_accent2: hexToRgb01(theme.accent2, [0.2, 0.9, 0.8]),
              u_accent3: hexToRgb01(theme.accent3, [1, 0.85, 0.25]),
              u_bg: hexToRgb01(theme.bg, [0.05, 0.05, 0.1]),
              ...extraUniforms,
            });
          } catch (e) {
            runtimeError = `WebGL Shader Error: ${e instanceof Error ? e.message : String(e)}`;
          }
        }
      } else {
        glCanvas.style.display = 'none';
      }

      // 2) Canvas 2D layer (supports dual-layer drawUnder + draw with optional cinema halation)
      const hasDrawUnder = typeof modExports.drawUnder === 'function';
      const hasDraw = typeof modExports.draw === 'function';
      if ((hasDrawUnder || hasDraw) && !runtimeError) {
        canvas2d.style.display = 'block';
        if (canvas2d.width !== w || canvas2d.height !== h) {
          canvas2d.width = w;
          canvas2d.height = h;
        }
        ctx2d.setTransform(1, 0, 0, 1, 0, 0);
        ctx2d.clearRect(0, 0, w, h);
        const doHalation = Boolean(cinemaCfg && cinemaCfg.halation > 0);
        try {
          if (hasDrawUnder && hasDraw && doHalation) {
            ctx2d.save();
            modExports.drawUnder(ctx2d, customCtx);
            ctx2d.restore();

            if (!glowCanvas && typeof document !== 'undefined') {
              glowCanvas = document.createElement('canvas');
              glowCtx = glowCanvas.getContext('2d');
            }
            if (glowCanvas && glowCtx) {
              if (glowCanvas.width !== w || glowCanvas.height !== h) {
                glowCanvas.width = w;
                glowCanvas.height = h;
              }
              glowCtx.setTransform(1, 0, 0, 1, 0, 0);
              glowCtx.clearRect(0, 0, w, h);
              glowCtx.save();
              modExports.draw(glowCtx, customCtx);
              glowCtx.restore();

              ctx2d.save();
              ctx2d.drawImage(glowCanvas, 0, 0);
              ctx2d.restore();

              applyHalation(ctx2d, glowCanvas, {
                near: cinemaCfg.halation,
                far: cinemaCfg.halation * (cinemaCfg.world.halationFarRatio ?? 0.64),
                threshold: cinemaCfg.world.halationThreshold,
                width: w,
                height: h,
              });
            } else {
              ctx2d.save();
              modExports.draw(ctx2d, customCtx);
              ctx2d.restore();
            }
          } else {
            ctx2d.save();
            if (hasDrawUnder) modExports.drawUnder(ctx2d, customCtx);
            if (hasDraw) modExports.draw(ctx2d, customCtx);
            ctx2d.restore();
            if (doHalation && hasDraw && !hasDrawUnder) {
              applyHalation(ctx2d, canvas2d, {
                near: cinemaCfg.halation,
                far: cinemaCfg.halation * (cinemaCfg.world.halationFarRatio ?? 0.64),
                threshold: cinemaCfg.world.halationThreshold,
                width: w,
                height: h,
              });
            }
          }
        } catch (e) {
          runtimeError = `Canvas draw() Error: ${e instanceof Error ? e.message : String(e)}`;
        }
      } else {
        canvas2d.style.display = 'none';
      }

      // 3) DOM / HTML+SVG overlay layer
      if (runtimeError) {
        domEl.style.display = 'block';
        domEl.innerHTML = errorBannerHtml('Custom Scene Runtime Error', runtimeError, safe.u);
        return;
      }

      let domHtml = '';
      if (typeof modExports.render === 'function') {
        try {
          domHtml = String(modExports.render(customCtx) || '');
        } catch (e) {
          domEl.style.display = 'block';
          domEl.innerHTML = errorBannerHtml('Custom render() Error', e instanceof Error ? e.message : String(e), safe.u);
          return;
        }
      } else if (typeof props.html === 'string' && props.html.trim()) {
        domHtml = props.html;
      }

      if (domHtml) {
        domEl.style.display = 'block';
        domEl.innerHTML = domHtml;
      } else {
        domEl.style.display = 'none';
        domEl.innerHTML = '';
      }
    },
  };
}
