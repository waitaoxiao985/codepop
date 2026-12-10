#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_STYLE_BY_THEME, VALID_BGMS, VALID_STYLES, VALID_TEMPLATES, VALID_THEMES,
  loadStoryboardFile, validateStoryboard,
} from '../src/schema.mjs';
import { renderVideo } from '../src/renderer.mjs';
import { startStudio } from '../src/studio.mjs';
import { BROWSER_GPU_MODES, findBrowserExecutable } from '../src/browser.mjs';
import { QUALITY_PRESETS, RENDER_ENGINES } from '../src/renderer.mjs';
import { benchCapture, parseConcurrencyList } from '../src/bench.mjs';
import { checkAudioTools } from '../src/audio/voiceover.mjs';
import { generateStoryboardFromRepo } from '../src/from-repo.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_PATH = path.resolve(__dirname, '../package.json');
const BUNDLED_SKILL_DIR = path.resolve(__dirname, '../skills/codepop');
const VALID_ASPECTS = Object.freeze(['9:16', '16:9', '1:1']);
const VALID_LANGS = Object.freeze(['en', 'zh', 'auto']);
const BOOL_FLAGS = new Set(['help', 'version', 'audio', 'no-vo', 'force', 'strict', 'gif-full', 'dry-run', 'gpu']);
const AGENT_SKILL_ROOTS = [['.agents'], ['.claude'], ['.codex'], ['.cursor'], ['.gemini', 'antigravity']];

const useColor = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const c = Object.fromEntries(
  [['reset', 0], ['bold', 1], ['dim', 2], ['red', 31], ['green', 32], ['yellow', 33], ['magenta', 35], ['cyan', 36]]
    .map(([k, code]) => [k, useColor ? `\x1b[${code}m` : '']),
);

const fail = (msg, ret = 1) => {
  console.error(`${c.red}Error:${c.reset} ${msg}`);
  return ret;
};

let VERSION = '1.1.0';
try {
  VERSION = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8')).version || '1.1.0';
} catch { /* fallback 1.1.0 */ }

function printHelp() {
  console.log(`${c.bold}${c.magenta}CodePop${c.reset} ${c.dim}v${VERSION}${c.reset} — Zero-dependency kinetic motion-graphics video engine
${c.bold}USAGE${c.reset}: codepop <command> [options]

${c.bold}COMMANDS${c.reset}
  ${c.cyan}preview${c.reset} <storyboard> [--port 4321] [--audio]     Launch live browser Studio
  ${c.cyan}render${c.reset} <storyboard> [options]                    Render MP4, GIF, SRT, or PNG stills
    --out <path>  --aspect <9:16|16:9|1:1>  --fps <30|60>  --supersample <1|1.25|1.5|2> (default 1.25)  --no-vo
    --quality <draft|standard|delivery> (default standard)  --gpu  --browser-gpu <auto|hardware|software>  --engine <auto|cdp|webcodecs>  --concurrency <auto|n>
    --theme <${VALID_THEMES.join('|')}>
    --style <${VALID_STYLES.join('|')}>
    --bgm <${VALID_BGMS.join('|')}>
    --srt <path.srt>  --stills <t1,t2,...>  --gif <path.gif>  --gif-fps <n>  --gif-width <n>  --gif-full
  ${c.cyan}bench${c.reset} <storyboard> [--frames 24] [--concurrency 1,2,4,6]   Measure capture speed per worker count
  ${c.cyan}from-repo${c.reset} [dir] [options]                        Inspect repo & generate storyboard JSON
    --out <json>  --aspect <ratio>  --theme <name>  --style <name>  --bgm <style>  --lang <en|zh|auto>
    --template <${VALID_TEMPLATES.join('|')}> (default: auto)  --render <out.mp4>  --force
  ${c.cyan}validate${c.reset} <storyboard>                            Validate storyboard & show timeline
  ${c.cyan}init${c.reset} [target.json] [--theme] [--style] [--aspect] [--force]
  ${c.cyan}install-skill${c.reset} [--target <dir,...>] [--dry-run] [--force]
  ${c.cyan}doctor${c.reset} [--strict]                                Check Node, Chrome/Edge, ffmpeg & edge-tts

${c.bold}OPTIONS${c.reset}: -h, --help | -v, --version
${c.bold}EXAMPLES${c.reset}: codepop from-repo . --out promo.json | codepop preview promo.json --audio | codepop render promo.json --out out.mp4 | codepop bench promo.json`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (BOOL_FLAGS.has(key) || next === undefined || next.startsWith('-')) flags[key] = true;
        else {
          flags[key] = next;
          i += 1;
        }
      }
    } else if (tok === '-h' || tok === '-v') {
      flags[tok === '-h' ? 'help' : 'version'] = true;
    } else positionals.push(tok);
  }
  return { positionals, flags };
}

