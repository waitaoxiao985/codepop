// CodePop v2 — objective technical gate for a Code-First film.
// Reports only measurable defects (JS errors, console errors, NaN/Infinity styles,
// CSS/WAAPI-driven animation, blank/flat frames, clipped/overlapping/overflowing text,
// broken media/fonts/WebGL, objective audio defects, optional non-determinism).
// Zero taste, zero scoring, zero subjective "should".

import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { CdpBrowser, findBrowserExecutable } from '../browser.mjs';
import { loadFilmModule } from './film-loader.mjs';
import { startV2StaticServer, initV2Page } from './render.mjs';
import { buildAudioTimeline } from './audio-timeline.mjs';
import { resolveSafeZone } from './sdk/layout.mjs';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const round = (v, n = 2) => Math.round(Number(v) * 10 ** n) / 10 ** n;
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export const MAX_CHECK_SAMPLES = 600;

// Browser compositing is not byte-stable across seek histories for DOM films:
// Chrome repaints dirty tiles with slightly different rasterization (observed
// ±6 channel levels on a small fraction of pixels). Pure-canvas films are
// compared byte-for-byte; DOM films may differ only within this tight budget.
export const DET_TOLERANCE = { maxChannelDelta: 8, maxDiffRatio: 0.0002 };

/** True when two screenshots are identical within the compositor-noise budget. */
export function pngsVisuallyEqual(a, b, {
  maxChannelDelta = DET_TOLERANCE.maxChannelDelta,
  maxDiffRatio = DET_TOLERANCE.maxDiffRatio,
} = {}) {
  let A;
  let B;
  try {
    A = decodePng(a);
    B = decodePng(b);
  } catch {
    return false;
  }
  if (A.width !== B.width || A.height !== B.height) return false;
  const total = A.width * A.height;
  if (A.data.length !== total * A.channels || B.data.length !== total * B.channels) return false;
  const allowed = Math.max(64, Math.floor(total * maxDiffRatio));
  let differing = 0;

  if (A.channels === B.channels) {
    const ch = A.channels;
    for (let i = 0; i < A.data.length; i += ch) {
      let d = 0;
      for (let c = 0; c < ch; c++) {
        const delta = Math.abs(A.data[i + c] - B.data[i + c]);
        if (delta > d) d = delta;
      }
      if (d > maxChannelDelta) return false;
      if (d > 0) {
        differing++;
        if (differing > allowed) return false;
      }
    }
    return true;
  }

  // Cross-channel fallback (e.g. 3-channel RGB vs 4-channel RGBA): normalize to RGBA.
  for (let px = 0; px < total; px++) {
    const iA = px * A.channels;
    const iB = px * B.channels;
    const rA = A.data[iA];
    const gA = A.channels >= 3 ? A.data[iA + 1] : rA;
    const bA = A.channels >= 3 ? A.data[iA + 2] : rA;
    const aA = A.channels === 4 ? A.data[iA + 3] : (A.channels === 2 ? A.data[iA + 1] : 255);
    const rB = B.data[iB];
    const gB = B.channels >= 3 ? B.data[iB + 1] : rB;
    const bB = B.channels >= 3 ? B.data[iB + 2] : rB;
    const aB = B.channels === 4 ? B.data[iB + 3] : (B.channels === 2 ? B.data[iB + 1] : 255);
    const d = Math.max(
      Math.abs(rA - rB),
      Math.abs(gA - gB),
      Math.abs(bA - bB),
      Math.abs(aA - aB),
    );
    if (d > maxChannelDelta) return false;
    if (d > 0) {
      differing++;
      if (differing > allowed) return false;
    }
  }
  return true;
}

