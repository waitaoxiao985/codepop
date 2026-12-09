import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';

import {
  QUALITY_PRESETS,
  HARDWARE_ENCODERS,
  resolveQualityPreset,
  parseAvailableEncoders,
  pickHardwareEncoder,
  resolveConcurrency,
  buildVideoEncoderArgs,
} from '../src/renderer.mjs';

const FFMPEG_ENCODERS_OUTPUT = `
ffmpeg version 7.1 Copyright (c) 2000-2024 the FFmpeg developers
Encoders:
 V..... libx264              libx264 H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (codec h264)
 V..... h264_amf             AMD AMF H.264 Encoder (codec h264)
 V..... h264_nvenc            NVIDIA NVENC H.264 Encoder (codec h264)
 V..... h264_qsv              H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (Intel Quick Sync Video acceleration) (codec h264)
 V..... h264_vaapi            H.264/AVC (VAAPI) (codec h264)
 V..... h264_videotoolbox     VideoToolbox H.264 Encoder (codec h264)
 A..... aac                  AAC (Advanced Audio Coding)
`;

test('quality presets expose the three fixed tiers', () => {
  assert.deepEqual(QUALITY_PRESETS.draft, { preset: 'ultrafast', crf: 28, audioBitrate: '128k' });
  assert.deepEqual(QUALITY_PRESETS.standard, { preset: 'medium', crf: 16, audioBitrate: '192k' });
  assert.deepEqual(QUALITY_PRESETS.delivery, { preset: 'slow', crf: 14, audioBitrate: '256k' });
});

test('resolveQualityPreset falls back to standard for unknown or missing names', () => {
  assert.equal(resolveQualityPreset('draft'), QUALITY_PRESETS.draft);
  assert.equal(resolveQualityPreset('delivery'), QUALITY_PRESETS.delivery);
  assert.equal(resolveQualityPreset('nope'), QUALITY_PRESETS.standard);
  assert.equal(resolveQualityPreset(undefined), QUALITY_PRESETS.standard);
  assert.equal(resolveQualityPreset(null), QUALITY_PRESETS.standard);
  assert.equal(resolveQualityPreset(42), QUALITY_PRESETS.standard);
  assert.equal(resolveQualityPreset('__proto__'), QUALITY_PRESETS.standard);
});

test('parseAvailableEncoders reads encoder names from ffmpeg -encoders output', () => {
  const names = parseAvailableEncoders(FFMPEG_ENCODERS_OUTPUT);
  assert.ok(names instanceof Set);
  for (const expected of ['libx264', 'h264_amf', 'h264_nvenc', 'h264_qsv', 'h264_vaapi', 'h264_videotoolbox', 'aac']) {
    assert.ok(names.has(expected), `missing ${expected}`);
  }
  assert.equal(names.has('Encoders:'), false);
  assert.equal(names.has('h264'), false, 'codec suffix must not be parsed as an encoder');
  assert.equal(parseAvailableEncoders('').size, 0);
  assert.equal(parseAvailableEncoders(null).size, 0);
});

test('pickHardwareEncoder follows the per-platform priority order', () => {
  assert.deepEqual(HARDWARE_ENCODERS.win32, ['h264_nvenc', 'h264_qsv', 'h264_amf']);
  assert.deepEqual(HARDWARE_ENCODERS.darwin, ['h264_videotoolbox']);
  assert.deepEqual(HARDWARE_ENCODERS.linux, ['h264_nvenc', 'h264_qsv', 'h264_vaapi']);

  const all = parseAvailableEncoders(FFMPEG_ENCODERS_OUTPUT);
  assert.equal(pickHardwareEncoder(all, 'win32'), 'h264_nvenc');
  assert.equal(pickHardwareEncoder(all, 'darwin'), 'h264_videotoolbox');
  assert.equal(pickHardwareEncoder(all, 'linux'), 'h264_nvenc');

  assert.equal(pickHardwareEncoder(new Set(['h264_qsv', 'h264_amf']), 'win32'), 'h264_qsv');
  assert.equal(pickHardwareEncoder(new Set(['h264_amf']), 'win32'), 'h264_amf');
  assert.equal(pickHardwareEncoder(new Set(['h264_qsv', 'h264_vaapi']), 'linux'), 'h264_qsv');
  assert.equal(pickHardwareEncoder(new Set(['h264_vaapi']), 'linux'), 'h264_vaapi');

  assert.equal(pickHardwareEncoder(new Set(), 'win32'), null);
  assert.equal(pickHardwareEncoder(new Set(['libx264']), 'win32'), null);
  assert.equal(pickHardwareEncoder(new Set(['h264_nvenc']), 'darwin'), null);
  assert.equal(pickHardwareEncoder(new Set(['h264_videotoolbox']), 'win32'), null);
  assert.equal(pickHardwareEncoder(null, 'win32'), null);
  assert.equal(pickHardwareEncoder(new Set(['h264_nvenc']), 'sunos'), null);

  assert.equal(pickHardwareEncoder(FFMPEG_ENCODERS_OUTPUT, 'win32'), 'h264_nvenc');
  assert.equal(pickHardwareEncoder(['h264_amf'], 'win32'), 'h264_amf');
});

