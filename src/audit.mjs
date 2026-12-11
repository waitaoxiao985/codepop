import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { checkAudioTools } from './audio/voiceover.mjs';
import * as schemaMod from './schema.mjs';
import { checkSeamGate } from './seam-gate.mjs';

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
  const fps = parseFraction(vStream.avg_frame_rate) || parseFraction(vStream.r_frame_rate) || 0;
  return {
    width: Number(vStream.width) || 0,
    height: Number(vStream.height) || 0,
    fps,
    duration,
    videoCodec: vStream.codec_name || 'unknown',
    audioCodec: aStream?.codec_name || null,
    hasAudio: Boolean(aStream),
    sizeBytes: stat.size,
    bitRate: Number(info.format?.bit_rate) || 0,
  };
}

/**
 * Automated Visual QA & Anti-Slop Audit for a rendered MP4.
 * Supports both `auditVideo(mp4Path, opts)` and `auditVideo({ mp4Path, ...opts })`.
 * Probes metadata, detects black/dark segments, frozen segments, 1-2 frame luma pops,
 * accent color FLOOD (>6% dark / >10% paper), 0-3s HOOK quality, and optional script subtitle lint.
 */
export async function auditVideo(mp4PathOrOpts, maybeOpts = {}) {
  const opts = typeof mp4PathOrOpts === 'string'
    ? { ...(maybeOpts || {}), mp4Path: mp4PathOrOpts }
    : (mp4PathOrOpts || {});
  const { mp4Path, ffmpegBin, ffprobeBin, sampleFps, rgbSampleFps, script, profile } = opts;

  if (!mp4Path || typeof mp4Path !== 'string') {
    throw new Error('auditVideo requires a valid mp4Path');
  }
  const absPath = path.resolve(mp4Path);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Video file not found: ${absPath}`);
  }
  const auditProfile = resolveAuditProfile(profile, { script });
  const isDouyinProfile = auditProfile === 'douyin-knowledge';

  const bin = ffmpegBin || checkAudioTools()?.ffmpeg || 'ffmpeg';
  const probeBin = ffprobeBin || resolveFfprobeBin(bin);
  const metadata = await probeVideoMetadata(absPath, probeBin);

  const effSampleFps = Number.isFinite(Number(sampleFps)) && Number(sampleFps) > 0
    ? Number(sampleFps)
    : metadata.duration > 0 && metadata.duration <= 20
      ? Math.min(30, Math.max(10, Math.round(metadata.fps || 30)))
      : 15;
  const sw = 64;
  const sh = 36;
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

  const [detectRes, grayRes, rgbRes, scriptAnalysis] = await Promise.all([
    // Pass 1: blackdetect + freezedetect
    runProcess(bin, [
      '-hide_banner', '-i', absPath,
      '-vf', 'blackdetect=d=0.35:pix_th=0.06,freezedetect=n=0.002:d=1.5',
      '-an', '-f', 'null', '-',
    ]),
    // Pass 2: fast 64x36 grayscale sampling for luma stats & single-frame pop detection
    runProcess(bin, [
      '-hide_banner', '-loglevel', 'error', '-i', absPath,
      '-vf', `fps=${effSampleFps},scale=${sw}:${sh}:flags=area,format=gray`,
      '-an', '-f', 'rawvideo', 'pipe:1',
    ], { collectStdoutBuffer: true }),
    // Pass 3: lightweight 2fps RGB24 thumbnail scan for FLOOD & 0-3s HOOK checks
    runProcess(bin, [
      '-hide_banner', '-loglevel', 'error', '-i', absPath,
      '-vf', `fps=${effRgbFps},scale=${rgbWidth}:${rgbHeight}:flags=area,format=rgb24`,
      '-an', '-f', 'rawvideo', 'pipe:1',
    ], { collectStdoutBuffer: true }),
    scriptPromise,
  ]);

  const darkSegments = parseBlackDetect(detectRes.stderr);
  const frozenSegments = parseFreezeDetect(detectRes.stderr, metadata.duration);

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

  const singleFramePops = detectSingleFramePops(lumaSeries, effSampleFps);

  const scriptLint = scriptAnalysis?.scriptLint || null;
  const seamGate = scriptAnalysis?.seamGate || null;

  // Anti-Slop Pass 3 analysis
  const floodRes = analyzeFloodFrames(rgbRes.stdout, rgbWidth, rgbHeight, effRgbFps);
  const hookRes = analyzeHookQuality(rgbRes.stdout, rgbWidth, rgbHeight, effRgbFps);
  const staticHoldRes = analyzeStaticHold(rgbRes.stdout, rgbWidth, rgbHeight, effRgbFps, {
    maxStaticSec: 3.0,
    frozenSegments,
    totalDuration: metadata.duration,
  });
  const { floodFrames } = floodRes;
  const { hookIssues, hookStats } = hookRes;
  const staticOver3sSegments = staticHoldRes.staticSegments;

  // Assemble actionable issues & QA score (0..100)
  const issues = [];
  let penalty = 0;

  if (darkSegments.length > 0) {
    const totalDark = round3(darkSegments.reduce((acc, s) => acc + s.duration, 0));
    penalty += Math.min(40, darkSegments.length * 15 + Math.round(totalDark * 5));
    const spans = darkSegments.map((s) => `${s.start}s-${s.end}s (${s.duration}s)`).join(', ');
    issues.push({
      code: 'DARK_SEGMENTS',
      severity: totalDark >= 1.5 ? 'error' : 'warn',
      message: `Detected ${darkSegments.length} dark/black segment(s) totaling ${totalDark}s: ${spans}`,
      segments: darkSegments,
    });
  }

  if (frozenSegments.length > 0) {
    const totalFrozen = round3(frozenSegments.reduce((acc, s) => acc + s.duration, 0));
    penalty += Math.min(35, frozenSegments.length * 12 + Math.round(totalFrozen * 3));
    const spans = frozenSegments.map((s) => `${s.start}s-${s.end}s (${s.duration}s)`).join(', ');
    issues.push({
      code: 'FROZEN_SEGMENTS',
      severity: totalFrozen >= 4 ? 'error' : 'warn',
      message: `Detected ${frozenSegments.length} frozen/static segment(s) totaling ${totalFrozen}s: ${spans}`,
      segments: frozenSegments,
    });
  }

  if (isDouyinProfile && staticOver3sSegments.length > 0) {
    const maxStatic = round3(Math.max(...staticOver3sSegments.map((s) => s.duration)));
    penalty += Math.min(25, staticOver3sSegments.length * 10 + Math.round(Math.max(0, maxStatic - 3) * 3));
    const spans = staticOver3sSegments.map((s) => `${s.start}s-${s.end}s (${s.duration}s)`).join(', ');
    issues.push({
      code: 'STATIC_OVER_3S',
      severity: maxStatic >= 4.5 ? 'error' : 'warn',
      message: `Detected ${staticOver3sSegments.length} static hold segment(s) >3s (max ${maxStatic}s): ${spans}`,
      segments: staticOver3sSegments,
    });
  }

  if (singleFramePops.length > 0) {
    penalty += Math.min(30, singleFramePops.length * 12);
    const times = singleFramePops.map((p) => `${p.time}s (Δluma ${p.deltaLuma > 0 ? '+' : ''}${p.deltaLuma})`).join(', ');
    issues.push({
      code: 'SINGLE_FRAME_POPS',
      severity: 'error',
      message: `Detected ${singleFramePops.length} sudden 1-2 frame luma pop(s): ${times}`,
      events: singleFramePops,
    });
  }

  if (isDouyinProfile && floodFrames.length > 0) {
    penalty += Math.min(25, floodFrames.length * 4 + (floodRes.consecutiveMax >= 2 ? 6 : 0));
    const sampleSpans = floodFrames
      .slice(0, 6)
      .map((f) => `${f.time}s (${f.percent}%>${f.thresholdPercent}%)`)
      .join(', ');
    const more = floodFrames.length > 6 ? ` (+${floodFrames.length - 6} more)` : '';
    issues.push({
      code: 'FLOOD',
      severity: floodRes.consecutiveMax >= 2 || floodRes.maxSatRatio > 0.15 ? 'error' : 'warn',
      message: `Accent saturation flood on ${floodFrames.length}/${floodRes.sampledFrames} frame(s) (peak ${round2(floodRes.maxSatRatio * 100)}%): ${sampleSpans}${more}`,
      frames: floodFrames,
    });
  }

  if (isDouyinProfile && hookIssues.length > 0) {
    penalty += Math.min(25, hookIssues.length * 10);
    const hasErr = hookIssues.some((h) => h.severity === 'error') || hookIssues.length >= 2;
    issues.push({
      code: 'HOOK',
      severity: hasErr ? 'error' : 'warn',
      message: `First-3s hook issue(s): ${hookIssues.map((h) => h.message).join('; ')}`,
      events: hookIssues,
    });
  }

  if (isDouyinProfile && scriptLint && scriptLint.warnings.length > 0) {
    penalty += Math.min(20, scriptLint.warnings.length * 4);
    const preview = scriptLint.warnings.slice(0, 3).join('; ');
    const more = scriptLint.warnings.length > 3 ? ` (+${scriptLint.warnings.length - 3} more)` : '';
    issues.push({
      code: 'SUBTITLE_LINT',
      severity: scriptLint.warnings.length >= 3 ? 'error' : 'warn',
      message: `Subtitle linter reported ${scriptLint.warnings.length} warning(s): ${preview}${more}`,
      warnings: scriptLint.warnings,
      stats: scriptLint.stats,
    });
  }

  if (isDouyinProfile && seamGate && seamGate.issues.length > 0) {
    const seamPenalty = Math.min(16, seamGate.issues.reduce((acc, it) => acc + (it.severity === 'error' ? 8 : 3), 0));
    penalty += seamPenalty;
    const preview = seamGate.issues.slice(0, 3).map((it) => `${it.code}: ${it.message}`).join('; ');
    const more = seamGate.issues.length > 3 ? ` (+${seamGate.issues.length - 3} more)` : '';
    issues.push({
      code: 'SEAM_GATE',
      severity: !seamGate.passed ? 'error' : 'warn',
      message: `Seam Gate score ${seamGate.score}/100 (${seamGate.issues.length} issue(s)): ${preview}${more}`,
      seamIssues: seamGate.issues,
      score: seamGate.score,
      ledger: seamGate.ledger,
    });
  }

  const score = Math.max(0, Math.min(100, 100 - penalty));

  return {
    file: absPath,
    ok: issues.length === 0,
    score,
    profile: auditProfile,
    metadata,
    stats: {
      sampledFrames,
      sampleFps: effSampleFps,
      avgLuma: sampledFrames > 0 ? round3(sumLuma / sampledFrames) : 0,
      minLuma: round3(minLuma),
      maxLuma: round3(maxLuma),
      avgMotion: sampledFrames > 1 ? round3(sumMotion / (sampledFrames - 1)) : 0,
      rgbSampledFrames: floodRes.sampledFrames,
      rgbSampleFps: effRgbFps,
      rgbSize: `${rgbWidth}x${rgbHeight}`,
      maxAccentRatio: floodRes.maxSatRatio,
      avgAccentRatio: floodRes.avgSatRatio,
      maxStaticHoldSec: staticHoldRes.maxStaticHoldSec,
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
