import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadStoryboardFile, normalizeStoryboard, reflowTimeline } from './schema.mjs';
import { CdpBrowser, findBrowserExecutable } from './browser.mjs';
import { checkAudioTools, prepareAudioBundle } from './audio/voiceover.mjs';
import { buildContactSheet } from './audit.mjs';
import { isInsideDir, resolveAssetPath, resolveSafeFile, safeRemoveDir, sendFile } from './utils.mjs';
import {
  RENDER_ENGINES, WEBCODECS_BUILTIN_SCENES, pickAvcCodec, resolveWebCodecsBitrate,
  inspectWebCodecsEligibility, resolveRenderEngine, muxAnnexBToMp4,
} from './webcodecs.mjs';

export { RENDER_ENGINES, WEBCODECS_BUILTIN_SCENES, pickAvcCodec, resolveWebCodecsBitrate, inspectWebCodecsEligibility, resolveRenderEngine };

const WEB_DIR = fileURLToPath(new URL('./web', import.meta.url));
const LEGACY_DIR = fileURLToPath(new URL('./legacy', import.meta.url));
const VIDEO_PLATE_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const VIDEO_PLATE_VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.mkv']);

function readImageDimensions(filePath, fallbackW = 1080, fallbackH = 1920) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(65536);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const data = buf.subarray(0, bytesRead);
    // PNG
    if (data.length >= 24 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) {
      const w = data.readUInt32BE(16);
      const h = data.readUInt32BE(20);
      if (w > 0 && h > 0) return { width: w, height: h };
    }
    // JPEG
    if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
      let off = 2;
      while (off + 8 < data.length) {
        if (data[off] !== 0xff) { off += 1; continue; }
        while (off < data.length && data[off] === 0xff) off += 1;
        if (off >= data.length) break;
        const marker = data[off++];
        if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (off + 2 > data.length) break;
        const segLen = data.readUInt16BE(off);
        if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb)) {
          if (off + 7 <= data.length) {
            const h = data.readUInt16BE(off + 3);
            const w = data.readUInt16BE(off + 5);
            if (w > 0 && h > 0) return { width: w, height: h };
          }
          break;
        }
        if (segLen < 2) break;
        off += segLen;
      }
    }
    // WEBP
    if (data.length >= 30 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') {
      const chunk = data.toString('ascii', 12, 16);
      if (chunk === 'VP8X' && data.length >= 30) {
        const w = 1 + (data[24] | (data[25] << 8) | (data[26] << 16));
        const h = 1 + (data[27] | (data[28] << 8) | (data[29] << 16));
        if (w > 0 && h > 0) return { width: w, height: h };
      } else if (chunk === 'VP8 ' && data.length >= 30) {
        const w = data.readUInt16LE(26) & 0x3fff;
        const h = data.readUInt16LE(28) & 0x3fff;
        if (w > 0 && h > 0) return { width: w, height: h };
      } else if (chunk === 'VP8L' && data.length >= 25) {
        const bits = data.readUInt32LE(21);
        const w = (bits & 0x3fff) + 1;
        const h = ((bits >> 14) & 0x3fff) + 1;
        if (w > 0 && h > 0) return { width: w, height: h };
      }
    }
  } catch {}
  return { width: fallbackW, height: fallbackH };
}

function normalizeVideoPlateInput(rawPlate) {
  if (!rawPlate) return null;
  const obj = typeof rawPlate === 'string'
    ? { src: rawPlate.trim() }
    : (typeof rawPlate === 'object' ? rawPlate : null);
  if (!obj) return null;
  const src = typeof obj.src === 'string' ? obj.src.trim() : '';
  const resolvedSrc = typeof obj.resolvedSrc === 'string' ? obj.resolvedSrc.trim() : '';
  if (!src && !resolvedSrc) return null;
  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const startSec = Number.isFinite(Number(obj.startSec)) && Number(obj.startSec) >= 0 ? Number(obj.startSec) : 0;
  const opts = {
    startSec,
    fit: obj.fit === 'contain' || obj.fit === 'cover' ? obj.fit : 'cover',
  };
  if (obj.opacity !== undefined && Number.isFinite(Number(obj.opacity))) opts.opacity = clampNum(Number(obj.opacity), 0, 1);
  if (obj.blurPx !== undefined && Number.isFinite(Number(obj.blurPx)) && Number(obj.blurPx) >= 0) opts.blurPx = Number(obj.blurPx);
  if (obj.brightness !== undefined && Number.isFinite(Number(obj.brightness)) && Number(obj.brightness) > 0) opts.brightness = Number(obj.brightness);
  if (obj.contrast !== undefined && Number.isFinite(Number(obj.contrast)) && Number(obj.contrast) > 0) opts.contrast = Number(obj.contrast);
  if (obj.vignette !== undefined && Number.isFinite(Number(obj.vignette)) && Number(obj.vignette) >= 0) opts.vignette = clampNum(Number(obj.vignette), 0, 1);
  return { src, resolvedSrc, opts };
}

