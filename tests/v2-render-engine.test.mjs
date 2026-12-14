import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

import {
  rewriteModuleImports,
  buildV2FfmpegArgs,
  resolveV2Concurrency,
  isLoopbackRequest,
  formatSrtFromCues,
  computeSegmentRanges,
  startV2StaticServer,
  startV2Preview,
  MAX_BROWSER_INSTANCES,
  MAX_JSON_POST_BYTES,
  MAX_WC_CHUNK_BYTES,
} from '../src/v2/render.mjs';
import { buildMuxAnnexBArgs, resolveWebCodecsBitrate } from '../src/webcodecs.mjs';

function httpReq(url, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request({
      hostname: parsed.hostname,
      port: parsed.port,
      path: `${parsed.pathname}${parsed.search}`,
      method,
      headers,
      agent: false,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
        text: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    if (body != null) req.write(body);
    req.end();
  });
}

// --- 1. rewriteModuleImports ---

test('rewriteModuleImports preserves comments, strings, templates, regexes, and #hash fragments', () => {
  const src = [
    "// import './commented.mjs';",
    "// export { x } from './comment-from.mjs';",
    "/* import { y } from './block.mjs'; */",
    "const str1 = \"import { a } from './in-string.mjs';\";",
    "const str2 = 'from \"./single-str.mjs\"';",
    "const tpl = `from './in-template.mjs' and ${await import('./dynamic-in-tpl.mjs#sec')}`;",
    "const re = /from '\\.\\/in-regex\\.mjs'/g;",
    "const obj = { from: './obj-prop.mjs' };",
    "obj.import('./member-call.mjs');",
    "import { a } from './a.mjs#frag';",
    "import './side.mjs?x=1#top';",
    "export * from '../shared/util.mjs?v=old#keep';",
    "const lazy = await import(/* webpackIgnore: true */ './lazy.mjs#h');",
    "import 'codepop';",
  ].join('\n');

  const out = rewriteModuleImports(src, '99');

  // Comments / strings / templates / regexes / non-import syntax untouched
  assert.ok(out.includes("// import './commented.mjs';"));
  assert.ok(out.includes("// export { x } from './comment-from.mjs';"));
  assert.ok(out.includes("/* import { y } from './block.mjs'; */"));
  assert.ok(out.includes("const str1 = \"import { a } from './in-string.mjs';\";"));
  assert.ok(out.includes("const str2 = 'from \"./single-str.mjs\"';"));
  assert.ok(out.includes("const tpl = `from './in-template.mjs' and "));
  assert.ok(out.includes("const re = /from '\\.\\/in-regex\\.mjs'/g;"));
  assert.ok(out.includes("const obj = { from: './obj-prop.mjs' };"));
  assert.ok(out.includes("obj.import('./member-call.mjs');"));
  assert.ok(out.includes("import 'codepop';"));

  // Real relative imports rewritten with #hash preserved AFTER ?v=99
  assert.ok(out.includes("import { a } from './a.mjs?v=99#frag';"));
  assert.ok(out.includes("import './side.mjs?x=1&v=99#top';"));
  assert.ok(out.includes("import('./dynamic-in-tpl.mjs?v=99#sec')"));
  assert.ok(out.includes("import(/* webpackIgnore: true */ './lazy.mjs?v=99#h')"));

  // Already-tagged import is not double-tagged
  assert.ok(out.includes("export * from '../shared/util.mjs?v=old#keep';"));
});

// --- 2. buildV2FfmpegArgs & WebCodecs mux args ---

