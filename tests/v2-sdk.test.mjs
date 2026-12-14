import test from 'node:test';
import assert from 'node:assert/strict';

import * as sdk from '../src/v2/sdk/index.mjs';

function makeTextCtx({ cjkWidth = 20, latinWidth = 10 } = {}) {
  const isWide = (ch) => /[\u3000-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/.test(ch);
  const fills = [];
  const ctx = {
    font: '400 20px sans-serif',
    textAlign: 'left',
    fills,
    measureText(str) {
      let width = 0;
      for (const ch of Array.from(String(str ?? ''))) {
        width += isWide(ch) ? cjkWidth : latinWidth;
      }
      return { width };
    },
    fillText(str, x, y) {
      fills.push({ str, x, y, align: ctx.textAlign });
    },
  };
  return ctx;
}

// --- 1. layout.mjs: CJK-aware wrapText, kinsoku, tracked text, safe zones ---

test('wrapText preserves explicit newlines, wraps Latin words cleanly, and breaks overlong words', () => {
  const ctx = makeTextCtx({ cjkWidth: 20, latinWidth: 10 });
  assert.deepEqual(sdk.wrapText(ctx, 'The quick brown fox', 95), ['The quick', 'brown fox']);
  assert.deepEqual(sdk.wrapText(ctx, 'Line1\n\nLine3\r\nLine4', 200), ['Line1', '', 'Line3', 'Line4']);
  assert.deepEqual(sdk.wrapText(ctx, 'Supercalifragilistic', 60), ['Superc', 'alifra', 'gilist', 'ic']);

  // Font argument is applied and restored; null ctx stays safe.
  ctx.font = '400 16px serif';
  sdk.wrapText(ctx, 'abc', 100, '700 40px sans-serif');
  assert.equal(ctx.font, '400 16px serif');
  assert.deepEqual(sdk.wrapText(null, 'a\nb', 50), ['a', 'b']);
});

test('wrapText wraps CJK/kana/hangul char-by-char, keeps mixed Latin words intact, and enforces kinsoku', () => {
  const ctx = makeTextCtx({ cjkWidth: 20, latinWidth: 10 });

  // Pure CJK wraps char-by-char (maxWidth=80 fits 4 chars).
  assert.deepEqual(sdk.wrapText(ctx, '人工智能改变世界', 80), ['人工智能', '改变世界']);

  // Mixed CJK + Latin keeps 'CodePop' intact (70px) instead of breaking mid-word.
  assert.deepEqual(sdk.wrapText(ctx, '用CodePop做视频', 100), ['用CodePop', '做视频']);

  // Kinsoku line-start prohibited punctuation never starts a wrapped line.
  const lines1 = sdk.wrapText(ctx, '人工智能。下一句', 80);
  assert.deepEqual(lines1, ['人工智', '能。下一', '句']);
  for (const line of lines1) assert.ok(!/^[。，、！？：；》）】」』.,!?:;)]/.test(line));

  // Multiple prohibited punctuation samples (Chinese, Japanese kana, Korean hangul, ASCII).
  for (const sample of [
    '这是一个测试，看看标点！是否换行？',
    'テスト文章です。次の行へ！',
    '한국어테스트입니다。다음줄',
    'Hello world, next line! End.',
  ]) {
    const wrapped = sdk.wrapText(ctx, sample, 100);
    assert.ok(wrapped.length >= 2);
    for (const line of wrapped) {
      assert.ok(!/^[。，、！？：；》）】」』.,!?:;)]/.test(line), `kinsoku violated on "${line}"`);
    }
  }

  // Opening bracket is pulled to next line instead of being orphaned at line end.
  const bracketLines = sdk.wrapText(ctx, '测试（内容）完成', 60);
  assert.ok(!bracketLines.some((l) => l.endsWith('（')));
});

