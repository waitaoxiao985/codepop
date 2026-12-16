// CodePop v2 — Code-First stage rendering (styleframes, timestamped contact sheet, video),
// plus Studio v2 preview (recursive hot reload, safe zones, cue timeline, styleframe export)
// and the pure Canvas/WebGL WebCodecs fast path. The film is a free ESM module, not a JSON
// scene plan. Deterministic: every frame is render(timeSec) of the same module.

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CdpBrowser, findBrowserExecutable } from '../browser.mjs';
import { buildContactSheet } from '../audit.mjs';
import {
  computeSheetTimestamps,
  MAX_BROWSER_INSTANCES,
  resolveQualityPreset,
  parseAvailableEncoders,
  pickHardwareEncoder,
  buildVideoEncoderArgs,
  seededShuffle,
} from '../renderer.mjs';
import {
  pickAvcCodec,
  resolveWebCodecsBitrate,
  resolveWebCodecsAudioBitrate,
  muxAnnexBToMp4,
} from '../webcodecs.mjs';
import { resolveSafeFile, resolveAssetPath, sendFile, safeRemoveDir, getMimeType } from '../utils.mjs';
import { loadFilmModule } from './film-loader.mjs';
import { resolveSafeZone } from './sdk/layout.mjs';
import { buildAudioTimeline } from './audio-timeline.mjs';
import { writeWav } from '../audio/synth.mjs';
import { checkAudioTools } from '../audio/voiceover.mjs';
import { resumeGuard } from './provenance.mjs';

export { MAX_BROWSER_INSTANCES };
export const MAX_WC_CHUNK_BYTES = 8 * 1024 * 1024;
export const MAX_JSON_POST_BYTES = 64 * 1024;

const V2_DIR = fileURLToPath(new URL('.', import.meta.url));
const SDK_DIR = path.join(V2_DIR, 'sdk');
const STAGE_FILE = path.join(V2_DIR, 'stage.html');
const firstLine = (e) => String((e && (e.message || e.stack)) || e || 'unknown error').split('\n')[0];

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'throw', 'case', 'in', 'instanceof', 'typeof', 'void', 'delete', 'new', 'do', 'else', 'yield', 'await', 'of',
]);

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$' || ch.charCodeAt(0) > 127;
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function appendCacheNonce(spec, enc) {
  if (!/^\.{1,2}\//.test(spec)) return spec;
  const hashIdx = spec.indexOf('#');
  const base = hashIdx >= 0 ? spec.slice(0, hashIdx) : spec;
  const hash = hashIdx >= 0 ? spec.slice(hashIdx) : '';
  if (/[?&]v=/.test(base)) return spec;
  const join = base.includes('?') ? '&' : '?';
  return `${base}${join}v=${enc}${hash}`;
}

function skipWsAndComments(src, pos) {
  const len = src.length;
  let i = pos;
  while (i < len) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\v') {
      i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      i += 2;
      while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i = Math.min(len, i + 2);
      continue;
    }
    break;
  }
  return i;
}

function scanQuotedString(src, start) {
  const quote = src[start];
  const len = src.length;
  let i = start + 1;
  while (i < len) {
    const ch = src[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === quote) return i + 1;
    if (ch === '\n' || ch === '\r') return i;
    i++;
  }
  return len;
}

/**
 * Append a cache-busting nonce to every relative ESM specifier (recursive hot reload).
 * Lexer-aware: skips comments, string literals, template text, and regex literals,
 * and keeps `#hash` fragments after `?v=nonce`.
 */
export function rewriteModuleImports(source, nonce) {
  const src = String(source ?? '');
  const tag = String(nonce || '').trim();
  if (!tag) return src;
  const enc = encodeURIComponent(tag);
  const len = src.length;
  const out = [];
  let cursor = 0;
  let i = 0;
  let prevTokenKind = 'punct'; // 'punct' | 'ident' | 'value' | 'dot'
  let prevIdent = '';
  const templateBraceDepths = [];

  const canStartRegex = () => {
    if (prevTokenKind === 'punct') return true;
    if (prevTokenKind === 'ident' && REGEX_PRECEDING_KEYWORDS.has(prevIdent)) return true;
    return false;
  };

  const maybeRewriteStringAt = (strStart) => {
    const ch = src[strStart];
    if (ch !== '\'' && ch !== '"') return null;
    const strEnd = scanQuotedString(src, strStart);
    if (strEnd <= strStart + 1 || src[strEnd - 1] !== ch) return null;
    const rawSpec = src.slice(strStart + 1, strEnd - 1);
    if (rawSpec.includes('\\')) return { end: strEnd, rewritten: false };
    const nextSpec = appendCacheNonce(rawSpec, enc);
    if (nextSpec === rawSpec) return { end: strEnd, rewritten: false };
    out.push(src.slice(cursor, strStart + 1), nextSpec);
    cursor = strEnd - 1;
    return { end: strEnd, rewritten: true };
  };

  while (i < len) {
    const ch = src[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\v') {
      i++;
      continue;
    }

    // Line comment
    if (ch === '/' && src[i + 1] === '/') {
      i += 2;
      while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }

    // Block comment
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i = Math.min(len, i + 2);
      continue;
    }

    // String literal (not part of import/from — untouched)
    if (ch === '\'' || ch === '"') {
      i = scanQuotedString(src, i);
      prevTokenKind = 'value';
      prevIdent = '';
      continue;
    }

    // Template literal
    if (ch === '`') {
      i++;
      while (i < len) {
        const tc = src[i];
        if (tc === '\\') { i += 2; continue; }
        if (tc === '`') { i++; break; }
        if (tc === '$' && src[i + 1] === '{') {
          i += 2;
          templateBraceDepths.push(1);
          prevTokenKind = 'punct';
          prevIdent = '';
          break;
        }
        i++;
      }
      if (templateBraceDepths.length === 0 || src[i - 1] === '`') {
        prevTokenKind = 'value';
        prevIdent = '';
      }
      continue;
    }

    // Closing brace inside template interpolation resumes template scanning
    if (ch === '}' && templateBraceDepths.length > 0) {
      const top = templateBraceDepths[templateBraceDepths.length - 1] - 1;
      if (top === 0) {
        templateBraceDepths.pop();
        i++;
        while (i < len) {
          const tc = src[i];
          if (tc === '\\') { i += 2; continue; }
          if (tc === '`') { i++; prevTokenKind = 'value'; prevIdent = ''; break; }
          if (tc === '$' && src[i + 1] === '{') {
            i += 2;
            templateBraceDepths.push(1);
            prevTokenKind = 'punct';
            prevIdent = '';
            break;
          }
          i++;
        }
        continue;
      }
      templateBraceDepths[templateBraceDepths.length - 1] = top;
      i++;
      prevTokenKind = 'punct';
      prevIdent = '';
      continue;
    }

    if (ch === '{' && templateBraceDepths.length > 0) {
      templateBraceDepths[templateBraceDepths.length - 1] += 1;
      i++;
      prevTokenKind = 'punct';
      prevIdent = '';
      continue;
    }

    // Regex literal
    if (ch === '/' && canStartRegex()) {
      i++;
      let inClass = false;
      while (i < len) {
        const rc = src[i];
        if (rc === '\\') { i += 2; continue; }
        if (rc === '[') { inClass = true; i++; continue; }
        if (rc === ']') { inClass = false; i++; continue; }
        if (rc === '/' && !inClass) {
          i++;
          while (i < len && isIdentPart(src[i])) i++;
          break;
        }
        if (rc === '\n' || rc === '\r') break;
        i++;
      }
      prevTokenKind = 'value';
      prevIdent = '';
      continue;
    }

    // Identifier / keyword
    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < len && isIdentPart(src[i])) i++;
      const word = src.slice(start, i);
      const isProperty = prevTokenKind === 'dot';

      if (!isProperty && word === 'import') {
        const after = skipWsAndComments(src, i);
        if (src[after] === '\'' || src[after] === '"') {
          // Side-effect import: import './foo.mjs'
          const hit = maybeRewriteStringAt(after);
          if (hit) {
            i = hit.end;
            prevTokenKind = 'value';
            prevIdent = '';
            continue;
          }
        } else if (src[after] === '(') {
          // Dynamic import: import('./foo.mjs')
          const argStart = skipWsAndComments(src, after + 1);
          const hit = maybeRewriteStringAt(argStart);
          if (hit) {
            i = hit.end;
            prevTokenKind = 'value';
            prevIdent = '';
            continue;
          }
        }
      } else if (!isProperty && word === 'from') {
        const after = skipWsAndComments(src, i);
        if (src[after] === '\'' || src[after] === '"') {
          const hit = maybeRewriteStringAt(after);
          if (hit) {
            i = hit.end;
            prevTokenKind = 'value';
            prevIdent = '';
            continue;
          }
        }
      }

      prevTokenKind = 'ident';
      prevIdent = word;
      continue;
    }

    // Numbers
    if (ch >= '0' && ch <= '9') {
      i++;
      while (i < len && (isIdentPart(src[i]) || src[i] === '.')) i++;
      prevTokenKind = 'value';
      prevIdent = '';
      continue;
    }

    // Punctuation
    if (ch === '.') {
      prevTokenKind = 'dot';
      prevIdent = '';
      i++;
      continue;
    }
    if (ch === ')' || ch === ']') {
      prevTokenKind = 'value';
      prevIdent = '';
      i++;
      continue;
    }
    prevTokenKind = 'punct';
    prevIdent = '';
    i++;
  }

  if (cursor === 0) return src;
  out.push(src.slice(cursor));
  return out.join('');
}

