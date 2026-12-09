import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ASPECT_PRESETS = Object.freeze({
  '9:16': Object.freeze({ width: 1080, height: 1920 }),
  '16:9': Object.freeze({ width: 1920, height: 1080 }),
  '1:1': Object.freeze({ width: 1080, height: 1080 }),
});

export const VALID_SCENE_TYPES = Object.freeze([
  'hook-burst',
  'chat-clash',
  'terminal-pop',
  'vector-flow',
  'bento-cards',
  'before-after',
  'counter-surge',
  'media-stage',
  'kinetic-quote',
  'cta-finale',
  'code-diff',
  'timeline-steps',
  'comparison-table',
  'file-tree-tour',
  'device-mockup',
  'code-spotlight',
  'leaderboard-race',
  'chapter-cover',
]);

export const VALID_TRANSITIONS = Object.freeze([
  'pop-zoom',
  'glitch',
  'flash-drop',
  'wipe-slide',
  'none',
  'iris-circle',
  'curtain-split',
  'blur-morph',
]);

export const VALID_THEMES = Object.freeze([
  'candy-pop',
  'cyber-neon',
  'chalk-3b1b',
  'studio-light',
  'sunset-arcade',
]);

export const VALID_STYLES = Object.freeze([
  'kinetic-neon',
  'swiss-editorial',
  'neo-brutal',
  'retro-crt',
  'keynote-aurora',
]);

export const VALID_BG_PATTERNS = Object.freeze([
  'grid',
  'dots',
  'aurora',
  'scanlines',
  'blueprint',
  'clean',
]);

export const VALID_CAPTION_STYLES = Object.freeze([
  'pill',
  'subtitle-bar',
  'editorial',
  'sticker',
  'terminal',
]);

export const VALID_HUD_STYLES = Object.freeze([
  'pill',
  'minimal',
  'editorial',
  'terminal',
]);

export const VALID_SCENE_LAYOUTS = Object.freeze([
  'center',
  'split-left',
  'split-right',
  'editorial',
]);

export const VALID_TEMPLATES = Object.freeze([
  'auto',
  'launch-reel',
  'deep-dive',
  'release-notes',
  'benchmark-battle',
  'quick-tip',
]);

export const DEFAULT_STYLE_BY_THEME = Object.freeze({
  'candy-pop': 'kinetic-neon',
  'cyber-neon': 'kinetic-neon',
  'chalk-3b1b': 'swiss-editorial',
  'studio-light': 'keynote-aurora',
  'sunset-arcade': 'neo-brutal',
});

export const VALID_BGMS = Object.freeze([
  'pop-128',
  'cyber-120',
  'lofi-88',
  'arcade-136',
  'none',
]);

export const VALID_SFX_TYPES = Object.freeze([
  'pop',
  'boing',
  'whoosh',
  'drop',
  'click',
  'sparkle',
  'ding',
  'glitch',
  'alarm',
]);

const DEFAULT_META = Object.freeze({
  title: 'Untitled CodePop',
  aspect: '9:16',
  fps: 60,
  theme: 'candy-pop',
  bgm: 'pop-128',
  voice: 'zh-CN-YunxiNeural',
  voiceRate: '+16%',
  showCaptions: true,
  showWaveform: true,
  showProgress: true,
  brand: '',
});

const DEFAULT_SCENE_DURATION = 3.5;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function roundTime(seconds) {
  return Math.round(seconds * 10000) / 10000;
}

function buildTimeline(scenes) {
  let cursor = 0;
  const timedScenes = scenes.map((scene) => {
    const duration = roundTime(scene.duration);
    const start = roundTime(cursor);
    cursor += duration;
    const end = roundTime(cursor);
    return {
      ...scene,
      duration,
      start,
      end,
    };
  });
  const totalDuration = roundTime(cursor);
  const cuts = timedScenes.slice(1).map((scene) => scene.start);
  return { scenes: timedScenes, totalDuration, cuts };
}

