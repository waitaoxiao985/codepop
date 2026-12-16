// First-frame golden check: MP4 frame 0 vs an independently captured
// styleframe(t=0). Catches wrong-first-frame / scene-bleed regressions
// that survive settle, without false-firing on H.264 4:2:0 noise.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decodePng } from './check.mjs';

export const FIRST_FRAME_TOLERANCES = Object.freeze({
  delivery: { mae: 3.5, psnr: 34, blockMae: 9 },
  standard: { mae: 6, psnr: 30, blockMae: 14 },
  draft: { mae: 10, psnr: 26, blockMae: 22 },
});

/** Compare two {width,height,channels,data} images. Pure, unit-testable. */
export function compareFrames(a, b, quality = 'standard') {
  const tol = FIRST_FRAME_TOLERANCES[quality] || FIRST_FRAME_TOLERANCES.standard;
  if (a.width !== b.width || a.height !== b.height) {
    return {
      passed: false, quality, code: 'FIRST_FRAME_DIMENSION_MISMATCH',
      message: `First frame is ${b.width}x${b.height}, styleframe(t=0) is ${a.width}x${a.height}.`,
    };
  }
  const { width, height } = a;
  const blockW = Math.ceil(width / 4);
  const blockH = Math.ceil(height / 4);
  const blockSum = new Float64Array(16);
  const blockCount = new Float64Array(16);
  let sumAbs = 0;
  let sumSq = 0;
  let diffPixels = 0;
  const px = (img, i) => {
    const o = i * img.channels;
    if (img.channels === 1) return [img.data[o], img.data[o], img.data[o]];
    return [img.data[o], img.data[o + 1], img.data[o + 2]];
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const pa = px(a, i);
      const pb = px(b, i);
      let pixelDiff = 0;
      for (let ch = 0; ch < 3; ch++) {
        const d = Math.abs(pa[ch] - pb[ch]);
        sumAbs += d;
        sumSq += d * d;
        pixelDiff = Math.max(pixelDiff, d);
        const bi = Math.min(3, Math.floor(y / blockH)) * 4 + Math.min(3, Math.floor(x / blockW));
        blockSum[bi] += d;
        blockCount[bi] += 1;
      }
      if (pixelDiff > 24) diffPixels++;
    }
  }
  const n = width * height * 3;
  const mae = sumAbs / n;
  const mse = sumSq / n;
  const psnr = mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
  const maxBlockMae = Math.max(...blockSum.map((s, i) => s / Math.max(1, blockCount[i])));
  const passed = mae <= tol.mae && psnr >= tol.psnr && maxBlockMae <= tol.blockMae;
  return {
    passed, quality,
    mae: Number(mae.toFixed(3)), psnr: Number(psnr.toFixed(2)),
    maxBlockMae: Number(maxBlockMae.toFixed(3)),
    diffRatio: Number((diffPixels / (width * height)).toFixed(4)),
    tolerances: tol,
    ...(passed ? {} : {
      code: 'FIRST_FRAME_MISMATCH',
      message: `MP4 first frame does not match styleframe(t=0): MAE ${mae.toFixed(2)} (≤${tol.mae}), PSNR ${psnr.toFixed(1)}dB (≥${tol.psnr}), worst block MAE ${maxBlockMae.toFixed(2)} (≤${tol.blockMae}).`,
      fix: 'Check for Math.random()/Date.now() in the film, or a stale/wrong first capture; re-render and re-audit.',
    }),
  };
}

/** Extract MP4 frame 0 as RGB via ffmpeg with bt709 matrix alignment. */
export function extractFirstFrame(mp4Path, { ffmpeg = 'ffmpeg', width, height } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-ff-'));
  const pngPath = path.join(tmp, 'frame0.png');
  try {
    const res = spawnSync(ffmpeg, [
      '-v', 'error', '-i', mp4Path,
      '-vf', 'select=eq(n\\,0),scale=in_color_matrix=bt709:out_color_matrix=bt709',
      '-frames:v', '1', '-y', pngPath,
    ], { encoding: 'utf8' });
    if (res.status !== 0 || !fs.existsSync(pngPath)) {
      throw new Error(`ffmpeg first-frame extract failed: ${(res.stderr || '').trim()}`);
    }
    return decodePng(fs.readFileSync(pngPath));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
