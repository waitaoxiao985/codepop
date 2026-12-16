// Provenance: fingerprint a film's full input graph and stamp render
// artifacts with a sidecar, so audit can prove an MP4 matches its source
// (no stale-file delivery) and resume never splices frames from old code.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const posix = (p) => p.split(path.sep).join('/');

function collectInputs(entryPath) {
  const baseDir = path.dirname(path.resolve(entryPath));
  const seen = new Map();
  const queue = [path.resolve(entryPath)];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
    const buf = fs.readFileSync(file);
    seen.set(file, buf);
    if (!/\.(mjs|js)$/i.test(file)) continue;
    const src = buf.toString('utf8');
    const refs = new Set();
    for (const m of src.matchAll(/(?:from\s+|import\s*\(?\s*|export\s+[^'"]*from\s+)['"](\.[^'"]+)['"]/g)) refs.add(m[1]);
    for (const m of src.matchAll(/\b(?:src|cuesSrc)\s*:\s*['"](\.[^'"]+)['"]/g)) refs.add(m[1]);
    for (const ref of refs) {
      const resolved = path.resolve(path.dirname(file), ref);
      if (!seen.has(resolved)) queue.push(resolved);
    }
    // Dual import names ('codepop' / '@waitaoxiao985/codepop', incl. /sdk)
    // resolve to the bundled SDK; fingerprint it so SDK changes stale artifacts.
    if (/(?:from\s+|import\s*\(?\s*)['"](?:codepop|@waitaoxiao985\/codepop)(?:\/sdk)?['"]/.test(src)) {
      const sdk = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'sdk', 'index.mjs');
      if (!seen.has(sdk)) queue.push(sdk);
    }
  }
  const inputs = [...seen.entries()]
    .map(([file, buf]) => ({ path: posix(path.relative(baseDir, file)), sha256: sha256(buf) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const contentHash = sha256(Buffer.from(inputs.map((i) => `${i.path}:${i.sha256}`).join('\n')));
  return { entry: posix(path.relative(baseDir, path.resolve(entryPath))), contentHash, inputs };
}

export function fingerprintFilm(entryPath) {
  return collectInputs(entryPath);
}

export function paramsHash(params) {
  const stable = JSON.stringify(params, Object.keys(params).sort());
  return sha256(Buffer.from(stable));
}

export function sidecarPath(artifactPath) {
  return `${artifactPath}.codepop.json`;
}

export function writeSidecar(artifactPath, { filmPath, engineVersion, render = {} }) {
  const film = fingerprintFilm(filmPath);
  const artifactBuf = fs.readFileSync(artifactPath);
  const sidecar = {
    schemaVersion: 1,
    engineVersion,
    createdAt: new Date().toISOString(),
    film,
    render: { ...render, paramsHash: paramsHash(render) },
    artifact: { path: path.basename(artifactPath), size: artifactBuf.length, sha256: sha256(artifactBuf) },
  };
  const dest = sidecarPath(artifactPath);
  const tmp = `${dest}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(sidecar, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, dest);
  return sidecar;
}

export function invalidateSidecar(artifactPath) {
  try { fs.rmSync(sidecarPath(artifactPath), { force: true }); } catch { /* ignore */ }
}

/** Verify artifact+sidecar against current film source. Returns issues[]. */
export function verifyProvenance(artifactPath, filmPath, { strict = false } = {}) {
  const issues = [];
  const dest = sidecarPath(artifactPath);
  if (!fs.existsSync(dest)) {
    issues.push({
      code: 'SIDECAR_MISSING', severity: strict ? 'error' : 'warn',
      message: `No provenance sidecar (${path.basename(dest)}); cannot prove this artifact matches the film source.`,
      fix: 'Re-render with current codepop to stamp a sidecar, or pass --no-provenance.',
    });
    return issues;
  }
  let sidecar;
  try {
    sidecar = JSON.parse(fs.readFileSync(dest, 'utf8'));
  } catch {
    issues.push({ code: 'SIDECAR_INVALID', severity: 'error', message: `Provenance sidecar is not valid JSON: ${dest}`, fix: 'Re-render to regenerate it.' });
    return issues;
  }
  if (filmPath) {
    const now = fingerprintFilm(filmPath);
    if (now.contentHash !== sidecar.film?.contentHash) {
      const before = new Map((sidecar.film?.inputs || []).map((i) => [i.path, i.sha256]));
      const changed = now.inputs.filter((i) => before.get(i.path) !== i.sha256).map((i) => i.path);
      issues.push({
        code: 'STALE_ARTIFACT', severity: 'error',
        message: `Film source changed since this artifact was rendered${changed.length ? ` (${changed.join(', ')})` : ''}; the artifact is stale.`,
        fix: 'Re-render before delivering or auditing this artifact.',
      });
    }
  }
  if (fs.existsSync(artifactPath) && sidecar.artifact?.sha256) {
    const actual = sha256(fs.readFileSync(artifactPath));
    if (actual !== sidecar.artifact.sha256) {
      issues.push({
        code: 'ARTIFACT_MODIFIED', severity: 'error',
        message: 'Artifact bytes differ from its provenance sidecar (modified or replaced after render).',
        fix: 'Re-render, or restore the original artifact.',
      });
    }
  }
  return issues;
}

/** Resume guard: returns true if existing frames may be reused. */
export function resumeGuard(resumeDir, { filmPath, engineVersion, render = {} }) {
  const stampPath = path.join(resumeDir, '.codepop-resume.json');
  const film = fingerprintFilm(filmPath);
  const stamp = { filmHash: film.contentHash, paramsHash: paramsHash(render), engineVersion };
  let reusable = false;
  try {
    const prev = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
    reusable = prev.filmHash === stamp.filmHash
      && prev.paramsHash === stamp.paramsHash
      && prev.engineVersion === stamp.engineVersion;
  } catch { reusable = false; }
  if (!reusable) {
    // Clear stale frames so old and new code never splice into one film.
    for (const name of fs.existsSync(resumeDir) ? fs.readdirSync(resumeDir) : []) {
      if (name !== '.codepop-resume.json') fs.rmSync(path.join(resumeDir, name), { recursive: true, force: true });
    }
  }
  fs.mkdirSync(resumeDir, { recursive: true });
  fs.writeFileSync(stampPath, `${JSON.stringify(stamp, null, 2)}\n`, 'utf8');
  return reusable;
}