function resolvePlateSourceFile(effectiveBaseDir, src, resolvedSrc) {
  const absBase = path.resolve(effectiveBaseDir);
  if (src) {
    if (path.isAbsolute(src)) {
      const candidate = path.resolve(src);
      try {
        if (isInsideDir(absBase, candidate) && fs.statSync(candidate).isFile()) return candidate;
      } catch {}
    } else {
      const found = resolveAssetPath(absBase, src);
      if (found) return found;
    }
  }
  if (resolvedSrc) {
    const candidate = path.resolve(absBase, resolvedSrc);
    try {
      if (isInsideDir(absBase, candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch {}
  }
  return null;
}

function applyMotionBlurOverride(plan, motionBlur) {
  if (!plan || motionBlur === undefined || motionBlur === null) return plan;
  const existing = plan.meta?.motionBlur && typeof plan.meta.motionBlur === 'object' ? plan.meta.motionBlur : {};
  let nextMb;
  if (typeof motionBlur === 'boolean') {
    nextMb = {
      samples: 5,
      shutterAngle: 180,
      transitionsOnly: true,
      ...existing,
      enabled: motionBlur,
    };
  } else if (typeof motionBlur === 'object') {
    nextMb = {
      samples: 5,
      shutterAngle: 180,
      transitionsOnly: true,
      ...existing,
      ...motionBlur,
      enabled: motionBlur.enabled !== undefined ? Boolean(motionBlur.enabled) : true,
    };
  } else {
    return plan;
  }
  return { ...plan, meta: { ...(plan.meta || {}), motionBlur: nextMb } };
}

/**
 * Prepare deterministic `scene.videoPlate` runtimes before rendering:
 * - Static images (.png/.jpg/.jpeg/.webp): registered directly via /assets/ URL.
 * - Local videos (.mp4/.webm/.mov/.mkv): extracted upfront by ffmpeg at exact project fps
 *   into `tempDir/video-plates/<sceneId>/f_%05d.jpg` (zero async `<video>.currentTime` seek).
 */
export async function prepareVideoPlates(plan, { tempDir = null, baseDir = null, ffmpegBin = null } = {}) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const effectiveBaseDir = path.resolve(baseDir || plan?.baseDir || process.cwd());
  const projectFps = Math.max(1, Number(plan?.meta?.fps) || 30);
  const fallbackW = Number(plan?.meta?.width) || 1080;
  const fallbackH = Number(plan?.meta?.height) || 1920;

  const entries = [];
  let platesDir = null;
  let resolvedFfmpeg = ffmpegBin || null;
  const usedFolderNames = new Set();

  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    if (!scene || !scene.videoPlate) continue;
    const spec = normalizeVideoPlateInput(scene.videoPlate);
    if (!spec) continue;

    const absFile = resolvePlateSourceFile(effectiveBaseDir, spec.src, spec.resolvedSrc);
    if (!absFile) {
      throw new Error(`Video plate asset not found or outside project directory: "${spec.src || spec.resolvedSrc}" (scene "${scene.id || i}")`);
    }

    const ext = path.extname(absFile).toLowerCase();
    if (VIDEO_PLATE_IMAGE_EXTS.has(ext)) {
      const relFromBase = path.relative(effectiveBaseDir, absFile).replace(/\\/g, '/');
      const encodedRel = relFromBase.split('/').map(encodeURIComponent).join('/');
      const url = `/assets/${encodedRel}`;
      const dims = readImageDimensions(absFile, fallbackW, fallbackH);
      const runtime = {
        kind: 'image',
        baseUrl: url,
        url,
        frameCount: 1,
        fps: projectFps,
        startIndex: 0,
        width: dims.width,
        height: dims.height,
        ...spec.opts,
      };
      scene._videoPlateRuntime = runtime;
      entries.push({ sceneId: scene.id || `scene-${i}`, kind: 'image', sourcePath: absFile, runtime });
      continue;
    }

    if (VIDEO_PLATE_VIDEO_EXTS.has(ext)) {
      if (!tempDir) {
        throw new Error(`prepareVideoPlates requires tempDir when extracting video plate "${spec.src}" for scene "${scene.id || i}"`);
      }
      if (!resolvedFfmpeg) {
        resolvedFfmpeg = (await checkAudioTools())?.ffmpeg || 'ffmpeg';
      }
      if (!platesDir) {
        platesDir = path.join(tempDir, 'video-plates');
        await fsPromises.mkdir(platesDir, { recursive: true });
      }
      const rawId = String(scene.id || `scene-${i}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || `scene-${i}`;
      let folderName = rawId;
      if (usedFolderNames.has(folderName)) folderName = `${rawId}_${i}`;
      usedFolderNames.add(folderName);

      const sceneDir = path.join(platesDir, folderName);
      await fsPromises.mkdir(sceneDir, { recursive: true });

      const startSec = spec.opts.startSec || 0;
      const sceneDuration = Math.max(
        0.05,
        Number(scene.duration) || ((Number(scene.end) || 0) - (Number(scene.start) || 0)) || 3,
      );
      const ffmpegArgs = [
        '-y', '-loglevel', 'error',
        ...(startSec > 0 ? ['-ss', startSec.toFixed(4)] : []),
        '-i', absFile,
        '-t', sceneDuration.toFixed(4),
        '-vf', `fps=${projectFps}`,
        '-q:v', '3',
        '-start_number', '0',
        path.join(sceneDir, 'f_%05d.jpg'),
      ];
      await runCommandProcess(resolvedFfmpeg, ffmpegArgs);

      const frameFiles = (await fsPromises.readdir(sceneDir))
        .filter((f) => /^f_\d{5}\.jpg$/i.test(f))
        .sort();
      if (frameFiles.length === 0) {
        throw new Error(`ffmpeg extracted 0 frames from videoPlate "${spec.src}" for scene "${scene.id || i}"`);
      }
      const dims = readImageDimensions(path.join(sceneDir, frameFiles[0]), fallbackW, fallbackH);
      const baseUrl = `/__plates__/${encodeURIComponent(folderName)}/`;
      const runtime = {
        kind: 'sequence',
        baseUrl,
        frameCount: frameFiles.length,
        fps: projectFps,
        startIndex: 0,
        width: dims.width,
        height: dims.height,
        ...spec.opts,
      };
      scene._videoPlateRuntime = runtime;
      entries.push({ sceneId: scene.id || `scene-${i}`, kind: 'sequence', sourcePath: absFile, outDir: sceneDir, runtime });
      continue;
    }

    throw new Error(`Unsupported videoPlate file extension "${ext}" for "${spec.src}" (scene "${scene.id || i}")`);
  }

  return { plan, platesDir, count: entries.length, entries };
}

function startStaticServer({ webDir, baseDir, platesDir = null, onChunk = null, onProgressPost = null }) {
  const sendText = (res, code, msg) => {
    res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(msg);
  };
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'POST' && pathname === '/__wc_chunk' && typeof onChunk === 'function') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', async () => {
        try {
          await onChunk(Buffer.concat(chunks));
          res.writeHead(204);
          res.end();
        } catch (err) {
          sendText(res, 500, err?.message || 'Chunk write error');
        }
      });
      req.on('error', () => sendText(res, 500, 'Upload stream error'));
      return;
    }
    if (req.method === 'POST' && pathname === '/__wc_progress' && typeof onProgressPost === 'function') {
      let body = '';
      req.on('data', (c) => { body += c.toString('utf8'); });
      req.on('end', () => {
        try { onProgressPost(JSON.parse(body)); } catch {}
        res.writeHead(204);
        res.end();
      });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method Not Allowed');
    let filePath = null;
    if (pathname.startsWith('/__plates__/')) {
      if (!platesDir) return sendText(res, 404, 'Not Found');
      let rel;
      try { rel = decodeURIComponent(pathname.slice(12)).replace(/^\/+/, ''); } catch {
        return sendText(res, 400, 'Bad Request');
      }
      filePath = resolveSafeFile(platesDir, rel);
    } else if (pathname.startsWith('/assets/')) {
      filePath = resolveAssetPath(baseDir, pathname.slice(8));
    } else if (pathname.startsWith('/legacy/')) {
      let rel;
      try { rel = decodeURIComponent(pathname.slice('/legacy/'.length)); } catch {
        return sendText(res, 400, 'Bad Request');
      }
      filePath = resolveSafeFile(LEGACY_DIR, rel);
    } else {
      let rel;
      try { rel = decodeURIComponent(pathname === '/' ? '/player.html' : pathname).replace(/^\/+/, ''); } catch {
        return sendText(res, 400, 'Bad Request');
      }
      filePath = resolveSafeFile(webDir, rel);
    }
    return filePath ? sendFile(req, res, filePath) : sendText(res, 404, 'Not Found');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      const { port } = server.address();
      resolve({
        server, port, baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => {
          server.closeAllConnections?.();
          server.close(() => done());
        }),
      });
    });
  });
}

function runCommandProcess(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.once('error', (err) => reject(new Error(`Failed to run ${exe}: ${err.message}`)));
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${exe} exited with code ${code}${stderr.trim() ? `:\n${stderr.trim()}` : ''}`));
    });
  });
}

function captureCommandOutput(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.once('error', (err) => reject(new Error(`Failed to run ${exe}: ${err.message}`)));
    child.once('close', (code) => {
      if (code === 0) resolve(`${stdout}\n${stderr}`);
      else reject(new Error(`${exe} exited with code ${code}${stderr.trim() ? `:\n${stderr.trim()}` : ''}`));
    });
  });
}

export const QUALITY_PRESETS = Object.freeze({
  draft: Object.freeze({ preset: 'ultrafast', crf: 28, audioBitrate: '128k' }),
  standard: Object.freeze({ preset: 'medium', crf: 16, audioBitrate: '192k' }),
  delivery: Object.freeze({ preset: 'slow', crf: 14, audioBitrate: '256k' }),
});

export const MAX_BROWSER_INSTANCES = 6;

export const HARDWARE_ENCODERS = Object.freeze({
  win32: Object.freeze(['h264_nvenc', 'h264_qsv', 'h264_amf']),
  darwin: Object.freeze(['h264_videotoolbox']),
  linux: Object.freeze(['h264_nvenc', 'h264_qsv', 'h264_vaapi']),
});

const HW_QUALITY_KNOBS = Object.freeze({
  h264_nvenc: Object.freeze({ draft: Object.freeze(['p1', '24']), standard: Object.freeze(['p4', '19']), delivery: Object.freeze(['p7', '16']) }),
  h264_qsv: Object.freeze({ draft: '26', standard: '20', delivery: '16' }),
  h264_amf: Object.freeze({ draft: '26', standard: '20', delivery: '16' }),
  h264_videotoolbox: Object.freeze({ draft: '50', standard: '65', delivery: '80' }),
});

