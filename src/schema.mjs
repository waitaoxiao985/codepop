import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isInsideDir } from './utils.mjs';
import {
  VALID_PACES, BGM_DEFAULT_BPM, PACE_PROFILES,
  roundTime, resolveEffectiveBpm, getPaceProfile, snapDurationToBeat, computeMontageTotalBeats, createBeatGrid,
} from './web/rhythm.mjs';

export { VALID_PACES, BGM_DEFAULT_BPM, PACE_PROFILES, createBeatGrid };

export const ASPECT_PRESETS = Object.freeze({
  '9:16': Object.freeze({ width: 1080, height: 2060 }),
  '16:9': Object.freeze({ width: 1920, height: 1080 }),
  '1:1': Object.freeze({ width: 1080, height: 1080 }),
});

export const VALID_SCENE_TYPES = Object.freeze([
  'hook-burst', 'chat-clash', 'terminal-pop', 'vector-flow', 'bento-cards', 'before-after',
  'counter-surge', 'media-stage', 'kinetic-quote', 'cta-finale', 'code-diff', 'timeline-steps',
  'comparison-table', 'file-tree-tour', 'device-mockup', 'code-spotlight', 'leaderboard-race', 'chapter-cover',
  'montage', 'custom',
]);
export const VALID_TRANSITIONS = Object.freeze([
  'pop-zoom', 'glitch', 'flash-drop', 'wipe-slide', 'none', 'iris-circle', 'curtain-split', 'blur-morph', 'flash', 'flash-burst',
  'whip-pan', 'zoom-blur', 'mask-wipe', 'dissolve', 'zoom-through',
  'vector-whip', 'zoom-match',
]);
export const VALID_TRANSITION_AXES = Object.freeze(['x', 'y', 'z']);
export const VALID_TRANSITION_DIRECTIONS = Object.freeze(['left', 'right', 'up', 'down', 'in', 'out']);
export const VALID_VIDEO_PLATE_FITS = Object.freeze(['cover', 'contain']);
export const DEFAULT_MOTION_BLUR = Object.freeze({
  enabled: false,
  samples: 5,
  shutterAngle: 180,
  transitionsOnly: true,
});
export const DEFAULT_VIDEO_PLATE = Object.freeze({
  startSec: 0,
  opacity: 0.6,
  blurPx: 0,
  brightness: 0.85,
  contrast: 1,
  fit: 'cover',
  vignette: 0.35,
});
export const VALID_THEMES = Object.freeze(['candy-pop', 'cyber-neon', 'chalk-3b1b', 'studio-light', 'sunset-arcade']);
export const VALID_STYLES = Object.freeze(['kinetic-neon', 'swiss-editorial', 'neo-brutal', 'retro-crt', 'keynote-aurora']);
export const VALID_BG_PATTERNS = Object.freeze(['grid', 'dots', 'aurora', 'scanlines', 'blueprint', 'clean']);
export const VALID_CAPTION_STYLES = Object.freeze([
  'pill', 'subtitle-bar', 'editorial', 'sticker', 'terminal',
  'cinema-serif', 'cinema-gilded', 'cinema-bilingual', 'cinema-glass',
]);
export const VALID_HUD_STYLES = Object.freeze(['pill', 'minimal', 'editorial', 'terminal', 'cinema-monitor']);
export const VALID_SCENE_LAYOUTS = Object.freeze(['center', 'split-left', 'split-right', 'editorial']);
export const VALID_TEMPLATES = Object.freeze(['auto', 'launch-reel', 'deep-dive', 'release-notes', 'benchmark-battle', 'quick-tip']);
export const VALID_BGMS = Object.freeze(['pop-128', 'cyber-120', 'lofi-88', 'arcade-136', 'ambient-drone', 'vibe-112', 'none']);
export const VALID_BGM_STYLES = VALID_BGMS;
export const VALID_CINEMA_WORLDS = Object.freeze([
  'vibe-nocturne', 'vibe-gilded', 'vibe-fable', 'vibe-editorial', 'vibe-ink',
  'vibe-chalk', 'vibe-blueprint', 'vibe-botanical',
]);
export const VALID_SUBTITLE_TONES = Object.freeze(['gold', 'red', 'normal']);
export const VALID_SFX_TYPES = Object.freeze([
  'pop', 'boing', 'whoosh', 'drop', 'click', 'sparkle', 'ding', 'glitch', 'alarm',
  'chime', 'swell', 'tick', 'bell', 'pluck', 'soft-piano', 'hush', 'page', 'gear', 'sub-drop',
  'shatter', 'rewind', 'clatter', 'spark',
]);
export const VALID_MUSIC_KEYS = Object.freeze([
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
  'Cm', 'C#m', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'A#m', 'Bbm', 'Bm',
]);
export const VALID_TEXT_MOTION_UNITS = Object.freeze(['word', 'line', 'char']);
export const VALID_TEXT_MOTION_PRESETS = Object.freeze(['word-cascade', 'line-mask']);

export const DEFAULT_STYLE_BY_THEME = Object.freeze({
  'candy-pop': 'kinetic-neon',
  'cyber-neon': 'kinetic-neon',
  'chalk-3b1b': 'swiss-editorial',
  'studio-light': 'keynote-aurora',
  'sunset-arcade': 'neo-brutal',
});

export const CINEMA_WORLD_DEFAULTS = Object.freeze({
  'vibe-nocturne': Object.freeze({ captionStyle: 'cinema-bilingual', halation: 0.55, grain: 0.045, vignette: 0.52, warm: 0.15 }),
  'vibe-gilded': Object.freeze({ captionStyle: 'cinema-gilded', halation: 0.42, grain: 0.04, vignette: 0.62, warm: 0.35 }),
  'vibe-fable': Object.freeze({ captionStyle: 'cinema-serif', halation: 0.25, grain: 0.035, vignette: 0.38, warm: 0.25 }),
  'vibe-editorial': Object.freeze({ captionStyle: 'cinema-serif', halation: 0.12, grain: 0.025, vignette: 0.18, warm: 0.12 }),
  'vibe-ink': Object.freeze({ captionStyle: 'cinema-serif', halation: 0.15, grain: 0.03, vignette: 0.22, warm: 0.18 }),
  'vibe-chalk': Object.freeze({ captionStyle: 'cinema-serif', halation: 0.10, grain: 0.055, vignette: 0.42, warm: 0.10 }),
  'vibe-blueprint': Object.freeze({ captionStyle: 'cinema-glass', halation: 0.26, grain: 0.03, vignette: 0.36, warm: 0.05 }),
  'vibe-botanical': Object.freeze({ captionStyle: 'cinema-glass', halation: 0.08, grain: 0.032, vignette: 0.24, warm: 0.28 }),
});

