// CodePop v2 — Code-First stage rendering (styleframes, timestamped contact sheet, video),
// plus Studio v2 preview (recursive hot reload, safe zones, cue timeline, styleframe export)
// and the pure Canvas/WebGL WebCodecs fast path. The film is a free ESM module, not a JSON
// scene plan. Deterministic: every frame is render(timeSec) of the same module.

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
import { pickAvcCodec, resolveWebCodecsBitrate, muxAnnexBToMp4 } from '../webcodecs.mjs';
import { resolveSafeFile, resolveAssetPath, sendFile, safeRemoveDir, getMimeType } from '../utils.mjs';
import { loadFilmModule } from './film-loader.mjs';
import { safeArea } from './sdk/layout.mjs';
import { buildAudioTimeline } from './audio-timeline.mjs';
import { writeWav } from '../audio/synth.mjs';
import { checkAudioTools } from '../audio/voiceover.mjs';

const V2_DIR = fileURLToPath(new URL('.', import.meta.url));
const SDK_DIR = path.join(V2_DIR, 'sdk');
const STAGE_FILE = path.join(V2_DIR, 'stage.html');
const firstLine = (e) => String((e && (e.message || e.stack)) || e || 'unknown error').split('\n')[0];

/** Append a cache-busting nonce to every relative ESM specifier (recursive hot reload). */
export function rewriteModuleImports(source, nonce) {
  const tag = String(nonce || '').trim();
  if (!tag) return source;
  const enc = encodeURIComponent(tag);
  return String(source).replace(
    /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+)\2/g,
    (match, lead, quote, spec) => {
      if (/[?&]v=/.test(spec)) return match;
      const join = spec.includes('?') ? '&' : '?';
      return `${lead}${quote}${spec}${join}v=${enc}${quote}`;
    },
  );
}

/** Watch a film directory recursively (portable; one fs.watch per directory). */
export function watchTree(rootDir, onChange, { ignore = /(^|[\\/])(\.git|node_modules|styleframes|output)([\\/]|$)/ } = {}) {
  const watchers = [];
  const seen = new Set();
  const watchDir = (dir) => {
    const abs = path.resolve(dir);
    if (seen.has(abs)) return;
    seen.add(abs);
    let entries = [];
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    try {
      const w = fs.watch(abs, { persistent: false }, (event, filename) => {
        const name = filename ? String(filename) : '';
        if (name && ignore.test(name)) return;
        onChange(path.join(abs, name));
        if (event === 'rename' && name) {
          try {
            if (fs.statSync(path.join(abs, name)).isDirectory()) watchDir(path.join(abs, name));
          } catch { /* deleted */ }
        }
      });
      w.on('error', () => {});
      watchers.push(w);
    } catch { /* watch unsupported for this dir */ }
    for (const entry of entries) {
      if (entry.isDirectory() && !ignore.test(entry.name)) watchDir(path.join(abs, entry.name));
    }
  };
  watchDir(rootDir);
  return () => {
    for (const w of watchers) { try { w.close(); } catch { /* ignore */ } }
    watchers.length = 0;
  };
}