function resolveQualityName(name) {
  return typeof name === 'string' && Object.hasOwn(QUALITY_PRESETS, name) ? name : 'standard';
}

export function resolveQualityPreset(name) {
  return QUALITY_PRESETS[resolveQualityName(name)];
}

export function parseAvailableEncoders(text) {
  const names = new Set();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const match = line.match(/^\s*[VAS][.A-Z]{5}\s+(\S+)/);
    if (match) names.add(match[1]);
  }
  return names;
}

export function pickHardwareEncoder(available, platform = process.platform) {
  if (!available) return null;
  const names = available instanceof Set ? available : new Set(
    Array.isArray(available) ? available : parseAvailableEncoders(String(available)),
  );
  return (HARDWARE_ENCODERS[platform] || []).find((name) => names.has(name)) || null;
}

export function resolveConcurrency(value, cpuCount = os.availableParallelism?.() || os.cpus().length) {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'auto') {
    const cores = Number.isFinite(Number(cpuCount)) && Number(cpuCount) > 0 ? Number(cpuCount) : 4;
    return Math.max(2, Math.min(4, Math.floor(cores / 4)));
  }
  if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.min(24, Math.max(1, Math.round(parsed)));
  }
  return 4;
}

export function buildVideoEncoderArgs({ encoder = 'libx264', qualityPreset = 'standard' } = {}) {
  const preset = resolveQualityPreset(qualityPreset);
  const qualityName = resolveQualityName(qualityPreset);
  switch (encoder) {
    case 'h264_nvenc': {
      const [nvPreset, cq] = HW_QUALITY_KNOBS.h264_nvenc[qualityName];
      return ['-c:v', 'h264_nvenc', '-preset', nvPreset, '-tune', 'hq', '-rc', 'vbr', '-cq', cq, '-b:v', '0'];
    }
    case 'h264_qsv':
      return ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', HW_QUALITY_KNOBS.h264_qsv[qualityName]];
    case 'h264_amf': {
      const qp = HW_QUALITY_KNOBS.h264_amf[qualityName];
      return ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', qp, '-qp_p', qp];
    }
    case 'h264_videotoolbox':
      return ['-c:v', 'h264_videotoolbox', '-q:v', HW_QUALITY_KNOBS.h264_videotoolbox[qualityName]];
    default:
      return ['-c:v', 'libx264', '-preset', preset.preset, '-crf', String(preset.crf), '-tune', 'animation'];
  }
}

function measureLoudness(ffmpegBin, wavPath) {
  return new Promise((resolve) => {
    const child = spawn(ffmpegBin, [
      '-hide_banner', '-nostats', '-i', wavPath,
      '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-',
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.once('error', () => resolve(null));
    child.once('close', (code) => {
      if (code !== 0) return resolve(null);
      const start = stderr.lastIndexOf('{');
      const end = stderr.lastIndexOf('}');
      if (start < 0 || end <= start) return resolve(null);
      try {
        const raw = JSON.parse(stderr.slice(start, end + 1));
        const measured = {};
        for (const key of ['input_i', 'input_tp', 'input_lra', 'input_thresh', 'target_offset']) {
          if (!Number.isFinite(Number(raw?.[key]))) return resolve(null);
          measured[key] = raw[key];
        }
        resolve(measured);
      } catch {
        resolve(null);
      }
    });
  });
}

function loudnormFilter(measured) {
  if (!measured) return 'loudnorm=I=-14:TP=-1.5:LRA=11';
  return `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=false:print_format=summary`;
}

function formatSrtTimestamp(seconds) {
  const totalMs = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 1000));
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(totalMs % 1000, 3)}`;
}

function stripCinemaMarkup(str) {
  return String(str || '').replace(/\{!?([^}]*)\}/g, '$1');
}

export function formatSrt(plan) {
  const blocks = [];
  let cueIndex = 1;
  for (const scene of plan?.scenes || []) {
    const start = Number.isFinite(scene.start) ? scene.start : 0;
    const dur = Number.isFinite(scene.duration) && scene.duration > 0 ? scene.duration : 1;
    const end = Number.isFinite(scene.end) && scene.end > start ? scene.end : start + dur;
    if (Array.isArray(scene?.subtitles) && scene.subtitles.length > 0) {
      for (const sub of scene.subtitles) {
        const zh = stripCinemaMarkup(sub?.text).trim();
        const en = typeof sub?.en === 'string' ? sub.en.trim() : '';
        const text = [zh, en].filter(Boolean).join('\n');
        if (!text) continue;
        const s0 = start + Math.max(0, Number(sub.start) || 0);
        const s1 = start + Math.max(Number(sub.start) || 0, Number(sub.end) || dur);
        blocks.push(`${cueIndex++}\n${formatSrtTimestamp(s0)} --> ${formatSrtTimestamp(s1)}\n${text}`);
      }
      continue;
    }
    const rawText = [scene?.caption, scene?.voiceover].find((v) => typeof v === 'string' && v.trim());
    if (!rawText) continue;
    const text = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n');
    blocks.push(`${cueIndex++}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${text}`);
  }
  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

export function computeSheetTimestamps(sheet, totalDuration) {
  const dur = Math.max(0.05, Number(totalDuration) || 0.05);
  const maxTime = Math.max(0, dur - 0.001);
  if (Array.isArray(sheet)) {
    const list = sheet.map(Number).filter((v) => Number.isFinite(v) && v >= 0);
    if (list.length === 0) throw new Error('sheet timestamps array must contain at least one non-negative number');
    return list.map((v) => Math.round(Math.min(v, maxTime) * 1000) / 1000);
  }
  const n = Math.round(Number(sheet));
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid sheet value "${sheet}": expected a positive integer or array of timestamps`);
  const count = Math.min(64, n);
  return Array.from({ length: count }, (_, i) => {
    const t = Math.min(maxTime, ((i + 0.5) / count) * dur);
    return Math.round(t * 1000) / 1000;
  });
}

export function computeMotionTimestamps(motion, totalDuration) {
  const dur = Math.max(0.05, Number(totalDuration) || 0.05);
  const maxTime = Math.max(0, dur - 0.001);
  let start, end, frames = 12;
  if (Array.isArray(motion) && motion.length >= 2) {
    start = Number(motion[0]);
    end = Number(motion[1]);
    if (motion[2] !== undefined) frames = Number(motion[2]);
  } else if (motion && typeof motion === 'object') {
    start = Number(motion.start);
    end = Number(motion.end);
    if (motion.frames !== undefined) frames = Number(motion.frames);
  } else {
    throw new Error('Invalid motion value: expected [t0, t1] or { start, end, frames? }');
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
    throw new Error(`Invalid motion range [${start}, ${end}]: expected 0 <= start <= end`);
  }
  const count = Math.max(2, Math.min(48, Math.round(Number.isFinite(frames) && frames > 0 ? frames : 12)));
  const s = Math.min(maxTime, Math.max(0, start));
  const e = Math.min(maxTime, Math.max(s, end));
  return Array.from({ length: count }, (_, i) => {
    const t = s + (i / (count - 1)) * (e - s);
    return Math.round(t * 1000) / 1000;
  });
}

function createMulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Fisher-Yates shuffle driven by a fixed 32-bit seed.
 */
