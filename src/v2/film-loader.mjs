// CodePop v2 — Code-First film loader.
// A "film" is a plain ESM module exporting mount(root, ctx) and render(timeSec, ctx, state),
// plus an optional `meta` ({ width, height, fps, duration, title }). No JSON scene slots.

import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ensureCodePopLoader } from './node-loader.mjs';

ensureCodePopLoader();

export const DEFAULT_META = Object.freeze({ width: 1920, height: 1080, fps: 30 });

const posInt = (v, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const posNum = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Throw a clear error unless the module satisfies the minimal stage contract. */
export function validateFilmModule(mod, filmPath = '<film>') {
  const name = path.basename(String(filmPath));
  if (!mod || typeof mod !== 'object') {
    throw new Error(`Film "${name}" did not export a module object.`);
  }
  if (typeof mod.mount !== 'function') {
    throw new Error(`Film "${name}" must export mount(root, ctx) — called once to build the stage.`);
  }
  if (typeof mod.render !== 'function') {
    throw new Error(`Film "${name}" must export render(timeSec, ctx, state) — a pure function of time.`);
  }
  return mod;
}

/** Merge film-declared meta with CLI overrides; duration may stay null for styleframes. */
export function resolveMeta(mod, overrides = {}, filmPath = '<film>') {
  const m = mod && typeof mod.meta === 'object' && mod.meta ? mod.meta : {};
  const width = posInt(overrides.width ?? m.width, DEFAULT_META.width);
  const height = posInt(overrides.height ?? m.height, DEFAULT_META.height);
  const fps = posInt(overrides.fps ?? m.fps, DEFAULT_META.fps);
  const duration = posNum(overrides.duration ?? m.duration, null);
  const title = String(overrides.title ?? m.title ?? path.basename(String(filmPath), '.mjs'));
  const meta = { width, height, fps, duration, title };
  // Platform physics declarations ride along so check/render/styleframe can
  // default the safe zone (and audit can honor declared intentional cuts).
  if (m.platform !== undefined) meta.platform = m.platform;
  if (m.safeZone !== undefined) meta.safeZone = m.safeZone;
  if (m.cuts !== undefined) meta.cuts = m.cuts;
  if (m.allowStaticRanges !== undefined) meta.allowStaticRanges = m.allowStaticRanges;
  return meta;
}

/**
 * Dynamically import a film module and return { module, meta, baseDir, filmPath, filmUrl }.
 * `nonce` busts Node's ESM cache (used by Studio v2 to re-read meta/audio on hot reload).
 */
export async function loadFilmModule(filmPath, overrides = {}, options = {}) {
  ensureCodePopLoader();
  const abs = path.resolve(String(filmPath));
  if (!fs.existsSync(abs)) throw new Error(`Film not found: ${abs}`);
  const nonce = options?.nonce ?? overrides?.nonce ?? null;
  const baseUrl = pathToFileURL(abs).href;
  const filmUrl = nonce != null && nonce !== '' ? `${baseUrl}?v=${encodeURIComponent(String(nonce))}` : baseUrl;
  const mod = await import(filmUrl);
  validateFilmModule(mod, abs);
  const meta = resolveMeta(mod, overrides, abs);
  return { module: mod, meta, baseDir: path.dirname(abs), filmPath: abs, filmUrl };
}