const DEFAULT_META = Object.freeze({
  title: 'Untitled CodePop', aspect: '9:16', fps: 60, theme: 'candy-pop', bgm: 'none',
  musicKey: 'F',
  voice: 'zh-CN-YunxiNeural', voiceRate: '+16%',
  showCaptions: true, showWaveform: true, showProgress: true, brand: '',
});
const DEFAULT_SCENE_DURATION = 3.5;

const META_ENUMS = [
  ['aspect', Object.keys(ASPECT_PRESETS)], ['theme', VALID_THEMES], ['style', VALID_STYLES],
  ['bgPattern', VALID_BG_PATTERNS], ['captionStyle', VALID_CAPTION_STYLES],
  ['hudStyle', VALID_HUD_STYLES], ['bgm', VALID_BGMS], ['pace', VALID_PACES],
  ['musicKey', VALID_MUSIC_KEYS],
];
const META_STRINGS = ['title', 'voice', 'voiceRate', 'brand'];
const META_BOOLS = ['showCaptions', 'showWaveform', 'showProgress', 'cutOnBeat', 'snapSubtitlesToBeat'];
const SCENE_ENUMS = [['transition', VALID_TRANSITIONS], ['layout', VALID_SCENE_LAYOUTS], ['world', VALID_CINEMA_WORLDS]];

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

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

function validateCustomProps(errors, label, props) {
  if (!isPlainObject(props)) {
    errors.push(`${label}.props must be an object with at least one of module, html, or fragmentShader for custom scenes`);
    return;
  }
  const hasModule = typeof props.module === 'string' && props.module.trim() !== '';
  const hasHtml = typeof props.html === 'string' && props.html.trim() !== '';
  const hasShader = typeof props.fragmentShader === 'string' && props.fragmentShader.trim() !== '';
  if (!hasModule && !hasHtml && !hasShader) {
    errors.push(`${label}.props must specify at least one of module, html, or fragmentShader for custom scenes`);
  }
  if (props.module !== undefined) {
    if (typeof props.module !== 'string' || props.module.trim() === '') {
      errors.push(`${label}.props.module must be a non-empty relative .mjs/.js path`);
    } else {
      const clean = props.module.trim().replace(/\\/g, '/');
      if (/^(?:[a-z]+:|\/)/i.test(clean) || clean.split('/').includes('..') || !/\.(?:mjs|js)$/i.test(clean)) {
        errors.push(`${label}.props.module "${props.module}" must be a safe relative .mjs or .js path`);
      }
    }
  }
  for (const field of ['html', 'fragmentShader']) {
    if (props[field] !== undefined && typeof props[field] !== 'string') {
      errors.push(`${label}.props.${field} must be a string`);
    }
  }
  for (const field of ['fullBleed', 'hideBg', 'hideFx']) {
    if (props[field] !== undefined && typeof props[field] !== 'boolean') {
      errors.push(`${label}.props.${field} must be a boolean`);
    }
  }
  if (props.uniforms !== undefined) {
    if (!isPlainObject(props.uniforms)) {
      errors.push(`${label}.props.uniforms must be an object`);
    } else {
      for (const [k, v] of Object.entries(props.uniforms)) {
        const okNum = isFiniteNum(v);
        const okVec = Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every(isFiniteNum);
        if (!okNum && !okVec) {
          errors.push(`${label}.props.uniforms.${k} must be a finite number or numeric array of length 2..4`);
        }
      }
    }
  }
}

function validateTextMotionField(errors, label, tm) {
  if (typeof tm === 'string') {
    checkEnum(errors, label, tm, VALID_TEXT_MOTION_PRESETS);
    return;
  }
  if (!isPlainObject(tm)) {
    errors.push(`${label} must be an object or one of: ${VALID_TEXT_MOTION_PRESETS.join(', ')}`);
    return;
  }
  if (tm.unit !== undefined) checkEnum(errors, `${label}.unit`, tm.unit, VALID_TEXT_MOTION_UNITS);
  if (tm.mask !== undefined && typeof tm.mask !== 'boolean') errors.push(`${label}.mask must be a boolean`);
  for (const field of ['stagger', 'delay', 'maxTotal']) {
    if (tm[field] !== undefined && (!isFiniteNum(tm[field]) || tm[field] < 0)) {
      errors.push(`${label}.${field} must be a non-negative finite number`);
    }
  }
  for (const field of ['duration', 'scale']) {
    if (tm[field] !== undefined && (!isFiniteNum(tm[field]) || tm[field] <= 0)) {
      errors.push(`${label}.${field} must be a positive finite number`);
    }
  }
  for (const field of ['y', 'rotate']) {
    if (tm[field] !== undefined && !isFiniteNum(tm[field])) {
      errors.push(`${label}.${field} must be a finite number`);
    }
  }
}

function validateBgmFileField(errors, bgmFile) {
  if (typeof bgmFile !== 'string' || bgmFile.trim() === '' || bgmFile.includes('\0')) {
    errors.push('meta.bgmFile must be a non-empty relative audio path (.mp3, .m4a, .wav, .ogg, .flac)');
    return;
  }
  const clean = bgmFile.trim().replace(/\\/g, '/');
  if (/^(?:[a-z]+:|\/)/i.test(clean) || clean.split('/').includes('..') || !/\.(?:mp3|m4a|wav|ogg|flac)$/i.test(clean)) {
    errors.push(`meta.bgmFile "${bgmFile}" must be a safe relative audio path (.mp3, .m4a, .wav, .ogg, .flac)`);
  }
}

