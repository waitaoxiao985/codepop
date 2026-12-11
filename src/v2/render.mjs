// CodePop v2 — Code-First stage rendering (styleframes, timestamped contact sheet, video).
// Reuses the v1 CDP browser + contact-sheet machinery; the film is a free ESM module,
// not a JSON scene plan. Deterministic: every frame is render(timeSec) of the same module.

import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CdpBrowser, findBrowserExecutable } from '../browser.mjs';
import { buildContactSheet } from '../audit.mjs';
import { computeSheetTimestamps } from '../renderer.mjs';
import { resolveSafeFile, resolveAssetPath, sendFile, safeRemoveDir } from '../utils.mjs';
import { loadFilmModule } from './film-loader.mjs';
import { safeArea } from './sdk/layout.mjs';
import { buildAudioTimeline } from './audio-timeline.mjs';
import { writeWav } from '../audio/synth.mjs';
import { checkAudioTools } from '../audio/voiceover.mjs';

const V2_DIR = fileURLToPath(new URL('.', import.meta.url));
const SDK_DIR = path.join(V2_DIR, 'sdk');
const STAGE_FILE = path.join(V2_DIR, 'stage.html');

function startV2StaticServer({ baseDir, port = 0 }) {
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain' }); return res.end('Method Not Allowed');
    }
    const { pathname } = new URL(req.url || '/', 'http://127.0.0.1');
    let filePath = null;
    if (pathname.startsWith('/__codepop__/sdk/')) {
      let rel; try { rel = decodeURIComponent(pathname.slice('/__codepop__/sdk/'.length)); } catch { rel = ''; }
      filePath = resolveSafeFile(SDK_DIR, rel);
    } else if (pathname === '/__codepop__/stage.html') {
      filePath = STAGE_FILE;
    } else if (pathname.startsWith('/assets/')) {
      filePath = resolveAssetPath(baseDir, pathname.slice('/assets/'.length));
    } else {
      let rel; try { rel = decodeURIComponent(pathname).replace(/^\/+/, ''); } catch { rel = ''; }
      filePath = rel ? resolveSafeFile(baseDir, rel) : STAGE_FILE;
    }
    if (!filePath) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not Found'); }
    return sendFile(req, res, filePath);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const actual = server.address().port;
      resolve({ baseUrl: `http://127.0.0.1:${actual}`, port: actual, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

function runProcess(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr?.on('data', (c) => { stderr += c.toString('utf8'); });
    child.once('error', (err) => reject(new Error(`Failed to run ${exe}: ${err.message}`)));
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`${exe} exited ${code}: ${stderr.trim()}`)));
  });
}

async function resolveFilmAudio(loaded, { noAudio = false, sampleRate = 44100 } = {}) {
  if (noAudio || !loaded.module.audio) {
    const duration = loaded.meta.duration || 10;
    return { cues: [], audioLevel: new Array(Math.max(1, Math.ceil(duration * 30))).fill(0), duration, samples: null, sampleRate };
  }
  const tl = await buildAudioTimeline({ audio: loaded.module.audio, meta: loaded.module.meta || {}, baseDir: loaded.baseDir, tools: checkAudioTools(), sampleRate });
  return { cues: tl.cues, audioLevel: tl.audioLevel, duration: tl.duration, samples: tl.samples, sampleRate: tl.sampleRate };
}

async function initV2Page(page, baseUrl, filmPath, meta, safeZone, extra = {}) {
  await page.goto(`${baseUrl}/__codepop__/stage.html`);
  const filmUrl = `${baseUrl}/${encodeURIComponent(path.basename(filmPath))}`;
  const payload = { filmUrl, width: meta.width, height: meta.height, fps: meta.fps, duration: meta.duration, title: meta.title, safeZone, cues: extra.cues || [], audioLevel: extra.audioLevel || [] };
  const expr = `(async () => {
    if (typeof window.__CODEPOP_V2_INIT__ !== 'function') throw new Error('stage.html did not expose __CODEPOP_V2_INIT__');
    return await window.__CODEPOP_V2_INIT__(${JSON.stringify(payload)});
  })()`;
  await page.evaluate(expr);
}

