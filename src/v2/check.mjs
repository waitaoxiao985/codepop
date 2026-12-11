// CodePop v2 — objective technical gate for a Code-First film.
// Reports only measurable defects (JS errors, console errors, NaN/Infinity styles,
// CSS-driven animation, blank/flat frames, clipped text, overflow, optional
// non-determinism). Zero taste, zero scoring, zero subjective "should".

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import path from 'node:path';
import { CdpBrowser, findBrowserExecutable } from '../browser.mjs';
import { loadFilmModule } from './film-loader.mjs';
import { startV2StaticServer, initV2Page, resolveFilmAudio } from './render.mjs';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const round = (v, n = 2) => Math.round(Number(v) * 10 ** n) / 10 ** n;
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// Browser compositing is not byte-stable across seek histories for DOM films:
// Chrome repaints dirty tiles with slightly different rasterization (observed
// ±6 channel levels on a small fraction of pixels). Pure-canvas films are
// compared byte-for-byte; DOM films may differ only within this tight budget.
export const DET_TOLERANCE = { maxChannelDelta: 8, maxDiffRatio: 0.0002 };

/** True when two screenshots are identical within the compositor-noise budget. */
export function pngsVisuallyEqual(a, b, {
  maxChannelDelta = DET_TOLERANCE.maxChannelDelta,
  maxDiffRatio = DET_TOLERANCE.maxDiffRatio,
} = {}) {
  let A;
  let B;
  try {
    A = decodePng(a);
    B = decodePng(b);
  } catch {
    return false;
  }
  if (A.width !== B.width || A.height !== B.height) return false;
  const total = A.width * A.height;
  const allowed = Math.max(64, Math.floor(total * maxDiffRatio));
  let differing = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(
      Math.abs(A.data[i] - B.data[i]),
      Math.abs(A.data[i + 1] - B.data[i + 1]),
      Math.abs(A.data[i + 2] - B.data[i + 2]),
      Math.abs(A.data[i + 3] - B.data[i + 3]),
    );
    if (d > maxChannelDelta) return false;
    if (d > 0) {
      differing++;
      if (differing > allowed) return false;
    }
  }
  return true;
}

/** Decode a non-interlaced 8-bit PNG (grayscale/RGB/GA/RGBA) without dependencies. */
export function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Not a PNG buffer');
  }
  let off = 8;
  let ihdr = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!ihdr) throw new Error('PNG missing IHDR');
  const { width, height, bitDepth, colorType, interlace } = ihdr;
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Unsupported PNG (bitDepth=${bitDepth}, interlace=${interlace})`);
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`Unsupported PNG colorType=${colorType}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const line = raw.subarray(p, p + stride);
    p += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev[x];
      const cc = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const pa = Math.abs(b - cc);
        const pb = Math.abs(a - cc);
        const pc = Math.abs(a + b - 2 * cc);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : cc)) & 255;
      } else if (filter !== 0) {
        throw new Error(`Bad PNG filter ${filter}`);
      }
      cur[x] = v;
    }
    prev = cur;
  }
  return { width, height, channels, data: out };
}

/** Pixel statistics for one captured frame (sampled grid; deterministic). */
export function analyzeFramePng(buf, { samples = 48, blackLuma = 2.5, solidTolerance = 1.5 } = {}) {
  const { width, height, channels, data } = decodePng(buf);
  const stepX = Math.max(1, Math.floor(width / samples));
  const stepY = Math.max(1, Math.floor(height / samples));
  let sum = 0;
  let n = 0;
  let min = 255;
  let max = 0;
  const buckets = new Set();
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * channels;
      const r = data[i];
      const g = channels >= 3 ? data[i + 1] : r;
      const b = channels >= 3 ? data[i + 2] : r;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += luma;
      n++;
      if (luma < min) min = luma;
      if (luma > max) max = luma;
      buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
    }
  }
  const avgLuma = n ? sum / n : 0;
  return {
    width, height,
    avgLuma: round(avgLuma),
    minLuma: round(min),
    maxLuma: round(max),
    colorBuckets: buckets.size,
    black: avgLuma <= blackLuma && max <= blackLuma + 4,
    flat: max - min <= solidTolerance,
  };
}