const fmtSec = (sec) => (Number.isFinite(sec) ? `${sec.toFixed(2)}s` : '0.00s');
const fmtBytes = (b) => (!Number.isFinite(b) || b < 0 ? 'n/a' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(2)} MB`);
function fileSize(p) {
  try {
    return fs.statSync(p).size;
  } catch {
    return undefined;
  }
}

function parsePositiveInt(raw, flagName) {
  const num = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num <= 0) throw new Error(`Invalid value for --${flagName}: "${raw}"`);
  return num;
}

function parseStillsList(raw) {
  const parts = String(raw).split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error('Invalid --stills value: provide comma-separated seconds');
  return parts.map((p) => {
    const n = Number(p);
    if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid timestamp "${p}" in --stills`);
    return n;
  });
}

function parseSupersample(raw) {
  const text = typeof raw === 'boolean' ? '' : String(raw).trim();
  const num = Number(text);
  if (!text || !Number.isFinite(num)) {
    throw new Error(`Invalid value for --supersample: "${raw}". Expected a number between 1 and 2 (e.g. 1, 1.5, 2).`);
  }
  return Math.min(2, Math.max(1, num));
}

function resolveChoiceFlags(flags, specs, verb = 'Invalid') {
  const out = {};
  for (const [name, validValues, fallback] of specs) {
    const raw = flags[name];
    const val = raw === undefined ? fallback : typeof raw === 'string' ? raw : String(raw);
    if (val !== undefined && !validValues.includes(val)) {
      return fail(`${verb} --${name} "${val}". Expected: ${validValues.join(', ')}`, null);
    }
    if (val !== undefined) out[name] = val;
  }
  return out;
}

function requireTargetFile(positionals, usage) {
  if (!positionals[0]) return fail(`Missing storyboard path.\nUsage: ${usage}`, null);
  const resolved = path.resolve(positionals[0]);
  return fs.existsSync(resolved) ? resolved : fail(`Storyboard file not found: ${resolved}`, null);
}

function writeJsonChecked(outPath, data, force) {
  if (fs.existsSync(outPath) && !force) return fail(`File already exists: ${outPath}\nPass --force to overwrite.`, false);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return true;
}

function printNextSteps(sbTarget, mp4Out) {
  console.log(`\n${c.bold}Next steps:${c.reset}\n  codepop preview "${sbTarget}" --audio\n  codepop render "${sbTarget}" --out ${mp4Out}`);
}

