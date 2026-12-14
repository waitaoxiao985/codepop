import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { BGM_STYLES, applyHushEnvelope, computeBeatEnergy, readWav, synthesizeTrack, writeWav } from './synth.mjs';
import { resolveAssetPath } from '../utils.mjs';

const execFileAsync = promisify(execFile);
const isWin = process.platform === 'win32';

function isFile(p) {
  try { return Boolean(p) && fs.statSync(p).isFile(); } catch { return false; }
}

function findInPath(cmd) {
  const dirs = (process.env.PATH || process.env.Path || '')
    .split(path.delimiter).map((d) => d.trim().replace(/^"|"$/g, '')).filter(Boolean);
  const exts = isWin && !path.extname(cmd)
    ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [''];
  for (const dir of dirs) {
    const hit = exts.map((ext) => path.join(dir, `${cmd}${ext}`)).find(isFile);
    if (hit) return hit;
  }
  return null;
}

function resolveExecutable(cmd, envKey, fallbacks = []) {
  if (envKey && isFile(process.env[envKey])) return process.env[envKey];
  const hit = findInPath(cmd) || fallbacks.find(isFile);
  if (hit) return hit;
  if (!isWin) {
    try {
      const res = spawnSync('which', [cmd], { encoding: 'utf8', timeout: 3000 });
      const line = res.status === 0 && res.stdout?.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (isFile(line)) return line;
    } catch { /* ignore */ }
  }
  return null;
}

function getPythonScriptsCandidates(exeName) {
  if (!isWin) {
    const home = os.homedir();
    return [path.join(home, '.local', 'bin', exeName), `/opt/homebrew/bin/${exeName}`, `/usr/local/bin/${exeName}`, `/usr/bin/${exeName}`];
  }
  const bases = [
    process.env.APPDATA && path.join(process.env.APPDATA, 'Python'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Python'),
  ].filter(Boolean);
  const list = [];
  for (const base of bases) {
    try {
      for (const entry of fs.readdirSync(base)) {
        if (/^Python\d+/i.test(entry)) list.push(path.join(base, entry, 'Scripts', exeName));
      }
    } catch { /* ignore */ }
  }
  if (process.env.USERPROFILE) list.push(path.join(process.env.USERPROFILE, '.local', 'bin', exeName));
  return list;
}

/** Detect available system audio CLI tools (`ffmpeg` and `edge-tts`). */
export function checkAudioTools() {
  const ffmpegFallbacks = isWin
    ? [
        'C:\\ffmpeg\\bin\\ffmpeg.exe',
        process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'),
        process.env.ProgramData && path.join(process.env.ProgramData, 'chocolatey', 'bin', 'ffmpeg.exe'),
      ]
    : ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];
  return {
    ffmpeg: resolveExecutable('ffmpeg', 'FFMPEG_PATH', ffmpegFallbacks),
    edgeTts: resolveExecutable('edge-tts', 'EDGE_TTS_PATH', getPythonScriptsCandidates(isWin ? 'edge-tts.exe' : 'edge-tts')),
  };
}

function runTool(bin, args, timeout = 45000) {
  const winBatch = isWin && /\.(cmd|bat)$/i.test(bin);
  return execFileAsync(winBatch ? 'cmd.exe' : bin, winBatch ? ['/d', '/s', '/c', bin, ...args] : args, {
    windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024,
  });
}

async function synthesizeSceneVoiceover({ scene, idx, voDir, voice, rate, tools, sampleRate }) {
  const text = String(scene.voiceover || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;

  const sceneId = scene.id ?? `scene-${idx}`;
  const slug = String(sceneId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || `scene_${idx}`;
  const base = path.join(voDir, `vo-${String(idx).padStart(2, '0')}-${slug}`);
  const mp3Path = `${base}.mp3`;
  const wavPath = `${base}.wav`;

  await runTool(tools.edgeTts, ['--voice', voice, `--rate=${rate}`, '--text', text, '--write-media', mp3Path], 35000);
  if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size === 0) {
    throw new Error(`edge-tts produced empty output for scene "${sceneId}"`);
  }

  const comp = 'acompressor=threshold=-18dB:ratio=2.4:attack=8:release=110:makeup=1.5';
  const silence = `highpass=f=85,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,areverse,${comp}`;
  const runFfmpeg = (af) => runTool(
    tools.ffmpeg,
    ['-y', '-hide_banner', '-loglevel', 'error', '-i', mp3Path, '-af', af, '-ar', String(sampleRate), '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
    30000,
  );

  await runFfmpeg(silence);
  let decoded = fs.existsSync(wavPath) ? readWav(wavPath) : null;
  if (!decoded || decoded.duration < 0.08) {
    await runFfmpeg(`highpass=f=85,${comp}`);
    decoded = readWav(wavPath);
  }
  return { sceneId, idx, wavPath, mp3Path, ...decoded };
}

const DEFAULT_TTS_RETRY_DELAYS = [250, 750];

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Deterministic SHA-256 cache key for a TTS voiceover cue. */
export function getTtsCacheKey({ text, voice = 'zh-CN-XiaoxiaoNeural', rate = '+0%', pitch = null, wordsInCue = 1 }) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({
      text: clean,
      voice: String(voice || 'zh-CN-XiaoxiaoNeural'),
      rate: String(rate || '+0%'),
      pitch: pitch != null && String(pitch).trim() ? String(pitch).trim() : null,
      wordsInCue: wordsInCue ?? 1,
    }))
    .digest('hex')
    .slice(0, 24);
}