function validateCinemaField(errors, cinema) {
  if (typeof cinema === 'boolean') return;
  if (!isPlainObject(cinema)) {
    errors.push('meta.cinema must be a boolean or an object');
    return;
  }
  if (cinema.world !== undefined) checkEnum(errors, 'meta.cinema.world', cinema.world, VALID_CINEMA_WORLDS);
  for (const field of ['halation', 'grain', 'vignette']) {
    if (cinema[field] !== undefined && (!isFiniteNum(cinema[field]) || cinema[field] < 0)) {
      errors.push(`meta.cinema.${field} must be a non-negative finite number (got ${cinema[field]})`);
    }
  }
  if (cinema.warm !== undefined && (!isFiniteNum(cinema.warm) || cinema.warm < 0 || cinema.warm > 1)) {
    errors.push(`meta.cinema.warm must be a finite number between 0 and 1 (got ${cinema.warm})`);
  }
  if (cinema.seriesTag !== undefined && typeof cinema.seriesTag !== 'string') {
    errors.push('meta.cinema.seriesTag must be a string');
  }
  if (cinema.monitorHud !== undefined && typeof cinema.monitorHud !== 'boolean') {
    errors.push('meta.cinema.monitorHud must be a boolean');
  }
}

function validateTransitionOptionsField(errors, label, opts) {
  if (!isPlainObject(opts)) {
    errors.push(`${label}.transitionOptions must be an object`);
    return;
  }
  if (opts.durationSec !== undefined && (!isFiniteNum(opts.durationSec) || opts.durationSec <= 0)) {
    errors.push(`${label}.transitionOptions.durationSec must be a positive finite number`);
  }
  if (opts.axis !== undefined) {
    checkEnum(errors, `${label}.transitionOptions.axis`, opts.axis, VALID_TRANSITION_AXES);
  }
  if (opts.direction !== undefined) {
    checkEnum(errors, `${label}.transitionOptions.direction`, opts.direction, VALID_TRANSITION_DIRECTIONS);
  }
  if (opts.blurPx !== undefined && (!isFiniteNum(opts.blurPx) || opts.blurPx < 0)) {
    errors.push(`${label}.transitionOptions.blurPx must be a non-negative finite number`);
  }
  if (opts.scale !== undefined && (!isFiniteNum(opts.scale) || opts.scale <= 0)) {
    errors.push(`${label}.transitionOptions.scale must be a positive finite number`);
  }
  if (opts.cutMidMotion !== undefined && typeof opts.cutMidMotion !== 'boolean') {
    errors.push(`${label}.transitionOptions.cutMidMotion must be a boolean`);
  }
  if (opts.velocity !== undefined && (!isFiniteNum(opts.velocity) || opts.velocity <= 0)) {
    errors.push(`${label}.transitionOptions.velocity must be a positive finite number`);
  }
}

function validateMotionBlurField(errors, label, mb) {
  if (typeof mb === 'boolean') return;
  if (!isPlainObject(mb)) {
    errors.push(`${label} must be a boolean or an object`);
    return;
  }
  if (mb.enabled !== undefined && typeof mb.enabled !== 'boolean') {
    errors.push(`${label}.enabled must be a boolean`);
  }
  if (mb.samples !== undefined && (!isFiniteNum(mb.samples) || !Number.isInteger(mb.samples) || mb.samples < 2 || mb.samples > 12)) {
    errors.push(`${label}.samples must be an integer between 2 and 12 (got ${mb.samples})`);
  }
  if (mb.shutterAngle !== undefined && (!isFiniteNum(mb.shutterAngle) || mb.shutterAngle < 30 || mb.shutterAngle > 360)) {
    errors.push(`${label}.shutterAngle must be a finite number between 30 and 360 (got ${mb.shutterAngle})`);
  }
  if (mb.transitionsOnly !== undefined && typeof mb.transitionsOnly !== 'boolean') {
    errors.push(`${label}.transitionsOnly must be a boolean`);
  }
}

const VIDEO_PLATE_EXT_RE = /\.(?:png|jpe?g|webp|mp4|webm|mov|mkv)$/i;

function validateVideoPlateSrc(errors, fieldLabel, src) {
  if (typeof src !== 'string' || src.trim() === '' || src.includes('\0')) {
    errors.push(`${fieldLabel} must be a non-empty relative image/video path (.png, .jpg, .jpeg, .webp, .mp4, .webm, .mov, .mkv)`);
    return;
  }
  const clean = src.trim().replace(/\\/g, '/');
  if (/^(?:[a-z]+:|\/)/i.test(clean) || clean.split('/').includes('..') || !VIDEO_PLATE_EXT_RE.test(clean)) {
    errors.push(`${fieldLabel} "${src}" must be a safe relative image/video path (.png, .jpg, .jpeg, .webp, .mp4, .webm, .mov, .mkv)`);
  }
}

function validateVideoPlateField(errors, label, plate) {
  if (typeof plate === 'string') {
    validateVideoPlateSrc(errors, `${label}.videoPlate`, plate);
    return;
  }
  if (!isPlainObject(plate)) {
    errors.push(`${label}.videoPlate must be a relative media path string or an object`);
    return;
  }
  validateVideoPlateSrc(errors, `${label}.videoPlate.src`, plate.src);
  if (plate.startSec !== undefined && (!isFiniteNum(plate.startSec) || plate.startSec < 0)) {
    errors.push(`${label}.videoPlate.startSec must be a non-negative finite number`);
  }
  if (plate.opacity !== undefined && (!isFiniteNum(plate.opacity) || plate.opacity < 0 || plate.opacity > 1)) {
    errors.push(`${label}.videoPlate.opacity must be a finite number between 0 and 1`);
  }
  if (plate.blurPx !== undefined && (!isFiniteNum(plate.blurPx) || plate.blurPx < 0)) {
    errors.push(`${label}.videoPlate.blurPx must be a non-negative finite number`);
  }
  if (plate.brightness !== undefined && (!isFiniteNum(plate.brightness) || plate.brightness < 0)) {
    errors.push(`${label}.videoPlate.brightness must be a non-negative finite number`);
  }
  if (plate.contrast !== undefined && (!isFiniteNum(plate.contrast) || plate.contrast < 0)) {
    errors.push(`${label}.videoPlate.contrast must be a non-negative finite number`);
  }
  if (plate.fit !== undefined) {
    checkEnum(errors, `${label}.videoPlate.fit`, plate.fit, VALID_VIDEO_PLATE_FITS);
  }
  if (plate.vignette !== undefined && (!isFiniteNum(plate.vignette) || plate.vignette < 0 || plate.vignette > 1)) {
    errors.push(`${label}.videoPlate.vignette must be a finite number between 0 and 1`);
  }
}

