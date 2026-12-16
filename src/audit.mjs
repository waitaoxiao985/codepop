import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { checkAudioTools } from './audio/voiceover.mjs';
import * as schemaMod from './schema.mjs';
import { checkSeamGate } from './seam-gate.mjs';
import { loadFilmModule } from './v2/film-loader.mjs';

export { checkSeamGate };

/**
 * Audit profiles:
 * - `technical` (default): objective defects only — dark, frozen, single-frame pops.
 * - `douyin-knowledge` (alias `douyin`): adds FLOOD / HOOK / STATIC_OVER_3S / Seam Gate / subtitle lint.
 * When no profile is given, a storyboard/script argument keeps the legacy douyin behavior;
 * a bare MP4 audit defaults to technical (zero subjective aesthetic scoring).
 */
export const AUDIT_PROFILES = Object.freeze(['technical', 'douyin-knowledge']);

export function resolveAuditProfile(profile, { script = null } = {}) {
  const raw = String(profile || '').trim().toLowerCase();
  if (!raw) return script ? 'douyin-knowledge' : 'technical';
  if (raw === 'technical' || raw === 'tech') return 'technical';
  if (raw === 'douyin' || raw === 'douyin-knowledge' || raw === 'knowledge') return 'douyin-knowledge';
  throw new Error(`Unknown audit profile "${profile}". Expected: ${AUDIT_PROFILES.join(', ')}`);
}

const round3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function resolveFfprobeBin(ffmpegBin) {
  if (typeof ffmpegBin === 'string' && ffmpegBin.trim() && ffmpegBin !== 'ffmpeg') {
    const dir = path.dirname(ffmpegBin);
    const ext = path.extname(ffmpegBin);
    const sibling = path.join(dir, `ffprobe${ext}`);
    try {
      if (fs.statSync(sibling).isFile()) return sibling;
    } catch { /* fallback to PATH */ }
  }
  return process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
}

function runProcess(exe, args, { collectStdoutBuffer = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const stdoutChunks = [];
    let stderr = '';
    child.stdout?.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.once('error', (err) => reject(new Error(`Failed to run ${exe}: ${err.message}`)));
    child.once('close', (code) => {
      const stdoutBuf = Buffer.concat(stdoutChunks);
      if (code === 0) {
        resolve({ stdout: collectStdoutBuffer ? stdoutBuf : stdoutBuf.toString('utf8'), stderr });
      } else {
        reject(new Error(`${exe} exited with code ${code}${stderr.trim() ? `:\n${stderr.trim()}` : ''}`));
      }
    });
  });
}

function parseFraction(rateStr) {
  if (typeof rateStr !== 'string' || !rateStr.trim()) return 0;
  const parts = rateStr.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return round3(num / den);
  }
  const n = Number(rateStr);
  return Number.isFinite(n) ? round3(n) : 0;
}

/**
 * Stitch a list of PNG/image stills into a crisp contact sheet using ffmpeg scale + tile.
 */
export async function buildContactSheet({
  imagePaths,
  outPath,
  ffmpegBin,
  cols = 4,
  tileWidth = 480,
} = {}) {
  if (!Array.isArray(imagePaths) || imagePaths.length === 0) {
    throw new Error('buildContactSheet requires a non-empty imagePaths array');
  }
  if (!outPath || typeof outPath !== 'string') {
    throw new Error('buildContactSheet requires a valid outPath');
  }
  const resolvedInputs = imagePaths.map((p) => path.resolve(p));
  for (const imgPath of resolvedInputs) {
    if (!fs.existsSync(imgPath)) throw new Error(`Contact sheet input image not found: ${imgPath}`);
  }

  const bin = ffmpegBin || checkAudioTools()?.ffmpeg || 'ffmpeg';
  const absOut = path.resolve(outPath);
  await fsPromises.mkdir(path.dirname(absOut), { recursive: true });

  const safeCols = Math.max(1, Math.min(resolvedInputs.length, Math.round(Number(cols) || 4)));
  const rows = Math.ceil(resolvedInputs.length / safeCols);
  const safeTileW = Math.max(64, Math.round(Number(tileWidth) || 480));
  const tileSpec = `tile=${safeCols}x${rows}:padding=8:margin=8:color=0x0B0E17`;

  const args = ['-y', '-hide_banner', '-loglevel', 'error'];
  for (const imgPath of resolvedInputs) args.push('-i', imgPath);

  if (resolvedInputs.length === 1) {
    args.push('-vf', `scale=${safeTileW}:-2:flags=lanczos,setsar=1,${tileSpec}`, '-frames:v', '1', absOut);
  } else {
    const scaleNodes = resolvedInputs.map((_, idx) => `[${idx}:v]scale=${safeTileW}:-2:flags=lanczos,setsar=1[s${idx}]`);
    const concatInputs = resolvedInputs.map((_, idx) => `[s${idx}]`).join('');
    const filterGraph = `${scaleNodes.join(';')};${concatInputs}concat=n=${resolvedInputs.length}:v=1:a=0,${tileSpec}[out]`;
    args.push('-filter_complex', filterGraph, '-map', '[out]', '-frames:v', '1', absOut);
  }

  await runProcess(bin, args);
  return { outPath: absOut, cols: safeCols, rows, count: resolvedInputs.length, tileWidth: safeTileW };
}

export function parseBlackDetect(stderr) {
  const segments = [];
  const re = /black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)/g;
  let m;
  while ((m = re.exec(String(stderr || ''))) !== null) {
    const start = round3(Number(m[1]));
    const end = round3(Number(m[2]));
    const duration = round3(Number(m[3]));
    if (Number.isFinite(start) && Number.isFinite(end) && duration > 0) {
      segments.push({ start, end, duration });
    }
  }
  return segments;
}

export function parseFreezeDetect(stderr, totalDuration = 0) {
  const segments = [];
  let openStart = null;
  for (const line of String(stderr || '').split(/\r?\n/)) {
    const mStart = line.match(/freeze_start:\s*([0-9.]+)/);
    if (mStart) {
      openStart = Number(mStart[1]);
      continue;
    }
    const mEnd = line.match(/freeze_end:\s*([0-9.]+)/);
    const mDur = line.match(/freeze_duration:\s*([0-9.]+)/);
    if (mEnd && openStart !== null) {
      const end = Number(mEnd[1]);
      const duration = mDur ? Number(mDur[1]) : Math.max(0, end - openStart);
      if (Number.isFinite(end) && duration > 0) {
        segments.push({ start: round3(openStart), end: round3(end), duration: round3(duration) });
      }
      openStart = null;
    }
  }
  if (openStart !== null && Number.isFinite(totalDuration) && totalDuration > openStart + 0.05) {
    segments.push({
      start: round3(openStart),
      end: round3(totalDuration),
      duration: round3(totalDuration - openStart),
    });
  }
  return segments;
}

export function parseVolumeDetect(stderr) {
  const text = String(stderr || '');
  const parseDb = (re) => {
    const m = text.match(re);
    if (!m) return null;
    if (/^-inf$/i.test(m[1])) return -120;
    const n = Number(m[1]);
    return Number.isFinite(n) ? round2(n) : null;
  };
  return {
    meanVolumeDb: parseDb(/mean_volume:\s*(-?[0-9.]+|-inf)\s*dB/i),
    maxVolumeDb: parseDb(/max_volume:\s*(-?[0-9.]+|-inf)\s*dB/i),
  };
}