export function validateStoryboard(raw) {
  const errors = [];

  if (!isPlainObject(raw)) {
    return { valid: false, errors: ['Storyboard root must be a plain object'] };
  }

  const meta = raw.meta;
  if (meta !== undefined && !isPlainObject(meta)) {
    errors.push('meta must be an object');
  } else if (isPlainObject(meta)) {
    if (meta.aspect !== undefined && !Object.prototype.hasOwnProperty.call(ASPECT_PRESETS, meta.aspect)) {
      errors.push(`meta.aspect "${meta.aspect}" is invalid; expected one of: ${Object.keys(ASPECT_PRESETS).join(', ')}`);
    }
    if (meta.fps !== undefined && (typeof meta.fps !== 'number' || !Number.isFinite(meta.fps) || meta.fps <= 0 || meta.fps > 240)) {
      errors.push(`meta.fps must be a finite number between 1 and 240 (got ${meta.fps})`);
    }
    for (const [key, allowed] of [
      ['theme', VALID_THEMES],
      ['style', VALID_STYLES],
      ['bgPattern', VALID_BG_PATTERNS],
      ['captionStyle', VALID_CAPTION_STYLES],
      ['hudStyle', VALID_HUD_STYLES],
      ['bgm', VALID_BGMS],
    ]) {
      const value = meta[key];
      if (value !== undefined && (typeof value !== 'string' || !allowed.includes(value))) {
        errors.push(`meta.${key} "${value}" is invalid; expected one of: ${allowed.join(', ')}`);
      }
    }
    if (meta.title !== undefined && typeof meta.title !== 'string') {
      errors.push('meta.title must be a string');
    }
    if (meta.voice !== undefined && typeof meta.voice !== 'string') {
      errors.push('meta.voice must be a string');
    }
    if (meta.voiceRate !== undefined && typeof meta.voiceRate !== 'string') {
      errors.push('meta.voiceRate must be a string');
    }
    if (meta.brand !== undefined && typeof meta.brand !== 'string') {
      errors.push('meta.brand must be a string');
    }
    for (const boolKey of ['showCaptions', 'showWaveform', 'showProgress']) {
      if (meta[boolKey] !== undefined && typeof meta[boolKey] !== 'boolean') {
        errors.push(`meta.${boolKey} must be a boolean`);
      }
    }
  }

  if (!Array.isArray(raw.scenes) || raw.scenes.length === 0) {
    errors.push('scenes must be a non-empty array');
    return { valid: false, errors };
  }

  const seenIds = new Set();

  raw.scenes.forEach((scene, index) => {
    const label = `scenes[${index}]`;
    if (!isPlainObject(scene)) {
      errors.push(`${label} must be an object`);
      return;
    }

    if (scene.id !== undefined) {
      if (typeof scene.id !== 'string' || scene.id.trim() === '') {
        errors.push(`${label}.id must be a non-empty string`);
      } else if (seenIds.has(scene.id)) {
        errors.push(`${label}.id "${scene.id}" is duplicated`);
      } else {
        seenIds.add(scene.id);
      }
    }

    if (typeof scene.type !== 'string' || !VALID_SCENE_TYPES.includes(scene.type)) {
      errors.push(`${label}.type "${scene.type}" is invalid; expected one of: ${VALID_SCENE_TYPES.join(', ')}`);
    }

    if (scene.duration !== undefined) {
      if (typeof scene.duration !== 'number' || !Number.isFinite(scene.duration) || scene.duration <= 0) {
        errors.push(`${label}.duration must be a positive finite number (got ${scene.duration})`);
      }
    }

    if (scene.transition !== undefined) {
      if (typeof scene.transition !== 'string' || !VALID_TRANSITIONS.includes(scene.transition)) {
        errors.push(`${label}.transition "${scene.transition}" is invalid; expected one of: ${VALID_TRANSITIONS.join(', ')}`);
      }
    }

    if (scene.layout !== undefined) {
      if (typeof scene.layout !== 'string' || !VALID_SCENE_LAYOUTS.includes(scene.layout)) {
        errors.push(`${label}.layout "${scene.layout}" is invalid; expected one of: ${VALID_SCENE_LAYOUTS.join(', ')}`);
      }
    }

    if (scene.sfx !== undefined) {
      if (typeof scene.sfx === 'string') {
        if (!VALID_SFX_TYPES.includes(scene.sfx)) {
          errors.push(`${label}.sfx "${scene.sfx}" is invalid; expected one of: ${VALID_SFX_TYPES.join(', ')}`);
        }
      } else if (Array.isArray(scene.sfx)) {
        scene.sfx.forEach((entry, sfxIdx) => {
          if (typeof entry === 'string') {
            if (!VALID_SFX_TYPES.includes(entry)) {
              errors.push(`${label}.sfx[${sfxIdx}] "${entry}" is invalid; expected one of: ${VALID_SFX_TYPES.join(', ')}`);
            }
          } else if (isPlainObject(entry)) {
            if (typeof entry.type !== 'string' || !VALID_SFX_TYPES.includes(entry.type)) {
              errors.push(`${label}.sfx[${sfxIdx}].type "${entry.type}" is invalid; expected one of: ${VALID_SFX_TYPES.join(', ')}`);
            }
            if (entry.time !== undefined && (typeof entry.time !== 'number' || !Number.isFinite(entry.time) || entry.time < 0)) {
              errors.push(`${label}.sfx[${sfxIdx}].time must be a non-negative finite number`);
            }
            if (entry.gain !== undefined && (typeof entry.gain !== 'number' || !Number.isFinite(entry.gain) || entry.gain < 0)) {
              errors.push(`${label}.sfx[${sfxIdx}].gain must be a non-negative finite number`);
            }
          } else {
            errors.push(`${label}.sfx[${sfxIdx}] must be a valid SFX string or { time?, type, gain? } object`);
          }
        });
      } else {
        errors.push(`${label}.sfx must be an array or string`);
      }
    }

    if (scene.voiceover !== undefined && typeof scene.voiceover !== 'string') {
      errors.push(`${label}.voiceover must be a string`);
    }

    if (scene.caption !== undefined && typeof scene.caption !== 'string' && scene.caption !== false) {
      errors.push(`${label}.caption must be a string or false`);
    }

    if (scene.props !== undefined && !isPlainObject(scene.props)) {
      errors.push(`${label}.props must be an object`);
    }
  });

  return { valid: errors.length === 0, errors };
}

