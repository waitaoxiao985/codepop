import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  clamp,
  lerp,
  remap,
  easeOutCubic,
  easeInOutCubic,
  popScale,
  floatWave,
  wiggle,
  seededRandom,
  spring,
} from '../src/web/spring.mjs';
import { THEMES, THEME_NAMES, getTheme } from '../src/web/themes.mjs';
import { SCENE_TYPES, renderScene, getSafeFrame } from '../src/web/scenes.mjs';
import { VALID_SCENE_TYPES, loadStoryboardFile } from '../src/schema.mjs';
import { findBrowserExecutable } from '../src/browser.mjs';
import { checkAudioTools } from '../src/audio/voiceover.mjs';
import { renderVideo } from '../src/renderer.mjs';
import { startStudio } from '../src/studio.mjs';

const execFileAsync = promisify(execFile);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(ROOT_DIR, 'bin', 'codepop.mjs');

async function runCli(args, cwd = ROOT_DIR) {
  try {
    const res = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
      cwd,
      timeout: 30000,
      windowsHide: true,
    });
    return { code: 0, stdout: res.stdout, stderr: res.stderr };
  } catch (err) {
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout || '',
      stderr: err.stderr || '',
    };
  }
}

function parsePngDimensions(buf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.length >= 24, 'PNG buffer too small');
  assert.ok(buf.subarray(0, 8).equals(sig), 'Invalid PNG signature');
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('spring physics and deterministic math helpers behave accurately', () => {
  assert.equal(spring(0), 0);
  assert.equal(spring(-1), 0);
  assert.equal(spring(0.5, { delay: 0.5 }), 0);

  let peak = 0;
  for (let i = 1; i <= 100; i += 1) {
    const val = spring(i * 0.015);
    assert.ok(Number.isFinite(val));
    if (val > peak) peak = val;
  }
  assert.ok(peak > 1.03, `expected natural spring overshoot > 1.03, got ${peak}`);
  assert.ok(Math.abs(spring(3.0) - 1) < 1e-3, `expected spring to settle to 1, got ${spring(3.0)}`);

  const critMid = spring(0.15, { stiffness: 100, damping: 20, mass: 1 });
  assert.ok(critMid > 0 && critMid < 1);
  assert.ok(Math.abs(spring(3.0, { stiffness: 100, damping: 20, mass: 1 }) - 1) < 1e-3);

  const overMid = spring(0.2, { stiffness: 100, damping: 35, mass: 1 });
  assert.ok(overMid > 0 && overMid < 1);
  assert.ok(Math.abs(spring(4.0, { stiffness: 100, damping: 35, mass: 1 }) - 1) < 1e-3);

  assert.equal(spring(0.37, { stiffness: 280, damping: 14, delay: 0.1 }), spring(0.37, { stiffness: 280, damping: 14, delay: 0.1 }));
  assert.equal(popScale(0.2, 0.25), 0);
  assert.ok(popScale(0.45, 0.1) > 0.9);
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-2, 0, 1), 0);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  assert.equal(remap(5, 0, 10, 100, 200), 150);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);

  const fw = floatWave(0.25, 10, 1, 0);
  assert.ok(Math.abs(fw - 10) < 1e-6);
  assert.ok(Math.abs(wiggle(0.3, 5, 4)) <= 5);

  const r1 = seededRandom(42);
  const r2 = seededRandom(42);
  const r3 = seededRandom(43);
  assert.equal(r1, r2);
  assert.notEqual(r1, r3);
  assert.ok(r1 >= 0 && r1 < 1);
});

test('all 5 themes (including sunset-arcade) export complete palettes and fallback cleanly', () => {
  const expectedNames = ['candy-pop', 'cyber-neon', 'chalk-3b1b', 'studio-light', 'sunset-arcade'];
  assert.deepEqual(THEME_NAMES, expectedNames);

  const requiredKeys = [
    'name', 'bg', 'bgAlt', 'surface', 'text', 'muted',
    'accent', 'accent2', 'accent3', 'danger', 'success', 'grid', 'glow',
  ];

  const seenBg = new Set();
  for (const name of expectedNames) {
    const theme = getTheme(name);
    assert.equal(theme.name, name);
    assert.equal(THEMES[name], theme);
    for (const key of requiredKeys) {
      assert.equal(typeof theme[key], 'string', `theme "${name}" missing string "${key}"`);
      assert.ok(theme[key].length > 0);
    }
    seenBg.add(theme.bg);
  }
  assert.equal(seenBg.size, 5, 'all 5 themes must have distinct background colors');

  const fallback = getTheme('non-existent-theme');
  assert.equal(fallback.name, 'candy-pop');
});

