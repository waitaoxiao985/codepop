import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkFilm, pngsVisuallyEqual } from '../src/v2/check.mjs';
import { findBrowserExecutable } from '../src/browser.mjs';
import { makePng } from './helpers/png.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const V2_DIR = path.join(ROOT, 'src', 'v2');

async function walk(dir, out = []) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else out.push(full);
  }
  return out;
}

const LEGACY_PAIRS = [
  ['web/scenes.mjs', 'legacy/web/scenes.mjs'],
  ['web/scenes-dev.mjs', 'legacy/web/scenes-dev.mjs'],
  ['web/scenes-data.mjs', 'legacy/web/scenes-data.mjs'],
  ['web/scene-kit.mjs', 'legacy/web/scene-kit.mjs'],
  ['web/canvas-scenes.mjs', 'legacy/web/canvas-scenes.mjs'],
  ['web/custom-runtime.mjs', 'legacy/web/custom-runtime.mjs'],
  ['web/cinema-look.mjs', 'legacy/web/cinema-look.mjs'],
  ['web/physics-kit.mjs', 'legacy/web/physics-kit.mjs'],
  ['web/styles.mjs', 'legacy/web/styles.mjs'],
  ['web/themes.mjs', 'legacy/web/themes.mjs'],
  ['web/spring.mjs', 'legacy/web/spring.mjs'],
  ['web/rhythm.mjs', 'legacy/web/rhythm.mjs'],
  ['from-repo.mjs', 'legacy/from-repo.mjs'],
  ['seam-gate.mjs', 'legacy/seam-gate.mjs'],
];

test('src/v2 has zero dependency on src/legacy', async () => {
  const files = (await walk(V2_DIR)).filter((f) => f.endsWith('.mjs'));
  const specifier = /(?:from\s*|import\s*\(\s*|import\s+)(['"])([^'"]+)\1/g;
  const offenders = [];
  for (const file of files) {
    const source = await fsp.readFile(file, 'utf8');
    for (const match of source.matchAll(specifier)) {
      const spec = match[2];
      if (/(^|\/)legacy\//.test(spec)) offenders.push(`${path.relative(ROOT, file)} -> ${spec}`);
    }
  }
  assert.deepEqual(offenders, [], `v2 modules must not import legacy code:\n${offenders.join('\n')}`);
});

test('legacy shims preserve the old export surface', async () => {
  for (const [shimRel, targetRel] of LEGACY_PAIRS) {
    const shim = await import(pathToFileURL(path.join(ROOT, 'src', shimRel)).href);
    const target = await import(pathToFileURL(path.join(ROOT, 'src', targetRel)).href);
    const keys = (mod) => Object.keys(mod).sort();
    assert.ok(keys(shim).length > 0, `${shimRel} exports nothing`);
    assert.deepEqual(keys(shim), keys(target), `${shimRel} no longer mirrors ${targetRel}`);
  }
});

test('det tolerance accepts compositor noise but rejects real changes', () => {
  const base = makePng(16, 16, (x, y) => [40 + x, 60 + y, 80, 255]);
  const noisy = makePng(16, 16, (x, y) => [40 + x + (x === 0 && y === 0 ? 5 : 0), 60 + y, 80, 255]);
  const moved = makePng(16, 16, (x, y) => [40 + y, 60 + x, 80, 255]);
  assert.equal(pngsVisuallyEqual(base, base), true);
  assert.equal(pngsVisuallyEqual(base, noisy), true);
  assert.equal(pngsVisuallyEqual(base, moved), false);
});

const SAMPLES = [
  ['one-line', 'examples/v2/one-line/film.mjs'],
  ['swiss-editorial', 'examples/v2/swiss-editorial/film.mjs'],
  ['product-craft', 'examples/v2/product-craft/film.mjs'],
];

test('v2 flagship samples pass the technical gate', { timeout: 240000 }, async (t) => {
  if (!findBrowserExecutable()) {
    t.skip('Chrome/Edge not available');
    return;
  }
  for (const [name, rel] of SAMPLES) {
    await t.test(name, async () => {
      const report = await checkFilm({ filmPath: path.join(ROOT, rel), samples: 3 });
      assert.equal(report.ok, true, `${name}: ${JSON.stringify(report.issues)}`);
      assert.equal(report.summary.errors, 0);
    });
  }
});