function validateSubtitlesField(errors, label, subtitles) {
  if (!Array.isArray(subtitles)) {
    errors.push(`${label}.subtitles must be an array`);
    return;
  }
  subtitles.forEach((sub, idx) => {
    const subLabel = `${label}.subtitles[${idx}]`;
    if (!isPlainObject(sub)) {
      errors.push(`${subLabel} must be an object`);
      return;
    }
    const startVal = sub.start !== undefined ? sub.start : sub.startSec;
    const endVal = sub.end !== undefined ? sub.end : sub.endSec;
    const validStart = isFiniteNum(startVal) && startVal >= 0;
    if (!validStart) errors.push(`${subLabel}.start must be a non-negative finite number`);
    if (!isFiniteNum(endVal) || (validStart ? endVal <= startVal : endVal <= 0)) {
      errors.push(`${subLabel}.end must be a finite number greater than start`);
    }
    if (typeof sub.text !== 'string') errors.push(`${subLabel}.text must be a string`);
    if (sub.en !== undefined && typeof sub.en !== 'string') errors.push(`${subLabel}.en must be a string`);
    if (sub.big !== undefined && typeof sub.big !== 'boolean' && (!isFiniteNum(sub.big) || sub.big <= 0)) {
      errors.push(`${subLabel}.big must be a boolean or positive finite number`);
    }
    if (sub.tone !== undefined) checkEnum(errors, `${subLabel}.tone`, sub.tone, VALID_SUBTITLE_TONES);
    if (sub.y !== undefined && !isFiniteNum(sub.y)) errors.push(`${subLabel}.y must be a finite number`);
  });
}