/** Decode a non-interlaced 8-bit PNG (grayscale/RGB/GA/RGBA) without dependencies. */
export function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Not a PNG buffer');
  }
  let off = 8;
  let ihdr = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!ihdr) throw new Error('PNG missing IHDR');
  const { width, height, bitDepth, colorType, interlace } = ihdr;
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Unsupported PNG (bitDepth=${bitDepth}, interlace=${interlace})`);
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`Unsupported PNG colorType=${colorType}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const line = raw.subarray(p, p + stride);
    p += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev[x];
      const cc = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const pa = Math.abs(b - cc);
        const pb = Math.abs(a - cc);
        const pc = Math.abs(a + b - 2 * cc);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : cc)) & 255;
      } else if (filter !== 0) {
        throw new Error(`Bad PNG filter ${filter}`);
      }
      cur[x] = v;
    }
    prev = cur;
  }
  return { width, height, channels, data: out };
}

/** Pixel statistics for one captured frame (sampled grid; deterministic). */
export function analyzeFramePng(buf, { samples = 48, blackLuma = 2.5, solidTolerance = 1.5 } = {}) {
  const { width, height, channels, data } = decodePng(buf);
  const stepX = Math.max(1, Math.floor(width / samples));
  const stepY = Math.max(1, Math.floor(height / samples));
  let sum = 0;
  let n = 0;
  let min = 255;
  let max = 0;
  const buckets = new Set();
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * channels;
      const r = data[i];
      const g = channels >= 3 ? data[i + 1] : r;
      const b = channels >= 3 ? data[i + 2] : r;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += luma;
      n++;
      if (luma < min) min = luma;
      if (luma > max) max = luma;
      buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
    }
  }
  const avgLuma = n ? sum / n : 0;
  return {
    width, height,
    avgLuma: round(avgLuma),
    minLuma: round(min),
    maxLuma: round(max),
    colorBuckets: buckets.size,
    black: avgLuma <= blackLuma && max <= blackLuma + 4,
    flat: max - min <= solidTolerance,
  };
}

/** Deterministic sample times across a film (first frame included, last frame safe). */
export function resolveCheckTimestamps(duration, samples = 12, fps = 30) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) return [0];
  const n = Math.max(1, Math.min(MAX_CHECK_SAMPLES, Math.round(Number(samples) || 12)));
  const step = 1 / Math.max(1, Number(fps) || 30);
  const last = Math.max(0, dur - step);
  if (n === 1) return [0];
  return Array.from({ length: n }, (_, i) => round((i / (n - 1)) * last, 3));
}

/** Merge base samples with explicit times and cue boundaries (deduped, clamped). */
export function mergeCheckTimestamps(duration, fps, base, extraTimes = [], cues = []) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) return [0];
  const step = 1 / Math.max(1, Number(fps) || 30);
  const last = Math.max(0, dur - step);
  const all = [...(Array.isArray(base) ? base : [])];
  for (const t of Array.isArray(extraTimes) ? extraTimes : []) {
    if (Number.isFinite(Number(t))) all.push(Number(t));
  }
  for (const cue of Array.isArray(cues) ? cues : []) {
    // Scene/subtitle boundaries are where flashes and layout jumps hide;
    // sample just before and just after each cue edge.
    for (const edge of [cue?.start, cue?.end]) {
      if (!Number.isFinite(Number(edge))) continue;
      all.push(Number(edge) - step, Number(edge), Number(edge) + step);
    }
  }
  const seen = new Set();
  const out = [];
  for (const t of all) {
    const clamped = round(Math.max(0, Math.min(last, Number(t) || 0)), 3);
    if (seen.has(clamped)) continue;
    seen.add(clamped);
    out.push(clamped);
  }
  out.sort((a, b) => a - b);
  return out.slice(0, MAX_CHECK_SAMPLES);
}

function normalizeDedupeKey(code, message) {
  let norm = String(message || '')
    .replace(/\b(?:at|of)\s+t=-?\d+(?:\.\d+)?s\b/gi, 'at t=*')
    .replace(/\bt=-?\d+(?:\.\d+)?s\b/gi, 't=*');
  if (code === 'BLANK_FRAME') {
    norm = norm.replace(/\(avg luma [^)]+\)/i, '(avg luma *)');
  }
  return `${code}|${norm}`;
}