test('buildV2FfmpegArgs places bitexact after -i, includes BT.709, 48kHz AAC, image2pipe, supersample, and qualityPreset', () => {
  const args = buildV2FfmpegArgs({
    fps: 60,
    width: 1080,
    height: 1920,
    format: 'jpeg',
    supersample: 1.5,
    qualityPreset: 'delivery',
    wavPath: '/tmp/mix.wav',
    audioFilter: 'loudnorm=I=-14',
    outPath: '/tmp/out.mp4',
  });

  // image2pipe input
  const pipeIdx = args.indexOf('image2pipe');
  const dashIdx = args.indexOf('-');
  assert.ok(pipeIdx > 0, 'expected image2pipe format');
  assert.ok(dashIdx > pipeIdx, 'expected stdin "-" input');
  assert.equal(args[args.indexOf('-vcodec') + 1], 'mjpeg');

  // -fflags +bitexact -flags:v +bitexact strictly AFTER last -i
  const lastInputIdx = args.lastIndexOf('-i');
  const fflagsIdx = args.indexOf('-fflags');
  const flagsvIdx = args.indexOf('-flags:v');
  assert.ok(lastInputIdx > 0);
  assert.ok(fflagsIdx > lastInputIdx, `-fflags (${fflagsIdx}) must come after last -i (${lastInputIdx})`);
  assert.equal(args[fflagsIdx + 1], '+bitexact');
  assert.ok(flagsvIdx > lastInputIdx, `-flags:v (${flagsvIdx}) must come after last -i (${lastInputIdx})`);
  assert.equal(args[flagsvIdx + 1], '+bitexact');

  // BT.709 color tags
  assert.equal(args[args.indexOf('-colorspace') + 1], 'bt709');
  assert.equal(args[args.indexOf('-color_primaries') + 1], 'bt709');
  assert.equal(args[args.indexOf('-color_trc') + 1], 'bt709');
  assert.ok(args.includes('-x264-params'));

  // Supersample Lanczos downscale
  assert.equal(args[args.indexOf('-vf') + 1], 'scale=1080:1920:flags=lanczos');

  // Quality preset (delivery => slow / crf 14 / 256k) + unified 48000 Hz AAC + audioFilter
  assert.equal(args[args.indexOf('-preset') + 1], 'slow');
  assert.equal(args[args.indexOf('-crf') + 1], '14');
  assert.equal(args[args.indexOf('-c:a') + 1], 'aac');
  assert.equal(args[args.indexOf('-b:a') + 1], '256k');
  assert.equal(args[args.indexOf('-ar') + 1], '48000');
  assert.equal(args[args.indexOf('-af') + 1], 'loudnorm=I=-14');
  assert.equal(args[args.length - 1], '/tmp/out.mp4');

  // Draft preset without supersample omits -vf scale and uses 128k / ultrafast
  const draftArgs = buildV2FfmpegArgs({
    fps: 30,
    width: 1920,
    height: 1080,
    format: 'png',
    supersample: 1,
    qualityPreset: 'draft',
    encoder: 'h264_nvenc',
    wavPath: '/tmp/mix.wav',
    outPath: '/tmp/draft.mp4',
  });
  assert.equal(draftArgs[draftArgs.indexOf('-vcodec') + 1], 'png');
  assert.equal(draftArgs.includes('-vf'), false);
  assert.equal(draftArgs[draftArgs.indexOf('-c:v') + 1], 'h264_nvenc');
  assert.equal(draftArgs[draftArgs.indexOf('-b:a') + 1], '128k');
  assert.equal(draftArgs[draftArgs.indexOf('-ar') + 1], '48000');
});

test('buildMuxAnnexBArgs supports qualityPreset, audioBitrate, audioFilter, and 48000 Hz AAC', () => {
  const deliveryArgs = buildMuxAnnexBArgs({
    h264Path: '/tmp/v.h264',
    wavPath: '/tmp/a.wav',
    absOutPath: '/tmp/out.mp4',
    fps: 30,
    totalDuration: 12,
    qualityPreset: 'delivery',
    audioFilter: 'loudnorm=I=-14',
  });
  assert.equal(deliveryArgs[deliveryArgs.indexOf('-b:a') + 1], '256k');
  assert.equal(deliveryArgs[deliveryArgs.indexOf('-ar') + 1], '48000');
  assert.equal(deliveryArgs[deliveryArgs.indexOf('-af') + 1], 'loudnorm=I=-14');

  const overrideArgs = buildMuxAnnexBArgs({
    h264Path: '/tmp/v.h264',
    wavPath: '/tmp/a.wav',
    absOutPath: '/tmp/out.mp4',
    qualityPreset: 'draft',
    audioBitrate: '320k',
  });
  assert.equal(overrideArgs[overrideArgs.indexOf('-b:a') + 1], '320k');
  assert.ok(resolveWebCodecsBitrate({ width: 1080, height: 1920, fps: 30, qualityPreset: 'delivery' })
    > resolveWebCodecsBitrate({ width: 1080, height: 1920, fps: 30, qualityPreset: 'draft' }));
});

// --- 3. Concurrency, segment ranges, SRT, loopback helper ---

test('resolveV2Concurrency scales auto by CPU cores & frames and caps at MAX_BROWSER_INSTANCES', () => {
  assert.equal(MAX_BROWSER_INSTANCES, 6);
  assert.equal(resolveV2Concurrency('auto', 300, 16), 6);
  assert.equal(resolveV2Concurrency('auto', 300, 8), 4);
  assert.equal(resolveV2Concurrency('auto', 300, 4), 2);
  assert.equal(resolveV2Concurrency('auto', 300, 2), 1);
  assert.equal(resolveV2Concurrency('auto', 10, 16), 1);
  assert.equal(resolveV2Concurrency('auto', 30, 16), 2);
  assert.equal(resolveV2Concurrency(12, 300, 16), 6);
  assert.equal(resolveV2Concurrency(4, 2, 16), 2);
});

