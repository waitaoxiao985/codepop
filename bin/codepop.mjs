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
import { BROWSER_GPU_MODES, findBrowserExecutable, registerShutdownHooks } from '../src/browser.mjs';
import { QUALITY_PRESETS, RENDER_ENGINES } from '../src/renderer.mjs';
import { benchCapture, parseConcurrencyList } from '../src/bench.mjs';
import { checkAudioTools } from '../src/audio/voiceover.mjs';
import { auditVideo, runSubtitleLint } from '../src/audit.mjs';
import { checkSeamGate } from '../src/seam-gate.mjs';
import { generateStoryboardFromRepo } from '../src/from-repo.mjs';
import { renderV2Styleframes, renderV2Sheet, renderV2Video, startV2Preview } from '../src/v2/render.mjs';
import { loadFilmModule } from '../src/v2/film-loader.mjs';
import { checkFilm, formatCheckReport } from '../src/v2/check.mjs';
import { beginJson, setResult, envelope } from '../src/v2/cli/output.mjs';
import { writeSidecar, invalidateSidecar, verifyProvenance, sidecarPath } from '../src/v2/provenance.mjs';
import { compareFrames, extractFirstFrame } from '../src/v2/first-frame.mjs';
import { decodePng } from '../src/v2/check.mjs';

const isV2Film = (p) => /\.mjs$/i.test(String(p || ''));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_PATH = path.resolve(__dirname, '../package.json');
const BUNDLED_SKILL_DIR = path.resolve(__dirname, '../skills/codepop');
const VALID_ASPECTS = Object.freeze(['9:16', '16:9', '1:1']);
const V2_VALID_ASPECTS = Object.freeze(['9:16', '16:9', '1:1', '3:4', '4:3']);
const VALID_LANGS = Object.freeze(['en', 'zh', 'auto']);
const BOOL_FLAGS = new Set([
  'help', 'version', 'audio', 'no-vo', 'force', 'strict', 'gif-full',
  'dry-run', 'gpu', 'json', 'det', 'motion-blur', 'no-audio', 'legacy', 'audit', 'no-settle', 'no-provenance', 'strict-provenance', 'no-first-frame-check',
]);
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
  console.log(`${c.bold}${c.magenta}CodePop${c.reset} ${c.dim}v${VERSION}${c.reset} — Zero-dependency Code-First video engine
${c.bold}USAGE${c.reset}: codepop <command> [options]

${c.bold}COMMANDS (v2 Code-First)${c.reset}
  ${c.cyan}init${c.reset} [dir|film.mjs|storyboard.json] [--aspect 9:16|16:9|1:1|3:4|4:3] [--legacy] [--force]
    Create starter v2 film.mjs + brief.md (or legacy v1 JSON if target ends in .json / --legacy)
  ${c.cyan}styleframe${c.reset} <film.mjs> [--times 0,2.5,5 | --count 3] [--out dir]
    Fast static PNG styleframes (no ffmpeg); --width --height --fps --duration --no-audio
    --safe-zone [generic|douyin-9x16|reels-9x16|shorts-9x16|youtube-16x9|action-safe-90|title-safe-80|none]
    Safe zone is ON by default (meta.platform / frame shape); guide is drawn on styleframes
  ${c.cyan}check${c.reset} <film.mjs> [--json] [--samples 12] [--times 0,2.5,5] [--det] [--strict] [--safe-zone [platform|none]]
    Objective technical gate (JS errors, NaN, CSS animation, blank frames, clipping, safe zone)
  ${c.cyan}preview${c.reset} <film.mjs|storyboard.json> [--port 4321] [--no-audio] [--audio]
    Launch Studio v2 hot-reload preview (or legacy Studio for .json)
  ${c.cyan}render${c.reset} <film.mjs|storyboard.json> [options]
    Render deterministic H.264+AAC MP4, timestamped contact sheet, or both:
    --out <path>  --width <n>  --height <n>  --fps <n>  --duration <sec>  --no-audio
    --engine <auto|cdp|webcodecs>  --quality <draft|standard|delivery>  --jpeg-quality <1-100>  --format <jpeg|png>
    --concurrency <auto|n>  --supersample <1|1.25|1.5|2>  --gpu  --browser-gpu <auto|hardware|software>
    --det  --srt <path.srt>  --sheet <N|t1,t2,...>  --cols <n>  --tile-width <n>  --audit
    --audit-profile <technical|douyin-knowledge>  --allow-ranges <s1-e1,s2-e2>
    --safe-zone [platform|none]  --no-settle (skip capture paint-settle; faster, flash-prone)
    --resume-dir <dir>  --segment-sec <sec>
  ${c.cyan}audit${c.reset} <mp4> [--film <film.mjs>] [--script <storyboard>] [--profile technical|douyin-knowledge] [--json] [--strict] [--strict-provenance|--no-provenance]
    technical (default): dark/freeze/pops; douyin-knowledge adds >3s static, FLOOD, HOOK, Seam
  ${c.cyan}install-skill${c.reset} [--target <dir,...>] [--dry-run] [--force]
    Install the bundled CodePop Director Skill into detected AI coding agent directories
  ${c.cyan}doctor${c.reset} [--strict] [--json]   (every command accepts --json: one JSON envelope on stdout, logs on stderr)
    Check Node (>=22), Chrome/Edge, ffmpeg & optional edge-tts

${c.bold}LEGACY v1 COMMANDS (.json storyboards)${c.reset}
  ${c.cyan}validate${c.reset} <storyboard.json|film.mjs> [--strict]   Validate v1 storyboard (.mjs delegates to check)
  ${c.cyan}from-repo${c.reset} [dir] [options]                        Inspect repo & generate v1 storyboard JSON
    --out <json>  --aspect <9:16|16:9|1:1>  --theme <${VALID_THEMES.join('|')}>
    --style <${VALID_STYLES.join('|')}>  --bgm <${VALID_BGMS.join('|')}>
    --lang <en|zh|auto>  --template <${VALID_TEMPLATES.join('|')}> (default: auto)  --render <out.mp4>  --force
  ${c.cyan}bench${c.reset} <film.mjs|storyboard.json> [--frames 24] [--concurrency 1,2,4,6]
    Measure per-frame capture speed
  ${c.dim}v1 render flags:${c.reset} --aspect --theme --style --bgm --no-bgm --no-vo --stills <t1,t2,...>
    --motion <t0,t1> --sfx-only [path.mp4] --motion-blur --gif <path.gif> --gif-fps <n> --gif-width <n> --gif-full

${c.bold}OPTIONS${c.reset}: -h, --help | -v, --version
${c.bold}EXAMPLES${c.reset}:
  codepop init my-film
  codepop styleframe my-film/film.mjs --count 3
  codepop check my-film/film.mjs --det
  codepop render my-film/film.mjs --out output/my-film.mp4 --audit`);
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