/** Collapse repeated per-sample findings into one issue with a timestamp list. */
export function dedupeCheckIssues(rawIssues) {
  const map = new Map();
  for (const issue of rawIssues) {
    const key = normalizeDedupeKey(issue.code, issue.message);
    const hit = map.get(key);
    if (!hit) {
      map.set(key, { ...issue, times: [issue.t], count: 1 });
    } else {
      hit.count += 1;
      if (!hit.times.includes(issue.t)) {
        hit.times.push(issue.t);
        hit.times.sort((a, b) => a - b);
        hit.t = hit.times[0];
      }
    }
  }
  return [...map.values()].sort((a, b) => (a.t - b.t) || a.code.localeCompare(b.code));
}

const firstLine = (e) => String((e && (e.message || e.stack)) || e || 'unknown error').split('\n')[0];

const PROBE_CODE_MAP = Object.freeze({
  WEB_ANIMATION: 'CSS_ANIMATION',
  WEBGL_CONTEXT_LOST: 'WEBGL_ERROR',
});

const PROBE_DEFAULT_SEVERITY = Object.freeze({
  BROKEN_IMAGE: 'error',
  WEBGL_ERROR: 'error',
  NAN_STYLE: 'warn',
  CSS_ANIMATION: 'warn',
  TEXT_CLIPPED: 'warn',
  TEXT_OVERFLOW: 'warn',
  TEXT_OVERLAP: 'warn',
  TEXT_OUTSIDE_SAFEZONE: 'warn',
  FONT_LOAD_ERROR: 'warn',
});

const PROBE_DEFAULT_FIX = Object.freeze({
  NAN_STYLE: 'A computed value is NaN/Infinity; clamp or guard the math that feeds this attribute.',
  CSS_ANIMATION: 'Remove @keyframes/transition/animation/Element.animate(); drive every visual change from render(timeSec).',
  TEXT_CLIPPED: 'Give the text more room, reduce its size, or wrap it; clipped glyphs are an objective defect.',
  TEXT_OVERFLOW: 'Keep text inside the frame or the safe zone; non-text bleed is allowed, text bleed is not.',
  TEXT_OVERLAP: 'Increase vertical/horizontal separation or stagger timing so visible text blocks do not collide.',
  TEXT_OUTSIDE_SAFEZONE: 'Keep text inside the active platform safe-zone bounds so platform UI does not cover it.',
  BROKEN_IMAGE: 'Ensure the local image asset exists under the film directory or assets/.',
  FONT_LOAD_ERROR: 'Serve local font files from the film directory and avoid external URLs.',
  WEBGL_ERROR: 'Check WebGL context creation, shader compilation, and release GPU resources cleanly in unmount().',
});

function normalizeProbeIssue(it, t) {
  const rawCode = String(it?.code || 'CHECK_PROBE_FAILED');
  const code = PROBE_CODE_MAP[rawCode] || rawCode;
  const severity = it?.severity || PROBE_DEFAULT_SEVERITY[code] || 'warn';
  const message = String(it?.message || rawCode);
  const fix = it?.fix || PROBE_DEFAULT_FIX[code] || 'Adjust the film so the element fits and renders deterministically.';
  return { code, severity, t, message, fix };
}

