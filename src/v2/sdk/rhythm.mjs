// CodePop v2 neutral SDK — pure 4/4 beat-grid math. No BGM style or BPM bias:
// the agent chooses any bpm (or none). Shared by Node and browser.

const isPosNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
export const roundTime = (seconds) => Math.round(seconds * 10000) / 10000;

const BEAT_GRID_UNITS = Object.freeze({ bar: 4, half: 2, beat: 1, e8: 0.5 });

/**
 * Deterministic 4/4 beat grid. 1 bar = 4 beats; half(n) = n half-bars; e8(n) = n eighths.
 */
export function createBeatGrid(bpm, beatOffset = 0) {
  const safeBpm = isPosNum(bpm) ? bpm : 120;
  const safeOffset = typeof beatOffset === 'number' && Number.isFinite(beatOffset) && beatOffset > 0
    ? roundTime(beatOffset) : 0;
  const beatSecRaw = 60 / safeBpm;
  const barSecRaw = beatSecRaw * 4;
  const beat = (n = 0) => roundTime(safeOffset + (Number(n) || 0) * beatSecRaw);
  const bar = (n = 0) => beat((Number(n) || 0) * 4);
  const half = (n = 1) => beat((Number(n) || 0) * 2);
  const e8 = (n = 1) => beat((Number(n) || 0) * 0.5);
  const at = (n = 0, unit = 'beat') => {
    const mul = BEAT_GRID_UNITS[unit];
    return beat((Number(n) || 0) * (mul !== undefined ? mul : 1));
  };
  const beatIndex = (timeSec) => Math.max(0, Math.floor(((Number(timeSec) || 0) - safeOffset) / beatSecRaw + 1e-9));
  const barIndex = (timeSec) => Math.floor(beatIndex(timeSec) / 4);
  const beatInBar = (timeSec) => beatIndex(timeSec) % 4;
  const phase = (timeSec) => {
    const rel = Math.max(0, (Number(timeSec) || 0) - safeOffset);
    return (rel / beatSecRaw) % 1;
  };
  const nearestBeat = (timeSec) => beat(Math.round(((Number(timeSec) || 0) - safeOffset) / beatSecRaw));
  const nextBeat = (timeSec) => {
    const idx = Math.floor(((Number(timeSec) || 0) - safeOffset) / beatSecRaw + 1e-9);
    return beat(idx + 1);
  };
  return Object.freeze({
    bpm: safeBpm, beatOffset: safeOffset,
    beatSec: roundTime(beatSecRaw), barSec: roundTime(barSecRaw),
    beat, bar, half, e8, at, beatIndex, barIndex, beatInBar, phase, nearestBeat, nextBeat,
  });
}

export function beatProgress(timeSec, startSec, durationBeats, grid) {
  const durSec = (Number(durationBeats) || 1) * grid.beatSec;
  if (durSec <= 0) return 1;
  const t = ((Number(timeSec) || 0) - (Number(startSec) || 0)) / durSec;
  return Math.max(0, Math.min(1, t));
}

export function beatPulse(timeSec, grid, { attack = 0.07, decay = 0.32 } = {}) {
  const ph = grid.phase(timeSec) * grid.beatSec;
  if (ph < attack) return ph / Math.max(0.001, attack);
  const d = (ph - attack) / Math.max(0.001, decay);
  return Math.max(0, 1 - d * d);
}

export function phraseProgress(timeSec, grid, phraseBars = 4) {
  const bars = Math.max(1, Number(phraseBars) || 4);
  const phraseSec = grid.barSec * bars;
  const rel = Math.max(0, (Number(timeSec) || 0) - grid.beatOffset);
  return (rel % phraseSec) / phraseSec;
}

export function quantizeToBeatGrid(timeSec, grid, snapBeats = 1) {
  const step = Math.max(0.25, Number(snapBeats) || 1) * grid.beatSec;
  const rel = Math.max(0, (Number(timeSec) || 0) - grid.beatOffset);
  return roundTime(grid.beatOffset + Math.round(rel / step) * step);
}
