import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { loadFilmModule } from '../src/v2/film-loader.mjs';
import { fingerprintFilm } from '../src/v2/provenance.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('external film dual import names (codepop + scoped, incl /sdk) without node_modules', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-dual-'));
  try {
    for (const [name, spec] of [['a', 'codepop'], ['b', '@waitaoxiao985/codepop'], ['c', 'codepop/sdk'], ['d', '@waitaoxiao985/codepop/sdk']]) {
      const film = path.join(dir, `${name}.mjs`);
      fs.writeFileSync(film, `import { clamp } from '${spec}';\nexport const meta = { width: 320, height: 180, fps: 15, duration: 1, title: '${name}' };\nexport const v = clamp(2, 0, 1);\nexport function mount() {}\nexport function render() {}\n`);
      const loaded = await loadFilmModule(film, { nonce: name });
      assert.equal(loaded.meta.title, name);
      assert.equal(loaded.module.v, 1);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stage importmap covers both names and /sdk', () => {
  const html = read('src/v2/stage.html');
  for (const key of ['"codepop"', '"codepop/sdk"', '"@waitaoxiao985/codepop"', '"@waitaoxiao985/codepop/sdk"']) {
    assert.ok(html.includes(key), `importmap missing ${key}`);
  }
});

test('provenance fingerprints SDK for dual-name imports', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-prov-'));
  try {
    const film = path.join(dir, 'film.mjs');
    fs.writeFileSync(film, `import { clamp } from '@waitaoxiao985/codepop';\nexport const meta = { width: 1, height: 1 };\n`);
    const fp = fingerprintFilm(film);
    assert.ok(fp.inputs.some((i) => i.path.endsWith('sdk/index.mjs')), JSON.stringify(fp.inputs));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('first-frame reference disables safe-zone overlay; sRGB forced; DSF aligned', () => {
  assert.match(read('bin/codepop.mjs'), /safeZoneOverlay: false/);
  assert.match(read('src/browser.mjs'), /--force-color-profile=srgb/);
  const render = read('src/v2/render.mjs');
  // styleframe + render capture pages pin deviceScaleFactor (1 or supersample ss)
  assert.ok(!/deviceScaleFactor: (?!1|ss)/.test(render), 'unexpected deviceScaleFactor');
});

test('doc commands use scoped npm name', () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-doc-commands.mjs')], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.match(read('README.md'), /npm i -g @waitaoxiao985\/codepop/);
  assert.match(read('README.en.md'), /npx @waitaoxiao985\/codepop doctor/);
});

test('read-only install: doctor/init/install-skill dry-run do not write package dir', { skip: process.platform === 'win32' && 'chmod semantics' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-ro-'));
  const pkg = path.join(dir, 'pkg');
  const work = path.join(dir, 'work');
  fs.mkdirSync(work, { recursive: true });
  for (const item of ['bin', 'src', 'skills', 'package.json']) {
    fs.cpSync(path.join(ROOT, item), path.join(pkg, item), { recursive: true });
  }
  const chmodAll = (p, mode) => {
    const st = fs.statSync(p);
    fs.chmodSync(p, mode);
    if (st.isDirectory()) for (const e of fs.readdirSync(p)) chmodAll(path.join(p, e), mode);
  };
  chmodAll(pkg, 0o555);
  try {
    const cli = path.join(pkg, 'bin/codepop.mjs');
    const init = spawnSync(process.execPath, [cli, 'init', 'ro-film', '--json'], { cwd: work, encoding: 'utf8' });
    assert.equal(init.status, 0, init.stderr);
    const dry = spawnSync(process.execPath, [cli, 'install-skill', '--dry-run', '--json', '--target', path.join(work, 'skills')], { cwd: work, encoding: 'utf8' });
    assert.equal(dry.status, 0, dry.stderr);
    const doctor = spawnSync(process.execPath, [cli, 'doctor', '--json'], { cwd: work, encoding: 'utf8' });
    assert.ok(doctor.stdout.includes('{'), doctor.stderr);
    assert.ok(!/EACCES|EROFS/.test(init.stderr + dry.stderr + doctor.stderr));
  } finally {
    chmodAll(pkg, 0o755);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