export function seededShuffle(items, seed = 0xC0DE0001) {
  const arr = Array.from(items || []);
  const rand = createMulberry32(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Pick 6-8 deterministic timestamps covering opening, transitions (cuts), middle, and end.
 */
export function computeDeterminismTimestamps(plan, count = 8) {
  const dur = Math.max(0.05, Number(plan?.totalDuration) || 0.05);
  const fps = Math.max(1, Number(plan?.meta?.fps) || 30);
  const maxTime = Math.max(0, dur - 0.001);
  const targetCount = Math.max(2, Math.min(8, Math.round(Number(count) || 8)));
  const quantize = (sec) => {
    const clamped = Math.max(0, Math.min(maxTime, sec));
    const snapped = Math.round(clamped * fps) / fps;
    return Math.round(Math.min(maxTime, Math.max(0, snapped)) * 1000) / 1000;
  };

  const candidates = [];
  const pushUnique = (sec) => {
    const q = quantize(sec);
    if (!candidates.some((v) => Math.abs(v - q) < 0.015)) candidates.push(q);
  };

  // Start & end anchors
  pushUnique(0);
  pushUnique(Math.min(maxTime, Math.max(0.15, Math.min(0.6, dur * 0.08))));
  pushUnique(Math.max(0, maxTime - Math.min(0.25, dur * 0.05)));

  // Scene transitions (cuts) — prioritize points right inside transitions
  const rawCuts = Array.isArray(plan?.cuts) && plan.cuts.length > 0
    ? plan.cuts
    : Array.isArray(plan?.scenes)
      ? plan.scenes.slice(1).map((s) => Number(s.start)).filter(Number.isFinite)
      : [];
  const maxCutSamples = Math.min(3, Math.max(1, targetCount - 4));
  if (rawCuts.length > 0) {
    for (let k = 0; k < maxCutSamples; k++) {
      const cutIdx = Math.min(rawCuts.length - 1, Math.floor(((k + 0.5) * rawCuts.length) / maxCutSamples));
      const cut = rawCuts[cutIdx];
      pushUnique(Math.min(maxTime, cut + 0.12));
    }
  }

  // Fill remaining slots evenly across the timeline
  for (let slots = targetCount; candidates.length < targetCount && slots <= targetCount + 6; slots++) {
    for (let i = 1; i < slots && candidates.length < targetCount; i++) {
      pushUnique((i / slots) * dur);
    }
  }

  return candidates.slice(0, targetCount).sort((a, b) => a - b);
}

/**
 * Out-of-order byte-level determinism verifier (`--det`).
 * Seeks 6-8 timestamps in two distinct seeded random orders (Pass A and Pass B)
 * through the active rendering pipeline (WebCodecs or CDP), hashing each PNG frame with SHA-256.
 * Throws with detailed diff timestamps on any mismatch; prints `[det] PASS` when all match.
 */
export async function verifyDeterminism(scriptPathOrOpts, maybeOpts = {}) {
  const opts = typeof scriptPathOrOpts === 'string'
    ? { ...(maybeOpts || {}), storyboardPath: scriptPathOrOpts }
    : (scriptPathOrOpts || {});
  const {
    storyboardPath, rawStoryboard, plan: prebuiltPlan = null,
    beatEnergy: prebuiltBeatEnergy = null, bpm: prebuiltBpm = null,
    baseDir, aspect, fps, theme, style, bgm, noBgm = false, motionBlur = undefined,
    platesDir: prebuiltPlatesDir = null,
    enableVo = false, engine = 'auto', browserGpu = 'auto',
    sampleCount = 8, seedA = 0xC0DE0001, seedB = 0xC0DE0002,
    onProgress, silent = false, throwOnMismatch = true,
  } = opts;

  if (!prebuiltPlan && !rawStoryboard && !storyboardPath) {
    throw new Error('verifyDeterminism requires a scriptPath, storyboardPath, rawStoryboard, or plan');
  }

  let tempDir = null;
  let staticServer = null;
  let browser = null;
  let page = null;

  try {
    let finalPlan = prebuiltPlan;
    let beatEnergy = Array.isArray(prebuiltBeatEnergy) ? prebuiltBeatEnergy : null;
    let bpm = Number.isFinite(Number(prebuiltBpm)) ? Number(prebuiltBpm) : null;

    if (!finalPlan) {
      const resolvedBase = baseDir || (storyboardPath ? path.dirname(path.resolve(storyboardPath)) : process.cwd());
      const plan = rawStoryboard
        ? normalizeStoryboard(rawStoryboard, { baseDir: resolvedBase, aspect, fps, theme, style, bgm, noBgm, motionBlur })
        : await loadStoryboardFile(storyboardPath, { baseDir, aspect, fps, theme, style, bgm, noBgm, motionBlur });
      tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-det-'));
      const audioBundle = await prepareAudioBundle(plan, { outDir: tempDir, enableVo, reflowTimeline, exportSfxOnly: false });
      finalPlan = audioBundle?.plan || plan;
      beatEnergy = Array.isArray(audioBundle?.beatEnergy) ? audioBundle.beatEnergy : [];
      bpm = audioBundle?.bpm || finalPlan?.meta?.bpm || 128;
    } else {
      beatEnergy = beatEnergy || [];
      bpm = bpm || finalPlan?.meta?.bpm || 128;
    }

    finalPlan = applyMotionBlurOverride(finalPlan, motionBlur);

    let activePlatesDir = prebuiltPlatesDir || null;
    const needsPlatePrep = (finalPlan?.scenes || []).some((s) => (
      s?.videoPlate && (!s._videoPlateRuntime || (s._videoPlateRuntime.kind === 'sequence' && !activePlatesDir))
    ));
    if (needsPlatePrep) {
      if (!tempDir) tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-det-'));
      const plateBundle = await prepareVideoPlates(finalPlan, { tempDir, baseDir: finalPlan.baseDir });
      activePlatesDir = plateBundle.platesDir || activePlatesDir;
    }

    const { width, height } = finalPlan.meta;
    const engineDecision = resolveRenderEngine(engine, finalPlan);
    const useWcPage = engineDecision.engine === 'webcodecs';
    const timestamps = computeDeterminismTimestamps(finalPlan, sampleCount);
    const indices = timestamps.map((_, i) => i);
    const orderA = seededShuffle(indices, seedA);
    let orderB = seededShuffle(indices, seedB);
    if (indices.length >= 2) {
      const sameOrder = orderA.every((v, i) => v === orderB[i]);
      if (sameOrder) orderB = [...orderA].reverse();
      if (orderB[0] === orderA[orderA.length - 1]) {
        orderB = [...orderB.slice(1), orderB[0]];
      }
    }

    onProgress?.({ phase: 'det', message: `Verifying determinism across ${timestamps.length} timestamps (${useWcPage ? 'webcodecs' : 'cdp'})...` });
    const detBrowserGpu = browserGpu === 'hardware' ? 'hardware' : 'software';
    staticServer = await startStaticServer({ webDir: WEB_DIR, baseDir: finalPlan.baseDir, platesDir: activePlatesDir });
    browser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width, height, browserGpu: detBrowserGpu });
    page = await browser.createPage({ width, height, deviceScaleFactor: 1 });

    const initPayloadJson = JSON.stringify({
      plan: finalPlan, beatEnergy, bpm, assetBaseUrl: '/assets/', overrideStyle: style || null,
    });

    let usedEngine = 'cdp';
    if (useWcPage) {
      await page.goto(`${staticServer.baseUrl}/webcodecs-player.html`);
      const wcRes = await page.evaluate(`(async () => {
        if (typeof window.__CODEPOP_WC_INIT__ !== 'function' || typeof window.__CODEPOP_SEEK__ !== 'function') {
          return { ok: false, error: 'webcodecs-player.html missing __CODEPOP_WC_INIT__ or __CODEPOP_SEEK__' };
        }
        return await window.__CODEPOP_WC_INIT__(${initPayloadJson});
      })()`);
      if (wcRes?.ok) {
        usedEngine = 'webcodecs';
      } else if (engine === 'webcodecs') {
        throw new Error(`WebCodecs determinism init failed: ${wcRes?.error || 'unknown error'}`);
      }
    }

    if (usedEngine !== 'webcodecs') {
      await page.goto(`${staticServer.baseUrl}/player.html`);
      const initResult = await page.evaluate(`(async () => {
        if (typeof window.__CODEPOP_INIT__ !== 'function') throw new Error('player.html did not expose window.__CODEPOP_INIT__');
        return await window.__CODEPOP_INIT__(${initPayloadJson});
      })()`);
      if (initResult && initResult.ok === false) {
        throw new Error(`Player initialization failed: ${initResult.error || 'unknown error'}`);
      }
    }

    const captureHash = async (t) => {
      await page.evaluate(`(async () => {
        await window.__CODEPOP_SEEK__(${t});
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      })()`);
      const pngBuf = await page.screenshot({ format: 'png', optimizeForSpeed: false });
      return crypto.createHash('sha256').update(pngBuf).digest('hex');
    };

    const hashesA = new Array(timestamps.length);
    const hashesB = new Array(timestamps.length);
    const totalSteps = timestamps.length * 2;
    let step = 0;

    for (const idx of orderA) {
      hashesA[idx] = await captureHash(timestamps[idx]);
      step += 1;
      onProgress?.({ phase: 'det', frame: step, totalFrames: totalSteps, percent: Math.round((step / totalSteps) * 100), message: 'Pass A' });
    }
    for (const idx of orderB) {
      hashesB[idx] = await captureHash(timestamps[idx]);
      step += 1;
      onProgress?.({ phase: 'det', frame: step, totalFrames: totalSteps, percent: Math.round((step / totalSteps) * 100), message: 'Pass B' });
    }

    const frames = timestamps.map((time, idx) => ({
      index: idx,
      time,
      passAOrder: orderA.indexOf(idx),
      passBOrder: orderB.indexOf(idx),
      hashA: hashesA[idx],
      hashB: hashesB[idx],
      match: hashesA[idx] === hashesB[idx],
    }));
    const diffs = frames.filter((f) => !f.match);
    const matched = frames.length - diffs.length;
    const report = {
      ok: diffs.length === 0,
      engine: usedEngine,
      width,
      height,
      total: frames.length,
      matched,
      timestamps,
      orderA: orderA.map((i) => timestamps[i]),
      orderB: orderB.map((i) => timestamps[i]),
      diffs,
      frames,
    };

    if (diffs.length > 0) {
      const diffSummary = diffs
        .map((d) => `t=${d.time.toFixed(3)}s (A#${d.passAOrder}:${d.hashA.slice(0, 12)} != B#${d.passBOrder}:${d.hashB.slice(0, 12)})`)
        .join(', ');
      const message = `[det] FAIL (${matched}/${frames.length} frames matched; ${diffs.length} non-deterministic): ${diffSummary}`;
      if (throwOnMismatch) {
        const err = new Error(message);
        err.detReport = report;
        throw err;
      }
      return report;
    }

    const passLine = `[det] PASS (${frames.length}/${frames.length} frames byte-identical)`;
    if (!silent) console.log(passLine);
    onProgress?.({ phase: 'det', message: `PASS (${frames.length}/${frames.length} frames byte-identical)` });
    return report;
  } finally {
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await staticServer?.close().catch(() => {});
    if (tempDir) await safeRemoveDir(tempDir, 6, 150);
  }
}