function getTtsCacheDir(overrideDir) {
  return overrideDir || process.env.CODEPOP_TTS_CACHE_DIR || path.join(os.tmpdir(), 'codepop-tts-cache');
}

function copyIfExists(src, dst) {
  try {
    if (!isFile(src)) return false;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const tmp = `${dst}.${process.pid}.${Date.now()}.tmp`;
    fs.copyFileSync(src, tmp);
    fs.renameSync(tmp, dst);
    return true;
  } catch {
    return false;
  }
}

/**
 * Stage 2 (Audio-First): synthesize a free voiceover track AND emit word/sentence-level
 * subtitles via `edge-tts --write-subtitles`, with SHA-256 disk caching and 3x exponential
 * backoff retry. Returns decoded mono WAV plus raw subtitle text (VTT) for cue extraction.
 * Throws when edge-tts is unavailable (and cache misses) so the caller can gracefully
 * degrade to silence + estimated cues.
 */
export async function synthesizeVoiceoverTrack({
  text, slug = 'vo', voice = 'zh-CN-XiaoxiaoNeural', rate = '+0%', pitch = undefined,
  outDir, tools, sampleRate = 44100, wordsInCue = 1,
  noCache = false, cacheDir = undefined, retryDelays = DEFAULT_TTS_RETRY_DELAYS,
}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  fs.mkdirSync(outDir, { recursive: true });
  const base = path.join(outDir, String(slug).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'vo');
  const mp3Path = `${base}.mp3`;
  const wavPath = `${base}.wav`;
  const subPath = `${base}.vtt`;

  const resolvedCacheDir = !noCache ? getTtsCacheDir(cacheDir) : null;
  const cacheKey = resolvedCacheDir ? getTtsCacheKey({ text: clean, voice, rate, pitch, wordsInCue }) : null;
  const cachedMp3 = cacheKey ? path.join(resolvedCacheDir, `${cacheKey}.mp3`) : null;
  const cachedVtt = cacheKey ? path.join(resolvedCacheDir, `${cacheKey}.vtt`) : null;
  const cachedWav = cacheKey ? path.join(resolvedCacheDir, `${cacheKey}-${Math.round(sampleRate)}.wav`) : null;

  // Fast cache hit: decoded WAV already cached for this exact sample rate.
  if (cachedWav && isFile(cachedWav) && fs.statSync(cachedWav).size > 44) {
    try {
      const decoded = readWav(cachedWav);
      if (decoded.duration > 0) {
        const subtitleText = cachedVtt && isFile(cachedVtt) ? fs.readFileSync(cachedVtt, 'utf8') : '';
        return {
          mp3Path: cachedMp3 && isFile(cachedMp3) ? cachedMp3 : mp3Path,
          wavPath: cachedWav,
          subPath: cachedVtt && isFile(cachedVtt) ? cachedVtt : subPath,
          subtitleText,
          cached: true,
          ...decoded,
        };
      }
    } catch { /* corrupt cache entry: fall through to re-synthesize */ }
  }

  const comp = 'acompressor=threshold=-18dB:ratio=2.4:attack=8:release=110:makeup=1.5';
  const decodeToWav = async (srcAudio) => {
    if (!tools?.ffmpeg) throw new Error('ffmpeg unavailable to decode voiceover');
    await runTool(tools.ffmpeg, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', srcAudio, '-af', `highpass=f=85,${comp}`,
      '-ar', String(sampleRate), '-ac', '1', '-c:a', 'pcm_s16le', wavPath,
    ], 30000);
    return readWav(wavPath);
  };

  // Secondary cache hit: cached MP3 + VTT exists (e.g. different sample rate requested).
  if (cachedMp3 && isFile(cachedMp3) && fs.statSync(cachedMp3).size > 0 && tools?.ffmpeg) {
    try {
      const decoded = await decodeToWav(cachedMp3);
      if (decoded.duration > 0) {
        if (cachedWav) copyIfExists(wavPath, cachedWav);
        const subtitleText = cachedVtt && isFile(cachedVtt) ? fs.readFileSync(cachedVtt, 'utf8') : '';
        return {
          mp3Path: cachedMp3,
          wavPath,
          subPath: cachedVtt && isFile(cachedVtt) ? cachedVtt : subPath,
          subtitleText,
          cached: true,
          ...decoded,
        };
      }
    } catch { /* corrupt cache entry: fall through */ }
  }

  if (!tools?.edgeTts) throw new Error('edge-tts unavailable');
  if (!tools?.ffmpeg) throw new Error('ffmpeg unavailable');

  const args = ['--voice', voice, `--rate=${rate}`];
  if (pitch != null && String(pitch).trim()) args.push(`--pitch=${String(pitch).trim()}`);
  args.push('--text', clean, '--write-media', mp3Path, '--write-subtitles', subPath);
  if (wordsInCue) args.push('--words-in-cue', String(wordsInCue));

  const delays = Array.isArray(retryDelays) ? retryDelays : DEFAULT_TTS_RETRY_DELAYS;
  const maxAttempts = 1 + delays.length;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await runTool(tools.edgeTts, args, 35000);
      if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size === 0) {
        throw new Error('edge-tts produced empty voiceover output');
      }
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      if (attempt < delays.length) {
        await sleepMs(Math.max(0, Number(delays[attempt]) || 0));
      }
    }
  }
  if (lastErr) throw lastErr;

  const decoded = await decodeToWav(mp3Path);
  const subtitleText = fs.existsSync(subPath) ? fs.readFileSync(subPath, 'utf8') : '';

  if (resolvedCacheDir && cacheKey) {
    copyIfExists(mp3Path, cachedMp3);
    if (fs.existsSync(subPath)) copyIfExists(subPath, cachedVtt);
    copyIfExists(wavPath, cachedWav);
  }

  return { mp3Path, wavPath, subPath, subtitleText, cached: false, ...decoded };
}