const NOTE_NAME_RE = /^[A-Ga-g][#b]?-?\d$/;

function validateSfxField(errors, label, sfx) {
  if (typeof sfx === 'string') return checkEnum(errors, `${label}.sfx`, sfx, VALID_SFX_TYPES);
  if (!Array.isArray(sfx)) return errors.push(`${label}.sfx must be an array or string`);
  sfx.forEach((entry, idx) => {
    if (typeof entry === 'string') {
      checkEnum(errors, `${label}.sfx[${idx}]`, entry, VALID_SFX_TYPES);
    } else if (isPlainObject(entry)) {
      checkEnum(errors, `${label}.sfx[${idx}].type`, entry.type, VALID_SFX_TYPES);
      for (const field of ['time', 'timeSec', 'atBeat', 'atBar', 'gain']) {
        if (entry[field] !== undefined && (!isFiniteNum(entry[field]) || entry[field] < 0)) {
          errors.push(`${label}.sfx[${idx}].${field} must be a non-negative finite number`);
        }
      }
      for (const field of ['durationSec', 'duration']) {
        if (entry[field] !== undefined && (!isFiniteNum(entry[field]) || entry[field] <= 0)) {
          errors.push(`${label}.sfx[${idx}].${field} must be a positive finite number`);
        }
      }
      if (entry.rotate !== undefined && typeof entry.rotate !== 'boolean') {
        errors.push(`${label}.sfx[${idx}].rotate must be a boolean`);
      }
      if (entry.key !== undefined) {
        checkEnum(errors, `${label}.sfx[${idx}].key`, entry.key, VALID_MUSIC_KEYS);
      }
      if (entry.note !== undefined) {
        const okNum = isFiniteNum(entry.note) && Number.isInteger(entry.note);
        const okStr = typeof entry.note === 'string' && NOTE_NAME_RE.test(entry.note.trim());
        if (!okNum && !okStr) {
          errors.push(`${label}.sfx[${idx}].note must be a pitch string (e.g. "F4", "C5") or integer scale degree`);
        }
      }
    } else {
      errors.push(`${label}.sfx[${idx}] must be a valid SFX string or { time?, type, gain? } object`);
    }
  });
}

function validateHushField(errors, label, hush) {
  const list = Array.isArray(hush) ? hush : isPlainObject(hush) ? [hush] : null;
  if (!list) {
    errors.push(`${label}.hush must be an object { timeSec, durationSec? } or an array of hush entries`);
    return;
  }
  list.forEach((entry, idx) => {
    const hLabel = Array.isArray(hush) ? `${label}.hush[${idx}]` : `${label}.hush`;
    if (!isPlainObject(entry)) {
      errors.push(`${hLabel} must be an object`);
      return;
    }
    for (const field of ['timeSec', 'time', 'atBeat', 'atBar']) {
      if (entry[field] !== undefined && (!isFiniteNum(entry[field]) || entry[field] < 0)) {
        errors.push(`${hLabel}.${field} must be a non-negative finite number`);
      }
    }
    for (const field of ['durationSec', 'duration']) {
      if (entry[field] !== undefined && (!isFiniteNum(entry[field]) || entry[field] <= 0)) {
        errors.push(`${hLabel}.${field} must be a positive finite number`);
      }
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
    if (meta.bpm !== undefined && (!isFiniteNum(meta.bpm) || meta.bpm < 20 || meta.bpm > 300)) {
      errors.push(`meta.bpm must be a finite number between 20 and 300 (got ${meta.bpm})`);
    }
    if (meta.beatOffset !== undefined && (!isFiniteNum(meta.beatOffset) || meta.beatOffset < 0)) {
      errors.push(`meta.beatOffset must be a non-negative finite number (got ${meta.beatOffset})`);
    }
    if (meta.bgmFile !== undefined) validateBgmFileField(errors, meta.bgmFile);
    if (meta.bgmOffset !== undefined && (!isFiniteNum(meta.bgmOffset) || meta.bgmOffset < 0)) {
      errors.push(`meta.bgmOffset must be a non-negative finite number (got ${meta.bgmOffset})`);
    }
    if (meta.bgmGain !== undefined && (!isFiniteNum(meta.bgmGain) || meta.bgmGain < 0 || meta.bgmGain > 2)) {
      errors.push(`meta.bgmGain must be a finite number between 0 and 2 (got ${meta.bgmGain})`);
    }
    if (meta.cinema !== undefined) validateCinemaField(errors, meta.cinema);
    if (meta.motionBlur !== undefined) validateMotionBlurField(errors, 'meta.motionBlur', meta.motionBlur);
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
    if (scene.beats !== undefined && (!isFiniteNum(scene.beats) || scene.beats <= 0)) {
      errors.push(`${label}.beats must be a positive finite number (got ${scene.beats})`);
    }
    validateDescriptors(errors, scene, label, { enums: SCENE_ENUMS, strings: ['voiceover'] });
    if (scene.transitionOptions !== undefined) validateTransitionOptionsField(errors, label, scene.transitionOptions);
    if (scene.motionBlur !== undefined) validateMotionBlurField(errors, `${label}.motionBlur`, scene.motionBlur);
    if (scene.videoPlate !== undefined) validateVideoPlateField(errors, label, scene.videoPlate);
    if (scene.sfx !== undefined) validateSfxField(errors, label, scene.sfx);
    if (scene.hush !== undefined) validateHushField(errors, label, scene.hush);
    if (scene.caption !== undefined && typeof scene.caption !== 'string' && scene.caption !== false) {
      errors.push(`${label}.caption must be a string or false`);
    }
    if (scene.subtitles !== undefined) validateSubtitlesField(errors, label, scene.subtitles);
    if (scene.props !== undefined && !isPlainObject(scene.props)) errors.push(`${label}.props must be an object`);
    if (isPlainObject(scene.props) && scene.props.textMotion !== undefined) {
      validateTextMotionField(errors, `${label}.props.textMotion`, scene.props.textMotion);
    }
    if (scene.type === 'custom') {
      validateCustomProps(errors, label, scene.props);
    }
    if (scene.type === 'montage') {
      const cards = isPlainObject(scene.props) ? scene.props.cards : undefined;
      if (!Array.isArray(cards) || cards.length === 0) {
        errors.push(`${label}.props.cards must be a non-empty array for montage scenes`);
      } else {
        cards.forEach((card, cardIdx) => {
          if (!isPlainObject(card)) return;
          for (const field of ['beats', 'weight']) {
            if (card[field] !== undefined && (!isFiniteNum(card[field]) || card[field] <= 0)) {
              errors.push(`${label}.props.cards[${cardIdx}].${field} must be a positive finite number (got ${card[field]})`);
            }
          }
          if (card.textMotion !== undefined) {
            validateTextMotionField(errors, `${label}.props.cards[${cardIdx}].textMotion`, card.textMotion);
          }
        });
      }
    }
  });
  return { valid: errors.length === 0, errors };
}

function resolveBeatTimedSec(entry, beatGrid, sceneIndex) {
  if (isFiniteNum(entry.timeSec)) return roundTime(entry.timeSec);
  if (isFiniteNum(entry.time)) return roundTime(entry.time);
  if (isFiniteNum(entry.atBar)) {
    return (entry.absolute || sceneIndex === 0)
      ? beatGrid.bar(entry.atBar)
      : roundTime(entry.atBar * (60 / beatGrid.bpm) * 4);
  }
  if (isFiniteNum(entry.atBeat)) {
    return (entry.absolute || sceneIndex === 0)
      ? beatGrid.beat(entry.atBeat)
      : roundTime(entry.atBeat * (60 / beatGrid.bpm));
  }
  return undefined;
}

function normalizeSfxList(rawSfx, beatGrid, sceneIndex) {
  if (typeof rawSfx === 'string') return [rawSfx];
  if (!Array.isArray(rawSfx)) return [];
  return rawSfx.map((item) => {
    if (!isPlainObject(item)) return item;
    const next = { ...item };
    const resolvedTime = resolveBeatTimedSec(item, beatGrid, sceneIndex);
    if (resolvedTime !== undefined) {
      next.time = resolvedTime;
      next.timeSec = resolvedTime;
    }
    next.rotate = item.rotate !== undefined ? Boolean(item.rotate) : true;
    const rawDur = isFiniteNum(item.durationSec) ? item.durationSec : isFiniteNum(item.duration) ? item.duration : undefined;
    if (rawDur !== undefined) {
      next.durationSec = roundTime(rawDur);
    } else if (String(item.type || '').trim().toLowerCase() === 'hush') {
      next.durationSec = 2.2;
    }
    return next;
  });
}

function normalizeHushList(rawHush, beatGrid, sceneIndex) {
  const list = Array.isArray(rawHush) ? rawHush : isPlainObject(rawHush) ? [rawHush] : null;
  if (!list) return undefined;
  return list.map((entry) => {
    const t = resolveBeatTimedSec(entry, beatGrid, sceneIndex) ?? 0;
    const rawDur = isFiniteNum(entry.durationSec) ? entry.durationSec : isFiniteNum(entry.duration) ? entry.duration : 2.2;
    const next = { time: t, timeSec: t, durationSec: roundTime(rawDur) };
    if (entry.absolute) next.absolute = true;
    return next;
  });
}

function normalizeTransitionOptions(rawOpts) {
  if (!isPlainObject(rawOpts)) return undefined;
  const out = {};
  if (isFiniteNum(rawOpts.durationSec)) out.durationSec = roundTime(rawOpts.durationSec);
  if (typeof rawOpts.axis === 'string' && rawOpts.axis.trim() !== '') out.axis = rawOpts.axis.trim();
  if (typeof rawOpts.direction === 'string' && rawOpts.direction.trim() !== '') out.direction = rawOpts.direction.trim();
  if (isFiniteNum(rawOpts.blurPx)) out.blurPx = roundTime(rawOpts.blurPx);
  if (isFiniteNum(rawOpts.scale)) out.scale = roundTime(rawOpts.scale);
  if (typeof rawOpts.cutMidMotion === 'boolean') out.cutMidMotion = rawOpts.cutMidMotion;
  if (isFiniteNum(rawOpts.velocity)) out.velocity = roundTime(rawOpts.velocity);
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeMotionBlur(rawMb, baseDefaults = DEFAULT_MOTION_BLUR) {
  if (rawMb === undefined) return { ...baseDefaults };
  if (typeof rawMb === 'boolean') {
    return { ...baseDefaults, enabled: rawMb };
  }
  if (!isPlainObject(rawMb)) return { ...baseDefaults };
  return {
    enabled: rawMb.enabled !== undefined ? Boolean(rawMb.enabled) : true,
    samples: isFiniteNum(rawMb.samples) ? Math.round(rawMb.samples) : baseDefaults.samples,
    shutterAngle: isFiniteNum(rawMb.shutterAngle) ? roundTime(rawMb.shutterAngle) : baseDefaults.shutterAngle,
    transitionsOnly: rawMb.transitionsOnly !== undefined ? Boolean(rawMb.transitionsOnly) : baseDefaults.transitionsOnly,
  };
}

function normalizeVideoPlate(rawPlate, baseDir) {
  if (rawPlate === undefined) return undefined;
  const obj = typeof rawPlate === 'string' ? { src: rawPlate } : rawPlate;
  if (!isPlainObject(obj) || typeof obj.src !== 'string') return undefined;
  const cleanSrc = obj.src.trim().replace(/\\/g, '/');
  const resolvedBase = path.resolve(baseDir || process.cwd());
  const resolvedSrc = path.resolve(resolvedBase, cleanSrc);
  if (!isInsideDir(resolvedBase, resolvedSrc)) {
    throw new Error(`Invalid videoPlate.src "${obj.src}": resolved path escapes base directory`);
  }
  return {
    src: cleanSrc,
    resolvedSrc,
    startSec: isFiniteNum(obj.startSec) ? roundTime(obj.startSec) : DEFAULT_VIDEO_PLATE.startSec,
    opacity: isFiniteNum(obj.opacity) ? roundTime(obj.opacity) : DEFAULT_VIDEO_PLATE.opacity,
    blurPx: isFiniteNum(obj.blurPx) ? roundTime(obj.blurPx) : DEFAULT_VIDEO_PLATE.blurPx,
    brightness: isFiniteNum(obj.brightness) ? roundTime(obj.brightness) : DEFAULT_VIDEO_PLATE.brightness,
    contrast: isFiniteNum(obj.contrast) ? roundTime(obj.contrast) : DEFAULT_VIDEO_PLATE.contrast,
    fit: typeof obj.fit === 'string' && VALID_VIDEO_PLATE_FITS.includes(obj.fit) ? obj.fit : DEFAULT_VIDEO_PLATE.fit,
    vignette: isFiniteNum(obj.vignette) ? roundTime(obj.vignette) : DEFAULT_VIDEO_PLATE.vignette,
  };
}

export function normalizeStoryboard(raw, { baseDir = process.cwd(), aspect, fps, theme, bgm, style, noBgm = false, motionBlur } = {}) {
  if (!isPlainObject(raw)) throw new Error('Invalid storyboard: root must be a plain object');
  const metaOverrides = Object.fromEntries(
    Object.entries({ aspect, fps, theme, bgm, style })
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => [k, k === 'fps' ? Number(v) : v]),
  );
  if (motionBlur !== undefined) {
    if (motionBlur === true && isPlainObject(raw.meta?.motionBlur)) {
      metaOverrides.motionBlur = { ...raw.meta.motionBlur, enabled: true };
    } else {
      metaOverrides.motionBlur = motionBlur;
    }
  }
  const hasOverrides = Object.keys(metaOverrides).length > 0 || noBgm === true;
  const mergedMeta = raw.meta === undefined
    ? { ...metaOverrides }
    : isPlainObject(raw.meta)
      ? { ...raw.meta, ...metaOverrides }
      : raw.meta;
  if (noBgm === true && isPlainObject(mergedMeta)) {
    mergedMeta.bgm = 'none';
    delete mergedMeta.bgmFile;
  }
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
  const resolvedBgm = m.bgm ?? DEFAULT_META.bgm;
  const resolvedBpm = resolveEffectiveBpm(m.bpm, resolvedBgm);
  const resolvedCutOnBeat = m.cutOnBeat !== undefined ? m.cutOnBeat : m.pace !== undefined;
  const resolvedBeatOffset = isFiniteNum(m.beatOffset) && m.beatOffset > 0 ? roundTime(m.beatOffset) : 0;
  const beatGrid = createBeatGrid(resolvedBpm, resolvedBeatOffset);
  const cinemaActive = m.cinema === true || isPlainObject(m.cinema);
  let normalizedCinema = null;
  if (cinemaActive) {
    const rawCinema = isPlainObject(m.cinema) ? m.cinema : {};
    const world = rawCinema.world ?? 'vibe-nocturne';
    const worldDef = CINEMA_WORLD_DEFAULTS[world] || CINEMA_WORLD_DEFAULTS['vibe-nocturne'];
    normalizedCinema = {
      world,
      halation: rawCinema.halation !== undefined ? rawCinema.halation : worldDef.halation,
      grain: rawCinema.grain !== undefined ? rawCinema.grain : worldDef.grain,
      vignette: rawCinema.vignette !== undefined ? rawCinema.vignette : worldDef.vignette,
      warm: rawCinema.warm !== undefined ? rawCinema.warm : worldDef.warm,
      seriesTag: typeof rawCinema.seriesTag === 'string' ? rawCinema.seriesTag : 'VIBE 知识大赏',
      monitorHud: Boolean(rawCinema.monitorHud === true || m.hudStyle === 'cinema-monitor'),
    };
  }
  const meta = {
    ...Object.fromEntries(Object.entries(DEFAULT_META).map(([k, v]) => [k, m[k] ?? v])),
    title: m.title ?? (typeof raw.title === 'string' ? raw.title : DEFAULT_META.title),
    width: preset.width,
    height: preset.height,
    style: m.style ?? DEFAULT_STYLE_BY_THEME[resolvedTheme] ?? 'kinetic-neon',
    bpm: resolvedBpm,
    cutOnBeat: resolvedCutOnBeat,
  };
  for (const optKey of ['bgPattern', 'captionStyle', 'hudStyle', 'pace']) {
    if (m[optKey] !== undefined) meta[optKey] = m[optKey];
  }
  if (m.beatOffset !== undefined) meta.beatOffset = resolvedBeatOffset;
  if (m.snapSubtitlesToBeat !== undefined) meta.snapSubtitlesToBeat = m.snapSubtitlesToBeat;
  if (m.chapterTag !== undefined) meta.chapterTag = m.chapterTag === true;
  if (m.bgmFile !== undefined) meta.bgmFile = m.bgmFile.trim();
  if (m.bgmOffset !== undefined) meta.bgmOffset = roundTime(m.bgmOffset);
  if (m.bgmGain !== undefined) meta.bgmGain = m.bgmGain;
  if (normalizedCinema) {
    meta.cinema = normalizedCinema;
    if (m.showProgress === undefined) meta.showProgress = false;
    if (m.showWaveform === undefined) meta.showWaveform = false;
    if (m.captionStyle === undefined) {
      meta.captionStyle = (CINEMA_WORLD_DEFAULTS[normalizedCinema.world] || CINEMA_WORLD_DEFAULTS['vibe-nocturne']).captionStyle;
    }
  } else if (m.cinema === false) {
    meta.cinema = false;
  }
  meta.motionBlur = normalizeMotionBlur(m.motionBlur, DEFAULT_MOTION_BLUR);

  const beatDur = 60 / resolvedBpm;
  const paceProfile = getPaceProfile(meta.pace);
  const usedIds = new Set();
  const normalizedScenes = raw.scenes.map((scene, index) => {
    let id = typeof scene.id === 'string' && scene.id.trim() !== ''
      ? scene.id.trim()
      : `scene-${String(index + 1).padStart(2, '0')}`;
    while (usedIds.has(id)) id = `${id}-${index + 1}`;
    usedIds.add(id);

    const sceneOffset = index === 0 ? resolvedBeatOffset : 0;
    const hasExplicitBeats = isFiniteNum(scene.beats) && scene.beats > 0;
    const hasExplicitDur = isFiniteNum(scene.duration) && scene.duration > 0;
    const montageBeats = !hasExplicitBeats && !hasExplicitDur && scene.type === 'montage' && isPlainObject(scene.props)
      ? computeMontageTotalBeats(scene.props.cards)
      : null;

    let duration;
    if (hasExplicitBeats) {
      duration = roundTime(scene.beats * beatDur);
    } else if (montageBeats !== null) {
      duration = roundTime(montageBeats * beatDur);
    } else if (hasExplicitDur) {
      duration = resolvedCutOnBeat
        ? snapDurationToBeat(scene.duration, { bpm: resolvedBpm, pace: meta.pace, mode: 'nearest', offset: sceneOffset })
        : roundTime(scene.duration);
    } else if (resolvedCutOnBeat || meta.pace !== undefined) {
      duration = roundTime(sceneOffset + paceProfile.defaultBeats * beatDur);
    } else {
      duration = DEFAULT_SCENE_DURATION;
    }

    const voiceover = typeof scene.voiceover === 'string' ? scene.voiceover.trim() : '';
    const caption = scene.caption === false ? '' : typeof scene.caption === 'string' ? scene.caption : voiceover;
    const normalizedScene = {
      id, type: scene.type, layout: scene.layout ?? 'center', duration, start: 0, end: 0,
      transition: scene.transition ?? (index === 0 ? 'none' : 'pop-zoom'),
      sfx: normalizeSfxList(scene.sfx, beatGrid, index), voiceover, caption,
      props: isPlainObject(scene.props) ? structuredClone(scene.props) : {},
    };
    const transitionOptions = normalizeTransitionOptions(scene.transitionOptions);
    if (transitionOptions) normalizedScene.transitionOptions = transitionOptions;
    if (scene.motionBlur !== undefined) {
      normalizedScene.motionBlur = normalizeMotionBlur(scene.motionBlur, meta.motionBlur);
    }
    const videoPlate = normalizeVideoPlate(scene.videoPlate, baseDir);
    if (videoPlate) normalizedScene.videoPlate = videoPlate;
    if (typeof scene.world === 'string' && scene.world.trim() !== '') normalizedScene.world = scene.world.trim();
    const normalizedHush = normalizeHushList(scene.hush, beatGrid, index);
    if (normalizedHush) normalizedScene.hush = normalizedHush;
    if (hasExplicitBeats) normalizedScene.beats = roundTime(scene.beats);
    if (Array.isArray(scene.subtitles)) {
      normalizedScene.subtitles = scene.subtitles.map((sub) => {
        const sVal = roundTime(sub.start !== undefined ? sub.start : sub.startSec);
        const eVal = roundTime(sub.end !== undefined ? sub.end : sub.endSec);
        const entry = { start: sVal, end: eVal, startSec: sVal, endSec: eVal, text: sub.text };
        if (sub.en !== undefined) entry.en = sub.en;
        if (sub.big !== undefined) entry.big = sub.big;
        if (sub.tone !== undefined) entry.tone = sub.tone;
        if (sub.y !== undefined) entry.y = sub.y;
        return entry;
      });
    }
    return normalizedScene;
  });
  const timeline = buildTimeline(normalizedScenes);
  if (meta.snapSubtitlesToBeat === true) {
    for (const sc of timeline.scenes) {
      if (!Array.isArray(sc.subtitles) || sc.subtitles.length === 0) continue;
      sc.subtitles = sc.subtitles.map((sub) => {
        const absSnapped = beatGrid.snap(sc.start + sub.start, 0.5);
        const snappedStart = roundTime(Math.max(0, absSnapped - sc.start));
        const snappedEnd = sub.end > snappedStart + 0.05 ? sub.end : roundTime(snappedStart + Math.max(0.2, sub.end - sub.start));
        return { ...sub, start: snappedStart, startSec: snappedStart, end: snappedEnd, endSec: snappedEnd };
      });
    }
  }
  return { meta, ...timeline, baseDir: path.resolve(baseDir || process.cwd()) };
}

export function reflowTimeline(plan, voDurationMap = {}) {
  if (!plan || !Array.isArray(plan.scenes)) {
    throw new Error('reflowTimeline requires a normalized plan with a scenes array');
  }
  const meta = plan.meta || {};
  const bpm = resolveEffectiveBpm(meta.bpm, meta.bgm);
  const pace = meta.pace;
  const beatOffset = isFiniteNum(meta.beatOffset) && meta.beatOffset > 0 ? meta.beatOffset : 0;
  const getVoDuration = (id) => (voDurationMap instanceof Map ? voDurationMap.get(id) : voDurationMap?.[id]);
  const adjustedScenes = plan.scenes.map((scene, index) => {
    const voDur = getVoDuration(scene.id);
    let duration = scene.duration;
    let voDuration = scene.voDuration;
    if (isFiniteNum(voDur) && voDur > 0) {
      voDuration = roundTime(voDur);
      const required = voDur + 0.45;
      if (required > duration) {
        const beatLocked = Boolean(meta.cutOnBeat || (isFiniteNum(scene.beats) && scene.beats > 0));
        duration = beatLocked
          ? snapDurationToBeat(required, { bpm, pace, mode: 'ceil', offset: index === 0 ? beatOffset : 0 })
          : Math.ceil(required * 4 - 1e-9) / 4;
      }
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

const SUBTITLE_STRIP_MARKUP_RE = /\{!|\{|\}/g;
const SUBTITLE_PUNCT_WS_RE = /[\s，。、；：？！「」『』《》（）【】“”‘’—…·,.;:?!'"()\[\]-]/g;
const SUBTITLE_EMDASH_RE = /——|—/g;

function stripSubtitleMarkup(text) {
  return String(text ?? '').replace(SUBTITLE_STRIP_MARKUP_RE, '');
}

function countEffectiveSubtitleChars(text) {
  return Array.from(stripSubtitleMarkup(text).replace(SUBTITLE_PUNCT_WS_RE, '')).length;
}

/**
 * Static readability linter for scene.subtitles (and cinema-mode caption fallbacks).
 * Checks: (1) line length (>20 landscape / >14 portrait), (2) reading speed (>5.5 chars/s),
 * (3) intra-scene adjacent subtitle gap (<0.2s), (4) film-wide em-dash count (>3).
 */
export function lintScriptSubtitles(project) {
  const warnings = [];
  const meta = isPlainObject(project?.meta) ? project.meta : {};
  const preset = ASPECT_PRESETS[meta.aspect || DEFAULT_META.aspect] || ASPECT_PRESETS['9:16'];
  const width = isFiniteNum(meta.width) && meta.width > 0 ? meta.width : preset.width;
  const height = isFiniteNum(meta.height) && meta.height > 0 ? meta.height : preset.height;
  const isPortrait = height > width;
  const maxLineChars = isPortrait ? 14 : 20;
  const cinemaActive = meta.cinema === true || isPlainObject(meta.cinema);

  let count = 0;
  let maxCharsPerSec = 0;
  let totalChars = 0;
  let totalDur = 0;
  let emDashCount = 0;

  const scenes = Array.isArray(project?.scenes) ? project.scenes : [];
  scenes.forEach((scene, sceneIdx) => {
    if (!isPlainObject(scene)) return;
    const sceneLabel = typeof scene.id === 'string' && scene.id.trim() ? scene.id.trim() : `scene-${sceneIdx + 1}`;
    let entries = [];
    if (Array.isArray(scene.subtitles) && scene.subtitles.length > 0) {
      entries = scene.subtitles.filter(isPlainObject).map((sub) => ({
        start: isFiniteNum(sub.start) ? sub.start : (isFiniteNum(sub.startSec) ? sub.startSec : 0),
        end: isFiniteNum(sub.end) ? sub.end : (isFiniteNum(sub.endSec) ? sub.endSec : 0),
        text: typeof sub.text === 'string' ? sub.text : '',
      }));
    } else if (cinemaActive && typeof scene.caption === 'string' && scene.caption.trim() !== '') {
      const dur = isFiniteNum(scene.duration) && scene.duration > 0 ? scene.duration : DEFAULT_SCENE_DURATION;
      entries = [{ start: 0, end: dur, text: scene.caption }];
    }

    let prevEnd = null;
    entries.forEach((entry, subIdx) => {
      count += 1;
      const visible = stripSubtitleMarkup(entry.text);
      const emMatches = visible.match(SUBTITLE_EMDASH_RE);
      if (emMatches) emDashCount += emMatches.length;

      const lines = visible.split(/\r?\n/);
      let cueChars = 0;
      lines.forEach((line, lineIdx) => {
        const lineChars = countEffectiveSubtitleChars(line);
        cueChars += lineChars;
        if (lineChars > maxLineChars) {
          const lineTag = lines.length > 1 ? ` line ${lineIdx + 1}` : '';
          warnings.push(
            `[subtitle-length] scene "${sceneLabel}" subtitle #${subIdx + 1}${lineTag}: ${lineChars} chars exceeds ${isPortrait ? 'portrait' : 'landscape'} limit (${maxLineChars})`,
          );
        }
      });

      const dur = entry.end - entry.start;
      if (dur > 0 && cueChars > 0) {
        const cps = cueChars / dur;
        if (cps > maxCharsPerSec) maxCharsPerSec = cps;
        totalChars += cueChars;
        totalDur += dur;
        if (cps > 5.5) {
          warnings.push(
            `[subtitle-speed] scene "${sceneLabel}" subtitle #${subIdx + 1}: ${cps.toFixed(2)} chars/s exceeds 5.5 chars/s (${cueChars} chars in ${dur.toFixed(2)}s)`,
          );
        }
      }

      if (prevEnd !== null) {
        const gap = entry.start - prevEnd;
        if (gap < 0.2 - 1e-6) {
          warnings.push(
            `[subtitle-gap] scene "${sceneLabel}" subtitle #${subIdx + 1}: gap ${gap.toFixed(3)}s after previous subtitle is < 0.2s`,
          );
        }
      }
      prevEnd = entry.end;
    });
  });

  if (emDashCount > 3) {
    warnings.push(`[subtitle-emdash] film uses ${emDashCount} em-dashes (——/—), exceeding limit of 3`);
  }

  return {
    warnings,
    stats: {
      count,
      maxCharsPerSec: Math.round(maxCharsPerSec * 100) / 100,
      avgCharsPerSec: totalDur > 0 ? Math.round((totalChars / totalDur) * 100) / 100 : 0,
      emDashCount,
      isPortrait,
      maxLineChars,
    },
  };
}
