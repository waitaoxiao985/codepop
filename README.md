<div align="center">

# CodePop

**Turn any repository or JSON storyboard into beat-synced 9:16 / 16:9 motion-graphics videos — with zero npm dependencies.**

[![CI](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml/badge.svg)](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml)
![Version](https://img.shields.io/github/v/release/waitaoxiao985/codepop?label=version&color=60a5fa&style=flat)
![License: MIT](https://img.shields.io/badge/License-MIT-ff3b9a.svg)
![Node >= 20](https://img.shields.io/badge/Node-%3E%3D20-2cf6b3.svg)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-ffd23f.svg)

[English](./README.md) · [简体中文](./README.zh-CN.md)

</div>

---

## Showcase

<table>
  <tr>
    <td align="center" width="66%"><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/codepop-showcase-16x9.mp4"><img src="./assets/codepop-16x9-preview.gif" alt="CodePop 16:9 showcase" width="100%" /></a><br /><strong>16:9 Widescreen</strong> · <code>candy-pop</code> + <code>pop-128</code><br /><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/codepop-showcase-16x9.mp4">Download 1080p MP4</a></td>
    <td align="center" width="34%"><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/agent-continue-codepop-9x16.mp4"><img src="./assets/agent-continue-9x16-preview.gif" alt="CodePop 9:16 Douyin showcase" width="230" /></a><br /><strong>9:16 Douyin / Reels</strong> · <code>cyber-neon</code><br /><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/agent-continue-codepop-9x16.mp4">Download 1080×1920 MP4</a></td>
  </tr>
</table>

<div align="center">
  <img src="./assets/studio-preview.png" alt="CodePop Studio" width="900" /><br />
  <em><strong>CodePop Studio</strong> — beat waveform timeline, live JSON editor, safe-zone overlay, theme switcher and one-click PNG snapshot.</em>
</div>

## Why CodePop?

Most programmatic video stacks ask you to install a 400 MB React/Webpack/Puppeteer toolchain just to render a 30-second clip. CodePop is a single zero-dependency Node.js ESM engine with a built-in repo analyzer, procedural music and deterministic frame rendering.

| | **CodePop** | Remotion | Motion Canvas | Manim |
| :--- | :---: | :---: | :---: | :---: |
| Zero npm dependencies | **0** | React + Webpack | Vite + TS | Python + LaTeX |
| Repo → video in one command | **Built-in** | Manual | Manual | Manual |
| Animated SVG, code diff, device mockups | **20 presets** | DIY React | Canvas API | Python scripts |
| Live Studio + JSON editor | **Built-in** | Remotion Studio | Motion Canvas UI | External |
| Copyright-free BGM + SFX | **5 + 19** | Bring your own | Bring your own | Bring your own |
| Voiceover-driven timeline reflow | **Built-in** | Manual | Manual | Manual |
| Douyin / Reels 9:16 safe zone | **Built-in** | Manual | Manual | Manual |
| Bundled AI agent skill | **Yes** | — | — | — |

## Quick Start

Requirements: **Node.js ≥ 20** (22+ recommended), **Chrome or Edge**, **ffmpeg**; optional **`edge-tts`** for narration.

```bash
git clone https://github.com/waitaoxiao985/codepop.git
cd codepop
node bin/codepop.mjs doctor

# Analyze any repo and render MP4 + highlight GIF + subtitles in one go
node bin/codepop.mjs from-repo /path/to/repo --aspect 9:16 \
  --template launch-reel --render output/promo.mp4 --gif output/promo.gif --srt output/promo.srt

# Or preview and tweak live at http://127.0.0.1:4321
node bin/codepop.mjs preview promo.json --audio
```

No `npm install` required. More ready-to-render storyboards live in [`examples/`](./examples).

## What's New in v1.6

- **Cinema worlds**: `meta.cinema: true` (or `meta.cinema.world`) turns on 5 looks — `vibe-nocturne`, `vibe-gilded`, `vibe-fable`, `vibe-editorial`, `vibe-ink` — with halation, film grain, vignette, warmth, a log-scale camera, a cached room plate and a physical material kit. See `examples/vibe-paper-fold.json` for a dual-aspect 16:9 & 9:16 sample.
- **Cross-scene transitions**: `dissolve` and `zoom-through` render both scenes during the overlap; 15 transitions in total.
- **Beat-grid audio**: `meta.musicKey` keeps every instrument in key, `sfx[].rotate` cycles foley variants, `scene.hush` inserts silence slots, and narration ducks BGM by a strict -10 dB.
- **Anti-Slop QA**: `codepop audit <mp4> --script storyboard.json` scores a render 0–100 (dark frames, freezes, pops, accent flood, 3-second hook, subtitle lint); `validate --strict` and `render --det` check subtitles and byte-level determinism.
- **Earlier releases**: render speed-ups (`--quality`, `--gpu`, `--browser-gpu`, `bench`), the Rhythm Director (`meta.bpm`), `custom` DIY scenes and the WebCodecs engine (`--engine`). Full history in [`CHANGELOG.md`](./CHANGELOG.md).

## Storyboard JSON

```json
{
  "meta": { "title": "Launch Video", "aspect": "9:16", "fps": 30, "theme": "cyber-neon", "bgm": "pop-128" },
  "scenes": [
    { "type": "hook-burst", "duration": 3, "caption": "Ship videos like code.",
      "props": { "badge": "NEW", "headline": "CODE → VIDEO", "subheadline": "One command. Zero deps." } },
    { "type": "terminal-pop", "duration": 4, "transition": "pop-zoom", "caption": "Render in seconds.",
      "props": { "title": "RENDER", "command": "codepop render storyboard.json --out promo.mp4" } },
    { "type": "cta-finale", "duration": 3, "transition": "flash-drop",
      "props": { "title": "Built with CodePop", "cta": "Star on GitHub" } }
  ]
}
```

20 scene types (including `montage` and the `custom` DIY canvas), 5 themes, 5 visual styles, 5 cinema worlds, 6 BGM options (5 procedural styles plus `none`), 19 SFX and 15 transitions are available (`aspect`: `9:16` = `1080×2060`, `16:9` = `1920×1080`, `1:1` = `1080×1080`) — run `codepop --help` or browse [`examples/`](./examples).

## CLI

| Command | What it does |
| :--- | :--- |
| `from-repo [dir]` | Analyze a repo and generate a ready-to-render storyboard (`--aspect`, `--theme`, `--style`, `--lang`, `--template`, `--out`, `--render`). |
| `preview <storyboard>` | Launch Studio with SSE hot reload (`--port`, `--audio`). |
| `render <storyboard>` | Export MP4, compact GIF, `.srt` or PNG stills (`--out`, `--gif`, `--srt`, `--stills`, `--sheet`, `--motion`, `--sfx-only`, `--no-vo`, `--quality`, `--gpu`, `--browser-gpu`, `--engine`, `--concurrency`, `--supersample`, `--det`; video supersampling defaults to 1.25x). |
| `bench <storyboard>` | Measure per-frame capture time at several concurrency levels (`--frames`, `--concurrency`) to tune `render`. |
| `audit <mp4>` | Score a rendered video 0–100 and list visual/Anti-Slop issues (`--script`, `--json`, `--strict`). |
| `validate <storyboard>` | Check the schema, print scene timings and lint subtitles (`--strict`). |
| `init [file.json]` | Scaffold a starter storyboard. |
| `install-skill` | Install the bundled AI agent skill. |
| `doctor` | Check Node, browser, ffmpeg and `edge-tts`. |

## Performance

| Flag | Values | Behavior |
 | :--- | :--- | :--- |
| `--quality` | `draft` \| `standard` \| `delivery` | Encoding preset and CRF: `draft` = `ultrafast`/28 for iteration, `standard` (default) = `medium`/16 (current look), `delivery` = `slow`/14 for final exports. |
| `--gpu` | flag | Encode with NVENC / QSV / AMF / VideoToolbox; falls back to `libx264` when no hardware encoder is available. |
| `--browser-gpu` | `auto` \| `hardware` \| `software` | Browser GPU mode (default `auto`: hardware on Windows/macOS, software on Linux and CI; `hardware` falls back to `software` if launch fails). |
| `--engine` | `auto` \| `cdp` \| `webcodecs` | Render engine. `webcodecs` draws eligible scenes on a canvas and encodes H.264 in-page (measured 145 fps at `1080×2060`); `auto` (default) uses it only when every scene is eligible and falls back to CDP otherwise. |
| `--concurrency` | `auto` \| `1`–`24` | Parallel capture workers; each worker owns its own browser process (default `auto`: a quarter of the CPU cores, clamped to 2–4). |
| `bench <storyboard>` | `--frames`, `--concurrency 1,2,4,6` | Times per-frame capture at each concurrency level so you can pick the fastest value. |

Fast draft for iteration:

```bash
codepop render promo.json --quality draft --concurrency auto
```

## AI Agent Skill

```bash
node bin/codepop.mjs install-skill   # Claude Code, Codex, Antigravity, Cursor
```

Then ask your agent: *"Use codepop to film this repo and render a 9:16 MP4."*

## Project Structure

```text
codepop/
├── bin/codepop.mjs          # CLI
├── src/
│   ├── schema.mjs           # Validation, normalization, voiceover timeline reflow
│   ├── from-repo.mjs        # Repo analyzer → storyboard
│   ├── browser.mjs          # Chrome/Edge CDP frame capture
│   ├── renderer.mjs         # ffmpeg MP4 / GIF / SRT export, --det verifier
│   ├── webcodecs.mjs        # Canvas + WebCodecs H.264 engine
│   ├── audit.mjs            # Visual QA & Anti-Slop audit
│   ├── studio.mjs           # Studio server (HTTP + SSE)
│   ├── audio/               # BGM/SFX synthesis + edge-tts voiceover
│   └── web/                 # Themes, spring physics, 20 scene renderers, cinema look, players & Studio UI
├── examples/                # Ready-to-render storyboards
├── skills/codepop/          # Universal AI agent skill
└── tests/                   # node:test suites
```

## Contributing

```bash
npm test
npm run validate:examples
```

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for architecture rules and the release process. [MIT](./LICENSE) © 2026 waitaoxiao985
