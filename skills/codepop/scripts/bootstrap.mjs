#!/usr/bin/env node
// CodePop Skill bootstrap — locate (or fetch) the CodePop engine so an agent
// that only has this skill installed can still run the CLI.
//
// Resolution order:
//   1. $CODEPOP_HOME (a checkout containing bin/codepop.mjs)
//   2. This skill living inside a CodePop repo (../../bin/codepop.mjs)
//   3. `codepop` on PATH
//   4. Cached clone at ~/.cache/codepop/engine (cloned on first use,
//      pinned to the skill's VERSION tag when available)
//
// Usage: node scripts/bootstrap.mjs [--json] [--update] [--version X.Y.Z] [--doctor]
// As a library: import { locateEngine, runEngine } from './bootstrap.mjs'

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_REPO = 'https://github.com/waitaoxiao985/codepop.git';

function readSkillVersion() {
  try {
    const v = fs.readFileSync(path.join(SKILL_DIR, 'VERSION'), 'utf8').trim();
    if (/^\d+\.\d+\.\d+/.test(v)) return v;
  } catch { /* fall through */ }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, '..', '..', 'package.json'), 'utf8'));
    if ((pkg.name === 'codepop' || pkg.name === '@waitaoxiao985/codepop') && pkg.version) return pkg.version;
  } catch { /* fall through */ }
  return null;
}

function engineAt(dir, source) {
  if (!dir) return null;
  const cliPath = path.join(dir, 'bin', 'codepop.mjs');
  if (!fs.existsSync(cliPath)) return null;
  let version = null;
  try {
    version = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || null;
  } catch { /* version stays null */ }
  return { engineDir: dir, cliPath, version, source };
}

function git(args, cwd) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return { ok: res.status === 0, stdout: res.stdout || '', stderr: res.stderr || '' };
}

const FETCH_TIMEOUT_MS = 15_000;
const DEFAULT_REGISTRY = 'https://registry.npmjs.org';

function normalizeRegistry(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\/+$/, '');
}

/**
 * Resolve the npm registry, in order: $CODEPOP_NPM_REGISTRY,
 * $npm_config_registry, `registry=` in ~/.npmrc, then the public registry.
 * `homeDir` is injectable for tests; pass null to skip the .npmrc lookup.
 */
export function resolveRegistry(env = process.env, homeDir = os.homedir()) {
  const fromEnv = normalizeRegistry(env?.CODEPOP_NPM_REGISTRY)
    || normalizeRegistry(env?.npm_config_registry);
  if (fromEnv) return fromEnv;
  if (homeDir) {
    try {
      const npmrc = fs.readFileSync(path.join(homeDir, '.npmrc'), 'utf8');
      let found = '';
      for (const line of npmrc.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;
        const eq = trimmed.indexOf('=');
        if (eq < 0) continue;
        // Only the plain `registry=` key; scoped `@scope:registry=` and
        // auth lines like `//host/:_authToken=` do not count here.
        if (trimmed.slice(0, eq).trim().toLowerCase() !== 'registry') continue;
        found = normalizeRegistry(trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '')) || found;
      }
      if (found) return found;
    } catch { /* no readable .npmrc: fall through to the default */ }
  }
  return DEFAULT_REGISTRY;
}

/**
 * Verify a buffer against an npm `dist.integrity` value (`sha512-<base64>`).
 * Returns true on match; throws on mismatch or an unsupported/missing value.
 */
export function verifyIntegrity(buf, integrity) {
  if (!integrity || typeof integrity !== 'string') {
    throw new Error('npm tarball integrity missing');
  }
  const token = integrity.trim().split(/\s+/).find((t) => t.startsWith('sha512-'));
  if (!token) throw new Error(`unsupported npm tarball integrity: ${integrity}`);
  const expected = Buffer.from(token.slice('sha512-'.length).split('?')[0]);
  const actual = Buffer.from(crypto.createHash('sha512').update(buf).digest('base64'));
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    throw new Error('npm tarball integrity mismatch (sha512)');
  }
  return true;
}

async function fetchWithTimeout(url) {
  return fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
}

function unsafeTarEntry(full, reason) {
  return new Error(`unsafe tar entry ${JSON.stringify(full)}: ${reason}`);
}