function parseSheetFlag(raw) {
  if (raw === true) return 16;
  const text = String(raw).trim();
  if (!text) throw new Error('Invalid --sheet value: provide frame count (e.g. 16) or comma-separated seconds');
  if (text.includes(',')) {
    const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) throw new Error('Invalid --sheet value: provide comma-separated seconds');
    return parts.map((p) => {
      const n = Number(p);
      if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid timestamp "${p}" in --sheet`);
      return n;
    });
  }
  return parsePositiveInt(text, 'sheet');
}

function parseMotionFlag(raw) {
  const text = typeof raw === 'boolean' ? '' : String(raw).trim();
  const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) {
    throw new Error(`Invalid --motion value "${raw}": expected <t0,t1> (e.g. 8.0,10.5)`);
  }
  const start = Number(parts[0]);
  const end = Number(parts[1]);
  const frames = parts[2] !== undefined ? parsePositiveInt(parts[2], 'motion frames') : 12;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
    throw new Error(`Invalid --motion range "${raw}": expected 0 <= t0 <= t1`);
  }
  return { start, end, frames };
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
  if (!positionals[0]) return fail(`Missing target path.\nUsage: ${usage}`, null);
  const resolved = path.resolve(positionals[0]);
  return fs.existsSync(resolved) ? resolved : fail(`File not found: ${resolved}`, null);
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
        { title: '20 Kinetic Scenes', desc: 'Springs, flows, diffs & roadmaps', tag: 'MOTION', icon: '✨' },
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
      bgm: 'none', bpm: 112.5, voice: 'en-US-AndrewNeural', voiceRate: '+10%',
      showCaptions: true, showWaveform: true, showProgress: true, brand: 'codepop',
    },
    scenes: scenes.map(([id, type, duration, transition, sfx, voiceover, props]) => ({
      id, type, duration, transition, sfx, voiceover, caption: voiceover, props,
    })),
  };
}

const STRICT_SUBTITLE_RE = /\[subtitle-speed\]|\[subtitle-gap\].*gap\s+-|超速|语速|阅读速度|速度过快|too fast|overspeed|chars\/s|cps|重叠|overlap/i;

async function cmdValidate(positionals, flags = {}) {
  const resolved = requireTargetFile(positionals, 'codepop validate <storyboard.json|film.mjs> [--strict]');
  if (!resolved) return 1;
  if (isV2Film(resolved)) {
    console.log(`${c.dim}Note: v2 .mjs film detected — delegating "validate" to "codepop check".${c.reset}`);
    return cmdCheck(positionals, flags);
  }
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

  const lint = runSubtitleLint(plan);
  let printedLint = false;
  if (lint.warnings.length > 0) {
    printedLint = true;
    console.log('');
    for (const w of lint.warnings) {
      console.log(`  ${c.yellow}[lint]${c.reset} ${w}`);
    }
    if (lint.stats.count > 0) {
      console.log(`  ${c.dim}[lint] stats: ${lint.stats.count} cues | avg=${lint.stats.avgCharsPerSec} chars/s | max=${lint.stats.maxCharsPerSec} chars/s | em-dash=${lint.stats.emDashCount}${c.reset}`);
    }
    const hasStrictFailure = lint.warnings.some((w) => STRICT_SUBTITLE_RE.test(w)) || lint.stats.maxCharsPerSec > 5.5;
    if (flags.strict && hasStrictFailure) {
      console.error(`${c.red}✗ Strict subtitle lint failed:${c.reset} subtitle overspeed or overlap detected.`);
      return 1;
    }
  } else if (lint.stats.count > 0) {
    printedLint = true;
    console.log(`\n  ${c.green}[lint]${c.reset} Subtitles OK (${lint.stats.count} cues | avg=${lint.stats.avgCharsPerSec} chars/s | max=${lint.stats.maxCharsPerSec} chars/s | em-dash=${lint.stats.emDashCount})`);
  }

  setResult({ valid: true, title: m.title || null, scenes: plan.scenes.length, duration: plan.totalDuration });
  const seam = checkSeamGate(plan);
  if (!printedLint) console.log('');
  const seamColor = seam.issues.length === 0 ? c.green : seam.passed ? c.yellow : c.red;
  console.log(`  ${seamColor}[seam]${c.reset} score=${seam.score}/100 (cuts=${seam.ledger.length}, issues=${seam.issues.length})`);
  for (const issue of seam.issues) {
    const sevColor = issue.severity === 'error' ? c.red : c.yellow;
    console.log(`    ${sevColor}[${issue.code}]${c.reset} ${issue.message}`);
  }
  return 0;
}

const V2_ASPECT_DIMS = Object.freeze({
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 2060 },
  '1:1': { width: 1080, height: 1080 },
  '3:4': { width: 1080, height: 1440 },
  '4:3': { width: 1440, height: 1080 },
});

function createStarterFilmSource({ title = 'my-film', width = 1920, height = 1080 }) {
  const safeTitle = String(title || 'my-film').replace(/['\\]/g, '');
  const platform = height > width ? 'douyin-9x16' : (width > height ? 'youtube-16x9' : 'generic');
  return `// CodePop v2 Code-First starter film.
// Pure deterministic render(timeSec, ctx, state) — no Date.now(), Math.random(), or CSS @keyframes.
// Layout inside ctx.safeZone (on by default) so platform UI / fullscreen crop never covers text.
import { clamp, easeOutCubic, spring, safeArea } from 'codepop';

export const meta = {
  title: '${safeTitle}',
  width: ${width},
  height: ${height},
  fps: 30,
  duration: 6,
  platform: '${platform}',
};

export function mount(root, ctx) {
  const canvas = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(canvas);
  ctx.canvas = canvas;
  ctx.g = canvas.getContext('2d');
}

export function render(t, ctx) {
  const { g, width: W, height: H, duration } = ctx;
  const intro = spring(t, { stiffness: 180, damping: 18, delay: 0.15 });
  const sweep = easeOutCubic(clamp((t - 0.6) / 1.2, 0, 1));
  const outFade = 1 - easeOutCubic(clamp((t - (duration - 0.8)) / 0.8, 0, 1));

  g.fillStyle = '#0D1017';
  g.fillRect(0, 0, W, H);

  // Architectural rule lines on the safe-zone boundary
  const zone = ctx.safeZone || safeArea({ width: W, height: H, platform: meta.platform });
  g.strokeStyle = 'rgba(244, 240, 232, 0.08)';
  g.lineWidth = 1;
  g.strokeRect(zone.x, zone.y, zone.w, zone.h);

  g.save();
  g.globalAlpha = clamp(intro * outFade, 0, 1);
  const titleSize = Math.round(Math.min(W, H) * 0.085);
  const subSize = Math.round(titleSize * 0.32);
  const cx = zone.x + zone.w * 0.5;
  const cy = zone.y + zone.h * 0.48 + (1 - intro) * 28;

  g.fillStyle = '#F4F0E8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = \`700 \${titleSize}px system-ui, -apple-system, "Segoe UI", sans-serif\`;
  g.fillText(meta.title, cx, cy);

  // Accent underline driven purely by t
  const ruleW = Math.round(Math.min(W * 0.36, 420) * sweep);
  g.fillStyle = '#E64833';
  g.fillRect(cx - ruleW * 0.5, cy + titleSize * 0.72, ruleW, 4);

  g.fillStyle = 'rgba(244, 240, 232, 0.72)';
  g.font = \`500 \${subSize}px ui-monospace, "Cascadia Mono", Consolas, monospace\`;
  g.fillText(\`CodePop v2 · \${W}x\${H} · t=\${t.toFixed(2)}s\`, cx, cy + titleSize * 1.25);
  g.restore();
}
`;
}

function createStarterBrief({ title = 'my-film', aspect = '16:9', width = 1920, height = 1080 }) {
  return `# Film Brief — ${title}

- **Premise**: One-sentence thesis and emotional takeaway.
- **Audience**: Who watches this, where, and with/without sound?
- **Visual Metaphor & Palette**: Concrete physical/editorial reference (avoid generic mood words).
- **Canvas & Pacing**: ${aspect} (${width}×${height}) @ 30fps, target duration, sound/voiceover plan.
- **Red Lines**: Facts/claims that must stay accurate; platform safe zones to respect.
`;
}

function deriveFilmSlug(filmPath, loadedMod) {
  const rawTitle = typeof loadedMod?.meta?.title === 'string' ? loadedMod.meta.title.trim() : '';
  const baseName = path.basename(filmPath, path.extname(filmPath));
  const parentDir = path.basename(path.dirname(filmPath));
  const raw = rawTitle || (baseName.toLowerCase() === 'film' && parentDir ? parentDir : baseName) || 'film';
  const ascii = raw.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  if (ascii && /[a-z0-9]/.test(ascii)) return ascii;
  const unicode = raw.replace(/[<>:"/\\|?*\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return unicode || 'film';
}

async function cmdInit(positionals, flags) {
  const rawTarget = positionals[0];
  const wantsLegacy = Boolean(flags.legacy) || (typeof rawTarget === 'string' && /\.json$/i.test(rawTarget));
  if (wantsLegacy) {
    const target = rawTarget || 'storyboard.json';
    const resolved = path.resolve(target);
    const choices = resolveChoiceFlags(flags, [
      ['theme', VALID_THEMES, 'candy-pop'], ['style', VALID_STYLES], ['aspect', VALID_ASPECTS, '9:16'],
    ], 'Unknown');
    if (!choices) return 1;
    const storyboard = createStarterStoryboard(choices);
    if (!writeJsonChecked(resolved, storyboard, Boolean(flags.force))) return 1;
    console.log(`${c.green}✔ Created legacy v1 storyboard:${c.reset} ${resolved}`);
    console.log(`  Theme: ${choices.theme} | Style: ${storyboard.meta.style} | Aspect: ${choices.aspect} | Scenes: ${storyboard.scenes.length}`);
    printNextSteps(target, 'output/promo.mp4');
    return 0;
  }

  const aspectChoices = resolveChoiceFlags(flags, [['aspect', V2_VALID_ASPECTS, '16:9']], 'Unknown');
  if (!aspectChoices) return 1;
  const dims = V2_ASPECT_DIMS[aspectChoices.aspect] || V2_ASPECT_DIMS['16:9'];

  let filmPath;
  let dir;
  if (!rawTarget) {
    dir = process.cwd();
    filmPath = path.join(dir, 'film.mjs');
  } else if (/\.mjs$/i.test(rawTarget)) {
    filmPath = path.resolve(rawTarget);
    dir = path.dirname(filmPath);
  } else {
    dir = path.resolve(rawTarget);
    filmPath = path.join(dir, 'film.mjs');
  }
  const briefPath = path.join(dir, 'brief.md');
  const force = Boolean(flags.force);
  if (fs.existsSync(filmPath) && !force) {
    return fail(`File already exists: ${filmPath}\nPass --force to overwrite.`);
  }
  const baseFilm = path.basename(filmPath, path.extname(filmPath));
  const title = baseFilm.toLowerCase() === 'film' ? (path.basename(dir) || 'my-film') : baseFilm;

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filmPath, createStarterFilmSource({ title, ...dims }), 'utf8');
  let wroteBrief = false;
  if (!fs.existsSync(briefPath) || force) {
    fs.writeFileSync(briefPath, createStarterBrief({ title, aspect: aspectChoices.aspect, ...dims }), 'utf8');
    wroteBrief = true;
  }

  setResult({ filmPath, briefPath, aspect: aspectChoices.aspect, width: dims.width, height: dims.height });
  const relFilm = path.relative(process.cwd(), filmPath) || 'film.mjs';
  const slug = deriveFilmSlug(filmPath, { meta: { title } });
  console.log(`${c.green}✔ Created v2 starter film:${c.reset} ${filmPath}`);
  console.log(`  Canvas: ${aspectChoices.aspect} (${dims.width}x${dims.height}) @ 30fps | Brief: ${wroteBrief ? briefPath : `${briefPath} (kept existing)`}`);
  console.log(`\n${c.bold}Next steps:${c.reset}\n  codepop styleframe "${relFilm}" --count 3\n  codepop preview "${relFilm}"\n  codepop check "${relFilm}" --det\n  codepop render "${relFilm}" --out output/${slug}.mp4 --audit`);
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
      return ['skills', 'custom-skills'].includes(path.basename(expanded).toLowerCase())
        ? path.join(expanded, 'codepop')
        : expanded;
    });
  }
  const detected = AGENT_SKILL_ROOTS
    .filter((parts) => fs.existsSync(path.join(home, ...parts)))
    .map((parts) => path.join(home, ...parts, 'skills', 'codepop'));
  // Muse keeps custom skills in ~/workspace/custom-skills/<name>.
  const museSkills = path.join(home, 'workspace', 'custom-skills');
  if (fs.existsSync(museSkills)) detected.push(path.join(museSkills, 'codepop'));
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

const SKILL_STAMP_FILE = '.codepop-skill.json';

function readSkillStamp(destDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(destDir, SKILL_STAMP_FILE), 'utf8'));
  } catch {
    return null;
  }
}