const THEME_BGM = { 'cyber-neon': 'cyber-120', 'chalk-3b1b': 'lofi-88', 'sunset-arcade': 'arcade-136' };
function createStarterStoryboard({ theme = 'candy-pop', style, aspect = '9:16' }) {
  const scenes = [
    ['hook', 'hook-burst', 3.5, 'none', ['drop', 'pop'], 'Turn your code repo into a punchy motion video in seconds.',
      { badge: 'NEW RELEASE', headline: 'SHIP VIDEOS LIKE CODE', subheadline: 'Zero deps. Pure kinetic motion.', stickers: ['⚡', '🎬', '🚀'] }],
    ['install', 'terminal-pop', 4.0, 'pop-zoom', ['click', { time: 2.2, type: 'sparkle', gain: 0.85 }], 'Run one command and watch your storyboard spring to life.',
      { badge: 'ONE COMMAND', title: 'RENDER IN SECONDS', command: 'codepop render storyboard.json --out promo.mp4',
        lines: [{ text: '✔ Loaded 4 scenes @ 30fps', type: 'success' }, { text: '✔ Rendered deterministic frames via CDP', type: 'success' }],
        success: 'READY TO PUBLISH!', confetti: true }],
    ['features', 'bento-cards', 4.5, 'wipe-slide', ['boing', 'ding'], 'Spring physics, procedural beats, karaoke captions, and Studio hot reload.',
      { badge: 'BUILT FOR SPEED', title: 'EVERYTHING YOU NEED', cards: [
        { title: '18 Kinetic Scenes', desc: 'Springs, flows, diffs & roadmaps', tag: 'MOTION', icon: '✨' },
        { title: 'Zero Dependencies', desc: 'Pure Node ESM + Chrome/Edge CDP', tag: 'FAST', icon: '⚡' },
        { title: 'Beat-Synced Audio', desc: '5 BGMs, 9 SFX & VO auto-timing', tag: 'AUDIO', icon: '🎵' },
      ] }],
    ['outro', 'cta-finale', 3.5, 'flash-drop', ['sparkle', 'ding'], 'Edit this JSON file and run codepop preview to see it live.',
      { badge: 'MIT OPEN SOURCE', logo: 'video', title: 'Built with CodePop', subtitle: 'Edit JSON. Preview live. Render crisp MP4.',
        command: 'codepop preview storyboard.json --audio', badges: ['MIT', 'Zero Deps'], repo: 'github.com/waitaoxiao985/codepop', cta: 'Star & Build Your Own' }],
  ];
  return {
    meta: {
      title: 'My Awesome Project Promo', aspect, fps: 30, theme,
      style: style || DEFAULT_STYLE_BY_THEME[theme] || 'kinetic-neon',
      bgm: THEME_BGM[theme] || 'pop-128', voice: 'en-US-AndrewNeural', voiceRate: '+10%',
      showCaptions: true, showWaveform: true, showProgress: true, brand: 'codepop',
    },
    scenes: scenes.map(([id, type, duration, transition, sfx, voiceover, props]) => ({
      id, type, duration, transition, sfx, voiceover, caption: voiceover, props,
    })),
  };
}

async function cmdValidate(positionals) {
  const resolved = requireTargetFile(positionals, 'codepop validate <storyboard>');
  if (!resolved) return 1;
  let plan;
  try {
    plan = await loadStoryboardFile(resolved);
  } catch (err) {
    if (Array.isArray(err?.validationErrors)) {
      console.error(`${c.red}✗ Storyboard is invalid:${c.reset} ${resolved}`);
      for (const msg of err.validationErrors) console.error(`  ${c.red}-${c.reset} ${msg}`);
    } else console.error(`${c.red}✗ Failed to load storyboard:${c.reset} ${err.message}`);
    return 1;
  }

  const m = plan.meta;
  console.log(`${c.green}✔ Storyboard valid:${c.reset} ${resolved}`);
  console.log(`  Title: ${m.title || '(untitled)'} | Aspect: ${m.aspect} (${m.width}x${m.height}) | FPS: ${m.fps} | Theme: ${m.theme} | Style: ${m.style} | BGM: ${m.bgm}`);
  console.log(`  Scenes: ${plan.scenes.length} | Duration: ${fmtSec(plan.totalDuration)}\n`);
  for (const [i, s] of plan.scenes.entries()) {
    const vo = s.voiceover ? `${c.cyan}VO${c.reset}` : `${c.dim}--${c.reset}`;
    console.log(`  ${String(i + 1).padStart(2)}. ${c.bold}${s.id.padEnd(18)}${c.reset} ${c.magenta}${s.type.padEnd(15)}${c.reset} ${fmtSec(s.start).padStart(6)} -> ${fmtSec(s.end).padStart(6)} (${fmtSec(s.duration)}) [${vo}]`);
  }
  return 0;
}

async function cmdInit(positionals, flags) {
  const target = positionals[0] || 'storyboard.json';
  const resolved = path.resolve(target);
  const choices = resolveChoiceFlags(flags, [
    ['theme', VALID_THEMES, 'candy-pop'], ['style', VALID_STYLES], ['aspect', VALID_ASPECTS, '9:16'],
  ], 'Unknown');
  if (!choices) return 1;
  const storyboard = createStarterStoryboard(choices);
  if (!writeJsonChecked(resolved, storyboard, Boolean(flags.force))) return 1;
  console.log(`${c.green}✔ Created starter storyboard:${c.reset} ${resolved}`);
  console.log(`  Theme: ${choices.theme} | Style: ${storyboard.meta.style} | Aspect: ${choices.aspect} | Scenes: ${storyboard.scenes.length}`);
  printNextSteps(target, 'output/promo.mp4');
  return 0;
}