/** Pure-JS objective audio gate inspecting resolved audio samples, stats, and warnings. */
export function checkAudioTimelineIssues(audio, { declaredTrackCount = 0 } = {}) {
  if (!audio) return [];
  const issues = [];
  const samples = audio.samples;
  const stats = audio.stats || {};
  const warnings = Array.isArray(audio.warnings) ? audio.warnings : [];
  const channels = Math.max(1, Number(audio.channels) || 2);
  const sampleRate = Math.max(1, Number(audio.sampleRate) || 44100);

  let nonFiniteCount = 0;
  let firstNonFiniteIdx = -1;
  let samplePeak = 0;
  const hasBuffer = Boolean(samples && typeof samples.length === 'number' && samples.length > 0);
  if (hasBuffer) {
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      if (!Number.isFinite(v)) {
        if (firstNonFiniteIdx < 0) firstNonFiniteIdx = i;
        nonFiniteCount++;
      } else {
        const a = Math.abs(v);
        if (a > samplePeak) samplePeak = a;
      }
    }
  }

  // 1) AUDIO_NAN (error): any non-finite PCM sample.
  if (nonFiniteCount > 0) {
    const t = round(Math.floor(firstNonFiniteIdx / channels) / sampleRate, 3);
    issues.push({
      code: 'AUDIO_NAN',
      severity: 'error',
      t,
      message: `Audio PCM buffer contains ${nonFiniteCount} non-finite (NaN/Infinity) sample(s)`,
      fix: 'Check audio track gains, master settings, and source files so no NaN/Infinity enters the PCM mix.',
    });
  }

  // 2) AUDIO_CLIPPING (warn): heavy pre-limiter clipping.
  const preLimiterPeak = Number(stats.preLimiterPeak ?? audio.preLimiterPeak ?? 0);
  const clippedSamples = Number(stats.clippedSamples ?? 0);
  if ((Number.isFinite(preLimiterPeak) && preLimiterPeak > 1.05) || clippedSamples > 0) {
    issues.push({
      code: 'AUDIO_CLIPPING',
      severity: 'warn',
      t: 0,
      message: `Audio mix clips before limiter (pre-limiter peak ${round(preLimiterPeak, 3)}, ${clippedSamples} clipped sample(s))`,
      fix: 'Lower overlapping track gains or adjust audio.master ceiling/targetLufs to prevent clipping.',
    });
  }

  // 3) AUDIO_SILENT_DEGRADED (warn): TTS track failed and degraded to silence.
  for (const w of warnings) {
    if (w && w.code === 'AUDIO_SILENT_DEGRADED') {
      const idx = w.trackIndex != null ? `#${w.trackIndex}` : '';
      const reason = w.reason || 'TTS unavailable';
      issues.push({
        code: 'AUDIO_SILENT_DEGRADED',
        severity: 'warn',
        t: 0,
        message: `Voiceover track ${idx} degraded to silence (${reason})`.replace(/\s+/g, ' ').trim(),
        fix: 'Install/verify edge-tts or provide a pre-recorded local voiceover src file.',
      });
    }
  }

  // 4 & 5) AUDIO_ALL_SILENT / AUDIO_UNDER_LEVEL (warn).
  const trackCount = Math.max(
    Number(declaredTrackCount) || 0,
    Number(audio.trackCount) || 0,
    Array.isArray(audio.tracks) ? audio.tracks.length : 0,
  );
  const hasDeclaredAudio = trackCount > 0 || Boolean(audio.hasAudio);
  if (hasDeclaredAudio && nonFiniteCount === 0) {
    const peakDbfs = hasBuffer
      ? (samplePeak > 0 ? 20 * Math.log10(samplePeak) : -Infinity)
      : (stats.peakDbfs !== undefined ? Number(stats.peakDbfs) : Number(audio.peakDb ?? -Infinity));
    if (!Number.isFinite(peakDbfs) || peakDbfs <= -80) {
      const peakStr = Number.isFinite(peakDbfs) ? `${round(peakDbfs, 1)} dBFS` : '-Inf dBFS';
      issues.push({
        code: 'AUDIO_ALL_SILENT',
        severity: 'warn',
        t: 0,
        message: `Film declares ${trackCount || 1} audio track(s) but rendered PCM is silent (peak ${peakStr})`,
        fix: 'Verify track gain > 0, valid audio sources/SFX names, and silenceWindows do not mute the entire film.',
      });
    } else if (peakDbfs < -24 && peakDbfs > -80) {
      issues.push({
        code: 'AUDIO_UNDER_LEVEL',
        severity: 'warn',
        t: 0,
        message: `Audio peak level is severely quiet (${round(peakDbfs, 1)} dBFS, threshold -24 dBFS)`,
        fix: 'Increase track gains or set audio.master.targetLufs so the mix reaches normal listening loudness.',
      });
    }
  }

  // 6) AUDIO_TRUNCATED (warn): audio tracks extended past fixed meta.duration.
  const truncatedCount = Array.isArray(stats.truncatedTracks)
    ? stats.truncatedTracks.length
    : (Number(stats.truncatedTracks) || 0);
  if (truncatedCount > 0) {
    issues.push({
      code: 'AUDIO_TRUNCATED',
      severity: 'warn',
      t: 0,
      message: `${truncatedCount} audio track(s) extend past fixed film duration`,
      fix: 'Increase meta.duration, set meta.duration = "auto", or trim/shorten the overflowing audio tracks.',
    });
  }

  return issues;
}

