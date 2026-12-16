// P0: flash-frame hardening + safe zone on by default.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveSafeZone, defaultSafeZonePlatform } from '../src/v2/sdk/layout.mjs';
import { detectStructuralPops, parseCutRanges, auditVideo } from '../src/audit.mjs';
import { mergeCheckTimestamps } from '../src/v2/check.mjs';
import { checkAudioTools } from '../src/audio/voiceover.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'codepop.mjs');

// --- safe zone resolution ---

test('safe zone defaults on from frame shape, meta, and explicit opt-out', () => {
  assert.equal(defaultSafeZonePlatform(1080, 1440), 'douyin-9x16');
  assert.equal(defaultSafeZonePlatform(1920, 1080), 'youtube-16x9');
  assert.equal(defaultSafeZonePlatform(1080, 1080), 'generic');

  const portrait = resolveSafeZone({ width: 1080, height: 1440 });
  assert.equal(portrait.platform, 'douyin-9x16');
  assert.equal(portrait.left, Math.round(1080 * 0.12));
  assert.equal(portrait.right, Math.round(1080 * 0.14));

  const fromMeta = resolveSafeZone({ width: 1920, height: 1080, meta: { platform: 'title-safe-80' } });
  assert.equal(fromMeta.platform, 'title-safe-80');

  assert.equal(resolveSafeZone({ width: 1080, height: 1440, safeZone: 'none' }), null);
  assert.equal(resolveSafeZone({ width: 1080, height: 1440, safeZone: false }), null);
  assert.equal(resolveSafeZone({ width: 1080, height: 1440, meta: { safeZone: false } }), null);

  const explicit = resolveSafeZone({ width: 1080, height: 1440, safeZone: 'generic', meta: { platform: 'douyin' } });
  assert.equal(explicit.platform, 'generic');
  assert.equal(explicit.left, Math.round(1080 * 0.06));

  const custom = resolveSafeZone({ width: 1000, height: 1000, safeZone: { x: 100, y: 50, w: 800, h: 900 } });
  assert.deepEqual(
    { x: custom.x, y: custom.y, w: custom.w, h: custom.h, right: custom.right, bottom: custom.bottom },
    { x: 100, y: 50, w: 800, h: 900, right: 100, bottom: 50 },
  );
});

// --- structural pop detection ---

function grayFrames(w, h, painters) {
  const buf = Buffer.alloc(w * h * painters.length);
  painters.forEach((paint, f) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) buf[f * w * h + y * w + x] = paint(x, y);
    }
  });
  return buf;
}

test('structural pops catch same-luma scene bleed and partial darkening', () => {
  const W = 64; const H = 64;
  const base = (x) => (x < W / 2 ? 200 : 40); // mean luma 120
  const bleed = (x) => (x < W / 2 ? 40 : 200); // same mean luma, mirrored content
  const frames = grayFrames(W, H, [base, base, bleed, base, base]);
  const pops = detectStructuralPops(frames, W, H, 30);
  assert.equal(pops.length, 1);
  assert.equal(pops[0].frame, 2);
  assert.equal(pops[0].kind, 'pop');
  assert.ok(Math.abs(pops[0].deltaLuma) < 1, 'mean luma unchanged: old detector would miss this');

  const dark = (x, y) => (y < H / 2 ? 60 : base(x)); // top half darkens one frame
  const frames2 = grayFrames(W, H, [base, base, dark, base, base]);
  const pops2 = detectStructuralPops(frames2, W, H, 30);
  assert.equal(pops2.length, 1);
  assert.equal(pops2[0].frame, 2);
});

test('structural pops catch wrong first/last frame, ignore persistent cuts and motion', () => {
  const W = 64; const H = 64;
  const a = () => 40;
  const b = () => 200;
  const first = detectStructuralPops(grayFrames(W, H, [b, a, a, a]), W, H, 30);
  assert.equal(first.length, 1);
  assert.equal(first[0].kind, 'first-frame');

  const last = detectStructuralPops(grayFrames(W, H, [a, a, a, b]), W, H, 30);
  assert.equal(last.length, 1);
  assert.equal(last[0].kind, 'last-frame');

  // Intentional cut: new scene persists -> no pop.
  assert.equal(detectStructuralPops(grayFrames(W, H, [a, a, b, b, b]), W, H, 30).length, 0);
  // Steady motion: baseline keeps moving -> no pop.
  const pan = [0, 1, 2, 3, 4].map((i) => (x) => Math.min(255, x * 3 + i * 30));
  assert.equal(detectStructuralPops(grayFrames(W, H, pan), W, H, 30).length, 0);
});