async function cmdFromRepo(positionals, flags) {
  const repoDir = path.resolve(positionals[0] || '.');
  if (!fs.existsSync(repoDir) || !fs.statSync(repoDir).isDirectory()) return fail(`Repository directory not found: ${repoDir}`);
  const choices = resolveChoiceFlags(flags, [
    ['aspect', VALID_ASPECTS, '9:16'], ['theme', VALID_THEMES], ['style', VALID_STYLES],
    ['template', VALID_TEMPLATES, 'auto'], ['bgm', VALID_BGMS], ['lang', VALID_LANGS, 'auto'],
  ]);
  if (!choices) return 1;

  const generated = await generateStoryboardFromRepo(repoDir, choices);
  const storyboard = generated?.storyboard ?? generated;
  const validation = validateStoryboard(storyboard);
  if (!validation?.valid) return fail(`Generated storyboard invalid:\n  - ${(validation?.errors || []).join('\n  - ')}`);

  const slug = path.basename(repoDir).replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase() || 'repo';
  const outPath = typeof flags.out === 'string' ? path.resolve(flags.out) : path.resolve(`${slug}-storyboard.json`);
  if (!writeJsonChecked(outPath, storyboard, Boolean(flags.force))) return 1;

  const m = storyboard.meta || {};
  const scenes = storyboard.scenes || [];
  const totalSec = scenes.reduce((acc, s) => acc + (Number(s.duration) || 3.5), 0);
  console.log(`${c.green}✔ Generated storyboard:${c.reset} ${outPath}`);
  console.log(`  Specs: ${m.title || slug} | ${m.aspect} | theme=${m.theme} | style=${m.style || 'auto'} | bgm=${m.bgm} | ${scenes.length} scenes (~${totalSec.toFixed(1)}s)`);

  if (flags.render) {
    const renderOut = typeof flags.render === 'string' ? flags.render : path.join('output', `${slug}-${choices.aspect.replace(':', 'x')}.mp4`);
    const renderFlags = { ...flags, out: renderOut };
    delete renderFlags.render;
    return cmdRender([outPath], renderFlags);
  }
  printNextSteps(outPath, `output/${slug}.mp4`);
  return 0;
}

