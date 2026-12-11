// CodePop v2 neutral SDK — deterministic randomness (no Math.random()).
// Self-contained so it resolves both in the browser (via import map) and in Node tests.

/** Deterministic hash-based pseudo-random in [0, 1) from a numeric seed. */
export function seededRandom(seed = 0) {
  let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
}

/** Create an isolated, reproducible PRNG stream (mulberry32). */
export function createRng(seed = 1) {
  let state = (Math.floor(Math.abs(Number(seed) || 1)) % 2147483647) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