async function captureV2Frame(page, t, { label = null, format = 'png', quality = 90 } = {}) {
  if (label !== null) await page.evaluate(`window.__CODEPOP_V2_SET_LABEL__(${JSON.stringify(label)})`);
  const shot = format === 'jpeg' ? { format: 'jpeg', quality } : { format: 'png' };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await page.evaluate(`window.__CODEPOP_V2_SEEK__(${t})`);
      const err = await page.evaluate('window.__CODEPOP_V2_ERROR__');
      if (err) throw new Error(`Film render error at t=${t}: ${err}`);
      return await page.screenshot(shot);
    } catch (e) {
      if (attempt === 0 && typeof e?.message === 'string' && e.message.includes('timed out')) {
        await page.send('Page.bringToFront').catch(() => {});
        continue;
      }
      throw e;
    }
  }
  throw new Error(`Failed to capture v2 frame at t=${t}`);
}

/**
 * Millisecond-fast static styleframes: one page, seek + screenshot, NO ffmpeg.
 * `times` (array of seconds) wins; otherwise `count` evenly spaced frames (default 3).
 */
export async function renderV2Styleframes({
  filmPath, times = null, count = 3, outDir = null,
  width, height, fps, duration, safeZone = false, browserGpu = 'software', noAudio = false, onProgress,
} = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const audio = await resolveFilmAudio(loaded, { noAudio });
  const meta = { ...loaded.meta, duration: audio.duration };
  const dur = audio.duration;
  let list;
  if (Array.isArray(times) && times.length) {
    list = times.map((v) => Math.max(0, Math.min(Number(v) || 0, dur - 0.001)));
  } else {
    const n = Math.max(1, Math.min(12, Math.round(Number(count) || 3)));
    list = Array.from({ length: n }, (_, i) => Math.round(((i + 0.5) / n) * dur * 1000) / 1000);
  }
  const targetDir = path.resolve(outDir || path.join(loaded.baseDir, 'styleframes'));
  await fsPromises.mkdir(targetDir, { recursive: true });
  const zone = safeZone ? safeArea({ width: meta.width, height: meta.height, platform: safeZone === true ? 'generic' : safeZone }) : null;

  const server = await startV2StaticServer({ baseDir: loaded.baseDir });
  const browser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu });
  const files = [];
  try {
    const page = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    await initV2Page(page, server.baseUrl, loaded.filmPath, meta, zone, audio);
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const buf = await captureV2Frame(page, t);
      const fp = path.join(targetDir, `styleframe-${String(i + 1).padStart(2, '0')}-${t.toFixed(3)}s.png`);
      await fsPromises.writeFile(fp, buf);
      files.push(fp);
      onProgress?.({ phase: 'styleframe', frame: i + 1, totalFrames: list.length, percent: Math.round(((i + 1) / list.length) * 100) });
    }
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
  }
  return { files, meta, outDir: targetDir };
}

/** Contact sheet whose every cell is burned with its precise timestamp. */
export async function renderV2Sheet({
  filmPath, sheet = 12, outPath = null, cols = 4, tileWidth = 480,
  width, height, fps, duration, browserGpu = 'software', ffmpegBin = null, noAudio = false, onProgress,
} = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const audio = await resolveFilmAudio(loaded, { noAudio });
  const meta = { ...loaded.meta, duration: audio.duration };
  if (!meta.duration) throw new Error('Contact sheet requires a duration (set film meta.duration or pass --duration).');
  const timestamps = computeSheetTimestamps(sheet, meta.duration);
  const targetOut = path.resolve(outPath || path.join(loaded.baseDir, 'output', 'contact-sheet.png'));
  await fsPromises.mkdir(path.dirname(targetOut), { recursive: true });
  const tmp = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-v2-sheet-'));
  const server = await startV2StaticServer({ baseDir: loaded.baseDir });
  const browser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu });
  try {
    const page = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    await initV2Page(page, server.baseUrl, loaded.filmPath, meta, null, audio);
    const tiles = [];
    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i];
      const buf = await captureV2Frame(page, t, { label: `t=${t.toFixed(3)}s` });
      const fp = path.join(tmp, `tile-${String(i + 1).padStart(3, '0')}.png`);
      await fsPromises.writeFile(fp, buf);
      tiles.push(fp);
      onProgress?.({ phase: 'sheet', frame: i + 1, totalFrames: timestamps.length, percent: Math.round(((i + 1) / timestamps.length) * 100) });
    }
    const res = await buildContactSheet({ imagePaths: tiles, outPath: targetOut, ffmpegBin, cols, tileWidth });
    return { ...res, timestamps, meta };
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    await safeRemoveDir(tmp);
  }
}

