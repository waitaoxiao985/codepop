import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadStoryboardFile, normalizeStoryboard, reflowTimeline, validateStoryboard } from './schema.mjs';
import { prepareAudioBundle } from './audio/voiceover.mjs';

const WEB_DIR = fileURLToPath(new URL('./web', import.meta.url));

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
});

function getMimeType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function isInsideDir(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function resolveAssetPath(baseDir, rawRelPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawRelPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;

  const trimmed = decoded.replace(/^[/\\]+/, '');
  if (!trimmed) return null;

  const absBase = path.resolve(baseDir);
  const direct = path.resolve(absBase, trimmed);
  if (isInsideDir(absBase, direct) && fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return direct;
  }

  const underAssets = path.resolve(absBase, 'assets', trimmed);
  if (isInsideDir(absBase, underAssets) && fs.existsSync(underAssets) && fs.statSync(underAssets).isFile()) {
    return underAssets;
  }

  return null;
}

function readRequestBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error(`Payload exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`);
        err.statusCode = 413;
        fail(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', (err) => fail(err));
  });
}

function computeAudioSignature(plan) {
  return JSON.stringify({
    bgm: plan?.meta?.bgm,
    voice: plan?.meta?.voice,
    voiceRate: plan?.meta?.voiceRate,
    totalDuration: plan?.totalDuration,
    cuts: plan?.cuts,
    scenes: (plan?.scenes || []).map((s) => ({
      id: s.id,
      type: s.type,
      duration: s.duration,
      transition: s.transition,
      sfx: s.sfx,
      voiceover: s.voiceover,
    })),
  });
}