export function parseSilenceDetect(stderr, totalDuration = 0) {
  const segments = [];
  let openStart = null;
  for (const line of String(stderr || '').split(/\r?\n/)) {
    const mStart = line.match(/silence_start:\s*(-?[0-9.]+)/);
    if (mStart) {
      openStart = Math.max(0, Number(mStart[1]));
      continue;
    }
    const mEnd = line.match(/silence_end:\s*([0-9.]+)/);
    const mDur = line.match(/silence_duration:\s*([0-9.]+)/);
    if (mEnd) {
      const end = Number(mEnd[1]);
      const start = openStart !== null ? openStart : (mDur ? Math.max(0, end - Number(mDur[1])) : end);
      const duration = mDur ? Number(mDur[1]) : Math.max(0, end - start);
      if (Number.isFinite(start) && Number.isFinite(end) && duration > 0) {
        segments.push({ start: round3(start), end: round3(end), duration: round3(duration) });
      }
      openStart = null;
    }
  }
  if (openStart !== null && Number.isFinite(totalDuration) && totalDuration > openStart + 0.05) {
    segments.push({
      start: round3(openStart),
      end: round3(totalDuration),
      duration: round3(totalDuration - openStart),
    });
  }
  return segments;
}

export function parseAllowRanges(input) {
  if (!input) return [];
  if (typeof input === 'string') {
    const out = [];
    for (const raw of input.split(',')) {
      const part = raw.trim();
      if (!part) continue;
      const m = part.match(/^(\d+(?:\.\d+)?)\s*[-:]\s*(\d+(?:\.\d+)?)$/);
      if (!m) {
        throw new Error(`Invalid allow-ranges entry "${part}". Expected "start-end" (e.g. "0-2.5,10-12").`);
      }
      const start = Number(m[1]);
      const end = Number(m[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw new Error(`Invalid allow-ranges entry "${part}": end must be greater than start.`);
      }
      out.push({ start: round3(start), end: round3(end) });
    }
    return out;
  }
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const item of input) {
    if (Array.isArray(item) && item.length >= 2) {
      const start = Number(item[0]);
      const end = Number(item[1]);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        out.push({ start: round3(start), end: round3(end) });
      }
    } else if (item && typeof item === 'object') {
      const start = Number(item.start ?? item.from ?? item[0]);
      const end = Number(item.end ?? item.to ?? item[1]);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        out.push({ start: round3(start), end: round3(end) });
      }
    }
  }
  return out;
}