async function cmdInstallSkill(_pos, flags) {
  if (!fs.existsSync(path.join(BUNDLED_SKILL_DIR, 'SKILL.md'))) return fail(`Bundled skill not found in ${BUNDLED_SKILL_DIR}`);
  const dryRun = Boolean(flags['dry-run']);
  const force = Boolean(flags.force);
  const targets = detectSkillTargets(typeof flags.target === 'string' ? flags.target : '');
  console.log(`${c.bold}${c.magenta}CodePop Skill Installer${c.reset}${dryRun ? ` ${c.yellow}(dry-run)${c.reset}` : ''} v${VERSION} (${BUNDLED_SKILL_DIR})`);

  let installed = 0;
  let updated = 0;
  let skipped = 0;
  for (const destDir of targets) {
    const exists = fs.existsSync(path.join(destDir, 'SKILL.md'));
    const stamp = exists ? readSkillStamp(destDir) : null;
    const upToDate = exists && stamp?.version === VERSION;
    if (upToDate && !force) {
      skipped += 1;
      console.log(`  ${c.yellow}[SKIP]${c.reset}      ${destDir} (v${VERSION} already installed)`);
      continue;
    }
    const action = exists ? 'UPDATED' : 'INSTALLED';
    const detail = exists ? ` (${stamp?.version ? `v${stamp.version}` : 'unstamped'} -> v${VERSION})` : '';
    if (dryRun) {
      if (exists) updated += 1; else installed += 1;
      console.log(`  ${c.cyan}[DRY-RUN]${c.reset}   ${destDir} (would ${exists ? 'update' : 'install'}${detail})`);
    } else {
      copyDirRecursive(BUNDLED_SKILL_DIR, destDir);
      fs.writeFileSync(
        path.join(destDir, '.codepop-origin.json'),
        `${JSON.stringify({ engineDir: path.resolve(BUNDLED_SKILL_DIR, '..', '..'), version: VERSION }, null, 2)}\n`,
        'utf8',
      );
      fs.writeFileSync(
        path.join(destDir, SKILL_STAMP_FILE),
        `${JSON.stringify({ name: 'codepop', version: VERSION, installedAt: new Date().toISOString() }, null, 2)}\n`,
        'utf8',
      );
      if (exists) updated += 1; else installed += 1;
      console.log(`  ${c.green}[${action}]${c.reset} ${destDir}${detail}`);
    }
  }
  console.log(`${dryRun ? 'Dry-run complete' : 'Done'}: ${installed} ${dryRun ? 'planned' : 'installed'}, ${updated} ${dryRun ? 'updates planned' : 'updated'}, ${skipped} skipped.`);
  setResult({ dryRun, installed, updated, skipped, targets });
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
  const nodeOk = nodeMajor >= 22 && hasWs;
  const coreReady = nodeOk && Boolean(browserPath) && Boolean(audioTools.ffmpeg);
  const rows = [
    [nodeOk ? ok : nodeMajor >= 20 ? warn : miss, 'Node.js    ', `${process.version} ${nodeOk ? '(>=22, native WebSocket)' : '(need Node 22+)'}`],
    [browserPath ? ok : miss, 'Browser CDP', browserPath || 'Chrome/Edge not found (set CODEPOP_BROWSER)'],
    [audioTools.ffmpeg ? ok : miss, 'ffmpeg     ', audioTools.ffmpeg || 'Not found on PATH (required for MP4/GIF)'],
    [audioTools.edgeTts ? ok : warn, 'edge-tts   ', audioTools.edgeTts || 'Not found on PATH (optional AI voiceover)'],
  ];
  console.log(`${c.bold}${c.magenta}CodePop Doctor${c.reset} ${c.dim}(v${VERSION})${c.reset}`);
  for (const [tag, label, info] of rows) console.log(`  ${tag} ${label}  ${info}`);
  console.log(coreReady ? `${c.green}✔ Ready to preview and render!${c.reset}` : `${c.yellow}! Some required tools are missing.${c.reset}`);
  setResult({ coreReady, node: process.version, browser: browserPath, ffmpeg: audioTools.ffmpeg || null, edgeTts: audioTools.edgeTts || null });
  return flags.strict && !coreReady ? 1 : 0;
}

