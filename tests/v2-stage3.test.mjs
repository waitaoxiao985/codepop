import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';

import { resolveAuditProfile, AUDIT_PROFILES } from '../src/audit.mjs';
import {
  decodePng, analyzeFramePng, resolveCheckTimestamps, dedupeCheckIssues, formatCheckReport,
} from '../src/v2/check.mjs';
import {
  rewriteModuleImports, resolveV2RenderEngine, startV2StaticServer,
} from '../src/v2/render.mjs';
import { safeArea, SAFE_ZONE_PLATFORMS } from '../src/v2/sdk/layout.mjs';

// --- audit profiles ---

test('resolveAuditProfile defaults: bare MP4 = technical, storyboard = douyin-knowledge', () => {
  assert.deepEqual(AUDIT_PROFILES, ['technical', 'douyin-knowledge']);
  assert.equal(resolveAuditProfile(undefined, {}), 'technical');
  assert.equal(resolveAuditProfile(undefined, { script: 'plan.json' }), 'douyin-knowledge');
  assert.equal(resolveAuditProfile('douyin', {}), 'douyin-knowledge');
  assert.equal(resolveAuditProfile('douyin-knowledge', {}), 'douyin-knowledge');
  assert.equal(resolveAuditProfile('technical', { script: 'plan.json' }), 'technical');
  assert.throws(() => resolveAuditProfile('vibes', {}), /Unknown audit profile/);
});

// --- PNG stats (hand-built PNGs, no browser) ---

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([len, typed, crc]);
}
function makePng(width, height, pixelAt) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelAt(x, y);
      const i = y * (stride + 1) + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = a;
    }
  }
  return Buffer.concat([PNG_SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('decodePng + analyzeFramePng classify black, flat, and structured frames', () => {
  const black = makePng(8, 8, () => [0, 0, 0, 255]);
  const img = decodePng(black);
  assert.equal(img.width, 8); assert.equal(img.height, 8); assert.equal(img.channels, 4);
  const bs = analyzeFramePng(black);
  assert.equal(bs.black, true);
  assert.equal(bs.flat, true);

  const flatColor = makePng(8, 8, () => [200, 40, 40, 255]);
  const fs2 = analyzeFramePng(flatColor);
  assert.equal(fs2.black, false);
  assert.equal(fs2.flat, true);

  const busy = makePng(16, 16, (x, y) => [x * 16, y * 16, (x + y) * 8, 255]);
  const us = analyzeFramePng(busy);
  assert.equal(us.black, false);
  assert.equal(us.flat, false);
  assert.ok(us.colorBuckets > 1);
});

// --- check sampling / report ---

test('resolveCheckTimestamps spans [0, duration) deterministically', () => {
  assert.deepEqual(resolveCheckTimestamps(0, 5), [0]);
  assert.deepEqual(resolveCheckTimestamps(6, 1, 30), [0]);
  const ts = resolveCheckTimestamps(6, 3, 30);
  assert.equal(ts.length, 3);
  assert.equal(ts[0], 0);
  assert.ok(ts[1] > 0 && ts[1] < 6);
  assert.ok(ts[2] < 6);
  assert.deepEqual(resolveCheckTimestamps(6, 3, 30), ts);
});

test('dedupeCheckIssues merges repeats and keeps distinct findings', () => {
  const merged = dedupeCheckIssues([
    { code: 'BLANK_FRAME', severity: 'warn', t: 0, message: 'black' },
    { code: 'BLANK_FRAME', severity: 'warn', t: 2, message: 'black' },
    { code: 'JS_ERROR', severity: 'error', t: 1, message: 'boom', fix: 'guard' },
  ]);
  assert.equal(merged.length, 2);
  const blank = merged.find((i) => i.code === 'BLANK_FRAME');
  assert.equal(blank.count, 2);
  assert.deepEqual(blank.times, [0, 2]);
  assert.ok(formatCheckReport({
    film: 'x.mjs', meta: { width: 1080, height: 2060, fps: 30, duration: 4 },
    samples: [0, 2], det: false, issues: merged, summary: { errors: 1, warnings: 2, samples: 2 },
  }).includes('fix: guard'));
});

// --- hot-reload module rewriting + static server ---

test('rewriteModuleImports tags relative ESM specifiers and preserves bare ones', () => {
  const src = [
    "import { a } from './a.mjs';",
    "import './side.mjs';",
    "export * from '../b.mjs';",
    "const x = await import('./lazy.mjs?x=1');",
    "import 'codepop';",
  ].join('\n');
  const out = rewriteModuleImports(src, '42');
  assert.match(out, /from '\.\/a\.mjs\?v=42'/);
  assert.match(out, /import '\.\/side\.mjs\?v=42'/);
  assert.match(out, /from '\.\.\/b\.mjs\?v=42'/);
  assert.match(out, /import\('\.\/lazy\.mjs\?x=1&v=42'\)/);
  assert.match(out, /import 'codepop'/);
  assert.equal(rewriteModuleImports(src, ''), src);
});

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
  });
}

