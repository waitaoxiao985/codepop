import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ASPECT_PRESETS = Object.freeze({
  '9:16': Object.freeze({ width: 1080, height: 1920 }),
  '16:9': Object.freeze({ width: 1920, height: 1080 }),
  '1:1': Object.freeze({ width: 1080, height: 1080 }),
});

export const VALID_SCENE_TYPES = Object.freeze([
  'hook-burst', 'chat-clash', 'terminal-pop', 'vector-flow', 'bento-cards', 'before-after',
  'counter-surge', 'media-stage', 'kinetic-quote', 'cta-finale', 'code-diff', 'timeline-steps',
  'comparison-table', 'file-tree-tour', 'device-mockup', 'code-spotlight', 'leaderboard-race', 'chapter-cover',
  'montage',
]);
export const VALID_TRANSITIONS = Object.freeze([
  'pop-zoom', 'glitch', 'flash-drop', 'wipe-slide', 'none', 'iris-circle', 'curtain-split', 'blur-morph', 'flash', 'flash-burst',
  'whip-pan', 'zoom-blur', 'mask-wipe',
]);
export const VALID_THEMES = Object.freeze(['candy-pop', 'cyber-neon', 'chalk-3b1b', 'studio-light', 'sunset-arcade']);
export const VALID_STYLES = Object.freeze(['kinetic-neon', 'swiss-editorial', 'neo-brutal', 'retro-crt', 'keynote-aurora']);
export const VALID_BG_PATTERNS = Object.freeze(['grid', 'dots', 'aurora', 'scanlines', 'blueprint', 'clean']);
export const VALID_CAPTION_STYLES = Object.freeze(['pill', 'subtitle-bar', 'editorial', 'sticker', 'terminal']);
export const VALID_HUD_STYLES = Object.freeze(['pill', 'minimal', 'editorial', 'terminal']);
export const VALID_SCENE_LAYOUTS = Object.freeze(['center', 'split-left', 'split-right', 'editorial']);
export const VALID_TEMPLATES = Object.freeze(['auto', 'launch-reel', 'deep-dive', 'release-notes', 'benchmark-battle', 'quick-tip']);
export const VALID_BGMS = Object.freeze(['pop-128', 'cyber-120', 'lofi-88', 'arcade-136', 'none']);
export const VALID_SFX_TYPES = Object.freeze(['pop', 'boing', 'whoosh', 'drop', 'click', 'sparkle', 'ding', 'glitch', 'alarm']);

export const DEFAULT_STYLE_BY_THEME = Object.freeze({
  'candy-pop': 'kinetic-neon',
  'cyber-neon': 'kinetic-neon',
  'chalk-3b1b': 'swiss-editorial',
  'studio-light': 'keynote-aurora',
  'sunset-arcade': 'neo-brutal',
});

const DEFAULT_META = Object.freeze({
  title: 'Untitled CodePop', aspect: '9:16', fps: 60, theme: 'candy-pop', bgm: 'pop-128',
  voice: 'zh-CN-YunxiNeural', voiceRate: '+16%',
  showCaptions: true, showWaveform: true, showProgress: true, brand: '',
});
const DEFAULT_SCENE_DURATION = 3.5;

const META_ENUMS = [
  ['aspect', Object.keys(ASPECT_PRESETS)], ['theme', VALID_THEMES], ['style', VALID_STYLES],
  ['bgPattern', VALID_BG_PATTERNS], ['captionStyle', VALID_CAPTION_STYLES],
  ['hudStyle', VALID_HUD_STYLES], ['bgm', VALID_BGMS],
];
const META_STRINGS = ['title', 'voice', 'voiceRate', 'brand'];
const META_BOOLS = ['showCaptions', 'showWaveform', 'showProgress'];
const SCENE_ENUMS = [['transition', VALID_TRANSITIONS], ['layout', VALID_SCENE_LAYOUTS]];

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const roundTime = (seconds) => Math.round(seconds * 10000) / 10000;

function checkEnum(errors, field, value, allowed) {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    errors.push(`${field} "${value}" is invalid; expected one of: ${allowed.join(', ')}`);
  }
}

function validateDescriptors(errors, obj, prefix, { enums = [], strings = [], bools = [] }) {
  for (const [key, allowed] of enums) {
    if (obj[key] !== undefined) checkEnum(errors, `${prefix}.${key}`, obj[key], allowed);
  }
  for (const key of strings) {
    if (obj[key] !== undefined && typeof obj[key] !== 'string') errors.push(`${prefix}.${key} must be a string`);
  }
  for (const key of bools) {
    if (obj[key] !== undefined && typeof obj[key] !== 'boolean') errors.push(`${prefix}.${key} must be a boolean`);
  }
}