async function cmdPreview(positionals, flags) {
  const resolved = requireTargetFile(positionals, 'codepop preview <storyboard|film.mjs> [--port 4321] [--audio]');
  if (!resolved) return 1;
  const port = flags.port !== undefined ? parsePositiveInt(flags.port, 'port') : 4321;
  if (isV2Film(resolved)) {
    const preview = await startV2Preview({
      filmPath: resolved, port,
      width: flags.width !== undefined ? parsePositiveInt(flags.width, 'width') : undefined,
      height: flags.height !== undefined ? parsePositiveInt(flags.height, 'height') : undefined,
      fps: flags.fps !== undefined ? parsePositiveInt(flags.fps, 'fps') : undefined,
      duration: flags.duration !== undefined ? Number(flags.duration) : undefined,
      noAudio: Boolean(flags['no-audio']),
    });
    console.log(`${c.bold}${c.magenta}CodePop v2 Preview${c.reset} at ${c.cyan}${preview.url}${c.reset} — ${resolved}\nPress Ctrl+C to stop.`);
    await new Promise((resolve) => {
      const shutdown = async () => { try { await preview.close(); } finally { resolve(); } };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    });
    return 0;
  }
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
  const resolved = requireTargetFile(positionals, 'codepop render <storyboard|film.mjs> [options]');
  if (!resolved) return 1;
  if (isV2Film(resolved)) return cmdRenderV2(resolved, flags);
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
  const sheet = flags.sheet !== undefined ? parseSheetFlag(flags.sheet) : null;
  const motion = flags.motion !== undefined ? parseMotionFlag(flags.motion) : null;
  const supersample = flags.supersample !== undefined ? parseSupersample(flags.supersample) : 1.25;
  const baseName = path.basename(resolved, path.extname(resolved));
  const defaultOutName = sheet !== null
    ? `${baseName}-sheet.png`
    : motion !== null
      ? `${baseName}-motion.png`
      : stills.length > 0
        ? `${baseName}-stills`
        : `${baseName}.mp4`;
  const outPath = pathFlag('out') || path.resolve('output', defaultOutName);
  const sfxOnlyOut = typeof flags['sfx-only'] === 'string'
    ? path.resolve(flags['sfx-only'])
    : flags['sfx-only'] === true
      ? path.join(path.dirname(outPath), `${path.basename(outPath, path.extname(outPath))}-sfx-only.mp4`)
      : null;
  const verifyDet = Boolean(flags.det);
  const motionBlur = flags['motion-blur'] === undefined
    ? undefined
    : flags['motion-blur'] === true || String(flags['motion-blur']).toLowerCase() === 'true'
      ? true
      : String(flags['motion-blur']).toLowerCase() === 'false'
        ? false
        : true;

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
    storyboardPath: resolved, outPath, enableVo: !flags['no-vo'], noBgm: Boolean(flags['no-bgm']), concurrency,
    gifPath: pathFlag('gif'), gifFull: Boolean(flags['gif-full']), srtPath: pathFlag('srt'),
    stills, sheet, motion, sfxOnlyOut, supersample, verifyDet, onProgress,
    qualityPreset: qualityName, gpuEncoder: Boolean(flags.gpu), browserGpu, engine,
    ...(motionBlur !== undefined ? { motionBlur } : {}),
    ...choices, ...optInts,
  });
  if (inline) process.stdout.write('\n');
  console.log(`${c.green}✔ Render complete${c.reset} in ${fmtSec((Date.now() - startMs) / 1000)}`);

  if (sheet !== null || motion !== null) {
    const label = motion !== null ? 'Motion strip:' : 'Contact sheet:';
    const finalImg = result?.outPath || outPath;
    console.log(`  ${label.padEnd(14)} ${finalImg} (${fmtBytes(Number.isFinite(result?.sizeBytes) ? result.sizeBytes : fileSize(finalImg))})`);
    console.log(`  Grid:          ${result?.cols ?? '?'}x${result?.rows ?? '?'} (${result?.frames ?? '?'} frames)`);
  } else if (stills.length > 0) {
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
  for (const [label, p] of [['SFX-only:', result?.sfxOnlyPath], ['GIF:', result?.gifPath], ['Subtitles:', result?.srtPath]]) {
    if (p) console.log(`  ${label.padEnd(11)} ${p} (${fmtBytes(fileSize(p))})`);
  }
  if (result?.determinism) {
    console.log(`  Det check:  PASS (${result.determinism.matched}/${result.determinism.total} frames byte-identical, ${result.determinism.engine})`);
  }
  const vo = result?.voSummary;
  if (vo) {
    console.log(`  Voiceover:  ${typeof vo === 'string' ? vo : `${vo.generated ?? vo.count ?? 0} clips${vo.skipped ? `, ${vo.skipped} skipped` : ''}`}`);
  }
  return 0;
}