function detectSkillTargets(explicitTarget) {
  const home = os.homedir();
  if (typeof explicitTarget === 'string' && explicitTarget.trim() !== '') {
    return explicitTarget.split(',').map((s) => s.trim()).filter(Boolean).map((item) => {
      const p = item === '~' ? home : /^~[\\/]/.test(item) ? path.join(home, item.slice(2)) : item;
      const expanded = path.resolve(p);
      return path.basename(expanded).toLowerCase() === 'skills' ? path.join(expanded, 'codepop') : expanded;
    });
  }
  const detected = AGENT_SKILL_ROOTS
    .filter((parts) => fs.existsSync(path.join(home, ...parts)))
    .map((parts) => path.join(home, ...parts, 'skills', 'codepop'));
  return detected.length > 0 ? detected : [path.join(home, '.agents', 'skills', 'codepop')];
}

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(destDir, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

async function cmdInstallSkill(_pos, flags) {
  if (!fs.existsSync(path.join(BUNDLED_SKILL_DIR, 'SKILL.md'))) return fail(`Bundled skill not found in ${BUNDLED_SKILL_DIR}`);
  const dryRun = Boolean(flags['dry-run']);
  const force = Boolean(flags.force);
  const targets = detectSkillTargets(typeof flags.target === 'string' ? flags.target : '');
  console.log(`${c.bold}${c.magenta}CodePop Skill Installer${c.reset}${dryRun ? ` ${c.yellow}(dry-run)${c.reset}` : ''} (${BUNDLED_SKILL_DIR})`);

  let installed = 0;
  let skipped = 0;
  for (const destDir of targets) {
    if (fs.existsSync(path.join(destDir, 'SKILL.md')) && !force) {
      skipped += 1;
      console.log(`  ${c.yellow}[SKIP]${c.reset}      ${destDir}`);
    } else if (dryRun) {
      installed += 1;
      console.log(`  ${c.cyan}[DRY-RUN]${c.reset}   ${destDir}`);
    } else {
      copyDirRecursive(BUNDLED_SKILL_DIR, destDir);
      installed += 1;
      console.log(`  ${c.green}[INSTALLED]${c.reset} ${destDir}`);
    }
  }
  console.log(`${dryRun ? 'Dry-run complete' : 'Done'}: ${installed} ${dryRun ? 'planned' : 'installed'}, ${skipped} skipped.`);
  return 0;
}

async function cmdDoctor(_pos, flags) {
  const nodeMajor = Number.parseInt(process.version.replace(/^v/, '').split('.')[0], 10);
  const hasWs = typeof globalThis.WebSocket === 'function';
  let browserPath = null;
  let audioTools = {};
  try {
    browserPath = findBrowserExecutable();
  } catch { /* ignore */ }
  try {
    audioTools = (await checkAudioTools()) || {};
  } catch { /* ignore */ }

  const ok = `${c.green}[OK]${c.reset}`;
  const warn = `${c.yellow}[OPTIONAL]${c.reset}`;
  const miss = `${c.red}[MISSING]${c.reset}`;
  const nodeOk = nodeMajor >= 20 && hasWs;
  const coreReady = nodeOk && Boolean(browserPath) && Boolean(audioTools.ffmpeg);
  const rows = [
    [nodeOk ? ok : nodeMajor >= 20 ? warn : miss, 'Node.js    ', `${process.version} ${hasWs ? '(native WebSocket)' : '(need Node 22+)'}`],
    [browserPath ? ok : miss, 'Browser CDP', browserPath || 'Chrome/Edge not found (set CODEPOP_BROWSER)'],
    [audioTools.ffmpeg ? ok : miss, 'ffmpeg     ', audioTools.ffmpeg || 'Not found on PATH (required for MP4/GIF)'],
    [audioTools.edgeTts ? ok : warn, 'edge-tts   ', audioTools.edgeTts || 'Not found on PATH (optional AI voiceover)'],
  ];
  console.log(`${c.bold}${c.magenta}CodePop Doctor${c.reset} ${c.dim}(v${VERSION})${c.reset}`);
  for (const [tag, label, info] of rows) console.log(`  ${tag} ${label}  ${info}`);
  console.log(coreReady ? `${c.green}✔ Ready to preview and render!${c.reset}` : `${c.yellow}! Some required tools are missing.${c.reset}`);
  return flags.strict && !coreReady ? 1 : 0;
}

async function cmdPreview(positionals, flags) {
  const resolved = requireTargetFile(positionals, 'codepop preview <storyboard> [--port 4321] [--audio]');
  if (!resolved) return 1;
  const port = flags.port !== undefined ? parsePositiveInt(flags.port, 'port') : 4321;
  const enableAudio = Boolean(flags.audio);
  const studio = await startStudio({ storyboardPath: resolved, port, enableAudio });
  const url = studio?.url || `http://127.0.0.1:${studio?.port || port}`;
  console.log(`${c.bold}${c.magenta}CodePop Studio${c.reset} at ${c.cyan}${url}${c.reset} (${enableAudio ? 'audio on' : 'muted'}) — ${resolved}\nPress Ctrl+C to stop.`);

  await new Promise((resolve) => {
    const shutdown = async () => {
      try {
        if (typeof studio?.close === 'function') await studio.close();
      } finally {
        resolve();
      }
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });
  return 0;
}

async function cmdRender(positionals, flags) {
  const resolved = requireTargetFile(positionals, 'codepop render <storyboard> [options]');
  if (!resolved) return 1;
  const choices = resolveChoiceFlags(flags, [
    ['aspect', VALID_ASPECTS], ['theme', VALID_THEMES], ['style', VALID_STYLES], ['bgm', VALID_BGMS],
  ]);
  if (!choices) return 1;
  const qualityName = flags.quality === undefined ? 'standard' : String(flags.quality);
  if (!QUALITY_PRESETS[qualityName]) {
    return fail(`Invalid --quality "${qualityName}". Expected: ${Object.keys(QUALITY_PRESETS).join(', ')}`);
  }
  const browserGpu = flags['browser-gpu'] === undefined ? 'auto' : String(flags['browser-gpu']);
  if (!BROWSER_GPU_MODES.includes(browserGpu)) {
    return fail(`Invalid --browser-gpu "${browserGpu}". Expected: ${BROWSER_GPU_MODES.join(', ')}`);
  }
  const engine = flags.engine === undefined ? 'auto' : String(flags.engine);
  if (!RENDER_ENGINES.includes(engine)) {
    return fail(`Invalid --engine "${engine}". Expected: ${RENDER_ENGINES.join(', ')}`);
  }

  const pathFlag = (key) => (typeof flags[key] === 'string' ? path.resolve(flags[key]) : null);
  const concurrency = flags.concurrency === undefined
    ? 'auto'
    : String(flags.concurrency) === 'auto' ? 'auto' : parsePositiveInt(flags.concurrency, 'concurrency');
  const optInts = Object.fromEntries(
    [['fps', 'fps'], ['gifFps', 'gif-fps'], ['gifWidth', 'gif-width']]
      .filter(([, f]) => flags[f] !== undefined)
      .map(([k, f]) => [k, parsePositiveInt(flags[f], f)]),
  );
  const stills = flags.stills !== undefined ? parseStillsList(flags.stills) : [];
  const supersample = flags.supersample !== undefined ? parseSupersample(flags.supersample) : 1.25;
  const baseName = path.basename(resolved, path.extname(resolved));
  const outPath = pathFlag('out') || path.resolve('output', stills.length > 0 ? `${baseName}-stills` : `${baseName}.mp4`);

  console.log(`${c.bold}${c.magenta}CodePop Render${c.reset}  ${resolved} -> ${outPath}`);
  const startMs = Date.now();
  let lastBucket = -1;
  let inline = false;
  const onProgress = ({ phase = 'render', frame = 0, totalFrames = 0, message = '' } = {}) => {
    if (totalFrames <= 0) {
      if (message) {
        if (inline) process.stdout.write('\n');
        inline = false;
        console.log(`  [${phase}] ${message}`);
      }
      return;
    }
    const pct = Math.min(100, Math.round((frame / totalFrames) * 100));
    const line = `  [${phase}] ${frame}/${totalFrames} (${pct}%)  ${((Date.now() - startMs) / 1000).toFixed(1)}s${message ? `  ${message}` : ''}`;
    if (process.stdout.isTTY) {
      process.stdout.write(`\r${line}   `);
      inline = true;
    } else if (Math.floor(pct / 10) > lastBucket || frame === totalFrames) {
      lastBucket = Math.floor(pct / 10);
      console.log(line);
    }
  };

  const result = await renderVideo({
    storyboardPath: resolved, outPath, enableVo: !flags['no-vo'], concurrency,
    gifPath: pathFlag('gif'), gifFull: Boolean(flags['gif-full']), srtPath: pathFlag('srt'),
    stills, supersample, onProgress, qualityPreset: qualityName, gpuEncoder: Boolean(flags.gpu), browserGpu, engine,
    ...choices, ...optInts,
  });
  if (inline) process.stdout.write('\n');
  console.log(`${c.green}✔ Render complete${c.reset} in ${fmtSec((Date.now() - startMs) / 1000)}`);

  if (stills.length > 0) {
    console.log(`  Stills dir: ${result?.outPath || outPath}`);
    for (const s of result?.stills || []) console.log(`    - ${typeof s === 'string' ? s : s.path || JSON.stringify(s)}`);
  } else {
    const finalOut = result?.outPath || outPath;
    console.log(`  Video:      ${finalOut} (${fmtBytes(Number.isFinite(result?.sizeBytes) ? result.sizeBytes : fileSize(finalOut))})`);
    if (result?.width && result?.height) {
      const engTag = result?.engine ? ` | engine: ${result.engine}${result.encodeFps ? ` (${result.encodeFps} fps)` : ''}` : '';
      console.log(`  Specs:      ${result.width}x${result.height} @ ${result.fps || optInts.fps || 60}fps | ${fmtSec(result.duration)} (${result.frames ?? '?'} frames)${engTag}`);
    }
  }
  for (const [label, p] of [['GIF:', result?.gifPath], ['Subtitles:', result?.srtPath]]) {
    if (p) console.log(`  ${label.padEnd(11)} ${p} (${fmtBytes(fileSize(p))})`);
  }
  const vo = result?.voSummary;
  if (vo) {
    console.log(`  Voiceover:  ${typeof vo === 'string' ? vo : `${vo.generated ?? vo.count ?? 0} clips${vo.skipped ? `, ${vo.skipped} skipped` : ''}`}`);
  }
  return 0;
}

async function cmdBench(positionals, flags) {
  const resolved = requireTargetFile(positionals, 'codepop bench <storyboard>');
  if (!resolved) return 1;
  const browserGpu = flags['browser-gpu'] === undefined ? 'auto' : String(flags['browser-gpu']);
  if (!BROWSER_GPU_MODES.includes(browserGpu)) {
    return fail(`Invalid --browser-gpu "${browserGpu}". Expected: ${BROWSER_GPU_MODES.join(', ')}`);
  }
  const engine = flags.engine === undefined ? 'auto' : String(flags.engine);
  if (!RENDER_ENGINES.includes(engine)) {
    return fail(`Invalid --engine "${engine}". Expected: ${RENDER_ENGINES.join(', ')}`);
  }
  const frames = flags.frames === undefined ? 24 : parsePositiveInt(flags.frames, 'frames');
  const jpegQuality = flags['jpeg-quality'] === undefined ? 90 : parsePositiveInt(flags['jpeg-quality'], 'jpeg-quality');
  const concurrencies = parseConcurrencyList(flags.concurrency, [1, 2, 4, 6]);

  console.log(`${c.bold}${c.magenta}CodePop Bench${c.reset}  ${resolved}`);
  const result = await benchCapture({
    storyboardPath: resolved, frames, concurrencies, browserGpu, jpegQuality,
    onProgress: (row) => console.log(`  [workers ${row.concurrency}] ${row.median.toFixed(1)} ms/frame`),
  });
  console.log(`  Plan: ${result.width}x${result.height} @ ${result.fps}fps | capture ${result.captureWidth}x${result.captureHeight} | ${result.frames} sampled frames\n`);
  console.log(`  ${'workers'.padEnd(8)}${'median'.padStart(10)}${'p95'.padStart(10)}${'fps'.padStart(8)}`);
  for (const row of result.results) {
    console.log(`  ${String(row.concurrency).padEnd(8)}${`${row.median.toFixed(1)} ms`.padStart(10)}${`${row.p95.toFixed(1)} ms`.padStart(10)}${row.framesPerSecond.toFixed(1).padStart(8)}`);
  }
  const best = result.results.reduce((a, b) => (a.framesPerSecond >= b.framesPerSecond ? a : b), result.results[0]);
  if (best) console.log(`\n  ${c.green}Best:${c.reset} ${best.concurrency} worker${best.concurrency > 1 ? 's' : ''} (${best.median.toFixed(1)} ms/frame, ${best.framesPerSecond.toFixed(1)} fps total)`);
  return 0;
}

const COMMANDS = {
  validate: cmdValidate, init: cmdInit, 'from-repo': cmdFromRepo,
  'install-skill': cmdInstallSkill, doctor: cmdDoctor, preview: cmdPreview, render: cmdRender, bench: cmdBench,
};

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const command = positionals[0];
  if ((flags.version && !command) || command === 'version') {
    console.log(VERSION);
    return 0;
  }
  if (flags.help || !command || command === 'help') {
    printHelp();
    return 0;
  }
  const handler = COMMANDS[command];
  return handler ? handler(positionals.slice(1), flags) : fail(`Unknown command "${command}".\nRun "codepop --help" for usage.`);
}

try {
  process.exitCode = (await main()) ?? 0;
} catch (err) {
  console.error(`${c.red}✗ Error:${c.reset} ${err?.message || err}`);
  process.exitCode = 1;
}
