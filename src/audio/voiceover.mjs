import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import {
  BGM_STYLES,
  computeBeatEnergy,
  readWav,
  synthesizeTrack,
  writeWav,
} from './synth.mjs';

const execFileAsync = promisify(execFile);

function findInPath(cmd) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  const dirs = pathEnv
    .split(path.delimiter)
    .map((d) => d.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);

  const isWin = process.platform === 'win32';
  const hasExt = isWin && path.extname(cmd) !== '';
  const exts = isWin
    ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM')
        .split(';')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    : [''];

  for (const dir of dirs) {
    const names = hasExt ? [cmd] : isWin ? exts.map((ext) => `${cmd}${ext}`) : [cmd];
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return full;
        }
      } catch {
        // Ignore inaccessible PATH entries
      }
    }
  }
  return null;
}

function resolveExecutable(cmd, envKey, fallbackCandidates = []) {
  if (envKey && process.env[envKey]) {
    try {
      if (fs.existsSync(process.env[envKey]) && fs.statSync(process.env[envKey]).isFile()) {
        return process.env[envKey];
      }
    } catch {
      // Ignore invalid env path
    }
  }

  // Native Unicode-safe PATH lookup (avoids Windows where.exe OEM codepage issues on non-ASCII paths)
  const fromPath = findInPath(cmd);
  if (fromPath) return fromPath;

  for (const candidate of fallbackCandidates) {
    if (!candidate) continue;
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible fallback
    }
  }

  // Final POSIX fallback via `which`
  if (process.platform !== 'win32') {
    try {
      const res = spawnSync('which', [cmd], { encoding: 'utf8', timeout: 3000 });
      if (res.status === 0 && res.stdout) {
        const line = res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
        if (line && fs.existsSync(line)) return line;
      }
    } catch {
      // Ignore lookup failure
    }
  }

  return null;
}

function getPythonScriptsCandidates(exeName) {
  const candidates = [];
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA;
    const localAppData = process.env.LOCALAPPDATA;
    const userProfile = process.env.USERPROFILE;
    const bases = [
      appData ? path.join(appData, 'Python') : null,
      localAppData ? path.join(localAppData, 'Programs', 'Python') : null,
    ].filter(Boolean);

    for (const base of bases) {
      try {
        if (fs.existsSync(base)) {
          for (const entry of fs.readdirSync(base)) {
            if (/^Python\d+/i.test(entry)) {
              candidates.push(path.join(base, entry, 'Scripts', exeName));
            }
          }
        }
      } catch {
        // Ignore inaccessible dirs
      }
    }
    if (userProfile) {
      candidates.push(path.join(userProfile, '.local', 'bin', exeName));
    }
  } else {
    const home = os.homedir();
    candidates.push(
      path.join(home, '.local', 'bin', exeName),
      `/opt/homebrew/bin/${exeName}`,
      `/usr/local/bin/${exeName}`,
      `/usr/bin/${exeName}`,
    );
  }
  return candidates;
}

/**
 * Detect available system audio CLI tools (`ffmpeg` and `edge-tts`).
 * Returns `{ ffmpeg: string|null, edgeTts: string|null }`.
 */
export function checkAudioTools() {
  const isWin = process.platform === 'win32';
  const ffmpegFallbacks = isWin
    ? [
        'C:\\ffmpeg\\bin\\ffmpeg.exe',
        process.env.LOCALAPPDATA
          ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe')
          : null,
        process.env.ProgramData
          ? path.join(process.env.ProgramData, 'chocolatey', 'bin', 'ffmpeg.exe')
          : null,
      ]
    : ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];

  const edgeTtsFallbacks = getPythonScriptsCandidates(isWin ? 'edge-tts.exe' : 'edge-tts');

  const ffmpeg = resolveExecutable('ffmpeg', 'FFMPEG_PATH', ffmpegFallbacks);
  const edgeTts = resolveExecutable('edge-tts', 'EDGE_TTS_PATH', edgeTtsFallbacks);
  return { ffmpeg, edgeTts };
}

async function runTool(bin, args, timeoutMs = 45000) {
  const isWinBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin);
  if (isWinBatch) {
    return execFileAsync('cmd.exe', ['/d', '/s', '/c', bin, ...args], {
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
    });
  }
  return execFileAsync(bin, args, {
    windowsHide: true,
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
  });
}

