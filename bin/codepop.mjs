#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  DEFAULT_STYLE_BY_THEME,
  VALID_BGMS,
  VALID_STYLES,
  VALID_TEMPLATES,
  VALID_THEMES,
  loadStoryboardFile,
  validateStoryboard,
} from '../src/schema.mjs';
import { renderVideo } from '../src/renderer.mjs';
import { startStudio } from '../src/studio.mjs';
import { findBrowserExecutable } from '../src/browser.mjs';
import { checkAudioTools } from '../src/audio/voiceover.mjs';
import { generateStoryboardFromRepo } from '../src/from-repo.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_PATH = path.resolve(__dirname, '../package.json');
const BUNDLED_SKILL_DIR = path.resolve(__dirname, '../skills/codepop');

const VALID_ASPECTS = Object.freeze(['9:16', '16:9', '1:1']);
const VALID_LANGS = Object.freeze(['en', 'zh', 'auto']);

const useColor = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const c = {
  reset: useColor ? '\x1b[0m' : '',
  bold: useColor ? '\x1b[1m' : '',
  dim: useColor ? '\x1b[2m' : '',
  cyan: useColor ? '\x1b[36m' : '',
  green: useColor ? '\x1b[32m' : '',
  yellow: useColor ? '\x1b[33m' : '',
  red: useColor ? '\x1b[31m' : '',
  magenta: useColor ? '\x1b[35m' : '',
};

function readPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function printHelp() {
  const version = readPackageVersion();
  console.log(`${c.bold}${c.magenta}CodePop${c.reset} ${c.dim}v${version}${c.reset} — Zero-dependency kinetic motion-graphics video engine

${c.bold}USAGE${c.reset}
  codepop <command> [options]

${c.bold}COMMANDS${c.reset}
  ${c.cyan}preview${c.reset} <storyboard> [options]     Launch live browser Studio with hot reload & JSON editor
    --port <number>                    HTTP port (default: 4321)
    --audio                            Pre-synthesize audio track for playback

  ${c.cyan}render${c.reset} <storyboard> [options]      Render deterministic MP4, compact GIF, SRT, or PNG stills
    --out <path>                       Output .mp4 path (or directory for --stills)
    --aspect <9:16|16:9|1:1>           Override aspect ratio
    --fps <30|60>                      Override frame rate
    --theme <name>                     ${VALID_THEMES.join(' | ')}
    --style <name>                     ${VALID_STYLES.join(' | ')}
    --bgm <style>                      ${VALID_BGMS.join(' | ')}
    --no-vo                            Disable edge-tts voiceover synthesis
    --concurrency <number>             Parallel headless pages (default: 4)
    --srt <path.srt>                   Export frame-accurate .srt subtitles
    --gif <path.gif>                   Also export a compact highlight-reel preview GIF
    --gif-fps <number>                 GIF frame rate (default: 10)
    --gif-width <number>               GIF width in px (default: 360 portrait / 540 landscape)
    --gif-full                         Export full video length as GIF instead of highlight reel
    --stills <t1,t2,...>               Export PNG keyframes at exact seconds (e.g. 1,5,10)

  ${c.cyan}from-repo${c.reset} [dir] [options]          Inspect any repository & generate a lively storyboard
    --out <storyboard.json>            Destination storyboard JSON path
    --aspect <9:16|16:9|1:1>           Target aspect ratio (default: 9:16)
    --theme <name>                     Visual theme override
    --style <name>                     Visual style preset override
    --template <name>                  ${VALID_TEMPLATES.join(' | ')} (default: auto)
    --bgm <style>                      Procedural BGM style override
    --lang <en|zh|auto>                Narration/caption language (default: auto)
    --render <out.mp4>                 Immediately render MP4 after generating storyboard
    --force                            Overwrite existing storyboard file

  ${c.cyan}validate${c.reset} <storyboard>              Validate storyboard JSON/MJS and show timeline summary

  ${c.cyan}init${c.reset} [target.json] [options]       Scaffold a lively starter storyboard
    --theme <name>                     Starter theme (default: candy-pop)
    --style <name>                     Starter style preset (default: derived from theme)
    --aspect <9:16|16:9|1:1>           Starter aspect ratio (default: 9:16)
    --force                            Overwrite target file if it already exists

  ${c.cyan}install-skill${c.reset} [options]            Install bundled CodePop Agent Skill into local AI tools
    --target <dir>                     Explicit target directory (comma-separated for multiple)
    --dry-run                          Preview install paths without modifying disk
    --force                            Overwrite existing installed skill files

  ${c.cyan}doctor${c.reset} [--strict]                  Check Node.js, Chrome/Edge, ffmpeg, and edge-tts

${c.bold}GLOBAL OPTIONS${c.reset}
  -h, --help                         Show this help message
  -v, --version                      Print version number

${c.bold}EXAMPLES${c.reset}
  codepop doctor
  codepop from-repo . --aspect 9:16 --lang auto --out promo.json
  codepop from-repo ./my-app --aspect 16:9 --theme sunset-arcade --render output/my-app.mp4
  codepop install-skill --dry-run
  codepop preview examples/agent-continue-douyin.json --port 4321 --audio
  codepop render examples/codepop-showcase.json --out output/demo.mp4 --srt output/demo.srt --gif output/demo.gif
  codepop render examples/code-explainer-3b1b.json --stills 1,6,12,18 --out output/stills
`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  const booleanFlags = new Set([
    'help',
    'version',
    'audio',
    'no-vo',
    'force',
    'strict',
    'gif-full',
    'dry-run',
  ]);

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const value = token.slice(eqIdx + 1);
        flags[key] = value;
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (booleanFlags.has(key) || next === undefined || next.startsWith('-')) {
          flags[key] = true;
        } else {
          flags[key] = next;
          i += 1;
        }
      }
    } else if (token === '-h') {
      flags.help = true;
    } else if (token === '-v') {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }

  return { positionals, flags };
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return 'n/a';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSeconds(sec) {
  if (!Number.isFinite(sec)) return '0.00s';
  return `${sec.toFixed(2)}s`;
}