function normalizeSfxList(rawSfx) {
  if (!rawSfx) return [];
  if (typeof rawSfx === 'string') return [rawSfx];
  if (!Array.isArray(rawSfx)) return [];
  return rawSfx.map((item) => (isPlainObject(item) ? { ...item } : item));
}

export function normalizeStoryboard(
  raw,
  { baseDir = process.cwd(), aspect, fps, theme, bgm, style } = {},
) {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid storyboard: root must be a plain object');
  }

  const rawMeta = isPlainObject(raw.meta) ? raw.meta : {};
  const mergedRaw = {
    ...raw,
    meta: {
      ...rawMeta,
      ...(aspect !== undefined && aspect !== null && aspect !== '' ? { aspect } : {}),
      ...(fps !== undefined && fps !== null && fps !== '' ? { fps: Number(fps) } : {}),
      ...(theme !== undefined && theme !== null && theme !== '' ? { theme } : {}),
      ...(bgm !== undefined && bgm !== null && bgm !== '' ? { bgm } : {}),
      ...(style !== undefined && style !== null && style !== '' ? { style } : {}),
    },
  };

  const validation = validateStoryboard(mergedRaw);
  if (!validation.valid) {
    const err = new Error(`Invalid storyboard:\n- ${validation.errors.join('\n- ')}`);
    err.validationErrors = validation.errors;
    throw err;
  }

  const resolvedAspect = mergedRaw.meta.aspect ?? DEFAULT_META.aspect;
  const preset = ASPECT_PRESETS[resolvedAspect];
  const resolvedTheme = mergedRaw.meta.theme ?? DEFAULT_META.theme;
  const resolvedStyle = mergedRaw.meta.style ?? DEFAULT_STYLE_BY_THEME[resolvedTheme] ?? 'kinetic-neon';

  const meta = {
    title: mergedRaw.meta.title ?? (typeof raw.title === 'string' ? raw.title : DEFAULT_META.title),
    aspect: resolvedAspect,
    width: preset.width,
    height: preset.height,
    fps: mergedRaw.meta.fps ?? DEFAULT_META.fps,
    theme: resolvedTheme,
    style: resolvedStyle,
    bgm: mergedRaw.meta.bgm ?? DEFAULT_META.bgm,
    voice: mergedRaw.meta.voice ?? DEFAULT_META.voice,
    voiceRate: mergedRaw.meta.voiceRate ?? DEFAULT_META.voiceRate,
    showCaptions: mergedRaw.meta.showCaptions ?? DEFAULT_META.showCaptions,
    showWaveform: mergedRaw.meta.showWaveform ?? DEFAULT_META.showWaveform,
    showProgress: mergedRaw.meta.showProgress ?? DEFAULT_META.showProgress,
    brand: mergedRaw.meta.brand ?? DEFAULT_META.brand,
  };
  for (const optionalKey of ['bgPattern', 'captionStyle', 'hudStyle']) {
    if (mergedRaw.meta[optionalKey] !== undefined) {
      meta[optionalKey] = mergedRaw.meta[optionalKey];
    }
  }

  const usedIds = new Set();
  const normalizedScenes = raw.scenes.map((scene, index) => {
    let id = typeof scene.id === 'string' && scene.id.trim() !== ''
      ? scene.id.trim()
      : `scene-${String(index + 1).padStart(2, '0')}`;
    while (usedIds.has(id)) {
      id = `${id}-${index + 1}`;
    }
    usedIds.add(id);

    const duration = typeof scene.duration === 'number' && Number.isFinite(scene.duration) && scene.duration > 0
      ? roundTime(scene.duration)
      : DEFAULT_SCENE_DURATION;

    const voiceover = typeof scene.voiceover === 'string' ? scene.voiceover.trim() : '';
    let caption = '';
    if (scene.caption === false) {
      caption = '';
    } else if (typeof scene.caption === 'string') {
      caption = scene.caption;
    } else if (voiceover) {
      caption = voiceover;
    }

    const transition = scene.transition ?? (index === 0 ? 'none' : 'pop-zoom');
    const layout = scene.layout ?? 'center';
    const sfx = normalizeSfxList(scene.sfx);
    const props = isPlainObject(scene.props) ? structuredClone(scene.props) : {};

    return {
      id,
      type: scene.type,
      layout,
      duration,
      start: 0,
      end: 0,
      transition,
      sfx,
      voiceover,
      caption,
      props,
    };
  });

  const timeline = buildTimeline(normalizedScenes);

  return {
    meta,
    scenes: timeline.scenes,
    totalDuration: timeline.totalDuration,
    cuts: timeline.cuts,
    baseDir: path.resolve(baseDir || process.cwd()),
  };
}