function sanitizeId(id, idx) {
  const raw = String(id ?? `scene-${idx}`);
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || `scene_${idx}`;
}

async function synthesizeSceneVoiceover({
  scene,
  idx,
  voDir,
  voice,
  rate,
  tools,
  sampleRate,
}) {
  const text = String(scene.voiceover || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;

  const sceneId = scene.id ?? `scene-${idx}`;
  const slug = sanitizeId(sceneId, idx);
  const mp3Path = path.join(voDir, `vo-${String(idx).padStart(2, '0')}-${slug}.mp3`);
  const wavPath = path.join(voDir, `vo-${String(idx).padStart(2, '0')}-${slug}.wav`);

  const edgeArgs = [
    '--voice',
    voice,
    `--rate=${rate}`,
    '--text',
    text,
    '--write-media',
    mp3Path,
  ];

  await runTool(tools.edgeTts, edgeArgs, 35000);

  if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size === 0) {
    throw new Error(`edge-tts produced empty output for scene "${sceneId}"`);
  }

  // High-pass (85Hz) -> trim leading/trailing silence -> gentle broadcast compressor -> 44.1kHz mono PCM WAV
  const polishFilter =
    'highpass=f=85,acompressor=threshold=-18dB:ratio=2.4:attack=8:release=110:makeup=1.5';
  const silenceFilter =
    'highpass=f=85,' +
    'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,' +
    'areverse,' +
    'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,' +
    'areverse,' +
    'acompressor=threshold=-18dB:ratio=2.4:attack=8:release=110:makeup=1.5';

  await runTool(
    tools.ffmpeg,
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      mp3Path,
      '-af',
      silenceFilter,
      '-ar',
      String(sampleRate),
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      wavPath,
    ],
    30000,
  );

  let decoded = fs.existsSync(wavPath) ? readWav(wavPath) : null;

  // Guard against overly aggressive silence trim on very short/quiet lines
  if (!decoded || decoded.duration < 0.08) {
    await runTool(
      tools.ffmpeg,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        mp3Path,
        '-af',
        polishFilter,
        '-ar',
        String(sampleRate),
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        wavPath,
      ],
      30000,
    );
    decoded = readWav(wavPath);
  }

  return {
    sceneId,
    idx,
    wavPath,
    mp3Path,
    duration: decoded.duration,
    samples: decoded.samples,
    channels: decoded.channels,
    sampleRate: decoded.sampleRate,
  };
}

function fallbackReflowTimeline(plan, voDurationMap) {
  const scenes = (plan?.scenes || []).map((s) => ({ ...s }));
  let cursor = 0;
  const cuts = [];

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const voDur = voDurationMap[sc.id];
    let dur = Number(sc.duration) > 0 ? Number(sc.duration) : 3;
    if (Number.isFinite(voDur) && voDur + 0.45 > dur) {
      dur = Math.ceil((voDur + 0.45) * 4) / 4;
    }
    if (i > 0) cuts.push(cursor);
    sc.duration = dur;
    sc.start = cursor;
    sc.end = cursor + dur;
    cursor = sc.end;
  }

  return {
    ...plan,
    scenes,
    totalDuration: cursor,
    cuts,
  };
}

function ensureSceneTimings(plan) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  let cursor = 0;
  const cuts = [];
  const timedScenes = scenes.map((sc, idx) => {
    const dur = Number.isFinite(sc.duration) && sc.duration > 0 ? sc.duration : 3;
    const start = Number.isFinite(sc.start) ? sc.start : cursor;
    const end = Number.isFinite(sc.end) && sc.end > start ? sc.end : start + dur;
    if (idx > 0) cuts.push(start);
    cursor = Math.max(cursor, end);
    return {
      ...sc,
      id: sc.id ?? `scene-${idx}`,
      duration: end - start,
      start,
      end,
    };
  });

  const totalDuration =
    Number.isFinite(plan?.totalDuration) && plan.totalDuration > 0
      ? plan.totalDuration
      : Math.max(0.5, cursor);

  const finalCuts = Array.isArray(plan?.cuts) && plan.cuts.length > 0 ? plan.cuts : cuts;

  return {
    ...plan,
    scenes: timedScenes,
    totalDuration,
    cuts: finalCuts,
  };
}