function parsePositiveInt(raw, flagName) {
  const num = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`Invalid value for --${flagName}: "${raw}" (expected positive integer)`);
  }
  return num;
}

function parseStillsList(raw) {
  const parts = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new Error('Invalid --stills value: provide comma-separated timestamps in seconds (e.g. --stills 1,5,10)');
  }
  return parts.map((p) => {
    const n = Number(p);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(`Invalid timestamp "${p}" in --stills (expected non-negative number)`);
    }
    return n;
  });
}

function expandHome(inputPath) {
  if (!inputPath) return inputPath;
  if (inputPath === '~') return os.homedir();
  if (inputPath.startsWith('~/') || inputPath.startsWith('~\\')) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

async function readRawStoryboard(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Storyboard file not found: ${resolved}`);
  }
  const ext = path.extname(resolved).toLowerCase();
  if (ext === '.mjs' || ext === '.js') {
    const mod = await import(`${pathToFileURL(resolved).href}?t=${Date.now()}`);
    return mod.default ?? mod.storyboard ?? mod;
  }
  let text = fs.readFileSync(resolved, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`Invalid JSON in ${resolved}: ${err.message}`);
  }
}

function getFlagString(flags, name) {
  const val = flags[name];
  if (val === undefined) return undefined;
  return typeof val === 'string' ? val : String(val);
}

function validateChoice(value, validValues, flagName, verb = 'Invalid') {
  if (value === undefined || validValues.includes(value)) return true;
  console.error(`${c.red}Error:${c.reset} ${verb} --${flagName} "${value}". Expected: ${validValues.join(', ')}`);
  return false;
}

function createStarterStoryboard({ theme = 'candy-pop', style, aspect = '9:16' }) {
  const bgm =
    theme === 'cyber-neon'
      ? 'cyber-120'
      : theme === 'chalk-3b1b'
        ? 'lofi-88'
        : theme === 'sunset-arcade'
          ? 'arcade-136'
          : 'pop-128';
  const resolvedStyle = style || DEFAULT_STYLE_BY_THEME[theme] || 'kinetic-neon';

  return {
    meta: {
      title: 'My Awesome Project Promo',
      aspect,
      fps: 30,
      theme,
      style: resolvedStyle,
      bgm,
      voice: 'en-US-AndrewNeural',
      voiceRate: '+10%',
      showCaptions: true,
      showWaveform: true,
      showProgress: true,
      brand: 'codepop',
    },
    scenes: [
      {
        id: 'hook',
        type: 'hook-burst',
        duration: 3.5,
        transition: 'none',
        sfx: ['drop', 'pop'],
        voiceover: 'Turn your code repository into a punchy motion-graphics video in seconds.',
        caption: 'Turn your repo into a punchy motion video in seconds!',
        props: {
          badge: 'NEW RELEASE',
          headline: 'SHIP VIDEOS LIKE CODE',
          subheadline: 'Zero dependencies. Pure kinetic motion.',
          stickers: ['⚡', '🎬', '🚀'],
        },
      },
      {
        id: 'install',
        type: 'terminal-pop',
        duration: 4.0,
        transition: 'pop-zoom',
        sfx: ['click', { time: 2.2, type: 'sparkle', gain: 0.85 }],
        voiceover: 'Just run one command and watch your storyboard spring to life.',
        caption: 'One command and your storyboard springs to life',
        props: {
          badge: 'ONE COMMAND',
          title: 'RENDER IN SECONDS',
          windowTitle: 'codepop — zsh',
          command: 'codepop render storyboard.json --out promo.mp4',
          lines: [
            { text: '✔ Loaded 4 kinetic scenes (15.5s @ 30fps)', type: 'success' },
            { text: '⚡ Synthesized copyright-free BGM + SFX + beatEnergy', type: 'warn' },
            { text: '✔ Rendered deterministic frames via headless CDP', type: 'success' },
          ],
          success: 'READY TO PUBLISH!',
          confetti: true,
        },
      },
      {
        id: 'features',
        type: 'bento-cards',
        duration: 4.5,
        transition: 'wipe-slide',
        sfx: ['boing', 'ding'],
        voiceover: 'Spring physics, procedural beats, karaoke captions, and live studio hot reload.',
        caption: 'Spring physics, beats, captions & live Studio hot reload',
        props: {
          badge: 'BUILT FOR SPEED',
          title: 'EVERYTHING YOU NEED',
          cards: [
            { title: '12 Kinetic Scenes', desc: 'Springs, SVG flows, code diffs & roadmaps', tag: 'MOTION', icon: '✨' },
            { title: 'Zero Dependencies', desc: 'Pure Node.js ESM + native Chrome/Edge CDP', tag: 'FAST', icon: '⚡' },
            { title: 'Beat-Synced Audio', desc: '5 procedural BGMs, 9 SFX & voiceover auto-timing', tag: 'AUDIO', icon: '🎵' },
          ],
        },
      },
      {
        id: 'outro',
        type: 'cta-finale',
        duration: 3.5,
        transition: 'flash-drop',
        sfx: ['sparkle', 'ding'],
        voiceover: 'Edit this JSON file and run codepop preview to see it live.',
        caption: 'Edit storyboard.json & run codepop preview!',
        props: {
          badge: 'MIT OPEN SOURCE',
          logo: 'video',
          title: 'Built with CodePop',
          subtitle: 'Edit scenes in JSON. Preview live. Render crisp MP4.',
          command: 'codepop preview storyboard.json --audio',
          badges: ['MIT License', 'Zero Deps', '9:16 + 16:9'],
          repo: 'github.com/waitaoxiao985/codepop',
          cta: 'Star & Build Your Own Video',
        },
      },
    ],
  };
}

async function cmdValidate(positionals) {
  const target = positionals[0];
  if (!target) {
    console.error(`${c.red}Error:${c.reset} Missing storyboard path.\nUsage: codepop validate <storyboard>`);
    return 1;
  }

  let raw;
  try {
    raw = await readRawStoryboard(target);
  } catch (err) {
    console.error(`${c.red}✗ Failed to load storyboard:${c.reset} ${err.message}`);
    return 1;
  }

  const validation = validateStoryboard(raw);
  if (!validation || !validation.valid) {
    const errors = validation?.errors || ['Unknown schema validation error'];
    console.error(`${c.red}✗ Storyboard is invalid:${c.reset} ${path.resolve(target)}`);
    for (const msg of errors) {
      console.error(`  ${c.red}-${c.reset} ${msg}`);
    }
    return 1;
  }

  const loaded = await loadStoryboardFile(path.resolve(target));
  const plan = loaded?.plan ?? loaded;
  const meta = plan.meta || {};
  const scenes = plan.scenes || [];

  console.log(`${c.green}✔ Storyboard valid:${c.reset} ${path.resolve(target)}`);
  console.log(
    `  ${c.bold}Title:${c.reset} ${meta.title || '(untitled)'}  ` +
      `${c.dim}|${c.reset} ${c.bold}Aspect:${c.reset} ${meta.aspect} (${meta.width}x${meta.height})  ` +
      `${c.dim}|${c.reset} ${c.bold}FPS:${c.reset} ${meta.fps}  ` +
      `${c.dim}|${c.reset} ${c.bold}Theme:${c.reset} ${meta.theme}  ` +
      `${c.dim}|${c.reset} ${c.bold}Style:${c.reset} ${meta.style}  ` +
      `${c.dim}|${c.reset} ${c.bold}BGM:${c.reset} ${meta.bgm}`
  );
  console.log(
    `  ${c.bold}Scenes:${c.reset} ${scenes.length}  ` +
      `${c.dim}|${c.reset} ${c.bold}Duration:${c.reset} ${formatSeconds(plan.totalDuration)}`
  );
  console.log('');
  scenes.forEach((scene, idx) => {
    const startStr = Number.isFinite(scene.start) ? `${scene.start.toFixed(2)}s` : '-';
    const endStr = Number.isFinite(scene.end) ? `${scene.end.toFixed(2)}s` : '-';
    const durStr = Number.isFinite(scene.duration) ? `${scene.duration.toFixed(2)}s` : '-';
    const voTag = scene.voiceover ? `${c.cyan}VO${c.reset}` : `${c.dim}--${c.reset}`;
    console.log(
      `  ${String(idx + 1).padStart(2, ' ')}. ${c.bold}${String(scene.id).padEnd(18, ' ')}${c.reset} ` +
        `${c.magenta}${String(scene.type).padEnd(15, ' ')}${c.reset} ` +
        `${startStr.padStart(6, ' ')} -> ${endStr.padStart(6, ' ')} (${durStr})  [${voTag}]`
    );
  });
  return 0;
}

async function cmdInit(positionals, flags) {
  const target = positionals[0] || 'storyboard.json';
  const resolved = path.resolve(target);
  const theme = getFlagString(flags, 'theme') ?? 'candy-pop';
  const style = getFlagString(flags, 'style');
  const aspect = getFlagString(flags, 'aspect') ?? '9:16';

  if (!validateChoice(theme, VALID_THEMES, 'theme', 'Unknown')) return 1;
  if (!validateChoice(style, VALID_STYLES, 'style', 'Unknown')) return 1;
  if (!validateChoice(aspect, VALID_ASPECTS, 'aspect', 'Unknown')) return 1;

  if (fs.existsSync(resolved) && !flags.force) {
    console.error(`${c.red}Error:${c.reset} File already exists: ${resolved}\nPass --force to overwrite.`);
    return 1;
  }

  const storyboard = createStarterStoryboard({ theme, style, aspect });
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(storyboard, null, 2)}\n`, 'utf8');

  console.log(`${c.green}✔ Created starter storyboard:${c.reset} ${resolved}`);
  console.log(
    `  Theme: ${c.cyan}${theme}${c.reset} | Style: ${c.cyan}${storyboard.meta.style}${c.reset} | Aspect: ${c.cyan}${aspect}${c.reset} | Scenes: ${storyboard.scenes.length}`
  );
  console.log(`\n${c.bold}Next steps:${c.reset}`);
  console.log(`  codepop validate "${target}"`);
  console.log(`  codepop preview "${target}" --audio`);
  console.log(`  codepop render "${target}" --out output/promo.mp4`);
  return 0;
}