test('computeSegmentRanges partitions frames contiguously without gaps', () => {
  const ranges = computeSegmentRanges(250, 30, 3);
  assert.equal(ranges.length, 3);
  assert.deepEqual(ranges, [
    { index: 0, startFrame: 0, endFrame: 90, frameCount: 90 },
    { index: 1, startFrame: 90, endFrame: 180, frameCount: 90 },
    { index: 2, startFrame: 180, endFrame: 250, frameCount: 70 },
  ]);
});

test('formatSrtFromCues emits valid SRT blocks and skips empty cues', () => {
  const srt = formatSrtFromCues([
    { start: 0, end: 1.5, text: 'Hello world' },
    { start: 1.5, end: 2.0, text: '   ' },
    { start: 65.125, end: 68.5, text: 'Second line' },
  ]);
  assert.equal(
    srt,
    '1\n00:00:00,000 --> 00:00:01,500\nHello world\n\n2\n00:01:05,125 --> 00:01:08,500\nSecond line\n',
  );
  assert.equal(formatSrtFromCues([]), '');
});

test('isLoopbackRequest accepts loopback Host/Origin and rejects external origins/hosts', () => {
  assert.equal(isLoopbackRequest({ headers: { host: '127.0.0.1:4321' } }), true);
  assert.equal(isLoopbackRequest({ headers: { host: 'localhost:4321', origin: 'http://localhost:4321' } }), true);
  assert.equal(isLoopbackRequest({ headers: { host: '[::1]:4321', origin: 'http://[::1]:4321' } }), true);
  assert.equal(isLoopbackRequest({ headers: { host: '127.0.0.1:4321', origin: 'https://evil.com' } }), false);
  assert.equal(isLoopbackRequest({ headers: { host: '127.0.0.1:4321', origin: 'null' } }), false);
  assert.equal(isLoopbackRequest({ headers: { host: 'evil.com:4321' } }), false);
  assert.equal(isLoopbackRequest({ headers: { host: '127.0.0.1.evil.com:4321' } }), false);
});

// --- 4. HTTP server security, audio-meta.json, Range/206 ---

test('static server enforces loopback Origin/Host (403), POST body caps (413), serves audio-meta.json and Range/206', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-http-'));
  const wavFile = path.join(dir, 'sample.wav');
  const staticFile = path.join(dir, 'data.bin');
  fs.writeFileSync(wavFile, Buffer.from('RIFF0123456789WAVEfmt_0123456789abcdefghij'));
  fs.writeFileSync(staticFile, Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'));

  const chunksReceived = [];
  const server = await startV2StaticServer({
    baseDir: dir,
    audioMeta: { cues: [{ start: 0, end: 1, text: 'hi' }], audioLevel: [0.1, 0.5], duration: 2.5 },
    onChunk: async (buf) => { chunksReceived.push(buf.length); },
    onProgressPost: () => {},
    preview: {
      getMeta: async () => ({ studio: true }),
      getAudioPath: () => wavFile,
      onStyleframe: async (t) => ({ path: 'ok.png', t }),
    },
  });

  try {
    // 1. Non-loopback Origin => 403
    const badOrigin = await httpReq(`${server.baseUrl}/__codepop__/styleframe`, {
      method: 'POST',
      headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: 0 }),
    });
    assert.equal(badOrigin.status, 403);

    // 2. Non-loopback Host => 403
    const badHost = await httpReq(`${server.baseUrl}/__codepop__/audio-meta.json`, {
      method: 'GET',
      headers: { Host: 'evil.example:4321' },
    });
    assert.equal(badHost.status, 403);

    // 3. Oversized JSON POST (> 64 KiB) => 413
    const bigJson = 'x'.repeat(MAX_JSON_POST_BYTES + 128);
    const overJson = await httpReq(`${server.baseUrl}/__codepop__/styleframe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigJson,
    });
    assert.equal(overJson.status, 413);

    const overProgress = await httpReq(`${server.baseUrl}/__wc_progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigJson,
    });
    assert.equal(overProgress.status, 413);

    // 4. Oversized WebCodecs chunk (> 8 MiB) => 413 (via declared Content-Length)
    const overChunk = await httpReq(`${server.baseUrl}/__wc_chunk`, {
      method: 'POST',
      headers: { 'Content-Length': String(MAX_WC_CHUNK_BYTES + 1024) },
      body: Buffer.alloc(16),
    });
    assert.equal(overChunk.status, 413);

    // Valid small chunk => 204
    const okChunk = await httpReq(`${server.baseUrl}/__wc_chunk`, {
      method: 'POST',
      body: Buffer.from([1, 2, 3, 4]),
    });
    assert.equal(okChunk.status, 204);
    assert.deepEqual(chunksReceived, [4]);

    // 5. GET /__codepop__/audio-meta.json
    const audioMetaRes = await httpReq(`${server.baseUrl}/__codepop__/audio-meta.json`);
    assert.equal(audioMetaRes.status, 200);
    assert.deepEqual(JSON.parse(audioMetaRes.text), {
      cues: [{ start: 0, end: 1, text: 'hi' }],
      audioLevel: [0.1, 0.5],
      duration: 2.5,
    });

    // 6. Range/206 on static file & preview-audio.wav
    const rangeStatic = await httpReq(`${server.baseUrl}/data.bin`, {
      headers: { Range: 'bytes=0-9' },
    });
    assert.equal(rangeStatic.status, 206);
    assert.equal(rangeStatic.text, '0123456789');
    assert.match(String(rangeStatic.headers['content-range']), /^bytes 0-9\/36$/);

    const rangeAudio = await httpReq(`${server.baseUrl}/__codepop__/preview-audio.wav`, {
      headers: { Range: 'bytes=0-15' },
    });
    assert.equal(rangeAudio.status, 206);
    assert.equal(rangeAudio.body.length, 16);
    assert.equal(rangeAudio.text, 'RIFF0123456789WA');
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- 5. startV2Preview startup syntax-error resilience & recovery ---