/** Build a non-monotonic revisit plan so every sample is re-approached from a different/reversed time. */
function buildDetRevisitPlan(captured, duration, fps) {
  const n = captured.length;
  if (n === 0) return [];
  const step = 1 / Math.max(1, Number(fps) || 30);
  if (n === 1) {
    const t0 = captured[0].t;
    let farT = t0 > step ? 0 : round(Math.max(step, Math.min(duration - step, duration * 0.5)), 3);
    if (farT === t0) farT = round(duration, 3);
    return [{ item: captured[0], detourT: farT }];
  }
  if (n === 2) {
    const [c0, c1] = captured;
    const midT = round((c0.t + c1.t) / 2, 3);
    const detour = (midT !== c0.t && midT !== c1.t) ? midT : round(duration, 3);
    return [
      { item: c0, detourT: null },
      { item: c1, detourT: detour },
    ];
  }
  // Browser is currently at captured[n - 1].t:
  // jump back to captured[0] (full reverse), then jump to captured[n - 1] (skip middle),
  // then step strictly backwards captured[n - 2] .. captured[1].
  const plan = [{ item: captured[0], detourT: null }];
  for (let i = n - 1; i >= 1; i--) {
    plan.push({ item: captured[i], detourT: null });
  }
  return plan;
}

function buildReport({ filmPath, meta, timestamps, det, pureCanvas, raw, safeZone = null }) {
  const issues = dedupeCheckIssues(raw);
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  return {
    ok: errors === 0,
    profile: 'technical',
    film: path.resolve(String(filmPath)),
    meta: {
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      duration: meta.duration,
    },
    samples: timestamps,
    safeZone,
    det: Boolean(det),
    detMode: det ? (pureCanvas ? 'strict' : 'visual') : null,
    issues,
    summary: { errors, warnings, samples: timestamps.length },
  };
}

const WAIT_PENDING_IMAGES_EXPR = `new Promise((resolve) => {
  const imgs = [...document.querySelectorAll('#codepop-stage img')].filter((img) => !img.complete);
  if (!imgs.length) return resolve();
  let left = imgs.length;
  const done = () => { if (--left <= 0) resolve(); };
  for (const img of imgs) {
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  }
  setTimeout(resolve, 1000);
})`;