function fallbackReflowTimeline(plan, voDurationMap) {
  let cursor = 0;
  const cuts = [];
  const scenes = (plan?.scenes || []).map((s, i) => {
    const voDur = voDurationMap[s.id];
    let dur = Number(s.duration) > 0 ? Number(s.duration) : 3;
    if (Number.isFinite(voDur) && voDur + 0.45 > dur) dur = Math.ceil((voDur + 0.45) * 4) / 4;
    if (i > 0) cuts.push(cursor);
    const next = { ...s, duration: dur, start: cursor, end: cursor + dur };
    cursor = next.end;
    return next;
  });
  return { ...plan, scenes, totalDuration: cursor, cuts };
}

function ensureSceneTimings(plan) {
  let cursor = 0;
  const cuts = [];
  const scenes = (Array.isArray(plan?.scenes) ? plan.scenes : []).map((sc, idx) => {
    const dur = Number.isFinite(sc.duration) && sc.duration > 0 ? sc.duration : 3;
    const start = Number.isFinite(sc.start) ? sc.start : cursor;
    const end = Number.isFinite(sc.end) && sc.end > start ? sc.end : start + dur;
    if (idx > 0) cuts.push(start);
    cursor = Math.max(cursor, end);
    return { ...sc, id: sc.id ?? `scene-${idx}`, duration: end - start, start, end };
  });
  return {
    ...plan,
    scenes,
    totalDuration: Number.isFinite(plan?.totalDuration) && plan.totalDuration > 0 ? plan.totalDuration : Math.max(0.5, cursor),
    cuts: Array.isArray(plan?.cuts) && plan.cuts.length > 0 ? plan.cuts : cuts,
  };
}

const SFX_GAIN_MAP = {
  click: 0.62, tick: 0.58, alarm: 0.52, glitch: 0.52, whoosh: 0.56,
  swell: 0.52, chime: 0.64, bell: 0.66, pluck: 0.68, 'soft-piano': 0.68,
  page: 0.62, gear: 0.60, 'sub-drop': 0.72,
};
const defaultSfxGain = (type) => SFX_GAIN_MAP[String(type || '').toLowerCase()] ?? 0.72;
const TRANSITION_SFX = { glitch: [0, 'glitch', 0.48], 'flash-drop': [0, 'sub-drop', 0.52], 'pop-zoom': [0, 'pop', 0.46], 'wipe-slide': [-0.14, 'whoosh', 0.42] };
const clampCount = (val, min, max, fallback) => Math.max(min, Math.min(max, Array.isArray(val) ? val.length : fallback));

