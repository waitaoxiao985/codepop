import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { resolveAssetPath } from './utils.mjs';

export const RENDER_ENGINES = Object.freeze(['auto', 'cdp', 'webcodecs']);
export const WEBCODECS_BUILTIN_SCENES = Object.freeze(['hook-burst', 'montage']);

const BITRATE_MULT = Object.freeze({
  draft: 0.45,
  standard: 1.0,
  delivery: 1.75,
});

const QUALITY_AUDIO_BITRATE = Object.freeze({
  draft: '128k',
  standard: '192k',
  delivery: '256k',
});

export function resolveWebCodecsAudioBitrate(qualityPreset = 'standard', audioBitrate = null) {
  if (typeof audioBitrate === 'string' && audioBitrate.trim()) return audioBitrate.trim();
  const key = typeof qualityPreset === 'string' ? qualityPreset.trim().toLowerCase() : 'standard';
  return QUALITY_AUDIO_BITRATE[key] || QUALITY_AUDIO_BITRATE.standard;
}

/**
 * Pick an H.264 AVC codec string whose level fits the target frame macroblocks.
 * Level 4.0 (0x28) caps at 8,192 macroblocks/frame (1920x1080 = 8,160 fits; 1350x2400 = 12,750 fails!).
 * Level 5.1 (0x33) supports up to 36,864 macroblocks/frame (covers 1350x2400 and 4K cleanly).
 */
export function pickAvcCodec(width, height) {
  const w = Math.max(16, Math.round(Number(width) || 1080));
  const h = Math.max(16, Math.round(Number(height) || 1920));
  const macroblocks = Math.ceil(w / 16) * Math.ceil(h / 16);
  if (macroblocks <= 8192) return 'avc1.640028';
  if (macroblocks <= 36864) return 'avc1.640033';
  return 'avc1.640034';
}

export function resolveWebCodecsBitrate({ width = 1080, height = 1920, fps = 30, qualityPreset = 'standard' } = {}) {
  const pixels = Math.max(1, Number(width) * Number(height));
  const refPixels = 1080 * 1920;
  const refFps = 30;
  const baseBps = 10_000_000;
  const mult = BITRATE_MULT[qualityPreset] ?? 1.0;
  const fpsFactor = Math.pow(Math.max(10, Number(fps) || 30) / refFps, 0.72);
  const raw = baseBps * (pixels / refPixels) * fpsFactor * mult;
  return Math.round(Math.min(45_000_000, Math.max(2_000_000, raw)));
}

function moduleExportsDomRender(filePath) {
  try {
    const src = fs.readFileSync(filePath, 'utf8');
    if (/\bexport\s+(?:async\s+)?function\s+render\b/.test(src)) return true;
    if (/\bexport\s+(?:const|let|var)\s+render\b/.test(src)) return true;
    if (/\bexport\s+default\s+(?:async\s+)?function\b/.test(src)) return true;
    if (/\bexport\s*\{[^}]*\brender\b[^}]*\}/.test(src)) return true;
    return false;
  } catch {
    return true;
  }
}

export function inspectWebCodecsEligibility(plan) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  if (scenes.length === 0) {
    return { eligible: false, unsupportedScenes: [], reasons: ['Storyboard has no scenes'] };
  }
  const baseDir = plan?.baseDir || process.cwd();
  const unsupportedScenes = [];
  const reasons = [];

  for (const scene of scenes) {
    const id = scene?.id || scene?.type || 'unknown';
    const type = scene?.type;
    if (WEBCODECS_BUILTIN_SCENES.includes(type)) continue;
    if (type === 'custom') {
      const props = scene?.props || {};
      if (typeof props.html === 'string' && props.html.trim()) {
        unsupportedScenes.push(id);
        reasons.push(`${id} (custom uses DOM props.html)`);
        continue;
      }
      if (typeof props.module === 'string' && props.module.trim()) {
        const absMod = resolveAssetPath(baseDir, props.module.trim());
        if (!absMod) {
          unsupportedScenes.push(id);
          reasons.push(`${id} (custom module not found: ${props.module})`);
          continue;
        }
        if (moduleExportsDomRender(absMod)) {
          unsupportedScenes.push(id);
          reasons.push(`${id} (custom module ${props.module} exports DOM render())`);
          continue;
        }
      }
      continue;
    }
    unsupportedScenes.push(id);
    reasons.push(`${id} (scene type "${type}" uses DOM renderer)`);
  }

  return {
    eligible: unsupportedScenes.length === 0,
    unsupportedScenes,
    reasons,
  };
}

