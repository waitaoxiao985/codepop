import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  auditVideo,
  parseBlackDetect,
  parseFreezeDetect,
  detectSingleFramePops,
} from '../src/audit.mjs';
import { checkAudioTools } from '../src/audio/voiceover.mjs';

const execFileAsync = promisify(execFile);

test('parseBlackDetect extracts black segments from ffmpeg stderr', () => {
  assert.deepEqual(parseBlackDetect(''), []);
  const stderr = [
    '[blackdetect @ 0x1] black_start:0 black_end:0.65 black_duration:0.65',
    'frame=  120 fps=0.0 q=-0.0 Lsize=N/A time=00:00:04.00',
    '[blackdetect @ 0x1] black_start:3.25 black_end:4.0 black_duration:0.75',
  ].join('\n');
  assert.deepEqual(parseBlackDetect(stderr), [
    { start: 0, end: 0.65, duration: 0.65 },
    { start: 3.25, end: 4, duration: 0.75 },
  ]);
});

test('parseFreezeDetect parses closed segments and open trailing freeze using totalDuration', () => {
  assert.deepEqual(parseFreezeDetect('', 5), []);
  const stderr = [
    'lavfi.freezedetect.freeze_start: 1.2',
    'lavfi.freezedetect.freeze_duration: 2.1',
    'lavfi.freezedetect.freeze_end: 3.3',
    'lavfi.freezedetect.freeze_start: 5.5',
  ].join('\n');
  assert.deepEqual(parseFreezeDetect(stderr, 8.0), [
    { start: 1.2, end: 3.3, duration: 2.1 },
    { start: 5.5, end: 8.0, duration: 2.5 },
  ]);
});

test('detectSingleFramePops flags 1-frame and 2-frame spikes but ignores permanent cuts', () => {
  // Stable baseline ~40, 1-frame spike at idx 3, 2-frame spike at idx 8-9, then permanent cut at idx 13
  const series = new Float32Array([
    40, 41, 40, 110, 40, 41, 40, 40, 105, 104, 41, 40, 40, 130, 131, 130, 130,
  ]);
  const pops = detectSingleFramePops(series, 10);
  assert.equal(pops.length, 2);
  assert.equal(pops[0].frame, 3);
  assert.equal(pops[0].spanFrames, 1);
  assert.equal(pops[1].frame, 8);
  assert.equal(pops[1].spanFrames, 2);
});

test('auditVideo technical profile contract: score=null, warn keeps ok=true, allowRanges suppresses, audio QA detects silence and drift', { timeout: 120000 }, async (t) => {
  const tools = checkAudioTools();
  if (!tools?.ffmpeg) {
    t.skip('ffmpeg not installed');
    return;
  }

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codepop-audit-tech-'));
  try {
    // 1. Video with 1.0s animated pattern + 2.2s intentional freeze (3.2s total, totalFrozen < 4s => warn)
    const freezeMp4 = path.join(tmpDir, 'freeze-hold.mp4');
    await execFileAsync(tools.ffmpeg, [
      '-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=15:duration=1.0',
      '-f', 'lavfi', '-i', 'color=c=#336699:s=160x90:r=15:d=2.2',
      '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
      '-map', '[v]',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      freezeMp4,
    ], { windowsHide: true });

    const repWarn = await auditVideo(freezeMp4, {
      profile: 'technical',
      ffmpegBin: tools.ffmpeg,
      minFreezeSec: 1.5,
    });
    assert.equal(repWarn.profile, 'technical');
    assert.equal(repWarn.score, null, 'technical profile must not compute subjective 0-100 score');
    assert.ok(repWarn.issues.some((i) => i.code === 'FROZEN_SEGMENTS'), `expected FROZEN_SEGMENTS, got ${JSON.stringify(repWarn.issues)}`);
    const freezeIssue = repWarn.issues.find((i) => i.code === 'FROZEN_SEGMENTS');
    assert.equal(freezeIssue.severity, 'warn');
    assert.equal(repWarn.ok, true, 'single warn must keep top-level ok === true');
    assert.equal(repWarn.summary.errors, 0);
    assert.ok(repWarn.summary.warnings >= 1);
    assert.equal(typeof freezeIssue.t, 'number');
    assert.ok(Array.isArray(freezeIssue.times));
    assert.equal(typeof freezeIssue.fix, 'string');

    // Suppressing the freeze window with allowRanges removes the warn
    const repAllowed = await auditVideo(freezeMp4, {
      profile: 'technical',
      ffmpegBin: tools.ffmpeg,
      minFreezeSec: 1.5,
      allowRanges: [{ start: 0.8, end: 3.5 }],
    });
    assert.equal(repAllowed.score, null);
    assert.equal(repAllowed.ok, true);
    assert.equal(
      repAllowed.issues.some((i) => i.code === 'FROZEN_SEGMENTS'),
      false,
      `allowRanges should suppress FROZEN_SEGMENTS, got ${JSON.stringify(repAllowed.issues)}`,
    );

    // 2. Video with silent audio stream => AUDIO_ALL_SILENT
    const silentMp4 = path.join(tmpDir, 'silent-audio.mp4');
    await execFileAsync(tools.ffmpeg, [
      '-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=15:duration=2.0',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-t', '2.0',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '64k',
      silentMp4,
    ], { windowsHide: true });

    const repSilent = await auditVideo(silentMp4, { profile: 'technical', ffmpegBin: tools.ffmpeg });
    assert.equal(repSilent.score, null);
    assert.ok(repSilent.audioMetrics?.hasAudio, 'expected audioMetrics.hasAudio === true');
    assert.ok(
      repSilent.issues.some((i) => i.code === 'AUDIO_ALL_SILENT'),
      `expected AUDIO_ALL_SILENT, got ${JSON.stringify(repSilent.issues)}`,
    );

    // 3. Video with mismatched audio/video duration (3.0s video, 1.0s audio) => AV_DURATION_DRIFT
    const driftMp4 = path.join(tmpDir, 'av-drift.mp4');
    await execFileAsync(tools.ffmpeg, [
      '-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=15:duration=3.0',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=1.0',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '64k',
      driftMp4,
    ], { windowsHide: true });

    const repDrift = await auditVideo(driftMp4, { profile: 'technical', ffmpegBin: tools.ffmpeg });
    assert.equal(repDrift.score, null);
    assert.ok(
      repDrift.issues.some((i) => i.code === 'AV_DURATION_DRIFT'),
      `expected AV_DURATION_DRIFT, got ${JSON.stringify(repDrift.issues)}`,
    );
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});
