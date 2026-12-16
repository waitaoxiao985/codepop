// Bootstrap hardening (P0-2): registry resolution, sha512 integrity,
// and tar extraction that refuses path traversal / link entries.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  extractTarGz,
  resolveRegistry,
  verifyIntegrity,
} from '../skills/codepop/scripts/bootstrap.mjs';

// --- minimal ustar writer (test-only) -------------------------------------
function tarHeader({ name, type = '0', size = 0, linkname = '' }) {
  const header = Buffer.alloc(512, 0);
  const put = (str, offset, length) => header.write(str, offset, length, 'utf8');
  put(name, 0, 100);
  put('0000644\0', 100, 8); // mode
  put('0000000\0', 108, 8); // uid
  put('0000000\0', 116, 8); // gid
  put(size.toString(8).padStart(11, '0') + '\0', 124, 12);
  put('00000000000\0', 136, 12); // mtime
  header.fill(0x20, 148, 156); // chksum field counts as spaces
  put(type, 156, 1);
  put(linkname, 157, 100);
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  let sum = 0;
  for (const byte of header) sum += byte;
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return header;
}

function makeTarGz(entries) {
  const chunks = [];
  for (const entry of entries) {
    const data = Buffer.from(entry.content ?? '', 'utf8');
    const isFile = (entry.type ?? '0') === '0';
    chunks.push(tarHeader({ ...entry, size: isFile ? data.length : 0 }));
    if (isFile && data.length) {
      chunks.push(data);
      const pad = (512 - (data.length % 512)) % 512;
      if (pad) chunks.push(Buffer.alloc(pad, 0));
    }
  }
  chunks.push(Buffer.alloc(1024, 0)); // end-of-archive marker
  return zlib.gzipSync(Buffer.concat(chunks));
}

function tmpDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// --- registry resolution ---------------------------------------------------
test('resolveRegistry: CODEPOP_NPM_REGISTRY > npm_config_registry > ~/.npmrc > default', (t) => {
  const home = tmpDir(t, 'codepop-home-');
  const emptyHome = tmpDir(t, 'codepop-home-empty-');
  fs.writeFileSync(path.join(home, '.npmrc'), [
    '; a comment',
    '@waitaoxiao985:registry=https://scoped.example.com/',
    '//registry.example.com/:_authToken=not-a-registry',
    'registry = https://npmrc.example.com/',
    '',
  ].join('\n'));

  assert.equal(resolveRegistry({}, emptyHome), 'https://registry.npmjs.org');
  assert.equal(resolveRegistry({}, home), 'https://npmrc.example.com');
  assert.equal(
    resolveRegistry({ npm_config_registry: 'https://env-config.example.com/' }, home),
    'https://env-config.example.com',
  );
  assert.equal(
    resolveRegistry({
      CODEPOP_NPM_REGISTRY: 'https://codepop.example.com/',
      npm_config_registry: 'https://env-config.example.com/',
    }, home),
    'https://codepop.example.com',
  );
  // Blank values do not shadow the next source.
  assert.equal(
    resolveRegistry({ CODEPOP_NPM_REGISTRY: '  ', npm_config_registry: '' }, home),
    'https://npmrc.example.com',
  );
  // homeDir=null skips the .npmrc lookup entirely.
  assert.equal(resolveRegistry({}, null), 'https://registry.npmjs.org');
});

// --- integrity -------------------------------------------------------------
test('verifyIntegrity accepts a matching sha512 and rejects mismatch/malformed', () => {
  const buf = Buffer.from('codepop tarball bytes');
  const integrity = `sha512-${crypto.createHash('sha512').update(buf).digest('base64')}`;
  assert.equal(verifyIntegrity(buf, integrity), true);

  assert.throws(() => verifyIntegrity(Buffer.from('tampered'), integrity), /integrity mismatch/);
  const wrong = `sha512-${crypto.createHash('sha512').update('other').digest('base64')}`;
  assert.throws(() => verifyIntegrity(buf, wrong), /integrity mismatch/);
  assert.throws(() => verifyIntegrity(buf, 'sha1-deadbeef'), /unsupported/);
  assert.throws(() => verifyIntegrity(buf, ''), /missing/);
  assert.throws(() => verifyIntegrity(buf, null), /missing/);
});

// --- tar extraction --------------------------------------------------------
test('extractTarGz extracts a normal npm-style tarball and chmods the bin', (t) => {
  const dest = path.join(tmpDir(t, 'codepop-extract-'), 'engine');
  const buf = makeTarGz([
    { name: 'package/', type: '5' },
    { name: 'package/package.json', content: '{"version":"0.0.0"}' },
    { name: 'package/bin/codepop.mjs', content: '#!/usr/bin/env node\n' },
  ]);
  extractTarGz(buf, dest);
  assert.equal(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'), '{"version":"0.0.0"}');
  assert.equal(fs.readFileSync(path.join(dest, 'bin', 'codepop.mjs'), 'utf8'), '#!/usr/bin/env node\n');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(path.join(dest, 'bin', 'codepop.mjs')).mode & 0o777, 0o755);
  }
});

test('extractTarGz rejects ../../evil and writes nothing at all', (t) => {
  const base = tmpDir(t, 'codepop-traversal-');
  const dest = path.join(base, 'engine');
  fs.mkdirSync(dest);
  const buf = makeTarGz([
    { name: 'package/ok.txt', content: 'ok' },
    { name: '../../evil.txt', content: 'evil' },
  ]);
  assert.throws(() => extractTarGz(buf, dest), /unsafe tar entry/);
  // Validation happens before any write: even the good entry is absent,
  // and nothing landed outside the destination.
  assert.deepEqual(fs.readdirSync(dest), []);
  assert.equal(fs.existsSync(path.join(base, 'evil.txt')), false);
  assert.equal(fs.existsSync(path.resolve(base, '..', 'evil.txt')), false);
});

test('extractTarGz rejects .. segments, absolute paths, and drive paths', (t) => {
  const cases = [
    'package/../../evil.txt',
    'package/sub/../../../evil.txt',
    'package/a/../b.txt',
    '/tmp/evil.txt',
    'C:/evil.txt',
    'package/C:/evil.txt',
    'package\\..\\..\\evil.txt',
  ];
  for (const name of cases) {
    const dest = path.join(tmpDir(t, 'codepop-unsafe-'), 'engine');
    const buf = makeTarGz([{ name, content: 'evil' }]);
    assert.throws(() => extractTarGz(buf, dest), /unsafe tar entry/, name);
    assert.equal(fs.existsSync(dest), false, `nothing written for ${name}`);
  }
});

test('extractTarGz rejects symbolic and hard link entries', (t) => {
  for (const [type, linkname] of [['2', '/etc/passwd'], ['1', '/etc/passwd'], ['2', '../outside']]) {
    const base = tmpDir(t, 'codepop-link-');
    const dest = path.join(base, 'engine');
    fs.mkdirSync(dest);
    const buf = makeTarGz([
      { name: 'package/ok.txt', content: 'ok' },
      { name: 'package/link', type, linkname },
    ]);
    assert.throws(() => extractTarGz(buf, dest), /link entries are not allowed/);
    assert.deepEqual(fs.readdirSync(dest), []);
  }
});