/** Deterministic sample times across a film (first frame included, last frame safe). */
export function resolveCheckTimestamps(duration, samples = 12, fps = 30) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) return [0];
  const n = Math.max(1, Math.min(60, Math.round(Number(samples) || 12)));
  const step = 1 / Math.max(1, Number(fps) || 30);
  const last = Math.max(0, dur - step);
  if (n === 1) return [0];
  return Array.from({ length: n }, (_, i) => round((i / (n - 1)) * last, 3));
}

/** Collapse repeated per-sample findings into one issue with a timestamp list. */
export function dedupeCheckIssues(rawIssues) {
  const map = new Map();
  for (const issue of rawIssues) {
    const key = `${issue.code}|${issue.message}`;
    const hit = map.get(key);
    if (!hit) {
      map.set(key, { ...issue, times: [issue.t], count: 1 });
    } else {
      hit.count += 1;
      if (!hit.times.includes(issue.t)) hit.times.push(issue.t);
    }
  }
  return [...map.values()].sort((a, b) => (a.t - b.t) || a.code.localeCompare(b.code));
}

const firstLine = (e) => String((e && (e.message || e.stack)) || e || 'unknown error').split('\n')[0];

/** Run the objective gate: mount once, seek N samples, inspect + screenshot each. */
export async function checkFilm({
  filmPath, samples = 12, det = false, width, height, fps, duration,
  browserGpu = 'software', noAudio = false, onProgress,
} = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const audio = await resolveFilmAudio(loaded, { noAudio });
  const meta = { ...loaded.meta, duration: audio.duration };
  if (!meta.duration) throw new Error('check requires a duration (set film meta.duration or pass --duration).');
  const timestamps = resolveCheckTimestamps(meta.duration, samples, meta.fps);
  const raw = [];
  const frames = [];
  let stageContent = null;
  let pureCanvas = false;

  const server = await startV2StaticServer({ baseDir: loaded.baseDir });
  const browser = await CdpBrowser.launch({
    executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu,
  });
  try {
    const page = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    await initV2Page(page, server.baseUrl, loaded.filmPath, meta, null, audio);
    const wcProbe = await page.evaluate('window.__CODEPOP_V2_WC_ELIGIBLE__()').catch(() => null);
    pureCanvas = Boolean(wcProbe && wcProbe.eligible);

    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i];
      let seekOk = true;
      try {
        await page.evaluate(`window.__CODEPOP_V2_SEEK__(${t})`);
      } catch (e) {
        seekOk = false;
        raw.push({
          code: 'JS_ERROR', severity: 'error', t,
          message: `render() threw at t=${t}s: ${firstLine(e)}`,
          fix: 'Guard the render path for this timestamp; render(t) must not throw for any t in [0, duration].',
        });
      }

      const consoleErrs = await page.evaluate('window.__CODEPOP_V2_DRAIN_CONSOLE__()').catch(() => []);
      for (const msg of consoleErrs || []) {
        raw.push({
          code: 'CONSOLE_ERROR', severity: 'error', t,
          message: `console.error at t=${t}s: ${String(msg).split('\n')[0].slice(0, 220)}`,
          fix: 'Remove or fix the source of console.error; it usually marks a failed render step.',
        });
      }

      if (seekOk) {
        const state = await page.evaluate('window.__CODEPOP_V2_CHECK_STATE__()').catch((e) => ({
          issues: [{ code: 'CHECK_PROBE_FAILED', message: firstLine(e) }], contentCount: 0,
        }));
        stageContent = state;
        for (const it of state.issues || []) {
          raw.push({
            code: it.code, severity: it.severity || 'warn', t,
            message: it.message,
            fix: it.fix || 'Adjust the film so the element fits and uses no CSS-driven animation.',
          });
        }
        try {
          const buf = await page.screenshot({ format: 'png' });
          const stats = analyzeFramePng(buf);
          frames.push({ t, stats });
          if (det) {
            const again = await (async () => {
              await page.evaluate('window.__CODEPOP_V2_SEEK__(0)');
              await page.evaluate(`window.__CODEPOP_V2_SEEK__(${t})`);
              return page.screenshot({ format: 'png' });
            })();
            const byteEqual = sha256(buf) === sha256(again);
            const stable = byteEqual || (!pureCanvas && pngsVisuallyEqual(buf, again));
            if (!stable) {
              raw.push({
                code: 'NONDETERMINISM', severity: 'error', t,
                message: pureCanvas
                  ? `Two captures of t=${t}s differ byte-for-byte`
                  : `Two captures of t=${t}s differ beyond the compositor-noise tolerance`,
                fix: 'Remove Math.random()/Date.now()/performance.now()/CSS keyframes; derive every value from render(timeSec).',
              });
            }
          }
        } catch (e) {
          raw.push({
            code: 'CAPTURE_FAILED', severity: 'error', t,
            message: `Screenshot failed at t=${t}s: ${firstLine(e)}`,
            fix: 'Check that the film does not crash or stall the page at this time.',
          });
        }
      }
      onProgress?.({ phase: 'check', frame: i + 1, totalFrames: timestamps.length, percent: Math.round(((i + 1) / timestamps.length) * 100) });
    }

    if (frames.length && frames.every((f) => f.stats.black)) {
      raw.push({
        code: 'BLANK_FILM', severity: 'error', t: timestamps[0],
        message: `All ${frames.length} sampled frames are (nearly) black`,
        fix: 'Draw visible content in render(); if the film opens on black intentionally, sample a later window with --samples or ignore this warning.',
      });
    } else {
      for (const f of frames.filter((x) => x.stats.black)) {
        raw.push({
          code: 'BLANK_FRAME', severity: 'warn', t: f.t,
          message: `Frame at t=${f.t}s is (nearly) black (avg luma ${f.stats.avgLuma})`,
          fix: 'If intentional, ignore; otherwise check visibility/alpha/offscreen transforms at this time.',
        });
      }
    }
    const nonBlack = frames.filter((f) => !f.stats.black);
    if (nonBlack.length && nonBlack.every((f) => f.stats.flat)) {
      raw.push({
        code: 'FLAT_FILM', severity: 'error', t: nonBlack[0].t,
        message: 'Every sampled non-black frame is a single flat color',
        fix: 'The film appears to draw nothing but a background; verify mount/render actually paints content.',
      });
    }
    if (stageContent && stageContent.contentCount === 0 && !stageContent.hasCanvas && !stageContent.hasVisualBackground) {
      raw.push({
        code: 'EMPTY_STAGE', severity: 'error', t: timestamps[0],
        message: 'Stage has no child elements, no canvas, and no visual background',
        fix: 'mount() must append visible content (canvas/DOM) to root.',
      });
    }
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
  }

  const issues = dedupeCheckIssues(raw);
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  return {
    ok: errors === 0,
    profile: 'technical',
    film: path.resolve(filmPath),
    meta: { width: meta.width, height: meta.height, fps: meta.fps, duration: meta.duration },
    samples: timestamps,
    det: Boolean(det),
    detMode: det ? (pureCanvas ? 'strict' : 'visual') : null,
    issues,
    summary: { errors, warnings, samples: timestamps.length },
  };
}

/** Human-readable report (CLI prints this; --json prints the object instead). */
export function formatCheckReport(report) {
  const lines = [];
  lines.push(`CodePop Technical Check  ${report.film}`);
  const m = report.meta;
  lines.push(`  ${m.width}x${m.height} @ ${m.fps}fps | ${m.duration.toFixed(2)}s | ${report.samples.length} samples${report.det ? ' | det' : ''}`);
  if (!report.issues.length) {
    lines.push('  ✔ No technical issues detected.');
    return lines.join('\n');
  }
  for (const issue of report.issues) {
    const badge = issue.severity === 'error' ? '✖' : '!';
    const times = issue.times.length > 3
      ? `${issue.times.slice(0, 3).map((t) => `${t}s`).join(', ')} … (${issue.times.length})`
      : issue.times.map((t) => `${t}s`).join(', ');
    lines.push(`  ${badge} [${issue.code}] t=${times} — ${issue.message}`);
    if (issue.fix) lines.push(`    fix: ${issue.fix}`);
  }
  lines.push(`  ${report.summary.errors} error(s), ${report.summary.warnings} warning(s).`);
  return lines.join('\n');
}
