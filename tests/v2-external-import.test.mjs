import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { loadFilmModule } from '../src/v2/film-loader.mjs';
import { getMimeType, isInsideDir, resolveSafeFile, sendFile } from '../src/utils.mjs';

test('external-repo film in os.tmpdir() imports codepop, codepop/sdk, and sibling relative modules', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-ext-import-'));
  const subDir = path.join(dir, 'scenes');
  fs.mkdirSync(subDir, { recursive: true });

  const deepPath = path.join(subDir, 'deep.mjs');
  const helperPath = path.join(dir, 'helper.mjs');
  const filmPath = path.join(dir, 'film.mjs');

  fs.writeFileSync(deepPath, `export const DEEP_TAG = 'deep-v1';\n`, 'utf8');
  fs.writeFileSync(
    helperPath,
    [
      `import { clamp } from 'codepop/sdk';`,
      `import { DEEP_TAG } from './scenes/deep.mjs#frag';`,
      `export const VERSION = 'v1';`,
      `export const VALUE = clamp(1.5, 0, 1);`,
      `export const DEEP = DEEP_TAG;`,
      '',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    filmPath,
    [
      `import { spring, clamp } from 'codepop';`,
      `import { VERSION, VALUE, DEEP } from './helper.mjs';`,
      `export const meta = { width: 1280, height: 720, fps: 30, duration: 5, title: 'ext-film' };`,
      `export const info = () => ({ version: VERSION, value: VALUE, deep: DEEP, clamped: clamp(2, 0, 1), settled: spring(5) });`,
      `export function mount() {}`,
      `export function render() {}`,
      '',
    ].join('\n'),
    'utf8',
  );

  try {
    const first = await loadFilmModule(filmPath, { nonce: '1' });
    assert.equal(first.meta.title, 'ext-film');
    const r1 = first.module.info();
    assert.equal(r1.version, 'v1');
    assert.equal(r1.value, 1);
    assert.equal(r1.deep, 'deep-v1');
    assert.equal(r1.clamped, 1);
    assert.ok(Math.abs(r1.settled - 1) < 1e-3);

    // Edit sibling helper + nested scene sub-module and reload with a new nonce
    fs.writeFileSync(deepPath, `export const DEEP_TAG = 'deep-v2';\n`, 'utf8');
    fs.writeFileSync(
      helperPath,
      [
        `import { clamp } from 'codepop/sdk';`,
        `import { DEEP_TAG } from './scenes/deep.mjs#frag';`,
        `export const VERSION = 'v2';`,
        `export const VALUE = clamp(0.42, 0, 1);`,
        `export const DEEP = DEEP_TAG;`,
        '',
      ].join('\n'),
      'utf8',
    );

    const second = await loadFilmModule(filmPath, { nonce: '2' });
    const r2 = second.module.info();
    assert.equal(r2.version, 'v2');
    assert.equal(r2.value, 0.42);
    assert.equal(r2.deep, 'deep-v2');

    // Also verify 3-arg signature loadFilmModule(filmPath, overrides, { nonce })
    fs.writeFileSync(
      helperPath,
      [
        `import { clamp } from 'codepop/sdk';`,
        `import { DEEP_TAG } from './scenes/deep.mjs#frag';`,
        `export const VERSION = 'v3';`,
        `export const VALUE = clamp(0.75, 0, 1);`,
        `export const DEEP = DEEP_TAG;`,
        '',
      ].join('\n'),
      'utf8',
    );
    const third = await loadFilmModule(filmPath, { width: 1920 }, { nonce: '3' });
    assert.equal(third.meta.width, 1920);
    assert.equal(third.module.info().version, 'v3');
    assert.equal(third.module.info().value, 0.75);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('getMimeType includes font/otf and font/woff', () => {
  assert.equal(getMimeType('Heading.otf'), 'font/otf');
  assert.equal(getMimeType('Body.woff'), 'font/woff');
  assert.equal(getMimeType('Modern.woff2'), 'font/woff2');
  assert.equal(getMimeType('Classic.ttf'), 'font/ttf');
});

test('resolveSafeFile & isInsideDir block symlink/junction escape and handle non-existent paths gracefully', () => {
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-safe-outer-'));
  const sandbox = path.join(outer, 'sandbox');
  const outside = path.join(outer, 'outside');
  fs.mkdirSync(sandbox, { recursive: true });
  fs.mkdirSync(outside, { recursive: true });

  const insideFile = path.join(sandbox, 'ok.txt');
  const secretFile = path.join(outside, 'secret.txt');
  fs.writeFileSync(insideFile, 'ok', 'utf8');
  fs.writeFileSync(secretFile, 'secret', 'utf8');

  try {
    assert.equal(resolveSafeFile(sandbox, 'ok.txt'), insideFile);
    assert.equal(resolveSafeFile(sandbox, '../outside/secret.txt'), null);
    assert.equal(resolveSafeFile(sandbox, 'does-not-exist.txt'), null);
    assert.equal(isInsideDir(sandbox, path.join(sandbox, 'does-not-exist.txt')), true);
    assert.equal(isInsideDir(path.join(outer, 'missing-root'), path.join(outer, 'missing-root', 'a.txt')), true);

    // Directory junction requires no admin privileges on Windows; symlink works on POSIX
    const linkDir = path.join(sandbox, 'escape-dir');
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    let createdLink = false;
    try {
      fs.symlinkSync(outside, linkDir, linkType);
      createdLink = true;
    } catch {
      // Skip symlink assertion only if filesystem explicitly refuses both junction & symlink
    }
    if (createdLink) {
      assert.equal(isInsideDir(sandbox, path.join(linkDir, 'secret.txt')), false);
      assert.equal(resolveSafeFile(sandbox, 'escape-dir/secret.txt'), null);
      assert.equal(isInsideDir(sandbox, path.join(linkDir, 'missing.txt')), false);
    }
  } finally {
    fs.rmSync(outer, { recursive: true, force: true });
  }
});

test('sendFile supports 200 + Accept-Ranges, 206 Partial Content slices, and 416 on invalid ranges', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-sendfile-'));
  const payload = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const filePath = path.join(dir, 'sample.txt');
  fs.writeFileSync(filePath, payload, 'utf8');

  const server = http.createServer((req, res) => sendFile(req, res, filePath));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/sample.txt`;

  try {
    // 200 OK + Accept-Ranges: bytes
    const full = await fetch(baseUrl);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.equal(Number(full.headers.get('content-length')), payload.length);
    assert.equal(await full.text(), payload);

    // 206 Partial Content with explicit start-end
    const slice1 = await fetch(baseUrl, { headers: { Range: 'bytes=0-9' } });
    assert.equal(slice1.status, 206);
    assert.equal(slice1.headers.get('accept-ranges'), 'bytes');
    assert.equal(slice1.headers.get('content-range'), `bytes 0-9/${payload.length}`);
    assert.equal(Number(slice1.headers.get('content-length')), 10);
    assert.equal(await slice1.text(), '0123456789');

    // 206 Partial Content with open-ended start-
    const slice2 = await fetch(baseUrl, { headers: { Range: 'bytes=52-' } });
    assert.equal(slice2.status, 206);
    assert.equal(slice2.headers.get('content-range'), `bytes 52-${payload.length - 1}/${payload.length}`);
    assert.equal(await slice2.text(), payload.slice(52));

    // 206 Partial Content with suffix -N
    const slice3 = await fetch(baseUrl, { headers: { Range: 'bytes=-5' } });
    assert.equal(slice3.status, 206);
    assert.equal(slice3.headers.get('content-range'), `bytes ${payload.length - 5}-${payload.length - 1}/${payload.length}`);
    assert.equal(await slice3.text(), payload.slice(-5));

    // 416 Range Not Satisfiable on out-of-range start
    const bad1 = await fetch(baseUrl, { headers: { Range: `bytes=${payload.length}-` } });
    assert.equal(bad1.status, 416);
    assert.equal(bad1.headers.get('content-range'), `bytes */${payload.length}`);

    // 416 Range Not Satisfiable on inverted bounds
    const bad2 = await fetch(baseUrl, { headers: { Range: 'bytes=20-10' } });
    assert.equal(bad2.status, 416);
    assert.equal(bad2.headers.get('content-range'), `bytes */${payload.length}`);

    // 416 Range Not Satisfiable on malformed header
    const bad3 = await fetch(baseUrl, { headers: { Range: 'bytes=abc-def' } });
    assert.equal(bad3.status, 416);
    assert.equal(bad3.headers.get('content-range'), `bytes */${payload.length}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