test('measureTrackedText and fillTrackedText handle tracking and left/center/right alignment', () => {
  const ctx = makeTextCtx({ cjkWidth: 20, latinWidth: 10 });

  assert.equal(sdk.measureTrackedText(ctx, 'ABCD', 0), 40);
  assert.equal(sdk.measureTrackedText(ctx, 'ABCD', 4), 40 + 3 * 4);
  assert.equal(sdk.measureTrackedText(ctx, '你好', 6), 40 + 6);
  assert.equal(sdk.measureTrackedText(ctx, 'A', 10), 10);
  assert.equal(sdk.measureTrackedText(ctx, '', 10), 0);

  // Left alignment with tracking=4
  ctx.textAlign = 'center';
  const wLeft = sdk.fillTrackedText(ctx, 'ABC', 100, 50, 4, 'left');
  assert.equal(wLeft, 38);
  assert.equal(ctx.textAlign, 'center'); // restored
  assert.deepEqual(ctx.fills.map((f) => [f.str, f.x, f.y]), [
    ['A', 100, 50],
    ['B', 114, 50],
    ['C', 128, 50],
  ]);

  // Center alignment: starts at x - totalWidth/2 = 200 - 19 = 181
  ctx.fills.length = 0;
  sdk.fillTrackedText(ctx, 'ABC', 200, 80, 4, 'center');
  assert.deepEqual(ctx.fills.map((f) => [f.str, f.x]), [
    ['A', 181],
    ['B', 195],
    ['C', 209],
  ]);

  // Right alignment: starts at x - totalWidth = 300 - 38 = 262
  ctx.fills.length = 0;
  sdk.fillTrackedText(ctx, 'ABC', 300, 90, 4, 'right');
  assert.deepEqual(ctx.fills.map((f) => [f.str, f.x]), [
    ['A', 262],
    ['B', 276],
    ['C', 290],
  ]);
});

test('SAFE_ZONE_PLATFORMS and safeZone/safeArea expose youtube-16x9, action-safe-90, title-safe-80 without breaking existing presets', () => {
  assert.equal(sdk.SAFE_ZONE_PLATFORMS.none, null);
  assert.equal(sdk.SAFE_ZONE_PLATFORMS.douyin, 'douyin-9x16');
  assert.equal(sdk.SAFE_ZONE_PLATFORMS.reels, 'reels-9x16');
  assert.equal(sdk.SAFE_ZONE_PLATFORMS.shorts, 'shorts-9x16');
  assert.equal(sdk.SAFE_ZONE_PLATFORMS.youtube, 'youtube-16x9');
  assert.equal(sdk.SAFE_ZONE_PLATFORMS['action-safe-90'], 'action-safe-90');
  assert.equal(sdk.SAFE_ZONE_PLATFORMS['title-safe-80'], 'title-safe-80');

  const yt = sdk.safeZone(1920, 1080, 'youtube-16x9');
  assert.deepEqual(yt, sdk.safeArea({ width: 1920, height: 1080, platform: 'youtube-16x9' }));
  assert.deepEqual(yt, sdk.safeZone(1920, 1080, 'youtube'));
  assert.equal(yt.top, Math.round(1080 * 0.08));
  assert.equal(yt.bottom, Math.round(1080 * 0.12));

  const action = sdk.safeZone(1920, 1080, 'action-safe-90');
  assert.deepEqual(action, {
    top: 54, right: 96, bottom: 54, left: 96, x: 96, y: 54, w: 1728, h: 972,
  });

  const title = sdk.safeZone(1920, 1080, 'title-safe-80');
  assert.deepEqual(title, {
    top: 108, right: 192, bottom: 108, left: 192, x: 192, y: 108, w: 1536, h: 864,
  });

  // Existing presets unchanged
  const douyin = sdk.safeZone(1080, 2060, 'douyin-9x16');
  assert.equal(douyin.top, Math.round(2060 * 0.12));
  assert.equal(douyin.right, Math.round(1080 * 0.14));
  assert.equal(douyin.bottom, Math.round(2060 * 0.22));
  assert.equal(douyin.left, Math.round(1080 * 0.12));

  const generic = sdk.safeZone(1000, 1000, 'generic');
  assert.equal(generic.top, 60);
  assert.equal(generic.w, 880);
});

// --- 2. motion.mjs: smoothstep, progress, envelope, createTimeline, createWaypointTrack ---