async function muxSfxOnlyMp4({ ffmpegBin, mp4Path, sfxOnlyWavPath, outPath, audioBitrate = '192k' }) {
  const absOut = path.resolve(outPath);
  await fsPromises.mkdir(path.dirname(absOut), { recursive: true });
  await runCommandProcess(ffmpegBin, [
    '-y', '-loglevel', 'error',
    '-i', mp4Path,
    '-i', sfxOnlyWavPath,
    '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', audioBitrate, '-ar', '48000',
    '-shortest',
    '-movflags', '+faststart',
    absOut,
  ]);
  return absOut;
}

function buildHighlightSegments(plan) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const totalDuration = Number.isFinite(plan?.totalDuration) ? plan.totalDuration : 0;
  if (scenes.length === 0 || totalDuration <= 0) return [];
  const perSceneTarget = Math.max(0.9, Math.min(1.5, 11.0 / scenes.length));
  return scenes.map((sc) => {
    const scStart = Number.isFinite(sc.start) ? sc.start : 0;
    const scDur = Number.isFinite(sc.duration) && sc.duration > 0 ? sc.duration : 1;
    const scEnd = Number.isFinite(sc.end) && sc.end > scStart ? sc.end : scStart + scDur;
    const clipDur = Math.min(perSceneTarget, Math.max(0.5, scDur - 0.1));
    const segStart = Math.max(scStart, Math.min(scEnd - clipDur, scStart + scDur * 0.52 - clipDur * 0.5));
    return [segStart, Math.min(totalDuration, Math.max(segStart + 0.25, segStart + clipDur))];
  });
}

export async function generateGif({
  ffmpegBin = 'ffmpeg', mp4Path, gifPath, width = 1080, height = 2060,
  tempDir, plan = null, gifFps = 10, gifWidth = null, gifMaxColors = 96, gifFull = false,
}) {
  const absGifPath = path.resolve(gifPath);
  await fsPromises.mkdir(path.dirname(absGifPath), { recursive: true });
  const ownedTemp = !tempDir;
  const workDir = tempDir || (await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-gif-')));
  try {
    const palettePath = path.join(workDir, 'palette.png');
    const fpsVal = Number.isFinite(Number(gifFps)) && Number(gifFps) > 0 ? Number(gifFps) : 10;
    const wNum = Number(gifWidth);
    const targetWidth = Number.isFinite(wNum) && wNum > 0 ? Math.round(wNum) : (width < height ? 360 : 540);
    const cNum = Number(gifMaxColors);
    const maxColors = Number.isFinite(cNum) && cNum >= 2 && cNum <= 256 ? Math.round(cNum) : 96;
    const totalDuration = Number.isFinite(plan?.totalDuration) ? plan.totalDuration : 0;
    const useHighlight = !gifFull && totalDuration > 15 && Array.isArray(plan?.scenes) && plan.scenes.length > 0;
    let vfBase = `fps=${fpsVal},scale=${targetWidth}:-1:flags=lanczos`;
    if (useHighlight) {
      const selectExpr = buildHighlightSegments(plan).map(([s, e]) => `between(t,${s.toFixed(3)},${e.toFixed(3)})`).join('+');
      vfBase = `fps=${fpsVal},select='${selectExpr}',setpts=N/(${fpsVal}*TB),scale=${targetWidth}:-1:flags=lanczos`;
    }
    await runCommandProcess(ffmpegBin, [
      '-y', '-loglevel', 'error', '-i', mp4Path, '-vf', `${vfBase},palettegen=max_colors=${maxColors}:stats_mode=diff`, palettePath,
    ]);
    await runCommandProcess(ffmpegBin, [
      '-y', '-loglevel', 'error', '-i', mp4Path, '-i', palettePath,
      '-lavfi', `[0:v]${vfBase}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, '-fps_mode', 'passthrough', absGifPath,
    ]);
    return absGifPath;
  } finally {
    if (ownedTemp) await safeRemoveDir(workDir, 6, 150);
  }
}

async function captureFrameAt(page, t, screenshotOpts) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await page.evaluate(`window.__CODEPOP_SEEK__(${t})`);
      return await page.screenshot(screenshotOpts);
    } catch (err) {
      if (attempt === 0 && typeof err?.message === 'string' && err.message.includes('timed out')) {
        await page.send('Page.bringToFront').catch(() => {});
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Failed to capture frame at t=${t}`);
}

async function renderStills({ createdPages, stills, outPath, totalDuration, onProgress }) {
  const targetOut = outPath ? path.resolve(outPath) : path.resolve('output', 'stills');
  const stillsDir = /\.(mp4|mov|mkv|webm)$/i.test(targetOut) ? path.dirname(targetOut) : targetOut;
  await fsPromises.mkdir(stillsDir, { recursive: true });
  const writtenFiles = new Array(stills.length);
  let totalBytes = 0;
  let nextIdx = 0;
  let completed = 0;
  const maxTime = Math.max(0, totalDuration - 0.001);

  await Promise.all(createdPages.map(async (page) => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= stills.length) break;
      const rawSec = Number(stills[idx]);
      const t = Number.isFinite(rawSec) ? Math.max(0, Math.min(rawSec, maxTime)) : 0;
      const pngBuf = await captureFrameAt(page, t, { format: 'png' });
      const filePath = path.join(stillsDir, `still-${String(idx + 1).padStart(2, '0')}-${t.toFixed(2)}s.png`);
      await fsPromises.writeFile(filePath, pngBuf);
      writtenFiles[idx] = filePath;
      totalBytes += pngBuf.length;
      completed += 1;
      onProgress?.({ phase: 'stills', frame: completed, totalFrames: stills.length, percent: Math.round((completed / stills.length) * 100) });
    }
  }));
  return { stillsDir, writtenFiles, totalBytes };
}