function buildTimeline(scenes) {
  let cursor = 0;
  const timedScenes = scenes.map((scene) => {
    const duration = roundTime(scene.duration);
    const start = roundTime(cursor);
    cursor += duration;
    return { ...scene, duration, start, end: roundTime(cursor) };
  });
  return {
    scenes: timedScenes,
    totalDuration: roundTime(cursor),
    cuts: timedScenes.slice(1).map((scene) => scene.start),
  };
}

function validateSfxField(errors, label, sfx) {
  if (typeof sfx === 'string') return checkEnum(errors, `${label}.sfx`, sfx, VALID_SFX_TYPES);
  if (!Array.isArray(sfx)) return errors.push(`${label}.sfx must be an array or string`);
  sfx.forEach((entry, idx) => {
    if (typeof entry === 'string') {
      checkEnum(errors, `${label}.sfx[${idx}]`, entry, VALID_SFX_TYPES);
    } else if (isPlainObject(entry)) {
      checkEnum(errors, `${label}.sfx[${idx}].type`, entry.type, VALID_SFX_TYPES);
      for (const field of ['time', 'gain']) {
        if (entry[field] !== undefined && (!isFiniteNum(entry[field]) || entry[field] < 0)) {
          errors.push(`${label}.sfx[${idx}].${field} must be a non-negative finite number`);
        }
      }
    } else {
      errors.push(`${label}.sfx[${idx}] must be a valid SFX string or { time?, type, gain? } object`);
    }
  });
}

export function validateStoryboard(raw) {
  if (!isPlainObject(raw)) return { valid: false, errors: ['Storyboard root must be a plain object'] };
  const errors = [];
  const meta = raw.meta;
  if (meta !== undefined && !isPlainObject(meta)) {
    errors.push('meta must be an object');
  } else if (isPlainObject(meta)) {
    if (meta.fps !== undefined && (!isFiniteNum(meta.fps) || meta.fps <= 0 || meta.fps > 240)) {
      errors.push(`meta.fps must be a finite number between 1 and 240 (got ${meta.fps})`);
    }
    validateDescriptors(errors, meta, 'meta', { enums: META_ENUMS, strings: META_STRINGS, bools: META_BOOLS });
  }
  if (!Array.isArray(raw.scenes) || raw.scenes.length === 0) {
    errors.push('scenes must be a non-empty array');
    return { valid: false, errors };
  }
  const seenIds = new Set();
  raw.scenes.forEach((scene, index) => {
    const label = `scenes[${index}]`;
    if (!isPlainObject(scene)) return errors.push(`${label} must be an object`);
    if (scene.id !== undefined) {
      if (typeof scene.id !== 'string' || scene.id.trim() === '') errors.push(`${label}.id must be a non-empty string`);
      else if (seenIds.has(scene.id)) errors.push(`${label}.id "${scene.id}" is duplicated`);
      else seenIds.add(scene.id);
    }
    checkEnum(errors, `${label}.type`, scene.type, VALID_SCENE_TYPES);
    if (scene.duration !== undefined && (!isFiniteNum(scene.duration) || scene.duration <= 0)) {
      errors.push(`${label}.duration must be a positive finite number (got ${scene.duration})`);
    }
    validateDescriptors(errors, scene, label, { enums: SCENE_ENUMS, strings: ['voiceover'] });
    if (scene.sfx !== undefined) validateSfxField(errors, label, scene.sfx);
    if (scene.caption !== undefined && typeof scene.caption !== 'string' && scene.caption !== false) {
      errors.push(`${label}.caption must be a string or false`);
    }
    if (scene.props !== undefined && !isPlainObject(scene.props)) errors.push(`${label}.props must be an object`);
    if (scene.type === 'montage') {
      const cards = isPlainObject(scene.props) ? scene.props.cards : undefined;
      if (!Array.isArray(cards) || cards.length === 0) {
        errors.push(`${label}.props.cards must be a non-empty array for montage scenes`);
      }
    }
  });
  return { valid: errors.length === 0, errors };
}

function normalizeSfxList(rawSfx) {
  if (typeof rawSfx === 'string') return [rawSfx];
  if (!Array.isArray(rawSfx)) return [];
  return rawSfx.map((item) => (isPlainObject(item) ? { ...item } : item));
}

