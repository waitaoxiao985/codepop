import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { renderVideo } from '../src/renderer.mjs';

const FPS = 30;
const SCENE_DURATION = 1.5;
const TOTAL_FRAMES = 4 * SCENE_DURATION * FPS;

const STORYBOARD = {
  meta: {
    title: 'CodePop Render Quality Benchmark',
    aspect: '9:16',
    fps: FPS,
    theme: 'cyber-neon',
    style: 'kinetic-neon',
    bgm: 'none',
  },
  scenes: [
    {
      id: 'bench-hook',
      type: 'hook-burst',
      duration: SCENE_DURATION,
      transition: 'none',
      caption: 'Benchmark the real cost of every frame',
      props: {
        mood: 'energy',
        badge: 'RENDER BENCHMARK',
        headline: 'MEASURE THE REAL COST',
        subheadline: 'JPEG vs PNG · concurrency 2 vs 8',
        stickers: ['⚡', '🎞️', '📊', '🚀'],
      },
    },
    {
      id: 'bench-code-diff',
      type: 'code-diff',
      duration: SCENE_DURATION,
      transition: 'pop-zoom',
      caption: 'Same input, same pixels, different capture cost',
      props: {
        badge: 'CODE DIFF',
        title: 'PURE FRAME FUNCTION',
        filename: 'frame.mjs',
        lang: 'JS',
        beforeLines: [
          'const frame = capture(Date.now());',
          'await sleep(16);',
          'return jitter(frame);',
        ],
        afterLines: [
          'const frame = capture(index / fps);',
          'return scene(frame);',
          '// deterministic output',
        ],
        summary: 'Same input · same pixels',
      },
    },
    {
      id: 'bench-bento',
      type: 'bento-cards',
      duration: SCENE_DURATION,
      transition: 'wipe-slide',
      caption: 'Capture, encode, compare',
      props: {
        badge: 'PIPELINE',
        title: 'WHAT WE MEASURE',
        subtitle: 'Five variants, one storyboard',
        cards: [
          {
            title: 'Capture',
            desc: 'CDP frame grab from the deterministic player',
            tag: 'FRAME',
            icon: '📸',
            accent: '#2CF6B3',
          },
          {
            title: 'Encode',
            desc: 'ffmpeg H.264 pipe with the selected codec settings',
            tag: 'MP4',
            icon: '🎞️',
            accent: '#FF3B9A',
          },
          {
            title: 'Compare',
            desc: 'Quality, throughput and output size side by side',
            tag: 'BENCH',
            icon: '📊',
            accent: '#F5B041',
          },
        ],
      },
    },
    {
      id: 'bench-cta',
      type: 'cta-finale',
      duration: SCENE_DURATION,
      transition: 'flash-drop',
      caption: 'Pick the encoding settings that fit your budget',
      props: {
        badge: 'BENCH COMPLETE',
        logo: 'rocket',
        title: 'CodePop Render Bench',
        subtitle: 'Know the cost before you export',
        command: 'node scripts/bench-quality.mjs --only=jpeg-q94,png',
        badges: ['JPEG · PNG', 'Concurrency 2 · 8', `${TOTAL_FRAMES} frames`],
        repo: 'github.com/waitaoxiao985/codepop',
        cta: 'Pick the right encoding settings',
      },
    },
  ],
};

const VARIANTS = [
  { name: 'jpeg-q94', format: 'jpeg', quality: 94, concurrency: 4 },
  { name: 'jpeg-q100', format: 'jpeg', quality: 100, concurrency: 4 },
  { name: 'png', format: 'png', quality: 100, concurrency: 4 },
  { name: 'concurrency-2', format: 'jpeg', quality: 100, concurrency: 2 },
  { name: 'concurrency-8', format: 'jpeg', quality: 100, concurrency: 8 },
  { name: 'supersample-1.5', format: 'jpeg', quality: 100, concurrency: 4, supersample: 1.5 },
  { name: 'supersample-1.25', format: 'jpeg', quality: 100, concurrency: 4, supersample: 1.25 },
  { name: 'supersample-1.25-q90', format: 'jpeg', quality: 90, concurrency: 4, supersample: 1.25 },
];

