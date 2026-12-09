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

function startStaticServer({ webDir, baseDir }) {
  const absWebDir = path.resolve(webDir);
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    let filePath = null;
    if (pathname.startsWith('/assets/')) {
      filePath = resolveAssetPath(baseDir, pathname.slice('/assets/'.length));
    } else {
      let rel;
      try {
        rel = decodeURIComponent(pathname === '/' ? '/player.html' : pathname).replace(/^\/+/, '');
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      if (!rel.includes('\0')) {
        const candidate = path.resolve(absWebDir, rel);
        if (isInsideDir(absWebDir, candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          filePath = candidate;
        }
      }
    }

    if (!filePath) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    try {
      const stat = fs.statSync(filePath);
      res.writeHead(200, {
        'Content-Type': getMimeType(filePath),
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      stream.pipe(res);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      const addr = server.address();
      resolve({
        server,
        port: addr.port,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((resClose) => {
            if (typeof server.closeAllConnections === 'function') {
              server.closeAllConnections();
            }
            server.close(() => resClose());
          }),
      });
    });
  });
}

function runCommandProcess(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.once('error', (err) => {
      reject(new Error(`Failed to run ${exe}: ${err.message}`));
    });
    child.once('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${exe} exited with code ${code}${stderr.trim() ? `:\n${stderr.trim()}` : ''}`));
      }
    });
  });
}

function formatSrtTimestamp(seconds) {
  const safeSec = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safeSec * 1000);
  const hours = Math.floor(totalMs / 3600000);
  const minutes = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(secs).padStart(2, '0')},` +
    `${String(ms).padStart(3, '0')}`
  );
}

export function formatSrt(plan) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const blocks = [];
  let cueIndex = 1;

  for (const scene of scenes) {
    const rawText =
      (typeof scene?.caption === 'string' && scene.caption.trim()) ||
      (typeof scene?.voiceover === 'string' && scene.voiceover.trim()) ||
      '';
    if (!rawText) continue;

    const start = Number.isFinite(scene.start) ? scene.start : 0;
    const end = Number.isFinite(scene.end) && scene.end > start
      ? scene.end
      : start + (Number.isFinite(scene.duration) && scene.duration > 0 ? scene.duration : 1);

    const text = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n');

    blocks.push(
      `${cueIndex}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${text}`,
    );
    cueIndex += 1;
  }

  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

function buildHighlightSegments(plan) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const totalDuration = Number.isFinite(plan?.totalDuration) ? plan.totalDuration : 0;
  if (scenes.length === 0 || totalDuration <= 0) return [];

  const maxTotalHighlight = 11.0;
  const perSceneTarget = Math.max(0.9, Math.min(1.5, maxTotalHighlight / scenes.length));
  const segments = [];

  for (const sc of scenes) {
    const scStart = Number.isFinite(sc.start) ? sc.start : 0;
    const scDur = Number.isFinite(sc.duration) && sc.duration > 0 ? sc.duration : 1;
    const scEnd = Number.isFinite(sc.end) && sc.end > scStart ? sc.end : scStart + scDur;
    const clipDur = Math.min(perSceneTarget, Math.max(0.5, scDur - 0.1));
    const center = scStart + scDur * 0.52;
    const segStart = Math.max(scStart, Math.min(scEnd - clipDur, center - clipDur * 0.5));
    const segEnd = Math.min(totalDuration, Math.max(segStart + 0.25, segStart + clipDur));
    segments.push([segStart, segEnd]);
  }

  return segments;
}

export async function generateGif({
  ffmpegBin = 'ffmpeg',
  mp4Path,
  gifPath,
  width = 1080,
  height = 1920,
  tempDir,
  plan = null,
  gifFps = 10,
  gifWidth = null,
  gifMaxColors = 96,
  gifFull = false,
}) {
  const absGifPath = path.resolve(gifPath);
  await fsPromises.mkdir(path.dirname(absGifPath), { recursive: true });
  const ownedTemp = !tempDir;
  const workDir = tempDir || (await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-gif-')));

  try {
    const palettePath = path.join(workDir, 'palette.png');
    const fpsVal = Number.isFinite(Number(gifFps)) && Number(gifFps) > 0 ? Number(gifFps) : 10;
    const targetWidth =
      Number.isFinite(Number(gifWidth)) && Number(gifWidth) > 0
        ? Math.round(Number(gifWidth))
        : width < height
          ? 360
          : 540;
    const maxColors =
      Number.isFinite(Number(gifMaxColors)) && Number(gifMaxColors) >= 2 && Number(gifMaxColors) <= 256
        ? Math.round(Number(gifMaxColors))
        : 96;

    const totalDuration = Number.isFinite(plan?.totalDuration) ? plan.totalDuration : 0;
    const useHighlight = !gifFull && totalDuration > 15 && Array.isArray(plan?.scenes) && plan.scenes.length > 0;

    let vfBase;
    if (useHighlight) {
      const segments = buildHighlightSegments(plan);
      const selectExpr = segments
        .map(([s, e]) => `between(t,${s.toFixed(3)},${e.toFixed(3)})`)
        .join('+');
      vfBase = `fps=${fpsVal},select='${selectExpr}',setpts=N/(${fpsVal}*TB),scale=${targetWidth}:-1:flags=lanczos`;
    } else {
      vfBase = `fps=${fpsVal},scale=${targetWidth}:-1:flags=lanczos`;
    }

    await runCommandProcess(ffmpegBin, [
      '-y',
      '-loglevel', 'error',
      '-i', mp4Path,
      '-vf', `${vfBase},palettegen=max_colors=${maxColors}:stats_mode=diff`,
      palettePath,
    ]);

    await runCommandProcess(ffmpegBin, [
      '-y',
      '-loglevel', 'error',
      '-i', mp4Path,
      '-i', palettePath,
      '-lavfi', `[0:v]${vfBase}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
      '-fps_mode', 'passthrough',
      absGifPath,
    ]);

    return absGifPath;
  } finally {
    if (ownedTemp) {
      await safeRemoveDir(workDir);
    }
  }
}