// Validate one tar entry path and resolve it inside destRoot. Returns
// { rel, dest }, or null for the archive root itself (e.g. `package/`).
// Throws on `..` segments, absolute/drive paths, or anything that would
// normalize to a location outside destRoot.
function resolveTarEntryDest(full, destRoot) {
  if (full.startsWith('/') || full.startsWith('\\') || /^[a-zA-Z]:/.test(full)) {
    throw unsafeTarEntry(full, 'absolute paths are not allowed');
  }
  // Treat backslashes as separators too, so `..\..\evil` cannot slip
  // through on Windows where `\` separates path components.
  const segments = full.replace(/\\/g, '/').split('/');
  if (segments.some((s) => s === '..')) {
    throw unsafeTarEntry(full, '".." path segments are not allowed');
  }
  let relSegments = segments.filter((s) => s && s !== '.');
  if (relSegments[0] === 'package') relSegments = relSegments.slice(1);
  if (!relSegments.length) return null;
  if (/^[a-zA-Z]:/.test(relSegments[0])) {
    throw unsafeTarEntry(full, 'absolute paths are not allowed');
  }
  const dest = path.resolve(destRoot, ...relSegments);
  if (dest !== destRoot && !dest.startsWith(destRoot + path.sep)) {
    throw unsafeTarEntry(full, 'path escapes the destination directory');
  }
  return { rel: relSegments.join('/'), dest };
}

// Refuse to write through a pre-existing symlink below destRoot (a tarball
// cannot create one — link entries are rejected — but the destination may
// already contain one).
function assertNoSymlinkBelow(destRoot, dest) {
  const rel = path.relative(destRoot, dest);
  if (!rel) return;
  let cur = destRoot;
  for (const seg of rel.split(path.sep)) {
    cur = path.join(cur, seg);
    let stat;
    try { stat = fs.lstatSync(cur); } catch { return; }
    if (stat.isSymbolicLink()) {
      throw new Error(`unsafe tar entry: refusing to write through symbolic link ${cur}`);
    }
  }
}

// Minimal POSIX ustar extractor (npm tarballs): no system tar/git needed.
// Every entry is validated before anything is written, so a malicious
// archive leaves the destination untouched instead of half-extracted.
export function extractTarGz(buf, destDir) {
  const tar = zlib.gunzipSync(buf);
  const destRoot = path.resolve(destDir);
  const dirs = [];
  const files = [];
  let off = 0;
  while (off + 512 <= tar.length) {
    const header = tar.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const sizeText = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    if (sizeText && !/^[0-7]+$/.test(sizeText)) {
      throw unsafeTarEntry(name, `invalid size field ${JSON.stringify(sizeText)}`);
    }
    const size = sizeText ? parseInt(sizeText, 8) : 0;
    const type = String.fromCharCode(header[156] || 48);
    const linkname = header.subarray(157, 257).toString('utf8').replace(/\0.*$/, '');
    const full = prefix ? `${prefix}/${name}` : name;
    off += 512;
    if (off + size > tar.length) throw unsafeTarEntry(full, 'truncated archive');
    const data = tar.subarray(off, off + size);
    off += Math.ceil(size / 512) * 512;

    if (type === '1' || type === '2') {
      const kind = type === '1' ? 'hard link' : 'symbolic link';
      throw unsafeTarEntry(full, `${kind} entries are not allowed (link target ${JSON.stringify(linkname)})`);
    }
    // PAX extended/global headers carry metadata only and are never
    // written; the following file entry's own header path is what gets
    // validated and used.
    if (type === 'x' || type === 'g') continue;
    const resolved = resolveTarEntryDest(full, destRoot);
    if (!resolved) continue;
    if (type === '5') dirs.push(resolved);
    else if (type === '0' || type === '\0' || type === '7') files.push({ ...resolved, data });
    else throw unsafeTarEntry(full, `unsupported entry type ${JSON.stringify(type)}`);
  }

  fs.mkdirSync(destRoot, { recursive: true });
  for (const dir of dirs) {
    assertNoSymlinkBelow(destRoot, dir.dest);
    fs.mkdirSync(dir.dest, { recursive: true });
    assertNoSymlinkBelow(destRoot, dir.dest);
  }
  for (const file of files) {
    assertNoSymlinkBelow(destRoot, file.dest);
    fs.mkdirSync(path.dirname(file.dest), { recursive: true });
    assertNoSymlinkBelow(destRoot, file.dest);
    fs.writeFileSync(file.dest, file.data);
  }
  if (process.platform !== 'win32') {
    const bin = [...files].reverse().find((f) => f.rel === 'bin/codepop.mjs');
    if (bin) fs.chmodSync(bin.dest, 0o755);
  }
}