export function reflowTimeline(plan, voDurationMap = {}) {
  if (!plan || !Array.isArray(plan.scenes)) {
    throw new Error('reflowTimeline requires a normalized plan with a scenes array');
  }

  const getVoDuration = (sceneId) => {
    if (!voDurationMap) return undefined;
    if (voDurationMap instanceof Map) {
      return voDurationMap.get(sceneId);
    }
    return voDurationMap[sceneId];
  };

  const adjustedScenes = plan.scenes.map((scene) => {
    const voDur = getVoDuration(scene.id);
    let duration = scene.duration;
    let voDuration = scene.voDuration;

    if (typeof voDur === 'number' && Number.isFinite(voDur) && voDur > 0) {
      voDuration = roundTime(voDur);
      const required = voDur + 0.45;
      if (required > duration) {
        duration = Math.ceil((required * 4) - 1e-9) / 4;
      }
    }

    const nextScene = {
      ...scene,
      duration: roundTime(duration),
    };
    if (voDuration !== undefined) {
      nextScene.voDuration = voDuration;
    }
    return nextScene;
  });

  const timeline = buildTimeline(adjustedScenes);

  return {
    ...plan,
    scenes: timeline.scenes,
    totalDuration: timeline.totalDuration,
    cuts: timeline.cuts,
  };
}

export async function loadStoryboardFile(filePath, overrides = {}) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('loadStoryboardFile requires a valid file path');
  }

  const absPath = path.resolve(filePath);
  const ext = path.extname(absPath).toLowerCase();
  let raw;

  if (ext === '.mjs' || ext === '.js') {
    const moduleUrl = `${pathToFileURL(absPath).href}?t=${Date.now()}`;
    const imported = await import(moduleUrl);
    raw = imported.default ?? imported.storyboard ?? imported;
    if (typeof raw === 'function') {
      raw = await raw();
    }
  } else {
    let text = await fs.readFile(absPath, 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) {
      text = text.slice(1);
    }
    raw = JSON.parse(text);
  }

  const baseDir = overrides?.baseDir || path.dirname(absPath);
  return normalizeStoryboard(raw, {
    ...overrides,
    baseDir,
  });
}