test('startV2Preview survives an initial syntax-error film.mjs and recovers automatically on fix', { timeout: 15000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-preview-'));
  const filmPath = path.join(dir, 'film.mjs');
  fs.writeFileSync(filmPath, 'export const meta = { width: 640, height: 360, duration: 2;\n// broken syntax\n', 'utf8');

  const preview = await startV2Preview({ filmPath, port: 0, noAudio: true });
  let sseReq = null;
  try {
    // Server started even though film.mjs had a syntax error
    assert.ok(preview.port > 0);
    assert.ok(preview.error, 'expected initial startup error to be captured');
    assert.equal(preview.meta, null);

    const brokenMeta = await httpReq(`${preview.server.baseUrl}/__codepop__/preview-meta.json`);
    assert.equal(brokenMeta.status, 200);
    const brokenJson = JSON.parse(brokenMeta.text);
    assert.ok(brokenJson.error);

    // Connect SSE client: should receive initial reload-error, then reload after fix
    const events = [];
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for SSE recovery; got events: ${JSON.stringify(events)}`)), 10000);
      let buf = '';
      let fixed = false;
      sseReq = http.get(`${preview.server.baseUrl}/__codepop__/events`, { agent: false }, (res) => {
        res.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          const frames = buf.split('\n\n');
          buf = frames.pop() || '';
          for (const frame of frames) {
            const evMatch = frame.match(/^event:\s*(.+)$/m);
            const dataMatch = frame.match(/^data:\s*(.+)$/m);
            if (!evMatch) continue;
            const evName = evMatch[1].trim();
            const payload = dataMatch ? JSON.parse(dataMatch[1]) : {};
            events.push({ event: evName, payload });

            if (evName === 'reload-error' && !fixed) {
              fixed = true;
              // Fix film.mjs on disk to trigger hot-reload recovery
              fs.writeFileSync(
                filmPath,
                [
                  'export const meta = { width: 640, height: 360, fps: 30, duration: 3, title: "recovered" };',
                  'export function mount(root) { root.dataset.ok = "1"; }',
                  'export function render() {}',
                ].join('\n'),
                'utf8',
              );
            } else if (evName === 'reload') {
              clearTimeout(timer);
              resolve();
            }
          }
        });
      });
      sseReq.on('error', (err) => {
        if (!fixed) { clearTimeout(timer); reject(err); }
      });
    });

    assert.ok(events.some((e) => e.event === 'reload-error'), 'expected initial reload-error SSE event');
    const reloadEv = events.find((e) => e.event === 'reload');
    assert.ok(reloadEv, 'expected reload SSE event after fixing film.mjs');
    assert.equal(reloadEv.payload.meta.duration, 3);

    const recoveredMeta = await httpReq(`${preview.server.baseUrl}/__codepop__/preview-meta.json`);
    assert.equal(recoveredMeta.status, 200);
    const recJson = JSON.parse(recoveredMeta.text);
    assert.equal(recJson.error, null);
    assert.equal(recJson.title, 'recovered');
    assert.equal(recJson.duration, 3);

    const audioMeta = await httpReq(`${preview.server.baseUrl}/__codepop__/audio-meta.json`);
    assert.equal(audioMeta.status, 200);
    assert.equal(JSON.parse(audioMeta.text).duration, 3);
  } finally {
    try { sseReq?.destroy(); } catch { /* ignore */ }
    await preview.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