test('resolveConcurrency derives auto from cpu count and clamps numeric input', () => {
  assert.equal(resolveConcurrency('auto', 4), 2);
  assert.equal(resolveConcurrency('auto', 8), 2);
  assert.equal(resolveConcurrency('auto', 12), 3);
  assert.equal(resolveConcurrency('auto', 16), 4);
  assert.equal(resolveConcurrency('auto', 32), 4, 'auto is capped at 4 browser instances');
  assert.equal(resolveConcurrency('auto', 1), 2, 'auto has a floor of 2');
  assert.equal(resolveConcurrency('AUTO', 12), 3);

  assert.equal(resolveConcurrency(3, 4), 3);
  assert.equal(resolveConcurrency('3', 4), 3);
  assert.equal(resolveConcurrency(0, 16), 1);
  assert.equal(resolveConcurrency(-5, 16), 1);
  assert.equal(resolveConcurrency(100, 16), 24);
  assert.equal(resolveConcurrency('100', 16), 24);

  assert.equal(resolveConcurrency(undefined, 16), 4);
  assert.equal(resolveConcurrency(null, 16), 4);
  assert.equal(resolveConcurrency('', 16), 4);
  assert.equal(resolveConcurrency('abc', 16), 4);
  assert.equal(resolveConcurrency({}, 16), 4);
  const realCpuCount = os.availableParallelism?.() || os.cpus().length;
  assert.equal(resolveConcurrency('auto'), Math.max(2, Math.min(4, Math.floor(realCpuCount / 4))));
});

test('buildVideoEncoderArgs maps libx264 tiers to preset/crf', () => {
  assert.deepEqual(buildVideoEncoderArgs(), ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-tune', 'animation']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'libx264', qualityPreset: 'draft' }), ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-tune', 'animation']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'libx264', qualityPreset: 'delivery' }), ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-tune', 'animation']);
  assert.deepEqual(buildVideoEncoderArgs({ qualityPreset: 'bogus' }), buildVideoEncoderArgs({ qualityPreset: 'standard' }));
});

test('buildVideoEncoderArgs maps h264_nvenc tiers to preset/cq', () => {
  const draft = buildVideoEncoderArgs({ encoder: 'h264_nvenc', qualityPreset: 'draft' });
  assert.deepEqual(draft, ['-c:v', 'h264_nvenc', '-preset', 'p1', '-tune', 'hq', '-rc', 'vbr', '-cq', '24', '-b:v', '0']);
  const standard = buildVideoEncoderArgs({ encoder: 'h264_nvenc', qualityPreset: 'standard' });
  assert.equal(standard[standard.indexOf('-preset') + 1], 'p4');
  assert.equal(standard[standard.indexOf('-cq') + 1], '19');
  const delivery = buildVideoEncoderArgs({ encoder: 'h264_nvenc', qualityPreset: 'delivery' });
  assert.equal(delivery[delivery.indexOf('-preset') + 1], 'p7');
  assert.equal(delivery[delivery.indexOf('-cq') + 1], '16');
  for (const args of [draft, standard, delivery]) {
    assert.equal(args[0], '-c:v');
    assert.equal(args.includes('-tune'), true);
    assert.equal(args.includes('animation'), false, 'hardware encoders must not get -tune animation');
    assert.equal(args.includes('-crf'), false);
    assert.ok(args.includes('-b:v') && args[args.indexOf('-b:v') + 1] === '0');
  }
});

test('buildVideoEncoderArgs maps qsv, amf and videotoolbox tiers', () => {
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_qsv', qualityPreset: 'draft' }), ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '26']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_qsv' }), ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '20']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_qsv', qualityPreset: 'delivery' }), ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '16']);

  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_amf', qualityPreset: 'draft' }), ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', '26', '-qp_p', '26']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_amf' }), ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', '20', '-qp_p', '20']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_amf', qualityPreset: 'delivery' }), ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', '16', '-qp_p', '16']);

  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_videotoolbox', qualityPreset: 'draft' }), ['-c:v', 'h264_videotoolbox', '-q:v', '50']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_videotoolbox' }), ['-c:v', 'h264_videotoolbox', '-q:v', '65']);
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'h264_videotoolbox', qualityPreset: 'delivery' }), ['-c:v', 'h264_videotoolbox', '-q:v', '80']);
});

test('buildVideoEncoderArgs falls back to libx264 for unknown encoders', () => {
  assert.deepEqual(buildVideoEncoderArgs({ encoder: 'libvpx' }), buildVideoEncoderArgs());
});