async function renderMp4({ createdPages, absOutPath, finalFps, totalFrames, totalDuration, wavPath, format, quality, workerCount, onProgress, width, height, captureWidth, captureHeight, encoder = 'libx264', qualityPreset = 'standard' }) {
  const ffmpegBin = (await checkAudioTools())?.ffmpeg || 'ffmpeg';
  const qualitySetting = resolveQualityPreset(qualityPreset);
  const imgFormat = format === 'png' ? 'png' : 'jpeg';
  const hasAudio = Boolean(wavPath && fs.existsSync(wavPath));
  const audioFilter = hasAudio && totalDuration >= 3 ? loudnormFilter(await measureLoudness(ffmpegBin, wavPath)) : null;
  const scaleFilter = captureWidth !== width || captureHeight !== height ? ['-vf', `scale=${width}:${height}:flags=lanczos`] : [];
  const ffmpegArgs = [
    '-y', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', imgFormat === 'png' ? 'png' : 'mjpeg',
    '-framerate', String(finalFps), '-i', '-', ...(hasAudio ? ['-i', wavPath] : []),
    ...scaleFilter,
    ...(hasAudio ? ['-map', '0:v:0', '-map', '1:a:0'] : []),
    ...buildVideoEncoderArgs({ encoder, qualityPreset }),
    ...(encoder === 'libx264' ? ['-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709'] : []),
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    ...(hasAudio ? ['-c:a', 'aac', '-b:a', qualitySetting.audioBitrate, '-ar', '48000', ...(audioFilter ? ['-af', audioFilter] : []), '-shortest'] : []),
    '-movflags', '+faststart', absOutPath,
  ];
  const ffmpeg = spawn(ffmpegBin, ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let ffmpegStderr = '';
  ffmpeg.stderr?.on('data', (chunk) => { ffmpegStderr += chunk.toString('utf8'); });

  let fatalError = null;
  const workerWaiters = [];
  const writerWaiters = [];
  const wake = (list) => { while (list.length > 0) list.shift()(); };
  const setFatal = (err) => {
    if (fatalError) return;
    fatalError = err;
    wake(workerWaiters);
    wake(writerWaiters);
  };

  const ffmpegExitPromise = new Promise((resolve, reject) => {
    const fail = (msg) => {
      const err = new Error(msg);
      setFatal(err);
      reject(err);
    };
    ffmpeg.once('error', (err) => fail(`Failed to start ffmpeg (${ffmpegBin}): ${err.message}`));
    ffmpeg.once('close', (code) => {
      if (code === 0) resolve();
      else fail(`ffmpeg exited with code ${code}${ffmpegStderr.trim() ? `:\n${ffmpegStderr.trim()}` : ''}`);
    });
  });
  ffmpegExitPromise.catch(() => {});
  ffmpeg.stdin.on('error', (err) => {
    if (err?.code !== 'EPIPE') setFatal(new Error(`ffmpeg stdin error: ${err.message}`));
  });

  const maxInFlight = Math.max(workerCount * 2, 4);
  const readyFrames = new Map();
  let nextAssign = 0;
  let nextWrite = 0;
  const maxSeekTime = Math.max(0, totalDuration - 1e-4);

  const writerPromise = (async () => {
    while (!fatalError && nextWrite < totalFrames) {
      if (!readyFrames.has(nextWrite)) {
        await new Promise((r) => writerWaiters.push(r));
        continue;
      }
      const frameBuffer = readyFrames.get(nextWrite);
      readyFrames.delete(nextWrite);
      nextWrite += 1;
      wake(workerWaiters);
      if (!ffmpeg.stdin.write(frameBuffer)) {
        await new Promise((resolve) => {
          const events = ['drain', 'error', 'close'];
          const onDone = () => {
            for (const ev of events) ffmpeg.stdin.off(ev, onDone);
            resolve();
          };
          for (const ev of events) ffmpeg.stdin.once(ev, onDone);
        });
      }
      onProgress?.({ phase: 'render', frame: nextWrite, totalFrames, percent: Math.min(100, Math.round((nextWrite / totalFrames) * 100)) });
    }
  })();

  const workerPromises = createdPages.map(async (page) => {
    while (!fatalError) {
      while (!fatalError && nextAssign - nextWrite >= maxInFlight) await new Promise((r) => workerWaiters.push(r));
      if (fatalError) break;
      const frameIndex = nextAssign++;
      if (frameIndex >= totalFrames) break;
      try {
        const buf = await captureFrameAt(page, Math.min(frameIndex / finalFps, maxSeekTime), { format: imgFormat, quality, optimizeForSpeed: true });
        readyFrames.set(frameIndex, buf);
        wake(writerWaiters);
      } catch (err) {
        setFatal(err);
        break;
      }
    }
  });

  await Promise.all([...workerPromises, writerPromise]);
  if (fatalError) {
    try {
      ffmpeg.stdin.destroy();
      ffmpeg.kill('SIGKILL');
    } catch {}
    throw fatalError;
  }
  ffmpeg.stdin.end();
  await ffmpegExitPromise;
  return ffmpegBin;
}

export async function renderVideo({
  storyboardPath, rawStoryboard, baseDir, outPath, aspect, fps, theme, style, bgm, noBgm = false,
  motionBlur = undefined,
  enableVo = true, concurrency = 'auto', format = 'jpeg', quality = 90,
  gifPath = null, gifFps = 10, gifWidth = null, gifMaxColors = 96, gifFull = false,
  srtPath = null, stills = [], sheet = null, motion = null, sfxOnlyOut = null,
  onProgress, supersample = 1.25, verifyDet = false,
  qualityPreset = 'standard', gpuEncoder = false, browserGpu = 'auto', engine = 'auto',
} = {}) {
  if (!rawStoryboard && !storyboardPath) throw new Error('renderVideo requires either storyboardPath or rawStoryboard');
  const resolvedBase = baseDir || (storyboardPath ? path.dirname(path.resolve(storyboardPath)) : process.cwd());
  const plan = rawStoryboard
    ? normalizeStoryboard(rawStoryboard, { baseDir: resolvedBase, aspect, fps, theme, style, bgm, noBgm, motionBlur })
    : await loadStoryboardFile(storyboardPath, { baseDir, aspect, fps, theme, style, bgm, noBgm, motionBlur });

  const isSheetMode = sheet !== null && sheet !== undefined && sheet !== false;
  const isMotionMode = !isSheetMode && motion !== null && motion !== undefined && motion !== false;
  const isStillsMode = !isSheetMode && !isMotionMode && Array.isArray(stills) && stills.length > 0;
  const isAnyCaptureMode = isSheetMode || isMotionMode || isStillsMode;

  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-render-'));
  let staticServer = null;
  const browsers = [];
  const pages = [];
  let videoEncoder = 'libx264';

  try {
    onProgress?.({ phase: 'audio', message: enableVo ? 'Synthesizing voiceover, BGM & beat energy...' : 'Synthesizing BGM & beat energy...' });
    const audioBundle = await prepareAudioBundle(plan, {
      outDir: tempDir, enableVo, reflowTimeline, exportSfxOnly: Boolean(sfxOnlyOut && !isAnyCaptureMode),
    });
    const finalPlan = applyMotionBlurOverride(audioBundle?.plan || plan, motionBlur);
    const wavPath = audioBundle?.wavPath || null;
    const sfxOnlyWavPath = audioBundle?.sfxOnlyWavPath || null;
    const beatEnergy = Array.isArray(audioBundle?.beatEnergy) ? audioBundle.beatEnergy : [];
    const bpm = audioBundle?.bpm || finalPlan?.meta?.bpm || 128;
    const voSummary = audioBundle?.voSummary ?? null;
    const hasVideoPlates = (finalPlan?.scenes || []).some((s) => Boolean(s?.videoPlate));
    if (hasVideoPlates) onProgress?.({ phase: 'plates', message: 'Preparing deterministic videoPlate frames...' });
    const plateBundle = await prepareVideoPlates(finalPlan, { tempDir, baseDir: finalPlan.baseDir });
    const platesDir = plateBundle.platesDir;
    if (gpuEncoder) {
      const ffmpegBin = checkAudioTools()?.ffmpeg;
      let available = new Set();
      if (ffmpegBin) {
        try {
          available = parseAvailableEncoders(await captureCommandOutput(ffmpegBin, ['-hide_banner', '-encoders']));
        } catch (err) {
          console.warn(`Failed to list ffmpeg encoders, falling back to libx264: ${err?.message || err}`);
        }
      }
      videoEncoder = pickHardwareEncoder(available) || 'libx264';
      if (videoEncoder === 'libx264') console.warn('No hardware H.264 encoder available, falling back to libx264');
    }

    let finalSrtPath = null;
    if (srtPath) {
      finalSrtPath = path.resolve(srtPath);
      await fsPromises.mkdir(path.dirname(finalSrtPath), { recursive: true });
      await fsPromises.writeFile(finalSrtPath, formatSrt(finalPlan), 'utf8');
    }

    const { width, height, fps: finalFps } = finalPlan.meta;
    const totalFrames = Math.max(1, Math.ceil(finalPlan.totalDuration * finalFps));
    const captureTimestamps = isSheetMode
      ? computeSheetTimestamps(sheet, finalPlan.totalDuration)
      : isMotionMode
        ? computeMotionTimestamps(motion, finalPlan.totalDuration)
        : isStillsMode
          ? stills
          : [];
    const engineDecision = isAnyCaptureMode
      ? { engine: 'cdp', requested: engine, reason: 'stills/sheet/motion capture uses CDP' }
      : resolveRenderEngine(engine, finalPlan);

    let detResult = null;
    if (verifyDet) {
      const detOpts = typeof verifyDet === 'object' && verifyDet !== null ? verifyDet : {};
      detResult = await verifyDeterminism({
        plan: finalPlan, beatEnergy, bpm, style, engine, browserGpu, motionBlur, platesDir, onProgress,
        ...detOpts,
      });
    }

    // Fast path: WebCodecs in-page H.264 Annex-B encoder + zero-reencode ffmpeg mux
    if (!isAnyCaptureMode && engineDecision.engine === 'webcodecs') {
      const absOutPath = path.resolve(outPath || path.join('output', 'codepop.mp4'));
      await fsPromises.mkdir(path.dirname(absOutPath), { recursive: true });
      const h264Path = path.join(tempDir, 'video.h264');
      let h264Stream = fs.createWriteStream(h264Path);
      const writeChunk = (buf) => new Promise((resolve, reject) => {
        if (!buf?.length) return resolve();
        if (h264Stream.write(buf)) return resolve();
        const onDrain = () => { h264Stream.off('error', onErr); resolve(); };
        const onErr = (e) => { h264Stream.off('drain', onDrain); reject(e); };
        h264Stream.once('drain', onDrain);
        h264Stream.once('error', onErr);
      });

      let wcServer = null;
      let wcBrowser = null;
      let wcPage = null;
      try {
        wcServer = await startStaticServer({
          webDir: WEB_DIR,
          baseDir: finalPlan.baseDir,
          platesDir,
          onChunk: writeChunk,
          onProgressPost: ({ frame, totalFrames: tf }) => {
            if (Number.isFinite(frame) && Number.isFinite(tf) && tf > 0) {
              onProgress?.({ phase: 'render', frame, totalFrames: tf, percent: Math.min(100, Math.round((frame / tf) * 100)), message: 'webcodecs' });
            }
          },
        });
        onProgress?.({ phase: 'browser', message: 'Launching 1 headless browser (WebCodecs Canvas engine)...' });
        wcBrowser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width, height, browserGpu });
        wcPage = await wcBrowser.createPage({ width, height, deviceScaleFactor: 1 });
        await wcPage.goto(`${wcServer.baseUrl}/webcodecs-player.html`);

        const initPayloadJson = JSON.stringify({ plan: finalPlan, beatEnergy, bpm, assetBaseUrl: '/assets/', overrideStyle: style || null });
        const initRes = await wcPage.evaluate(`window.__CODEPOP_WC_INIT__(${initPayloadJson})`);
        if (!initRes?.ok) throw new Error(`WebCodecs init failed: ${initRes?.error || 'unknown error'}`);

        const bitrate = resolveWebCodecsBitrate({ width, height, fps: finalFps, qualityPreset });
        const preferredCodec = pickAvcCodec(width, height);
        const renderArgsJson = JSON.stringify({
          totalFrames, fps: finalFps, bitrate, preferredCodec,
          uploadUrl: '/__wc_chunk', progressUrl: '/__wc_progress',
        });
        const wcStats = await wcPage.evaluate(
          `window.__CODEPOP_WC_RENDER__(${renderArgsJson})`,
          { timeoutMs: Math.max(120_000, totalFrames * 250) },
        );
        if (!wcStats?.ok) throw new Error(`WebCodecs render failed: ${wcStats?.error || 'unknown error'}`);

        await new Promise((resolve, reject) => {
          h264Stream.once('error', reject);
          h264Stream.end(resolve);
        });
        h264Stream = null;

        onProgress?.({ phase: 'mux', message: `Muxing Annex-B H.264 (${wcStats.encodeFps} fps, ${wcStats.codec}) into MP4...` });
        const ffmpegBin = (await checkAudioTools())?.ffmpeg || 'ffmpeg';
        const qualitySetting = resolveQualityPreset(qualityPreset);
        const hasAudio = Boolean(wavPath && fs.existsSync(wavPath));
        const audioFilter = hasAudio && finalPlan.totalDuration >= 3 ? loudnormFilter(await measureLoudness(ffmpegBin, wavPath)) : null;
        await muxAnnexBToMp4({
          ffmpegBin, h264Path, wavPath, absOutPath, fps: finalFps,
          totalDuration: finalPlan.totalDuration,
          audioBitrate: qualitySetting.audioBitrate, audioFilter,
        });

        let finalSfxOnlyPath = null;
        if (sfxOnlyOut && sfxOnlyWavPath && fs.existsSync(sfxOnlyWavPath)) {
          onProgress?.({ phase: 'mux', message: 'Muxing SFX-only MP4 (-c:v copy)...' });
          finalSfxOnlyPath = await muxSfxOnlyMp4({
            ffmpegBin, mp4Path: absOutPath, sfxOnlyWavPath, outPath: sfxOnlyOut, audioBitrate: qualitySetting.audioBitrate,
          });
        }

        let finalGifPath = null;
        if (gifPath) {
          onProgress?.({ phase: 'gif', message: gifFull ? 'Generating full 2-pass palette GIF...' : 'Generating compact highlight GIF...' });
          finalGifPath = await generateGif({
            ffmpegBin, mp4Path: absOutPath, gifPath, width, height, tempDir,
            plan: finalPlan, gifFps, gifWidth, gifMaxColors, gifFull,
          });
        }
        const stat = await fsPromises.stat(absOutPath);
        return {
          srtPath: finalSrtPath, duration: finalPlan.totalDuration, width, height, fps: finalFps, voSummary,
          captureWidth: width, captureHeight: height, outPath: absOutPath, gifPath: finalGifPath,
          sfxOnlyPath: finalSfxOnlyPath, determinism: detResult,
          frames: totalFrames, sizeBytes: stat.size,
          engine: 'webcodecs', codec: wcStats.codec, encodeFps: wcStats.encodeFps,
        };
      } catch (wcErr) {
        if (h264Stream) { try { h264Stream.destroy(); } catch {} }
        if (engineDecision.requested === 'webcodecs') throw wcErr;
        console.warn(`WebCodecs render unavailable (${wcErr?.message || wcErr}), falling back to CDP.`);
      } finally {
        await wcPage?.close().catch(() => {});
        await wcBrowser?.close().catch(() => {});
        await wcServer?.close().catch(() => {});
      }
    }

    const ss = isAnyCaptureMode ? 1 : Math.min(2, Math.max(1, Number(supersample) || 1));
    const captureWidth = Math.round(width * ss);
    const captureHeight = Math.round(height * ss);
    const requestedWorkers = resolveConcurrency(concurrency);
    const workerCount = Math.min(requestedWorkers, isAnyCaptureMode ? captureTimestamps.length : totalFrames);

    staticServer = await startStaticServer({ webDir: WEB_DIR, baseDir: finalPlan.baseDir, platesDir });
    const browserCount = Math.min(workerCount, MAX_BROWSER_INSTANCES);
    onProgress?.({ phase: 'browser', message: `Launching ${browserCount} headless browser${browserCount > 1 ? 's' : ''} (${workerCount} capture page${workerCount > 1 ? 's' : ''})...` });
    const launched = await Promise.allSettled(Array.from({ length: browserCount }, () => CdpBrowser.launch({
      executablePath: findBrowserExecutable(), width, height, browserGpu,
    })));
    const launchFailure = launched.find((entry) => entry.status === 'rejected');
    if (launchFailure) {
      await Promise.allSettled(launched.filter((entry) => entry.status === 'fulfilled').map((entry) => entry.value.close()));
      throw launchFailure.reason;
    }
    for (const entry of launched) browsers.push(entry.value);

    const initPayloadJson = JSON.stringify({ plan: finalPlan, beatEnergy, bpm, assetBaseUrl: '/assets/', overrideStyle: style || null });
    const useWcCanvasPage = isAnyCaptureMode
      && engine !== 'cdp'
      && inspectWebCodecsEligibility(finalPlan).eligible
      && Boolean(finalPlan?.meta?.cinema || engine === 'webcodecs');
    const initExpr = `(async () => {
      if (typeof window.__CODEPOP_INIT__ !== 'function') throw new Error('player.html did not expose window.__CODEPOP_INIT__');
      return await window.__CODEPOP_INIT__(${initPayloadJson});
    })()`;
    const wcInitExpr = `(async () => {
      if (typeof window.__CODEPOP_WC_INIT__ !== 'function' || typeof window.__CODEPOP_SEEK__ !== 'function') {
        return { ok: false, fallback: true };
      }
      return await window.__CODEPOP_WC_INIT__(${initPayloadJson});
    })()`;

    const createdPages = await Promise.all(Array.from({ length: workerCount }, async (_, index) => {
      const page = await browsers[index % browserCount].createPage({ width, height, deviceScaleFactor: ss });
      pages.push(page);
      if (useWcCanvasPage) {
        await page.goto(`${staticServer.baseUrl}/webcodecs-player.html`);
        const wcRes = await page.evaluate(wcInitExpr);
        if (wcRes?.ok) return page;
      }
      await page.goto(`${staticServer.baseUrl}/player.html`);
      const initResult = await page.evaluate(initExpr);
      if (initResult && initResult.ok === false) throw new Error(`Player initialization failed: ${initResult.error || 'unknown error'}`);
      return page;
    }));

    const baseResult = { srtPath: finalSrtPath, duration: finalPlan.totalDuration, width, height, fps: finalFps, voSummary, captureWidth, captureHeight, determinism: detResult };
    if (isSheetMode || isMotionMode) {
      const modeName = isMotionMode ? 'motion' : 'sheet';
      const framesDir = path.join(tempDir, `${modeName}-frames`);
      const { writtenFiles } = await renderStills({
        createdPages, stills: captureTimestamps, outPath: framesDir, totalDuration: finalPlan.totalDuration, onProgress,
      });
      const defaultFileName = isMotionMode ? 'motion.png' : 'sheet.png';
      let targetOut = outPath ? path.resolve(outPath) : path.resolve('output', defaultFileName);
      if (!/\.(png|jpe?g|webp)$/i.test(targetOut)) targetOut = path.join(targetOut, defaultFileName);
      const ffmpegBin = (await checkAudioTools())?.ffmpeg || 'ffmpeg';
      onProgress?.({ phase: modeName, message: `Stitching ${writtenFiles.length} frames into ${modeName} PNG...` });
      const sheetInfo = await buildContactSheet({
        imagePaths: writtenFiles,
        outPath: targetOut,
        ffmpegBin,
        cols: isMotionMode ? 4 : Math.min(4, writtenFiles.length),
        tileWidth: width < height ? 320 : 480,
      });
      const stat = await fsPromises.stat(sheetInfo.outPath);
      return {
        ...baseResult,
        outPath: sheetInfo.outPath,
        [isMotionMode ? 'motionPath' : 'sheetPath']: sheetInfo.outPath,
        timestamps: captureTimestamps,
        cols: sheetInfo.cols,
        rows: sheetInfo.rows,
        gifPath: null,
        sfxOnlyPath: null,
        frames: writtenFiles.length,
        sizeBytes: stat.size,
        mode: modeName,
      };
    }
    if (isStillsMode) {
      const { stillsDir, writtenFiles, totalBytes } = await renderStills({
        createdPages, stills: captureTimestamps, outPath, totalDuration: finalPlan.totalDuration, onProgress,
      });
      return { ...baseResult, outPath: stillsDir, stills: writtenFiles, gifPath: null, sfxOnlyPath: null, frames: writtenFiles.length, sizeBytes: totalBytes };
    }

    const absOutPath = path.resolve(outPath || path.join('output', 'codepop.mp4'));
    await fsPromises.mkdir(path.dirname(absOutPath), { recursive: true });
    const ffmpegBin = await renderMp4({
      createdPages, absOutPath, finalFps, totalFrames,
      totalDuration: finalPlan.totalDuration, wavPath, format, quality, workerCount, onProgress,
      width, height, captureWidth, captureHeight, encoder: videoEncoder, qualityPreset,
    });

    let finalSfxOnlyPath = null;
    if (sfxOnlyOut && sfxOnlyWavPath && fs.existsSync(sfxOnlyWavPath)) {
      onProgress?.({ phase: 'mux', message: 'Muxing SFX-only MP4 (-c:v copy)...' });
      const qualitySetting = resolveQualityPreset(qualityPreset);
      finalSfxOnlyPath = await muxSfxOnlyMp4({
        ffmpegBin, mp4Path: absOutPath, sfxOnlyWavPath, outPath: sfxOnlyOut, audioBitrate: qualitySetting.audioBitrate,
      });
    }

    let finalGifPath = null;
    if (gifPath) {
      onProgress?.({ phase: 'gif', message: gifFull ? 'Generating full 2-pass palette GIF...' : 'Generating compact highlight GIF...' });
      finalGifPath = await generateGif({
        ffmpegBin, mp4Path: absOutPath, gifPath, width, height, tempDir,
        plan: finalPlan, gifFps, gifWidth, gifMaxColors, gifFull,
      });
    }
    const stat = await fsPromises.stat(absOutPath);
    return { ...baseResult, outPath: absOutPath, gifPath: finalGifPath, sfxOnlyPath: finalSfxOnlyPath, frames: totalFrames, sizeBytes: stat.size, engine: 'cdp' };
  } finally {
    await Promise.allSettled(pages.map((p) => p.close()));
    await Promise.allSettled(browsers.map((instance) => instance.close()));
    await staticServer?.close().catch(() => {});
    await safeRemoveDir(tempDir, 6, 150);
  }
}