test('all 12 scene types render valid deterministic markup across aspects, themes, and Douyin safe zones', async () => {
  assert.deepEqual(SCENE_TYPES, [...VALID_SCENE_TYPES]);
  assert.equal(SCENE_TYPES.length, 12);

  const portraitSafe = getSafeFrame(1080, 1920);
  assert.equal(portraitSafe.isPortrait, true);
  assert.ok(portraitSafe.top >= 150, `portrait top margin ${portraitSafe.top} < 150`);
  assert.ok(portraitSafe.right >= 95, `portrait right margin ${portraitSafe.right} < 95`);
  assert.ok(portraitSafe.captionTop >= 1920 * 0.74 && portraitSafe.captionTop <= 1920 * 0.82);
  assert.ok(portraitSafe.bottom >= 480, 'portrait scene box leaves clean clearance above beat spectrum + captions');

  const aspects = [
    { aspect: '9:16', width: 1080, height: 1920, isPortrait: true },
    { aspect: '16:9', width: 1920, height: 1080, isPortrait: false },
    { aspect: '1:1', width: 1080, height: 1080, isPortrait: false },
  ];

  for (const type of SCENE_TYPES) {
    for (const asp of aspects) {
      const themeName = THEME_NAMES[SCENE_TYPES.indexOf(type) % THEME_NAMES.length];
      const scene = {
        id: `test-${type}`,
        type,
        duration: 4,
        caption: `Testing ${type} scene`,
        props: {
          title: `Title ${type}`,
          headline: `Kinetic ${type}`,
          command: '/continue',
          phrases: ['Code', 'Pops', 'Alive!'],
          filename: 'demo.mjs',
          beforeLines: ['const oldVal = 1;', 'setInterval(fn, 16);'],
          afterLines: ['const nextVal = spring(t);', 'renderFrame(nextVal);'],
          summary: 'Zero drift · Pure ESM',
          steps: [
            { step: '01', title: 'Analyze', desc: 'Scan repo metadata', icon: 'code' },
            { step: '02', title: 'Preview', desc: 'Tweak in Studio', icon: 'sparkle' },
            { step: '03', title: 'Render', desc: 'Ship MP4 + GIF + SRT', icon: 'rocket' },
          ],
        },
      };

      for (const lt of [0, 1.8, 3.6]) {
        const ctx = {
          scene,
          lt,
          duration: 4,
          progress: lt / 4,
          width: asp.width,
          height: asp.height,
          aspect: asp.aspect,
          theme: getTheme(themeName),
          beat: 0.65,
          assets: { __baseUrl: '/assets/' },
          isPortrait: asp.isPortrait,
        };
        const html1 = renderScene(ctx);
        const html2 = renderScene(ctx);

        assert.equal(html1, html2, `renderScene(${type}) must be 100% deterministic`);
        assert.ok(typeof html1 === 'string' && html1.length > 200, `${type} rendered empty/tiny markup`);
        assert.ok(html1.includes(`cp-scene-${type}`), `${type} missing scene class`);
        assert.ok(!html1.includes('NaN'), `${type} @ ${asp.aspect} lt=${lt} contained NaN`);
        assert.ok(!html1.includes('undefined'), `${type} @ ${asp.aspect} lt=${lt} contained undefined`);
      }
    }
  }

  for (const file of ['agent-continue-douyin.json', 'codepop-showcase.json', 'code-explainer-3b1b.json']) {
    const plan = await loadStoryboardFile(path.join(ROOT_DIR, 'examples', file));
    const theme = getTheme(plan.meta.theme);
    for (const scene of plan.scenes) {
      const html = renderScene({
        scene,
        lt: scene.duration * 0.65,
        duration: scene.duration,
        progress: 0.65,
        width: plan.meta.width,
        height: plan.meta.height,
        aspect: plan.meta.aspect,
        theme,
        beat: 0.7,
        assets: { __baseUrl: '/assets/' },
        isPortrait: plan.meta.height > plan.meta.width,
      });
      assert.ok(html.length > 300, `${file} scene "${scene.id}" produced tiny markup`);
      assert.ok(!html.includes('NaN'), `${file} scene "${scene.id}" contained NaN`);
      assert.ok(!html.includes('undefined'), `${file} scene "${scene.id}" contained undefined`);
    }
  }
});