async function cmdBench(positionals, flags) {
  const resolved = requireTargetFile(positionals, 'codepop bench <film.mjs|storyboard.json> [--frames 24] [--concurrency 1,2,4,6]');
  if (!resolved) return 1;
  const browserGpu = flags['browser-gpu'] === undefined ? (isV2Film(resolved) ? 'software' : 'auto') : String(flags['browser-gpu']);
  if (!BROWSER_GPU_MODES.includes(browserGpu)) {
    return fail(`Invalid --browser-gpu "${browserGpu}". Expected: ${BROWSER_GPU_MODES.join(', ')}`);
  }
  const engine = flags.engine === undefined ? 'auto' : String(flags.engine);
  if (!RENDER_ENGINES.includes(engine)) {
    return fail(`Invalid --engine "${engine}". Expected: ${RENDER_ENGINES.join(', ')}`);
  }
  const frames = flags.frames === undefined ? (isV2Film(resolved) ? 12 : 24) : parsePositiveInt(flags.frames, 'frames');

  if (isV2Film(resolved)) {
    console.log(`${c.bold}${c.magenta}CodePop v2 Bench${c.reset}  ${resolved}`);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-v2-bench-'));
    try {
      const loaded = await loadFilmModule(resolved, v2Overrides(flags));
      const dur = loaded.meta.duration || 4;
      const times = Array.from({ length: frames }, (_, i) => Math.round(((i + 0.5) / frames) * dur * 1000) / 1000);
      const t0 = Date.now();
      const res = await renderV2Styleframes({
        filmPath: resolved, times, outDir: tmpDir,
        ...v2Overrides(flags), browserGpu, noAudio: true,
      });
      const elapsedMs = Math.max(1, Date.now() - t0);
      const msPerFrame = elapsedMs / res.files.length;
      const fpsEff = 1000 / msPerFrame;
      console.log(`  Film:    ${res.meta.width}x${res.meta.height} @ ${res.meta.fps}fps | ${res.files.length} sampled frames | browser-gpu=${browserGpu}`);
      console.log(`  Capture: ${(elapsedMs / 1000).toFixed(2)}s total | ${msPerFrame.toFixed(1)} ms/frame (${fpsEff.toFixed(1)} fps, 1 worker)`);
      console.log(`  ${c.dim}Tip: use "codepop render <film.mjs> --concurrency auto" (or "--engine webcodecs" for pure Canvas/WebGL) to scale throughput.${c.reset}`);
      return 0;
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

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

async function cmdAudit(positionals, flags) {
  if (!positionals[0]) {
    return fail('Missing video file path.\nUsage: codepop audit <mp4> [--film <film.mjs>] [--script <storyboard>] [--profile technical|douyin-knowledge] [--min-freeze <sec>] [--black-th <num>] [--allow-ranges <s1-e1,s2-e2>] [--json] [--strict]');
  }
  const resolved = path.resolve(positionals[0]);
  if (!fs.existsSync(resolved)) return fail(`Video file not found: ${resolved}`);
  let scriptPath = null;
  if (flags.script !== undefined) {
    if (typeof flags.script !== 'string' || !flags.script.trim()) {
      return fail('Missing storyboard path for --script.\nUsage: codepop audit <mp4> --script <storyboard>');
    }
    scriptPath = path.resolve(flags.script);
    if (!fs.existsSync(scriptPath)) return fail(`Script file not found: ${scriptPath}`);
  }
  let filmPath = null;
  if (flags.film !== undefined) {
    if (typeof flags.film !== 'string' || !flags.film.trim()) {
      return fail('Missing film path for --film.\nUsage: codepop audit <mp4> --film <film.mjs>');
    }
    filmPath = path.resolve(flags.film);
    if (!fs.existsSync(filmPath)) return fail(`Film file not found: ${filmPath}`);
  }
  if (flags.profile !== undefined) {
    const p = String(flags.profile).toLowerCase();
    if (!['technical', 'douyin-knowledge', 'douyin', 'tech'].includes(p)) {
      return fail(`Invalid --profile "${flags.profile}". Expected: technical, douyin-knowledge`);
    }
  }
  let minFreezeSec;
  if (flags['min-freeze'] !== undefined) {
    minFreezeSec = Number(flags['min-freeze']);
    if (!Number.isFinite(minFreezeSec) || minFreezeSec <= 0) {
      return fail(`Invalid --min-freeze "${flags['min-freeze']}". Expected a positive number of seconds.`);
    }
  }
  let blackPixTh;
  if (flags['black-th'] !== undefined) {
    blackPixTh = Number(flags['black-th']);
    if (!Number.isFinite(blackPixTh) || blackPixTh < 0 || blackPixTh > 1) {
      return fail(`Invalid --black-th "${flags['black-th']}". Expected a number in [0, 1].`);
    }
  }
  let allowRanges;
  if (flags['allow-ranges'] !== undefined) {
    if (typeof flags['allow-ranges'] !== 'string' || !flags['allow-ranges'].trim()) {
      return fail('Invalid --allow-ranges. Expected comma-separated ranges like "0-2.5,10-12".');
    }
    const parsed = [];
    for (const rawPart of flags['allow-ranges'].split(',')) {
      const part = rawPart.trim();
      if (!part) continue;
      const mRange = part.match(/^(\d+(?:\.\d+)?)\s*[-:]\s*(\d+(?:\.\d+)?)$/);
      if (!mRange) {
        return fail(`Invalid --allow-ranges entry "${part}". Expected "start-end" (e.g. "0-2.5,10-12").`);
      }
      const start = Number(mRange[1]);
      const end = Number(mRange[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        return fail(`Invalid --allow-ranges entry "${part}": end must be greater than start.`);
      }
      parsed.push({ start, end });
    }
    allowRanges = parsed;
  }

  const report = await auditVideo(resolved, {
    script: scriptPath,
    filmPath,
    profile: flags.profile,
    minFreezeSec,
    blackPixTh,
    allowRanges,
  });
  if (filmPath && !flags['no-provenance']) {
    const provIssues = verifyProvenance(resolved, filmPath, { strict: Boolean(flags['strict-provenance']) });
    if (provIssues.length) {
      report.issues.push(...provIssues);
      report.summary = report.summary || { errors: 0, warnings: 0 };
      report.summary.errors += provIssues.filter((i) => i.severity === 'error').length;
      report.summary.warnings += provIssues.filter((i) => i.severity !== 'error').length;
      if (provIssues.some((i) => i.severity === 'error')) report.ok = false;
    }
  }
  if (filmPath && !flags['no-first-frame-check']) {
    try {
      let quality = 'standard';
      try {
        const sc = JSON.parse(fs.readFileSync(sidecarPath(resolved), 'utf8'));
        if (sc.render?.quality) quality = sc.render.quality;
      } catch { /* default standard */ }
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-ff-ref-'));
      try {
        const sf = await renderV2Styleframes({
          filmPath, times: [0], outDir: tmpDir, noAudio: true, safeZoneOverlay: false,
          width: report.metadata?.width, height: report.metadata?.height,
        });
        const ref = decodePng(fs.readFileSync(sf.files[0]));
        const actual = extractFirstFrame(resolved, { ffmpeg: checkAudioTools()?.ffmpeg || 'ffmpeg' });
        const ff = compareFrames(ref, actual, quality);
        report.firstFrameCheck = ff;
        if (!ff.passed) {
          report.issues.push({ code: ff.code, severity: 'error', message: ff.message, fix: ff.fix });
          report.summary.errors += 1;
          report.ok = false;
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    } catch (err) {
      report.firstFrameCheck = { passed: null, skipped: true, reason: err.message };
      report.issues.push({
        code: 'FIRST_FRAME_SKIPPED', severity: 'warn',
        message: `First-frame golden check skipped: ${err.message}`,
        fix: 'Install Chrome/Edge + ffmpeg, or pass --no-first-frame-check.',
      });
      report.summary.warnings += 1;
    }
  }
  const exitCode = (!report.ok || (flags.strict && (report.summary?.warnings || 0) > 0)) ? 1 : 0;
  setResult(report);
  if (flags.json) return exitCode;

  const m = report.metadata;
  const s = report.stats;
  const h = s.hook || {};
  const am = report.audioMetrics;
  const isDouyin = report.profile === 'douyin-knowledge';
  console.log(`${c.bold}${c.magenta}CodePop Visual QA Audit${c.reset}  ${report.file}`);
  console.log(`  Profile: ${isDouyin ? 'douyin-knowledge (FLOOD/HOOK/STATIC_OVER_3S/Seam)' : 'technical (objective defects only)'}`);
  if (report.film) console.log(`  Film:   ${report.film}`);
  console.log(`  Specs:  ${m.width}x${m.height} @ ${m.fps}fps | ${fmtSec(m.duration)} | ${fmtBytes(m.sizeBytes)} | video=${m.videoCodec} | audio=${m.audioCodec || 'none'}`);
  console.log(`  Luma:   avg=${s.avgLuma} (min=${s.minLuma}, max=${s.maxLuma}) | motion=${s.avgMotion} | sampled=${s.sampledFrames} @ ${s.sampleFps}fps`);
  if (am?.hasAudio) {
    console.log(`  Audio:  duration=${fmtSec(am.duration)} | peak=${am.maxVolumeDb ?? 'n/a'} dB | mean=${am.meanVolumeDb ?? 'n/a'} dB | silentSegments=${am.silentSegments?.length ?? 0}`);
  }
  if (isDouyin) {
    console.log(`  Accent: peak=${((s.maxAccentRatio || 0) * 100).toFixed(1)}% (avg=${((s.avgAccentRatio || 0) * 100).toFixed(1)}%) | floodFrames=${report.floodFrames?.length ?? 0} (${s.rgbSize || '160x90'} @ ${s.rgbSampleFps || 2}fps)`);
    console.log(`  Hook:   0–3s blockStd=${h.avgBlockStd ?? 0} | motionMAD=${h.avgMotionMad ?? 0} | open0.5s luma=${h.firstHalfSecLuma ?? 0} | issues=${report.hookIssues?.length ?? 0}`);
  }
  if (report.scriptLint) {
    const ls = report.scriptLint.stats || {};
    console.log(`  Script: ${report.scriptLint.script} | cues=${ls.count ?? 0} | max=${ls.maxCharsPerSec ?? 0} chars/s | em-dash=${ls.emDashCount ?? 0} | warnings=${report.scriptLint.warnings?.length ?? 0}`);
  }
  if (report.seamGate) {
    const sg = report.seamGate;
    const sgColor = sg.issues.length === 0 ? c.green : sg.passed ? c.yellow : c.red;
    console.log(`  Seam:   ${sgColor}score=${sg.score}/100${c.reset} | cuts=${sg.ledger?.length ?? 0} | issues=${sg.issues?.length ?? 0} | ${sg.passed ? 'PASS' : 'WARN'}`);
  }
  if (report.score !== null && report.score !== undefined) {
    const scoreColor = report.score >= 85 ? c.green : report.score >= 60 ? c.yellow : c.red;
    console.log(`  Score:  ${scoreColor}${c.bold}${report.score}/100${c.reset}`);
  } else {
    const statusLabel = report.ok ? `${c.green}${c.bold}PASS${c.reset}` : `${c.red}${c.bold}FAIL${c.reset}`;
    console.log(`  Status: ${statusLabel} (${report.summary?.errors ?? 0} error(s), ${report.summary?.warnings ?? 0} warning(s))`);
  }
  if (report.issues.length === 0) {
    console.log(`  ${c.green}✔ No QA issues detected.${c.reset}`);
  } else {
    for (const issue of report.issues) {
      const badge = issue.severity === 'error' ? `${c.red}[${issue.code}]${c.reset}` : `${c.yellow}[${issue.code}]${c.reset}`;
      console.log(`  ${badge} ${issue.message}`);
    }
  }
  return exitCode;
}

const resolvePathFlag = (flags, name) => (typeof flags[name] === 'string' && flags[name].trim() ? path.resolve(flags[name]) : null);

function v2Overrides(flags) {
  return {
    width: flags.width !== undefined ? parsePositiveInt(flags.width, 'width') : undefined,
    height: flags.height !== undefined ? parsePositiveInt(flags.height, 'height') : undefined,
    fps: flags.fps !== undefined ? parsePositiveInt(flags.fps, 'fps') : undefined,
    duration: flags.duration !== undefined ? Number(flags.duration) : undefined,
  };
}

function v2Progress(label) {
  const startMs = Date.now();
  return ({ phase = 'render', frame = 0, totalFrames = 0, message = '' } = {}) => {
    if (totalFrames <= 0) { if (message) console.log(`  [${phase}] ${message}`); return; }
    const pct = Math.min(100, Math.round((frame / totalFrames) * 100));
    console.log(`  [${phase}] ${frame}/${totalFrames} (${pct}%)  ${((Date.now() - startMs) / 1000).toFixed(1)}s${message ? `  ${message}` : ''}`);
  };
}

async function cmdStyleframe(positionals, flags) {
  const resolved = requireTargetFile(positionals, 'codepop styleframe <film.mjs> [--times 0,2.5,5 | --count 3] [--out dir] [--width N --height N --fps N --duration N] [--safe-zone [platform]]');
  if (!resolved) return 1;
  if (!isV2Film(resolved)) return fail('styleframe expects a v2 Code-First film module (.mjs).');
  let times = null;
  if (flags.times !== undefined && typeof flags.times === 'string') {
    times = flags.times.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 0);
    if (!times.length) return fail('Invalid --times: provide comma-separated seconds (e.g. 0,2.5,5).');
  }
  const count = flags.count !== undefined ? parsePositiveInt(flags.count, 'count') : 3;
  const safeZone = flags['safe-zone'] === undefined ? undefined : (flags['safe-zone'] === true ? true : String(flags['safe-zone']));
  const browserGpu = flags['browser-gpu'] === undefined ? 'software' : String(flags['browser-gpu']);
  if (!BROWSER_GPU_MODES.includes(browserGpu)) return fail(`Invalid --browser-gpu "${browserGpu}".`);
  console.log(`${c.bold}${c.magenta}CodePop Styleframe${c.reset}  ${resolved}`);
  try {
    const res = await renderV2Styleframes({
      filmPath: resolved, times, count, outDir: resolvePathFlag(flags, 'out'),
      ...v2Overrides(flags), safeZone, settle: !flags['no-settle'],
      browserGpu, noAudio: Boolean(flags['no-audio']), onProgress: v2Progress('styleframe'),
    });
    console.log(`${c.green}✓${c.reset} ${res.files.length} styleframe(s) → ${res.outDir}  (${res.meta.width}×${res.meta.height})`);
    setResult({ files: res.files, outDir: res.outDir, meta: res.meta });
    for (const f of res.files) console.log(`  ${f}`);
    return 0;
  } catch (err) {
    return fail(err?.message || String(err));
  }
}

const V2_RENDER_FLAGS = new Set([
  'out', 'width', 'height', 'fps', 'duration', 'concurrency', 'format', 'quality', 'jpeg-quality',
  'supersample', 'gpu', 'browser-gpu', 'engine', 'det', 'srt', 'sheet', 'cols', 'tile-width',
  'audit', 'audit-profile', 'allow-ranges', 'safe-zone', 'no-settle',
  'resume-dir', 'segment-sec', 'no-audio', 'json',
]);
const V1_ONLY_RENDER_FLAGS = new Set([
  'theme', 'style', 'bgm', 'no-bgm', 'no-vo', 'aspect', 'stills', 'motion',
  'sfx-only', 'motion-blur', 'gif', 'gif-fps', 'gif-width', 'gif-full',
]);

async function cmdRenderV2(resolved, flags) {
  for (const key of Object.keys(flags)) {
    if (V1_ONLY_RENDER_FLAGS.has(key)) {
      return fail(`Flag --${key} is only supported for legacy v1 .json storyboards (not v2 .mjs films).`);
    }
    if (!V2_RENDER_FLAGS.has(key)) {
      return fail(`Unknown flag --${key} for v2 render. Run "codepop --help" for supported options.`);
    }
  }

  const browserGpu = flags['browser-gpu'] === undefined ? 'software' : String(flags['browser-gpu']);
  if (!BROWSER_GPU_MODES.includes(browserGpu)) return fail(`Invalid --browser-gpu "${browserGpu}". Expected: ${BROWSER_GPU_MODES.join(', ')}`);
  const engine = flags.engine === undefined ? 'auto' : String(flags.engine);
  if (!RENDER_ENGINES.includes(engine)) return fail(`Invalid --engine "${engine}". Expected: ${RENDER_ENGINES.join(', ')}`);

  let format = 'jpeg';
  if (flags.format !== undefined) {
    const rawFmt = String(flags.format).toLowerCase();
    if (rawFmt === 'jpg' || rawFmt === 'jpeg') format = 'jpeg';
    else if (rawFmt === 'png') format = 'png';
    else return fail(`Invalid --format "${flags.format}". Expected: jpeg, png`);
  }

  let qualityPreset = 'standard';
  let jpegQuality = 90;
  if (flags.quality !== undefined) {
    const rawQ = String(flags.quality).trim();
    if (Object.prototype.hasOwnProperty.call(QUALITY_PRESETS, rawQ)) {
      qualityPreset = rawQ;
    } else if (/^\d+$/.test(rawQ)) {
      const n = Number.parseInt(rawQ, 10);
      if (n < 1 || n > 100) return fail(`Invalid numeric --quality "${rawQ}". Expected 1-100 (or preset: ${Object.keys(QUALITY_PRESETS).join(', ')}).`);
      jpegQuality = n;
      console.warn(`${c.yellow}Note:${c.reset} numeric --quality ${n} is deprecated; use --jpeg-quality ${n} (and --quality draft|standard|delivery).`);
    } else {
      return fail(`Invalid --quality "${rawQ}". Expected: ${Object.keys(QUALITY_PRESETS).join(', ')} (or use --jpeg-quality <1-100>).`);
    }
  }
  if (flags['jpeg-quality'] !== undefined) {
    const n = parsePositiveInt(flags['jpeg-quality'], 'jpeg-quality');
    if (n < 1 || n > 100) return fail(`Invalid --jpeg-quality "${flags['jpeg-quality']}". Expected integer 1-100.`);
    jpegQuality = n;
  }

  const concurrency = flags.concurrency === undefined
    ? 'auto'
    : String(flags.concurrency) === 'auto' ? 'auto' : parsePositiveInt(flags.concurrency, 'concurrency');
  const supersample = flags.supersample !== undefined ? parseSupersample(flags.supersample) : 1;
  const gpuEncoder = Boolean(flags.gpu);
  const verifyDet = Boolean(flags.det);
  const srtPath = resolvePathFlag(flags, 'srt');
  const resumeDir = resolvePathFlag(flags, 'resume-dir');
  let segmentSec = null;
  if (flags['segment-sec'] !== undefined) {
    segmentSec = Number(flags['segment-sec']);
    if (!Number.isFinite(segmentSec) || segmentSec <= 0) {
      return fail(`Invalid --segment-sec "${flags['segment-sec']}". Expected a positive number of seconds.`);
    }
  }

  const overrides = v2Overrides(flags);
  if (overrides.duration !== undefined && (!Number.isFinite(overrides.duration) || overrides.duration <= 0)) {
    return fail(`Invalid --duration "${flags.duration}". Expected a positive number of seconds.`);
  }
  const sheet = flags.sheet !== undefined ? parseSheetFlag(flags.sheet) : null;
  const cols = flags.cols !== undefined ? parsePositiveInt(flags.cols, 'cols') : 4;
  const tileWidth = flags['tile-width'] !== undefined ? parsePositiveInt(flags['tile-width'], 'tile-width') : 480;
  const noAudio = Boolean(flags['no-audio']);
  const safeZone = flags['safe-zone'] === undefined
    ? undefined
    : (flags['safe-zone'] === true ? true : String(flags['safe-zone']));
  const settle = !flags['no-settle'];
  if (flags['audit-profile'] !== undefined
    && !['technical', 'douyin-knowledge', 'douyin', 'tech'].includes(String(flags['audit-profile']).toLowerCase())) {
    return fail(`Invalid --audit-profile "${flags['audit-profile']}". Expected: technical, douyin-knowledge`);
  }
  const ffmpegBin = checkAudioTools()?.ffmpeg || null;

  try {
    const explicitOut = resolvePathFlag(flags, 'out');
    let slug = null;
    if (!explicitOut) {
      const loaded = await loadFilmModule(resolved, overrides);
      slug = deriveFilmSlug(resolved, loaded.module);
    }

    const wantsSheet = sheet !== null;
    const wantsMp4 = !wantsSheet || Boolean(explicitOut && /\.mp4$/i.test(explicitOut));

    if (wantsSheet && !wantsMp4) {
      const sheetOut = explicitOut || path.resolve('output', `${slug}-sheet.png`);
      console.log(`${c.bold}${c.magenta}CodePop v2 Sheet${c.reset}  ${resolved} -> ${sheetOut}`);
      const res = await renderV2Sheet({
        filmPath: resolved, sheet, outPath: sheetOut, cols, tileWidth,
        ...overrides, safeZone, settle, browserGpu, ffmpegBin, noAudio, onProgress: v2Progress('sheet'),
      });
      console.log(`${c.green}✓${c.reset} Contact sheet (${res.count} cells, timestamps burned) → ${res.outPath}`);
      return 0;
    }

    const mp4Out = explicitOut || path.resolve('output', `${slug}.mp4`);
    const resolvedSrtPath = flags.srt === true
      ? path.join(path.dirname(mp4Out), `${path.basename(mp4Out, path.extname(mp4Out))}.srt`)
      : srtPath;
    console.log(`${c.bold}${c.magenta}CodePop v2 Render${c.reset}  ${resolved} -> ${mp4Out}`);
    invalidateSidecar(mp4Out);
    const res = await renderV2Video({
      filmPath: resolved, outPath: mp4Out, ...overrides,
      concurrency, format, quality: jpegQuality, jpegQuality, qualityPreset,
      supersample, gpuEncoder, verifyDet, srtPath: resolvedSrtPath, resumeDir, segmentSec,
      browserGpu, ffmpegBin, noAudio, engine, safeZone, settle, onProgress: v2Progress('render'),
    });
    console.log(`${c.green}✓${c.reset} Done → ${res.outPath}  (${res.totalFrames} frames, ${res.meta.width}×${res.meta.height}@${res.meta.fps}${res.hasAudio ? ', audio' : ', silent'}${res.engine ? `, ${res.engine}` : ''})`);
    let sidecar = null;
    try {
      sidecar = writeSidecar(res.outPath, {
        filmPath: resolved, engineVersion: VERSION,
        render: {
          width: res.meta.width, height: res.meta.height, fps: res.meta.fps,
          duration: res.meta.duration, totalFrames: res.totalFrames,
          quality: qualityPreset, supersample, engine: res.engine || engine,
          safeZone: safeZone ?? null, gpu: gpuEncoder,
        },
      });
    } catch (err) {
      console.warn(`${c.yellow}Note:${c.reset} provenance sidecar not written: ${err.message}`);
    }
    setResult({
      outPath: res.outPath, totalFrames: res.totalFrames, meta: res.meta,
      hasAudio: res.hasAudio, engine: res.engine || null,
      engineFallback: res.engineFallback || null,
      srtPath: res.srtPath || null,
      sidecar: sidecar ? sidecarPath(res.outPath) : null,
    });
    if (res.srtPath) console.log(`  Subtitles:  ${res.srtPath} (${fmtBytes(fileSize(res.srtPath))})`);
    if (res.determinism) {
      console.log(`  Det check:  PASS (${res.determinism.matched}/${res.determinism.total} frames verified)`);
    }

    if (wantsSheet) {
      const sheetOut = path.join(path.dirname(res.outPath), `${path.basename(res.outPath, path.extname(res.outPath))}-sheet.png`);
      console.log(`${c.bold}${c.magenta}CodePop v2 Sheet${c.reset}  ${resolved} -> ${sheetOut}`);
      const sRes = await renderV2Sheet({
        filmPath: resolved, sheet, outPath: sheetOut, cols, tileWidth,
        ...overrides, safeZone, settle, browserGpu, ffmpegBin, noAudio, onProgress: v2Progress('sheet'),
      });
      console.log(`${c.green}✓${c.reset} Contact sheet (${sRes.count} cells, timestamps burned) → ${sRes.outPath}`);
    }

    if (flags.audit) {
      const auditReport = await auditVideo(res.outPath, {
        profile: flags['audit-profile'] || 'technical',
        filmPath: resolved,
        allowRanges: typeof flags['allow-ranges'] === 'string' ? flags['allow-ranges'] : undefined,
        expectAudio: !noAudio,
      });
      const statusBadge = auditReport.ok ? `${c.green}PASS${c.reset}` : `${c.red}FAIL${c.reset}`;
      const errCnt = auditReport.summary?.errors ?? 0;
      const warnCnt = auditReport.summary?.warnings ?? 0;
      const scorePart = auditReport.score !== null && auditReport.score !== undefined ? ` score=${auditReport.score}/100` : '';
      console.log(`${c.bold}${c.magenta}CodePop Audit${c.reset}  ${statusBadge}${scorePart} (profile=${auditReport.profile}, ${errCnt} error(s), ${warnCnt} warning(s))`);
      for (const issue of auditReport.issues) {
        const badge = issue.severity === 'error' ? `${c.red}[${issue.code}]${c.reset}` : `${c.yellow}[${issue.code}]${c.reset}`;
        console.log(`  ${badge} ${issue.message}`);
      }
      if (!auditReport.ok) return 1;
    }

    return 0;
  } catch (err) {
    return fail(err?.message || String(err));
  }
}

async function cmdCheck(positionals, flags) {
  const resolved = requireTargetFile(positionals,
    'codepop check <film.mjs> [--json] [--samples 12] [--times 0,2.5,5] [--det] [--safe-zone [platform|none]] [--width N --height N --fps N --duration N]');
  if (!resolved) return 1;
  if (!isV2Film(resolved)) return fail('check expects a v2 Code-First film module (.mjs).');
  const browserGpu = flags['browser-gpu'] === undefined ? 'software' : String(flags['browser-gpu']);
  if (!BROWSER_GPU_MODES.includes(browserGpu)) return fail(`Invalid --browser-gpu "${browserGpu}". Expected: ${BROWSER_GPU_MODES.join(', ')}`);
  const samples = flags.samples !== undefined ? parsePositiveInt(flags.samples, 'samples') : 12;
  let times = null;
  if (flags.times !== undefined) {
    if (typeof flags.times !== 'string') return fail('Invalid --times: provide comma-separated seconds (e.g. 0,2.5,5).');
    times = flags.times.split(',').map((v) => Number(v.trim())).filter((n) => Number.isFinite(n) && n >= 0);
    if (!times.length) return fail('Invalid --times: provide comma-separated seconds (e.g. 0,2.5,5).');
  }
  const safeZone = flags['safe-zone'] === undefined
    ? undefined
    : (flags['safe-zone'] === true ? true : String(flags['safe-zone']));
  try {
    const report = await checkFilm({
      filmPath: resolved, samples, times, det: Boolean(flags.det), settle: !flags['no-settle'], ...v2Overrides(flags),
      ...(safeZone !== undefined ? { safeZone } : {}),
      browserGpu, noAudio: Boolean(flags['no-audio']),
      onProgress: flags.json ? undefined : ({ phase, frame, totalFrames, percent }) => {
        process.stdout.write(`\r  [${phase}] ${frame}/${totalFrames} (${percent}%)   `);
      },
    });
    setResult(report);
    if (flags.json) {
      // envelope printed by main()
    } else {
      if (process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(64) + '\r');
      console.log(formatCheckReport(report));
    }
    return report.ok ? (flags.strict && report.issues.length ? 1 : 0) : 1;
  } catch (err) {
    return fail(err?.message || String(err));
  }
}

const COMMANDS = {
  validate: cmdValidate, init: cmdInit, 'from-repo': cmdFromRepo,
  'install-skill': cmdInstallSkill, doctor: cmdDoctor, preview: cmdPreview,
  render: cmdRender, audit: cmdAudit, bench: cmdBench, styleframe: cmdStyleframe,
  check: cmdCheck,
};

async function main() {
  registerShutdownHooks();
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const command = positionals[0];
  if ((flags.version && !command) || command === 'version') {
    if (flags.json) {
      beginJson('version', VERSION);
      setResult({ version: VERSION });
      console.log(JSON.stringify(envelope(true), null, 2));
    } else console.log(VERSION);
    return 0;
  }
  if (flags.help || !command || command === 'help') {
    printHelp();
    return 0;
  }
  const handler = COMMANDS[command];
  if (!handler) {
    if (flags.json) {
      beginJson(command, VERSION);
      setResult(null, { errors: [{ code: 'UNKNOWN_COMMAND', message: `Unknown command "${command}".`, fix: 'Run "codepop --help" for usage.' }] });
      console.log(JSON.stringify(envelope(false), null, 2));
      return 2;
    }
    return fail(`Unknown command "${command}".\nRun "codepop --help" for usage.`);
  }
  if (!flags.json) return handler(positionals.slice(1), flags);
  beginJson(command, VERSION);
  const origLog = console.log;
  const origInfo = console.info;
  console.log = (...args) => console.error(...args);
  console.info = (...args) => console.error(...args);
  let code;
  try {
    code = await handler(positionals.slice(1), flags);
  } catch (err) {
    setResult(null, { errors: [{ code: err?.code || 'UNCAUGHT', message: err?.message || String(err) }] });
    code = err?.exitCode || 2;
  } finally {
    console.log = origLog;
    console.info = origInfo;
  }
  console.log(JSON.stringify(envelope(code === 0), null, 2));
  return code;
}

try {
  process.exitCode = (await main()) ?? 0;
} catch (err) {
  console.error(`${c.red}✗ Error:${c.reset} ${err?.message || err}`);
  process.exitCode = 1;
}