async function safeRemoveDir(dirPath) {
  if (!dirPath) return;
  try {
    await fsPromises.rm(dirPath, {
      recursive: true,
      force: true,
      maxRetries: 6,
      retryDelay: 150,
    });
  } catch {
    // ignore cleanup lock errors on Windows
  }
}

async function captureFrameAt(page, t, screenshotOpts) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await page.evaluate(`window.__CODEPOP_SEEK__(${t})`);
      return await page.screenshot(screenshotOpts);
    } catch (err) {
      const isTimeout = Boolean(err && typeof err.message === 'string' && err.message.includes('timed out'));
      if (attempt === 0 && isTimeout) {
        await page.send('Page.bringToFront').catch(() => {});
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Failed to capture frame at t=${t}`);
}

export async function renderVideo({
  storyboardPath,
  rawStoryboard,
  baseDir,
  outPath,
  aspect,
  fps,
  theme,
  style,
  bgm,
  enableVo = true,
  concurrency = 4,
  format = 'jpeg',
  quality = 94,
  gifPath = null,
  gifFps = 10,
  gifWidth = null,
  gifMaxColors = 96,
  gifFull = false,
  srtPath = null,
  stills = [],
  onProgress,
} = {}) {
  let plan;
  if (rawStoryboard) {
    const resolvedBase = baseDir || (storyboardPath ? path.dirname(path.resolve(storyboardPath)) : process.cwd());
    plan = normalizeStoryboard(rawStoryboard, {
      baseDir: resolvedBase,
      aspect,
      fps,
      theme,
      style,
      bgm,
    });
  } else if (storyboardPath) {
    plan = await loadStoryboardFile(storyboardPath, {
      baseDir,
      aspect,
      fps,
      theme,
      style,
      bgm,
    });
  } else {
    throw new Error('renderVideo requires either storyboardPath or rawStoryboard');
  }

  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-render-'));
  let staticServer = null;
  let browser = null;
  const pages = [];

  try {
    onProgress?.({
      phase: 'audio',
      message: enableVo ? 'Synthesizing voiceover, BGM & beat energy...' : 'Synthesizing BGM & beat energy...',
    });

    const audioBundle = await prepareAudioBundle(plan, {
      outDir: tempDir,
      enableVo,
      reflowTimeline,
    });

    const finalPlan = audioBundle?.plan || plan;
    const wavPath = audioBundle?.wavPath || null;
    const beatEnergy = Array.isArray(audioBundle?.beatEnergy) ? audioBundle.beatEnergy : [];
    const bpm = audioBundle?.bpm ?? 128;
    const voSummary = audioBundle?.voSummary ?? null;

    let finalSrtPath = null;
    if (srtPath) {
      finalSrtPath = path.resolve(srtPath);
      await fsPromises.mkdir(path.dirname(finalSrtPath), { recursive: true });
      await fsPromises.writeFile(finalSrtPath, formatSrt(finalPlan), 'utf8');
    }

    const { width, height, fps: finalFps } = finalPlan.meta;
    const totalFrames = Math.max(1, Math.ceil(finalPlan.totalDuration * finalFps));
    const isStillsMode = Array.isArray(stills) && stills.length > 0;
    const workerCount = Math.min(
      Math.max(1, Number.parseInt(String(concurrency || 1), 10) || 1),
      isStillsMode ? stills.length : totalFrames,
    );

    staticServer = await startStaticServer({
      webDir: WEB_DIR,
      baseDir: finalPlan.baseDir,
    });

    onProgress?.({
      phase: 'browser',
      message: `Launching headless browser (${workerCount} page${workerCount > 1 ? 's' : ''})...`,
    });

    const executablePath = findBrowserExecutable();
    browser = await CdpBrowser.launch({ executablePath, width, height });

    const initPayloadJson = JSON.stringify({
      plan: finalPlan,
      beatEnergy,
      bpm,
      assetBaseUrl: '/assets/',
      overrideStyle: style || null,
    });

    const initExpr = `(async () => {
      if (typeof window.__CODEPOP_INIT__ !== 'function') {
        throw new Error('player.html did not expose window.__CODEPOP_INIT__');
      }
      return await window.__CODEPOP_INIT__(${initPayloadJson});
    })()`;

    const createdPages = await Promise.all(
      Array.from({ length: workerCount }, async () => {
        const page = await browser.createPage({ width, height });
        pages.push(page);
        await page.goto(`${staticServer.baseUrl}/player.html`);
        const initResult = await page.evaluate(initExpr);
        if (initResult && initResult.ok === false) {
          throw new Error(`Player initialization failed: ${initResult.error || 'unknown error'}`);
        }
        return page;
      }),
    );

    // Fast keyframe PNG stills mode
    if (isStillsMode) {
      const targetOut = outPath ? path.resolve(outPath) : path.resolve('output', 'stills');
      const stillsDir = /\.(mp4|mov|mkv|webm)$/i.test(targetOut) ? path.dirname(targetOut) : targetOut;
      await fsPromises.mkdir(stillsDir, { recursive: true });

      const writtenFiles = new Array(stills.length);
      let totalBytes = 0;
      let nextIdx = 0;
      let completed = 0;

      const maxTime = Math.max(0, finalPlan.totalDuration - 0.001);

      await Promise.all(
        createdPages.map(async (page) => {
          while (true) {
            const idx = nextIdx++;
            if (idx >= stills.length) break;
            const rawSec = Number(stills[idx]);
            const t = Number.isFinite(rawSec) ? Math.max(0, Math.min(rawSec, maxTime)) : 0;
            const pngBuf = await captureFrameAt(page, t, { format: 'png' });
            const fileName = `still-${String(idx + 1).padStart(2, '0')}-${t.toFixed(2)}s.png`;
            const filePath = path.join(stillsDir, fileName);
            await fsPromises.writeFile(filePath, pngBuf);
            writtenFiles[idx] = filePath;
            totalBytes += pngBuf.length;
            completed += 1;
            onProgress?.({
              phase: 'stills',
              frame: completed,
              totalFrames: stills.length,
              percent: Math.round((completed / stills.length) * 100),
            });
          }
        }),
      );

      return {
        outPath: stillsDir,
        stills: writtenFiles,
        gifPath: null,
        srtPath: finalSrtPath,
        duration: finalPlan.totalDuration,
        width,
        height,
        fps: finalFps,
        frames: writtenFiles.length,
        sizeBytes: totalBytes,
        voSummary,
      };
    }

    // Full MP4 render mode
    const absOutPath = path.resolve(outPath || path.join('output', 'codepop.mp4'));
    await fsPromises.mkdir(path.dirname(absOutPath), { recursive: true });

    const tools = await checkAudioTools();
    const ffmpegBin = tools?.ffmpeg || 'ffmpeg';
    const imgFormat = format === 'png' ? 'png' : 'jpeg';
    const vcodec = imgFormat === 'png' ? 'png' : 'mjpeg';
    const hasAudioFile = Boolean(wavPath && fs.existsSync(wavPath));

    const ffmpegArgs = [
      '-y',
      '-loglevel', 'error',
      '-f', 'image2pipe',
      '-vcodec', vcodec,
      '-framerate', String(finalFps),
      '-i', '-',
    ];

    if (hasAudioFile) {
      ffmpegArgs.push('-i', wavPath);
    }

    ffmpegArgs.push(
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
    );

    if (hasAudioFile) {
      ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
    }

    ffmpegArgs.push('-movflags', '+faststart', absOutPath);

    const ffmpeg = spawn(ffmpegBin, ffmpegArgs, {
      stdio: ['pipe', 'ignore', 'pipe'],
      windowsHide: true,
    });

    let ffmpegStderr = '';
    ffmpeg.stderr?.on('data', (chunk) => {
      ffmpegStderr += chunk.toString('utf8');
    });

    let fatalError = null;
    const workerWaiters = [];
    const writerWaiters = [];

    const wakeWorkers = () => {
      while (workerWaiters.length > 0) {
        workerWaiters.shift()();
      }
    };

    const wakeWriter = () => {
      while (writerWaiters.length > 0) {
        writerWaiters.shift()();
      }
    };

    const setFatal = (err) => {
      if (!fatalError) {
        fatalError = err;
        wakeWorkers();
        wakeWriter();
      }
    };

    const ffmpegExitPromise = new Promise((resolve, reject) => {
      ffmpeg.once('error', (err) => {
        const wrapped = new Error(`Failed to start ffmpeg (${ffmpegBin}): ${err.message}`);
        setFatal(wrapped);
        reject(wrapped);
      });
      ffmpeg.once('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          const wrapped = new Error(
            `ffmpeg exited with code ${code}${ffmpegStderr.trim() ? `:\n${ffmpegStderr.trim()}` : ''}`,
          );
          setFatal(wrapped);
          reject(wrapped);
        }
      });
    });
    // Prevent unhandled rejection before we explicitly await ffmpegExitPromise
    ffmpegExitPromise.catch(() => {});

    ffmpeg.stdin.on('error', (err) => {
      if (err && err.code !== 'EPIPE') {
        setFatal(new Error(`ffmpeg stdin error: ${err.message}`));
      }
    });

    const maxInFlight = Math.max(workerCount * 2, 4);
    const readyFrames = new Map();
    let nextAssign = 0;
    let nextWrite = 0;
    const maxSeekTime = Math.max(0, finalPlan.totalDuration - 1e-4);

    const writerPromise = (async () => {
      while (!fatalError && nextWrite < totalFrames) {
        if (!readyFrames.has(nextWrite)) {
          await new Promise((resolve) => writerWaiters.push(resolve));
          continue;
        }

        const frameBuffer = readyFrames.get(nextWrite);
        readyFrames.delete(nextWrite);
        nextWrite += 1;
        wakeWorkers();

        if (!ffmpeg.stdin.write(frameBuffer)) {
          await new Promise((resolve) => {
            const onDone = () => {
              ffmpeg.stdin.off('drain', onDone);
              ffmpeg.stdin.off('error', onDone);
              ffmpeg.stdin.off('close', onDone);
              resolve();
            };
            ffmpeg.stdin.once('drain', onDone);
            ffmpeg.stdin.once('error', onDone);
            ffmpeg.stdin.once('close', onDone);
          });
        }

        onProgress?.({
          phase: 'render',
          frame: nextWrite,
          totalFrames,
          percent: Math.min(100, Math.round((nextWrite / totalFrames) * 100)),
        });
      }
    })();

    const workerPromises = createdPages.map(async (page) => {
      while (!fatalError) {
        while (!fatalError && nextAssign - nextWrite >= maxInFlight) {
          await new Promise((resolve) => workerWaiters.push(resolve));
        }
        if (fatalError) break;

        const frameIndex = nextAssign++;
        if (frameIndex >= totalFrames) break;

        try {
          const t = Math.min(frameIndex / finalFps, maxSeekTime);
          const buf = await captureFrameAt(page, t, { format: imgFormat, quality });
          readyFrames.set(frameIndex, buf);
          wakeWriter();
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
      } catch {
        // ignore
      }
      throw fatalError;
    }

    ffmpeg.stdin.end();
    await ffmpegExitPromise;

    let finalGifPath = null;
    if (gifPath) {
      onProgress?.({
        phase: 'gif',
        message: gifFull ? 'Generating full 2-pass palette GIF...' : 'Generating compact highlight GIF...',
      });
      finalGifPath = await generateGif({
        ffmpegBin,
        mp4Path: absOutPath,
        gifPath,
        width,
        height,
        tempDir,
        plan: finalPlan,
        gifFps,
        gifWidth,
        gifMaxColors,
        gifFull,
      });
    }

    const stat = await fsPromises.stat(absOutPath);

    return {
      outPath: absOutPath,
      gifPath: finalGifPath,
      srtPath: finalSrtPath,
      duration: finalPlan.totalDuration,
      width,
      height,
      fps: finalFps,
      frames: totalFrames,
      sizeBytes: stat.size,
      voSummary,
    };
  } finally {
    await Promise.allSettled(pages.map((p) => p.close()));
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (staticServer) {
      await staticServer.close().catch(() => {});
    }
    await safeRemoveDir(tempDir);
  }
}