const AUTO_SFX_RULES = {
  'terminal-pop': {
    burst: (sc, d) => [
      Math.max(4, Math.min(6, Math.round((typeof sc?.props?.command === 'string' ? sc.props.command.length : 18) / 5))),
      Math.min(0.32, d * 0.12), Math.min(1.1, Math.max(0.45, d * 0.36)), 'click', (k) => 0.22 + (k % 2) * 0.04, 0.09, d - 0.25,
    ],
    accents: (d) => [[Math.min(d * 0.74, d - 0.38), 'sparkle', 0.26]],
  },
  'code-diff': { accents: (d) => [[d * 0.46, 'whoosh', 0.22], [Math.min(d * 0.78, d - 0.35), 'sparkle', 0.26]] },
  'timeline-steps': {
    burst: (sc, d) => [clampCount(sc?.props?.steps, 2, 4, 3), 0.32, Math.min(d * 0.56, Math.max(0.6, d - 0.9)), 'pop', () => 0.19],
    accents: (d) => [[Math.min(d * 0.80, d - 0.35), 'sparkle', 0.26]],
  },
  'cta-finale': { accents: (d) => [[Math.min(d * 0.62, d - 0.42), 'sparkle', 0.28]] },
  'bento-cards': {
    burst: (sc, d) => [clampCount(sc?.props?.cards, 2, 4, 3), 0.28, Math.min(1.5, Math.max(0.5, d * 0.48)), 'pop', () => 0.19],
    accents: (d) => [[Math.min(d * 0.74, d - 0.36), 'sparkle', 0.22]],
  },
  'chat-clash': { burst: (sc, d) => [clampCount(sc?.props?.messages, 2, 3, 3), 0.24, Math.min(1.4, Math.max(0.45, d * 0.5)), 'pop', () => 0.20] },
  'before-after': { accents: (d) => [[d * 0.48, 'whoosh', 0.22], [Math.min(d * 0.72, d - 0.35), 'sparkle', 0.22]] },
  'counter-surge': { accents: (d) => [[Math.min(d * 0.72, d - 0.35), 'ding', 0.22]] },
};

function addAutoSceneSfx(sceneEvents, sc, sceneStart, sceneDur) {
  const rule = AUTO_SFX_RULES[String(sc?.type || '').toLowerCase()];
  if (!rule || sceneDur < 0.8) return;
  const pushUnique = (offset, sfxType, gain, dedupWin = 0.26, maxOff = sceneDur - 0.12) => {
    if (offset < 0 || offset > maxOff) return;
    const absTime = sceneStart + offset;
    if (!sceneEvents.some((ev) => String(ev.type || '').toLowerCase() === sfxType && Math.abs(ev.time - absTime) < dedupWin)) {
      sceneEvents.push({ time: absTime, type: sfxType, gain });
    }
  };
  if (rule.burst) {
    const [count, startOff, span, sfxType, gainFn, dedupWin = 0.26, maxOff = sceneDur - 0.12] = rule.burst(sc, sceneDur);
    for (let k = 0; k < count; k++) pushUnique(startOff + (k / Math.max(1, count - 1)) * span, sfxType, gainFn(k), dedupWin, maxOff);
  }
  for (const [offset, sfxType, gain] of rule.accents ? rule.accents(sceneDur) : []) pushUnique(offset, sfxType, gain);
}

export function collectSfxEvents(plan) {
  const events = [];
  const scenes = plan?.scenes || [];
  const bgmStyle = String(plan?.meta?.bgm || 'pop-128').toLowerCase();

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const sceneStart = Number.isFinite(sc.start) ? sc.start : 0;
    const sceneDur = Number.isFinite(sc.duration) && sc.duration > 0 ? sc.duration : 3;
    const sceneEvents = [];
    const tr = i > 0 ? TRANSITION_SFX[String(sc.transition || 'none').toLowerCase()] : null;
    if (tr) sceneEvents.push({ time: Math.max(0, sceneStart + tr[0]), type: tr[1], gain: tr[2] });

    const rawList = Array.isArray(sc.sfx) ? sc.sfx : typeof sc.sfx === 'string' && sc.sfx.trim() ? [sc.sfx.trim()] : [];
    const stringItems = [];
    let hasTimedObject = false;
    for (const item of rawList) {
      if (typeof item === 'string' && item.trim()) {
        stringItems.push(item.trim());
      } else if (item && typeof item === 'object' && typeof item.type === 'string' && item.type.trim()) {
        hasTimedObject = true;
        const rel = [item.time, item.timeSec, item.at, item.offset].find(Number.isFinite) ?? 0.1;
        const ev = {
          time: item.absolute ? Math.max(0, rel) : sceneStart + Math.max(0, rel),
          type: item.type.trim(),
          gain: Number.isFinite(item.gain) ? item.gain : defaultSfxGain(item.type),
        };
        if (item.note !== undefined) ev.note = item.note;
        if (item.key !== undefined) ev.key = item.key;
        if (item.rotate !== undefined) ev.rotate = Boolean(item.rotate);
        if (Number.isFinite(item.durationSec) && item.durationSec > 0) ev.durationSec = item.durationSec;
        else if (Number.isFinite(item.duration) && item.duration > 0) ev.durationSec = item.duration;
        sceneEvents.push(ev);
      }
    }

    const n = stringItems.length;
    const span = n > 1 ? Math.max(0.25, Math.min(sceneDur - 0.35, sceneDur * 0.74)) : 0;
    stringItems.forEach((type, k) => {
      const offset = n === 1 ? Math.min(0.12, sceneDur * 0.15) : 0.08 + (k / n) * span;
      sceneEvents.push({ time: sceneStart + offset, type, gain: defaultSfxGain(type) });
    });

    if (!hasTimedObject && sc.autoSfx !== false) {
      addAutoSceneSfx(sceneEvents, sc, sceneStart, sceneDur);
    }
    events.push(...sceneEvents);
  }
  return events.sort((a, b) => a.time - b.time);
}

