import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { validateStoryboard, normalizeStoryboard } from '../src/schema.mjs';
import {
  CUSTOM_KIT,
  hexToRgb01,
  normalizeCustomModuleExports,
  resolveModuleUrl,
} from '../src/web/custom-runtime.mjs';
import { renderScene } from '../src/web/scenes.mjs';
import { renderVideo } from '../src/renderer.mjs';
import { findBrowserExecutable } from '../src/browser.mjs';

test('schema validates type: "custom" props (module, html, fragmentShader, fullBleed, hideBg, hideFx, uniforms) and blocks unsafe paths', () => {
  const valid = validateStoryboard({
    meta: { bpm: 120, cutOnBeat: true },
    scenes: [
      {
        id: 'c-mod',
        type: 'custom',
        beats: 4,
        props: {
          module: './scenes/plasma.mjs',
          fullBleed: true,
          hideBg: true,
          hideFx: false,
          uniforms: { u_speed: 1.5, u_tint: [0.2, 0.8, 1.0] },
        },
      },
      {
        id: 'c-inline-shader',
        type: 'custom',
        beats: 4,
        props: {
          fragmentShader: 'precision highp float; varying vec2 v_uv; void main(){ gl_FragColor = vec4(v_uv, 0.5, 1.0); }',
          html: '<div>Overlay</div>',
        },
      },
      {
        id: 'c-inline-html',
        type: 'custom',
        duration: 2,
        props: { html: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>' },
      },
    ],
  });
  assert.equal(valid.valid, true, `unexpected errors: ${valid.errors.join('; ')}`);

  for (const [label, scene, expected] of [
    ['missing props', { type: 'custom' }, 'props'],
    ['empty props', { type: 'custom', props: {} }, 'at least one of module, html, or fragmentShader'],
    ['path traversal', { type: 'custom', props: { module: '../escape.mjs' } }, 'safe relative'],
    ['absolute path', { type: 'custom', props: { module: '/etc/evil.mjs' } }, 'safe relative'],
    ['remote url', { type: 'custom', props: { module: 'https://evil.com/x.mjs' } }, 'safe relative'],
    ['wrong extension', { type: 'custom', props: { module: 'scenes/x.json' } }, 'safe relative'],
    ['bad fullBleed', { type: 'custom', props: { html: '<b>x</b>', fullBleed: 'yes' } }, 'fullBleed'],
    ['bad hideBg', { type: 'custom', props: { html: '<b>x</b>', hideBg: 1 } }, 'hideBg'],
    ['bad uniform vector', { type: 'custom', props: { html: '<b>x</b>', uniforms: { u_bad: [1] } } }, 'uniforms.u_bad'],
  ]) {
    const res = validateStoryboard({ scenes: [scene] });
    assert.equal(res.valid, false, `expected ${label} to fail`);
    assert.ok(res.errors.some((e) => e.includes(expected)), `expected ${label} error mentioning "${expected}", got: ${res.errors.join('; ')}`);
  }
});

test('custom-runtime helpers expose complete ctx.kit, parse colors, normalize module exports, and resolve URLs', () => {
  for (const fn of ['clamp', 'lerp', 'remap', 'spring', 'popScale', 'seededRandom', 'escapeHtml', 'renderIcon', 'renderMotionText', 'hexToRgb01']) {
    assert.equal(typeof CUSTOM_KIT[fn], 'function', `CUSTOM_KIT missing ${fn}`);
  }
  assert.deepEqual(hexToRgb01('#ff0080').map((v) => Math.round(v * 100) / 100), [1, 0, 0.5]);
  assert.deepEqual(hexToRgb01('#0f0'), [0, 1, 0]);
  assert.deepEqual(hexToRgb01('rgb(255, 128, 0)').map((v) => Math.round(v * 100) / 100), [1, 0.5, 0]);

  const fnExport = normalizeCustomModuleExports(() => '<div/>');
  assert.equal(typeof fnExport.render, 'function');

  const objExport = normalizeCustomModuleExports({
    default: { draw: () => {}, fragmentShader: 'void main(){}' },
    uniforms: () => ({ u_k: 2 }),
  });
  assert.equal(typeof objExport.draw, 'function');
  assert.equal(objExport.fragmentShader, 'void main(){}');
  assert.equal(typeof objExport.uniforms, 'function');

  assert.equal(resolveModuleUrl('./custom/hero.mjs', '/assets/', '123'), '/assets/custom/hero.mjs?v=123');

  const nodeFallback = renderScene({
    scene: { id: 'c1', type: 'custom', duration: 2, props: { html: '<p>Hello DIY</p>', fullBleed: true } },
    lt: 0.5, duration: 2, width: 1080, height: 2060,
  });
  assert.match(nodeFallback, /Hello DIY/);
  assert.match(nodeFallback, /left:0;top:0;width:1080px;height:2060px;/);
});

test('real CDP capture renders custom WebGL shader + Canvas 2D + DOM module deterministically', async (t) => {
  if (!findBrowserExecutable()) {
    t.skip('No Chrome/Edge executable found for CDP test');
    return;
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-custom-cdp-'));
  try {
    const modDir = path.join(tmpDir, 'scenes');
    await fs.mkdir(modDir, { recursive: true });
    await fs.writeFile(
      path.join(modDir, 'tri-modal.mjs'),
      `export const fragmentShader = \`
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform float u_beat;
uniform vec3 u_accent;
uniform vec3 u_accent2;
void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  float wave = 0.5 + 0.5 * sin(length(p) * 8.0 - u_time * 3.0);
  vec3 col = mix(u_accent, u_accent2, wave) * (0.65 + 0.35 * u_beat);
  gl_FragColor = vec4(col, 1.0);
}
\`;

export function draw(g, ctx) {
  const cx = ctx.width * 0.5;
  const cy = ctx.height * 0.5;
  const r = Math.min(ctx.width, ctx.height) * (0.18 + 0.05 * Math.sin(ctx.lt * 4));
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
}

export function render(ctx) {
  const p = ctx.kit.spring(ctx.lt, { stiffness: 240, damping: 20 });
  return \`<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:48px;font-weight:900;color:#FFF;opacity:\${p.toFixed(3)};">DIY CUSTOM</div>\`;
}
`,
      'utf8',
    );

    const sbPath = path.join(tmpDir, 'story.json');
    const storyboard = {
      meta: { title: 'Custom CDP Smoke', aspect: '1:1', fps: 30, theme: 'cyber-neon', bgm: 'cyber-120', bpm: 120, cutOnBeat: true },
      scenes: [
        {
          id: 'custom-hero',
          type: 'custom',
          beats: 4,
          props: { module: './scenes/tri-modal.mjs', fullBleed: true, hideBg: true, hideFx: true },
        },
      ],
    };
    await fs.writeFile(sbPath, JSON.stringify(storyboard, null, 2), 'utf8');
    const normalized = normalizeStoryboard(storyboard, { baseDir: tmpDir });
    assert.equal(normalized.scenes[0].duration, 2.0);

    const stillsDir = path.join(tmpDir, 'stills');
    const res = await renderVideo({
      storyboardPath: sbPath,
      outputPath: stillsDir,
      stills: [0.4, 1.2],
      enableVo: false,
      enableAudio: false,
      concurrency: 1,
      quiet: true,
    });

    assert.equal(res.stills.length, 2);
    const bufA = await fs.readFile(res.stills[0]);
    const bufB = await fs.readFile(res.stills[1]);
    assert.ok(bufA.length > 5000, `still 0 unexpectedly small (${bufA.length} bytes)`);
    assert.ok(bufB.length > 5000, `still 1 unexpectedly small (${bufB.length} bytes)`);
    assert.notEqual(Buffer.compare(bufA, bufB), 0, 'two frames at different times should visibly differ');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