function mergeAllowRanges(ranges) {
  const valid = (Array.isArray(ranges) ? ranges : [])
    .filter((r) => r && Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start)
    .map((r) => ({ start: round3(r.start), end: round3(r.end) }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const r of valid) {
    const prev = merged[merged.length - 1];
    if (prev && r.start <= prev.end + 0.05) {
      prev.end = round3(Math.max(prev.end, r.end));
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

function isSpanCoveredByRanges(start, end, mergedRanges) {
  if (!mergedRanges || mergedRanges.length === 0) return false;
  const s = Number(start);
  const e = Number(end);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return false;
  const tol = Math.min(0.12, Math.max(0.02, (e - s) * 0.1));
  return mergedRanges.some((r) => r.start <= s + tol && r.end >= e - tol);
}

function filterAllowedSegments(segments, mergedRanges) {
  if (!Array.isArray(segments) || segments.length === 0) return [];
  if (!mergedRanges || mergedRanges.length === 0) return segments;
  return segments.filter((seg) => !isSpanCoveredByRanges(seg.start, seg.end, mergedRanges));
}

function makeIssue({ code, severity = 'warn', t, times, message, fix, ...extra }) {
  const rawTimes = Array.isArray(times) && times.length > 0
    ? times.map((v) => round3(Number(v) || 0))
    : [round3(Number(t) || 0)];
  const uniqTimes = [...new Set(rawTimes)].sort((a, b) => a - b);
  const firstT = Number.isFinite(Number(t)) ? round3(Number(t)) : uniqTimes[0];
  return {
    code,
    severity,
    t: firstT,
    times: uniqTimes,
    message,
    fix: fix || '',
    ...extra,
  };
}

/**
 * Detect sudden 1- or 2-frame luma spikes/dips that immediately return to the prior baseline.
 */
export function detectSingleFramePops(lumaSeries, sampleFps = 10, { minJump = 26, maxReturnDiff = 12 } = {}) {
  const n = lumaSeries?.length || 0;
  if (n < 3) return [];
  const fps = Math.max(1, Number(sampleFps) || 10);
  const pops = [];

  for (let k = 1; k < n - 1; k++) {
    const prev = lumaSeries[k - 1];
    const curr = lumaSeries[k];
    const next = lumaSeries[k + 1];
    const jumpIn = Math.abs(curr - prev);
    const jumpOut1 = Math.abs(next - curr);
    const baselineDiff1 = Math.abs(next - prev);

    if (jumpIn >= minJump && jumpOut1 >= minJump && baselineDiff1 <= maxReturnDiff) {
      pops.push({
        frame: k,
        time: round3(k / fps),
        spanFrames: 1,
        prevLuma: round3(prev),
        peakLuma: round3(curr),
        nextLuma: round3(next),
        deltaLuma: round3(curr - prev),
      });
      k += 1;
      continue;
    }

    if (k + 2 < n) {
      const next2 = lumaSeries[k + 2];
      const jumpOut2 = Math.abs(next2 - next);
      const baselineDiff2 = Math.abs(next2 - prev);
      const plateauDiff = Math.abs(next - curr);
      if (
        jumpIn >= minJump
        && jumpOut2 >= minJump
        && baselineDiff2 <= maxReturnDiff
        && plateauDiff <= Math.max(14, minJump * 0.5)
      ) {
        pops.push({
          frame: k,
          time: round3(k / fps),
          spanFrames: 2,
          prevLuma: round3(prev),
          peakLuma: round3((curr + next) * 0.5),
          nextLuma: round3(next2),
          deltaLuma: round3((curr + next) * 0.5 - prev),
        });
        k += 2;
      }
    }
  }
  return pops;
}

/**
 * Structural 1-2 frame pop detection on raw grayscale thumbnail frames.
 * Mean-luma detection misses scene bleed with similar brightness and partial
 * darkening; comparing 8x8 block-mean signatures catches content that appears
 * for one frame and vanishes, wherever it sits in the frame. Also checks the
 * first and last frames against their successors (wrong-first-frame flashes
 * have no predecessor for the interior test). Intentional cuts persist into
 * the next frame, so they do not trip the return-to-baseline condition.
 */
export function detectStructuralPops(grayBuf, width, height, sampleFps = 30, {
  minJump = 10,
  maxBaselineDiff = 4.5,
  cols = 8,
  rows = 8,
} = {}) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const frameBytes = w * h;
  const n = grayBuf && frameBytes > 0 ? Math.floor(grayBuf.length / frameBytes) : 0;
  if (n < 3) return [];
  const fps = Math.max(1, Number(sampleFps) || 30);
  const sigs = new Array(n);
  const means = new Float64Array(n);
  for (let f = 0; f < n; f++) {
    const base = f * frameBytes;
    const sig = new Float64Array(cols * rows);
    const counts = new Float64Array(cols * rows);
    let sum = 0;
    for (let y = 0; y < h; y++) {
      const row = Math.min(rows - 1, Math.floor((y / h) * rows));
      for (let x = 0; x < w; x++) {
        const col = Math.min(cols - 1, Math.floor((x / w) * cols));
        const v = grayBuf[base + y * w + x];
        sig[row * cols + col] += v;
        counts[row * cols + col] += 1;
        sum += v;
      }
    }
    for (let i = 0; i < sig.length; i++) sig[i] /= Math.max(1, counts[i]);
    sigs[f] = sig;
    means[f] = sum / frameBytes;
  }
  const mad = (a, b) => {
    let d = 0;
    for (let i = 0; i < sigs[a].length; i++) d += Math.abs(sigs[a][i] - sigs[b][i]);
    return d / sigs[a].length;
  };
  const pops = [];
  const push = (frame, spanFrames, kind, madIn, madOut, madBase) => {
    pops.push({
      frame,
      time: round3(frame / fps),
      spanFrames,
      kind,
      prevLuma: round3(means[Math.max(0, frame - 1)]),
      peakLuma: round3(means[frame]),
      nextLuma: round3(means[Math.min(n - 1, frame + spanFrames)]),
      deltaLuma: round3(means[frame] - means[Math.max(0, frame - 1)]),
      madIn: round3(madIn),
      madOut: round3(madOut),
      madBase: round3(madBase),
    });
  };
  // First frame: differs from both successors while they agree with each other.
  if (mad(0, 1) >= minJump && mad(0, 2) >= minJump && mad(1, 2) <= maxBaselineDiff) {
    push(0, 1, 'first-frame', mad(0, 1), mad(0, 1), mad(1, 2));
  }
  for (let k = 1; k < n - 1; k++) {
    const dIn = mad(k - 1, k);
    if (dIn < minJump) continue;
    const dOut = mad(k, k + 1);
    const dBase = mad(k - 1, k + 1);
    if (dOut >= minJump && dBase <= maxBaselineDiff && dBase < dIn * 0.5) {
      push(k, 1, 'pop', dIn, dOut, dBase);
      k += 1;
      continue;
    }
    if (k + 2 < n) {
      const plateau = mad(k, k + 1);
      const dOut2 = mad(k + 1, k + 2);
      const dBase2 = mad(k - 1, k + 2);
      if (plateau <= maxBaselineDiff && dOut2 >= minJump && dBase2 <= maxBaselineDiff && dBase2 < dIn * 0.5) {
        push(k, 2, 'pop', dIn, dOut2, dBase2);
        k += 2;
      }
    }
  }
  // Last frame: differs from both predecessors while they agree.
  const last = n - 1;
  if (!pops.some((pop) => pop.frame + pop.spanFrames > last - 1)
    && mad(last - 1, last) >= minJump && mad(last - 2, last) >= minJump
    && mad(last - 2, last - 1) <= maxBaselineDiff) {
    push(last, 1, 'last-frame', mad(last - 1, last), mad(last - 1, last), mad(last - 2, last - 1));
  }
  return pops;
}

/** Declared intentional cuts (meta.cuts: seconds or [start,end] pairs) as allow ranges. */
export function parseCutRanges(cuts) {
  if (!Array.isArray(cuts)) return [];
  const out = [];
  for (const item of cuts) {
    if (Number.isFinite(Number(item)) && typeof item !== 'object') {
      const t = Number(item);
      out.push({ start: round3(Math.max(0, t - 0.05)), end: round3(t + 0.15) });
    } else {
      out.push(...parseAllowRanges([item]));
    }
  }
  return mergeAllowRanges(out);
}

/**
 * Anti-Slop FLOOD detector on raw RGB24 thumbnail frames (default 2fps).
 * Counts high-saturation pixels (max(R,G,B) - min(R,G,B) > 65 && luma > 45),
 * naturally excluding white/gray/deep-black backgrounds.
 * Threshold: >6% for dark worlds, >10% for light/paper worlds (meanLuma >= 145).
 */
export function analyzeFloodFrames(rgbBuf, width, height, fps = 2, {
  chromaThreshold = 65,
  minLuma = 45,
  darkMaxRatio = 0.06,
  paperMaxRatio = 0.10,
  lightBgLuma = 145,
} = {}) {
  const w = Math.max(0, Math.round(Number(width) || 0));
  const h = Math.max(0, Math.round(Number(height) || 0));
  const effFps = Math.max(0.1, Number(fps) || 2);
  const pixelCount = w * h;
  const frameBytes = pixelCount * 3;
  if (!rgbBuf || pixelCount === 0 || rgbBuf.length < frameBytes) {
    return { floodFrames: [], sampledFrames: 0, maxSatRatio: 0, avgSatRatio: 0, consecutiveMax: 0 };
  }

  const frameCount = Math.floor(rgbBuf.length / frameBytes);
  const floodFrames = [];
  let maxSatRatio = 0;
  let sumSatRatio = 0;
  let consecutiveRun = 0;
  let consecutiveMax = 0;

  for (let f = 0; f < frameCount; f++) {
    const base = f * frameBytes;
    let satPixels = 0;
    let sumLuma = 0;

    for (let off = base, end = base + frameBytes; off < end; off += 3) {
      const r = rgbBuf[off];
      const g = rgbBuf[off + 1];
      const b = rgbBuf[off + 2];
      const maxC = r >= g ? (r >= b ? r : b) : (g >= b ? g : b);
      const minC = r <= g ? (r <= b ? r : b) : (g <= b ? g : b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      sumLuma += luma;
      if ((maxC - minC) > chromaThreshold && luma > minLuma) {
        satPixels += 1;
      }
    }

    const meanLuma = sumLuma / pixelCount;
    const isLightBg = meanLuma >= lightBgLuma;
    const threshold = isLightBg ? paperMaxRatio : darkMaxRatio;
    const satRatio = satPixels / pixelCount;
    sumSatRatio += satRatio;
    if (satRatio > maxSatRatio) maxSatRatio = satRatio;

    if (satRatio > threshold) {
      consecutiveRun += 1;
      if (consecutiveRun > consecutiveMax) consecutiveMax = consecutiveRun;
      floodFrames.push({
        frame: f,
        time: round3(f / effFps),
        ratio: round3(satRatio),
        percent: round2(satRatio * 100),
        thresholdPercent: round2(threshold * 100),
        lightBg: isLightBg,
        meanLuma: round2(meanLuma),
      });
    } else {
      consecutiveRun = 0;
    }
  }

  return {
    floodFrames,
    sampledFrames: frameCount,
    maxSatRatio: round3(maxSatRatio),
    avgSatRatio: frameCount > 0 ? round3(sumSatRatio / frameCount) : 0,
    consecutiveMax,
  };
}

/**
 * Anti-Slop HOOK detector for t in [0, 3s] on raw RGB24 thumbnail frames (default 2fps).
 * Measures spatial structure (mean 8x8 local block luma std) and inter-frame RGB MAD motion.
 * Flags: dark/empty opening in first 0.5s, sparse structure in 0-3s, or static 0-3s opening.
 */
export function analyzeHookQuality(rgbBuf, width, height, fps = 2, {
  hookWindowSec = 3.0,
  openingWindowSec = 0.5,
  blockSize = 8,
  darkLumaThreshold = 12,
  emptyStdThreshold = 2.0,
  sparseStdThreshold = 3.0,
  staticMadThreshold = 1.2,
} = {}) {
  const w = Math.max(0, Math.round(Number(width) || 0));
  const h = Math.max(0, Math.round(Number(height) || 0));
  const effFps = Math.max(0.1, Number(fps) || 2);
  const pixelCount = w * h;
  const frameBytes = pixelCount * 3;
  if (!rgbBuf || pixelCount === 0 || rgbBuf.length < frameBytes) {
    return {
      hookIssues: [],
      hookStats: {
        frameCount: 0, avgBlockStd: 0, minBlockStd: 0,
        firstHalfSecLuma: 0, firstHalfSecStd: 0, avgMotionMad: 0, maxMotionMad: 0,
      },
    };
  }

  const totalFrames = Math.floor(rgbBuf.length / frameBytes);
  const maxHookIdx = Math.min(totalFrames - 1, Math.floor(hookWindowSec * effFps + 1e-6));
  const hookFrameCount = maxHookIdx + 1;
  const bSize = Math.max(2, Math.min(blockSize, w, h));
  const blocksX = Math.max(1, Math.floor(w / bSize));
  const blocksY = Math.max(1, Math.floor(h / bSize));
  const blockPixels = bSize * bSize;
  const lumaGrid = new Float32Array(pixelCount);

  const frameMetrics = [];
  let sumBlockStd = 0;
  let minBlockStd = Infinity;
  let sumMotionMad = 0;
  let maxMotionMad = 0;
  let motionSamples = 0;

  for (let f = 0; f < hookFrameCount; f++) {
    const base = f * frameBytes;
    let sumLuma = 0;
    let absDiffSum = 0;

    for (let p = 0; p < pixelCount; p++) {
      const off = base + p * 3;
      const r = rgbBuf[off];
      const g = rgbBuf[off + 1];
      const b = rgbBuf[off + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      lumaGrid[p] = luma;
      sumLuma += luma;
      if (f > 0) {
        const prevOff = off - frameBytes;
        absDiffSum += Math.abs(r - rgbBuf[prevOff]) + Math.abs(g - rgbBuf[prevOff + 1]) + Math.abs(b - rgbBuf[prevOff + 2]);
      }
    }

    let blockStdSum = 0;
    let maxBlockStd = 0;
    for (let by = 0; by < blocksY; by++) {
      const y0 = by * bSize;
      for (let bx = 0; bx < blocksX; bx++) {
        const x0 = bx * bSize;
        let bSum = 0;
        let bSqSum = 0;
        for (let dy = 0; dy < bSize; dy++) {
          let row = (y0 + dy) * w + x0;
          for (let dx = 0; dx < bSize; dx++) {
            const v = lumaGrid[row + dx];
            bSum += v;
            bSqSum += v * v;
          }
        }
        const mean = bSum / blockPixels;
        const std = Math.sqrt(Math.max(0, bSqSum / blockPixels - mean * mean));
        blockStdSum += std;
        if (std > maxBlockStd) maxBlockStd = std;
      }
    }

    const blockStdMean = blockStdSum / (blocksX * blocksY);
    const meanLuma = sumLuma / pixelCount;
    const mad = f > 0 ? absDiffSum / frameBytes : 0;

    sumBlockStd += blockStdMean;
    if (blockStdMean < minBlockStd) minBlockStd = blockStdMean;
    if (f > 0) {
      sumMotionMad += mad;
      if (mad > maxMotionMad) maxMotionMad = mad;
      motionSamples += 1;
    }

    frameMetrics.push({
      frame: f,
      time: round3(f / effFps),
      meanLuma: round2(meanLuma),
      blockStdMean: round2(blockStdMean),
      maxBlockStd: round2(maxBlockStd),
      motionMad: round2(mad),
    });
  }

  const openingFrames = frameMetrics.filter((m) => m.time <= openingWindowSec + 1e-6);
  const firstHalfSecLuma = openingFrames.length > 0
    ? openingFrames.reduce((a, m) => a + m.meanLuma, 0) / openingFrames.length
    : 0;
  const firstHalfSecStd = openingFrames.length > 0
    ? openingFrames.reduce((a, m) => a + m.blockStdMean, 0) / openingFrames.length
    : 0;
  const avgBlockStd = hookFrameCount > 0 ? sumBlockStd / hookFrameCount : 0;
  const avgMotionMad = motionSamples > 0 ? sumMotionMad / motionSamples : 0;

  const hookIssues = [];
  const f0 = frameMetrics[0];
  const allOpeningDarkOrEmpty = openingFrames.length > 0 && openingFrames.every(
    (m) => (m.meanLuma < darkLumaThreshold && m.blockStdMean < emptyStdThreshold) || m.blockStdMean < 1.5,
  );
  const frame0DeadBlack = Boolean(f0 && f0.meanLuma < 6 && f0.maxBlockStd < 4);

  if (allOpeningDarkOrEmpty || frame0DeadBlack) {
    hookIssues.push({
      code: 'HOOK_DARK_OR_EMPTY',
      severity: 'error',
      time: 0,
      meanLuma: round2(firstHalfSecLuma),
      blockStd: round2(firstHalfSecStd),
      message: `Opening 0–${openingWindowSec}s is dark or empty (avgLuma=${round2(firstHalfSecLuma)}, blockStd=${round2(firstHalfSecStd)})`,
    });
  }

  if (avgBlockStd < sparseStdThreshold) {
    hookIssues.push({
      code: 'HOOK_SPARSE_STRUCTURE',
      severity: 'warn',
      time: 0,
      blockStd: round2(avgBlockStd),
      message: `First 3s spatial structure is very sparse (avg ${bSize}x${bSize} blockStd=${round2(avgBlockStd)} < ${sparseStdThreshold})`,
    });
  }

  if (motionSamples >= 1 && avgMotionMad < staticMadThreshold && maxMotionMad < staticMadThreshold * 1.8) {
    hookIssues.push({
      code: 'HOOK_STATIC',
      severity: 'warn',
      time: 0,
      motionMad: round2(avgMotionMad),
      message: `First 3s is nearly static (avg frame MAD=${round2(avgMotionMad)} < ${staticMadThreshold})`,
    });
  }

  return {
    hookIssues,
    hookStats: {
      frameCount: hookFrameCount,
      avgBlockStd: round2(avgBlockStd),
      minBlockStd: Number.isFinite(minBlockStd) ? round2(minBlockStd) : 0,
      firstHalfSecLuma: round2(firstHalfSecLuma),
      firstHalfSecStd: round2(firstHalfSecStd),
      avgMotionMad: round2(avgMotionMad),
      maxMotionMad: round2(maxMotionMad),
    },
  };
}

/**
 * Detect continuous static holds exceeding `maxStaticSec` (default 3.0s) by combining
 * ffmpeg `freezedetect` segments with 2fps RGB24 inter-frame MAD stability runs.
 */
export function analyzeStaticHold(rgbBuf, width, height, fps = 2, {
  maxStaticSec = 3.0,
  madThreshold = 0.85,
  frozenSegments = [],
  totalDuration = 0,
} = {}) {
  const candidates = [];
  let maxStaticHoldSec = 0;

  if (Array.isArray(frozenSegments)) {
    for (const seg of frozenSegments) {
      const start = Number(seg?.start);
      const end = Number(seg?.end);
      const duration = Number.isFinite(Number(seg?.duration)) ? Number(seg.duration) : Math.max(0, end - start);
      if (Number.isFinite(start) && Number.isFinite(end) && duration > 0) {
        if (duration > maxStaticHoldSec) maxStaticHoldSec = duration;
        if (duration > maxStaticSec + 1e-6) {
          candidates.push({
            start: round3(start),
            end: round3(end),
            duration: round3(duration),
            source: 'freezedetect',
          });
        }
      }
    }
  }

  const w = Math.max(0, Math.round(Number(width) || 0));
  const h = Math.max(0, Math.round(Number(height) || 0));
  const effFps = Math.max(0.1, Number(fps) || 2);
  const frameBytes = w * h * 3;

  if (rgbBuf && frameBytes > 0 && rgbBuf.length >= frameBytes * 2) {
    const frameCount = Math.floor(rgbBuf.length / frameBytes);
    let runStartFrame = null;

    const flushRun = (endFrame) => {
      if (runStartFrame === null || endFrame <= runStartFrame) {
        runStartFrame = null;
        return;
      }
      const start = round3(runStartFrame / effFps);
      const rawEnd = (endFrame + 1) / effFps;
      const end = totalDuration > 0 ? round3(Math.min(totalDuration, rawEnd)) : round3(rawEnd);
      const duration = round3(Math.max(0, end - start));
      if (duration > maxStaticHoldSec) maxStaticHoldSec = duration;
      if (duration > maxStaticSec + 1e-6) {
        candidates.push({ start, end, duration, source: 'rgb-mad' });
      }
      runStartFrame = null;
    };

    for (let f = 1; f < frameCount; f += 1) {
      const currBase = f * frameBytes;
      const prevBase = currBase - frameBytes;
      let absDiffSum = 0;
      for (let off = 0; off < frameBytes; off += 1) {
        absDiffSum += Math.abs(rgbBuf[currBase + off] - rgbBuf[prevBase + off]);
      }
      const mad = absDiffSum / frameBytes;
      if (mad < madThreshold) {
        if (runStartFrame === null) runStartFrame = f - 1;
      } else {
        flushRun(f - 1);
      }
    }
    flushRun(frameCount - 1);
  }

  candidates.sort((a, b) => a.start - b.start || a.end - b.end);
  const staticSegments = [];
  for (const seg of candidates) {
    const prev = staticSegments[staticSegments.length - 1];
    if (prev && seg.start <= prev.end + 0.5) {
      prev.end = round3(Math.max(prev.end, seg.end));
      prev.duration = round3(Math.max(0, prev.end - prev.start));
      if (prev.source !== seg.source && !prev.source.includes(seg.source)) {
        prev.source = `${prev.source}+${seg.source}`;
      }
      if (prev.duration > maxStaticHoldSec) maxStaticHoldSec = prev.duration;
    } else {
      staticSegments.push({ ...seg });
    }
  }

  return {
    staticSegments,
    maxStaticHoldSec: round3(maxStaticHoldSec),
  };
}

function stripMarkupForLint(text) {
  return String(text || '').replace(/\{!?([^}]*)\}/g, '$1').trim();
}

function fallbackLintScriptSubtitles(project) {
  const warnings = [];
  let count = 0;
  let maxCharsPerSec = 0;
  let sumCharsPerSec = 0;
  let emDashCount = 0;

  for (const scene of project?.scenes || []) {
    const subs = Array.isArray(scene?.subtitles) ? scene.subtitles : [];
    const sorted = [...subs].sort((a, b) => (Number(a?.start) || 0) - (Number(b?.start) || 0));
    let prevEnd = null;
    for (let i = 0; i < sorted.length; i++) {
      const sub = sorted[i];
      const text = stripMarkupForLint(sub?.text);
      if (!text) continue;
      count += 1;
      const start = Number(sub.start) || 0;
      const end = Number(sub.end) || start;
      const dur = Math.max(0.05, end - start);
      const compact = text.replace(/\s+/g, '');
      const cps = compact.length / dur;
      sumCharsPerSec += cps;
      if (cps > maxCharsPerSec) maxCharsPerSec = cps;

      const dashes = (text.match(/——|—/g) || []).length;
      emDashCount += dashes;

      const label = `${scene.id || 'scene'}#${i + 1}`;
      const isCjk = /[\u3400-\u9FFF\uF900-\uFAFF]/.test(text);
      const lineLimit = isCjk ? 20 : 48;
      for (const line of text.split(/\r?\n/)) {
        if (line.trim().length > lineLimit) {
          warnings.push(`[${label}] subtitle line too long (${line.trim().length} > ${lineLimit} chars)`);
        }
      }
      if (cps > 5.5) {
        warnings.push(`[${label}] subtitle reading speed too fast (${round2(cps)} chars/s > 5.5 chars/s)`);
      }
      if (prevEnd !== null) {
        const gap = start - prevEnd;
        if (gap < -1e-4) {
          warnings.push(`[${label}] subtitle overlap (${round2(start)}s < prev end ${round2(prevEnd)}s)`);
        } else if (gap < 0.2 - 1e-4) {
          warnings.push(`[${label}] subtitle gap too tight (${round2(gap)}s < 0.2s)`);
        }
      }
      prevEnd = end;
    }
  }
  if (emDashCount > 3) {
    warnings.push(`Too many em-dashes across script (${emDashCount} > 3)`);
  }
  return {
    warnings,
    stats: {
      count,
      maxCharsPerSec: round2(maxCharsPerSec),
      avgCharsPerSec: count > 0 ? round2(sumCharsPerSec / count) : 0,
      emDashCount,
    },
  };
}

/**
 * Run subtitle static linter using schema.mjs `lintScriptSubtitles` when available,
 * with a compatible zero-dependency fallback.
 */
export function runSubtitleLint(project) {
  const fn = typeof schemaMod.lintScriptSubtitles === 'function'
    ? schemaMod.lintScriptSubtitles
    : fallbackLintScriptSubtitles;
  const raw = fn(project) || {};
  const warnings = Array.isArray(raw.warnings) ? raw.warnings.map(String) : [];
  const rawStats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  return {
    warnings,
    stats: {
      count: Number(rawStats.count) || 0,
      maxCharsPerSec: round2(Number(rawStats.maxCharsPerSec) || 0),
      avgCharsPerSec: round2(Number(rawStats.avgCharsPerSec) || 0),
      emDashCount: Number(rawStats.emDashCount) || 0,
    },
  };
}

async function probeVideoMetadata(mp4Path, ffprobeBin) {
  const stat = await fsPromises.stat(mp4Path);
  const { stdout } = await runProcess(ffprobeBin, [
    '-v', 'error', '-show_format', '-show_streams', '-print_format', 'json', mp4Path,
  ]);
  const info = JSON.parse(stdout || '{}');
  const streams = Array.isArray(info.streams) ? info.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video') || {};
  const aStream = streams.find((s) => s.codec_type === 'audio') || null;
  const duration = round3(Number(info.format?.duration) || Number(vStream.duration) || 0);
  const videoDuration = round3(Number(vStream.duration) || duration || 0);
  const rawAudioDur = aStream ? Number(aStream.duration) : NaN;
  const audioDuration = aStream
    ? (Number.isFinite(rawAudioDur) && rawAudioDur > 0 ? round3(rawAudioDur) : duration)
    : null;
  const fps = parseFraction(vStream.avg_frame_rate) || parseFraction(vStream.r_frame_rate) || 0;
  return {
    width: Number(vStream.width) || 0,
    height: Number(vStream.height) || 0,
    fps,
    duration,
    videoDuration,
    audioDuration,
    videoCodec: vStream.codec_name || 'unknown',
    audioCodec: aStream?.codec_name || null,
    hasAudio: Boolean(aStream),
    sizeBytes: stat.size,
    bitRate: Number(info.format?.bit_rate) || 0,
  };
}

/**
 * Automated Visual & Audio QA Audit for a rendered MP4.
 * Supports `auditVideo(mp4Path, opts)`, `auditVideo({ mp4Path, ...opts })`, and `auditVideo({ videoPath, filmPath, ...opts })`.
 * Technical profile (default): objective visual + audio defects only, score: null.
 * douyin-knowledge profile: adds accent FLOOD (>6% dark / >10% paper), 0-3s HOOK, >3s static hold, Seam Gate & subtitle lint.
 */
export async function auditVideo(mp4PathOrOpts, maybeOpts = {}) {
  const opts = typeof mp4PathOrOpts === 'string'
    ? { ...(maybeOpts || {}), mp4Path: mp4PathOrOpts }
    : (mp4PathOrOpts || {});
  const {
    mp4Path,
    videoPath,
    filmPath,
    ffmpegBin,
    ffprobeBin,
    sampleFps,
    rgbSampleFps,
    script,
    profile,
    minFreezeSec,
    blackPixTh,
    allowRanges,
    expectAudio = true,
  } = opts;

  const targetVideo = mp4Path || videoPath;
  if (!targetVideo || typeof targetVideo !== 'string') {
    throw new Error('auditVideo requires a valid mp4Path or videoPath');
  }
  const absPath = path.resolve(targetVideo);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Video file not found: ${absPath}`);
  }
  const auditProfile = resolveAuditProfile(profile, { script });
  const isDouyinProfile = auditProfile === 'douyin-knowledge';

  const effMinFreezeSec = Number.isFinite(Number(minFreezeSec)) && Number(minFreezeSec) > 0
    ? Number(minFreezeSec)
    : (isDouyinProfile ? 1.5 : 2.5);
  const effBlackPixTh = Number.isFinite(Number(blackPixTh)) && Number(blackPixTh) >= 0 && Number(blackPixTh) <= 1
    ? Number(blackPixTh)
    : 0.06;

  const userAllowRanges = parseAllowRanges(allowRanges);

  const bin = ffmpegBin || checkAudioTools()?.ffmpeg || 'ffmpeg';
  const probeBin = ffprobeBin || resolveFfprobeBin(bin);

  const [metadata, loadedFilm] = await Promise.all([
    probeVideoMetadata(absPath, probeBin),
    filmPath ? loadFilmModule(filmPath) : Promise.resolve(null),
  ]);

  const filmRawMeta = loadedFilm?.module?.meta && typeof loadedFilm.module.meta === 'object'
    ? loadedFilm.module.meta
    : {};
  const filmAudio = loadedFilm?.module?.audio && typeof loadedFilm.module.audio === 'object'
    ? loadedFilm.module.audio
    : null;
  const filmAllowStatic = parseAllowRanges(filmRawMeta.allowStaticRanges);
  const filmSilenceWindows = parseAllowRanges(filmAudio?.silenceWindows);

  const visualAllowRanges = mergeAllowRanges([...userAllowRanges, ...filmAllowStatic]);
  const audioAllowRanges = mergeAllowRanges([...userAllowRanges, ...filmSilenceWindows]);

  const effSampleFps = Number.isFinite(Number(sampleFps)) && Number(sampleFps) > 0
    ? Number(sampleFps)
    : Math.min(60, Math.max(1, Math.round(metadata.fps || 30)));
  const sw = 64;
  const grayAspect = metadata.width > 0 && metadata.height > 0 ? metadata.height / metadata.width : 9 / 16;
  const sh = Math.max(36, Math.min(128, Math.round(sw * grayAspect)));
  const frameBytes = sw * sh;

  const effRgbFps = Number.isFinite(Number(rgbSampleFps)) && Number(rgbSampleFps) > 0 ? Number(rgbSampleFps) : 2;
  const rgbWidth = 160;
  const aspectRatio = metadata.width > 0 && metadata.height > 0 ? metadata.height / metadata.width : 9 / 16;
  const rawRgbH = Math.round(rgbWidth * aspectRatio);
  const rgbHeight = Math.max(64, Math.min(320, rawRgbH % 2 === 0 ? rawRgbH : rawRgbH + 1));

  // Run ffmpeg passes + optional script loading concurrently for speed
  const scriptPromise = isDouyinProfile && script
    ? (async () => {
      if (typeof script === 'string') {
        const absScript = path.resolve(script);
        if (!fs.existsSync(absScript)) throw new Error(`Script file not found: ${absScript}`);
        const plan = await schemaMod.loadStoryboardFile(absScript);
        return {
          scriptLint: { script: absScript, ...runSubtitleLint(plan) },
          seamGate: checkSeamGate(plan),
        };
      }
      return {
        scriptLint: { script: null, ...runSubtitleLint(script) },
        seamGate: checkSeamGate(script),
      };
    })()
    : Promise.resolve(null);

  const rgbPromise = isDouyinProfile
    ? runProcess(bin, [
      '-hide_banner', '-loglevel', 'error', '-i', absPath,
      '-vf', `fps=${effRgbFps},scale=${rgbWidth}:${rgbHeight}:flags=area,format=rgb24`,
      '-an', '-f', 'rawvideo', 'pipe:1',
    ], { collectStdoutBuffer: true })
    : Promise.resolve(null);

  const audioPromise = metadata.hasAudio
    ? runProcess(bin, [
      '-hide_banner', '-i', absPath,
      '-vn', '-af', 'volumedetect,silencedetect=n=-50dB:d=1.5',
      '-f', 'null', '-',
    ])
    : Promise.resolve(null);

  const [detectRes, grayRes, rgbRes, audioRes, scriptAnalysis] = await Promise.all([
    // Pass 1: blackdetect + freezedetect
    runProcess(bin, [
      '-hide_banner', '-i', absPath,
      '-vf', `blackdetect=d=0.35:pix_th=${effBlackPixTh},freezedetect=n=0.002:d=${effMinFreezeSec}`,
      '-an', '-f', 'null', '-',
    ]),
    // Pass 2: aspect-aware grayscale sampling for luma stats & structural pop detection
    runProcess(bin, [
      '-hide_banner', '-loglevel', 'error', '-i', absPath,
      '-vf', `fps=${effSampleFps},scale=${sw}:${sh}:flags=area,format=gray`,
      '-an', '-f', 'rawvideo', 'pipe:1',
    ], { collectStdoutBuffer: true }),
    // Pass 3: lightweight 2fps RGB24 thumbnail scan (douyin-knowledge only)
    rgbPromise,
    // Pass 4: lightweight ffmpeg audio QA (volumedetect + silencedetect) when audio exists
    audioPromise,
    scriptPromise,
  ]);

  const rawDarkSegments = parseBlackDetect(detectRes.stderr);
  const rawFrozenSegments = parseFreezeDetect(detectRes.stderr, metadata.duration);
  const darkSegments = filterAllowedSegments(rawDarkSegments, visualAllowRanges);
  const frozenSegments = filterAllowedSegments(rawFrozenSegments, visualAllowRanges);

  const rawBuf = grayRes.stdout;
  const sampledFrames = Math.floor(rawBuf.length / frameBytes);
  const lumaSeries = new Float32Array(sampledFrames);
  let sumLuma = 0;
  let minLuma = sampledFrames > 0 ? 255 : 0;
  let maxLuma = 0;
  let sumMotion = 0;

  for (let f = 0; f < sampledFrames; f++) {
    const base = f * frameBytes;
    let s = 0;
    let diff = 0;
    for (let p = 0; p < frameBytes; p++) {
      const v = rawBuf[base + p];
      s += v;
      if (f > 0) diff += Math.abs(v - rawBuf[base - frameBytes + p]);
    }
    const mean = s / frameBytes;
    lumaSeries[f] = mean;
    sumLuma += mean;
    if (mean < minLuma) minLuma = mean;
    if (mean > maxLuma) maxLuma = mean;
    if (f > 0) sumMotion += diff / frameBytes;
  }

  const cutRanges = parseCutRanges(filmRawMeta.cuts);
  const popAllowRanges = mergeAllowRanges([...visualAllowRanges, ...cutRanges]);
  const singleFramePops = detectStructuralPops(rawBuf, sw, sh, effSampleFps)
    .filter((pop) => !popAllowRanges.some(
      (r) => pop.time >= r.start - 1 / effSampleFps && pop.time <= r.end,
    ));

  const scriptLint = scriptAnalysis?.scriptLint || null;
  const seamGate = scriptAnalysis?.seamGate || null;

  // Anti-Slop Pass 3 analysis (douyin-knowledge profile only)
  const floodRes = isDouyinProfile
    ? analyzeFloodFrames(rgbRes.stdout, rgbWidth, rgbHeight, effRgbFps)
    : null;
  const hookRes = isDouyinProfile
    ? analyzeHookQuality(rgbRes.stdout, rgbWidth, rgbHeight, effRgbFps)
    : null;
  const staticHoldRes = isDouyinProfile
    ? analyzeStaticHold(rgbRes.stdout, rgbWidth, rgbHeight, effRgbFps, {
      maxStaticSec: 3.0,
      frozenSegments,
      totalDuration: metadata.duration,
    })
    : null;
  const floodFrames = floodRes ? floodRes.floodFrames : [];
  const hookIssues = hookRes ? hookRes.hookIssues : [];
  const hookStats = hookRes ? hookRes.hookStats : null;
  const staticOver3sSegments = staticHoldRes ? staticHoldRes.staticSegments : [];

  // Audio QA pass metrics
  let audioMetrics = {
    hasAudio: false,
    duration: null,
    meanVolumeDb: null,
    maxVolumeDb: null,
    silentSegments: [],
  };
  if (metadata.hasAudio && audioRes) {
    const vol = parseVolumeDetect(audioRes.stderr);
    const rawSilent = parseSilenceDetect(audioRes.stderr, metadata.audioDuration || metadata.duration);
    const silentSegments = filterAllowedSegments(rawSilent, audioAllowRanges);
    audioMetrics = {
      hasAudio: true,
      duration: metadata.audioDuration,
      meanVolumeDb: vol.meanVolumeDb,
      maxVolumeDb: vol.maxVolumeDb,
      silentSegments,
    };
  }

  // Assemble standardized issues (and legacy score for douyin-knowledge only)
  const issues = [];
  let penalty = 0;

  if (darkSegments.length > 0) {
    const totalDark = round3(darkSegments.reduce((acc, s) => acc + s.duration, 0));
    penalty += Math.min(40, darkSegments.length * 15 + Math.round(totalDark * 5));
    const spans = darkSegments.map((s) => `${s.start}s-${s.end}s (${s.duration}s)`).join(', ');
    issues.push(makeIssue({
      code: 'DARK_SEGMENTS',
      severity: totalDark >= 1.5 ? 'error' : 'warn',
      t: darkSegments[0].start,
      times: darkSegments.map((s) => s.start),
      message: `Detected ${darkSegments.length} dark/black segment(s) totaling ${totalDark}s: ${spans}`,
      fix: 'Inspect scene visibility/alpha/background during these dark windows, or allow intentional dark cards via --allow-ranges / meta.allowStaticRanges.',
      segments: darkSegments,
    }));
  }

  if (frozenSegments.length > 0) {
    const totalFrozen = round3(frozenSegments.reduce((acc, s) => acc + s.duration, 0));
    penalty += Math.min(35, frozenSegments.length * 12 + Math.round(totalFrozen * 3));
    const spans = frozenSegments.map((s) => `${s.start}s-${s.end}s (${s.duration}s)`).join(', ');
    issues.push(makeIssue({
      code: 'FROZEN_SEGMENTS',
      severity: totalFrozen >= 4 ? 'error' : 'warn',
      t: frozenSegments[0].start,
      times: frozenSegments.map((s) => s.start),
      message: `Detected ${frozenSegments.length} frozen/static segment(s) totaling ${totalFrozen}s: ${spans}`,
      fix: 'Add subtle continuous motion or shorten static holds; if intentional (e.g. compliance card), declare meta.allowStaticRanges or pass --allow-ranges.',
      segments: frozenSegments,
    }));
  }

  if (isDouyinProfile && staticOver3sSegments.length > 0) {
    const maxStatic = round3(Math.max(...staticOver3sSegments.map((s) => s.duration)));
    penalty += Math.min(25, staticOver3sSegments.length * 10 + Math.round(Math.max(0, maxStatic - 3) * 3));
    const spans = staticOver3sSegments.map((s) => `${s.start}s-${s.end}s (${s.duration}s)`).join(', ');
    issues.push(makeIssue({
      code: 'STATIC_OVER_3S',
      severity: maxStatic >= 4.5 ? 'error' : 'warn',
      t: staticOver3sSegments[0].start,
      times: staticOver3sSegments.map((s) => s.start),
      message: `Detected ${staticOver3sSegments.length} static hold segment(s) >3s (max ${maxStatic}s): ${spans}`,
      fix: 'Break static holds exceeding 3s with kinetic motion, camera drift, or a visual cut.',
      segments: staticOver3sSegments,
    }));
  }

  if (singleFramePops.length > 0) {
    penalty += Math.min(30, singleFramePops.length * 12);
    const timesStr = singleFramePops.map((p) => `${p.time}s${p.kind && p.kind !== 'pop' ? ` (${p.kind})` : ''} (Δluma ${p.deltaLuma > 0 ? '+' : ''}${p.deltaLuma}, MAD ${p.madIn ?? '?'})`).join(', ');
    issues.push(makeIssue({
      code: 'SINGLE_FRAME_POPS',
      severity: 'error',
      t: singleFramePops[0].time,
      times: singleFramePops.map((p) => p.time),
      message: `Detected ${singleFramePops.length} sudden 1-2 frame structural pop(s): ${timesStr}`,
      fix: 'Inspect render(t) around these timestamps for 1-2 frame flashes, scene bleed, or stale compositor frames. Declare intentional flash cuts via meta.cuts or --allow-ranges.',
      events: singleFramePops,
    }));
  }

  // Objective audio QA issues
  if (audioMetrics.hasAudio) {
    if (
      Number.isFinite(metadata.audioDuration)
      && Number.isFinite(metadata.videoDuration)
      && metadata.videoDuration > 0
      && Math.abs(metadata.audioDuration - metadata.videoDuration) > 0.5
    ) {
      const drift = round3(Math.abs(metadata.audioDuration - metadata.videoDuration));
      const driftT = round3(Math.min(metadata.audioDuration, metadata.videoDuration));
      issues.push(makeIssue({
        code: 'AV_DURATION_DRIFT',
        severity: 'warn',
        t: driftT,
        times: [driftT],
        message: `Audio/video duration drift of ${drift}s (video=${metadata.videoDuration}s, audio=${metadata.audioDuration}s)`,
        fix: 'Align audio timeline length with video duration so audio and video streams match within 0.5s.',
      }));
    }

    if (audioMetrics.maxVolumeDb !== null) {
      const checkDur = audioMetrics.duration || metadata.duration;
      if (audioMetrics.maxVolumeDb <= -80) {
        if (!isSpanCoveredByRanges(0, checkDur, audioAllowRanges)) {
          issues.push(makeIssue({
            code: 'AUDIO_ALL_SILENT',
            severity: 'warn',
            t: 0,
            times: [0],
            message: `Audio stream is effectively silent (max_volume=${audioMetrics.maxVolumeDb} dB <= -80 dB)`,
            fix: 'Check audio track synthesis/mixing, remove empty audio stream, or declare intentional silence via audio.silenceWindows / --allow-ranges.',
          }));
        }
      } else if (audioMetrics.maxVolumeDb < -24) {
        issues.push(makeIssue({
          code: 'AUDIO_UNDER_LEVEL',
          severity: 'warn',
          t: 0,
          times: [0],
          message: `Audio peak level is under-leveled (max_volume=${audioMetrics.maxVolumeDb} dB < -24 dB)`,
          fix: 'Increase track gain or configure audio.master.targetLufs so peak audio sits cleanly above -24 dB.',
        }));
      } else if (audioMetrics.maxVolumeDb >= -0.1) {
        issues.push(makeIssue({
          code: 'AUDIO_CLIPPING',
          severity: 'warn',
          t: 0,
          times: [0],
          message: `Audio peak is at/near full scale (max_volume=${audioMetrics.maxVolumeDb} dB >= -0.1 dB), risking clipping`,
          fix: 'Lower track gain or set audio.master.truePeakDb (e.g. -1.0) to keep headroom below 0 dBFS.',
        }));
      }
    }
  }

  // Film composition checks (when --film <film.mjs> is supplied)
  if (loadedFilm) {
    const declaredDuration = filmRawMeta.duration;
    if (typeof declaredDuration === 'number' && Number.isFinite(declaredDuration) && declaredDuration > 0) {
      const durDrift = round3(Math.abs(metadata.duration - declaredDuration));
      if (durDrift > 0.5) {
        issues.push(makeIssue({
          code: 'DURATION_MISMATCH',
          severity: 'warn',
          t: round3(metadata.duration),
          times: [round3(metadata.duration)],
          message: `MP4 duration (${metadata.duration}s) differs from film meta.duration (${declaredDuration}s) by ${durDrift}s`,
          fix: 'Re-render the MP4 to match film meta.duration, or update meta.duration to match the intended length.',
        }));
      }
    }
    const declaredTracks = Array.isArray(filmAudio?.tracks) ? filmAudio.tracks : [];
    if (expectAudio && declaredTracks.length > 0 && !metadata.hasAudio) {
      issues.push(makeIssue({
        code: 'MISSING_AUDIO_STREAM',
        severity: 'error',
        t: 0,
        times: [0],
        message: `Film declares ${declaredTracks.length} audio track(s) but MP4 contains no audio stream`,
        fix: 'Re-render without --no-audio and verify ffmpeg audio muxing succeeded.',
      }));
    }
  }

  if (isDouyinProfile && floodFrames.length > 0) {
    penalty += Math.min(25, floodFrames.length * 4 + (floodRes.consecutiveMax >= 2 ? 6 : 0));
    const sampleSpans = floodFrames
      .slice(0, 6)
      .map((f) => `${f.time}s (${f.percent}%>${f.thresholdPercent}%)`)
      .join(', ');
    const more = floodFrames.length > 6 ? ` (+${floodFrames.length - 6} more)` : '';
    issues.push(makeIssue({
      code: 'FLOOD',
      severity: floodRes.consecutiveMax >= 2 || floodRes.maxSatRatio > 0.15 ? 'error' : 'warn',
      t: floodFrames[0].time,
      times: floodFrames.map((f) => f.time),
      message: `Accent saturation flood on ${floodFrames.length}/${floodRes.sampledFrames} frame(s) (peak ${round2(floodRes.maxSatRatio * 100)}%): ${sampleSpans}${more}`,
      fix: 'Reduce high-saturation accent fill area below threshold (6% dark worlds / 10% paper worlds).',
      frames: floodFrames,
    }));
  }

  if (isDouyinProfile && hookIssues.length > 0) {
    penalty += Math.min(25, hookIssues.length * 10);
    const hasErr = hookIssues.some((h) => h.severity === 'error') || hookIssues.length >= 2;
    issues.push(makeIssue({
      code: 'HOOK',
      severity: hasErr ? 'error' : 'warn',
      t: hookIssues[0]?.time ?? 0,
      times: hookIssues.map((h) => h.time ?? 0),
      message: `First-3s hook issue(s): ${hookIssues.map((h) => h.message).join('; ')}`,
      fix: 'Ensure the opening 0-3s display immediate visual structure and clear motion.',
      events: hookIssues,
    }));
  }

  if (isDouyinProfile && scriptLint && scriptLint.warnings.length > 0) {
    penalty += Math.min(20, scriptLint.warnings.length * 4);
    const preview = scriptLint.warnings.slice(0, 3).join('; ');
    const more = scriptLint.warnings.length > 3 ? ` (+${scriptLint.warnings.length - 3} more)` : '';
    issues.push(makeIssue({
      code: 'SUBTITLE_LINT',
      severity: scriptLint.warnings.length >= 3 ? 'error' : 'warn',
      t: 0,
      times: [0],
      message: `Subtitle linter reported ${scriptLint.warnings.length} warning(s): ${preview}${more}`,
      fix: 'Shorten subtitle lines, keep reading speed <= 5.5 chars/s, and eliminate cue overlaps.',
      warnings: scriptLint.warnings,
      stats: scriptLint.stats,
    }));
  }

  if (isDouyinProfile && seamGate && seamGate.issues.length > 0) {
    const seamPenalty = Math.min(16, seamGate.issues.reduce((acc, it) => acc + (it.severity === 'error' ? 8 : 3), 0));
    penalty += seamPenalty;
    const preview = seamGate.issues.slice(0, 3).map((it) => `${it.code}: ${it.message}`).join('; ');
    const more = seamGate.issues.length > 3 ? ` (+${seamGate.issues.length - 3} more)` : '';
    issues.push(makeIssue({
      code: 'SEAM_GATE',
      severity: !seamGate.passed ? 'error' : 'warn',
      t: seamGate.issues[0]?.time ?? 0,
      times: seamGate.issues.map((it) => it.time ?? 0),
      message: `Seam Gate score ${seamGate.score}/100 (${seamGate.issues.length} issue(s)): ${preview}${more}`,
      fix: 'Resolve Seam Gate continuity errors between consecutive scenes.',
      seamIssues: seamGate.issues,
      score: seamGate.score,
      ledger: seamGate.ledger,
    }));
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  const score = isDouyinProfile ? Math.max(0, Math.min(100, 100 - penalty)) : null;

  return {
    file: absPath,
    film: loadedFilm ? loadedFilm.filmPath : null,
    ok: errors === 0,
    score,
    profile: auditProfile,
    summary: { errors, warnings },
    metadata,
    audioMetrics,
    stats: {
      sampledFrames,
      sampleFps: effSampleFps,
      avgLuma: sampledFrames > 0 ? round3(sumLuma / sampledFrames) : 0,
      minLuma: round3(minLuma),
      maxLuma: round3(maxLuma),
      avgMotion: sampledFrames > 1 ? round3(sumMotion / (sampledFrames - 1)) : 0,
      rgbSampledFrames: floodRes ? floodRes.sampledFrames : 0,
      rgbSampleFps: isDouyinProfile ? effRgbFps : 0,
      rgbSize: isDouyinProfile ? `${rgbWidth}x${rgbHeight}` : null,
      maxAccentRatio: floodRes ? floodRes.maxSatRatio : null,
      avgAccentRatio: floodRes ? floodRes.avgSatRatio : null,
      maxStaticHoldSec: staticHoldRes ? staticHoldRes.maxStaticHoldSec : null,
      hook: hookStats,
    },
    darkSegments,
    frozenSegments,
    staticOver3sSegments: isDouyinProfile ? staticOver3sSegments : [],
    singleFramePops,
    floodFrames: isDouyinProfile ? floodFrames : [],
    hookIssues: isDouyinProfile ? hookIssues : [],
    scriptLint: isDouyinProfile ? scriptLint : null,
    seamGate: isDouyinProfile ? seamGate : null,
    issues,
  };
}