test('smoothstep, progress, and envelope compute exact clamped values', () => {
  assert.equal(sdk.smoothstep(2, 4, 1), 0);
  assert.equal(sdk.smoothstep(2, 4, 2), 0);
  assert.equal(sdk.smoothstep(2, 4, 3), 0.5);
  assert.equal(sdk.smoothstep(2, 4, 2.5), 0.15625); // 0.25^2 * (3 - 0.5)
  assert.equal(sdk.smoothstep(2, 4, 5), 1);
  assert.equal(sdk.smoothstep(2, 2, 1.9), 0);
  assert.equal(sdk.smoothstep(2, 2, 2), 1);
  // 1-arg easing mode
  assert.equal(sdk.smoothstep(0.5), 0.5);
  assert.equal(sdk.smoothstep(-1), 0);
  assert.equal(sdk.smoothstep(2), 1);

  assert.equal(sdk.progress(0, 2, 6), 0);
  assert.equal(sdk.progress(4, 2, 6), 0.5);
  assert.equal(sdk.progress(8, 2, 6), 1);
  assert.equal(sdk.progress(1, 2, 2), 0);
  assert.equal(sdk.progress(2, 2, 2), 1);
  assert.equal(sdk.progress(3, 2, 1), 1);

  // Envelope: fade-in [1,2], hold [2,4], fade-out [4,5]
  assert.equal(sdk.envelope(0.5, 1, 2, 4, 5), 0);
  assert.equal(sdk.envelope(1, 1, 2, 4, 5), 0);
  assert.equal(sdk.envelope(1.5, 1, 2, 4, 5), 0.5);
  assert.equal(sdk.envelope(2, 1, 2, 4, 5), 1);
  assert.equal(sdk.envelope(3, 1, 2, 4, 5), 1);
  assert.equal(sdk.envelope(4, 1, 2, 4, 5), 1);
  assert.equal(sdk.envelope(4.5, 1, 2, 4, 5), 0.5);
  assert.equal(sdk.envelope(5, 1, 2, 4, 5), 0);
  assert.equal(sdk.envelope(6, 1, 2, 4, 5), 0);
  // Custom linear ease
  assert.ok(Math.abs(sdk.envelope(1.25, 1, 2, 4, 5, (u) => u) - 0.25) < 1e-12);
  assert.ok(Math.abs(sdk.envelope(4.25, 1, 2, 4, 5, (u) => u) - 0.75) < 1e-12);
});

test('createTimeline supports duration-based and explicit start/end segments deterministically', () => {
  const tl = sdk.createTimeline([
    { id: 'intro', duration: 2 },
    { id: 'body', duration: 3 },
    { id: 'outro', duration: 1 },
  ]);
  assert.equal(tl.duration, 6);
  assert.deepEqual(tl(0), {
    active: true, id: 'intro', index: 0, start: 0, end: 2, duration: 2, localT: 0, progress: 0,
  });
  assert.deepEqual(tl(2), {
    active: true, id: 'body', index: 1, start: 2, end: 5, duration: 3, localT: 0, progress: 0,
  });
  const mid = tl(3.5);
  assert.equal(mid.active, true);
  assert.equal(mid.id, 'body');
  assert.equal(mid.localT, 1.5);
  assert.equal(mid.progress, 0.5);
  assert.equal(tl(-0.1).active, false);
  assert.equal(tl(6).active, false);
  assert.equal(tl(6).index, -1);

  // Explicit start/end with gap
  const gapped = sdk.createTimeline([
    { id: 'a', start: 1, end: 2 },
    { id: 'b', start: 4, end: 6 },
  ]);
  assert.equal(gapped(0.5).active, false);
  assert.equal(gapped(1.5).id, 'a');
  assert.equal(gapped(3).active, false);
  assert.equal(gapped(5).id, 'b');
  assert.equal(gapped(5).progress, 0.5);
});

test('createWaypointTrack interpolates multi-field and scalar tracks with easing and critically-damped springs', () => {
  // Eased 2D track (unsorted input normalized)
  const xyTrack = sdk.createWaypointTrack([
    { t: 2, x: 200, y: 100 },
    { t: 0, x: 0, y: 0 },
    { t: 4, x: 200, y: 300 },
  ], { ease: (u) => u });

  assert.deepEqual(xyTrack(-1), { x: 0, y: 0 });
  assert.deepEqual(xyTrack(1), { x: 100, y: 50 });
  assert.deepEqual(xyTrack(2), { x: 200, y: 100 });
  assert.deepEqual(xyTrack(3), { x: 200, y: 200 });
  assert.deepEqual(xyTrack(9), { x: 200, y: 300 });

  // Critically-damped spring scalar track: monotonic (no overshoot) & deterministic
  const spTrack = sdk.createWaypointTrack([
    { t: 0, value: 0 },
    { t: 2, value: 100 },
  ], { mode: 'spring', stiffness: 160 });

  assert.equal(spTrack(0).value, 0);
  assert.equal(spTrack(2).value, 100);
  let prev = 0;
  for (let t = 0.1; t <= 2.0001; t += 0.1) {
    const v = spTrack(t).value;
    assert.ok(v >= prev - 1e-9 && v <= 100 + 1e-9, `expected critically damped monotonic value, got ${v}`);
    assert.equal(v, spTrack(t).value);
    prev = v;
  }
});