/**
 * Collect absolute-timed hush silence windows from both `scene.hush` shortcuts
 * and `sfx` events of type `"hush"`.
 */
export function collectHushWindows(plan, sfxEvents = []) {
  const windows = [];
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  for (const sc of scenes) {
    if (!sc || !sc.hush) continue;
    const sceneStart = Number.isFinite(sc.start) ? sc.start : 0;
    const list = Array.isArray(sc.hush) ? sc.hush : [sc.hush];
    for (const h of list) {
      if (!h || typeof h !== 'object') continue;
      const rel = [h.timeSec, h.time].find(Number.isFinite) ?? 0;
      const start = h.absolute ? Math.max(0, rel) : sceneStart + Math.max(0, rel);
      const durationSec = [h.durationSec, h.duration].find((v) => Number.isFinite(v) && v > 0) ?? 2.2;
      windows.push({ start, durationSec });
    }
  }
  for (const ev of Array.isArray(sfxEvents) ? sfxEvents : []) {
    if (String(ev?.type || '').trim().toLowerCase() !== 'hush') continue;
    const start = Number.isFinite(ev.time) ? Math.max(0, ev.time) : (Number.isFinite(ev.timeSec) ? Math.max(0, ev.timeSec) : 0);
    const durationSec = Number.isFinite(ev.durationSec) && ev.durationSec > 0 ? ev.durationSec : 2.2;
    windows.push({ start, durationSec });
  }
  return windows.sort((a, b) => a.start - b.start);
}

function normalizeMonoClip(samples, channels, srcRate, dstRate) {
  const srcFrames = Math.floor(samples.length / Math.max(1, channels));
  if (srcFrames === 0) return new Float32Array(0);

  let mono = channels === 1 ? Float32Array.from(samples) : new Float32Array(srcFrames);
  if (channels !== 1) {
    for (let i = 0; i < srcFrames; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) sum += samples[i * channels + c];
      mono[i] = sum / channels;
    }
  }
  if (srcRate > 0 && srcRate !== dstRate) {
    const ratio = srcRate / dstRate;
    const dstFrames = Math.max(1, Math.round(srcFrames / ratio));
    const resampled = new Float32Array(dstFrames);
    for (let i = 0; i < dstFrames; i++) {
      const pos = i * ratio;
      const i0 = Math.floor(pos);
      const frac = pos - i0;
      resampled[i] = mono[i0] * (1 - frac) + mono[Math.min(srcFrames - 1, i0 + 1)] * frac;
    }
    mono = resampled;
  }

  let peak = 0;
  for (let i = 0; i < mono.length; i++) peak = Math.max(peak, Math.abs(mono[i]));
  if (peak > 1e-4) {
    const scale = Math.min(2.4, 0.88 / peak);
    for (let i = 0; i < mono.length; i++) mono[i] *= scale;
  }
  const fade = Math.min(mono.length >> 2, Math.floor(0.004 * dstRate));
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    mono[i] *= g;
    mono[mono.length - 1 - i] *= g;
  }
  return mono;
}

const DUCK_FLOOR_GAIN = Math.pow(10, -10 / 20); // strict -10 dB (~0.3162)
const DUCK_PAUSE_REBOUND_GAIN = Math.pow(10, -7 / 20); // +3 dB natural breath rebound during speech pauses (~0.4467)
const DUCK_ATTACK_SEC = 0.08; // fast 0.08s duck down
const DUCK_RELEASE_SEC = 0.35; // smooth 0.35s lift back up

/**
 * Mix voiceover clips over stereo BGM with strict -10 dB smooth breathing ducking:
 * - Fast attack (0.08s) to -10 dB (~0.316) during active speech (with 30ms lookahead)
 * - Natural +3 dB (within 2-4 dB) breath rebound during short intra-speech pauses
 * - Slow release (0.35s) back to unity when narration finishes
 * - Preserves absolute digital silence inside hush windows on the BGM bus
 */