function isLoopbackHostname(rawHost) {
  if (typeof rawHost !== 'string') return false;
  let host = rawHost.trim().toLowerCase();
  if (!host) return false;
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host === 'localhost' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
  if (/^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host)) {
    return host.split('.').every((octet) => Number(octet) >= 0 && Number(octet) <= 255);
  }
  return false;
}

function extractHostHeaderHostname(hostHeader) {
  const raw = String(hostHeader || '').trim();
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    if (end < 0) return '';
    return raw.slice(1, end);
  }
  const colonIdx = raw.indexOf(':');
  if (colonIdx >= 0) {
    // Reject multiple colons without brackets
    if (raw.indexOf(':', colonIdx + 1) >= 0) return '';
    return raw.slice(0, colonIdx);
  }
  return raw;
}

/** Validate that an incoming HTTP request targets/originates from loopback only. */
export function isLoopbackRequest(req) {
  const headers = req?.headers || {};
  if (headers.host !== undefined) {
    const hostname = extractHostHeaderHostname(headers.host);
    if (!isLoopbackHostname(hostname)) return false;
  }
  if (headers.origin !== undefined) {
    const rawOrigin = String(headers.origin).trim();
    if (!rawOrigin) return false;
    try {
      const parsed = new URL(rawOrigin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      if (!isLoopbackHostname(parsed.hostname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function readBoundedBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const contentLen = req.headers?.['content-length'];
    if (contentLen !== undefined) {
      const declared = Number(contentLen);
      if (Number.isFinite(declared) && declared > maxBytes) {
        const err = new Error(`Request body exceeds limit of ${maxBytes} bytes`);
        err.statusCode = 413;
        req.resume();
        return reject(err);
      }
    }
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      req.resume();
      reject(err);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error(`Request body exceeds limit of ${maxBytes} bytes`);
        err.statusCode = 413;
        fail(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => fail(err));
  });
}

/** Format v2 audio cues into standard SRT subtitle text. */
export function formatSrtFromCues(cues) {
  if (!Array.isArray(cues) || cues.length === 0) return '';
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const fmtTs = (sec) => {
    const totalMs = Math.max(0, Math.round((Number.isFinite(Number(sec)) ? Number(sec) : 0) * 1000));
    const h = Math.floor(totalMs / 3600000);
    const m = Math.floor((totalMs % 3600000) / 60000);
    const s = Math.floor((totalMs % 60000) / 1000);
    return `${pad(h)}:${pad(m)}:${pad(s)},${pad(totalMs % 1000, 3)}`;
  };
  const blocks = [];
  let idx = 1;
  for (const cue of cues) {
    const text = String(cue?.text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('\n');
    if (!text) continue;
    const start = Math.max(0, Number(cue?.start) || 0);
    const rawEnd = Number(cue?.end);
    const end = Number.isFinite(rawEnd) && rawEnd > start ? rawEnd : start + 0.5;
    blocks.push(`${idx++}\n${fmtTs(start)} --> ${fmtTs(end)}\n${text}`);
  }
  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

/** Resolve CDP worker concurrency for v2, capped at MAX_BROWSER_INSTANCES (6). */
export function resolveV2Concurrency(value = 'auto', totalFrames = Infinity, cpuCount = os.availableParallelism?.() || os.cpus().length) {
  const frameBound = Number.isFinite(Number(totalFrames)) && Number(totalFrames) > 0
    ? Math.max(1, Math.floor(Number(totalFrames)))
    : MAX_BROWSER_INSTANCES;

  if (typeof value === 'string' && value.trim().toLowerCase() === 'auto') {
    const cores = Number.isFinite(Number(cpuCount)) && Number(cpuCount) > 0 ? Number(cpuCount) : 4;
    const cpuCap = Math.max(1, Math.min(MAX_BROWSER_INSTANCES, Math.floor(cores / 2)));
    const workCap = Number.isFinite(Number(totalFrames)) && Number(totalFrames) > 0
      ? Math.max(1, Math.ceil(Number(totalFrames) / 15))
      : MAX_BROWSER_INSTANCES;
    return Math.max(1, Math.min(MAX_BROWSER_INSTANCES, cpuCap, workCap, frameBound));
  }
  if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.max(1, Math.min(MAX_BROWSER_INSTANCES, Math.round(parsed), frameBound));
    }
  }
  return 1;
}

/** Split [0, totalFrames) into deterministic segment frame ranges for checkpoint/resume. */
export function computeSegmentRanges(totalFrames, fps = 30, segmentSec = 60) {
  const total = Math.max(1, Math.round(Number(totalFrames) || 1));
  const f = Math.max(1, Number(fps) || 30);
  const segSec = Math.max(1, Number(segmentSec) || 60);
  const segFrames = Math.max(1, Math.round(segSec * f));
  const ranges = [];
  let index = 0;
  for (let startFrame = 0; startFrame < total; startFrame += segFrames) {
    const endFrame = Math.min(total, startFrame + segFrames);
    ranges.push({ index, startFrame, endFrame, frameCount: endFrame - startFrame });
    index += 1;
  }
  return ranges;
}

/**
 * Build deterministic ffmpeg CLI arguments for v2 CDP rendering.
 * Places `-fflags +bitexact -flags:v +bitexact` AFTER `-i` (output flags),
 * embeds BT.709 color VUI tags, unifies AAC audio at 48000 Hz, and supports
 * `image2pipe`, `supersample`, `qualityPreset`, and hardware encoders.
 */
export function buildV2FfmpegArgs({
  fps = 30,
  width = 1920,
  height = 1080,
  format = 'jpeg',
  supersample = 1,
  captureWidth = null,
  captureHeight = null,
  encoder = 'libx264',
  qualityPreset = 'standard',
  wavPath = null,
  audioBitrate = null,
  audioFilter = null,
  outPath,
  inputPath = null,
} = {}) {
  const imgFormat = format === 'png' ? 'png' : 'jpeg';
  const ss = Math.min(2, Math.max(1, Number(supersample) || 1));
  const capW = captureWidth ?? Math.round(width * ss);
  const capH = captureHeight ?? Math.round(height * ss);
  const qualitySetting = resolveQualityPreset(qualityPreset);
  const resolvedAudioBitrate = (typeof audioBitrate === 'string' && audioBitrate.trim())
    ? audioBitrate.trim()
    : qualitySetting.audioBitrate;
  const resolvedAudioFilter = typeof audioFilter === 'string' && audioFilter.trim() ? audioFilter.trim() : null;
  const hasAudio = Boolean(wavPath);
  const usePipe = !inputPath;

  const args = [
    '-y', '-hide_banner', '-loglevel', 'error',
    ...(usePipe
      ? ['-f', 'image2pipe', '-vcodec', imgFormat === 'png' ? 'png' : 'mjpeg', '-framerate', String(fps), '-i', '-']
      : ['-framerate', String(fps), '-i', inputPath]),
  ];
  if (hasAudio) {
    args.push('-i', wavPath);
  }
  // Bitexact flags are output options and MUST appear after all `-i` inputs.
  args.push('-fflags', '+bitexact', '-flags:v', '+bitexact');
  if (capW !== width || capH !== height) {
    args.push('-vf', `scale=${width}:${height}:flags=lanczos`);
  }
  if (hasAudio) {
    args.push('-map', '0:v:0', '-map', '1:a:0');
  }
  args.push(...buildVideoEncoderArgs({ encoder, qualityPreset }));
  if (encoder === 'libx264') {
    args.push('-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709');
  }
  args.push(
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
  );
  if (hasAudio) {
    args.push('-c:a', 'aac', '-b:a', resolvedAudioBitrate, '-ar', '48000');
    if (resolvedAudioFilter) args.push('-af', resolvedAudioFilter);
    args.push('-shortest');
  }
  args.push('-movflags', '+faststart', outPath);
  return args;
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
  baseDir, port = 0, preview = null, audioMeta = null, onChunk = null, onProgressPost = null,
} = {}) {
  const sseClients = new Set();
  const sendText = (res, code, msg, extraHeaders = {}) => {
    if (res.headersSent) return;
    res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', ...extraHeaders });
    res.end(msg);
  };
  const sendJson = (res, code, obj) => {
    if (res.headersSent) return;
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  const server = http.createServer((req, res) => {
    if (!isLoopbackRequest(req)) {
      return sendText(res, 403, 'Forbidden: non-loopback request', { Connection: 'close' });
    }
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
      const initialErr = typeof preview.getLastError === 'function' ? preview.getLastError() : null;
      if (initialErr) {
        res.write(`event: reload-error\ndata: ${JSON.stringify({ error: initialErr })}\n\n`);
      }
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if (req.method === 'GET' && pathname === '/__codepop__/preview-meta.json' && preview) {
      Promise.resolve()
        .then(() => preview.getMeta())
        .then((payload) => sendJson(res, 200, payload))
        .catch((err) => sendJson(res, 500, { error: firstLine(err) }));
      return;
    }
    if (req.method === 'GET' && pathname === '/__codepop__/audio-meta.json' && (audioMeta || preview)) {
      Promise.resolve()
        .then(async () => {
          if (typeof audioMeta === 'function') return await audioMeta();
          if (audioMeta && typeof audioMeta === 'object') return audioMeta;
          if (typeof preview?.getAudioMeta === 'function') return await preview.getAudioMeta();
          if (typeof preview?.getMeta === 'function') {
            const m = await preview.getMeta();
            return { cues: m?.cues || [], audioLevel: m?.audioLevel || [], duration: m?.duration || 0 };
          }
          return { cues: [], audioLevel: [], duration: 0 };
        })
        .then((data) => sendJson(res, 200, {
          cues: Array.isArray(data?.cues) ? data.cues : [],
          audioLevel: Array.isArray(data?.audioLevel) ? data.audioLevel : [],
          duration: Number.isFinite(Number(data?.duration)) ? Number(data.duration) : 0,
        }))
        .catch((err) => sendJson(res, 500, { error: firstLine(err) }));
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/__codepop__/preview-audio.wav' && preview) {
      const audioPath = typeof preview.getAudioPath === 'function' ? preview.getAudioPath() : null;
      if (!audioPath || !fs.existsSync(audioPath)) return sendText(res, 404, 'Not Found');
      return sendFile(req, res, audioPath);
    }
    if (req.method === 'POST' && pathname === '/__codepop__/styleframe' && preview) {
      readBoundedBody(req, MAX_JSON_POST_BYTES)
        .then(async (buf) => {
          let body;
          try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch {
            return sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
          }
          const out = await preview.onStyleframe(Number(body.t) || 0);
          sendJson(res, 200, { ok: true, ...out });
        })
        .catch((err) => {
          if (err?.statusCode === 413) return sendText(res, 413, 'Payload Too Large', { Connection: 'close' });
          sendJson(res, 500, { ok: false, error: firstLine(err) });
        });
      return;
    }
    // WebCodecs in-page encoder chunk / progress sink (same protocol as v1).
    if (req.method === 'POST' && pathname === '/__wc_chunk' && typeof onChunk === 'function') {
      readBoundedBody(req, MAX_WC_CHUNK_BYTES)
        .then(async (buf) => {
          await onChunk(buf);
          res.writeHead(204);
          res.end();
        })
        .catch((err) => {
          if (err?.statusCode === 413) return sendText(res, 413, 'Payload Too Large', { Connection: 'close' });
          sendText(res, 500, firstLine(err));
        });
      return;
    }
    if (req.method === 'POST' && pathname === '/__wc_progress' && typeof onProgressPost === 'function') {
      readBoundedBody(req, MAX_JSON_POST_BYTES)
        .then((buf) => {
          try { onProgressPost(JSON.parse(buf.toString('utf8') || '{}')); } catch { /* ignore */ }
          res.writeHead(204);
          res.end();
        })
        .catch((err) => {
          if (err?.statusCode === 413) return sendText(res, 413, 'Payload Too Large', { Connection: 'close' });
          sendText(res, 500, firstLine(err));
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

function captureProcessOutput(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (c) => { stdout += c.toString('utf8'); });
    child.stderr?.on('data', (c) => { stderr += c.toString('utf8'); });
    child.once('error', (err) => reject(new Error(`Failed to run ${exe}: ${err.message}`)));
    child.once('close', (code) => {
      if (code === 0) resolve(`${stdout}\n${stderr}`);
      else reject(new Error(`${exe} exited ${code}: ${stderr.trim()}`));
    });
  });
}

async function resolveVideoEncoder(ffmpegBin, gpuEncoder) {
  if (!gpuEncoder) return 'libx264';
  try {
    const output = await captureProcessOutput(ffmpegBin, ['-hide_banner', '-encoders']);
    const available = parseAvailableEncoders(output);
    return pickHardwareEncoder(available) || 'libx264';
  } catch {
    return 'libx264';
  }
}

export async function resolveFilmAudio(loaded, { noAudio = false, sampleRate = 44100 } = {}) {
  if (noAudio || !loaded.module.audio) {
    const duration = loaded.meta.duration || 10;
    return {
      cues: [],
      audioLevel: new Array(Math.max(1, Math.ceil(duration * 30))).fill(0),
      duration,
      samples: null,
      sampleRate,
      cleanup: async () => {},
    };
  }
  const tl = await buildAudioTimeline({
    audio: loaded.module.audio,
    meta: loaded.module.meta || {},
    baseDir: loaded.baseDir,
    tools: checkAudioTools(),
    sampleRate,
  });
  return {
    cues: tl.cues,
    audioLevel: tl.audioLevel,
    duration: tl.duration,
    samples: tl.samples,
    sampleRate: tl.sampleRate,
    cleanup: typeof tl.cleanup === 'function' ? tl.cleanup : async () => {},
  };
}

export async function initV2Page(page, baseUrl, filmPath, meta, safeZone, extra = {}) {
  await page.goto(`${baseUrl}/__codepop__/stage.html`);
  const filmUrl = extra.filmUrl || `${baseUrl}/${encodeURIComponent(path.basename(filmPath))}`;
  const payload = {
    filmUrl,
    width: meta.width,
    height: meta.height,
    fps: meta.fps,
    duration: meta.duration,
    title: meta.title,
    safeZone,
    safeZoneOverlay: Boolean(extra.safeZoneOverlay),
    recordCanvasText: Boolean(extra.recordCanvasText),
    settleCapture: extra.settleCapture !== false,
    cues: extra.cues || [],
    audioLevel: extra.audioLevel || [],
    audioMetaUrl: extra.audioMetaUrl || '/__codepop__/audio-meta.json',
  };
  const expr = `(async () => {
    if (typeof window.__CODEPOP_V2_INIT__ !== 'function') throw new Error('stage.html did not expose __CODEPOP_V2_INIT__');
    return await window.__CODEPOP_V2_INIT__(${JSON.stringify(payload)});
  })()`;
  await page.evaluate(expr);
}

async function captureV2Frame(page, t, { label = null, format = 'png', quality = 90, optimizeForSpeed = undefined } = {}) {
  if (label !== null) await page.evaluate(`window.__CODEPOP_V2_SET_LABEL__(${JSON.stringify(label)})`);
  const shot = format === 'jpeg'
    ? { format: 'jpeg', quality, optimizeForSpeed: optimizeForSpeed !== false }
    : { format: 'png', optimizeForSpeed: false };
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

function isRecoverableCdpError(err) {
  const msg = String(err?.message || err || '');
  if (msg.startsWith('Film render error at t=')) return false;
  return /target closed|session closed|websocket|connection is closed|browser closed|crashed|detached|inspected target|econnreset|epipe|timed out|protocol error/i.test(msg);
}

/** Probe WebCodecs eligibility across t=0 and midpoint, including stage backgroundImage guard. */
async function probeWebCodecsEligibility(page, duration) {
  const times = duration > 0 ? [0, duration * 0.5] : [0];
  const reasons = [];
  for (const t of times) {
    try {
      await page.evaluate(`window.__CODEPOP_V2_SEEK__(${t})`);
      const res = await page.evaluate(`(() => {
        const base = typeof window.__CODEPOP_V2_WC_ELIGIBLE__ === 'function'
          ? window.__CODEPOP_V2_WC_ELIGIBLE__()
          : { eligible: false, reasons: ['missing __CODEPOP_V2_WC_ELIGIBLE__'] };
        const stageEl = document.getElementById('codepop-stage');
        const bgImg = stageEl ? getComputedStyle(stageEl).backgroundImage : 'none';
        const extra = bgImg && bgImg !== 'none' ? ['stage CSS backgroundImage is unsupported by the WebCodecs path'] : [];
        const merged = [...new Set([...(base?.reasons || []), ...extra])];
        return { eligible: Boolean(base?.eligible) && extra.length === 0, reasons: merged };
      })()`);
      if (!res?.eligible) {
        for (const r of res?.reasons || ['film renders visual DOM/SVG']) reasons.push(r);
      }
    } catch (e) {
      reasons.push(firstLine(e));
    }
  }
  const unique = [...new Set(reasons)];
  return { eligible: unique.length === 0, reasons: unique };
}

/** Verify out-of-order frame determinism across sampled timestamps on a CDP page. */
async function verifyV2Determinism(page, meta, { sampleCount = 6, seedA = 0xC0DE0001, seedB = 0xC0DE0002, onProgress, throwOnMismatch = true } = {}) {
  const dur = Math.max(0.05, Number(meta.duration) || 0.05);
  const fps = Math.max(1, Number(meta.fps) || 30);
  const maxTime = Math.max(0, dur - 1 / fps);
  const n = Math.max(2, Math.min(8, Math.round(Number(sampleCount) || 6)));
  const timestamps = Array.from({ length: n }, (_, i) => {
    const raw = (i / (n - 1)) * maxTime;
    return Math.round(Math.min(maxTime, Math.max(0, Math.round(raw * fps) / fps)) * 1000) / 1000;
  });
  const indices = timestamps.map((_, i) => i);
  const orderA = seededShuffle(indices, seedA);
  let orderB = seededShuffle(indices, seedB);
  if (indices.length >= 2) {
    if (orderA.every((v, i) => v === orderB[i])) orderB = [...orderA].reverse();
    if (orderB[0] === orderA[orderA.length - 1]) orderB = [...orderB.slice(1), orderB[0]];
  }
  const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
  const hashesA = new Array(n);
  const hashesB = new Array(n);
  const totalSteps = n * 2;
  let step = 0;

  for (const idx of orderA) {
    const buf = await captureV2Frame(page, timestamps[idx], { format: 'png' });
    hashesA[idx] = sha(buf);
    step += 1;
    onProgress?.({ phase: 'det', frame: step, totalFrames: totalSteps, percent: Math.round((step / totalSteps) * 100), message: 'Pass A' });
  }
  for (const idx of orderB) {
    const buf = await captureV2Frame(page, timestamps[idx], { format: 'png' });
    hashesB[idx] = sha(buf);
    step += 1;
    onProgress?.({ phase: 'det', frame: step, totalFrames: totalSteps, percent: Math.round((step / totalSteps) * 100), message: 'Pass B' });
  }

  const frames = timestamps.map((time, idx) => ({
    index: idx,
    time,
    hashA: hashesA[idx],
    hashB: hashesB[idx],
    match: hashesA[idx] === hashesB[idx],
  }));
  const diffs = frames.filter((f) => !f.match);
  const result = {
    ok: diffs.length === 0,
    matched: frames.length - diffs.length,
    total: frames.length,
    engine: 'cdp',
    diffs,
  };
  if (diffs.length > 0 && throwOnMismatch) {
    const timesStr = diffs.map((d) => `${d.time}s`).join(', ');
    throw new Error(`Determinism check failed: ${diffs.length}/${frames.length} sampled frames differed in non-monotonic order (${timesStr}).`);
  }
  return result;
}

function isValidMp4Segment(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 256) return false;
    const fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(32);
    const bytesRead = fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    return bytesRead >= 12 && head.subarray(0, bytesRead).includes(Buffer.from('ftyp', 'ascii'));
  } catch {
    return false;
  }
}

/**
 * Stream a contiguous frame range [startFrame, endFrame) directly into ffmpeg via image2pipe
 * with bounded in-flight backpressure and automatic worker crash respawn.
 */
async function renderCdpRangeToMp4({
  slots,
  respawnWorker,
  ffmpegBin,
  ffmpegArgs,
  startFrame,
  endFrame,
  totalFrames,
  completedOffset = 0,
  fps,
  duration,
  imgFormat,
  jpegQuality,
  optimizeForSpeed = true,
  onProgress,
}) {
  const rangeFrames = endFrame - startFrame;
  const workerCount = slots.length;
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
  const maxSeekTime = Math.max(0, duration - 1e-4);

  const writerPromise = (async () => {
    while (!fatalError && nextWrite < rangeFrames) {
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
      const doneGlobal = completedOffset + nextWrite;
      if (nextWrite % 15 === 0 || nextWrite === rangeFrames) {
        onProgress?.({
          phase: 'render',
          frame: doneGlobal,
          totalFrames,
          percent: Math.min(100, Math.round((doneGlobal / totalFrames) * 100)),
        });
      }
    }
  })();

  const workerPromises = slots.map(async (slot, workerIdx) => {
    while (!fatalError) {
      while (!fatalError && nextAssign - nextWrite >= maxInFlight) {
        await new Promise((r) => workerWaiters.push(r));
      }
      if (fatalError) break;
      const localIdx = nextAssign++;
      if (localIdx >= rangeFrames) break;
      const globalIdx = startFrame + localIdx;
      const t = Math.min(globalIdx / fps, maxSeekTime);
      let captured = null;
      let lastErr = null;
      for (let attempt = 0; attempt <= 2; attempt++) {
        try {
          if (!slot.warmed) {
            // Discard one capture per fresh page: the first screenshot after
            // mount/seek is the one most likely to hold a stale compositor
            // frame (scene bleed / dark flash / wrong first frame).
            await captureV2Frame(slot.page, t, { format: imgFormat, quality: jpegQuality, optimizeForSpeed });
            slot.warmed = true;
          }
          captured = await captureV2Frame(slot.page, t, { format: imgFormat, quality: jpegQuality, optimizeForSpeed });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < 2 && isRecoverableCdpError(err) && !fatalError) {
            try {
              onProgress?.({
                phase: 'browser',
                message: `Worker ${workerIdx} crashed (${firstLine(err)}); respawning (retry ${attempt + 1}/2)...`,
              });
              await respawnWorker(slot, workerIdx);
              continue;
            } catch (respawnErr) {
              lastErr = respawnErr;
              break;
            }
          }
          break;
        }
      }
      if (lastErr) {
        setFatal(lastErr);
        break;
      }
      readyFrames.set(localIdx, captured);
      wake(writerWaiters);
    }
  });

  await Promise.all([...workerPromises, writerPromise]);
  if (fatalError) {
    try {
      ffmpeg.stdin.destroy();
      ffmpeg.kill('SIGKILL');
    } catch { /* ignore */ }
    throw fatalError;
  }
  ffmpeg.stdin.end();
  await ffmpegExitPromise;
}

/**
 * Millisecond-fast static styleframes: one page, seek + screenshot, NO ffmpeg.
 * `times` (array of seconds) wins; otherwise `count` evenly spaced frames (default 3).
 */
export async function renderV2Styleframes({
  filmPath, times = null, count = 3, outDir = null,
  width, height, fps, duration, safeZone = undefined, settle = true,
  browserGpu = 'software', noAudio = false, onProgress, safeZoneOverlay = undefined,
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
  const zone = resolveSafeZone({ width: meta.width, height: meta.height, safeZone, meta: loaded.meta });

  let server = null;
  let browser = null;
  const files = [];
  try {
    server = await startV2StaticServer({
      baseDir: loaded.baseDir,
      audioMeta: { cues: audio.cues, audioLevel: audio.audioLevel, duration: meta.duration },
    });
    browser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu });
    const page = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    await initV2Page(page, server.baseUrl, loaded.filmPath, meta, zone, { ...audio, safeZoneOverlay: safeZoneOverlay !== undefined ? Boolean(safeZoneOverlay) : Boolean(zone), settleCapture: settle !== false });
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const buf = await captureV2Frame(page, t);
      const fp = path.join(targetDir, `styleframe-${String(i + 1).padStart(2, '0')}-${t.toFixed(3)}s.png`);
      await fsPromises.writeFile(fp, buf);
      files.push(fp);
      onProgress?.({ phase: 'styleframe', frame: i + 1, totalFrames: list.length, percent: Math.round(((i + 1) / list.length) * 100) });
    }
  } finally {
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
    await Promise.resolve(audio?.cleanup?.()).catch(() => {});
  }
  return { files, meta, outDir: targetDir, safeZone: zone };
}

/** Contact sheet whose every cell is burned with its precise timestamp. */
export async function renderV2Sheet({
  filmPath, sheet = 12, outPath = null, cols = 4, tileWidth = 480,
  width, height, fps, duration, safeZone = undefined, settle = true,
  browserGpu = 'software', ffmpegBin = null, noAudio = false, onProgress,
} = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const audio = await resolveFilmAudio(loaded, { noAudio });
  const meta = { ...loaded.meta, duration: audio.duration };
  if (!meta.duration) {
    await Promise.resolve(audio?.cleanup?.()).catch(() => {});
    throw new Error('Contact sheet requires a duration (set film meta.duration or pass --duration).');
  }
  const timestamps = computeSheetTimestamps(sheet, meta.duration);
  const targetOut = path.resolve(outPath || path.join(loaded.baseDir, 'output', 'contact-sheet.png'));
  await fsPromises.mkdir(path.dirname(targetOut), { recursive: true });
  const tmp = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-v2-sheet-'));
  let server = null;
  let browser = null;
  try {
    server = await startV2StaticServer({
      baseDir: loaded.baseDir,
      audioMeta: { cues: audio.cues, audioLevel: audio.audioLevel, duration: meta.duration },
    });
    browser = await CdpBrowser.launch({ executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu });
    const page = await browser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    const zone = resolveSafeZone({ width: meta.width, height: meta.height, safeZone, meta: loaded.meta });
    await initV2Page(page, server.baseUrl, loaded.filmPath, meta, zone, { ...audio, safeZoneOverlay: Boolean(zone), settleCapture: settle !== false });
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
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
    await safeRemoveDir(tmp);
    await Promise.resolve(audio?.cleanup?.()).catch(() => {});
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
 * v2 video render. Audio-first duration, deterministic capture, image2pipe streaming,
 * multi-browser pool, optional segmented resume, and 48 kHz AAC mux.
 * Pure Canvas/WebGL films take the WebCodecs path under --engine auto|webcodecs;
 * DOM/SVG films (or encoder failures) fall back to CDP with an explicit progress note.
 */
export async function renderV2Video({
  filmPath, outPath, width, height, fps, duration, concurrency = 'auto',
  format = 'jpeg', quality = 90, jpegQuality = null, qualityPreset = 'standard',
  supersample = 1, gpuEncoder = false, verifyDet = false, srtPath = null,
  audioBitrate = null, audioFilter = null, resumeDir = null, segmentSec = null,
  browserGpu = 'software', ffmpegBin = null, noAudio = false,
  engine = 'auto', safeZone = undefined, settle = true, onProgress,
} = {}) {
  const loaded = await loadFilmModule(filmPath, { width, height, fps, duration });
  const audio = await resolveFilmAudio(loaded, { noAudio });
  const meta = { ...loaded.meta, duration: audio.duration };
  if (!meta.duration) {
    await Promise.resolve(audio?.cleanup?.()).catch(() => {});
    throw new Error('Video render requires a duration (set film meta.duration or pass --duration).');
  }
  const zone = resolveSafeZone({ width: meta.width, height: meta.height, safeZone, meta: loaded.meta });
  const pageExtra = { ...audio, settleCapture: settle !== false };
  const totalFrames = Math.max(1, Math.round(meta.duration * meta.fps));
  const targetOut = path.resolve(outPath || path.join(loaded.baseDir, 'output', `${meta.title || 'film'}.mp4`));
  await fsPromises.mkdir(path.dirname(targetOut), { recursive: true });

  const ss = Math.min(2, Math.max(1, Number(supersample) || 1));
  const captureWidth = Math.round(meta.width * ss);
  const captureHeight = Math.round(meta.height * ss);
  const resolvedJpegQuality = Math.min(100, Math.max(1, Math.round(Number(jpegQuality ?? quality ?? 90) || 90)));
  const resolvedAudioBitrate = resolveWebCodecsAudioBitrate(qualityPreset, audioBitrate);

  const tmp = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-v2-video-'));
  const bin = ffmpegBin || checkAudioTools()?.ffmpeg || 'ffmpeg';
  const hasAudio = Boolean(audio.samples && audio.samples.length > 0);
  let wavPath = null;
  let finalSrtPath = null;
  let wcSink = null;
  let server = null;
  const browsers = [];
  const execPath = findBrowserExecutable();

  try {
    if (srtPath) {
      finalSrtPath = path.resolve(srtPath);
      await fsPromises.mkdir(path.dirname(finalSrtPath), { recursive: true });
      await fsPromises.writeFile(finalSrtPath, formatSrtFromCues(audio.cues), 'utf8');
    }
    if (hasAudio) {
      wavPath = path.join(tmp, 'mix.wav');
      writeWav(wavPath, audio.samples, 2, audio.sampleRate);
    }

    server = await startV2StaticServer({
      baseDir: loaded.baseDir,
      audioMeta: { cues: audio.cues, audioLevel: audio.audioLevel, duration: meta.duration },
      onChunk: async (buf) => { if (wcSink) await wcSink(buf); },
      onProgressPost: (row) => {
        if (!row || !Number.isFinite(row.frame)) return;
        onProgress?.({
          phase: 'render', frame: row.frame, totalFrames: row.totalFrames || totalFrames,
          percent: Math.min(100, Math.round((row.frame / (row.totalFrames || totalFrames)) * 100)), message: 'webcodecs',
        });
      },
    });

    const primaryBrowser = await CdpBrowser.launch({ executablePath: execPath, width: meta.width, height: meta.height, browserGpu });
    browsers.push(primaryBrowser);
    let probe = await primaryBrowser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    await initV2Page(probe, server.baseUrl, loaded.filmPath, meta, zone, pageExtra);

    let detResult = null;
    if (verifyDet) {
      const detOpts = typeof verifyDet === 'object' && verifyDet !== null ? verifyDet : {};
      detResult = await verifyV2Determinism(probe, meta, { ...detOpts, onProgress });
    }

    let engineDecision;
    let engineFallback = null;
    if (engine === 'cdp') {
      engineDecision = resolveV2RenderEngine('cdp');
    } else if (ss > 1 && engine !== 'webcodecs') {
      engineDecision = { engine: 'cdp', requested: String(engine || 'auto').toLowerCase(), reason: `supersample ${ss}x uses CDP` };
    } else {
      const eligibility = await probeWebCodecsEligibility(probe, meta.duration);
      engineDecision = resolveV2RenderEngine(engine, eligibility);
    }

    if (engineDecision.engine === 'webcodecs') {
      let h264Path = null;
      let stream = null;
      try {
        onProgress?.({ phase: 'browser', message: `WebCodecs: ${engineDecision.reason}` });
        h264Path = path.join(tmp, 'video.h264');
        stream = fs.createWriteStream(h264Path);
        const sink = {
          write: (buf) => new Promise((resolve, reject) => {
            if (!buf?.length) return resolve();
            if (stream.write(buf)) return resolve();
            const onDrain = () => { stream.off('error', onErr); resolve(); };
            const onErr = (e) => { stream.off('drain', onDrain); reject(e); };
            stream.once('drain', onDrain);
            stream.once('error', onErr);
          }),
        };
        wcSink = sink.write;
        const bitrate = resolveWebCodecsBitrate({ width: meta.width, height: meta.height, fps: meta.fps, qualityPreset });
        const codec = pickAvcCodec(meta.width, meta.height);
        const wcTimeoutMs = Math.max(120_000, totalFrames * 250);
        const res = await probe.evaluate(
          `window.__CODEPOP_V2_WC_ENCODE__(${JSON.stringify({ fps: meta.fps, totalFrames, bitrate, codec, qualityPreset })})`,
          { timeoutMs: wcTimeoutMs },
        );
        if (!res || !res.ok) throw new Error((res && res.error) || 'WebCodecs encode failed');
        wcSink = null;
        await new Promise((resolve, reject) => {
          stream.once('error', reject);
          stream.end(resolve);
        });
        onProgress?.({ phase: 'encode', message: 'Muxing WebCodecs H.264 + audio...' });
        await muxAnnexBToMp4({
          ffmpegBin: bin,
          h264Path,
          wavPath,
          absOutPath: targetOut,
          fps: meta.fps,
          totalDuration: meta.duration,
          qualityPreset,
          audioBitrate: resolvedAudioBitrate,
          audioFilter,
        });
        return {
          outPath: targetOut,
          meta,
          totalFrames,
          hasAudio,
          cues: audio.cues,
          engine: 'webcodecs',
          srtPath: finalSrtPath,
          determinism: detResult,
          captureWidth: meta.width,
          captureHeight: meta.height,
          safeZone: zone,
        };
      } catch (err) {
        wcSink = null;
        try { if (stream) stream.destroy(); } catch { /* ignore */ }
        // Guard against zombie WebCodecs encoder loop corrupting CDP worker 0:
        // signal abort (best-effort) AND close the probe page before opening a fresh page.
        await probe.evaluate('window.__CODEPOP_V2_WC_ABORT__ = true', { timeoutMs: 2000 }).catch(() => {});
        await probe.close().catch(() => {});
        probe = null;
        if (engine === 'webcodecs') {
          const disq = new Error(`WEBCODECS_DISQUALIFIED: explicit --engine webcodecs failed (${firstLine(err)}); not falling back. Use --engine auto to allow CDP fallback.`);
          disq.code = 'WEBCODECS_DISQUALIFIED';
          throw disq;
        }
        engineFallback = { from: 'webcodecs', to: 'cdp', reason: firstLine(err) };
        onProgress?.({
          phase: 'browser',
          message: `WebCodecs unavailable (${firstLine(err)}); falling back to CDP — no frames dropped.`,
        });
      }
    } else if (engine === 'webcodecs') {
      const disq = new Error(`WEBCODECS_DISQUALIFIED: explicit --engine webcodecs but film is ineligible (${engineDecision.reason}). Use --engine auto to allow CDP fallback.`);
      disq.code = 'WEBCODECS_DISQUALIFIED';
      throw disq;
    } else if (engineDecision.requested === 'auto' && /fallback/.test(engineDecision.reason || '')) {
      engineFallback = { from: 'webcodecs', to: 'cdp', reason: engineDecision.reason };
    }

    // CDP path: multi-browser pool + ordered image2pipe + crash respawn + optional segmented resume.
    const workerCount = resolveV2Concurrency(concurrency, totalFrames);
    const videoEncoder = await resolveVideoEncoder(bin, gpuEncoder);
    if (gpuEncoder && videoEncoder === 'libx264') {
      onProgress?.({ phase: 'encode', message: 'No hardware H.264 encoder available; falling back to libx264.' });
    }

    const createInitializedPage = async (browserInstance) => {
      const p = await browserInstance.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: ss });
      await initV2Page(p, server.baseUrl, loaded.filmPath, meta, zone, pageExtra);
      return p;
    };

    // Never reuse the probe page as a capture worker: det/eligibility seeks
    // leave it parked mid-film, and its first capture is exactly where stale
    // compositor frames (wrong first frame / scene bleed) come from.
    if (probe) { await probe.close().catch(() => {}); probe = null; }
    const worker0Page = await createInitializedPage(primaryBrowser);

    const slots = [{ browser: primaryBrowser, page: worker0Page }];
    if (workerCount > 1) {
      onProgress?.({ phase: 'browser', message: `Launching ${workerCount} headless browsers for CDP capture...` });
      const extraLaunched = await Promise.allSettled(
        Array.from({ length: workerCount - 1 }, () => CdpBrowser.launch({
          executablePath: execPath, width: meta.width, height: meta.height, browserGpu,
        })),
      );
      for (const entry of extraLaunched) {
        if (entry.status === 'fulfilled') browsers.push(entry.value);
      }
      const failedLaunch = extraLaunched.find((e) => e.status === 'rejected');
      if (failedLaunch) throw failedLaunch.reason;
      const extraBrowsers = extraLaunched.map((e) => e.value);
      const extraPages = await Promise.all(extraBrowsers.map((b) => createInitializedPage(b)));
      for (let i = 0; i < extraBrowsers.length; i++) {
        slots.push({ browser: extraBrowsers[i], page: extraPages[i] });
      }
    }

    const respawnWorker = async (slot, workerIdx) => {
      slot.warmed = false;
      await slot.page?.close().catch(() => {});
      try {
        slot.page = await createInitializedPage(slot.browser);
        return;
      } catch {
        // Browser itself died — close old browser and launch a fresh one.
        await slot.browser?.close().catch(() => {});
        const freshBrowser = await CdpBrowser.launch({
          executablePath: execPath, width: meta.width, height: meta.height, browserGpu,
        });
        browsers[workerIdx] = freshBrowser;
        slot.browser = freshBrowser;
        slot.page = await createInitializedPage(freshBrowser);
      }
    };

    const imgFormat = format === 'png' ? 'png' : 'jpeg';
    const useSegmentedResume = Boolean(resumeDir);

    if (useSegmentedResume) {
      const absResumeDir = path.resolve(resumeDir);
      await fsPromises.mkdir(absResumeDir, { recursive: true });
      const reusable = resumeGuard(absResumeDir, {
        filmPath: loaded.filmPath,
        engineVersion: meta.engineVersion || 'unknown',
        render: {
          width: meta.width, height: meta.height, fps: meta.fps, duration: meta.duration,
          totalFrames, qualityPreset, supersample: ss, format: imgFormat, segmentSec: segmentSec || 60,
        },
      });
      if (!reusable) {
        onProgress?.({ phase: 'render', message: 'RESUME_INVALIDATED: film/params changed; stale segments cleared, rendering from frame 0.' });
      }
      const ranges = computeSegmentRanges(totalFrames, meta.fps, segmentSec || 60);
      const segPaths = [];
      for (const seg of ranges) {
        const segPath = path.join(absResumeDir, `segment-${String(seg.index).padStart(4, '0')}.mp4`);
        segPaths.push(segPath);
        if (isValidMp4Segment(segPath)) {
          const doneGlobal = seg.endFrame;
          onProgress?.({
            phase: 'render',
            frame: doneGlobal,
            totalFrames,
            percent: Math.min(100, Math.round((doneGlobal / totalFrames) * 100)),
            message: `resumed segment ${seg.index + 1}/${ranges.length}`,
          });
          continue;
        }
        const tmpSegPath = path.join(absResumeDir, `segment-${String(seg.index).padStart(4, '0')}.tmp.mp4`);
        const segArgs = buildV2FfmpegArgs({
          fps: meta.fps,
          width: meta.width,
          height: meta.height,
          format: imgFormat,
          supersample: ss,
          captureWidth,
          captureHeight,
          encoder: videoEncoder,
          qualityPreset,
          wavPath: null,
          outPath: tmpSegPath,
        });
        await renderCdpRangeToMp4({
          slots,
          respawnWorker,
          ffmpegBin: bin,
          ffmpegArgs: segArgs,
          startFrame: seg.startFrame,
          endFrame: seg.endFrame,
          totalFrames,
          completedOffset: seg.startFrame,
          fps: meta.fps,
          duration: meta.duration,
          imgFormat,
          jpegQuality: resolvedJpegQuality,
          optimizeForSpeed: qualityPreset !== 'delivery',
          onProgress,
        });
        await fsPromises.rename(tmpSegPath, segPath);
      }

      onProgress?.({ phase: 'encode', message: `Concatenating ${segPaths.length} segments...` });
      const concatListPath = path.join(tmp, 'concat.txt');
      const concatBody = segPaths
        .map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`)
        .join('\n') + '\n';
      await fsPromises.writeFile(concatListPath, concatBody, 'utf8');
      const concatArgs = [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'concat', '-safe', '0', '-i', concatListPath,
        ...(hasAudio ? ['-i', wavPath] : []),
        '-fflags', '+bitexact', '-flags:v', '+bitexact',
        ...(hasAudio ? ['-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', resolvedAudioBitrate, '-ar', '48000', ...(audioFilter ? ['-af', audioFilter] : []), '-shortest'] : ['-c', 'copy']),
        '-movflags', '+faststart',
        targetOut,
      ];
      await runProcess(bin, concatArgs);
    } else {
      const ffmpegArgs = buildV2FfmpegArgs({
        fps: meta.fps,
        width: meta.width,
        height: meta.height,
        format: imgFormat,
        supersample: ss,
        captureWidth,
        captureHeight,
        encoder: videoEncoder,
        qualityPreset,
        wavPath: hasAudio ? wavPath : null,
        audioBitrate: resolvedAudioBitrate,
        audioFilter,
        outPath: targetOut,
      });
      await renderCdpRangeToMp4({
        slots,
        respawnWorker,
        ffmpegBin: bin,
        ffmpegArgs,
        startFrame: 0,
        endFrame: totalFrames,
        totalFrames,
        completedOffset: 0,
        fps: meta.fps,
        duration: meta.duration,
        imgFormat,
        jpegQuality: resolvedJpegQuality,
        optimizeForSpeed: qualityPreset !== 'delivery',
        onProgress,
      });
    }

    return {
      outPath: targetOut,
      meta,
      totalFrames,
      hasAudio,
      cues: audio.cues,
      engine: 'cdp',
      engineFallback,
      encoder: videoEncoder,
      srtPath: finalSrtPath,
      determinism: detResult,
      captureWidth,
      captureHeight,
      safeZone: zone,
    };
  } finally {
    await Promise.allSettled(browsers.filter(Boolean).map((b) => b.close()));
    await server?.close().catch(() => {});
    await safeRemoveDir(tmp);
    await Promise.resolve(audio?.cleanup?.()).catch(() => {});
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
  let revCounter = 1;
  let nonce = `${revCounter}-${Date.now()}`;
  let current = null;
  let lastError = null;
  let captureBrowser = null;
  let capturePage = null;
  let closed = false;
  let server = null;

  // Serialize capturePage lifecycle (resetCapturePage vs onStyleframe) to avoid races.
  let captureChain = Promise.resolve();
  const withCaptureLock = (fn) => {
    const next = captureChain.then(fn, fn);
    captureChain = next.catch(() => {});
    return next;
  };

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

  const resetCapturePageUnlocked = async () => {
    if (captureBrowser) await captureBrowser.close().catch(() => {});
    captureBrowser = null;
    capturePage = null;
  };
  const resetCapturePage = () => withCaptureLock(resetCapturePageUnlocked);

  const ensureCapturePageUnlocked = async () => {
    if (!current) throw new Error(lastError || 'Film failed to load; fix the error and save to reload.');
    if (capturePage) return capturePage;
    const meta = current.meta;
    captureBrowser = await CdpBrowser.launch({
      executablePath: findBrowserExecutable(), width: meta.width, height: meta.height, browserGpu: 'software',
    });
    capturePage = await captureBrowser.createPage({ width: meta.width, height: meta.height, deviceScaleFactor: 1 });
    const zone = resolveSafeZone({ width: meta.width, height: meta.height, meta: current.loaded.meta });
    await initV2Page(capturePage, server.baseUrl, absFilm, meta, zone, current.audio);
    return capturePage;
  };

  const getAudioMeta = () => ({
    cues: current?.audio?.cues || [],
    audioLevel: current?.audio?.audioLevel || [],
    duration: current?.meta?.duration || overrides.duration || 0,
  });

  // Start HTTP/SSE server BEFORE initial loadFilmModule so startup syntax errors
  // emit an SSE error payload and recover automatically on next save.
  server = await startV2StaticServer({
    baseDir,
    port,
    audioMeta: getAudioMeta,
    preview: {
      getLastError: () => lastError,
      getAudioMeta,
      getMeta: async () => {
        if (!current) {
          return {
            studio: true,
            error: lastError || 'Film failed to load',
            filmUrl: null,
            width: overrides.width || 1920,
            height: overrides.height || 1080,
            fps: overrides.fps || 30,
            duration: overrides.duration || 10,
            title: path.basename(absFilm),
            safeZone: null,
            cues: [],
            audioLevel: [],
            audioUrl: null,
            revision: nonce,
          };
        }
        return {
          studio: true,
          error: lastError,
          filmUrl: `${server.baseUrl}/${encodeURIComponent(path.basename(absFilm))}?v=${encodeURIComponent(nonce)}`,
          width: current.meta.width,
          height: current.meta.height,
          fps: current.meta.fps,
          duration: current.meta.duration,
          title: current.meta.title,
          safeZone: resolveSafeZone({ width: current.meta.width, height: current.meta.height, meta: current.loaded.meta }),
          cues: current.audio.cues || [],
          audioLevel: current.audio.audioLevel || [],
          audioUrl: current.audioPath ? '/__codepop__/preview-audio.wav' : null,
          revision: nonce,
        };
      },
      getAudioPath: () => current?.audioPath || null,
      onStyleframe: (t) => withCaptureLock(async () => {
        const page = await ensureCapturePageUnlocked();
        const tt = Math.max(0, Math.min(Number(t) || 0, current.meta.duration - 1e-3));
        const buf = await captureV2Frame(page, tt);
        const dir = path.join(baseDir, 'styleframes');
        await fsPromises.mkdir(dir, { recursive: true });
        const fp = path.join(dir, `studio-${tt.toFixed(3)}s.png`);
        await fsPromises.writeFile(fp, buf);
        return { path: fp, t: tt };
      }),
    },
  });

  try {
    current = await loadCurrent(nonce);
    lastError = null;
  } catch (err) {
    current = null;
    lastError = firstLine(err);
    server.broadcast('reload-error', { error: lastError });
  }

  // Single-flight coalescing reload queue: never runs concurrent loadCurrent() calls.
  let timer = null;
  let pendingChanged = '';
  let reloadInFlight = false;
  let reloadPending = false;

  const drainReloadQueue = async () => {
    if (closed || reloadInFlight) {
      if (!closed) reloadPending = true;
      return;
    }
    reloadInFlight = true;
    try {
      while (!closed) {
        const changedFile = pendingChanged;
        reloadPending = false;
        const nextNonce = `${++revCounter}-${Date.now()}`;
        try {
          const next = await loadCurrent(nextNonce);
          if (closed) {
            await Promise.resolve(next?.audio?.cleanup?.()).catch(() => {});
            break;
          }
          const prev = current;
          nonce = nextNonce;
          current = next;
          lastError = null;
          await resetCapturePage();
          await Promise.resolve(prev?.audio?.cleanup?.()).catch(() => {});
          server.broadcast('reload', {
            nonce,
            changed: changedFile ? path.relative(baseDir, changedFile) : '',
            meta: { width: next.meta.width, height: next.meta.height, fps: next.meta.fps, duration: next.meta.duration },
          });
        } catch (err) {
          lastError = firstLine(err);
          server.broadcast('reload-error', { error: lastError });
        }
        if (!reloadPending) break;
      }
    } finally {
      reloadInFlight = false;
    }
  };

  const stopWatch = watchTree(baseDir, (file) => {
    pendingChanged = file || '';
    clearTimeout(timer);
    timer = setTimeout(() => {
      drainReloadQueue().catch(() => {});
    }, 150);
  });

  return {
    url: `${server.baseUrl}/__codepop__/stage.html?studio=1`,
    port: server.port,
    meta: current?.meta || null,
    error: lastError,
    server,
    async close() {
      closed = true;
      clearTimeout(timer);
      stopWatch();
      await resetCapturePage();
      await server.close().catch(() => {});
      await Promise.resolve(current?.audio?.cleanup?.()).catch(() => {});
      await safeRemoveDir(tmpDir);
    },
  };
}