export function normalizeStoryboard(raw, { baseDir = process.cwd(), aspect, fps, theme, bgm, style } = {}) {
  if (!isPlainObject(raw)) throw new Error('Invalid storyboard: root must be a plain object');
  const metaOverrides = Object.fromEntries(
    Object.entries({ aspect, fps, theme, bgm, style })
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => [k, k === 'fps' ? Number(v) : v]),
  );
  const hasOverrides = Object.keys(metaOverrides).length > 0;
  const mergedMeta = raw.meta === undefined
    ? metaOverrides
    : isPlainObject(raw.meta)
      ? { ...raw.meta, ...metaOverrides }
      : raw.meta;
  const mergedRaw = hasOverrides ? { ...raw, meta: mergedMeta } : raw;

  const validation = validateStoryboard(mergedRaw);
  if (!validation.valid) {
    const err = new Error(`Invalid storyboard:\n- ${validation.errors.join('\n- ')}`);
    err.validationErrors = validation.errors;
    throw err;
  }

  const m = isPlainObject(mergedRaw.meta) ? mergedRaw.meta : {};
  const preset = ASPECT_PRESETS[m.aspect ?? DEFAULT_META.aspect];
  const resolvedTheme = m.theme ?? DEFAULT_META.theme;
  const meta = {
    ...Object.fromEntries(Object.entries(DEFAULT_META).map(([k, v]) => [k, m[k] ?? v])),
    title: m.title ?? (typeof raw.title === 'string' ? raw.title : DEFAULT_META.title),
    width: preset.width,
    height: preset.height,
    style: m.style ?? DEFAULT_STYLE_BY_THEME[resolvedTheme] ?? 'kinetic-neon',
  };
  for (const optKey of ['bgPattern', 'captionStyle', 'hudStyle']) {
    if (m[optKey] !== undefined) meta[optKey] = m[optKey];
  }
  if (m.chapterTag !== undefined) meta.chapterTag = m.chapterTag === true;

  const usedIds = new Set();
  const normalizedScenes = raw.scenes.map((scene, index) => {
    let id = typeof scene.id === 'string' && scene.id.trim() !== ''
      ? scene.id.trim()
      : `scene-${String(index + 1).padStart(2, '0')}`;
    while (usedIds.has(id)) id = `${id}-${index + 1}`;
    usedIds.add(id);

    const duration = isFiniteNum(scene.duration) && scene.duration > 0 ? roundTime(scene.duration) : DEFAULT_SCENE_DURATION;
    const voiceover = typeof scene.voiceover === 'string' ? scene.voiceover.trim() : '';
    const caption = scene.caption === false ? '' : typeof scene.caption === 'string' ? scene.caption : voiceover;
    return {
      id, type: scene.type, layout: scene.layout ?? 'center', duration, start: 0, end: 0,
      transition: scene.transition ?? (index === 0 ? 'none' : 'pop-zoom'),
      sfx: normalizeSfxList(scene.sfx), voiceover, caption,
      props: isPlainObject(scene.props) ? structuredClone(scene.props) : {},
    };
  });
  return { meta, ...buildTimeline(normalizedScenes), baseDir: path.resolve(baseDir || process.cwd()) };
}

export function reflowTimeline(plan, voDurationMap = {}) {
  if (!plan || !Array.isArray(plan.scenes)) {
    throw new Error('reflowTimeline requires a normalized plan with a scenes array');
  }
  const getVoDuration = (id) => (voDurationMap instanceof Map ? voDurationMap.get(id) : voDurationMap?.[id]);
  const adjustedScenes = plan.scenes.map((scene) => {
    const voDur = getVoDuration(scene.id);
    let duration = scene.duration;
    let voDuration = scene.voDuration;
    if (isFiniteNum(voDur) && voDur > 0) {
      voDuration = roundTime(voDur);
      const required = voDur + 0.45;
      if (required > duration) duration = Math.ceil(required * 4 - 1e-9) / 4;
    }
    const nextScene = { ...scene, duration: roundTime(duration) };
    if (voDuration !== undefined) nextScene.voDuration = voDuration;
    return nextScene;
  });
  return { ...plan, ...buildTimeline(adjustedScenes) };
}

export async function loadStoryboardFile(filePath, overrides = {}) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('loadStoryboardFile requires a valid file path');
  }
  const absPath = path.resolve(filePath);
  const ext = path.extname(absPath).toLowerCase();
  let raw;
  if (ext === '.mjs' || ext === '.js') {
    const imported = await import(`${pathToFileURL(absPath).href}?t=${Date.now()}`);
    raw = imported.default ?? imported.storyboard ?? imported;
    if (typeof raw === 'function') raw = await raw();
  } else {
    const text = await fs.readFile(absPath, 'utf8');
    raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  }
  return normalizeStoryboard(raw, { ...overrides, baseDir: overrides?.baseDir || path.dirname(absPath) });
}
