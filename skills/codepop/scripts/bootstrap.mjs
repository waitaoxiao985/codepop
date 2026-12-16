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

// Minimal POSIX ustar extractor (npm tarballs): no system tar/git needed.
export function extractTarGz(buf, destDir) {
  const tar = zlib.gunzipSync(buf);
  let off = 0;
  while (off + 512 <= tar.length) {
    const header = tar.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const size = parseInt(header.subarray(124, 136).toString('utf8').trim() || '0', 8) || 0;
    const type = String.fromCharCode(header[156] || 48);
    const full = prefix ? `${prefix}/${name}` : name;
    const rel = full.replace(/^package\//, '');
    off += 512;
    if (rel && !rel.includes('..') && (type === '0' || type === '\0')) {
      const dest = path.join(destDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, tar.subarray(off, off + size));
    }
    off += Math.ceil(size / 512) * 512;
  }
}

async function fetchFromNpm(pinned, cacheDir, env, log) {
  if (!pinned || env.CODEPOP_BOOTSTRAP_SOURCE === 'git') return null;
  const registry = (env.CODEPOP_NPM_REGISTRY || 'https://registry.npmjs.org').replace(/\/$/, '');
  const url = `${registry}/@waitaoxiao985%2fcodepop/-/codepop-${pinned}.tgz`;
  log(`Fetching CodePop engine v${pinned} from npm (${url}) ...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`npm tarball ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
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
