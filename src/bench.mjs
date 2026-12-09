import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CdpBrowser, findBrowserExecutable } from './browser.mjs';
import { loadStoryboardFile } from './schema.mjs';
import { resolveAssetPath, resolveSafeFile, sendFile } from './utils.mjs';
import { MAX_BROWSER_INSTANCES } from './renderer.mjs';

const WEB_DIR = fileURLToPath(new URL('./web', import.meta.url));

function startStaticServer({ baseDir }) {
  const sendText = (res, code, msg) => {
    res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(msg);
  };
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method Not Allowed');
    const { pathname } = new URL(req.url || '/', 'http://127.0.0.1');
    let filePath = null;
    if (pathname.startsWith('/assets/')) {
      filePath = resolveAssetPath(baseDir, pathname.slice(8));
    } else {
      let rel;
      try {
        rel = decodeURIComponent(pathname === '/' ? '/player.html' : pathname).replace(/^\/+/, '');
      } catch {
        return sendText(res, 400, 'Bad Request');
      }
      filePath = resolveSafeFile(WEB_DIR, rel);
    }
    return filePath ? sendFile(req, res, filePath) : sendText(res, 404, 'Not Found');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      const { port } = server.address();
      resolve({
        server,
        port,
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => {
          server.closeAllConnections?.();
          server.close(() => done());
        }),
      });
    });
  });
}

export function parseConcurrencyList(raw, fallback = [1, 2, 4, 6]) {
  const list = String(raw ?? '')
    .split(',')
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isFinite(value) && value > 0);
  return [...new Set(list.length > 0 ? list : fallback)].slice(0, 8);
}

export function summarizeDurations(durations) {
  const sorted = [...durations].sort((a, b) => a - b);
  if (sorted.length === 0) return { median: 0, p95: 0, mean: 0, min: 0, max: 0 };
  const pick = (ratio) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))];
  return {
    median: pick(0.5),
    p95: pick(0.95),
    mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

export async function benchCapture({
  storyboardPath,
  frames = 24,
  concurrencies,
  browserGpu = 'auto',
  jpegQuality = 90,
  supersample = 1.25,
  onProgress,
} = {}) {
  if (!storyboardPath) throw new Error('benchCapture requires a storyboardPath');
  const plan = await loadStoryboardFile(storyboardPath);
  const { width, height, fps } = plan.meta;
  const totalFrames = Math.max(1, Math.ceil(plan.totalDuration * fps));
  const sampleCount = Math.min(Math.max(1, Number.parseInt(String(frames), 10) || 24), totalFrames);
  const sampleTimes = Array.from({ length: sampleCount }, (_, index) => {
    const t = ((index + 0.5) / sampleCount) * plan.totalDuration;
    return Math.min(plan.totalDuration - 1e-4, Math.max(0, t));
  });
  const ss = Math.min(2, Math.max(1, Number(supersample) || 1));
  const captureWidth = Math.round(width * ss);
  const captureHeight = Math.round(height * ss);
  const configs = parseConcurrencyList(concurrencies);
  const staticServer = await startStaticServer({ baseDir: plan.baseDir });
  const maxBrowsers = Math.min(Math.max(...configs, 1), MAX_BROWSER_INSTANCES);
  const browsers = await Promise.all(Array.from({ length: maxBrowsers }, () => CdpBrowser.launch({
    executablePath: findBrowserExecutable(),
    width,
    height,
    browserGpu,
  })));
  const initPayload = JSON.stringify({
    plan,
    beatEnergy: [],
    bpm: 128,
    assetBaseUrl: '/assets/',
    overrideStyle: null,
  });
  const results = [];

  try {
    for (const requested of configs) {
      const workerCount = Math.min(requested, sampleCount);
      const browserCount = Math.min(workerCount, browsers.length);
      const pages = await Promise.all(Array.from({ length: workerCount }, async (_, index) => {
        const page = await browsers[index % browserCount].createPage({ width, height, deviceScaleFactor: ss });
        await page.goto(`${staticServer.baseUrl}/player.html`);
        const initResult = await page.evaluate(`(async () => {
          if (typeof window.__CODEPOP_INIT__ !== 'function') throw new Error('player.html did not expose window.__CODEPOP_INIT__');
          return await window.__CODEPOP_INIT__(${initPayload});
        })()`);
        if (initResult && initResult.ok === false) {
          throw new Error(`Player initialization failed: ${initResult.error || 'unknown error'}`);
        }
        return page;
      }));

      const durations = [];
      let nextIndex = 0;
      try {
        await Promise.all(pages.map(async (page) => {
          while (true) {
            const index = nextIndex++;
            if (index >= sampleTimes.length) break;
            const started = performance.now();
            await page.evaluate(`window.__CODEPOP_SEEK__(${sampleTimes[index]})`);
            await page.screenshot({ format: 'jpeg', quality: jpegQuality, optimizeForSpeed: true });
            durations.push(performance.now() - started);
          }
        }));
      } finally {
        await Promise.all(pages.map((page) => page.close()));
      }

      const stats = summarizeDurations(durations);
      const result = {
        concurrency: workerCount,
        frames: durations.length,
        ...stats,
        framesPerSecond: stats.median > 0 ? (workerCount * 1000) / stats.median : 0,
      };
      results.push(result);
      onProgress?.(result);
    }
  } finally {
    await Promise.allSettled(browsers.map((browser) => browser.close()));
    await staticServer.close().catch(() => {});
  }

  return {
    storyboardPath,
    width,
    height,
    fps,
    captureWidth,
    captureHeight,
    frames: sampleCount,
    results,
  };
}