test('static server rewrites film modules with ?v= and serves preview meta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-s3-'));
  fs.writeFileSync(path.join(dir, 'film.mjs'), "import { s } from './scenes/a.mjs';\nexport const meta = { duration: 1 };\nexport function mount() {}\nexport function render() {}\n");
  fs.mkdirSync(path.join(dir, 'scenes'));
  fs.writeFileSync(path.join(dir, 'scenes', 'a.mjs'), 'export const s = 1;\n');
  const server = await startV2StaticServer({
    baseDir: dir,
    preview: { getMeta: async () => ({ studio: true, revision: '9' }) },
  });
  try {
    const busted = await httpGet(`${server.baseUrl}/film.mjs?v=7`);
    assert.equal(busted.status, 200);
    assert.match(busted.body, /\.\/scenes\/a\.mjs\?v=7/);
    const plain = await httpGet(`${server.baseUrl}/film.mjs`);
    assert.match(plain.body, /from '\.\/scenes\/a\.mjs'/);
    const meta = await httpGet(`${server.baseUrl}/__codepop__/preview-meta.json`);
    assert.deepEqual(JSON.parse(meta.body), { studio: true, revision: '9' });
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- WebCodecs eligibility decision ---

test('resolveV2RenderEngine picks WebCodecs only for pure Canvas/WebGL films', () => {
  assert.equal(resolveV2RenderEngine('cdp', { eligible: true }).engine, 'cdp');
  assert.equal(resolveV2RenderEngine('auto', { eligible: true }).engine, 'webcodecs');
  const fallback = resolveV2RenderEngine('auto', { eligible: false, reasons: ['<div> contains text'] });
  assert.equal(fallback.engine, 'cdp');
  assert.match(fallback.reason, /contains text/);
  const forced = resolveV2RenderEngine('webcodecs', { eligible: false, reasons: ['<svg> is visual DOM'] });
  assert.equal(forced.engine, 'cdp');
  assert.match(forced.reason, /fallback to cdp/);
});

// --- safe-zone presets ---

test('safeArea exposes reels/shorts presets and Studio zone mapping', () => {
  const base = { width: 1080, height: 2060 };
  const douyin = safeArea({ ...base, platform: 'douyin-9x16' });
  const reels = safeArea({ ...base, platform: 'reels-9x16' });
  const shorts = safeArea({ ...base, platform: 'shorts-9x16' });
  for (const z of [douyin, reels, shorts]) {
    assert.ok(z.w > 0 && z.h > 0 && z.x >= 0 && z.y >= 0);
    assert.ok(z.w < base.width && z.h < base.height);
  }
  assert.deepEqual(SAFE_ZONE_PLATFORMS, {
    none: null, douyin: 'douyin-9x16', reels: 'reels-9x16', shorts: 'shorts-9x16',
  });
});