test('parseCutRanges turns meta.cuts seconds and pairs into allow ranges', () => {
  const ranges = parseCutRanges([1.5, [3, 3.4], 'bogus']);
  assert.equal(ranges.length, 2);
  assert.ok(ranges[0].start <= 1.5 && ranges[0].end >= 1.5);
  assert.deepEqual(ranges[1], { start: 3, end: 3.4 });
});

// --- check timestamps ---

test('mergeCheckTimestamps adds explicit times and cue boundaries', () => {
  const merged = mergeCheckTimestamps(10, 30, [0, 5, 9.967], [2.5], [{ start: 3, end: 4 }]);
  for (const t of [0, 2.5, 2.967, 3, 3.033, 3.967, 4, 4.033, 5]) {
    assert.ok(merged.includes(t), `expected ${t} in ${merged}`);
  }
  assert.deepEqual(merged, [...merged].sort((x, y) => x - y));
});

// --- stage capture hardening (source-level; browser E2E covers behavior) ---

test('stage settles before capture and records canvas text for the probe', () => {
  const stage = fs.readFileSync(path.join(ROOT, 'src/v2/stage.html'), 'utf8');
  assert.match(stage, /settleFrameForCapture/);
  assert.match(stage, /requestAnimationFrame\(\(\) => requestAnimationFrame/);
  assert.match(stage, /recordCanvasTextBox/);
  assert.match(stage, /canvas text/);
  assert.match(stage, /safeZoneOverlay/);
  const render = fs.readFileSync(path.join(ROOT, 'src/v2/render.mjs'), 'utf8');
  assert.match(render, /Never reuse the probe page/);
  assert.match(render, /slot\.warmed/);
  assert.match(render, /optimizeForSpeed: qualityPreset !== 'delivery'/);
});

// --- init aspects + starter safe zone ---

test('init --aspect 3:4 creates a safe-zone-aware starter film', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-p0-init-'));
  const target = path.join(dir, 'film34');
  const res = spawnSync(process.execPath, [CLI, 'init', target, '--aspect', '3:4'], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const src = fs.readFileSync(path.join(target, 'film.mjs'), 'utf8');
  assert.match(src, /width: 1080/);
  assert.match(src, /height: 1440/);
  assert.match(src, /platform: 'douyin-9x16'/);
  assert.match(src, /ctx\.safeZone/);
});

// --- audit end-to-end on a synthetic flash (ffmpeg only, no browser) ---

test('audit flags a one-frame flash and honors meta.cuts', async (t) => {
  const ffmpeg = checkAudioTools()?.ffmpeg;
  if (!ffmpeg) { t.skip('ffmpeg not available'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-p0-audit-'));
  const mp4 = path.join(dir, 'flash.mp4');
  // 2s gray, with frame 30 (t=1.0s) replaced by white for exactly one frame.
  const gen = spawnSync(ffmpeg, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=0x404040:s=320x568:r=30:d=2',
    '-vf', "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='eq(n,30)'",
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4,
  ], { encoding: 'utf8' });
  assert.equal(gen.status, 0, gen.stderr);

  const report = await auditVideo(mp4, { profile: 'technical', expectAudio: false });
  const popIssue = report.issues.find((i) => i.code === 'SINGLE_FRAME_POPS');
  assert.ok(popIssue, `expected SINGLE_FRAME_POPS, got ${JSON.stringify(report.issues.map((i) => i.code))}`);
  assert.ok(popIssue.times.some((time) => Math.abs(time - 1) < 0.05));

  const filmPath = path.join(dir, 'film.mjs');
  fs.writeFileSync(filmPath, `export const meta = { width: 320, height: 568, fps: 30, duration: 2, cuts: [1.0] };
export function mount() {}
export function render() {}
`);
  const allowed = await auditVideo(mp4, { profile: 'technical', expectAudio: false, filmPath });
  assert.ok(!allowed.issues.some((i) => i.code === 'SINGLE_FRAME_POPS'),
    'meta.cuts should suppress the declared flash');
});