export async function startV2StaticServer({
  baseDir, port = 0, preview = null, onChunk = null, onProgressPost = null,
} = {}) {
  const sseClients = new Set();
  const sendText = (res, code, msg) => {
    res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(msg);
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const { pathname } = url;
    const nonce = url.searchParams.get('v') || '';

    // Studio v2: server-sent events for recursive hot reload.
    if (req.method === 'GET' && pathname === '/__codepop__/events' && preview) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(': connected\n\n');
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if (req.method === 'GET' && pathname === '/__codepop__/preview-meta.json' && preview) {
      Promise.resolve()
        .then(() => preview.getMeta())
        .then((payload) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(payload));
        })
        .catch((err) => {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: firstLine(err) }));
        });
      return;
    }
    if (req.method === 'GET' && pathname === '/__codepop__/preview-audio.wav' && preview) {
      const audioPath = typeof preview.getAudioPath === 'function' ? preview.getAudioPath() : null;
      if (!audioPath || !fs.existsSync(audioPath)) return sendText(res, 404, 'Not Found');
      return sendFile(req, res, audioPath);
    }
    if (req.method === 'POST' && pathname === '/__codepop__/styleframe' && preview) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', async () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const out = await preview.onStyleframe(Number(body.t) || 0);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, ...out }));
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: firstLine(err) }));
        }
      });
      req.on('error', () => sendText(res, 500, 'Upload stream error'));
      return;
    }
    // WebCodecs in-page encoder chunk / progress sink (same protocol as v1).
    if (req.method === 'POST' && pathname === '/__wc_chunk' && typeof onChunk === 'function') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', async () => {
        try {
          await onChunk(Buffer.concat(chunks));
          res.writeHead(204);
          res.end();
        } catch (err) {
          sendText(res, 500, firstLine(err));
        }
      });
      req.on('error', () => sendText(res, 500, 'Upload stream error'));
      return;
    }
    if (req.method === 'POST' && pathname === '/__wc_progress' && typeof onProgressPost === 'function') {
      let body = '';
      req.on('data', (c) => { body += c.toString('utf8'); });
      req.on('end', () => {
        try { onProgressPost(JSON.parse(body)); } catch { /* ignore */ }
        res.writeHead(204);
        res.end();
      });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain' }); return res.end('Method Not Allowed');
    }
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
    // Hot reload: rewrite relative imports of film modules to carry the same nonce,
    // so scenes/*.mjs and any nested ESM graph bypass the browser's module cache too.
    if (nonce && /\.(mjs|js)$/i.test(filePath) && filePath !== STAGE_FILE) {
      return fsPromises.readFile(filePath, 'utf8')
        .then((source) => {
          const body = rewriteModuleImports(source, nonce);
          res.writeHead(200, {
            'Content-Type': getMimeType(filePath),
            'Content-Length': Buffer.byteLength(body),
            'Cache-Control': 'no-store',
          });
          res.end(req.method === 'HEAD' ? undefined : body);
        })
        .catch(() => sendText(res, 500, 'Internal Server Error'));
    }
    return sendFile(req, res, filePath);
  });
  const heartbeat = setInterval(() => {
    for (const client of sseClients) { try { client.write(': ping\n\n'); } catch { sseClients.delete(client); } }
  }, 25000);
  heartbeat.unref?.();
  return new Promise((resolve, reject) => {
    server.once('error', (err) => { clearInterval(heartbeat); reject(err); });
    server.listen(port, '127.0.0.1', () => {
      const actual = server.address().port;
      resolve({
        baseUrl: `http://127.0.0.1:${actual}`,
        port: actual,
        broadcast(event, data) {
          const frame = `event: ${event}\ndata: ${JSON.stringify(data || {})}\n\n`;
          for (const client of sseClients) {
            try { client.write(frame); } catch { sseClients.delete(client); }
          }
        },
        close: () => new Promise((r) => {
          clearInterval(heartbeat);
          for (const client of sseClients) { try { client.end(); } catch { /* ignore */ } }
          sseClients.clear();
          server.close(r);
          server.closeAllConnections?.();
        }),
      });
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

export async function resolveFilmAudio(loaded, { noAudio = false, sampleRate = 44100 } = {}) {
  if (noAudio || !loaded.module.audio) {
    const duration = loaded.meta.duration || 10;
    return { cues: [], audioLevel: new Array(Math.max(1, Math.ceil(duration * 30))).fill(0), duration, samples: null, sampleRate };
  }
  const tl = await buildAudioTimeline({ audio: loaded.module.audio, meta: loaded.module.meta || {}, baseDir: loaded.baseDir, tools: checkAudioTools(), sampleRate });
  return { cues: tl.cues, audioLevel: tl.audioLevel, duration: tl.duration, samples: tl.samples, sampleRate: tl.sampleRate };
}

export async function initV2Page(page, baseUrl, filmPath, meta, safeZone, extra = {}) {
  await page.goto(`${baseUrl}/__codepop__/stage.html`);
  const filmUrl = extra.filmUrl || `${baseUrl}/${encodeURIComponent(path.basename(filmPath))}`;
  const payload = {
    filmUrl, width: meta.width, height: meta.height, fps: meta.fps, duration: meta.duration, title: meta.title,
    safeZone, cues: extra.cues || [], audioLevel: extra.audioLevel || [],
  };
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

/** Decide the v2 render engine from the runtime DOM eligibility probe. */
export function resolveV2RenderEngine(requested = 'auto', eligibility = null) {
  const req = String(requested || 'auto').toLowerCase();
  if (req === 'cdp') return { engine: 'cdp', requested: req, reason: 'explicitly requested cdp' };
  if (!eligibility) return { engine: 'cdp', requested: req, reason: 'no runtime eligibility probe' };
  if (eligibility.eligible) {
    return { engine: 'webcodecs', requested: req, reason: 'pure Canvas/WebGL film (no visual DOM)' };
  }
  const why = (Array.isArray(eligibility.reasons) && eligibility.reasons[0]) || 'film renders visual DOM/SVG';
  return { engine: 'cdp', requested: req, reason: `fallback to cdp: ${why}` };
}

/**
 * v2 video render. Audio-first duration, deterministic software capture, AAC mux.
 * Pure Canvas/WebGL films take the WebCodecs path under --engine auto|webcodecs;
 * DOM/SVG films (or encoder failures) fall back to CDP with an explicit progress note.
 */
export async function renderV2Video({
  filmPath, outPath, width, height, fps, duration, concurrency = 1,
  format = 'jpeg', quality = 90, browserGpu = 'software', ffmpegBin = null, noAudio = false,
  engine = 'auto', onProgress,
} = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const audio = await resolveFilmAudio(loaded, { noAudio });
  const meta = { ...loaded.meta, duration: audio.duration };
  if (!meta.duration) throw new Error('Video render requires a duration (set film meta.duration or pass --duration).');
  const totalFrames = Math.max(1, Math.round(meta.duration * meta.fps));
  const targetOut = path.resolve(outPath || path.join(loaded.baseDir, 'output', `${meta.title || 'film'}.mp4`));
  await fsPromises.mkdir(path.dirname(targetOut), { recursive: true });
  const tmp = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-v2-video-'));
  const bin = ffmpegBin || checkAudioTools()?.ffmpeg || 'ffmpeg';
  const hasAudio = Boolean(audio.samples && audio.samples.length > 0);
  let wavPath = null;
  if (hasAudio) {
    wavPath = path.join(tmp, 'mix.wav');
    writeWav(wavPath, audio.samples, 2, audio.sampleRate);
  }
  let wcSink = null;
  const server = await startV2StaticServer({
    baseDir: loaded.baseDir,
    onChunk: async (buf) => { if (wcSink) await wcSink(buf); },
    onProgressPost: (row) => {
      if (!row || !Number.isFinite(row.frame)) return;
      onProgress?.({
        phase: 'render', frame: row.frame, totalFrames: row.totalFrames || totalFrames,
        percent: Math.min(100, Math.round((row.frame / (row.totalFrames || totalFrames)) * 100)), message: 'webcodecs',
      });
    },
  });
  const browser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu });
  try {
    const probe = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    await initV2Page(probe, server.baseUrl, loaded.filmPath, meta, null, audio);

    const engineDecision = engine === 'cdp'
      ? resolveV2RenderEngine('cdp')
      : resolveV2RenderEngine(engine, await probe.evaluate('window.__CODEPOP_V2_WC_ELIGIBLE__()')
        .catch((e) => ({ eligible: false, reasons: [firstLine(e)] })));

    if (engineDecision.engine === 'webcodecs') {
      let h264Path = null;
      let stream = null;
      try {
        onProgress?.({ phase: 'browser', message: `WebCodecs: ${engineDecision.reason}` });
        h264Path = path.join(tmp, 'video.h264');
        stream = fs.createWriteStream(h264Path);
        const sink = { write: (buf) => new Promise((resolve, reject) => {
          if (stream.write(buf)) return resolve();
          const onDrain = () => { stream.off('error', onErr); resolve(); };
          const onErr = (e) => { stream.off('drain', onDrain); reject(e); };
          stream.once('drain', onDrain);
          stream.once('error', onErr);
        }) };
        wcSink = sink.write;
        const bitrate = resolveWebCodecsBitrate({ width: meta.width, height: meta.height, fps: meta.fps });
        const codec = pickAvcCodec(meta.width, meta.height);
        const res = await probe.evaluate(`window.__CODEPOP_V2_WC_ENCODE__(${JSON.stringify({ fps: meta.fps, totalFrames, bitrate, codec })})`);
        if (!res || !res.ok) throw new Error((res && res.error) || 'WebCodecs encode failed');
        wcSink = null;
        await new Promise((resolve, reject) => {
          stream.once('error', reject);
          stream.end(resolve);
        });
        onProgress?.({ phase: 'encode', message: 'Muxing WebCodecs H.264 + audio...' });
        await muxAnnexBToMp4({
          ffmpegBin: bin, h264Path, wavPath, absOutPath: targetOut,
          fps: meta.fps, totalDuration: meta.duration,
        });
        return { outPath: targetOut, meta, totalFrames, hasAudio, cues: audio.cues, engine: 'webcodecs' };
      } catch (err) {
        wcSink = null;
        try { if (stream) stream.destroy(); } catch { /* ignore */ }
        onProgress?.({
          phase: 'browser',
          message: `WebCodecs unavailable (${firstLine(err)}); falling back to CDP — no frames dropped.`,
        });
      }
    } else if (engine === 'webcodecs') {
      onProgress?.({
        phase: 'browser',
        message: `WebCodecs ineligible (${engineDecision.reason}); falling back to CDP — no frames dropped.`,
      });
    }

    // CDP path (reuses the probe page as worker 0).
    const workers = Math.max(1, Math.min(6, Math.round(Number(concurrency) || 1)));
    const pages = [probe];
    for (let i = 1; i < workers; i++) {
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
    const inputPattern = path.join(tmp, `frame-%06d.${ext}`);
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-fflags', '+bitexact', '-flags:v', '+bitexact',
      '-framerate', String(meta.fps), '-i', inputPattern];
    if (hasAudio) args.push('-i', wavPath, '-c:a', 'aac', '-b:a', '192k', '-shortest');
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', targetOut);
    await runProcess(bin, args);
    return { outPath: targetOut, meta, totalFrames, hasAudio, cues: audio.cues, engine: 'cdp' };
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    await safeRemoveDir(tmp);
  }
}

/**
 * Studio v2: live preview with recursive hot reload (film.mjs + scenes/ + assets),
 * per-frame scrubbing, safe-zone overlays, cue timeline markers, live audio, and
 * one-click styleframe export (captured by a separate headless page, so the UI
 * never leaks into the PNG).
 */
export async function startV2Preview({
  filmPath, port = 4321, width, height, fps, duration, noAudio = false,
} = {}) {
  const absFilm = path.resolve(filmPath);
  const baseDir = path.dirname(absFilm);
  const overrides = { width, height, fps, duration };
  const tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-v2-studio-'));
  let nonce = String(Date.now());
  let current = null;
  let captureBrowser = null;
  let capturePage = null;
  let closed = false;
  let server = null;

  const loadCurrent = async (tag) => {
    const loaded = await loadFilmModule(absFilm, overrides, { nonce: tag });
    const audio = await resolveFilmAudio(loaded, { noAudio });
    const meta = { ...loaded.meta, duration: audio.duration || loaded.meta.duration || 10 };
    let audioPath = null;
    if (audio.samples && audio.samples.length) {
      audioPath = path.join(tmpDir, 'preview-audio.wav');
      writeWav(audioPath, audio.samples, 2, audio.sampleRate);
    }
    return { loaded, audio, meta, audioPath };
  };
  current = await loadCurrent(nonce);

  const resetCapturePage = async () => {
    if (captureBrowser) await captureBrowser.close().catch(() => {});
    captureBrowser = null;
    capturePage = null;
  };
  const ensureCapturePage = async () => {
    if (capturePage) return capturePage;
    const meta = current.meta;
    captureBrowser = await CdpBrowser.launch({
      executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu: 'software',
    });
    capturePage = await captureBrowser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    await initV2Page(capturePage, server.baseUrl, absFilm, meta, null, current.audio);
    return capturePage;
  };

  server = await startV2StaticServer({
    baseDir,
    port,
    preview: {
      getMeta: async () => ({
        studio: true,
        filmUrl: `${server.baseUrl}/${encodeURIComponent(path.basename(absFilm))}?v=${encodeURIComponent(nonce)}`,
        width: current.meta.width,
        height: current.meta.height,
        fps: current.meta.fps,
        duration: current.meta.duration,
        title: current.meta.title,
        safeZone: null,
        cues: current.audio.cues || [],
        audioLevel: current.audio.audioLevel || [],
        audioUrl: current.audioPath ? '/__codepop__/preview-audio.wav' : null,
        revision: nonce,
      }),
      getAudioPath: () => current.audioPath,
      onStyleframe: async (t) => {
        const page = await ensureCapturePage();
        const tt = Math.max(0, Math.min(Number(t) || 0, current.meta.duration - 1e-3));
        const buf = await captureV2Frame(page, tt);
        const dir = path.join(baseDir, 'styleframes');
        await fsPromises.mkdir(dir, { recursive: true });
        const fp = path.join(dir, `studio-${tt.toFixed(3)}s.png`);
        await fsPromises.writeFile(fp, buf);
        return { path: fp, t: tt };
      },
    },
  });

  let timer = null;
  let lastChanged = '';
  const stopWatch = watchTree(baseDir, (file) => {
    lastChanged = file || '';
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (closed) return;
      const nextNonce = String(Date.now());
      try {
        const next = await loadCurrent(nextNonce);
        nonce = nextNonce;
        current = next;
        await resetCapturePage();
        server.broadcast('reload', {
          nonce,
          changed: lastChanged ? path.relative(baseDir, lastChanged) : '',
          meta: { width: next.meta.width, height: next.meta.height, fps: next.meta.fps, duration: next.meta.duration },
        });
      } catch (err) {
        server.broadcast('reload-error', { error: firstLine(err) });
      }
    }, 150);
  });

  return {
    url: `${server.baseUrl}/__codepop__/stage.html?studio=1`,
    port: server.port,
    meta: current.meta,
    server,
    async close() {
      closed = true;
      clearTimeout(timer);
      stopWatch();
      await resetCapturePage();
      await server.close().catch(() => {});
      await safeRemoveDir(tmpDir);
    },
  };
}