function defaultSfxGain(type) {
  const k = String(type || '').toLowerCase();
  if (k === 'click') return 0.62;
  if (k === 'alarm' || k === 'glitch') return 0.52;
  if (k === 'whoosh') return 0.56;
  return 0.72;
}

function addAutoSceneSfx(sceneEvents, sc, sceneStart, sceneDur) {
  const type = String(sc?.type || '').toLowerCase();
  if (!type || sceneDur < 0.8) return;

  const pushUnique = (offset, sfxType, gain) => {
    if (offset < 0 || offset > sceneDur - 0.12) return;
    const absTime = sceneStart + offset;
    const duplicate = sceneEvents.some(
      (ev) => String(ev.type || '').toLowerCase() === sfxType && Math.abs(ev.time - absTime) < 0.26,
    );
    if (!duplicate) {
      sceneEvents.push({ time: absTime, type: sfxType, gain });
    }
  };

  if (type === 'terminal-pop') {
    const cmdLen = typeof sc?.props?.command === 'string' ? sc.props.command.length : 18;
    const clicks = Math.max(4, Math.min(6, Math.round(cmdLen / 5)));
    const typingWindow = Math.min(1.1, Math.max(0.45, sceneDur * 0.36));
    const startOff = Math.min(0.32, sceneDur * 0.12);
    for (let k = 0; k < clicks; k++) {
      const off = startOff + (k / Math.max(1, clicks - 1)) * typingWindow;
      // Allow crisp rapid typing clicks without collapsing them via 0.26s dedup
      const absTime = sceneStart + off;
      const explicitOverlap = sceneEvents.some(
        (ev) => String(ev.type || '').toLowerCase() === 'click' && Math.abs(ev.time - absTime) < 0.09,
      );
      if (!explicitOverlap && off < sceneDur - 0.25) {
        sceneEvents.push({ time: absTime, type: 'click', gain: 0.22 + (k % 2) * 0.04 });
      }
    }
    pushUnique(Math.min(sceneDur * 0.74, sceneDur - 0.38), 'sparkle', 0.26);
  } else if (type === 'code-diff') {
    pushUnique(sceneDur * 0.46, 'whoosh', 0.22);
    pushUnique(Math.min(sceneDur * 0.78, sceneDur - 0.35), 'sparkle', 0.26);
  } else if (type === 'timeline-steps') {
    const stepCount = Math.max(2, Math.min(4, Array.isArray(sc?.props?.steps) ? sc.props.steps.length : 3));
    const span = Math.min(sceneDur * 0.56, Math.max(0.6, sceneDur - 0.9));
    for (let k = 0; k < stepCount; k++) {
      const off = 0.32 + (k / Math.max(1, stepCount - 1)) * span;
      pushUnique(off, 'pop', 0.19);
    }
    pushUnique(Math.min(sceneDur * 0.80, sceneDur - 0.35), 'sparkle', 0.26);
  } else if (type === 'cta-finale') {
    pushUnique(Math.min(sceneDur * 0.62, sceneDur - 0.42), 'sparkle', 0.28);
  } else if (type === 'bento-cards') {
    const cardCount = Math.max(2, Math.min(4, Array.isArray(sc?.props?.cards) ? sc.props.cards.length : 3));
    const span = Math.min(1.5, Math.max(0.5, sceneDur * 0.48));
    for (let k = 0; k < cardCount; k++) {
      const off = 0.28 + (k / Math.max(1, cardCount - 1)) * span;
      pushUnique(off, 'pop', 0.19);
    }
    pushUnique(Math.min(sceneDur * 0.74, sceneDur - 0.36), 'sparkle', 0.22);
  } else if (type === 'chat-clash') {
    const bubbles = Math.max(2, Math.min(3, Array.isArray(sc?.props?.messages) ? sc.props.messages.length : 3));
    const span = Math.min(1.4, Math.max(0.45, sceneDur * 0.5));
    for (let k = 0; k < bubbles; k++) {
      const off = 0.24 + (k / Math.max(1, bubbles - 1)) * span;
      pushUnique(off, 'pop', 0.20);
    }
  } else if (type === 'before-after') {
    pushUnique(sceneDur * 0.48, 'whoosh', 0.22);
    pushUnique(Math.min(sceneDur * 0.72, sceneDur - 0.35), 'sparkle', 0.22);
  } else if (type === 'counter-surge') {
    pushUnique(Math.min(sceneDur * 0.72, sceneDur - 0.35), 'ding', 0.22);
  }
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

    // Transition accent at scene cut
    if (i > 0) {
      const tr = String(sc.transition || 'none').toLowerCase();
      if (tr === 'glitch') {
        sceneEvents.push({ time: sceneStart, type: 'glitch', gain: 0.48 });
      } else if (tr === 'flash-drop') {
        sceneEvents.push({ time: sceneStart, type: 'drop', gain: 0.52 });
      } else if (tr === 'pop-zoom') {
        sceneEvents.push({ time: sceneStart, type: 'pop', gain: 0.46 });
      } else if (tr === 'wipe-slide') {
        sceneEvents.push({ time: Math.max(0, sceneStart - 0.14), type: 'whoosh', gain: 0.42 });
      }
    }

    // Scene SFX list (strings and/or timed objects: { time, type, gain? })
    const rawList = Array.isArray(sc.sfx)
      ? sc.sfx
      : typeof sc.sfx === 'string' && sc.sfx.trim()
        ? [sc.sfx.trim()]
        : [];

    const stringItems = [];
    let hasTimedObject = false;
    for (const item of rawList) {
      if (typeof item === 'string' && item.trim()) {
        stringItems.push(item.trim());
      } else if (item && typeof item === 'object' && typeof item.type === 'string' && item.type.trim()) {
        hasTimedObject = true;
        const relTime = Number.isFinite(item.time)
          ? item.time
          : Number.isFinite(item.at)
            ? item.at
            : Number.isFinite(item.offset)
              ? item.offset
              : 0.1;
        const absTime = item.absolute ? Math.max(0, relTime) : sceneStart + Math.max(0, relTime);
        sceneEvents.push({
          time: absTime,
          type: item.type.trim(),
          gain: Number.isFinite(item.gain) ? item.gain : defaultSfxGain(item.type),
        });
      }
    }

    const n = stringItems.length;
    if (n === 1) {
      const type = stringItems[0];
      sceneEvents.push({
        time: sceneStart + Math.min(0.12, sceneDur * 0.15),
        type,
        gain: defaultSfxGain(type),
      });
    } else if (n > 1) {
      const activeSpan = Math.max(0.25, Math.min(sceneDur - 0.35, sceneDur * 0.74));
      for (let k = 0; k < n; k++) {
        const type = stringItems[k];
        const offset = 0.08 + (k / n) * activeSpan;
        sceneEvents.push({
          time: sceneStart + offset,
          type,
          gain: defaultSfxGain(type),
        });
      }
    }

    // Smart scene-aware auto-SFX enrichment when no explicit timed accents are defined
    const allowAutoSfx = sc.autoSfx !== false && (bgmStyle !== 'none' || rawList.length > 0);
    if (!hasTimedObject && allowAutoSfx) {
      addAutoSceneSfx(sceneEvents, sc, sceneStart, sceneDur);
    }

    for (const ev of sceneEvents) {
      events.push(ev);
    }
  }

  return events.sort((a, b) => a.time - b.time);
}

