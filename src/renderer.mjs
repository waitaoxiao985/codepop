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
import { resolveAssetPath, resolveSafeFile, safeRemoveDir, sendFile } from './utils.mjs';
import {
  RENDER_ENGINES, WEBCODECS_BUILTIN_SCENES, pickAvcCodec, resolveWebCodecsBitrate,
  inspectWebCodecsEligibility, resolveRenderEngine, muxAnnexBToMp4,
} from './webcodecs.mjs';

export { RENDER_ENGINES, WEBCODECS_BUILTIN_SCENES, pickAvcCodec, resolveWebCodecsBitrate, inspectWebCodecsEligibility, resolveRenderEngine };

const WEB_DIR = fileURLToPath(new URL('./web', import.meta.url));

function startStaticServer({ webDir, baseDir, onChunk = null, onProgressPost = null }) {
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
    if (pathname.startsWith('/assets/')) {
      filePath = resolveAssetPath(baseDir, pathname.slice(8));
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

export function formatSrt(plan) {
  const blocks = [];
  let cueIndex = 1;
  for (const scene of plan?.scenes || []) {
    const rawText = [scene?.caption, scene?.voiceover].find((v) => typeof v === 'string' && v.trim());
    if (!rawText) continue;
    const start = Number.isFinite(scene.start) ? scene.start : 0;
    const dur = Number.isFinite(scene.duration) && scene.duration > 0 ? scene.duration : 1;
    const end = Number.isFinite(scene.end) && scene.end > start ? scene.end : start + dur;
    const text = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n');
    blocks.push(`${cueIndex++}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${text}`);
  }
  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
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
  storyboardPath, rawStoryboard, baseDir, outPath, aspect, fps, theme, style, bgm,
  enableVo = true, concurrency = 'auto', format = 'jpeg', quality = 90,
  gifPath = null, gifFps = 10, gifWidth = null, gifMaxColors = 96, gifFull = false,
  srtPath = null, stills = [], onProgress, supersample = 1.25,
  qualityPreset = 'standard', gpuEncoder = false, browserGpu = 'auto', engine = 'auto',
} = {}) {
  if (!rawStoryboard && !storyboardPath) throw new Error('renderVideo requires either storyboardPath or rawStoryboard');
  const resolvedBase = baseDir || (storyboardPath ? path.dirname(path.resolve(storyboardPath)) : process.cwd());
  const plan = rawStoryboard
    ? normalizeStoryboard(rawStoryboard, { baseDir: resolvedBase, aspect, fps, theme, style, bgm })
    : await loadStoryboardFile(storyboardPath, { baseDir, aspect, fps, theme, style, bgm });

  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-render-'));
  let staticServer = null;
  const browsers = [];
  const pages = [];
  let videoEncoder = 'libx264';

  try {
    onProgress?.({ phase: 'audio', message: enableVo ? 'Synthesizing voiceover, BGM & beat energy...' : 'Synthesizing BGM & beat energy...' });
    const audioBundle = await prepareAudioBundle(plan, { outDir: tempDir, enableVo, reflowTimeline });
    const finalPlan = audioBundle?.plan || plan;
    const wavPath = audioBundle?.wavPath || null;
    const beatEnergy = Array.isArray(audioBundle?.beatEnergy) ? audioBundle.beatEnergy : [];
    const bpm = audioBundle?.bpm || finalPlan?.meta?.bpm || 128;
    const voSummary = audioBundle?.voSummary ?? null;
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
    const isStillsMode = Array.isArray(stills) && stills.length > 0;
    const engineDecision = isStillsMode
      ? { engine: 'cdp', requested: engine, reason: 'stills capture uses CDP' }
      : resolveRenderEngine(engine, finalPlan);

    // Fast path: WebCodecs in-page H.264 Annex-B encoder + zero-reencode ffmpeg mux
    if (!isStillsMode && engineDecision.engine === 'webcodecs') {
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

    const ss = isStillsMode ? 1 : Math.min(2, Math.max(1, Number(supersample) || 1));
    const captureWidth = Math.round(width * ss);
    const captureHeight = Math.round(height * ss);
    const requestedWorkers = resolveConcurrency(concurrency);
    const workerCount = Math.min(requestedWorkers, isStillsMode ? stills.length : totalFrames);

    staticServer = await startStaticServer({ webDir: WEB_DIR, baseDir: finalPlan.baseDir });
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
    const initExpr = `(async () => {
      if (typeof window.__CODEPOP_INIT__ !== 'function') throw new Error('player.html did not expose window.__CODEPOP_INIT__');
      return await window.__CODEPOP_INIT__(${initPayloadJson});
    })()`;

    const createdPages = await Promise.all(Array.from({ length: workerCount }, async (_, index) => {
      const page = await browsers[index % browserCount].createPage({ width, height, deviceScaleFactor: ss });
      pages.push(page);
      await page.goto(`${staticServer.baseUrl}/player.html`);
      const initResult = await page.evaluate(initExpr);
      if (initResult && initResult.ok === false) throw new Error(`Player initialization failed: ${initResult.error || 'unknown error'}`);
      return page;
    }));

    const baseResult = { srtPath: finalSrtPath, duration: finalPlan.totalDuration, width, height, fps: finalFps, voSummary, captureWidth, captureHeight };
    if (isStillsMode) {
      const { stillsDir, writtenFiles, totalBytes } = await renderStills({
        createdPages, stills, outPath, totalDuration: finalPlan.totalDuration, onProgress,
      });
      return { ...baseResult, outPath: stillsDir, stills: writtenFiles, gifPath: null, frames: writtenFiles.length, sizeBytes: totalBytes };
    }

    const absOutPath = path.resolve(outPath || path.join('output', 'codepop.mp4'));
    await fsPromises.mkdir(path.dirname(absOutPath), { recursive: true });
    const ffmpegBin = await renderMp4({
      createdPages, absOutPath, finalFps, totalFrames,
      totalDuration: finalPlan.totalDuration, wavPath, format, quality, workerCount, onProgress,
      width, height, captureWidth, captureHeight, encoder: videoEncoder, qualityPreset,
    });

    let finalGifPath = null;
    if (gifPath) {
      onProgress?.({ phase: 'gif', message: gifFull ? 'Generating full 2-pass palette GIF...' : 'Generating compact highlight GIF...' });
      finalGifPath = await generateGif({
        ffmpegBin, mp4Path: absOutPath, gifPath, width, height, tempDir,
        plan: finalPlan, gifFps, gifWidth, gifMaxColors, gifFull,
      });
    }
    const stat = await fsPromises.stat(absOutPath);
    return { ...baseResult, outPath: absOutPath, gifPath: finalGifPath, frames: totalFrames, sizeBytes: stat.size, engine: 'cdp' };
  } finally {
    await Promise.allSettled(pages.map((p) => p.close()));
    await Promise.allSettled(browsers.map((instance) => instance.close()));
    await staticServer?.close().catch(() => {});
    await safeRemoveDir(tempDir, 6, 150);
  }
}
