import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { BGM_STYLES, computeBeatEnergy, readWav, synthesizeTrack, writeWav } from './synth.mjs';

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

const SFX_GAIN_MAP = { click: 0.62, alarm: 0.52, glitch: 0.52, whoosh: 0.56 };
const defaultSfxGain = (type) => SFX_GAIN_MAP[String(type || '').toLowerCase()] ?? 0.72;
const TRANSITION_SFX = { glitch: [0, 'glitch', 0.48], 'flash-drop': [0, 'drop', 0.52], 'pop-zoom': [0, 'pop', 0.46], 'wipe-slide': [-0.14, 'whoosh', 0.42] };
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
        const rel = [item.time, item.at, item.offset].find(Number.isFinite) ?? 0.1;
        sceneEvents.push({
          time: item.absolute ? Math.max(0, rel) : sceneStart + Math.max(0, rel),
          type: item.type.trim(),
          gain: Number.isFinite(item.gain) ? item.gain : defaultSfxGain(item.type),
        });
      }
    }

    const n = stringItems.length;
    const span = n > 1 ? Math.max(0.25, Math.min(sceneDur - 0.35, sceneDur * 0.74)) : 0;
    stringItems.forEach((type, k) => {
      const offset = n === 1 ? Math.min(0.12, sceneDur * 0.15) : 0.08 + (k / n) * span;
      sceneEvents.push({ time: sceneStart + offset, type, gain: defaultSfxGain(type) });
    });

    if (!hasTimedObject && sc.autoSfx !== false && (bgmStyle !== 'none' || rawList.length > 0)) {
      addAutoSceneSfx(sceneEvents, sc, sceneStart, sceneDur);
    }
    events.push(...sceneEvents);
  }
  return events.sort((a, b) => a.time - b.time);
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

function smoothstep(x) {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}

function mixVoiceoversWithDucking(bgmStereo, scenes, clipsBySceneId, sampleRate) {
  const totalFrames = Math.floor(bgmStereo.length / 2);
  const out = new Float32Array(bgmStereo.length);
  const duck = new Float32Array(totalFrames).fill(1.0);
  const duckFloor = 0.30;
  const attackFrames = Math.floor(0.16 * sampleRate);
  const releaseFrames = Math.floor(0.26 * sampleRate);
  const prepared = [];

  for (const sc of scenes) {
    const clip = clipsBySceneId.get(sc.id);
    if (!clip) continue;
    const mono = normalizeMonoClip(clip.samples, clip.channels, clip.sampleRate, sampleRate);
    const startFrame = Math.floor(Math.max(0, (Number(sc.start) || 0) + 0.15) * sampleRate);
    if (mono.length === 0 || startFrame >= totalFrames) continue;

    prepared.push({ startFrame, mono });
    const endFrame = Math.min(totalFrames, startFrame + mono.length);
    const envStart = Math.max(0, startFrame - attackFrames);
    const envEnd = Math.min(totalFrames, endFrame + releaseFrames);
    for (let f = envStart; f < envEnd; f++) {
      let g = duckFloor;
      if (f < startFrame) g = 1.0 - (1.0 - duckFloor) * smoothstep((f - envStart) / Math.max(1, attackFrames));
      else if (f > endFrame) g = duckFloor + (1.0 - duckFloor) * smoothstep((f - endFrame) / Math.max(1, releaseFrames));
      if (g < duck[f]) duck[f] = g;
    }
  }

  for (let f = 0; f < totalFrames; f++) {
    out[f * 2] = bgmStereo[f * 2] * duck[f];
    out[f * 2 + 1] = bgmStereo[f * 2 + 1] * duck[f];
  }
  for (const { startFrame, mono } of prepared) {
    const len = Math.min(mono.length, totalFrames - startFrame);
    for (let i = 0; i < len; i++) {
      const v = mono[i] * 0.94;
      out[(startFrame + i) * 2] += v;
      out[(startFrame + i) * 2 + 1] += v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i] === 0 ? 0 : Math.tanh(out[i] * 1.05) * 0.96;
  return out;
}

/**
 * Prepare complete audio bundle: optional Edge TTS voiceovers + timeline reflow +
 * procedural BGM & SFX + smooth BGM ducking + final stereo WAV output.
 */
export async function prepareAudioBundle(plan, { outDir, enableVo = true, reflowTimeline, sampleRate = 44100 } = {}) {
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
  const track = synthesizeTrack({
    duration: updatedPlan.totalDuration, style: bgmStyle, bpm: updatedPlan?.meta?.bpm,
    cuts: updatedPlan.cuts, sfxEvents: collectSfxEvents(updatedPlan), sampleRate,
  });

  let finalSamples = track.samples;
  let beatEnergy = track.beatEnergy;
  if (clipsBySceneId.size > 0) {
    finalSamples = mixVoiceoversWithDucking(track.samples, updatedPlan.scenes, clipsBySceneId, sampleRate);
    if (bgmStyle === 'none') beatEnergy = computeBeatEnergy(finalSamples, updatedPlan.totalDuration, sampleRate, 2, 30);
  }

  const wavPath = path.join(workDir, 'audio.wav');
  writeWav(wavPath, finalSamples, 2, sampleRate);
  return { plan: updatedPlan, wavPath, beatEnergy, bpm: track.bpm, voSummary };
}