export function mixVoiceoversWithDucking(bgmStereo, scenes, clipsBySceneId, sampleRate, { hushWindows = [] } = {}) {
  const totalFrames = Math.floor(bgmStereo.length / 2);
  const out = new Float32Array(bgmStereo.length);
  if (totalFrames <= 0) return out;

  const sr = Math.max(8000, Math.floor(sampleRate));
  const voBus = new Float32Array(totalFrames);
  const inClip = new Uint8Array(totalFrames);
  const prepared = [];

  for (const sc of scenes) {
    const clip = clipsBySceneId.get(sc.id);
    if (!clip) continue;
    const mono = normalizeMonoClip(clip.samples, clip.channels, clip.sampleRate, sr);
    const startFrame = Math.floor(Math.max(0, (Number(sc.start) || 0) + 0.15) * sr);
    if (mono.length === 0 || startFrame >= totalFrames) continue;

    const len = Math.min(mono.length, totalFrames - startFrame);
    prepared.push({ startFrame, mono, len });
    for (let i = 0; i < len; i++) {
      voBus[startFrame + i] += mono[i];
      inClip[startFrame + i] = 1;
    }
  }

  // Short-window speech activity detector (20ms RMS, 10ms hop, 30ms lookahead, 120ms hold)
  const hopFrames = Math.max(1, Math.floor(0.01 * sr));
  const winFrames = Math.max(hopFrames, Math.floor(0.02 * sr));
  const numHops = Math.ceil(totalFrames / hopFrames);
  const activeHop = new Uint8Array(numHops);
  const speechThresh = 0.018;

  for (let h = 0; h < numHops; h++) {
    const s = h * hopFrames;
    const e = Math.min(totalFrames, s + winFrames);
    let sumSq = 0;
    for (let f = s; f < e; f++) {
      const v = voBus[f];
      sumSq += v * v;
    }
    const rms = e > s ? Math.sqrt(sumSq / (e - s)) : 0;
    if (rms > speechThresh) activeHop[h] = 1;
  }

  // Build target gain curve per hop: active speech -> -10 dB, intra-clip pause -> -7 dB (+3 dB rebound), idle -> 0 dB
  const lookaheadHops = Math.max(1, Math.round(0.03 / 0.01));
  const holdHops = Math.max(1, Math.round(0.12 / 0.01));
  const targetHop = new Float32Array(numHops).fill(1.0);
  let lastActive = -1e9;
  for (let h = 0; h < numHops; h++) {
    let soonActive = activeHop[h] === 1;
    if (!soonActive) {
      const lim = Math.min(numHops, h + lookaheadHops + 1);
      for (let k = h + 1; k < lim; k++) {
        if (activeHop[k] === 1) {
          soonActive = true;
          break;
        }
      }
    }
    if (activeHop[h] === 1) lastActive = h;
    if (soonActive || (h - lastActive) <= holdHops) {
      targetHop[h] = DUCK_FLOOR_GAIN;
    } else {
      const centerFrame = Math.min(totalFrames - 1, h * hopFrames + (hopFrames >> 1));
      if (inClip[centerFrame] === 1) {
        targetHop[h] = DUCK_PAUSE_REBOUND_GAIN;
      } else {
        targetHop[h] = 1.0;
      }
    }
  }

  // Smooth per-sample asymmetric envelope follower (95% settling in 0.08s attack / 0.35s release)
  const attackAlpha = 1 - Math.exp(-1 / ((DUCK_ATTACK_SEC / 3) * sr));
  const releaseAlpha = 1 - Math.exp(-1 / ((DUCK_RELEASE_SEC / 3) * sr));
  const bgmDucked = new Float32Array(bgmStereo.length);
  let gain = 1.0;
  for (let f = 0; f < totalFrames; f++) {
    const hopIdx = Math.min(numHops - 1, Math.floor(f / hopFrames));
    const target = targetHop[hopIdx];
    const alpha = target < gain ? attackAlpha : releaseAlpha;
    gain += (target - gain) * alpha;
    const p = f * 2;
    bgmDucked[p] = bgmStereo[p] * gain;
    bgmDucked[p + 1] = bgmStereo[p + 1] * gain;
  }

  if (Array.isArray(hushWindows) && hushWindows.length > 0) {
    applyHushEnvelope(bgmDucked, hushWindows, sr);
  }

  for (let i = 0; i < bgmDucked.length; i++) out[i] = bgmDucked[i];
  for (const { startFrame, mono, len } of prepared) {
    for (let i = 0; i < len; i++) {
      const v = mono[i] * 0.94;
      out[(startFrame + i) * 2] += v;
      out[(startFrame + i) * 2 + 1] += v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i] === 0 ? 0 : Math.tanh(out[i] * 1.05) * 0.96;
  return out;
}

async function decodeExternalBgm({ bgmPath, bgmOffset = 0, bgmGain = 0.82, duration, sampleRate, workDir, ffmpegBin }) {
  const safeDur = Math.max(0.1, Number(duration) || 1);
  const safeOffset = Number.isFinite(bgmOffset) && bgmOffset > 0 ? bgmOffset : 0;
  const safeGain = Number.isFinite(bgmGain) ? Math.max(0, Math.min(2, bgmGain)) : 0.82;
  const extWavPath = path.join(workDir, 'bgm-external.wav');

  await runTool(
    ffmpegBin,
    [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-stream_loop', '-1',
      '-i', bgmPath,
      ...(safeOffset > 0 ? ['-ss', String(safeOffset)] : []),
      '-t', String(safeDur),
      '-ar', String(sampleRate),
      '-ac', '2',
      '-c:a', 'pcm_s16le',
      extWavPath,
    ],
    60000,
  );
  const decoded = readWav(extWavPath);
  const totalFrames = Math.max(1, Math.ceil(safeDur * sampleRate));
  const stereo = new Float32Array(totalFrames * 2);
  const srcFrames = Math.floor(decoded.samples.length / Math.max(1, decoded.channels));
  const copyFrames = Math.min(totalFrames, srcFrames);
  const fadeIn = Math.min(totalFrames >> 3, Math.floor(0.06 * sampleRate));
  const fadeOut = Math.min(totalFrames >> 2, Math.floor(0.35 * sampleRate));

  for (let f = 0; f < copyFrames; f++) {
    const env = f < fadeIn ? f / fadeIn : f > totalFrames - fadeOut ? (totalFrames - f) / fadeOut : 1;
    const g = safeGain * env;
    if (decoded.channels === 2) {
      stereo[f * 2] = decoded.samples[f * 2] * g;
      stereo[f * 2 + 1] = decoded.samples[f * 2 + 1] * g;
    } else {
      const s = decoded.samples[f * decoded.channels] * g;
      stereo[f * 2] = s;
      stereo[f * 2 + 1] = s;
    }
  }
  return { samples: stereo, wavPath: extWavPath };
}

/**
 * Prepare complete audio bundle: optional Edge TTS voiceovers + timeline reflow +
 * procedural or external BGM & SFX + smooth BGM ducking + final stereo WAV output
 * (+ optional SFX-only WAV stem without BGM).
 */
export async function prepareAudioBundle(plan, { outDir, enableVo = true, reflowTimeline, sampleRate = 44100, exportSfxOnly = false } = {}) {
  const workDir = outDir || fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-audio-'));
  fs.mkdirSync(workDir, { recursive: true });

  const tools = checkAudioTools();
  const defaultVoice = plan?.meta?.voice || 'zh-CN-YunxiNeural';
  const defaultRate = plan?.meta?.voiceRate || '+16%';
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const voSummary = {
    enabled: Boolean(enableVo), available: Boolean(tools.edgeTts && tools.ffmpeg),
    generated: 0, failed: 0, skipped: 0, voice: defaultVoice, rate: defaultRate, clips: [], errors: [],
  };

  const voDurationMap = {};
  const clipsBySceneId = new Map();
  const runVo = Boolean(enableVo && tools.edgeTts && tools.ffmpeg);
  const jobs = [];
  scenes.forEach((sc, idx) => {
    const hasText = typeof sc?.voiceover === 'string' && sc.voiceover.trim();
    if (runVo && hasText) jobs.push({ sc, idx });
    else if ((runVo && !hasText) || (!runVo && hasText)) voSummary.skipped++;
  });

  if (runVo && jobs.length > 0) {
    const voDir = path.join(workDir, 'vo');
    fs.mkdirSync(voDir, { recursive: true });
    let cursor = 0;
    const results = new Array(jobs.length);
    async function worker() {
      while (cursor < jobs.length) {
        const j = cursor++;
        const { sc, idx } = jobs[j];
        const sceneId = sc.id ?? `scene-${idx}`;
        try {
          results[j] = {
            ok: true,
            clip: await synthesizeSceneVoiceover({
              scene: { ...sc, id: sceneId }, idx, voDir,
              voice: sc.voice || defaultVoice, rate: sc.voiceRate || defaultRate, tools, sampleRate,
            }),
          };
        } catch (err) {
          results[j] = { ok: false, sceneId, message: err instanceof Error ? err.message : String(err) };
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));

    for (const res of results) {
      if (res?.ok && res.clip) {
        voDurationMap[res.clip.sceneId] = res.clip.duration;
        clipsBySceneId.set(res.clip.sceneId, res.clip);
        voSummary.generated++;
        voSummary.clips.push({ sceneId: res.clip.sceneId, duration: Math.round(res.clip.duration * 1000) / 1000, wavPath: res.clip.wavPath });
      } else if (res) {
        voSummary.failed++;
        voSummary.errors.push({ sceneId: res.sceneId, message: res.message });
      }
    }
  }

  let updatedPlan = Object.keys(voDurationMap).length > 0
    ? ((typeof reflowTimeline === 'function' ? reflowTimeline(plan, voDurationMap) : null) || fallbackReflowTimeline(plan, voDurationMap))
    : plan;
  updatedPlan = ensureSceneTimings(updatedPlan);

  const bgmStyle = BGM_STYLES.includes(updatedPlan?.meta?.bgm) ? updatedPlan.meta.bgm : 'pop-128';
  const musicKey = typeof updatedPlan?.meta?.musicKey === 'string' ? updatedPlan.meta.musicKey : 'F';
  const sfxEvents = collectSfxEvents(updatedPlan);
  const hushWindows = collectHushWindows(updatedPlan, sfxEvents);
  const bgmFileRel = typeof updatedPlan?.meta?.bgmFile === 'string' && updatedPlan.meta.bgmFile.trim()
    ? updatedPlan.meta.bgmFile.trim()
    : null;

  let baseSamples;
  let beatEnergy;
  let trackBpm;
  let cachedSfxTrack = null;
  let extBgmSamples = null;

  if (bgmFileRel) {
    const resolvedBgmPath = resolveAssetPath(updatedPlan.baseDir || process.cwd(), bgmFileRel);
    if (!resolvedBgmPath) {
      throw new Error(`External BGM file not found: "${bgmFileRel}" (resolved from ${updatedPlan.baseDir || process.cwd()})`);
    }
    if (!tools.ffmpeg) {
      throw new Error(`ffmpeg is required to decode external meta.bgmFile "${bgmFileRel}"`);
    }
    const extBgm = await decodeExternalBgm({
      bgmPath: resolvedBgmPath,
      bgmOffset: updatedPlan?.meta?.bgmOffset ?? 0,
      bgmGain: updatedPlan?.meta?.bgmGain ?? 0.82,
      duration: updatedPlan.totalDuration,
      sampleRate,
      workDir,
      ffmpegBin: tools.ffmpeg,
    });
    if (hushWindows.length > 0) {
      applyHushEnvelope(extBgm.samples, hushWindows, sampleRate);
    }
    extBgmSamples = extBgm.samples;
    cachedSfxTrack = synthesizeTrack({
      duration: updatedPlan.totalDuration, style: 'none', bpm: updatedPlan?.meta?.bpm,
      musicKey, cuts: [], sfxEvents, sampleRate,
    });
    const len = Math.max(extBgm.samples.length, cachedSfxTrack.samples.length);
    baseSamples = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const v = (extBgm.samples[i] || 0) + (cachedSfxTrack.samples[i] || 0);
      baseSamples[i] = v === 0 ? 0 : Math.tanh(v * 1.05) * 0.96;
    }
    beatEnergy = computeBeatEnergy(extBgm.samples, updatedPlan.totalDuration, sampleRate, 2, 30);
    if (!beatEnergy.some((v) => v > 0)) {
      beatEnergy = computeBeatEnergy(baseSamples, updatedPlan.totalDuration, sampleRate, 2, 30);
    }
    trackBpm = Number.isFinite(updatedPlan?.meta?.bpm) ? updatedPlan.meta.bpm : 120;
  } else {
    const track = synthesizeTrack({
      duration: updatedPlan.totalDuration, style: bgmStyle, bpm: updatedPlan?.meta?.bpm,
      musicKey, cuts: updatedPlan.cuts, sfxEvents, hushWindows, sampleRate,
    });
    baseSamples = track.samples;
    beatEnergy = track.beatEnergy;
    trackBpm = track.bpm;
  }

  let finalSamples = baseSamples;
  if (clipsBySceneId.size > 0) {
    if (extBgmSamples && cachedSfxTrack) {
      // Duck external BGM strictly by -10 dB while preserving hush digital silence & crisp SFX
      const duckedExtWithVo = mixVoiceoversWithDucking(extBgmSamples, updatedPlan.scenes, clipsBySceneId, sampleRate, { hushWindows });
      const len = Math.max(duckedExtWithVo.length, cachedSfxTrack.samples.length);
      finalSamples = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const v = (duckedExtWithVo[i] || 0) + (cachedSfxTrack.samples[i] || 0);
        finalSamples[i] = v === 0 ? 0 : Math.tanh(v * 1.04) * 0.96;
      }
    } else {
      finalSamples = mixVoiceoversWithDucking(baseSamples, updatedPlan.scenes, clipsBySceneId, sampleRate);
    }
    if (!bgmFileRel && bgmStyle === 'none') {
      const voEnergy = computeBeatEnergy(finalSamples, updatedPlan.totalDuration, sampleRate, 2, 30);
      beatEnergy = voEnergy.map((v, idx) => Math.max(v, beatEnergy[idx] || 0));
    }
  }

  const wavPath = path.join(workDir, 'audio.wav');
  writeWav(wavPath, finalSamples, 2, sampleRate);

  let sfxOnlyWavPath = null;
  if (exportSfxOnly) {
    const sfxTrack = cachedSfxTrack || synthesizeTrack({
      duration: updatedPlan.totalDuration, style: 'none', bpm: updatedPlan?.meta?.bpm,
      musicKey, cuts: [], sfxEvents, sampleRate,
    });
    const sfxOnlySamples = clipsBySceneId.size > 0
      ? mixVoiceoversWithDucking(sfxTrack.samples, updatedPlan.scenes, clipsBySceneId, sampleRate)
      : sfxTrack.samples;
    sfxOnlyWavPath = path.join(workDir, 'sfx-only.wav');
    writeWav(sfxOnlyWavPath, sfxOnlySamples, 2, sampleRate);
  }

  return { plan: updatedPlan, wavPath, sfxOnlyWavPath, beatEnergy, bpm: trackBpm, voSummary };
}