test('CLI doctor, validate, init, from-repo, install-skill, --version, and --help work cleanly', async () => {
  const ver = await runCli(['--version']);
  assert.equal(ver.code, 0);
  assert.equal(ver.stdout.trim(), '1.0.0');

  const help = await runCli(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /from-repo/);
  assert.match(help.stdout, /install-skill/);
  assert.match(help.stdout, /--srt/);
  assert.match(help.stdout, /--gif-fps/);

  const doc = await runCli(['doctor']);
  assert.equal(doc.code, 0);
  assert.match(doc.stdout, /Node\.js/);
  assert.match(doc.stdout, /Browser CDP/);
  assert.match(doc.stdout, /ffmpeg/);
  assert.match(doc.stdout, /edge-tts/);

  for (const example of ['examples/agent-continue-douyin.json', 'examples/codepop-showcase.json', 'examples/code-explainer-3b1b.json']) {
    const valRes = await runCli(['validate', example]);
    assert.equal(valRes.code, 0, `validate failed for ${example}: ${valRes.stderr}`);
    assert.match(valRes.stdout, /Storyboard valid/);
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-cli-test-'));
  try {
    // init with new sunset-arcade theme
    const initTarget = path.join(tmpDir, 'starter.json');
    const initRes = await runCli(['init', initTarget, '--theme', 'sunset-arcade', '--aspect', '16:9']);
    assert.equal(initRes.code, 0);
    const valInit = await runCli(['validate', initTarget]);
    assert.equal(valInit.code, 0);
    assert.match(valInit.stdout, /1920x1080/);
    assert.match(valInit.stdout, /sunset-arcade/);

    // refuses overwrite without --force
    const initDup = await runCli(['init', initTarget]);
    assert.equal(initDup.code, 1);

    // from-repo command
    const repoOut = path.join(tmpDir, 'from-repo-codepop.json');
    const repoRes = await runCli(['from-repo', ROOT_DIR, '--aspect', '16:9', '--theme', 'sunset-arcade', '--bgm', 'arcade-136', '--out', repoOut]);
    assert.equal(repoRes.code, 0, `from-repo failed: ${repoRes.stderr}`);
    const valRepo = await runCli(['validate', repoOut]);
    assert.equal(valRepo.code, 0);
    assert.match(valRepo.stdout, /arcade-136/);

    // install-skill --dry-run and real copy to isolated temp target
    const skillDest = path.join(tmpDir, 'agent-skills', 'codepop');
    const dryRes = await runCli(['install-skill', '--dry-run', '--target', skillDest]);
    assert.equal(dryRes.code, 0);
    assert.match(dryRes.stdout, /DRY-RUN/);
    await assert.rejects(() => fs.stat(path.join(skillDest, 'SKILL.md')));

    const realInstall = await runCli(['install-skill', '--target', skillDest]);
    assert.equal(realInstall.code, 0);
    const installedStat = await fs.stat(path.join(skillDest, 'SKILL.md'));
    assert.ok(installedStat.size > 1000);

    // second install without --force skips cleanly
    const skipInstall = await runCli(['install-skill', '--target', skillDest]);
    assert.equal(skipInstall.code, 0);
    assert.match(skipInstall.stdout, /SKIP/);

    // invalid storyboard exits 1
    const badPath = path.join(tmpDir, 'invalid.json');
    await fs.writeFile(badPath, JSON.stringify({ meta: { aspect: '99:1' }, scenes: [] }), 'utf8');
    const valBad = await runCli(['validate', badPath]);
    assert.equal(valBad.code, 1);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Studio HTTP server serves UI, GET/POST /api/storyboard, live BGM audio regeneration, Range, assets, and SSE reload', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-studio-test-'));
  const sbCopy = path.join(tmpDir, 'story.json');
  const assetsDir = path.join(tmpDir, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });
  await fs.copyFile(
    path.join(ROOT_DIR, 'examples', 'assets', 'before-after.jpg'),
    path.join(assetsDir, 'before-after.jpg'),
  );
  const initialStory = {
    meta: { title: 'Studio Test', aspect: '9:16', fps: 30, theme: 'candy-pop', bgm: 'pop-128' },
    scenes: [
      { id: 'one', type: 'hook-burst', duration: 2.0, props: { headline: 'Live Studio' } },
      { id: 'two', type: 'media-stage', duration: 2.0, props: { image: 'assets/before-after.jpg' } },
    ],
  };
  await fs.writeFile(sbCopy, JSON.stringify(initialStory, null, 2), 'utf8');

  const studio = await startStudio({ storyboardPath: sbCopy, port: 0, enableAudio: false });
  try {
    const rootRes = await fetch(`${studio.url}/`);
    assert.equal(rootRes.status, 200);
    const studioHtml = await rootRes.text();
    assert.match(studioHtml, /CodePop Studio/);
    assert.match(studioHtml, /sunset-arcade/);

    const playerRes = await fetch(`${studio.url}/player.html?fit=1`);
    assert.equal(playerRes.status, 200);
    assert.match(await playerRes.text(), /__CODEPOP_INIT__/);

    const scenesRes = await fetch(`${studio.url}/scenes.mjs`);
    assert.equal(scenesRes.status, 200);
    assert.match(scenesRes.headers.get('content-type') || '', /javascript/);

    const sbRes = await fetch(`${studio.url}/api/storyboard`);
    assert.equal(sbRes.status, 200);
    const sbJson = await sbRes.json();
    assert.equal(sbJson.meta.title, 'Studio Test');
    assert.equal(sbJson.totalDuration, 4);

    const sbOverrideRes = await fetch(`${studio.url}/api/storyboard?aspect=16:9&theme=sunset-arcade`);
    assert.equal(sbOverrideRes.status, 200);
    const sbOverride = await sbOverrideRes.json();
    assert.equal(sbOverride.meta.width, 1920);
    assert.equal(sbOverride.meta.theme, 'sunset-arcade');

    const metaRes = await fetch(`${studio.url}/api/audio-meta`);
    assert.equal(metaRes.status, 200);
    const metaJson = await metaRes.json();
    assert.equal(metaJson.bpm, 128);
    assert.equal(metaJson.hasAudio, true);
    assert.equal(metaJson.beatEnergy.length, Math.ceil(4 * 30));

    const wavRes = await fetch(`${studio.url}/api/audio.wav`);
    assert.equal(wavRes.status, 200);
    const wavBuf = Buffer.from(await wavRes.arrayBuffer());
    assert.equal(wavBuf.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wavBuf.toString('ascii', 8, 12), 'WAVE');

    const rangeRes = await fetch(`${studio.url}/api/audio.wav`, {
      headers: { Range: 'bytes=0-43' },
    });
    assert.equal(rangeRes.status, 206);
    assert.equal((await rangeRes.arrayBuffer()).byteLength, 44);

    const asset1 = await fetch(`${studio.url}/assets/before-after.jpg`);
    assert.equal(asset1.status, 200);
    const asset2 = await fetch(`${studio.url}/assets/assets/before-after.jpg`);
    assert.equal(asset2.status, 200);
    assert.equal((await asset1.arrayBuffer()).byteLength, (await asset2.arrayBuffer()).byteLength);

    // POST /api/storyboard validation error -> 400
    const badPost = await fetch(`${studio.url}/api/storyboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meta: { theme: 'nope' }, scenes: [] }),
    });
    assert.equal(badPost.status, 400);
    const badPostJson = await badPost.json();
    assert.equal(badPostJson.ok, false);
    assert.ok(Array.isArray(badPostJson.errors) && badPostJson.errors.length > 0);

    // Open SSE stream then POST valid update switching BGM pop-128 -> arcade-136
    const ac = new AbortController();
    const sseRes = await fetch(`${studio.url}/api/events`, { signal: ac.signal });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let sseText = '';
    const firstChunk = await reader.read();
    sseText += decoder.decode(firstChunk.value || new Uint8Array(), { stream: true });
    assert.match(sseText, /connected/);

    const updatedStory = {
      ...initialStory,
      meta: { ...initialStory.meta, title: 'Studio Posted Update', theme: 'sunset-arcade', bgm: 'arcade-136' },
    };
    const okPost = await fetch(`${studio.url}/api/storyboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedStory),
    });
    assert.equal(okPost.status, 200);
    const okPostJson = await okPost.json();
    assert.equal(okPostJson.ok, true);
    assert.equal(okPostJson.plan.meta.title, 'Studio Posted Update');

    const deadline = Date.now() + 4000;
    while (!sseText.includes('event: reload') && Date.now() < deadline) {
      const next = await Promise.race([
        reader.read(),
        new Promise((r) => setTimeout(() => r({ done: true }), 1500)),
      ]);
      if (next.value) {
        sseText += decoder.decode(next.value, { stream: true });
      }
      if (next.done) break;
    }
    ac.abort();
    assert.match(sseText, /event: reload/);

    // Audio metadata regenerates seamlessly for new BGM (128 -> 136 BPM)
    const updatedMeta = await (await fetch(`${studio.url}/api/audio-meta`)).json();
    assert.equal(updatedMeta.bpm, 136);
    assert.equal(updatedMeta.style, 'arcade-136');
  } finally {
    await studio.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('real end-to-end CDP render captures PNG stills, MP4 video, SRT captions, and compact GIF', async (t) => {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    t.skip('No Chrome/Edge browser installed in this environment');
    return;
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codepop-cdp-e2e-'));
  try {
    const rawStoryboard = {
      meta: {
        title: 'CDP E2E Check v1',
        aspect: '9:16',
        fps: 10,
        theme: 'sunset-arcade',
        bgm: 'arcade-136',
      },
      scenes: [
        {
          id: 'diff',
          type: 'code-diff',
          duration: 1.0,
          caption: 'Animated code diff scene',
          props: {
            badge: 'DIFF',
            title: 'Cleaner Code',
            filename: 'app.mjs',
            beforeLines: ['var x = 1;'],
            afterLines: ['const x = spring(t);'],
            summary: 'Pure ESM',
          },
        },
        {
          id: 'steps',
          type: 'timeline-steps',
          duration: 1.0,
          transition: 'wipe-slide',
          caption: 'Milestone roadmap scene',
          props: {
            title: '3 Fast Steps',
            steps: [
              { step: '01', title: 'Scan', desc: 'Read repo' },
              { step: '02', title: 'Render', desc: 'Export MP4' },
            ],
          },
        },
      ],
    };

    const stillsDir = path.join(tmpDir, 'stills');
    const stillsRes = await renderVideo({
      rawStoryboard,
      baseDir: path.join(ROOT_DIR, 'examples'),
      outPath: stillsDir,
      enableVo: false,
      concurrency: 2,
      stills: [0.6, 1.6],
    });

    assert.equal(stillsRes.frames, 2);
    assert.equal(stillsRes.width, 1080);
    assert.equal(stillsRes.height, 1920);
    assert.equal(stillsRes.stills.length, 2);

    for (const filePath of stillsRes.stills) {
      const buf = await fs.readFile(filePath);
      const dims = parsePngDimensions(buf);
      assert.deepEqual(dims, { width: 1080, height: 1920 });
      assert.ok(buf.length > 20_000, `PNG still ${filePath} looks suspiciously small/blank (${buf.length} bytes)`);
    }

    const tools = checkAudioTools();
    if (tools.ffmpeg) {
      const mp4Path = path.join(tmpDir, 'e2e.mp4');
      const gifPath = path.join(tmpDir, 'e2e.gif');
      const srtPath = path.join(tmpDir, 'e2e.srt');
      const mp4Res = await renderVideo({
        rawStoryboard,
        baseDir: path.join(ROOT_DIR, 'examples'),
        outPath: mp4Path,
        gifPath,
        gifFps: 8,
        gifWidth: 320,
        srtPath,
        fps: 10,
        enableVo: false,
        concurrency: 2,
      });

      assert.equal(mp4Res.outPath, mp4Path);
      assert.equal(mp4Res.gifPath, gifPath);
      assert.equal(mp4Res.srtPath, srtPath);
      assert.equal(mp4Res.width, 1080);
      assert.equal(mp4Res.height, 1920);
      assert.equal(mp4Res.fps, 10);
      assert.equal(mp4Res.frames, 20);
      assert.ok(mp4Res.sizeBytes > 10_000, `MP4 output too small: ${mp4Res.sizeBytes}`);

      const gifBuf = await fs.readFile(gifPath);
      assert.equal(gifBuf.toString('ascii', 0, 6), 'GIF89a');
      assert.ok(gifBuf.length > 10_000 && gifBuf.length < 3_000_000, `Unexpected GIF size: ${gifBuf.length}`);

      const srtText = await fs.readFile(srtPath, 'utf8');
      assert.match(srtText, /1\n00:00:00,000 --> 00:00:01,000\nAnimated code diff scene/);
      assert.match(srtText, /2\n00:00:01,000 --> 00:00:02,000\nMilestone roadmap scene/);
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
