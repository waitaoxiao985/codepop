import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CdpBrowser, findBrowserExecutable } from '../src/browser.mjs';
import { startV2StaticServer, initV2Page } from '../src/v2/render.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const STAGE_PATH = path.join(ROOT, 'src', 'v2', 'stage.html');
const STAGE_HTML = fs.readFileSync(STAGE_PATH, 'utf8');

// --- 1. Static invariants & Studio Pro UI contract ---

test('stage.html satisfies offline-first and zero-CSS-animation invariants', () => {
  // No external http(s):// URLs anywhere in stage.html
  assert.equal(/https?:\/\//i.test(STAGE_HTML), false, 'stage.html must not contain external http(s):// URLs');
  // No Math.random in stage.html
  assert.equal(/\bMath\.random\b/.test(STAGE_HTML), false, 'stage.html must not use Math.random()');

  // Extract <style> block and ensure zero @keyframes / animation / transition / float: right
  const styleMatch = STAGE_HTML.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  assert.ok(styleMatch, 'expected <style> block in stage.html');
  const css = styleMatch[1];
  assert.equal(/@keyframes\b/i.test(css), false, 'stage.html CSS must not declare @keyframes');
  assert.equal(/\bfloat\s*:\s*right/i.test(css), false, 'stage.html CSS must not use float: right for #cp-fps');
  assert.match(css, /user-select\s*:\s*none/i);
  assert.match(css, /:focus-visible\b/i);
  assert.match(css, /height\s*:\s*calc\(100vh\s*-\s*var\(--studio-h\)\)/i);
});

test('stage.html enforces same-origin ?film= check and exposes Pro Studio controls & ARIA', () => {
  // Security & runtime contracts
  assert.match(STAGE_HTML, /parsed\.origin\s*!==\s*location\.origin/);
  assert.match(STAGE_HTML, /__CODEPOP_V2_PROBE__/);
  assert.match(STAGE_HTML, /__CODEPOP_V2_CHECK_STATE__/);
  assert.match(STAGE_HTML, /__CODEPOP_V2_WC_ABORT__/);
  assert.match(STAGE_HTML, /WEBGL_lose_context/);
  assert.match(STAGE_HTML, /film\.unmount/);
  assert.match(STAGE_HTML, /\/__codepop__\/audio-meta\.json/);
  assert.match(STAGE_HTML, /BATCH_TARGET_BYTES\s*=\s*1024\s*\*\s*1024/);

  // Studio v2 Pro controls & ARIA attributes
  for (const id of [
    'codepop-viewport', 'codepop-stage-sizer', 'cp-play', 'cp-time', 'cp-scrub',
    'cp-cues', 'cp-waveform', 'cp-loop', 'cp-speed', 'cp-mute', 'cp-volume',
    'cp-zones', 'cp-zooms', 'cp-probe-btn', 'cp-probe-drawer', 'cp-help-btn',
    'cp-help-popover', 'cp-export', 'cp-sse-dot', 'cp-status', 'cp-fps', 'cp-error-banner',
  ]) {
    assert.ok(STAGE_HTML.includes(`id="${id}"`), `missing Studio element #${id}`);
  }
  assert.match(STAGE_HTML, /id="cp-scrub"[^>]*aria-label=/);
  assert.match(STAGE_HTML, /id="cp-loop"[^>]*aria-pressed=/);
  assert.match(STAGE_HTML, /id="cp-mute"[^>]*aria-pressed=/);
  assert.match(STAGE_HTML, /id="cp-probe-btn"[^>]*aria-pressed=/);
  assert.match(STAGE_HTML, /data-zoom="fit"/);
  assert.match(STAGE_HTML, /data-zoom="0\.5"/);
  assert.match(STAGE_HTML, /data-zoom="1"/);
  assert.match(STAGE_HTML, /data-zoom="fill"/);
  assert.match(STAGE_HTML, /youtube-16x9/);
  assert.match(STAGE_HTML, /action-safe-90/);
  assert.match(STAGE_HTML, /title-safe-80/);
});

// --- 2. Headless browser verification of runtime fixes, probes & Studio Pro UI ---

test('stage.html runtime: async render, linear audioLevelAt, audio-meta fallback, unmount, origin guard', { timeout: 60000 }, async (t) => {
  const exe = findBrowserExecutable();
  if (!exe) { t.skip('Chrome/Edge not available'); return; }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-ui-rt-'));
  const filmFile = path.join(dir, 'film.mjs');
  fs.writeFileSync(filmFile, `
export const meta = { width: 640, height: 360, fps: 30, duration: 2, title: 'rt-test' };
export function mount(root, ctx) {
  window.__UNMOUNT_COUNT__ = window.__UNMOUNT_COUNT__ || 0;
  window.__CTX_AUDIO_CHECK__ = {
    cuesLen: ctx.cues.length,
    at0: ctx.audioLevelAt(0),
    atMid: ctx.audioLevelAt(1 / 60),
    atBin1: ctx.audioLevelAt(1 / 30),
  };
  const d = document.createElement('div');
  d.id = 'async-out';
  root.appendChild(d);
}
export async function render(t, ctx, state) {
  await Promise.resolve();
  state.renderedT = t;
  const el = ctx.root.querySelector('#async-out');
  if (el) el.textContent = 't=' + t.toFixed(2);
}
export function unmount(root, state) {
  window.__UNMOUNT_COUNT__ = (window.__UNMOUNT_COUNT__ || 0) + 1;
  window.__UNMOUNT_LAST_T__ = state?.renderedT ?? null;
}
`);

  const server = await startV2StaticServer({
    baseDir: dir,
    audioMeta: { cues: [{ start: 0.5, end: 1.0, text: 'hello' }], audioLevel: [0, 1, 0.5], duration: 2 },
  });
  const browser = await CdpBrowser.launch({ executablePath: exe, width: 640, height: 360, browserGpu: 'software' });
  try {
    const page = await browser.createPage({ width: 640, height: 360, deviceScaleFactor: 1 });
    // Init WITHOUT inline cues/audioLevel so stage.html must fetch /__codepop__/audio-meta.json
    await initV2Page(page, server.baseUrl, filmFile, { width: 640, height: 360, fps: 30, duration: 2, title: 'rt-test' }, null, {});
    const audioCheck = await page.evaluate('window.__CTX_AUDIO_CHECK__');
    assert.equal(audioCheck.cuesLen, 1);
    assert.equal(audioCheck.at0, 0);
    assert.ok(Math.abs(audioCheck.atMid - 0.5) < 1e-6, `expected linear lerp 0.5, got ${audioCheck.atMid}`);
    assert.equal(audioCheck.atBin1, 1);

    // Async render must complete before __CODEPOP_V2_SEEK__ resolves
    await page.evaluate('window.__CODEPOP_V2_SEEK__(1.25)');
    const text = await page.evaluate('document.getElementById("async-out")?.textContent');
    assert.equal(text, 't=1.25');

    // Re-init on the same page should invoke unmount(root, state) on previous film
    await page.evaluate(`window.__CODEPOP_V2_INIT__(${JSON.stringify({
      filmUrl: `${server.baseUrl}/film.mjs`,
      width: 640, height: 360, fps: 30, duration: 2, title: 'rt-test', safeZone: null,
    })})`);
    const unmountCount = await page.evaluate('window.__UNMOUNT_COUNT__');
    const unmountLastT = await page.evaluate('window.__UNMOUNT_LAST_T__');
    assert.equal(unmountCount, 1);
    assert.equal(unmountLastT, 1.25);

    // Cross-origin & data: ?film= URLs must be rejected
    await page.goto(`${server.baseUrl}/__codepop__/stage.html?film=https://evil.example/pwn.mjs`);
    const crossErr = await page.evaluate('window.__CODEPOP_V2_ERROR__');
    assert.match(String(crossErr), /Blocked cross-origin/i);

    await page.goto(`${server.baseUrl}/__codepop__/stage.html?film=${encodeURIComponent('data:text/javascript,window.__PWNED__=1')}`);
    const dataErr = await page.evaluate('window.__CODEPOP_V2_ERROR__');
    const pwned = await page.evaluate('window.__PWNED__ || false');
    assert.match(String(dataErr), /Blocked cross-origin/i);
    assert.equal(pwned, false);
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('window.__CODEPOP_V2_PROBE__ detects overlap, safezone, SVG overflow, CSS longhands, WAAPI, broken img without mask-reveal false positives', { timeout: 60000 }, async (t) => {
  const exe = findBrowserExecutable();
  if (!exe) { t.skip('Chrome/Edge not available'); return; }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-ui-probe-'));
  const filmFile = path.join(dir, 'film.mjs');
  fs.writeFileSync(filmFile, `
export const meta = { width: 800, height: 600, fps: 30, duration: 2, title: 'probe-test' };
export function mount(root) {
  root.style.background = '#111';
  // Mask-reveal wrapper (overflow:hidden ancestor, child fits its own box) -> MUST NOT trigger TEXT_CLIPPED
  const mask = document.createElement('div');
  mask.style.cssText = 'position:absolute;left:120px;top:120px;width:200px;height:28px;overflow:hidden;';
  const inner = document.createElement('span');
  inner.style.cssText = 'display:inline-block;transform:translateY(14px);font-size:18px;color:#fff;';
  inner.textContent = 'Masked Reveal';
  mask.appendChild(inner);
  root.appendChild(mask);

  // Invisible hidden text (opacity:0) outside stage -> MUST BE SKIPPED
  const ghost = document.createElement('div');
  ghost.style.cssText = 'position:absolute;left:-200px;top:0;opacity:0;color:#fff;';
  ghost.textContent = 'Hidden Ghost';
  root.appendChild(ghost);

  // Two overlapping visible leaf texts (>25%) -> TEXT_OVERLAP
  const ov1 = document.createElement('div');
  ov1.style.cssText = 'position:absolute;left:200px;top:240px;width:160px;height:40px;font-size:20px;color:#fff;';
  ov1.textContent = 'Overlap A';
  const ov2 = document.createElement('div');
  ov2.style.cssText = 'position:absolute;left:210px;top:245px;width:160px;height:40px;font-size:20px;color:#fff;';
  ov2.textContent = 'Overlap B';
  root.appendChild(ov1);
  root.appendChild(ov2);

  // Text near top-left edge -> TEXT_OUTSIDE_SAFEZONE under title-safe-80
  const edge = document.createElement('div');
  edge.style.cssText = 'position:absolute;left:10px;top:10px;font-size:16px;color:#fff;';
  edge.textContent = 'Edge Title';
  root.appendChild(edge);

  // SVG <text> extending past right edge -> TEXT_OVERFLOW
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '800');
  svg.setAttribute('height', '600');
  svg.style.cssText = 'position:absolute;left:0;top:0;';
  const st = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  st.setAttribute('x', '760');
  st.setAttribute('y', '400');
  st.setAttribute('fill', '#fff');
  st.setAttribute('font-size', '32');
  st.textContent = 'Overflowing SVG Text';
  svg.appendChild(st);
  root.appendChild(svg);

  // CSS longhand + WAAPI
  const animBox = document.createElement('div');
  animBox.style.cssText = 'position:absolute;left:100px;top:450px;width:20px;height:20px;transition-property:opacity;';
  root.appendChild(animBox);
  animBox.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 1000, iterations: Infinity });

  // Broken <img>
  const img = document.createElement('img');
  img.src = '/missing-asset.png';
  root.appendChild(img);
}
export function render() {}
`);

  const server = await startV2StaticServer({ baseDir: dir });
  const browser = await CdpBrowser.launch({ executablePath: exe, width: 800, height: 600, browserGpu: 'software' });
  try {
    const page = await browser.createPage({ width: 800, height: 600, deviceScaleFactor: 1 });
    await initV2Page(page, server.baseUrl, filmFile, { width: 800, height: 600, fps: 30, duration: 2, title: 'probe-test' }, null, {});
    await page.evaluate('window.__CODEPOP_V2_SEEK__(0)');
    // Wait briefly for missing <img> to settle as complete with naturalWidth === 0
    await page.evaluate(`new Promise((r) => {
      const img = document.querySelector('#codepop-stage img');
      if (!img || img.complete) return r();
      img.addEventListener('error', r, { once: true });
      img.addEventListener('load', r, { once: true });
      setTimeout(r, 1500);
    })`);

    const probe = await page.evaluate(`window.__CODEPOP_V2_PROBE__({ safeZone: 'title-safe-80' })`);
    const codes = new Set(probe.issues.map((i) => i.code));
    assert.equal(codes.has('TEXT_CLIPPED'), false, `mask-reveal wrapper must not false-flag TEXT_CLIPPED: ${JSON.stringify(probe.issues)}`);
    assert.equal(codes.has('TEXT_OVERLAP'), true, `expected TEXT_OVERLAP in ${JSON.stringify(probe.issues)}`);
    assert.equal(codes.has('TEXT_OVERFLOW'), true, `expected SVG TEXT_OVERFLOW in ${JSON.stringify(probe.issues)}`);
    assert.equal(codes.has('TEXT_OUTSIDE_SAFEZONE'), true, `expected TEXT_OUTSIDE_SAFEZONE in ${JSON.stringify(probe.issues)}`);
    assert.equal(codes.has('CSS_ANIMATION'), true, `expected CSS_ANIMATION (longhand) in ${JSON.stringify(probe.issues)}`);
    assert.equal(codes.has('WEB_ANIMATION'), true, `expected WEB_ANIMATION in ${JSON.stringify(probe.issues)}`);
    assert.equal(codes.has('BROKEN_IMAGE'), true, `expected BROKEN_IMAGE in ${JSON.stringify(probe.issues)}`);
    // Hidden ghost text must not appear in TEXT_OVERFLOW messages
    const ghostHit = probe.issues.some((i) => String(i.message).includes('Hidden Ghost'));
    assert.equal(ghostHit, false, 'opacity:0 text must be skipped by probe');
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Studio v2 Pro (?studio=1): Fit zoom, aspect-aware safe zones, SSE startup error recovery, no spurious preview-audio fetch', { timeout: 60000 }, async (t) => {
  const exe = findBrowserExecutable();
  if (!exe) { t.skip('Chrome/Edge not available'); return; }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-studio-pro-'));
  const filmFile = path.join(dir, 'film.mjs');
  fs.writeFileSync(filmFile, `
export const meta = { width: 1920, height: 1080, fps: 30, duration: 4, title: 'studio-pro' };
export function mount(root) {
  root.style.background = '#102030';
  const h = document.createElement('div');
  h.style.cssText = 'position:absolute;left:300px;top:300px;color:#fff;font-size:48px;';
  h.textContent = 'Recovered OK';
  root.appendChild(h);
}
export function render() {}
`);

  let broken = true;
  let audioRequests = 0;
  let server = null;
  server = await startV2StaticServer({
    baseDir: dir,
    preview: {
      getLastError: () => (broken ? 'SyntaxError: Unexpected token (test)' : null),
      getAudioPath: () => { audioRequests += 1; return null; },
      getMeta: async () => (broken
        ? {
          studio: true,
          error: 'SyntaxError: Unexpected token (test)',
          filmUrl: null,
          width: 1920,
          height: 1080,
          fps: 30,
          duration: 4,
          title: 'studio-pro',
          safeZone: null,
          cues: [],
          audioLevel: [],
          audioUrl: null,
          revision: '1',
        }
        : {
          studio: true,
          error: null,
          filmUrl: `${server.baseUrl}/film.mjs?v=2`,
          width: 1920,
          height: 1080,
          fps: 30,
          duration: 4,
          title: 'studio-pro',
          safeZone: null,
          cues: [{ start: 1.5, end: 2.5, text: 'Beat' }],
          audioLevel: [0, 0.4, 0.8, 0.2],
          audioUrl: null,
          revision: '2',
        }),
    },
  });

  const browser = await CdpBrowser.launch({ executablePath: exe, width: 1280, height: 720, browserGpu: 'software' });
  try {
    const page = await browser.createPage({ width: 1280, height: 720, deviceScaleFactor: 1 });
    await page.goto(`${server.baseUrl}/__codepop__/stage.html?studio=1`);

    // 1) Startup syntax error shows banner and still connects SSE
    const initial = await page.evaluate(`new Promise((resolve) => {
      const check = () => {
        const banner = document.getElementById('cp-error-banner');
        const dot = document.getElementById('cp-sse-dot');
        if (!banner.hidden && dot.dataset.state === 'connected') {
          return resolve({ bannerHidden: banner.hidden, errorText: document.getElementById('cp-error-text').textContent, sse: dot.dataset.state });
        }
        setTimeout(check, 50);
      };
      check();
      setTimeout(() => resolve({
        bannerHidden: document.getElementById('cp-error-banner').hidden,
        errorText: document.getElementById('cp-error-text').textContent,
        sse: document.getElementById('cp-sse-dot').dataset.state,
      }), 4000);
    })`);
    assert.equal(initial.bannerHidden, false);
    assert.match(initial.errorText, /SyntaxError/);
    assert.equal(initial.sse, 'connected');

    // 2) Fix film and broadcast SSE reload -> Studio auto-recovers!
    broken = false;
    server.broadcast('reload', { nonce: '2', changed: 'film.mjs' });
    const recovered = await page.evaluate(`new Promise((resolve) => {
      const check = () => {
        const banner = document.getElementById('cp-error-banner');
        const text = document.getElementById('codepop-stage').textContent || '';
        if (banner.hidden && text.includes('Recovered OK')) {
          return resolve({ bannerHidden: banner.hidden, hasContent: true });
        }
        setTimeout(check, 50);
      };
      check();
      setTimeout(() => resolve({
        bannerHidden: document.getElementById('cp-error-banner').hidden,
        hasContent: (document.getElementById('codepop-stage').textContent || '').includes('Recovered OK'),
      }), 5000);
    })`);
    assert.equal(recovered.bannerHidden, true);
    assert.equal(recovered.hasContent, true);

    // 3) Check Fit zoom, landscape safe zones, visible #codepop-label, probe drawer, and timecode
    const uiState = await page.evaluate(`(() => {
      const vp = document.getElementById('codepop-viewport').getBoundingClientRect();
      const sizer = document.getElementById('codepop-stage-sizer').getBoundingClientRect();
      const zoneLabels = [...document.querySelectorAll('#cp-zones .cp-zone')].map((b) => b.textContent);
      // Click YouTube safe zone
      document.querySelector('#cp-zones [data-zone="youtube"]').click();
      const labelStyle = getComputedStyle(document.getElementById('codepop-label')).display;
      const labelText = document.getElementById('codepop-label').textContent;
      // Open probe drawer
      document.getElementById('cp-probe-btn').click();
      const probeHidden = document.getElementById('cp-probe-drawer').hidden;
      const timeText = document.getElementById('cp-time').textContent;
      const cueCount = document.querySelectorAll('#cp-cues .cp-cue').length;
      return {
        fitsViewport: sizer.width <= vp.width + 2 && sizer.height <= vp.height + 2,
        zoneLabels,
        labelStyle,
        labelText,
        probeHidden,
        timeText,
        cueCount,
      };
    })()`);
    assert.equal(uiState.fitsViewport, true, 'Fit zoom must fit 1920x1080 inside 1280x720 viewport');
    assert.deepEqual(uiState.zoneLabels, ['无', 'YouTube', 'Action 90%', 'Title 80%']);
    assert.equal(uiState.labelStyle, 'block');
    assert.match(uiState.labelText, /YouTube 16:9 · Safe \d+×\d+/);
    assert.equal(uiState.probeHidden, false);
    assert.match(uiState.timeText, /f\d+\/\d+/);
    assert.equal(uiState.cueCount, 1);
    assert.equal(audioRequests, 0, 'must not fetch preview-audio.wav when audioUrl is null');
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
