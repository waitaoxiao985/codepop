import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compareFrames } from '../src/v2/first-frame.mjs';
import { extractTarGz } from '../skills/codepop/scripts/bootstrap.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const img = (w, h, fn) => {
  const data = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y);
    const o = (y * w + x) * 3;
    data[o] = r; data[o + 1] = g; data[o + 2] = b;
  }
  return { width: w, height: h, channels: 3, data };
};

test('first-frame compare: identical and codec noise pass, dark/block mismatch fail', () => {
  const base = img(64, 64, (x, y) => [40 + x * 2, 40 + y * 2, 128]);
  assert.equal(compareFrames(base, base).passed, true);
  const noisy = img(64, 64, (x, y) => [40 + x * 2 + ((x + y) % 2 ? 12 : -12), 40 + y * 2, 128]);
  assert.equal(compareFrames(base, noisy, 'standard').passed, true);
  const dark = img(64, 64, (x, y) => [(40 + x * 2) * 0.6, (40 + y * 2) * 0.6, 77]);
  assert.equal(compareFrames(base, dark).passed, false);
  const blockWrong = img(64, 64, (x, y) => (x < 16 && y < 16 ? [255, 0, 0] : [40 + x * 2, 40 + y * 2, 128]));
  const r = compareFrames(base, blockWrong, 'delivery');
  assert.equal(r.passed, false);
  assert.equal(r.code, 'FIRST_FRAME_MISMATCH');
  assert.equal(compareFrames(base, img(32, 64, () => [0, 0, 0])).code, 'FIRST_FRAME_DIMENSION_MISMATCH');
});

test('npm tarball extract: pack then extract without tar/git', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-pack-'));
  const res = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['pack', '--pack-destination', dir], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(res.status, 0, res.stderr);
  const tgz = fs.readdirSync(dir).find((f) => f.endsWith('.tgz'));
  const dest = path.join(dir, 'engine');
  fs.mkdirSync(dest);
  extractTarGz(fs.readFileSync(path.join(dir, tgz)), dest);
  assert.ok(fs.existsSync(path.join(dest, 'bin/codepop.mjs')));
  assert.ok(fs.existsSync(path.join(dest, 'skills/codepop/SKILL.md')));
  const v = spawnSync(process.execPath, [path.join(dest, 'bin/codepop.mjs'), '--version'], { encoding: 'utf8' });
  assert.match(v.stdout, /\d+\.\d+\.\d+/);
});

test('examples manifest validates', () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts/validate-examples.mjs')], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /6 v2 examples/);
});