function parseSelectedVariants(argv) {
  const onlyArgument = argv.find((argument) => argument.startsWith('--only='));
  if (!onlyArgument) return null;

  const names = onlyArgument
    .slice('--only='.length)
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);

  if (names.length === 0) {
    throw new Error('--only requires at least one variant name');
  }

  const knownNames = new Set(VARIANTS.map((variant) => variant.name));
  const unknownNames = names.filter((name) => !knownNames.has(name));
  if (unknownNames.length > 0) {
    throw new Error(`Unknown variant(s): ${unknownNames.join(', ')}. Valid variants: ${[...knownNames].join(', ')}`);
  }

  return new Set(names);
}

async function runVariant(variant, outputDir) {
  const outPath = path.join(outputDir, `${variant.name}.mp4`);
  const startedAt = performance.now();
  const result = await renderVideo({
    rawStoryboard: STORYBOARD,
    outPath,
    aspect: '9:16',
    fps: FPS,
    theme: 'cyber-neon',
    style: 'kinetic-neon',
    bgm: 'none',
    enableVo: false,
    concurrency: variant.concurrency,
    format: variant.format,
    quality: variant.quality,
    supersample: variant.supersample ?? 1,
  });
  const totalSeconds = (performance.now() - startedAt) / 1000;
  const frames = Number(result.frames) || TOTAL_FRAMES;

  return {
    variant: variant.name,
    frames,
    totalSeconds,
    millisecondsPerFrame: (totalSeconds * 1000) / Math.max(1, frames),
    sizeMegabytes: result.sizeBytes / (1024 * 1024),
  };
}

function printTable(results) {
  console.log('| variant | frames | total(s) | ms per frame | size(MB) |');
  console.log('| --- | ---: | ---: | ---: | ---: |');
  for (const result of results) {
    if (result.error) {
      console.log(`| ${result.variant} | - | - | - | - |`);
    } else {
      console.log(`| ${result.variant} | ${result.frames} | ${result.totalSeconds.toFixed(2)} | ${result.millisecondsPerFrame.toFixed(2)} | ${result.sizeMegabytes.toFixed(3)} |`);
    }
  }
}

async function main() {
  let selectedNames;
  try {
    selectedNames = parseSelectedVariants(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  const variants = selectedNames
    ? VARIANTS.filter((variant) => selectedNames.has(variant.name))
    : VARIANTS;
  const outputDir = await mkdtemp(path.join(os.tmpdir(), 'codepop-bench-'));

  console.log(`Output directory: ${outputDir}`);
  console.log(`Storyboard: 4 scenes × ${SCENE_DURATION}s @ ${FPS}fps (${TOTAL_FRAMES} frames)`);
  console.log(`Variants: ${variants.map((variant) => variant.name).join(', ')}`);
  console.log('');

  const results = [];
  for (const variant of variants) {
    console.log(`Running ${variant.name}...`);
    try {
      const result = await runVariant(variant, outputDir);
      results.push(result);
      console.log(`  done: ${result.totalSeconds.toFixed(2)}s, ${result.millisecondsPerFrame.toFixed(2)} ms/frame, ${result.sizeMegabytes.toFixed(3)} MB`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ variant: variant.name, error: message });
      console.error(`  failed: ${message}`);
    }
  }

  console.log('');
  printTable(results);

  const failures = results.filter((result) => result.error);
  console.log('');
  console.log(`Completed ${results.length - failures.length}/${results.length} variants; ${failures.length} failed.`);
  if (failures.length > 0) {
    console.log('Failures:');
    for (const failure of failures) {
      console.log(`- ${failure.variant}: ${failure.error}`);
    }
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
