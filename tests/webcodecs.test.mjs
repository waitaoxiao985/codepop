import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  RENDER_ENGINES,
  WEBCODECS_BUILTIN_SCENES,
  pickAvcCodec,
  resolveWebCodecsBitrate,
  inspectWebCodecsEligibility,
  resolveRenderEngine,
} from '../src/webcodecs.mjs';
import { normalizeStoryboard } from '../src/schema.mjs';
import { renderVideo } from '../src/renderer.mjs';
import { findBrowserExecutable } from '../src/browser.mjs';
import { checkAudioTools } from '../src/audio/voiceover.mjs';

test('pickAvcCodec selects Level 4.0 for 1080p and Level 5.1 for supersampled 1350x2400 / 4K', () => {
  assert.deepEqual([...RENDER_ENGINES], ['auto', 'cdp', 'webcodecs']);
  assert.deepEqual([...WEBCODECS_BUILTIN_SCENES], ['hook-burst', 'montage']);

  assert.equal(pickAvcCodec(1080, 1920), 'avc1.640028');
  assert.equal(pickAvcCodec(1080, 2060), 'avc1.640033');
  assert.equal(pickAvcCodec(1920, 1080), 'avc1.640028');
  assert.equal(pickAvcCodec(1080, 1080), 'avc1.640028');
  assert.equal(pickAvcCodec(1350, 2400), 'avc1.640033');
  assert.equal(pickAvcCodec(3840, 2160), 'avc1.640033');

  const draftBps = resolveWebCodecsBitrate({ width: 1080, height: 1920, fps: 30, qualityPreset: 'draft' });
  const stdBps = resolveWebCodecsBitrate({ width: 1080, height: 1920, fps: 30, qualityPreset: 'standard' });
  const delivBps = resolveWebCodecsBitrate({ width: 1080, height: 1920, fps: 30, qualityPreset: 'delivery' });
  assert.ok(draftBps < stdBps && stdBps < delivBps);
});

test('inspectWebCodecsEligibility and resolveRenderEngine distinguish pure Canvas/WebGL plans from DOM plans', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-wc-elig-'));
  try {
    await fs.writeFile(path.join(tmpDir, 'pure-canvas.mjs'), 'export function draw(g, ctx) { g.fillRect(0,0,10,10); }\n', 'utf8');
    await fs.writeFile(path.join(tmpDir, 'dom-mod.mjs'), 'export function render(ctx) { return "<div>DOM</div>"; }\n', 'utf8');

    const eligiblePlan = normalizeStoryboard({
      scenes: [
        { id: 'h1', type: 'hook-burst', duration: 2, props: { headline: 'Fast' } },
        { id: 'm1', type: 'montage', duration: 2, props: { cards: [{ title: 'A' }, { title: 'B' }] } },
        { id: 'c1', type: 'custom', duration: 2, props: { module: './pure-canvas.mjs' } },
        { id: 'c2', type: 'custom', duration: 2, props: { fragmentShader: 'precision highp float; void main(){ gl_FragColor=vec4(1.0); }' } },
      ],
    }, { baseDir: tmpDir });

    const elig = inspectWebCodecsEligibility(eligiblePlan);
    assert.equal(elig.eligible, true);
    assert.deepEqual(elig.unsupportedScenes, []);
    assert.equal(resolveRenderEngine('auto', eligiblePlan).engine, 'webcodecs');
    assert.equal(resolveRenderEngine('cdp', eligiblePlan).engine, 'cdp');
    assert.equal(resolveRenderEngine('webcodecs', eligiblePlan).engine, 'webcodecs');

    const mixedPlan = normalizeStoryboard({
      scenes: [
        { id: 'h1', type: 'hook-burst', duration: 2 },
        { id: 'd1', type: 'code-diff', duration: 2 },
        { id: 'cDom', type: 'custom', duration: 2, props: { module: './dom-mod.mjs' } },
        { id: 'cHtml', type: 'custom', duration: 2, props: { html: '<div>hi</div>' } },
      ],
    }, { baseDir: tmpDir });

    const mixedElig = inspectWebCodecsEligibility(mixedPlan);
    assert.equal(mixedElig.eligible, false);
    assert.deepEqual(mixedElig.unsupportedScenes, ['d1', 'cDom', 'cHtml']);
    assert.equal(resolveRenderEngine('auto', mixedPlan).engine, 'cdp');
    assert.throws(() => resolveRenderEngine('webcodecs', mixedPlan), /cannot render this storyboard/);
    assert.throws(() => resolveRenderEngine('bogus', eligiblePlan), /Invalid render engine/);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('end-to-end WebCodecs engine renders hook-burst + montage + WebGL custom scene to valid H.264 MP4', async (t) => {
  if (!findBrowserExecutable()) {
    t.skip('No Chrome/Edge executable found');
    return;
  }
  if (!checkAudioTools().ffmpeg) {
    t.skip('ffmpeg not found');
    return;
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-wc-e2e-'));
  try {
    const outMp4 = path.join(tmpDir, 'wc-demo.mp4');
    const res = await renderVideo({
      rawStoryboard: {
        meta: { title: 'WebCodecs E2E', aspect: '9:16', fps: 30, theme: 'cyber-neon', style: 'kinetic-neon', bgm: 'cyber-120', bpm: 120, cutOnBeat: true },
        scenes: [
          {
            id: 'hook',
            type: 'hook-burst',
            beats: 2,
            caption: 'WebCodecs 极速开场',
            props: { badge: 'WEBCODECS', headline: '5× 提速引擎', subheadline: 'In-Page H.264 + Copy Mux' },
          },
          {
            id: 'shader',
            type: 'custom',
            beats: 2,
            transition: 'whip-pan',
            caption: 'WebGL 着色器直喂编码器',
            props: {
              fullBleed: true,
              hideBg: true,
              fragmentShader: `
                precision highp float;
                varying vec2 v_uv;
                uniform float u_time;
                uniform float u_beat;
                uniform vec3 u_accent;
                uniform vec3 u_accent2;
                void main() {
                  vec2 p = v_uv * 2.0 - 1.0;
                  float w = 0.5 + 0.5 * sin(length(p) * 10.0 - u_time * 4.0);
                  vec3 col = mix(u_accent, u_accent2, w) * (0.65 + 0.35 * u_beat);
                  gl_FragColor = vec4(col, 1.0);
                }
              `,
            },
          },
          {
            id: 'montage',
            type: 'montage',
            beats: 2,
            transition: 'mask-wipe',
            caption: '加权蒙太奇快切',
            props: {
              cards: [
                { title: 'FAST', subtitle: '0.3s', kind: 'poster', weight: 0.6 },
                { title: 'HOLD', subtitle: '0.7s', kind: 'neon', weight: 1.4 },
              ],
            },
          },
        ],
      },
      outPath: outMp4,
      enableVo: false,
      engine: 'webcodecs',
      qualityPreset: 'standard',
    });

    assert.equal(res.engine, 'webcodecs');
    assert.equal(res.frames, 90);
    assert.ok(res.encodeFps > 10, `expected encodeFps > 10, got ${res.encodeFps}`);
    assert.ok(res.sizeBytes > 20_000, `MP4 too small: ${res.sizeBytes}`);

    const probe = execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,sample_rate', '-of', 'compact', outMp4,
    ], { encoding: 'utf8', windowsHide: true });
    assert.match(probe, /codec_name=h264\|codec_type=video\|width=1080\|height=2060/);
    assert.match(probe, /codec_name=aac\|codec_type=audio\|sample_rate=48000/);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