function normalizeMonoClip(samples, channels, srcRate, dstRate) {
  const srcFrames = Math.floor(samples.length / Math.max(1, channels));
  if (srcFrames === 0) return new Float32Array(0);

  // Extract mono
  let mono;
  if (channels === 1) {
    mono = Float32Array.from(samples);
  } else {
    mono = new Float32Array(srcFrames);
    for (let i = 0; i < srcFrames; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) sum += samples[i * channels + c];
      mono[i] = sum / channels;
    }
  }

  // Linear resample if rates differ
  if (srcRate > 0 && srcRate !== dstRate) {
    const ratio = srcRate / dstRate;
    const dstFrames = Math.max(1, Math.round(srcFrames / ratio));
    const resampled = new Float32Array(dstFrames);
    for (let i = 0; i < dstFrames; i++) {
      const srcPos = i * ratio;
      const i0 = Math.floor(srcPos);
      const i1 = Math.min(srcFrames - 1, i0 + 1);
      const frac = srcPos - i0;
      resampled[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
    }
    mono = resampled;
  }

  // Gentle peak normalization so voiceover sits crisp and upfront
  let peak = 0;
  for (let i = 0; i < mono.length; i++) {
    const a = Math.abs(mono[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-4) {
    const scale = Math.min(2.4, 0.88 / peak);
    for (let i = 0; i < mono.length; i++) {
      mono[i] *= scale;
    }
  }

  // Micro fade-in/out (4ms) to eliminate click boundaries
  const fadeSamples = Math.min(mono.length >> 2, Math.floor(0.004 * dstRate));
  for (let i = 0; i < fadeSamples; i++) {
    const g = i / fadeSamples;
    mono[i] *= g;
    mono[mono.length - 1 - i] *= g;
  }

  return mono;
}

function smoothstep(x) {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}

function mixVoiceoversWithDucking(bgmStereo, scenes, clipsBySceneId, sampleRate) {
  const totalFrames = Math.floor(bgmStereo.length / 2);
  const out = new Float32Array(bgmStereo.length);
  const duck = new Float32Array(totalFrames);
  duck.fill(1.0);

  const duckFloor = 0.30;
  const attackSec = 0.16;
  const releaseSec = 0.26;
  const preparedClips = [];

  for (const sc of scenes) {
    const clip = clipsBySceneId.get(sc.id);
    if (!clip) continue;
    const mono = normalizeMonoClip(clip.samples, clip.channels, clip.sampleRate, sampleRate);
    if (mono.length === 0) continue;

    const startSec = Math.max(0, (Number(sc.start) || 0) + 0.15);
    const startFrame = Math.floor(startSec * sampleRate);
    const endFrame = Math.min(totalFrames, startFrame + mono.length);
    if (startFrame >= totalFrames) continue;

    preparedClips.push({ startFrame, mono });

    const attackFrames = Math.floor(attackSec * sampleRate);
    const releaseFrames = Math.floor(releaseSec * sampleRate);
    const envStart = Math.max(0, startFrame - attackFrames);
    const envEnd = Math.min(totalFrames, endFrame + releaseFrames);

    for (let f = envStart; f < envEnd; f++) {
      let g = duckFloor;
      if (f < startFrame) {
        const u = (f - envStart) / Math.max(1, attackFrames);
        g = 1.0 - (1.0 - duckFloor) * smoothstep(u);
      } else if (f > endFrame) {
        const u = (f - endFrame) / Math.max(1, releaseFrames);
        g = duckFloor + (1.0 - duckFloor) * smoothstep(u);
      }
      if (g < duck[f]) duck[f] = g;
    }
  }

  // Copy ducked BGM+SFX
  for (let f = 0; f < totalFrames; f++) {
    const g = duck[f];
    const p = f * 2;
    out[p] = bgmStereo[p] * g;
    out[p + 1] = bgmStereo[p + 1] * g;
  }

  // Overlay centered voiceover clips
  for (const { startFrame, mono } of preparedClips) {
    const len = Math.min(mono.length, totalFrames - startFrame);
    for (let i = 0; i < len; i++) {
      const v = mono[i] * 0.94;
      const p = (startFrame + i) * 2;
      out[p] += v;
      out[p + 1] += v;
    }
  }

  // Soft limiter via Math.tanh so speech + beats stay loud and clip-free
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    out[i] = x === 0 ? 0 : Math.tanh(x * 1.05) * 0.96;
  }

  return out;
}

/**
 * Prepare complete audio bundle: optional Edge TTS voiceovers + timeline reflow +
 * procedural BGM & SFX + smooth BGM ducking + final stereo WAV output.
 */
export async function prepareAudioBundle(
  plan,
  { outDir, enableVo = true, reflowTimeline, sampleRate = 44100 } = {},
) {
  const workDir = outDir || fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-audio-'));
  fs.mkdirSync(workDir, { recursive: true });

  const tools = checkAudioTools();
  const defaultVoice = plan?.meta?.voice || 'zh-CN-YunxiNeural';
  const defaultRate = plan?.meta?.voiceRate || '+16%';
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];

  const voSummary = {
    enabled: Boolean(enableVo),
    available: Boolean(tools.edgeTts && tools.ffmpeg),
    generated: 0,
    failed: 0,
    skipped: 0,
    voice: defaultVoice,
    rate: defaultRate,
    clips: [],
    errors: [],
  };

  const voDurationMap = {};
  const clipsBySceneId = new Map();

  if (enableVo && tools.edgeTts && tools.ffmpeg) {
    const voDir = path.join(workDir, 'vo');
    fs.mkdirSync(voDir, { recursive: true });

    const jobs = [];
    for (let idx = 0; idx < scenes.length; idx++) {
      const sc = scenes[idx];
      const text = typeof sc?.voiceover === 'string' ? sc.voiceover.trim() : '';
      if (!text) {
        voSummary.skipped++;
        continue;
      }
      jobs.push({ sc, idx });
    }

    // Run up to 3 TTS jobs concurrently for speed without hammering endpoint
    const concurrency = 3;
    let cursor = 0;
    const results = new Array(jobs.length);

    async function worker() {
      while (cursor < jobs.length) {
        const jobIdx = cursor++;
        const { sc, idx } = jobs[jobIdx];
        const sceneId = sc.id ?? `scene-${idx}`;
        const voice = sc.voice || defaultVoice;
        const rate = sc.voiceRate || defaultRate;
        try {
          const clip = await synthesizeSceneVoiceover({
            scene: { ...sc, id: sceneId },
            idx,
            voDir,
            voice,
            rate,
            tools,
            sampleRate,
          });
          results[jobIdx] = { ok: true, clip };
        } catch (err) {
          results[jobIdx] = {
            ok: false,
            sceneId,
            message: err instanceof Error ? err.message : String(err),
          };
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, Math.max(1, jobs.length)) }, () => worker()),
    );

    for (const res of results) {
      if (!res) continue;
      if (res.ok && res.clip) {
        voDurationMap[res.clip.sceneId] = res.clip.duration;
        clipsBySceneId.set(res.clip.sceneId, res.clip);
        voSummary.generated++;
        voSummary.clips.push({
          sceneId: res.clip.sceneId,
          duration: Math.round(res.clip.duration * 1000) / 1000,
          wavPath: res.clip.wavPath,
        });
      } else {
        voSummary.failed++;
        voSummary.errors.push({
          sceneId: res.sceneId,
          message: res.message,
        });
      }
    }
  } else {
    for (const sc of scenes) {
      if (typeof sc?.voiceover === 'string' && sc.voiceover.trim()) {
        voSummary.skipped++;
      }
    }
  }

  // Reflow timeline if voiceovers were generated
  let updatedPlan = plan;
  if (Object.keys(voDurationMap).length > 0) {
    if (typeof reflowTimeline === 'function') {
      updatedPlan = reflowTimeline(plan, voDurationMap) || plan;
    } else {
      updatedPlan = fallbackReflowTimeline(plan, voDurationMap);
    }
  }
  updatedPlan = ensureSceneTimings(updatedPlan);

  const bgmStyle = BGM_STYLES.includes(updatedPlan?.meta?.bgm)
    ? updatedPlan.meta.bgm
    : 'pop-128';
  const sfxEvents = collectSfxEvents(updatedPlan);

  const track = synthesizeTrack({
    duration: updatedPlan.totalDuration,
    style: bgmStyle,
    cuts: updatedPlan.cuts,
    sfxEvents,
    sampleRate,
  });

  let finalSamples = track.samples;
  let beatEnergy = track.beatEnergy;

  if (clipsBySceneId.size > 0) {
    finalSamples = mixVoiceoversWithDucking(
      track.samples,
      updatedPlan.scenes,
      clipsBySceneId,
      sampleRate,
    );
    if (bgmStyle === 'none') {
      beatEnergy = computeBeatEnergy(finalSamples, updatedPlan.totalDuration, sampleRate, 2, 30);
    }
  }

  const wavPath = path.join(workDir, 'audio.wav');
  writeWav(wavPath, finalSamples, 2, sampleRate);

  return {
    plan: updatedPlan,
    wavPath,
    beatEnergy,
    bpm: track.bpm,
    voSummary,
  };
}