async function cmdFromRepo(positionals, flags) {
  const repoDir = path.resolve(positionals[0] || '.');
  if (!fs.existsSync(repoDir) || !fs.statSync(repoDir).isDirectory()) {
    console.error(`${c.red}Error:${c.reset} Repository directory not found: ${repoDir}`);
    return 1;
  }

  const aspect = getFlagString(flags, 'aspect') ?? '9:16';
  const theme = getFlagString(flags, 'theme');
  const style = getFlagString(flags, 'style');
  const template = getFlagString(flags, 'template') ?? 'auto';
  const bgm = getFlagString(flags, 'bgm');
  const lang = getFlagString(flags, 'lang') ?? 'auto';

  if (!validateChoice(aspect, VALID_ASPECTS, 'aspect')) return 1;
  if (!validateChoice(theme, VALID_THEMES, 'theme')) return 1;
  if (!validateChoice(style, VALID_STYLES, 'style')) return 1;
  if (!validateChoice(template, VALID_TEMPLATES, 'template')) return 1;
  if (!validateChoice(bgm, VALID_BGMS, 'bgm')) return 1;
  if (!validateChoice(lang, VALID_LANGS, 'lang')) return 1;

  const opts = { aspect, lang, template };
  if (theme !== undefined) opts.theme = theme;
  if (style !== undefined) opts.style = style;
  if (bgm !== undefined) opts.bgm = bgm;

  const generated = await generateStoryboardFromRepo(repoDir, opts);
  const storyboard = generated?.storyboard ?? generated;

  const validation = validateStoryboard(storyboard);
  if (!validation || !validation.valid) {
    console.error(`${c.red}✗ Generated storyboard failed validation:${c.reset}`);
    for (const msg of validation?.errors || ['Unknown validation error']) {
      console.error(`  - ${msg}`);
    }
    return 1;
  }

  const safeSlug = path.basename(repoDir).replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase() || 'repo';
  const outPath =
    typeof flags.out === 'string'
      ? path.resolve(flags.out)
      : path.resolve(`${safeSlug}-storyboard.json`);

  if (fs.existsSync(outPath) && !flags.force) {
    console.error(`${c.red}Error:${c.reset} Storyboard already exists: ${outPath}\nPass --force to overwrite.`);
    return 1;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(storyboard, null, 2)}\n`, 'utf8');

  const meta = storyboard.meta || {};
  const scenes = storyboard.scenes || [];
  const totalSec = scenes.reduce((acc, s) => acc + (Number(s.duration) || 3.5), 0);

  console.log(`${c.green}✔ Generated storyboard from repo:${c.reset} ${repoDir}`);
  console.log(`  ${c.bold}Output:${c.reset}  ${outPath}`);
  console.log(
    `  ${c.bold}Specs:${c.reset}   ${meta.title || safeSlug} | ${meta.aspect} | ` +
      `theme=${meta.theme} | style=${meta.style || 'auto'} | bgm=${meta.bgm} | ${scenes.length} scenes (~${totalSec.toFixed(1)}s)`
  );

  if (flags.render) {
    console.log('');
    const renderOut =
      typeof flags.render === 'string'
        ? flags.render
        : path.join('output', `${safeSlug}-${aspect.replace(':', 'x')}.mp4`);
    const renderFlags = {
      ...flags,
      out: renderOut,
    };
    delete renderFlags.render;
    return cmdRender([outPath], renderFlags);
  }

  console.log(`\n${c.bold}Next steps:${c.reset}`);
  console.log(`  codepop preview "${outPath}" --audio`);
  console.log(`  codepop render "${outPath}" --out output/${safeSlug}.mp4`);
  return 0;
}

function detectSkillTargets(explicitTarget) {
  if (typeof explicitTarget === 'string' && explicitTarget.trim() !== '') {
    return explicitTarget
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const expanded = path.resolve(expandHome(item));
        const base = path.basename(expanded).toLowerCase();
        return base === 'skills' ? path.join(expanded, 'codepop') : expanded;
      });
  }

  const home = os.homedir();
  const knownAgents = [
    { name: 'Universal (.agents)', parent: path.join(home, '.agents'), dest: path.join(home, '.agents', 'skills', 'codepop') },
    { name: 'Claude Code', parent: path.join(home, '.claude'), dest: path.join(home, '.claude', 'skills', 'codepop') },
    { name: 'Codex', parent: path.join(home, '.codex'), dest: path.join(home, '.codex', 'skills', 'codepop') },
    { name: 'Cursor', parent: path.join(home, '.cursor'), dest: path.join(home, '.cursor', 'skills', 'codepop') },
    { name: 'Antigravity', parent: path.join(home, '.gemini', 'antigravity'), dest: path.join(home, '.gemini', 'antigravity', 'skills', 'codepop') },
  ];

  const detected = knownAgents.filter((agent) => fs.existsSync(agent.parent)).map((agent) => agent.dest);
  if (detected.length > 0) {
    return detected;
  }
  return [path.join(home, '.agents', 'skills', 'codepop')];
}

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function cmdInstallSkill(flags) {
  const skillFile = path.join(BUNDLED_SKILL_DIR, 'SKILL.md');
  if (!fs.existsSync(skillFile)) {
    console.error(`${c.red}Error:${c.reset} Bundled skill not found at ${skillFile}`);
    return 1;
  }

  const dryRun = Boolean(flags['dry-run']);
  const force = Boolean(flags.force);
  const targets = detectSkillTargets(typeof flags.target === 'string' ? flags.target : '');

  console.log(`${c.bold}${c.magenta}CodePop Skill Installer${c.reset}${dryRun ? ` ${c.yellow}(dry-run)${c.reset}` : ''}`);
  console.log(`  ${c.dim}Source:${c.reset} ${BUNDLED_SKILL_DIR}\n`);

  let installedCount = 0;
  let skippedCount = 0;

  for (const destDir of targets) {
    const destSkill = path.join(destDir, 'SKILL.md');
    const exists = fs.existsSync(destSkill);

    if (exists && !force) {
      skippedCount += 1;
      console.log(`  ${c.yellow}[SKIP]${c.reset}      ${destDir} ${c.dim}(already exists — pass --force to overwrite)${c.reset}`);
      continue;
    }

    if (dryRun) {
      installedCount += 1;
      console.log(`  ${c.cyan}[DRY-RUN]${c.reset}   Would copy skill -> ${destDir}`);
      continue;
    }

    copyDirRecursive(BUNDLED_SKILL_DIR, destDir);
    installedCount += 1;
    console.log(`  ${c.green}[INSTALLED]${c.reset} ${destDir}`);
  }

  console.log('');
  if (dryRun) {
    console.log(`${c.cyan}Dry-run complete:${c.reset} ${installedCount} target(s) planned, ${skippedCount} skipped. No files were modified.`);
  } else {
    console.log(`${c.green}✔ Done:${c.reset} ${installedCount} installed, ${skippedCount} skipped.`);
  }
  return 0;
}

async function cmdDoctor(flags) {
  const nodeVersion = process.version;
  const nodeMajor = Number.parseInt(nodeVersion.replace(/^v/, '').split('.')[0], 10);
  const hasWebSocket = typeof globalThis.WebSocket === 'function';

  let browserPath = null;
  try {
    browserPath = findBrowserExecutable();
  } catch {
    browserPath = null;
  }

  let audioTools = { ffmpeg: null, edgeTts: null };
  try {
    const res = await checkAudioTools();
    if (res && typeof res === 'object') {
      audioTools = res;
    }
  } catch {
    audioTools = { ffmpeg: null, edgeTts: null };
  }

  const ok = `${c.green}[OK]${c.reset}`;
  const warn = `${c.yellow}[OPTIONAL]${c.reset}`;
  const miss = `${c.red}[MISSING]${c.reset}`;

  console.log(`${c.bold}${c.magenta}CodePop Doctor${c.reset} ${c.dim}(v${readPackageVersion()})${c.reset}\n`);

  const nodeOk = nodeMajor >= 20 && hasWebSocket;
  const nodeLabel = nodeOk ? ok : nodeMajor >= 20 ? warn : miss;
  console.log(
    `  ${nodeLabel} Node.js       ${nodeVersion} ` +
      `${hasWebSocket ? '(native WebSocket ready)' : '(upgrade to Node 22+ for native WebSocket CDP)'}`
  );

  console.log(
    `  ${browserPath ? ok : miss} Browser CDP   ` +
      `${browserPath || 'Chrome/Edge not found — install Chrome/Edge or set CODEPOP_BROWSER'}`
  );

  console.log(
    `  ${audioTools.ffmpeg ? ok : miss} ffmpeg        ` +
      `${audioTools.ffmpeg || 'Not found on PATH — required for MP4/GIF rendering & voiceover trimming'}`
  );

  console.log(
    `  ${audioTools.edgeTts ? ok : warn} edge-tts      ` +
      `${audioTools.edgeTts || 'Not found on PATH — optional (install via "pip install edge-tts" for AI voiceover)'}`
  );

  const coreReady = nodeOk && Boolean(browserPath) && Boolean(audioTools.ffmpeg);
  console.log('');
  if (coreReady) {
    console.log(`${c.green}✔ Ready to preview and render videos!${c.reset}`);
  } else {
    console.log(`${c.yellow}! Some required rendering tools are missing (see items marked [MISSING] above).${c.reset}`);
  }

  if (flags.strict && !coreReady) {
    return 1;
  }
  return 0;
}

async function cmdPreview(positionals, flags) {
  const target = positionals[0];
  if (!target) {
    console.error(`${c.red}Error:${c.reset} Missing storyboard path.\nUsage: codepop preview <storyboard> [--port 4321] [--audio]`);
    return 1;
  }

  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) {
    console.error(`${c.red}Error:${c.reset} Storyboard file not found: ${resolved}`);
    return 1;
  }

  const port = flags.port !== undefined ? parsePositiveInt(flags.port, 'port') : 4321;
  const enableAudio = Boolean(flags.audio);

  const studio = await startStudio({
    storyboardPath: resolved,
    port,
    enableAudio,
  });

  const url = studio?.url || `http://127.0.0.1:${studio?.port || port}`;
  console.log(`${c.bold}${c.magenta}CodePop Studio${c.reset} running at ${c.cyan}${c.bold}${url}${c.reset}`);
  console.log(`  ${c.dim}Storyboard:${c.reset} ${resolved}`);
  console.log(`  ${c.dim}Audio:${c.reset}      ${enableAudio ? 'enabled' : 'on-demand / muted by default'}`);
  console.log(`  ${c.dim}Live watch:${c.reset} save the storyboard file (or edit in Studio) to hot-reload`);
  console.log(`\nPress Ctrl+C to stop Studio.`);

  await new Promise((resolve) => {
    const shutdown = async () => {
      console.log(`\n${c.dim}Shutting down CodePop Studio...${c.reset}`);
      try {
        if (typeof studio?.close === 'function') {
          await studio.close();
        }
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
  const target = positionals[0];
  if (!target) {
    console.error(`${c.red}Error:${c.reset} Missing storyboard path.\nUsage: codepop render <storyboard> [options]`);
    return 1;
  }

  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) {
    console.error(`${c.red}Error:${c.reset} Storyboard file not found: ${resolved}`);
    return 1;
  }

  const aspect = getFlagString(flags, 'aspect');
  if (!validateChoice(aspect, VALID_ASPECTS, 'aspect')) return 1;

  const theme = getFlagString(flags, 'theme');
  if (!validateChoice(theme, VALID_THEMES, 'theme')) return 1;

  const style = getFlagString(flags, 'style');
  if (!validateChoice(style, VALID_STYLES, 'style')) return 1;

  const bgm = getFlagString(flags, 'bgm');
  if (!validateChoice(bgm, VALID_BGMS, 'bgm')) return 1;

  const fps = flags.fps !== undefined ? parsePositiveInt(flags.fps, 'fps') : undefined;
  const concurrency = flags.concurrency !== undefined ? parsePositiveInt(flags.concurrency, 'concurrency') : 4;
  const enableVo = !Boolean(flags['no-vo']);
  const stills = flags.stills !== undefined ? parseStillsList(flags.stills) : [];
  const gifPath = typeof flags.gif === 'string' ? path.resolve(flags.gif) : null;
  const gifFps = flags['gif-fps'] !== undefined ? parsePositiveInt(flags['gif-fps'], 'gif-fps') : undefined;
  const gifWidth = flags['gif-width'] !== undefined ? parsePositiveInt(flags['gif-width'], 'gif-width') : undefined;
  const gifFull = Boolean(flags['gif-full']);
  const srtPath = typeof flags.srt === 'string' ? path.resolve(flags.srt) : null;

  const baseName = path.basename(resolved, path.extname(resolved));
  const outPath =
    typeof flags.out === 'string'
      ? path.resolve(flags.out)
      : stills.length > 0
        ? path.resolve('output', `${baseName}-stills`)
        : path.resolve('output', `${baseName}.mp4`);

  console.log(`${c.bold}${c.magenta}CodePop Render${c.reset}`);
  console.log(`  ${c.dim}Input:${c.reset}       ${resolved}`);
  console.log(`  ${c.dim}Output:${c.reset}      ${outPath}`);
  if (gifPath) {
    console.log(
      `  ${c.dim}GIF:${c.reset}         ${gifPath} (${gifFull ? 'full' : 'highlight'}${gifFps ? `, ${gifFps}fps` : ''}${gifWidth ? `, ${gifWidth}px` : ''})`
    );
  }
  if (srtPath) console.log(`  ${c.dim}Subtitles:${c.reset}   ${srtPath}`);
  if (stills.length > 0) console.log(`  ${c.dim}Stills:${c.reset}      ${stills.map((s) => `${s}s`).join(', ')}`);
  console.log(
    `  ${c.dim}Options:${c.reset}     ` +
      `aspect=${aspect || 'storyboard'} fps=${fps || 'storyboard'} theme=${theme || 'storyboard'} ` +
      `style=${style || 'storyboard'} bgm=${bgm || 'storyboard'} vo=${enableVo ? 'on' : 'off'} concurrency=${concurrency}`
  );
  console.log('');

  const startMs = Date.now();
  let lastLoggedBucket = -1;
  let wroteInlineProgress = false;

  const onProgress = (arg1, arg2, arg3) => {
    let phase = 'render';
    let current = 0;
    let total = 0;
    let message = '';

    if (arg1 && typeof arg1 === 'object') {
      phase = arg1.phase || arg1.stage || 'render';
      current = arg1.frame ?? arg1.current ?? arg1.completed ?? 0;
      total = arg1.totalFrames ?? arg1.total ?? 0;
      message = arg1.message || '';
    } else if (typeof arg1 === 'number' && typeof arg2 === 'number') {
      current = arg1;
      total = arg2;
      phase = typeof arg3 === 'string' ? arg3 : 'render';
    } else if (typeof arg1 === 'string') {
      message = arg1;
    }

    if (total > 0) {
      const pct = Math.min(100, Math.round((current / total) * 100));
      const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
      const line = `  [${phase}] ${current}/${total} (${pct}%)  ${elapsedSec}s${message ? `  ${message}` : ''}`;
      if (process.stdout.isTTY) {
        process.stdout.write(`\r${line}   `);
        wroteInlineProgress = true;
      } else {
        const bucket = Math.floor(pct / 10);
        if (bucket > lastLoggedBucket || current === total) {
          lastLoggedBucket = bucket;
          console.log(line);
        }
      }
    } else if (message) {
      if (wroteInlineProgress) {
        process.stdout.write('\n');
        wroteInlineProgress = false;
      }
      console.log(`  ${c.dim}[${phase}]${c.reset} ${message}`);
    }
  };

  const options = {
    storyboardPath: resolved,
    outPath,
    enableVo,
    concurrency,
    gifPath,
    gifFull,
    srtPath,
    stills,
    onProgress,
  };
  if (aspect !== undefined) options.aspect = aspect;
  if (fps !== undefined) options.fps = fps;
  if (theme !== undefined) options.theme = theme;
  if (style !== undefined) options.style = style;
  if (bgm !== undefined) options.bgm = bgm;
  if (gifFps !== undefined) options.gifFps = gifFps;
  if (gifWidth !== undefined) options.gifWidth = gifWidth;

  const result = await renderVideo(options);
  if (wroteInlineProgress) {
    process.stdout.write('\n');
  }

  const elapsedSec = (Date.now() - startMs) / 1000;
  console.log('');
  console.log(`${c.green}✔ Render complete${c.reset} in ${formatSeconds(elapsedSec)}`);

  if (stills.length > 0) {
    console.log(`  ${c.bold}Stills dir:${c.reset}  ${result?.outPath || outPath}`);
    if (Array.isArray(result?.stills) && result.stills.length > 0) {
      for (const s of result.stills) {
        console.log(`    - ${typeof s === 'string' ? s : s.path || JSON.stringify(s)}`);
      }
    }
  } else {
    const finalOut = result?.outPath || outPath;
    let sizeBytes = result?.sizeBytes;
    if (!Number.isFinite(sizeBytes) && fs.existsSync(finalOut)) {
      try {
        sizeBytes = fs.statSync(finalOut).size;
      } catch {
        sizeBytes = undefined;
      }
    }
    console.log(`  ${c.bold}Video:${c.reset}       ${finalOut} (${formatBytes(sizeBytes)})`);
    if (result?.width && result?.height) {
      console.log(
        `  ${c.bold}Specs:${c.reset}       ${result.width}x${result.height} @ ${result.fps || fps || 60}fps | ` +
          `${formatSeconds(result.duration)} (${result.frames ?? '?'} frames)`
      );
    }
    if (result?.gifPath) {
      let gifSize;
      try {
        gifSize = fs.statSync(result.gifPath).size;
      } catch {
        gifSize = undefined;
      }
      console.log(`  ${c.bold}GIF:${c.reset}         ${result.gifPath} (${formatBytes(gifSize)})`);
    }
  }

  if (result?.srtPath) {
    let srtSize;
    try {
      srtSize = fs.statSync(result.srtPath).size;
    } catch {
      srtSize = undefined;
    }
    console.log(`  ${c.bold}Subtitles:${c.reset}   ${result.srtPath} (${formatBytes(srtSize)})`);
  }

  if (result?.voSummary) {
    const vo = result.voSummary;
    const summaryText =
      typeof vo === 'string'
        ? vo
        : `${vo.generated ?? vo.count ?? 0} clips${vo.skipped ? `, ${vo.skipped} skipped` : ''}${vo.reason ? ` (${vo.reason})` : ''}`;
    console.log(`  ${c.bold}Voiceover:${c.reset}   ${summaryText}`);
  }

  return 0;
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const command = positionals[0];

  if (flags.version && !command) {
    console.log(readPackageVersion());
    return 0;
  }

  if (flags.help || !command || command === 'help') {
    printHelp();
    return 0;
  }

  if (command === 'version') {
    console.log(readPackageVersion());
    return 0;
  }

  const subArgs = positionals.slice(1);

  switch (command) {
    case 'validate':
      return cmdValidate(subArgs);
    case 'init':
      return cmdInit(subArgs, flags);
    case 'from-repo':
      return cmdFromRepo(subArgs, flags);
    case 'install-skill':
      return cmdInstallSkill(flags);
    case 'doctor':
      return cmdDoctor(flags);
    case 'preview':
      return cmdPreview(subArgs, flags);
    case 'render':
      return cmdRender(subArgs, flags);
    default:
      console.error(`${c.red}Error:${c.reset} Unknown command "${command}".\nRun "codepop --help" for usage.`);
      return 1;
  }
}

main()
  .then((code) => {
    process.exitCode = code ?? 0;
  })
  .catch((err) => {
    console.error(`${c.red}✗ Error:${c.reset} ${err?.message || err}`);
    process.exitCode = 1;
  });