// --- 3. optics.mjs: parseColor, mixColor, withAlpha ---

test('parseColor, mixColor, and withAlpha handle all color formats cleanly', () => {
  assert.deepEqual(sdk.parseColor('#f0a'), { r: 255, g: 0, b: 170, a: 1 });
  const c4 = sdk.parseColor('#f0a8');
  assert.equal(c4.r, 255); assert.equal(c4.g, 0); assert.equal(c4.b, 170);
  assert.ok(Math.abs(c4.a - 0x88 / 255) < 1e-9);
  assert.deepEqual(sdk.parseColor('#123456'), { r: 0x12, g: 0x34, b: 0x56, a: 1 });
  const c8 = sdk.parseColor('#12345680');
  assert.equal(c8.r, 0x12); assert.equal(c8.g, 0x34); assert.equal(c8.b, 0x56);
  assert.ok(Math.abs(c8.a - 0x80 / 255) < 1e-9);
  assert.deepEqual(sdk.parseColor('rgb(10, 20, 30)'), { r: 10, g: 20, b: 30, a: 1 });
  assert.deepEqual(sdk.parseColor('rgba(10, 20, 30, 0.25)'), { r: 10, g: 20, b: 30, a: 0.25 });
  assert.deepEqual(sdk.parseColor('rgb(10 20 30 / 50%)'), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.deepEqual(sdk.parseColor([100, 150, 200]), { r: 100, g: 150, b: 200, a: 1 });
  assert.deepEqual(sdk.parseColor([100, 150, 200, 0.4]), { r: 100, g: 150, b: 200, a: 0.4 });
  assert.equal(sdk.parseColor('not-a-color'), null);

  assert.equal(sdk.withAlpha('#ff8000', 0.5), 'rgba(255, 128, 0, 0.5)');
  assert.equal(sdk.withAlpha([10, 20, 30], 2), 'rgba(10, 20, 30, 1)');
  assert.equal(sdk.withAlpha('rgb(10, 20, 30)', -0.5), 'rgba(10, 20, 30, 0)');

  assert.equal(sdk.mixColor('#000000', '#ffffff', 0), 'rgb(0, 0, 0)');
  assert.equal(sdk.mixColor('#000000', '#ffffff', 1), 'rgb(255, 255, 255)');
  assert.equal(sdk.mixColor('#000000', '#ffffff', 0.5), 'rgb(128, 128, 128)');
  assert.equal(sdk.mixColor('rgba(0, 0, 0, 0)', 'rgba(200, 100, 50, 1)', 0.5), 'rgba(100, 50, 25, 0.5)');
});

// --- 4. camera.mjs: createCameraTrack, applyCamera, toCssTransform ---

test('createCameraTrack supports range segments and keyframes with log-zoom + 1/s focus weighting', () => {
  // Keyframe list with linear ease: midpoint zoom must equal geometric mean sqrt(1 * 100) = 10
  const kfTrack = sdk.createCameraTrack([
    { t: 0, x: 0, y: 0, zoom: 1 },
    { t: 2, x: 100, y: 50, zoom: 100, ease: (u) => u },
    { t: 4, x: 300, y: 50, zoom: 100, ease: (u) => u },
  ]);

  const at0 = kfTrack(0);
  const at1 = kfTrack(1);
  const at2 = kfTrack(2);
  const at3 = kfTrack(3);
  assert.ok(Math.abs(at0.zoom - 1) < 1e-9);
  assert.ok(Math.abs(at1.zoom - 10) < 1e-9);
  assert.ok(Math.abs(at2.zoom - 100) < 1e-9);
  // Matches createLogCamera 1/s focus weighting exactly
  const refCam = sdk.createLogCamera({ s0: 1, s1: 100, x0: 0, y0: 0, x1: 100, y1: 50 });
  assert.ok(Math.abs(at1.x - refCam.eval(0.5).x) < 1e-9);
  assert.ok(Math.abs(at1.y - refCam.eval(0.5).y) < 1e-9);
  // Pure pan segment [2, 4]
  assert.ok(Math.abs(at3.x - 200) < 1e-9);
  assert.ok(Math.abs(at3.zoom - 100) < 1e-9);

  // Range segments with hold gap [1, 3]
  const rangeTrack = sdk.createCameraTrack([
    { start: 0, end: 1, from: { x: 0, y: 0, zoom: 1 }, to: { x: 50, y: 20, zoom: 4 }, ease: (u) => u },
    { start: 3, end: 5, from: { x: 50, y: 20, zoom: 4 }, to: { x: 50, y: 20, zoom: 1 }, ease: (u) => u },
  ]);
  assert.ok(Math.abs(rangeTrack(0.5).zoom - 2) < 1e-9);
  assert.equal(rangeTrack(2).zoom, 4);
  assert.equal(rangeTrack(2).x, 50);
  assert.ok(Math.abs(rangeTrack(4).zoom - 2) < 1e-9);
  assert.equal(rangeTrack(10).zoom, 1);
});

test('toCssTransform mathematically matches Canvas applyCamera and createLogCamera.project', () => {
  const W = 1920;
  const H = 1080;
  const cam = { x: 420, y: 260, zoom: 2.5 };

  // 1. Simulate Canvas 2D matrix ops recorded by applyCamera
  let m = [1, 0, 0, 1, 0, 0]; // [a, b, c, d, e, f]
  const mul = (m1, m2) => [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
  const fakeCanvas = {
    translate: (tx, ty) => { m = mul(m, [1, 0, 0, 1, tx, ty]); },
    scale: (sx, sy) => { m = mul(m, [sx, 0, 0, sy, 0, 0]); },
    rotate: (r) => { m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
  };
  sdk.applyCamera(fakeCanvas, cam, W, H);
  const applyMatrix = (lx, ly) => ({ x: m[0] * lx + m[2] * ly + m[4], y: m[1] * lx + m[3] * ly + m[5] });

  // 2. Parse CSS transform `translate3d(tx, ty, 0) scale(s)` with transform-origin: 0 0
  const css = sdk.toCssTransform(cam, W, H);
  const match = css.match(/^translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*0\)\s+scale\(([-\d.]+)\)$/);
  assert.ok(match, `unexpected CSS transform: ${css}`);
  const tx = Number(match[1]);
  const ty = Number(match[2]);
  const s = Number(match[3]);
  const applyCss = (lx, ly) => ({ x: lx * s + tx, y: ly * s + ty });

  // 3. Verify world focus lands at viewport center and arbitrary points match identically
  const logCam = sdk.createLogCamera({ s0: 2.5, s1: 2.5, x0: 420, y0: 260, x1: 420, y1: 260, width: W, height: H });
  for (const [lx, ly] of [[420, 260], [0, 0], [1920, 1080], [-300, 777]]) {
    const pCanvas = applyMatrix(lx, ly);
    const pCss = applyCss(lx, ly);
    const pProj = logCam.project(lx, ly, 0);
    assert.ok(Math.abs(pCanvas.x - pCss.x) < 1e-6);
    assert.ok(Math.abs(pCanvas.y - pCss.y) < 1e-6);
    assert.ok(Math.abs(pCanvas.x - pProj.x) < 1e-6);
    assert.ok(Math.abs(pCanvas.y - pProj.y) < 1e-6);
  }
  assert.deepEqual(applyCss(420, 260), { x: W * 0.5, y: H * 0.5 });

  // Identity camera centered on viewport center
  assert.equal(sdk.toCssTransform({ x: 960, y: 540, zoom: 1 }, 1920, 1080), 'translate3d(0px, 0px, 0) scale(1)');

  // Rotation support
  const rotCss = sdk.toCssTransform({ x: 100, y: 50, zoom: 2, rotation: 0.5 }, 1920, 1080);
  assert.match(rotCss, /rotate\(0\.5rad\)/);
});

// --- 5. index.mjs surface export check ---

test('src/v2/sdk/index.mjs re-exports all Wave 3 neutral primitives deterministically', () => {
  const expectedFunctions = [
    'wrapText', 'measureTrackedText', 'fillTrackedText', 'safeArea', 'safeZone',
    'smoothstep', 'progress', 'envelope', 'createTimeline', 'createWaypointTrack',
    'parseColor', 'mixColor', 'withAlpha',
    'createLogCamera', 'createCameraTrack', 'applyCamera', 'toCssTransform',
  ];
  for (const name of expectedFunctions) {
    assert.equal(typeof sdk[name], 'function', `expected sdk.${name} to be a function`);
  }
  assert.equal(typeof sdk.SAFE_ZONE_PLATFORMS, 'object');
});