/** Run the objective gate: mount once, seek N samples, inspect + screenshot each. */
export async function checkFilm(filmPathOrOpts = {}, maybeOpts = undefined) {
  const opts = typeof filmPathOrOpts === 'string'
    ? { ...(maybeOpts && typeof maybeOpts === 'object' ? maybeOpts : {}), filmPath: filmPathOrOpts }
    : (filmPathOrOpts && typeof filmPathOrOpts === 'object' ? filmPathOrOpts : {});

  const {
    filmPath, samples = 12, det = false, safeZone = undefined, times = null,
    width, height, fps, duration, settle = true,
    browserGpu = 'software', noAudio = false, onProgress,
  } = opts;

  if (!filmPath) throw new Error('check requires a filmPath.');
  const absFilmPath = path.resolve(String(filmPath));
  if (!fs.existsSync(absFilmPath)) throw new Error(`Film not found: ${absFilmPath}`);

  const raw = [];
  let loaded = null;
  try {
    loaded = await loadFilmModule(absFilmPath, { width, height, fps, duration });
  } catch (e) {
    const fallbackMeta = {
      width: Number(width) > 0 ? Math.round(Number(width)) : 1920,
      height: Number(height) > 0 ? Math.round(Number(height)) : 1080,
      fps: Number(fps) > 0 ? Math.round(Number(fps)) : 30,
      duration: Number(duration) > 0 ? Number(duration) : 0,
    };
    raw.push({
      code: 'MOUNT_ERROR',
      severity: 'error',
      t: 0,
      message: `Film module load failed: ${firstLine(e)}`,
      fix: 'Fix syntax, import, or export errors so the film exports mount(root, ctx) and render(timeSec, ctx, state).',
    });
    return buildReport({ filmPath: absFilmPath, meta: fallbackMeta, timestamps: [0], det, pureCanvas: false, raw });
  }

  let audio = null;
  let server = null;
  let browser = null;
  let pureCanvas = false;
  let resolvedSafeZone = null;
  let meta = { ...loaded.meta };
  let timestamps = [0];

  try {
    const filmAudioCfg = loaded.module.audio;
    if (!noAudio && filmAudioCfg) {
      const audioMeta = duration != null
        ? { ...(loaded.module.meta || {}), duration: loaded.meta.duration }
        : (loaded.module.meta || {});
      audio = await buildAudioTimeline({
        audio: filmAudioCfg,
        meta: audioMeta,
        baseDir: loaded.baseDir,
        sampleRate: 44100,
      });
      const declaredTrackCount = Array.isArray(filmAudioCfg?.tracks) ? filmAudioCfg.tracks.length : 0;
      raw.push(...checkAudioTimelineIssues(audio, { declaredTrackCount }));
    } else {
      const fallbackDur = loaded.meta.duration || 10;
      audio = {
        cues: [],
        audioLevel: new Array(Math.max(1, Math.ceil(fallbackDur * 30))).fill(0),
        duration: fallbackDur,
        samples: null,
        sampleRate: 44100,
        trackCount: 0,
        hasAudio: false,
        warnings: [],
        stats: null,
        cleanup: async () => {},
      };
    }

    meta = { ...loaded.meta, duration: audio.duration };
    if (!meta.duration) throw new Error('check requires a duration (set film meta.duration or pass --duration).');
    timestamps = mergeCheckTimestamps(
      meta.duration, meta.fps,
      resolveCheckTimestamps(meta.duration, samples, meta.fps),
      Array.isArray(times) ? times : [],
      audio?.cues || [],
    );

    resolvedSafeZone = resolveSafeZone({ width: meta.width, height: meta.height, safeZone, meta: loaded.meta });
    const probeOpts = resolvedSafeZone ? { safeZone: resolvedSafeZone } : {};
    const probeExpr = `(window.__CODEPOP_V2_PROBE__ || window.__CODEPOP_V2_CHECK_STATE__)(${JSON.stringify(probeOpts)})`;

    server = await startV2StaticServer({ baseDir: loaded.baseDir });
    browser = await CdpBrowser.launch({
      executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu,
    });

    const page = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    let mountOk = true;
    try {
      await initV2Page(page, server.baseUrl, loaded.filmPath, meta, resolvedSafeZone, {
        ...audio, recordCanvasText: true, settleCapture: settle !== false,
      });
      await page.evaluate(WAIT_PENDING_IMAGES_EXPR).catch(() => {});
    } catch (e) {
      mountOk = false;
      raw.push({
        code: 'MOUNT_ERROR',
        severity: 'error',
        t: 0,
        message: `mount()/init failed: ${firstLine(e)}`,
        fix: 'Fix the error thrown during module load or mount(root, ctx) so the stage initializes cleanly.',
      });
      const mountConsoleErrs = await page.evaluate('window.__CODEPOP_V2_DRAIN_CONSOLE__()').catch(() => []);
      for (const msg of mountConsoleErrs || []) {
        raw.push({
          code: 'CONSOLE_ERROR',
          severity: 'error',
          t: 0,
          message: `console.error: ${String(msg).split('\n')[0].slice(0, 220)}`,
          fix: 'Remove or fix the source of console.error; it usually marks a failed mount/render step.',
        });
      }
    }

    if (mountOk) {
      const wcProbe = await page.evaluate('window.__CODEPOP_V2_WC_ELIGIBLE__()').catch(() => null);
      pureCanvas = Boolean(wcProbe && wcProbe.eligible);

      const frames = [];
      const stageStates = [];
      const detCaptures = [];

      for (let i = 0; i < timestamps.length; i++) {
        const t = timestamps[i];
        let seekOk = true;
        try {
          await page.evaluate(`window.__CODEPOP_V2_SEEK__(${t})`);
        } catch (e) {
          seekOk = false;
          raw.push({
            code: 'JS_ERROR',
            severity: 'error',
            t,
            message: `render() threw: ${firstLine(e)}`,
            fix: 'Guard the render path for this timestamp; render(t) must not throw for any t in [0, duration].',
          });
        }

        const consoleErrs = await page.evaluate('window.__CODEPOP_V2_DRAIN_CONSOLE__()').catch(() => []);
        for (const msg of consoleErrs || []) {
          raw.push({
            code: 'CONSOLE_ERROR',
            severity: 'error',
            t,
            message: `console.error: ${String(msg).split('\n')[0].slice(0, 220)}`,
            fix: 'Remove or fix the source of console.error; it usually marks a failed render step.',
          });
        }

        if (seekOk) {
          await page.evaluate(WAIT_PENDING_IMAGES_EXPR).catch(() => {});
          let probeFailed = false;
          const state = await page.evaluate(probeExpr).catch((e) => {
            probeFailed = true;
            return {
              issues: [{ code: 'CHECK_PROBE_FAILED', severity: 'warn', message: firstLine(e) }],
              contentCount: 0,
            };
          });
          if (!probeFailed && state) {
            const isEmpty = state.contentCount === 0 && !state.hasCanvas && !state.hasVisualBackground;
            stageStates.push({ t, empty: isEmpty });
          }
          for (const it of state?.issues || []) {
            raw.push(normalizeProbeIssue(it, t));
          }
          try {
            const buf = await page.screenshot({ format: 'png' });
            const stats = analyzeFramePng(buf);
            frames.push({ t, stats });
            if (det) {
              detCaptures.push({ t, buf, hash: sha256(buf) });
            }
          } catch (e) {
            raw.push({
              code: 'CAPTURE_FAILED',
              severity: 'error',
              t,
              message: `Screenshot failed: ${firstLine(e)}`,
              fix: 'Check that the film does not crash or stall the page at this time.',
            });
          }
        }
        onProgress?.({
          phase: 'check',
          frame: i + 1,
          totalFrames: timestamps.length,
          percent: Math.round(((i + 1) / timestamps.length) * 100),
        });
      }

      if (det && detCaptures.length > 0) {
        const revisitPlan = buildDetRevisitPlan(detCaptures, meta.duration, meta.fps);
        for (const { item, detourT } of revisitPlan) {
          try {
            if (detourT != null) {
              await page.evaluate(`window.__CODEPOP_V2_SEEK__(${detourT})`);
            }
            await page.evaluate(`window.__CODEPOP_V2_SEEK__(${item.t})`);
            const again = await page.screenshot({ format: 'png' });
            const byteEqual = item.hash === sha256(again);
            const stable = byteEqual || (!pureCanvas && pngsVisuallyEqual(item.buf, again));
            if (!stable) {
              raw.push({
                code: 'NONDETERMINISM',
                severity: 'error',
                t: item.t,
                message: pureCanvas
                  ? 'Two captures at the same timestamp differ byte-for-byte across non-monotonic seeks'
                  : 'Two captures at the same timestamp differ beyond the compositor-noise tolerance across non-monotonic seeks',
                fix: 'Remove Math.random()/Date.now()/performance.now()/CSS keyframes/state accumulators; derive every value purely from render(timeSec).',
              });
            }
          } catch (e) {
            raw.push({
              code: 'JS_ERROR',
              severity: 'error',
              t: item.t,
              message: `render() threw on non-monotonic seek: ${firstLine(e)}`,
              fix: 'Ensure render(timeSec) supports arbitrary forward and reverse seeks without depending on prior frames.',
            });
          }
        }
      }

      if (frames.length && frames.every((f) => f.stats.black)) {
        raw.push({
          code: 'BLANK_FILM',
          severity: 'error',
          t: timestamps[0],
          message: `All ${frames.length} sampled frames are (nearly) black`,
          fix: 'Draw visible content in render(); if the film opens on black intentionally, increase --samples to cover later non-black frames.',
        });
      } else {
        for (const f of frames.filter((x) => x.stats.black)) {
          raw.push({
            code: 'BLANK_FRAME',
            severity: 'warn',
            t: f.t,
            message: `Frame is (nearly) black (avg luma ${f.stats.avgLuma})`,
            fix: 'If intentional, ignore; otherwise check visibility/alpha/offscreen transforms at this time.',
          });
        }
      }

      const nonBlack = frames.filter((f) => !f.stats.black);
      if (nonBlack.length && nonBlack.every((f) => f.stats.flat)) {
        raw.push({
          code: 'FLAT_FILM',
          severity: 'error',
          t: nonBlack[0].t,
          message: 'Every sampled non-black frame is a single flat color',
          fix: 'The film appears to draw nothing but a background; verify mount/render actually paints content.',
        });
      }

      if (stageStates.length > 0 && stageStates.every((s) => s.empty)) {
        raw.push({
          code: 'EMPTY_STAGE',
          severity: 'error',
          t: stageStates[0].t,
          message: 'Stage has no child elements, no canvas, and no visual background',
          fix: 'mount() must append visible content (canvas/DOM) to root.',
        });
      }
    }
  } finally {
    await browser?.close?.().catch(() => {});
    await server?.close?.().catch(() => {});
    await Promise.resolve().then(() => audio?.cleanup?.()).catch(() => {});
  }

  return buildReport({ filmPath: absFilmPath, meta, timestamps, det, pureCanvas, raw, safeZone: resolvedSafeZone });
}

/** Human-readable report (CLI prints this; --json prints the object instead). */
export function formatCheckReport(report) {
  const lines = [];
  lines.push(`CodePop Technical Check  ${report.film}`);
  const m = report.meta;
  const durStr = Number.isFinite(Number(m.duration)) ? Number(m.duration).toFixed(2) : '0.00';
  lines.push(`  ${m.width}x${m.height} @ ${m.fps}fps | ${durStr}s | ${report.samples.length} samples${report.det ? ' | det' : ''}`);
  if (!report.issues.length) {
    lines.push('  ✔ No technical issues detected.');
    return lines.join('\n');
  }
  for (const issue of report.issues) {
    const badge = issue.severity === 'error' ? '✖' : '!';
    const times = issue.times.length > 3
      ? `${issue.times.slice(0, 3).map((t) => `${t}s`).join(', ')} … (${issue.times.length})`
      : issue.times.map((t) => `${t}s`).join(', ');
    lines.push(`  ${badge} [${issue.code}] t=${times} — ${issue.message}`);
    if (issue.fix) lines.push(`    fix: ${issue.fix}`);
  }
  lines.push(`  ${report.summary.errors} error(s), ${report.summary.warnings} warning(s).`);
  return lines.join('\n');
}
