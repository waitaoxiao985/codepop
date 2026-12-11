import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadStoryboardFile, normalizeStoryboard, reflowTimeline, validateStoryboard } from './schema.mjs';
import { prepareAudioBundle } from './audio/voiceover.mjs';
import { prepareVideoPlates } from './renderer.mjs';
import { getMimeType, resolveAssetPath, resolveSafeFile, safeRemoveDir, sendFile } from './utils.mjs';

const WEB_DIR = fileURLToPath(new URL('./web', import.meta.url));
const LEGACY_DIR = fileURLToPath(new URL('./legacy', import.meta.url));
const PKG_PATH = fileURLToPath(new URL('../package.json', import.meta.url));
const VIDEO_MIME_TYPES = Object.freeze({
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
});

function sendAssetFile(req, res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const videoMime = VIDEO_MIME_TYPES[ext];
  if (!videoMime) return sendFile(req, res, filePath);
  try {
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const headers = {
      'Content-Type': videoMime || getMimeType(filePath),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
    };
    const match = typeof req.headers.range === 'string' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range.trim());
    if (match && total > 0) {
      const start = match[1] ? Number.parseInt(match[1], 10) : Math.max(0, total - Number.parseInt(match[2] || '0', 10));
      let end = match[1] && match[2] ? Number.parseInt(match[2], 10) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < total) {
        end = Math.min(end, total - 1);
        headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
        headers['Content-Length'] = end - start + 1;
        res.writeHead(206, headers);
        if (req.method === 'HEAD') return res.end();
        const stream = fs.createReadStream(filePath, { start, end });
        stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
        stream.pipe(res);
        return;
      }
    }
    headers['Content-Length'] = total;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
    stream.pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
}

function computeVideoPlateSignature(plan, baseDir) {
  const fps = Number(plan?.meta?.fps) || 30;
  const items = [];
  for (const sc of plan?.scenes || []) {
    if (!sc?.videoPlate) continue;
    const rawSrc = typeof sc.videoPlate === 'string' ? sc.videoPlate.trim() : String(sc.videoPlate.src || '').trim();
    let stamp = null;
    if (rawSrc && baseDir) {
      const resolved = resolveAssetPath(baseDir, rawSrc);
      if (resolved) {
        try {
          const st = fs.statSync(resolved);
          stamp = `${st.mtimeMs}:${st.size}`;
        } catch {}
      }
    }
    items.push({ id: sc.id, duration: sc.duration, fps, videoPlate: sc.videoPlate, stamp });
  }
  return items.length > 0 ? JSON.stringify(items) : '';
}

function readRequestBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        req.resume();
        reject(Object.assign(new Error(`Payload exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`), { statusCode: 413 }));
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      if (!settled) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (!settled) reject(err);
    });
  });
}

export function computeAudioSignature(plan, baseDir = null) {
  const meta = plan?.meta || {};
  let bgmFileStamp = null;
  if (typeof meta.bgmFile === 'string' && meta.bgmFile.trim()) {
    const dir = baseDir || plan?.baseDir;
    const resolved = path.isAbsolute(meta.bgmFile)
      ? meta.bgmFile
      : (dir ? resolveAssetPath(dir, meta.bgmFile.trim()) : null);
    if (resolved) {
      try {
        const st = fs.statSync(resolved);
        bgmFileStamp = `${st.mtimeMs}:${st.size}`;
      } catch {}
    }
  }
  return JSON.stringify({
    bgm: meta.bgm,
    bgmFile: meta.bgmFile,
    bgmFileStamp,
    bgmOffset: meta.bgmOffset,
    bgmGain: meta.bgmGain,
    bpm: meta.bpm,
    beatOffset: meta.beatOffset,
    musicKey: meta.musicKey,
    pace: meta.pace,
    cutOnBeat: meta.cutOnBeat,
    snapSubtitlesToBeat: meta.snapSubtitlesToBeat,
    voice: meta.voice,
    voiceRate: meta.voiceRate,
    totalDuration: plan?.totalDuration,
    cuts: plan?.cuts,
    scenes: (plan?.scenes || []).map((s) => ({
      id: s.id,
      type: s.type,
      start: s.start,
      duration: s.duration,
      transition: s.transition,
      sfx: s.sfx,
      hush: s.hush,
      voiceover: s.voiceover,
    })),
  });
}

