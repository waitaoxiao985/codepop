// Pure deterministic rhythm-director math shared by schema (Node) and scenes (Browser/Node)

export const VALID_PACES = Object.freeze(['calm', 'standard', 'rush']);

export const BGM_DEFAULT_BPM = Object.freeze({
  'pop-128': 128,
  'cyber-120': 120,
  'lofi-88': 88,
  'arcade-136': 136,
  none: 120,
});

export const PACE_PROFILES = Object.freeze({
  calm: Object.freeze({
    snapBeats: 2,
    defaultBeats: 8,
    montageWeights: Object.freeze([1.0, 1.4, 2.0]),
  }),
  standard: Object.freeze({
    snapBeats: 1,
    defaultBeats: 6,
    montageWeights: Object.freeze([0.6, 1.0, 1.6]),
  }),
  rush: Object.freeze({
    snapBeats: 0.5,
    defaultBeats: 4,
    montageWeights: Object.freeze([0.45, 0.7, 1.35]),
  }),
});

const isPosNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
export const roundTime = (seconds) => Math.round(seconds * 10000) / 10000;

export function resolveEffectiveBpm(bpm, bgm = 'pop-128') {
  if (isPosNum(bpm)) return bpm;
  return BGM_DEFAULT_BPM[bgm] ?? 120;
}

export function getPaceProfile(pace) {
  return PACE_PROFILES[pace] || PACE_PROFILES.standard;
}

export function snapDurationToBeat(duration, { bpm = 120, pace = 'standard', mode = 'nearest', offset = 0 } = {}) {
  const safeBpm = isPosNum(bpm) ? bpm : 120;
  const profile = getPaceProfile(pace);
  const beatDur = 60 / safeBpm;
  const step = beatDur * profile.snapBeats;
  const safeOffset = typeof offset === 'number' && Number.isFinite(offset) && offset > 0 ? offset : 0;
  const target = Math.max(0, Number(duration) || 0);
  const rel = target - safeOffset;
  if (mode === 'ceil') {
    const units = Math.max(1, Math.ceil(rel / step - 1e-9));
    return roundTime(safeOffset + units * step);
  }
  const units = Math.max(1, Math.round(rel / step));
  return roundTime(safeOffset + units * step);
}

export function computeMontageTotalBeats(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  let hasExplicitBeats = false;
  let total = 0;
  for (const card of cards) {
    if (!card || typeof card !== 'object') continue;
    if (isPosNum(card.beats)) {
      hasExplicitBeats = true;
      total += card.beats;
    } else if (isPosNum(card.weight)) {
      total += card.weight;
    } else {
      total += 1;
    }
  }
  return hasExplicitBeats && total > 0 ? roundTime(total) : null;
}

/**
 * Compute deterministic contiguous timing slices for montage cards over [0, sceneDuration].
 * - If any card specifies `beats` or `weight`, shares follow explicit beats/weights and scale
 *   proportionally to `sceneDuration` (preserving breathing ratios even if VO stretches the scene).
 * - Else if `pace` is a valid pace preset, applies its breathing density cycle (`montageWeights`).
 * - Else falls back to equal weights (100% backwards-compatible).
 */
export function computeMontageSchedule(cards, sceneDuration, { pace } = {}) {
  const list = Array.isArray(cards) ? cards : [];
  const count = list.length;
  const totalDur = Math.max(0.1, Number(sceneDuration) || 0.1);
  if (count === 0) return [];

  const hasExplicit = list.some((c) => c && typeof c === 'object' && (isPosNum(c.beats) || isPosNum(c.weight)));
  const pattern = pace && PACE_PROFILES[pace] ? PACE_PROFILES[pace].montageWeights : null;

  const weights = list.map((card, i) => {
    if (hasExplicit) {
      if (card && typeof card === 'object') {
        if (isPosNum(card.beats)) return card.beats;
        if (isPosNum(card.weight)) return card.weight;
      }
      return 1;
    }
    if (pattern) return pattern[i % pattern.length];
    return 1;
  });

  const sumW = weights.reduce((acc, w) => acc + w, 0) || count;
  let cursor = 0;
  return weights.map((w, index) => {
    const start = cursor;
    const isLast = index === count - 1;
    const end = isLast ? totalDur : cursor + (totalDur * w) / sumW;
    cursor = end;
    return {
      index,
      weight: w,
      start: roundTime(start),
      end: roundTime(end),
      duration: roundTime(Math.max(0.001, end - start)),
    };
  });
}

export function pickMontageSlice(schedule, lt) {
  if (!Array.isArray(schedule) || schedule.length === 0) {
    return { index: 0, slice: { index: 0, start: 0, end: 0.1, duration: 0.1, weight: 1 }, cardLt: 0, cardProgress: 0 };
  }
  const totalEnd = schedule[schedule.length - 1].end;
  const t = Math.min(totalEnd, Math.max(0, Number(lt) || 0));
  let idx = schedule.length - 1;
  for (let i = 0; i < schedule.length - 1; i++) {
    if (t < schedule[i].end - 1e-9) {
      idx = i;
      break;
    }
  }
  const slice = schedule[idx];
  const cardLt = Math.min(slice.duration, Math.max(0, t - slice.start));
  const cardProgress = Math.min(1, Math.max(0, cardLt / Math.max(0.001, slice.duration)));
  return { index: idx, slice, cardLt, cardProgress };
}