/**
 * Minimal deterministic v2 video render (silent MVP; Audio-First lands in Stage 2).
 * Captures every frame via the same stage, then encodes H.264 with ffmpeg.
 */
export async function renderV2Video({
  filmPath, outPath, width, height, fps, duration, concurrency = 1,
  format = 'jpeg', quality = 90, browserGpu = 'software', ffmpegBin = null, noAudio = false, onProgress,
} = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const audio = await resolveFilmAudio(loaded, { noAudio });
  const meta = { ...loaded.meta, duration: audio.duration };
  if (!meta.duration) throw new Error('Video render requires a duration (set film meta.duration or pass --duration).');
  const totalFrames = Math.max(1, Math.round(meta.duration * meta.fps));
  const targetOut = path.resolve(outPath || path.join(loaded.baseDir, 'output', `${meta.title || 'film'}.mp4`));
  await fsPromises.mkdir(path.dirname(targetOut), { recursive: true });
  const tmp = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-v2-video-'));
  const server = await startV2StaticServer({ baseDir: loaded.baseDir });
  const browser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu });
  try {
    const workers = Math.max(1, Math.min(6, Math.round(Number(concurrency) || 1)));
    const pages = [];
    for (let i = 0; i < workers; i++) {
      const p = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
      await initV2Page(p, server.baseUrl, loaded.filmPath, meta, null, audio);
      pages.push(p);
    }
    const ext = format === 'png' ? 'png' : 'jpg';
    let next = 0, done = 0;
    await Promise.all(pages.map(async (page) => {
      while (true) {
        const idx = next++;
        if (idx >= totalFrames) break;
        const t = idx / meta.fps;
        const buf = await captureV2Frame(page, t, { format: ext === 'png' ? 'png' : 'jpeg', quality });
        await fsPromises.writeFile(path.join(tmp, `frame-${String(idx + 1).padStart(6, '0')}.${ext}`), buf);
        done++;
        if (done % 15 === 0 || done === totalFrames) {
          onProgress?.({ phase: 'render', frame: done, totalFrames, percent: Math.round((done / totalFrames) * 100) });
        }
      }
    }));
    onProgress?.({ phase: 'encode', message: 'Encoding H.264...' });
    const bin = ffmpegBin || checkAudioTools()?.ffmpeg || 'ffmpeg';
    const inputPattern = path.join(tmp, `frame-%06d.${ext}`);
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-fflags', '+bitexact', '-flags:v', '+bitexact',
      '-framerate', String(meta.fps), '-i', inputPattern];
    let hasAudio = false;
    if (audio.samples && audio.samples.length > 0) {
      const wavPath = path.join(tmp, 'mix.wav');
      writeWav(wavPath, audio.samples, 2, audio.sampleRate);
      args.push('-i', wavPath, '-c:a', 'aac', '-b:a', '192k', '-shortest');
      hasAudio = true;
    }
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', targetOut);
    await runProcess(bin, args);
    return { outPath: targetOut, meta, totalFrames, hasAudio, cues: audio.cues };
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    await safeRemoveDir(tmp);
  }
}

/**
 * Minimal live preview for a v2 film (hot-reload Studio v2 lands in Stage 3).
 * Serves the stage with query params; the browser auto-inits and plays via rAF
 * (preview only — the deterministic capture path never uses playback).
 */
export async function startV2Preview({ filmPath, port = 4321, width, height, fps, duration } = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const meta = loaded.meta;
  const server = await startV2StaticServer({ baseDir: loaded.baseDir, port });
  const q = new URLSearchParams({
    film: path.basename(loaded.filmPath),
    w: String(meta.width), h: String(meta.height), fps: String(meta.fps),
    duration: String(meta.duration || 10), title: meta.title || '', play: '1',
  });
  return {
    url: `${server.baseUrl}/__codepop__/stage.html?${q.toString()}`,
    port: server.port, meta, close: () => server.close(),
  };
}