export function resolveRenderEngine(requested = 'auto', plan = null) {
  const mode = typeof requested === 'string' ? requested.trim().toLowerCase() : 'auto';
  if (!RENDER_ENGINES.includes(mode)) {
    throw new Error(`Invalid render engine "${requested}". Expected one of: ${RENDER_ENGINES.join(', ')}`);
  }
  const eligibility = plan ? inspectWebCodecsEligibility(plan) : { eligible: false, unsupportedScenes: [], reasons: [] };
  if (mode === 'cdp') {
    return { engine: 'cdp', requested: mode, eligibility, reason: 'explicitly requested cdp' };
  }
  if (mode === 'webcodecs') {
    if (!eligibility.eligible) {
      throw new Error(
        `WebCodecs engine cannot render this storyboard yet:\n- ${eligibility.reasons.join('\n- ')}\nUse --engine cdp or --engine auto.`,
      );
    }
    return { engine: 'webcodecs', requested: mode, eligibility, reason: 'explicitly requested webcodecs' };
  }
  return eligibility.eligible
    ? { engine: 'webcodecs', requested: mode, eligibility, reason: 'all scenes eligible for WebCodecs Canvas pipeline' }
    : { engine: 'cdp', requested: mode, eligibility, reason: `fallback to cdp (${eligibility.reasons[0] || 'DOM scenes present'})` };
}

export function buildMuxAnnexBArgs({
  h264Path,
  wavPath = null,
  absOutPath,
  fps = 30,
  totalDuration = null,
  qualityPreset = 'standard',
  audioBitrate = null,
  audioFilter = null,
} = {}) {
  const hasAudio = Boolean(wavPath);
  const resolvedAudioBitrate = resolveWebCodecsAudioBitrate(qualityPreset, audioBitrate);
  const resolvedFilter = typeof audioFilter === 'string' && audioFilter.trim() ? audioFilter.trim() : null;
  const durArgs = Number.isFinite(totalDuration) && totalDuration > 0 ? ['-t', String(totalDuration)] : ['-shortest'];
  return [
    '-y', '-loglevel', 'error',
    '-fflags', '+genpts',
    '-r', String(fps),
    '-f', 'h264',
    '-i', h264Path,
    ...(hasAudio ? ['-i', wavPath] : []),
    '-map', '0:v:0',
    ...(hasAudio ? ['-map', '1:a:0'] : []),
    '-c:v', 'copy',
    ...(hasAudio ? ['-c:a', 'aac', '-b:a', resolvedAudioBitrate, '-ar', '48000', ...(resolvedFilter ? ['-af', resolvedFilter] : []), ...durArgs] : []),
    '-movflags', '+faststart',
    absOutPath,
  ];
}

export function muxAnnexBToMp4({
  ffmpegBin = 'ffmpeg',
  h264Path,
  wavPath = null,
  absOutPath,
  fps = 30,
  totalDuration = null,
  qualityPreset = 'standard',
  audioBitrate = null,
  audioFilter = null,
} = {}) {
  const effectiveWav = wavPath && fs.existsSync(wavPath) ? wavPath : null;
  const args = buildMuxAnnexBArgs({
    h264Path,
    wavPath: effectiveWav,
    absOutPath,
    fps,
    totalDuration,
    qualityPreset,
    audioBitrate,
    audioFilter,
  });

  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr?.on('data', (c) => { stderr += c.toString('utf8'); });
    child.once('error', (err) => reject(new Error(`Failed to start ffmpeg (${ffmpegBin}): ${err.message}`)));
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg mux exited with code ${code}${stderr.trim() ? `:\n${stderr.trim()}` : ''}`));
    });
  });
}