async function fetchFromNpm(pinned, cacheDir, env, log) {
  if (!pinned || env.CODEPOP_BOOTSTRAP_SOURCE === 'git') return null;
  const registry = resolveRegistry(env);
  let tarballUrl = null;
  let integrity = null;
  try {
    // Prefer the packument: it names the exact tarball URL and carries the
    // sha512 integrity we verify the download against.
    const packumentUrl = `${registry}/@waitaoxiao985%2Fcodepop/${encodeURIComponent(pinned)}`;
    const res = await fetchWithTimeout(packumentUrl);
    if (!res.ok) throw new Error(`npm packument ${res.status}`);
    const packument = await res.json();
    tarballUrl = packument?.dist?.tarball || null;
    integrity = packument?.dist?.integrity || null;
    if (!tarballUrl) throw new Error('npm packument missing dist.tarball');
    const parsed = new URL(tarballUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(`npm packument tarball URL has unsupported protocol ${parsed.protocol}`);
    }
  } catch (err) {
    // Packument unavailable (mirror quirks, offline metadata, ...): fall
    // back to the conventional tarball URL. A failed tarball download or
    // integrity mismatch below still throws, and the caller then falls
    // back to a git clone.
    log(`npm packument lookup failed (${err.message}); falling back to direct tarball URL.`);
    tarballUrl = `${registry}/@waitaoxiao985%2fcodepop/-/codepop-${pinned}.tgz`;
    integrity = null;
  }
  log(`Fetching CodePop engine v${pinned} from npm (${tarballUrl}) ...`);
  const res = await fetchWithTimeout(tarballUrl);
  if (!res.ok) throw new Error(`npm tarball ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (integrity) verifyIntegrity(buf, integrity);
  const tmpDir = `${cacheDir}.tmp-${process.pid}`;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    extractTarGz(buf, tmpDir);
    if (!engineAt(tmpDir, 'npm')) throw new Error('tarball missing bin/codepop.mjs');
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
  fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.renameSync(tmpDir, cacheDir);
  return engineAt(cacheDir, 'npm');
}

export function cacheEngineDir(env = process.env) {
  if (env.CODEPOP_CACHE) return path.resolve(env.CODEPOP_CACHE);
  const base = env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return path.join(base, 'codepop', 'engine');
}

/**
 * Locate the engine, cloning it into the cache when nothing local exists.
 * Returns { engineDir, cliPath, version, source }.
 */
function guardVersion(engine, pinned, env, log) {
  if (!engine?.version || !pinned) return engine;
  const major = (v) => Number(String(v).split('.')[0]);
  if (major(engine.version) !== major(pinned) && !env.CODEPOP_ALLOW_VERSION_MISMATCH) {
    throw new Error(
      `CodePop engine v${engine.version} (via ${engine.source}) does not match skill v${pinned}. `
      + 'Update the skill (codepop install-skill) or set CODEPOP_ALLOW_VERSION_MISMATCH=1 to proceed anyway.',
    );
  }
  if (engine.version !== pinned) {
    log(`Warning: CodePop engine v${engine.version} (via ${engine.source}) differs from skill v${pinned}; run codepop install-skill to sync.`);
  }
  return engine;
}

export async function locateEngine({ update = false, version = null, repo = DEFAULT_REPO, env = process.env, log = () => {} } = {}) {
  const pinned = version || readSkillVersion();
  const guard = (engine) => guardVersion(engine, pinned, env, log);

  if (env.CODEPOP_HOME) {
    const found = engineAt(path.resolve(env.CODEPOP_HOME), 'CODEPOP_HOME');
    if (found) return guard(found);
    throw new Error(`CODEPOP_HOME=${env.CODEPOP_HOME} does not contain bin/codepop.mjs`);
  }

  const inRepo = engineAt(path.resolve(SKILL_DIR, '..', '..'), 'repo');
  if (inRepo) return guard(inRepo);

  try {
    const origin = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, '.codepop-origin.json'), 'utf8'));
    const fromOrigin = engineAt(origin.engineDir, 'origin');
    if (fromOrigin) return guard(fromOrigin);
  } catch { /* no origin stamp */ }

  const onPath = spawnSync(process.platform === 'win32' ? 'codepop.cmd' : 'codepop', ['--version'], {
    encoding: 'utf8', shell: process.platform === 'win32',
  });
  if (onPath.status === 0) {
    const m = String(onPath.stdout || '').match(/(\d+\.\d+\.\d+)/);
    return guard({ engineDir: null, cliPath: 'codepop', version: m ? m[1] : null, source: 'PATH' });
  }

  const cacheDir = cacheEngineDir(env);
  const cached = engineAt(cacheDir, 'cache');
  if (cached && !update) return guard(cached);

  if (cached && update) {
    log(`Updating cached CodePop engine at ${cacheDir} ...`);
    git(['fetch', '--tags', '--depth', '1', 'origin'], cacheDir);
    const target = pinned ? `v${pinned}` : 'origin/main';
    const co = git(['checkout', '-q', target], cacheDir);
    if (!co.ok) git(['checkout', '-q', 'origin/main'], cacheDir);
    return guard(engineAt(cacheDir, 'cache') || cached);
  }

  try {
    const fromNpm = await fetchFromNpm(pinned, cacheDir, env, log);
    if (fromNpm) return guard(fromNpm);
  } catch (err) {
    log(`npm fetch failed (${err.message}); falling back to git clone.`);
  }

  log(`Cloning CodePop engine${pinned ? ` v${pinned}` : ''} into ${cacheDir} ...`);
  fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
  // Clone into a temp sibling and rename atomically, so an interrupted
  // download never leaves a half-broken engine in the cache.
  const tmpDir = `${cacheDir}.tmp-${process.pid}`;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  const cloneArgs = ['clone', '--depth', '1'];
  if (pinned) cloneArgs.push('--branch', `v${pinned}`);
  cloneArgs.push(repo, tmpDir);
  let res = git(cloneArgs);
  if (!res.ok && pinned) {
    // Tag may not exist yet (unreleased skill); fall back to main.
    fs.rmSync(tmpDir, { recursive: true, force: true });
    res = git(['clone', '--depth', '1', repo, tmpDir]);
  }
  if (!res.ok || !engineAt(tmpDir, 'cache')) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw new Error(`Failed to clone CodePop engine from ${repo}:\n${res.stderr.trim()}\nInstall git, set CODEPOP_HOME to a checkout, or put codepop on PATH.`);
  }
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.renameSync(tmpDir, cacheDir);
  return guard(engineAt(cacheDir, 'cache'));
}

/** Run the engine CLI with inherited stdio; resolves with the exit code. */
export function runEngine(engine, args, { cwd = process.cwd(), env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const isPath = engine.cliPath === 'codepop';
    const child = isPath
      ? spawn(process.platform === 'win32' ? 'codepop.cmd' : 'codepop', args, {
        cwd, env, stdio: 'inherit', shell: process.platform === 'win32',
      })
      : spawn(process.execPath, [engine.cliPath, ...args], { cwd, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code) => resolve(code ?? 1));
  });
}

/** Run the engine CLI capturing stdout; resolves { code, stdout, stderr }. */
export function captureEngine(engine, args, { cwd = process.cwd(), env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const isPath = engine.cliPath === 'codepop';
    const child = isPath
      ? spawn(process.platform === 'win32' ? 'codepop.cmd' : 'codepop', args, {
        cwd, env, shell: process.platform === 'win32',
      })
      : spawn(process.execPath, [engine.cliPath, ...args], { cwd, env });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => { stdout += d; });
    child.stderr?.on('data', (d) => { stderr += d; });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

async function main(argv) {
  const json = argv.includes('--json');
  const update = argv.includes('--update');
  const doctor = argv.includes('--doctor');
  const vi = argv.indexOf('--version');
  const version = vi >= 0 ? argv[vi + 1] : null;
  const log = (msg) => { if (!json) console.log(msg); else console.error(msg); };
  const engine = await locateEngine({ update, version, log });
  let doctorOk = null;
  if (doctor) {
    const res = await captureEngine(engine, ['doctor', '--strict']);
    doctorOk = res.code === 0;
    if (!json) process.stdout.write(res.stdout);
  }
  const out = { ...engine, skillVersion: readSkillVersion(), ...(doctor ? { doctorOk } : {}) };
  if (json) console.log(JSON.stringify(out, null, 2));
  else console.log(`CodePop engine: ${engine.cliPath} (v${engine.version || '?'}, via ${engine.source})`);
  return doctor && !doctorOk ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (err) => { console.error(`Error: ${err.message || err}`); process.exitCode = 1; },
  );
}
