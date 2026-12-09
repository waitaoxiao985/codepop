<div align="center">

# CodePop

**Turn any code repository or JSON storyboard into lively, beat-synced 9:16 & 16:9 motion-graphics videos — with zero npm dependencies.**

[![CI](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml/badge.svg)](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml)
![Version: 1.0.0](https://img.shields.io/badge/Version-1.0.0-60a5fa.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-ff3b9a.svg)
![Node >= 20](https://img.shields.io/badge/Node-%3E%3D20-2cf6b3.svg)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-ffd23f.svg)

[English](./README.md) · [简体中文](./README.zh-CN.md)

</div>

---

## Live Showcase

<table>
  <tr>
    <td align="center" width="66%">
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/codepop-showcase-16x9.mp4">
        <img src="./assets/codepop-16x9-preview.gif" alt="CodePop 16:9 Candy Pop showcase preview GIF" width="100%" />
      </a>
      <br />
      <strong>16:9 Widescreen Showcase (<code>candy-pop</code> + <code>pop-128</code>)</strong>
      <br />
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/codepop-showcase-16x9.mp4">Download 1080p Full MP4 (with Voiceover &amp; Beats)</a>
    </td>
    <td align="center" width="34%">
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/agent-continue-codepop-9x16.mp4">
        <img src="./assets/agent-continue-9x16-preview.gif" alt="CodePop 9:16 Douyin Cyber Neon showcase preview GIF" width="230" />
      </a>
      <br />
      <strong>9:16 Douyin / Reels (<code>cyber-neon</code>)</strong>
      <br />
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/agent-continue-codepop-9x16.mp4">Download 1080x1920 Full MP4</a>
    </td>
  </tr>
</table>

<div align="center">
  <img src="./assets/studio-preview.png" alt="CodePop interactive live browser Studio showing beat waveform timeline, safe-zone guide, theme switcher, and live JSON editor" width="900" />
  <br />
  <em>Interactive <strong>CodePop Studio</strong> (<code>codepop preview</code>) — real-time beat waveform timeline, 5 themes, Douyin safe-zone overlay, live JSON editor with <code>Ctrl+S</code> hot reload, and PNG snapshot.</em>
</div>

---

## Why CodePop?

Most programmatic video tools force an awkward tradeoff: either install a 400 MB React/Webpack/Puppeteer stack just to render a 30-second promo, or settle for stiff, silent slide-deck cuts.

**CodePop** blends the best ideas from **Manim**, **Motion Canvas**, and **HyperFrames** into a single **zero-dependency Node.js ESM engine**:

| Capability | **CodePop** | Remotion | Motion Canvas | Manim | HyperFrames |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Zero npm / runtime bloat** | **0 npm deps** | Heavy React + Webpack | Vite + TS stack | Python + LaTeX + Cairo | Node + Chromium stack |
| **1-Command Repo-to-Video (`from-repo`)** | **Built-in** | Manual coding | Manual coding | Manual coding | Manual coding |
| **Animated SVG Flows + Code Diffs** | **12 presets** | DIY React | Canvas API | Python Math | HTML/CSS |
| **Live Browser Studio + JSON Editor** | **Built-in (SSE)** | Remotion Studio | Motion Canvas UI | Sidecar preview | CLI preview |
| **Procedural Copyright-Free BGM + SFX** | **5 BGMs + 9 SFX** | Bring your own | Bring your own | Bring your own | Bring your own |
| **Voiceover-First Auto Timeline Reflow** | **Built-in (`edge-tts`)** | Manual sync | Manual sync | Manual sync | Manual sync |
| **Douyin / Reels 9:16 Safe-Zone Guide** | **Built-in** | Manual | Manual | Manual | Manual |
| **Compact Highlight GIF + Auto `.srt`** | **1 flag each** | Extra tooling | Extra tooling | Extra tooling | Extra tooling |
| **Universal AI Agent Skill** | **Built-in** | None | None | None | Partial |

---

## 1-Command Repo-to-Video

Clone CodePop once — **no `npm install` needed** — and point it at any repository:

```bash
git clone https://github.com/waitaoxiao985/codepop.git
cd codepop

# 1. Verify Node.js, Chrome/Edge, ffmpeg, and optional edge-tts
node bin/codepop.mjs doctor

# 2. Analyze ANY repo and generate a lively 9:16 or 16:9 storyboard
node bin/codepop.mjs from-repo /path/to/your-repo --aspect 16:9 --lang auto --out promo.json

# 3. Preview & tweak live in CodePop Studio (with beat waveform & JSON editor)
node bin/codepop.mjs preview promo.json --port 4321 --audio

# 4. Render 1080p MP4 + compact README highlight GIF + frame-accurate .srt subtitles!
node bin/codepop.mjs render promo.json \
  --out output/promo.mp4 \
  --gif output/promo-preview.gif \
  --srt output/promo.srt
```

Or generate **and** render in a single line:

```bash
node bin/codepop.mjs from-repo . --aspect 16:9 --theme sunset-arcade --render output/demo.mp4 --gif output/demo.gif --srt output/demo.srt
```

---

## Prerequisites

CodePop keeps `"dependencies": {}` and relies only on tools already on your machine:

| Tool | Required? | Purpose |
| :--- | :---: | :--- |
| **Node.js `>= 22`** (`>= 20` minimum) | Required | Native ESM + built-in `WebSocket` for Chrome DevTools Protocol |
| **Chrome or Microsoft Edge** | Required | Isolated multi-window headless CDP capture (`CODEPOP_BROWSER` to override) |
| **ffmpeg** | Required | Pipes frames + audio into H.264 MP4 & 2-pass palette highlight GIFs |
| **edge-tts** (`pip install edge-tts`) | Optional | Neural TTS narration with HPF voice polish & BGM ducking (auto-falls back if absent) |

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `codepop from-repo [dir] [options]` | Inspect any repo (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `README*`) and generate a valid, lively storyboard (`--out`, `--aspect`, `--theme`, `--bgm`, `--lang en\|zh\|auto`, `--render out.mp4`, `--force`). |
| `codepop preview <storyboard> [--port 4321] [--audio]` | Launch live interactive Studio with beat waveform timeline, live JSON editor (`POST /api/storyboard`), safe-zone guide, and SSE hot reload. |
| `codepop render <storyboard> [options]` | Deterministically render MP4, compact highlight GIF, `.srt` subtitles, or PNG keyframes. |
| `codepop validate <storyboard>` | Validate storyboard schema (JSON/MJS, UTF-8 BOM-safe) and print scene timings (exits `1` if invalid). |
| `codepop init [target.json] [--theme candy-pop] [--aspect 9:16] [--force]` | Scaffold a starter storyboard ready for Studio and rendering. |
| `codepop install-skill [--target dir] [--dry-run] [--force]` | Non-destructively install `skills/codepop/SKILL.md` into detected local AI coding agent skill directories. |
| `codepop doctor [--strict]` | Check Node.js, Chrome/Edge path, `ffmpeg`, and `edge-tts`. |

### `render` Flags

- `--out <path>` — Output `.mp4` path (or output directory with `--stills`)
- `--aspect <9:16|16:9|1:1>` — Override aspect ratio (`1080x1920`, `1920x1080`, `1080x1080`)
- `--fps <30|60>` — Override frame rate
- `--theme <name>` — `candy-pop` | `cyber-neon` | `chalk-3b1b` | `studio-light` | `sunset-arcade`
- `--bgm <style>` — `pop-128` | `cyber-120` | `lofi-88` | `arcade-136` | `none`
- `--no-vo` — Skip `edge-tts` voiceover (render with procedural BGM + SFX only)
- `--concurrency <n>` — Dedicated parallel CDP browser windows (default: `4`)
- `--srt <path.srt>` — Export frame-accurate `.srt` subtitles synced to reflowed scene timings
- `--gif <path.gif>` — Export a **compact highlight-reel GIF** (~1.5s from every scene, typically `< 4 MB`, README-ready!)
- `--gif-fps <n>` / `--gif-width <n>` / `--gif-full` — Customize GIF FPS (default `10`), width (`360` portrait / `540` landscape), or export full length
- `--stills <t1,t2,...>` — Dump PNG keyframes at exact seconds for instant visual QA

---

## Interactive Studio & Keyboard Shortcuts

Launch `codepop preview <storyboard> --audio` and open `http://127.0.0.1:4321`:

- **Beat-Energy Waveform Timeline**: real 30 Hz energy bars drawn behind color-coded scene blocks.
- **Live JSON Editor Drawer**: toggle `Edit JSON`, validate syntax live, and hit `Ctrl+S` to save back to disk and hot-reload instantaneously via SSE.
- **One-Click `Snapshot PNG`**: save the current exact frame as PNG.
- **Keyboard Shortcuts**:

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause (with synced `/api/audio.wav`) |
| `←` / `→` | Step `-1` / `+1` exact frame |
| `Shift + ←` / `Shift + →` | Jump `-1s` / `+1s` |
| `Home` / `End` | Jump to start / end |
| `S` | Toggle Douyin / Reels 9:16 Safe-Zone Guide |
| `T` | Cycle all 5 visual themes live |
| `1` / `2` / `3` | Switch `9:16` / `16:9` / `1:1` aspect ratio live |
| `Ctrl + S` | Save live JSON editor & broadcast SSE reload |

---

## 12 Kinetic Scene Types

Every scene runs on deterministic damped-spring physics, continuous breathing/parallax ambient geometry, beat-reactive canvas spectrum & particles, and progressive karaoke captions.

| Scene Type | Best For | Visual Motion Highlights |
| :--- | :--- | :--- |
| `hook-burst` | Opening 3-second hook | Word-by-word spring headline, vibrating alert pill, expanding shockwave rings, corner stickers |
| `code-diff` | Refactors & before/after code | 3D IDE diff card, red strike-through sweep on old lines, green spring-popping additions + glowing cursor + summary pill |
| `timeline-steps` | Roadmaps & workflows | Glowing SVG spine (vertical `9:16` / horizontal `16:9`), pulsing milestone rings, popping cards & checkmarks |
| `vector-flow` | Architecture & pipelines | Manim-inspired SVG nodes, smooth `stroke-dashoffset` edges, continuous glowing energy beads |
| `terminal-pop` | CLI installs & commands | 3D-tilting glossy terminal, char-by-char typewriter + cursor, streaming colored logs, success pill + confetti |
| `bento-cards` | Features & file overviews | Staggered 3D perspective-flipping cards, sweeping glowing laser scanner, popping `OK` badges |
| `chat-clash` | Pain points & AI mishaps | Alternating Q-bouncy chat bubbles, animated typing dots, reaction pills, jittering chaos counter |
| `before-after` | Visual contrast | Animated glowing divider handle sweeping from chaotic Before state to sparkling After state |
| `counter-surge` | Metrics & benchmarks | Rapidly rolling odometer numbers + rising SVG bar/sparkline chart + bouncing tags |
| `media-stage` | Artwork & screenshots | Framed stage (`crop: "left"\|"right"\|"full"`), Ken Burns zoom/pan, floating callouts & pills |
| `kinetic-quote` | Manifesto & punchlines | Expressive kinetic typography with highlighter brush sweeps and bouncing vector icons |
| `cta-finale` | Open-source outro & CTA | 3D floating project card, glowing border-sweep command box, bouncing badges & continuous confetti |

**Cut Transitions:** `pop-zoom` · `glitch` · `flash-drop` · `wipe-slide` · `none`

---

## 5 Vibrant Themes & 5 Procedural Soundtracks

### Visual Themes
| Theme | Palette & Vibe |
| :--- | :--- |
| `candy-pop` | Deep indigo (`#120C28`), pop magenta (`#FF3B9A`), sunny amber (`#FFD23F`), mint (`#2CF6B3`) |
| `cyber-neon` | Midnight (`#090B0F`), electric amber (`#F5B041`), holo cyan (`#4FD1C5`), alarm red (`#F56565`), violet (`#A855F7`) |
| `chalk-3b1b` | 3Blue1Brown slate chalkboard (`#0B131E`), sky blue (`#58C4DD`), gold (`#F4D03F`), emerald (`#83C167`) |
| `studio-light` | Apple-style bright off-white (`#F6F7FB`), deep ink (`#111827`), cobalt (`#2563EB`), coral (`#FF5A36`) |
| `sunset-arcade` | Warm deep plum (`#140B24`), electric coral (`#FF5E7E`), arcade gold (`#FFD166`), cyan mint (`#2CEAA3`) |

### Procedural Audio Engine (100% Copyright-Free)
- **5 BGM styles**: `pop-128` (128 BPM electronic pop), `cyber-120` (120 BPM darksynth), `lofi-88` (88 BPM warm lo-fi), `arcade-136` (136 BPM retro-modern chiptune synthpop), `none`.
- **9 SFX + timed accents**: `pop`, `boing`, `whoosh`, `drop`, `click`, `sparkle`, `ding`, `glitch`, `alarm` — usable as strings (`"drop"`) or timed objects (`{ "time": 1.8, "type": "sparkle", "gain": 0.85 }`), plus subtle scene-aware auto-SFX and stereo master clarity.

---

## Bundled Examples

1. **[`examples/codepop-showcase.json`](./examples/codepop-showcase.json)** — `16:9` English self-promo (`candy-pop` / `pop-128`) featuring `hook-burst`, `code-diff`, `vector-flow`, `timeline-steps`, `bento-cards`, `terminal-pop`, and `cta-finale`.
2. **[`examples/agent-continue-douyin.json`](./examples/agent-continue-douyin.json)** — `9:16` Chinese Douyin showcase (`cyber-neon` / `cyber-120`) telling the [`agent-continue`](https://github.com/waitaoxiao985/agent-continue) story across 9 lively scenes with bundled pixel illustrations (`examples/assets/`).
3. **[`examples/code-explainer-3b1b.json`](./examples/code-explainer-3b1b.json)** — `16:9` 3B1B chalkboard technical explainer (`chalk-3b1b` / `lofi-88`) demonstrating how deterministic frame-by-frame rendering beats wall-clock jitter.

---

## Use with AI Coding Agents (Universal Agent Skill)

Install the bundled universal Agent Skill ([`skills/codepop/SKILL.md`](./skills/codepop/SKILL.md)) for **Claude Code**, **Codex**, **Antigravity**, and **Cursor**:

```bash
# Option A: Built-in zero-dep installer (preview first with --dry-run)
node bin/codepop.mjs install-skill --dry-run
node bin/codepop.mjs install-skill

# Option B: skills CLI
npx skills add waitaoxiao985/codepop
```

Then ask your agent inside any project:

> *"Use codepop to film this repository: generate a lively 9:16 storyboard, check PNG stills, then render a 1080p MP4 with a compact highlight GIF and .srt subtitles."*

---

## Project Architecture & Contributing

```text
codepop/
├── bin/codepop.mjs             # Zero-dep CLI (from-repo, preview, render, validate, init, install-skill, doctor)
├── src/
│   ├── schema.mjs              # Validation (12 scenes, 5 themes, 5 BGMs), normalization, VO timeline reflow
│   ├── from-repo.mjs           # Zero-dep codebase analyzer -> tailored 6-scene storyboard generator
│   ├── browser.mjs             # Native WebSocket isolated multi-window Chrome/Edge CDP driver
│   ├── renderer.mjs            # Parallel CDP capture -> ffmpeg MP4, compact highlight GIF & .srt export
│   ├── studio.mjs              # Live Studio HTTP + SSE hot-reload + POST /api/storyboard server
│   ├── audio/
│   │   ├── synth.mjs           # Pure-JS stereo 5-BGM + 9-SFX synthesizer + 30Hz beatEnergy analyzer
│   │   └── voiceover.mjs       # edge-tts narration, HPF/compressor polish, auto-SFX & smooth BGM ducking
│   └── web/
│       ├── themes.mjs          # 5 vibrant palettes
│       ├── spring.mjs          # Pure deterministic spring physics & seeded PRNG
│       ├── scenes.mjs          # All 12 kinetic scene renderers
│       ├── player.html         # Deterministic CDP player + parallax shapes, canvas FX & karaoke captions
│       └── studio.html         # Interactive Studio UI (beat waveform, shortcuts, live JSON editor, snapshot)
├── examples/                   # 3 ready-to-render 9:16 & 16:9 storyboards + pixel-art assets
├── skills/codepop/SKILL.md     # Universal AI Agent Skill
├── assets/                     # README showcase GIFs & Studio screenshot
└── tests/                      # Built-in node:test suites
```

Run tests:

```bash
npm test
npm run validate:examples
```

Want to add a new scene type, theme, or procedural beat? See **[`CONTRIBUTING.md`](./CONTRIBUTING.md)**!

---

## License

[MIT](./LICENSE) © 2026 waitaoxiao985