function sendJson(res, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function sendHtml(req, res, html) {
  const body = Buffer.from(html, 'utf8');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function serveBufferWithRange(req, res, buffer, contentType) {
  const total = buffer.length;
  let status = 200;
  let body = buffer;
  const headers = { 'Content-Type': contentType, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const match = typeof req.headers.range === 'string' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range.trim());
  if (match) {
    const start = match[1] ? Number.parseInt(match[1], 10) : Math.max(0, total - Number.parseInt(match[2] || '0', 10));
    let end = match[1] && match[2] ? Number.parseInt(match[2], 10) : total - 1;
    if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < total) {
      end = Math.min(end, total - 1);
      body = buffer.subarray(start, end + 1);
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
    }
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

export async function startStudio({ storyboardPath, port = 4321, enableAudio = false } = {}) {
  if (!storyboardPath || typeof storyboardPath !== 'string') throw new Error('startStudio requires a storyboardPath');
  const absStoryboardPath = path.resolve(storyboardPath);
  if (!fs.existsSync(absStoryboardPath)) throw new Error(`Storyboard file not found: ${absStoryboardPath}`);

  let version = '0.0.0';
  try {
    version = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8')).version || version;
  } catch {}

  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-studio-'));
  let cachedStamp = null;
  let cachedPlan = null;
  let cachedAudio = null;
  let audioBuildPromise = null;
  let cachedPlates = null;
  let platesBuildPromise = null;
  let lastSelfWriteAt = 0;

  const getFileStamp = async () => {
    const stat = await fsPromises.stat(absStoryboardPath);
    return `${stat.mtimeMs}:${stat.size}`;
  };

  const sseClients = new Set();
  const broadcastSse = (msg) => {
    for (const client of [...sseClients]) {
      try { client.write(msg); } catch { sseClients.delete(client); }
    }
  };
  const broadcastReload = () => broadcastSse(`event: reload\ndata: ${JSON.stringify({ type: 'reload', ts: Date.now() })}\n\n`);
  const heartbeatTimer = setInterval(() => broadcastSse(': ping\n\n'), 20000);
  heartbeatTimer.unref?.();

  let watchDebounce = null;
  let watcher = null;
  const moduleWatchers = new Map();
  const triggerWatchedReload = () => {
    clearTimeout(watchDebounce);
    watchDebounce = setTimeout(() => {
      if (Date.now() - lastSelfWriteAt < 350) return;
      cachedStamp = cachedPlan = cachedAudio = audioBuildPromise = cachedPlates = platesBuildPromise = null;
      broadcastReload();
    }, 140);
  };
  function syncModuleWatchers(plan) {
    const baseDir = path.dirname(absStoryboardPath);
    const wantedDirs = new Set();
    for (const sc of plan?.scenes || []) {
      if (sc?.type !== 'custom' || typeof sc?.props?.module !== 'string') continue;
      const resolved = resolveAssetPath(baseDir, sc.props.module.trim());
      if (resolved) wantedDirs.add(path.dirname(resolved));
    }
    for (const [dir, w] of [...moduleWatchers.entries()]) {
      if (!wantedDirs.has(dir)) {
        try { w.close(); } catch {}
        moduleWatchers.delete(dir);
      }
    }
    for (const dir of wantedDirs) {
      if (moduleWatchers.has(dir)) continue;
      try {
        const w = fs.watch(dir, { persistent: false }, (_ev, filename) => {
          const nameStr = filename ? String(filename) : '';
          if (nameStr && !/\.(?:mjs|js|glsl|frag)$/i.test(nameStr)) return;
          triggerWatchedReload();
        });
        w.on('error', () => {});
        moduleWatchers.set(dir, w);
      } catch {}
    }
  }

  async function loadCurrentPlan(overrides = {}) {
    const hasOverrides = Boolean(overrides.aspect || overrides.theme || overrides.style || overrides.bgm || overrides.fps);
    const stamp = await getFileStamp();
    if (!hasOverrides && cachedPlan && cachedStamp === stamp) return { plan: cachedAudio?.plan || cachedPlan, stamp };
    const freshPlan = await loadStoryboardFile(absStoryboardPath, overrides);
    if (!hasOverrides) {
      const nextSig = computeAudioSignature(freshPlan, path.dirname(absStoryboardPath));
      if (cachedStamp !== stamp || (cachedAudio && cachedAudio.audioSig !== nextSig)) cachedAudio = audioBuildPromise = null;
      cachedStamp = stamp;
      cachedPlan = freshPlan;
      syncModuleWatchers(freshPlan);
    }
    return { plan: freshPlan, stamp };
  }

  async function ensureAudio() {
    const { plan, stamp } = await loadCurrentPlan();
    const audioSig = computeAudioSignature(plan, path.dirname(absStoryboardPath));
    if (cachedAudio?.stamp === stamp && cachedAudio?.audioSig === audioSig) return cachedAudio;
    if (audioBuildPromise) {
      const inFlight = await audioBuildPromise;
      if (inFlight?.stamp === stamp && inFlight?.audioSig === audioSig) return inFlight;
    }
    audioBuildPromise = (async () => {
      try {
        const bundle = await prepareAudioBundle(plan, { outDir: tempDir, enableVo: Boolean(enableAudio), reflowTimeline });
        const wavBuffer = bundle.wavPath && fs.existsSync(bundle.wavPath) ? await fsPromises.readFile(bundle.wavPath) : null;
        const resolvedPlan = bundle.plan || plan;
        cachedAudio = {
          stamp, audioSig, plan: resolvedPlan, bpm: bundle.bpm || resolvedPlan?.meta?.bpm || 128,
          beatEnergy: Array.isArray(bundle.beatEnergy) ? bundle.beatEnergy : [],
          hasAudio: Boolean(wavBuffer && wavBuffer.length > 44), wavBuffer,
          style: resolvedPlan.meta.bgm, duration: resolvedPlan.totalDuration, voSummary: bundle.voSummary ?? null,
        };
        return cachedAudio;
      } finally {
        audioBuildPromise = null;
      }
    })();
    return audioBuildPromise;
  }

  async function ensureVideoPlates(plan) {
    const baseDir = plan?.baseDir || path.dirname(absStoryboardPath);
    const plateSig = computeVideoPlateSignature(plan, baseDir);
    if (!plateSig) return plan;

    if (cachedPlates && cachedPlates.sig === plateSig) {
      const runtimes = cachedPlates.runtimes;
      for (let i = 0; i < (plan.scenes || []).length; i += 1) {
        const key = `${i}:${plan.scenes[i]?.id || ''}`;
        if (runtimes.has(key)) plan.scenes[i]._videoPlateRuntime = runtimes.get(key);
      }
      return plan;
    }

    if (platesBuildPromise && platesBuildPromise.sig === plateSig) {
      await platesBuildPromise.promise;
      if (cachedPlates && cachedPlates.sig === plateSig) {
        for (let i = 0; i < (plan.scenes || []).length; i += 1) {
          const key = `${i}:${plan.scenes[i]?.id || ''}`;
          if (cachedPlates.runtimes.has(key)) plan.scenes[i]._videoPlateRuntime = cachedPlates.runtimes.get(key);
        }
      }
      return plan;
    }

    const work = (async () => {
      try {
        await prepareVideoPlates(plan, { tempDir, baseDir });
        const runtimes = new Map();
        for (let i = 0; i < (plan.scenes || []).length; i += 1) {
          const sc = plan.scenes[i];
          if (sc?._videoPlateRuntime) runtimes.set(`${i}:${sc.id || ''}`, sc._videoPlateRuntime);
        }
        cachedPlates = { sig: plateSig, runtimes };
      } catch (err) {
        console.warn(`[studio] videoPlate preparation warning: ${err?.message || err}`);
      } finally {
        if (platesBuildPromise?.sig === plateSig) platesBuildPromise = null;
      }
    })();
    platesBuildPromise = { sig: plateSig, promise: work };
    await work;
    return plan;
  }

  await loadCurrentPlan();
  if (enableAudio) {
    try { await ensureAudio(); } catch {}
  }

  const targetBase = path.basename(absStoryboardPath);
  try {
    watcher = fs.watch(path.dirname(absStoryboardPath), { persistent: false }, (_ev, filename) => {
      const nameStr = filename ? String(filename) : '';
      if (filename && (process.platform === 'win32' ? nameStr.toLowerCase() !== targetBase.toLowerCase() : nameStr !== targetBase)) return;
      triggerWatchedReload();
    });
    watcher.on('error', () => {});
  } catch { watcher = null; }

  async function handleSaveStoryboard(req, res) {
    try {
      if (path.extname(absStoryboardPath).toLowerCase() !== '.json') {
        return sendJson(res, 400, { ok: false, errors: ['Live JSON saving is only supported for .json storyboard files'] });
      }
      const rawBody = await readRequestBody(req, 2 * 1024 * 1024);
      let parsed;
      try { parsed = JSON.parse(rawBody); } catch (e) {
        return sendJson(res, 400, { ok: false, errors: [`Invalid JSON: ${e.message}`] });
      }
      const validation = validateStoryboard(parsed);
      if (!validation.valid) return sendJson(res, 400, { ok: false, errors: validation.errors });

      const normalizedPlan = normalizeStoryboard(parsed, { baseDir: path.dirname(absStoryboardPath) });
      lastSelfWriteAt = Date.now();
      await fsPromises.writeFile(absStoryboardPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
      cachedStamp = await getFileStamp();
      cachedPlan = normalizedPlan;
      cachedAudio = audioBuildPromise = cachedPlates = platesBuildPromise = null;
      broadcastReload();
      sendJson(res, 200, { ok: true, plan: normalizedPlan });
    } catch (err) {
      sendJson(res, err?.statusCode === 413 ? 413 : 400, { ok: false, errors: err?.validationErrors || [err?.message || 'Failed to save storyboard'] });
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const { pathname } = urlObj;
      if (pathname === '/api/storyboard' && req.method === 'POST') return await handleSaveStoryboard(req, res);
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method Not Allowed');

      if (pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
        });
        res.write(': connected\n\n');
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }
      if (pathname === '/api/storyboard') {
        try {
          const overrides = {};
          for (const key of ['aspect', 'theme', 'style', 'bgm', 'fps']) {
            const val = urlObj.searchParams.get(key);
            if (val) overrides[key] = key === 'fps' ? Number(val) : val;
          }
          const { plan } = await loadCurrentPlan(overrides);
          await ensureVideoPlates(plan);
          return sendJson(res, 200, plan);
        } catch (err) {
          return sendJson(res, 400, { error: err.message, errors: err.validationErrors || [err.message] });
        }
      }
      if (pathname === '/api/audio-meta') {
        try {
          const a = await ensureAudio();
          return sendJson(res, 200, { bpm: a.bpm, beatEnergy: a.beatEnergy, hasAudio: a.hasAudio, duration: a.duration, style: a.style });
        } catch (err) {
          return sendJson(res, 200, { bpm: cachedPlan?.meta?.bpm || 128, beatEnergy: [], hasAudio: false, error: err.message });
        }
      }
      if (pathname === '/api/audio.wav') {
        try {
          const a = await ensureAudio();
          return a.wavBuffer ? serveBufferWithRange(req, res, a.wavBuffer, 'audio/wav') : sendText(res, 404, 'Audio unavailable');
        } catch (err) {
          return sendText(res, 500, `Failed to synthesize audio: ${err.message}`);
        }
      }
      if (pathname.startsWith('/__plates__/')) {
        let plateRel;
        try { plateRel = decodeURIComponent(pathname.slice(12)).replace(/^\/+/, ''); } catch {
          return sendText(res, 400, 'Bad Request');
        }
        const plateFile = resolveSafeFile(path.join(tempDir, 'video-plates'), plateRel);
        return plateFile ? sendFile(req, res, plateFile) : sendText(res, 404, 'Plate frame not found');
      }
      if (pathname.startsWith('/assets/')) {
        const assetFile = resolveAssetPath(cachedPlan?.baseDir || path.dirname(absStoryboardPath), pathname.slice(8));
        return assetFile ? sendAssetFile(req, res, assetFile) : sendText(res, 404, 'Asset not found');
      }
      if (pathname.startsWith('/legacy/')) {
        let legacyRel;
        try { legacyRel = decodeURIComponent(pathname.slice('/legacy/'.length)); } catch {
          return sendText(res, 400, 'Bad Request');
        }
        const legacyFile = resolveSafeFile(LEGACY_DIR, legacyRel);
        return legacyFile ? sendFile(req, res, legacyFile) : sendText(res, 404, 'Not Found');
      }

      let rel;
      try { rel = decodeURIComponent(pathname === '/' ? '/studio.html' : pathname).replace(/^\/+/, ''); } catch {
        return sendText(res, 400, 'Bad Request');
      }
      if (rel.includes('\0')) return sendText(res, 400, 'Bad Request');
      const candidate = resolveSafeFile(WEB_DIR, rel);
      if (!candidate) return sendText(res, 404, 'Not Found');
      if (path.resolve(candidate).toLowerCase() === path.resolve(WEB_DIR, 'studio.html').toLowerCase()) {
        try {
          const html = await fsPromises.readFile(candidate, 'utf8');
          return sendHtml(req, res, html.replaceAll('__VERSION__', version));
        } catch {
          return sendText(res, 500, 'Internal Server Error');
        }
      }
      return sendFile(req, res, candidate);
    } catch (err) {
      if (!res.headersSent) sendText(res, 500, err?.message || 'Internal Server Error');
      else res.end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const actualPort = server.address().port;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    clearTimeout(watchDebounce);
    clearInterval(heartbeatTimer);
    try { watcher?.close(); } catch {}
    for (const w of moduleWatchers.values()) { try { w.close(); } catch {} }
    moduleWatchers.clear();
    for (const client of [...sseClients]) {
      try { client.end(); } catch {}
    }
    sseClients.clear();
    await new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
    await safeRemoveDir(tempDir, 6, 150);
  };

  return { url: `http://127.0.0.1:${actualPort}`, port: actualPort, server, close };
}
