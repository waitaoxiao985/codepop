<div align="center">

# CodePop

**Code-First video engine. You write the film — not a template.**
Zero npm dependencies · fully offline · deterministic to the frame · 9:16 1080×2060 & 16:9 1920×1080

[![npm](https://img.shields.io/npm/v/@waitaoxiao985/codepop?label=npm&color=cb3837)](https://www.npmjs.com/package/@waitaoxiao985/codepop)
[![CI](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml/badge.svg)](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml)
![Version](https://img.shields.io/github/v/release/waitaoxiao985/codepop?label=version&color=60a5fa&style=flat)
![License: MIT](https://img.shields.io/badge/License-MIT-ff3b9a.svg)
![Node >= 22](https://img.shields.io/badge/Node-%3E%3D22-2cf6b3.svg)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-ffd23f.svg)

[简体中文](./README.md) · [English](./README.en.md)

</div>

## Install

```bash
npm i -g @waitaoxiao985/codepop
codepop doctor
# or without installing: npx @waitaoxiao985/codepop doctor
```

In films, prefer `import { spring } from 'codepop'` (short virtual module name, resolved to the bundled SDK in Node and the browser stage); the real package name `import { spring } from '@waitaoxiao985/codepop'` (including `/sdk`) works identically.

---

## Two flagship films, zero shared templates

<p align="center">
  <a href="./assets/v2-swiss-editorial.mp4"><img src="./assets/v2-swiss-editorial-preview.gif" alt="ORDER — animated preview" width="340" /></a><br />
  <strong>秩序 / ORDER</strong> · 1080×2060 · 12s · Canvas 2D<br />
  <a href="./assets/v2-swiss-editorial.mp4">Watch the full MP4</a> · <a href="./assets/v2-swiss-editorial-sheet.png">Contact sheet</a> · <a href="./examples/v2/swiss-editorial/film.mjs">Source</a>
</p>

Warm paper, ink black, one vermillion accent. Four press-sheet pages revealed top-down: masthead, three-column grid, geometric diagram, colophon.

<p align="center">
  <a href="./assets/v2-product-craft.mp4"><img src="./assets/v2-product-craft-preview.gif" alt="FOCUS — animated preview" width="760" /></a><br />
  <strong>FOCUS / 一次勾选</strong> · 1920×1080 · 12s · native DOM/SVG<br />
  <a href="./assets/v2-product-craft.mp4">Watch the full MP4</a> · <a href="./assets/v2-product-craft-sheet.png">Contact sheet</a> · <a href="./examples/v2/product-craft/film.mjs">Source</a>
</p>

A calm task app, a physically sprung cursor, a log-zoom camera push, a command palette, and audio-reactive bars. Both films use the same engine and the same neutral SDK — they share no scene library, layout or look. Every frame is a pure function of `t`.

## The v2 loop: interview → styleframe → write code → look at images

1. **Interview.** The bundled director skill (`skills/codepop/`) turns a vague brief into concrete decisions — premise, audience, visual metaphor, rhythm, sound, red lines — and proposes specific references, not mood words.
2. **Styleframe.** Render stills before animating anything:
   ```bash
   codepop styleframe examples/v2/swiss-editorial/film.mjs --times 1.5,5.2,8.6,11.5
   ```
   Look at them. Fix the composition while it is still cheap.
3. **Write the film.** One `film.mjs` (plus optional `scenes/` and `assets/`). Native DOM, SVG, Canvas 2D and WebGL are equal citizens. Use the SDK for springs, log-zoom camera, paper/film optics and layout helpers.
4. **Look at the contact sheet.** Render every few seconds with burned timestamps:
   ```bash
   codepop render film.mjs --sheet 8 --out output/sheet.png
   ```
   Then run the objective gate:
   ```bash
   codepop check film.mjs --json
   ```
   It reports only measurable defects: JS/console errors, NaN/Infinity styles, CSS keyframes/transitions, clipped or overflowing text, blank/flat frames, and optional `--det` non-determinism.
5. **Render.** `codepop render film.mjs --out output/film.mp4` produces H.264 + AAC. Pure Canvas/WebGL films use the in-page WebCodecs fast path; DOM/SVG films automatically fall back to CDP capture with an explicit reason.

## Quick start

Requirements: **Node.js ≥ 22**, **Chrome or Edge**, **ffmpeg**; optional **`edge-tts`** for narration.

```bash
git clone https://github.com/waitaoxiao985/codepop.git
cd codepop
node bin/codepop.mjs doctor

# 0. Scaffold a new v2 film (film.mjs + brief.md) or install the bundled Director Skill
node bin/codepop.mjs init my-film
node bin/codepop.mjs install-skill

# 1. Stills first
node bin/codepop.mjs styleframe examples/v2/product-craft/film.mjs --times 1.6,5.2,8.6,10.2

# 2. Objective gate
node bin/codepop.mjs check examples/v2/product-craft/film.mjs --json

# 3. Contact sheet + MP4 (supports --det / --srt / --audit / --quality / --supersample / --gpu)
node bin/codepop.mjs render examples/v2/product-craft/film.mjs --sheet 12 --out output/sheet.png
node bin/codepop.mjs render examples/v2/product-craft/film.mjs --out output/film.mp4 --audit

# 4. Hot-reload Studio v2 (edit film.mjs or scenes/ and the preview reloads)
node bin/codepop.mjs preview examples/v2/product-craft/film.mjs
```

No `npm install` required. The two Stage 4 deliverables are generated locally as
`output/v2-swiss-editorial.mp4` / `output/v2-swiss-editorial-sheet.png` and
`output/v2-product-craft.mp4` / `output/v2-product-craft-sheet.png` (`output/` is gitignored; the committed `assets/v2-*.mp4` are the same films).

## Commands

| Command | What it does |
| --- | --- |
| `codepop init [dir\|film.mjs] [--aspect 16:9\|9:16\|1:1]` | Scaffold a starter v2 `film.mjs` + `brief.md` (pass `.json` or `--legacy` for v1 storyboard). |
| `codepop styleframe <film.mjs> [--times …] [--out dir]` | Static PNG stills, milliseconds per frame, no ffmpeg. |
| `codepop check <film.mjs> [--json] [--samples N] [--det]` | Headless technical gate; exit 1 on errors. |
| `codepop render <film.mjs> [--out film.mp4] [--sheet N\|times] [--quality draft\|standard\|delivery] [--supersample 1..2] [--gpu] [--engine auto\|cdp\|webcodecs] [--det] [--srt out.srt] [--audit]` | Render MP4, contact sheet, or both with optional determinism check, SRT export, and post-render audit. |
| `codepop preview <film.mjs>` | Studio v2: hot reload, scrub, safe zones, cues, styleframe export. |
| `codepop audit <mp4> [--profile technical\|douyin-knowledge]` | Post-render audit. `technical` checks dark/frozen/pops; `douyin-knowledge` adds hook/static/flood/seam rules. |
| `codepop install-skill [--target dir] [--dry-run] [--force]` | Install the bundled Director Skill into detected AI coding agent directories. |
| `codepop doctor` | Environment check (Node ≥ 22, browser, ffmpeg, edge-tts). |
| `codepop validate <storyboard.json>` | Legacy v1 storyboard validation (delegates `.mjs` to `check`). |
| `codepop from-repo [dir]` | Legacy v1 repo-to-storyboard generator. |

## The film contract

```js
export const meta = { width: 1080, height: 2060, fps: 30, duration: 12 };

export function mount(root, ctx) {
  // Build the stage once. Append DOM nodes, a canvas, or a WebGL canvas.
}

export function render(t, ctx, state) {
  // Draw frame t. Pure function of t: no Date.now(), no Math.random(), no CSS keyframes.
}
```

`import { spring, createLogCamera, … } from 'codepop'` resolves to `src/v2/sdk/index.mjs` both in the browser stage and in Node. Optional `export const audio = { tracks: [...] }` adds voiceover, music and SFX; `ctx.cues` carries word-level timestamps and `ctx.audioLevelAt(t)` a deterministic 30 Hz level. Full contract: [`skills/codepop/references/stage-contract.md`](./skills/codepop/references/stage-contract.md).

## What v2 adds

- **Free stage** — DOM, SVG, Canvas 2D and WebGL at equal priority; any width/height; one self-contained `film.mjs` per film.
- **Audio-first** — multi-track voiceover / file / SFX, word-level cues from `edge-tts`, audio-level-driven visuals, deterministic mix, AAC in the MP4.
- **Objective gate** — `codepop check` samples the timeline in a headless browser and reports structured `{code, severity, t, message, fix}` issues. No taste scores.
- **Studio v2** — recursive hot reload (`film.mjs` + `scenes/`), per-frame scrub, safe zones (douyin / reels / shorts), cue timeline, styleframe PNG export, live audio.
- **Two render engines** — pure Canvas/WebGL films encode in-page with WebCodecs (software-preferred); DOM/SVG films use CDP. The choice and fallback reason are printed.
- **Determinism** — software GPU capture by default, seeded PRNG, pure time functions. `--det` double-captures sampled frames: pure-canvas films must be byte-identical; DOM films are compared within a tight compositor-noise budget.

## v1 is now Legacy

The v1 JSON storyboard engine — 20 presets, 8 fixed worlds, `from-repo` — still works, and all CLI paths are unchanged. Its implementation now lives in [`src/legacy/`](./src/legacy/), with thin re-exports at the old paths so existing storyboards and imports keep working. Start new work with a `film.mjs`; use v1 only to reproduce an existing storyboard. See [`CHANGELOG.md`](./CHANGELOG.md).

## Development

```bash
node --check bin/codepop.mjs
npm run validate:examples   # 8/8 v1 storyboards
npm test                    # v1 regression + v2 stages
```

Hard rules: `dependencies` stays `{}`; Node.js ≥ 22; no CDN or external font URLs; no `Date.now()` / `Math.random()` / CSS keyframes in films; 9:16 remains 1080×2060. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for the release process.

## Documentation

- [`skills/codepop/SKILL.md`](./skills/codepop/SKILL.md) — director workflow
- [`skills/codepop/references/director-interview.md`](./skills/codepop/references/director-interview.md) — interview rounds
- [`skills/codepop/references/vibe-craft.md`](./skills/codepop/references/vibe-craft.md) — anti-slop casebook
- [`skills/codepop/references/stage-contract.md`](./skills/codepop/references/stage-contract.md) — stage contract and SDK
- [`CONTEXT.md`](./CONTEXT.md) — architecture decisions
- [`CHANGELOG.md`](./CHANGELOG.md) — release notes

## License

MIT