function sendJson(res, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveBufferWithRange(req, res, buffer, contentType) {
  const total = buffer.length;
  const rangeHeader = req.headers.range;

  if (rangeHeader && typeof rangeHeader === 'string') {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      let start = match[1] ? Number.parseInt(match[1], 10) : 0;
      let end = match[2] ? Number.parseInt(match[2], 10) : total - 1;
      if (!match[1] && match[2]) {
        const suffix = Number.parseInt(match[2], 10);
        start = Math.max(0, total - suffix);
        end = total - 1;
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < total) {
        end = Math.min(end, total - 1);
        const chunk = buffer.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Length': chunk.length,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        });
        res.end(req.method === 'HEAD' ? undefined : chunk);
        return;
      }
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': total,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  res.end(req.method === 'HEAD' ? undefined : buffer);
}

export async function startStudio({ storyboardPath, port = 4321, enableAudio = false } = {}) {
  if (!storyboardPath || typeof storyboardPath !== 'string') {
    throw new Error('startStudio requires a storyboardPath');
  }

  const absStoryboardPath = path.resolve(storyboardPath);
  if (!fs.existsSync(absStoryboardPath)) {
    throw new Error(`Storyboard file not found: ${absStoryboardPath}`);
  }

  const absWebDir = path.resolve(WEB_DIR);
  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-studio-'));

  let cachedStamp = null;
  let cachedPlan = null;
  let cachedAudio = null;
  let audioBuildPromise = null;
  let lastSelfWriteAt = 0;

  async function getFileStamp() {
    const stat = await fsPromises.stat(absStoryboardPath);
    return `${stat.mtimeMs}:${stat.size}`;
  }

  function invalidateCache() {
    cachedStamp = null;
    cachedPlan = null;
    cachedAudio = null;
    audioBuildPromise = null;
  }

  async function loadCurrentPlan(overrides = {}) {
    const hasOverrides = Boolean(
      overrides.aspect || overrides.theme || overrides.style || overrides.bgm || overrides.fps,
    );
    const stamp = await getFileStamp();
    if (!hasOverrides && cachedPlan && cachedStamp === stamp) {
      return { plan: cachedAudio?.plan || cachedPlan, stamp };
    }

    const freshPlan = await loadStoryboardFile(absStoryboardPath, overrides);
    if (!hasOverrides) {
      const nextSig = computeAudioSignature(freshPlan);
      if (cachedStamp !== stamp || (cachedAudio && cachedAudio.audioSig !== nextSig)) {
        cachedAudio = null;
        audioBuildPromise = null;
      }
      cachedStamp = stamp;
      cachedPlan = freshPlan;
    }
    return { plan: freshPlan, stamp };
  }

  async function ensureAudio() {
    const { plan, stamp } = await loadCurrentPlan();
    const audioSig = computeAudioSignature(plan);
    if (cachedAudio && cachedAudio.stamp === stamp && cachedAudio.audioSig === audioSig) {
      return cachedAudio;
    }
    if (audioBuildPromise) {
      const inFlight = await audioBuildPromise;
      if (inFlight && inFlight.stamp === stamp && inFlight.audioSig === audioSig) {
        return inFlight;
      }
    }

    audioBuildPromise = (async () => {
      try {
        const bundle = await prepareAudioBundle(plan, {
          outDir: tempDir,
          enableVo: Boolean(enableAudio),
          reflowTimeline,
        });
        const wavBuffer = bundle.wavPath && fs.existsSync(bundle.wavPath)
          ? await fsPromises.readFile(bundle.wavPath)
          : null;
        const resolvedPlan = bundle.plan || plan;
        const result = {
          stamp,
          audioSig,
          plan: resolvedPlan,
          bpm: bundle.bpm ?? 128,
          beatEnergy: Array.isArray(bundle.beatEnergy) ? bundle.beatEnergy : [],
          hasAudio: Boolean(wavBuffer && wavBuffer.length > 44),
          wavBuffer,
          style: resolvedPlan.meta.bgm,
          duration: resolvedPlan.totalDuration,
          voSummary: bundle.voSummary ?? null,
        };
        cachedAudio = result;
        return result;
      } finally {
        audioBuildPromise = null;
      }
    })();

    return audioBuildPromise;
  }

  // Validate storyboard immediately on startup (and pre-build audio when --audio is requested)
  await loadCurrentPlan();
  if (enableAudio) {
    try {
      await ensureAudio();
    } catch {
      // Allow studio to still start if optional audio preparation fails
    }
  }

  const sseClients = new Set();

  function broadcastReload() {
    const payload = JSON.stringify({ type: 'reload', ts: Date.now() });
    const message = `event: reload\ndata: ${payload}\n\n`;
    for (const client of [...sseClients]) {
      try {
        client.write(message);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  const heartbeatTimer = setInterval(() => {
    for (const client of [...sseClients]) {
      try {
        client.write(': ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 20000);
  heartbeatTimer.unref?.();

  let watchDebounce = null;
  let watcher = null;
  const targetDir = path.dirname(absStoryboardPath);
  const targetBase = path.basename(absStoryboardPath);

  try {
    watcher = fs.watch(targetDir, { persistent: false }, (_eventType, filename) => {
      if (filename) {
        const nameStr = String(filename);
        const same = process.platform === 'win32'
          ? nameStr.toLowerCase() === targetBase.toLowerCase()
          : nameStr === targetBase;
        if (!same) return;
      }
      clearTimeout(watchDebounce);
      watchDebounce = setTimeout(() => {
        if (Date.now() - lastSelfWriteAt < 350) return;
        invalidateCache();
        broadcastReload();
      }, 140);
    });
    watcher.on('error', () => {
      // ignore watcher hiccups
    });
  } catch {
    watcher = null;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = urlObj.pathname;

      if (pathname === '/api/storyboard' && req.method === 'POST') {
        try {
          if (path.extname(absStoryboardPath).toLowerCase() !== '.json') {
            sendJson(res, 400, {
              ok: false,
              errors: ['Live JSON saving is only supported for .json storyboard files'],
            });
            return;
          }

          const rawBody = await readRequestBody(req, 2 * 1024 * 1024);
          let parsed;
          try {
            parsed = JSON.parse(rawBody);
          } catch (parseErr) {
            sendJson(res, 400, {
              ok: false,
              errors: [`Invalid JSON: ${parseErr.message}`],
            });
            return;
          }

          const validation = validateStoryboard(parsed);
          if (!validation.valid) {
            sendJson(res, 400, {
              ok: false,
              errors: validation.errors,
            });
            return;
          }

          const normalizedPlan = normalizeStoryboard(parsed, {
            baseDir: path.dirname(absStoryboardPath),
          });

          const prettyJson = `${JSON.stringify(parsed, null, 2)}\n`;
          lastSelfWriteAt = Date.now();
          await fsPromises.writeFile(absStoryboardPath, prettyJson, 'utf8');

          const newStamp = await getFileStamp();
          cachedStamp = newStamp;
          cachedPlan = normalizedPlan;
          cachedAudio = null;
          audioBuildPromise = null;

          broadcastReload();
          sendJson(res, 200, { ok: true, plan: normalizedPlan });
        } catch (err) {
          const statusCode = err?.statusCode === 413 ? 413 : 400;
          sendJson(res, statusCode, {
            ok: false,
            errors: err?.validationErrors || [err?.message || 'Failed to save storyboard'],
          });
        }
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      if (pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(': connected\n\n');
        sseClients.add(res);
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      if (pathname === '/api/storyboard') {
        try {
          const overrides = {};
          const aspect = urlObj.searchParams.get('aspect');
          const theme = urlObj.searchParams.get('theme');
          const style = urlObj.searchParams.get('style');
          const bgm = urlObj.searchParams.get('bgm');
          const fps = urlObj.searchParams.get('fps');
          if (aspect) overrides.aspect = aspect;
          if (theme) overrides.theme = theme;
          if (style) overrides.style = style;
          if (bgm) overrides.bgm = bgm;
          if (fps) overrides.fps = Number(fps);
          const { plan } = await loadCurrentPlan(overrides);
          sendJson(res, 200, plan);
        } catch (err) {
          sendJson(res, 400, {
            error: err.message,
            errors: err.validationErrors || [err.message],
          });
        }
        return;
      }

      if (pathname === '/api/audio-meta') {
        try {
          const audio = await ensureAudio();
          sendJson(res, 200, {
            bpm: audio.bpm,
            beatEnergy: audio.beatEnergy,
            hasAudio: audio.hasAudio,
            duration: audio.duration,
            style: audio.style,
          });
        } catch (err) {
          sendJson(res, 200, {
            bpm: 128,
            beatEnergy: [],
            hasAudio: false,
            error: err.message,
          });
        }
        return;
      }

      if (pathname === '/api/audio.wav') {
        try {
          const audio = await ensureAudio();
          if (!audio.wavBuffer) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Audio unavailable');
            return;
          }
          serveBufferWithRange(req, res, audio.wavBuffer, 'audio/wav');
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(`Failed to synthesize audio: ${err.message}`);
        }
        return;
      }

      if (pathname.startsWith('/assets/')) {
        const baseDir = cachedPlan?.baseDir || path.dirname(absStoryboardPath);
        const assetFile = resolveAssetPath(baseDir, pathname.slice('/assets/'.length));
        if (!assetFile) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Asset not found');
          return;
        }
        const stat = fs.statSync(assetFile);
        res.writeHead(200, {
          'Content-Type': getMimeType(assetFile),
          'Content-Length': stat.size,
          'Cache-Control': 'no-store',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(assetFile).pipe(res);
        return;
      }

      // Static files under src/web/ (default "/" -> studio.html)
      let rel;
      try {
        rel = decodeURIComponent(pathname === '/' ? '/studio.html' : pathname).replace(/^\/+/, '');
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }

      if (rel.includes('\0')) {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }

      const candidate = path.resolve(absWebDir, rel);
      if (!isInsideDir(absWebDir, candidate) || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const stat = fs.statSync(candidate);
      res.writeHead(200, {
        'Content-Type': getMimeType(candidate),
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(candidate).pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end(err?.message || 'Internal Server Error');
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
  const url = `http://127.0.0.1:${actualPort}`;

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;

    clearTimeout(watchDebounce);
    clearInterval(heartbeatTimer);

    if (watcher) {
      try {
        watcher.close();
      } catch {
        // ignore
      }
    }

    for (const client of [...sseClients]) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();

    await new Promise((resolve) => {
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      server.close(() => resolve());
    });

    try {
      await fsPromises.rm(tempDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    } catch {
      // ignore temp cleanup errors
    }
  };

  return {
    url,
    port: actualPort,
    server,
    close,
  };
}
