---
name: codepop
description: Inspect any software repository and produce lively, beat-synced 9:16 (Douyin/Reels/Shorts) and 16:9 (YouTube/Bilibili/GitHub) motion-graphics promo videos, compact highlight GIFs, and .srt subtitles using the zero-dependency CodePop CLI engine. Use when the user asks to create a project promo video, demo reel, code explainer, or storyboard from a codebase.
---

# CodePop — Automated Repo-to-Video Skill (v1.0)

Turn any code repository into a lively, spring-animated, beat-synced motion-graphics video using **CodePop** — zero npm dependencies, pure Node.js ESM + native Chrome/Edge CDP + 5 procedural copyright-free BGM styles + 9 SFX + optional `edge-tts` neural voiceover.

## 1. Environment Preflight

Verify the local toolchain first:

```bash
codepop doctor
# Or from a cloned CodePop repository:
node /path/to/codepop/bin/codepop.mjs doctor
```

Required for rendering: **Node.js >= 22** (minimum `>= 20`), **Chrome or Edge** (set `CODEPOP_BROWSER` to override path), and **ffmpeg**. Optional: **`edge-tts`** (`pip install edge-tts`) for neural voiceover (falls back cleanly to BGM + SFX if unavailable, or pass `--no-vo`).

## 2. Fast Bootstrap or Deep Repo Inspection

### Option A: 1-Command Auto-Bootstrap (`from-repo`)

Generate a validated, repo-tailored storyboard directly from any codebase:

```bash
codepop from-repo /path/to/repo --aspect 9:16 --lang auto --out storyboard.json
# Or generate AND render immediately:
codepop from-repo /path/to/repo --aspect 16:9 --theme sunset-arcade --render output/promo.mp4 --gif output/preview.gif --srt output/promo.srt
```

Then refine the generated JSON for maximum storytelling punch!

### Option B: Custom Storyboard Authoring

Never invent features, CLI flags, benchmarks, or screenshots. Before authoring:

1. Read `README.md`, `package.json` / `pyproject.toml` / `Cargo.toml` / `go.mod`, and core source files.
2. Locate real screenshots or illustrations in `assets/` or `docs/` if available.
3. Extract:
   - **3-second hook**: sharpest developer pain point or wow outcome.
   - **1 real install/run command** + realistic output lines (`terminal-pop`).
   - **1 real before/after code refactor** (`code-diff`) or **4-step workflow** (`timeline-steps`).
   - **3–5 core modules/files** (`bento-cards`) and **3–6 architecture nodes** (`vector-flow`).
   - **Final CTA**: install command + GitHub repo slug + badges (`cta-finale`).

## 3. Pacing, Audio & Visual Design Rules

- **Target 30–50 seconds** across **6–9 diverse scenes**. Avoid repeating the same scene type back-to-back.
- **Voiceover-first auto-timing**: keep each scene's `voiceover` crisp (~10–22 English words or ~14–32 Chinese chars, ~3–4.5s). CodePop trims `edge-tts` speech with HPF + gentle compression, expands scene durations upward in `0.25s` increments so speech never clips, and smoothly ducks BGM to ~`0.30`.
- **Timed SFX accents**: mix string entries (`"drop"`) with timed objects (`{ "time": 1.8, "type": "sparkle", "gain": 0.85 }`, offset in seconds from scene start). CodePop also adds subtle scene-aware auto-SFX (typing clicks, completion sparkles) when not explicitly timed.
- **Douyin / Reels 9:16 safe zones**: keep `caption` punchy (`<= 22` CJK chars or `<= 58` Latin chars) so the bottom karaoke bar stays 1–2 crisp lines above the bottom safe margin. Keep `code-diff` lines `<= 42` chars on `9:16` (`<= 62` on `16:9`).
- **Relative asset paths**: always reference local images relative to the storyboard JSON file (e.g. `assets/hero.jpg`). Never embed personal home paths or secrets.
- **Theme + BGM pairings**:
  - High-energy product / indie launch → `candy-pop` + `pop-128`
  - Late-night dev drama / cyber devtool → `cyber-neon` + `cyber-120`
  - Algorithm / architecture deep-dive → `chalk-3b1b` + `lofi-88`
  - Clean SaaS / Apple-style showcase → `studio-light` + `pop-128`
  - Retro-modern upbeat demo / game dev → `sunset-arcade` + `arcade-136`

## 4. Schema & All 12 Scene Types Reference

```json
{
  "meta": {
    "title": "Project Promo",
    "aspect": "9:16",
    "fps": 30,
    "theme": "candy-pop",
    "bgm": "pop-128",
    "voice": "en-US-AndrewNeural",
    "voiceRate": "+12%",
    "showCaptions": true,
    "showWaveform": true,
    "showProgress": true,
    "brand": "my-project"
  },
  "scenes": [
    {
      "id": "hook",
      "type": "hook-burst",
      "duration": 3.5,
      "transition": "none",
      "sfx": ["drop", { "time": 0.45, "type": "pop", "gain": 0.8 }],
      "voiceover": "Spoken narration for this scene.",
      "caption": "Short karaoke caption",
      "props": {}
    }
  ]
}
```

- **`aspect`**: `"9:16"` (`1080x1920`), `"16:9"` (`1920x1080`), `"1:1"` (`1080x1080`)
- **`theme`**: `"candy-pop"` | `"cyber-neon"` | `"chalk-3b1b"` | `"studio-light"` | `"sunset-arcade"`
- **`bgm`**: `"pop-128"` | `"cyber-120"` | `"lofi-88"` | `"arcade-136"` | `"none"`
- **`transition`**: `"pop-zoom"` | `"glitch"` | `"flash-drop"` | `"wipe-slide"` | `"none"`
- **`sfx`**: `"pop"`, `"boing"`, `"whoosh"`, `"drop"`, `"click"`, `"sparkle"`, `"ding"`, `"glitch"`, `"alarm"` (string or `{ "time": number, "type": string, "gain"?: number }`)
- **Recommended `edge-tts` voices**:
  - Chinese energetic male: `zh-CN-YunxiNeural` (`voiceRate: "+18%"`)
  - Chinese crisp female: `zh-CN-XiaoxiaoNeural` (`voiceRate: "+14%"`)
  - English upbeat male: `en-US-AndrewNeural` (`voiceRate: "+12%"`)
  - English crisp female: `en-US-AvaNeural` (`voiceRate: "+10%"`)

### Exact `props` for All 12 Scene Types

1. **`hook-burst`** — Opening kinetic headline + shockwave rings + floating stickers:
   `{ mood?: "alarm", badge, headline, subheadline, stickers: string[], image?, crop? }`
2. **`chat-clash`** — Q-bouncy alternating chat bubbles + reaction badges + chaos counter:
   `{ badge, title, chatTitle, messages: [{ side: "left"|"right", sender, text, avatar?, mood?: "confused"|"angry" }], reactions: string[], tags: string[], counter: { label, value, suffix } }`
3. **`terminal-pop`** — 3D glossy terminal typing command + colored log lines + success pill + confetti:
   `{ badge, title, windowTitle, prompt?, command, lines: (string | { text, type?: "success"|"warn" })[], success, confetti?: true }`
4. **`vector-flow`** — Manim-inspired SVG diagram with stroke-draw edges & glowing traveling energy beads:
   `{ badge, title, subtitle, nodes: [{ id, label, sub?, icon?, color? }], edges: [{ from, to, label? }] }`
5. **`bento-cards`** — Staggered 3D perspective-flipping cards + laser scanner + OK badges:
   `{ badge, title, subtitle, cards: [{ title, desc, tag?, icon?, accent? }] }`
6. **`before-after`** — Glowing animated wipe handle comparing Before vs After:
   `{ badge, title, image?, before: { label, items: string[], image?, crop? }, after: { label, items: string[], image?, crop? } }`
7. **`counter-surge`** — Rolling odometer metrics + animated SVG bar/sparkline chart + tags:
   `{ badge, title, subtitle?, metrics: [{ value, suffix?, prefix?, label }], bars: number[], tags: string[] }`
8. **`media-stage`** — Framed user artwork/screenshot with Ken Burns motion + floating callouts:
   `{ mood?: "alarm", badge, title, image, crop?: "full"|"left"|"right", callouts: [{ text, x: 0..1, y: 0..1 }], pills: string[] }`
9. **`kinetic-quote`** — High-impact manifesto phrases with highlighter brush sweeps:
   `{ badge, phrases: string[], author?, icons?: string[] }`
10. **`cta-finale`** — 3D floating project card + glowing typewriter command + badges + confetti:
    `{ badge, logo?, title, subtitle, command, badges: string[], repo, cta }`
11. **`code-diff`** — Animated IDE diff window: red `beforeLines` strike through while green `afterLines` spring-pop in with blinking cursor & summary pill:
    `{ badge?, title?, subtitle?, filename?, lang?, beforeLines: string[], afterLines: string[], summary? }`
12. **`timeline-steps`** — Glowing SVG roadmap spine (vertical on `9:16`, horizontal on `16:9`) lighting up milestone cards & checkmarks:
    `{ badge?, title?, subtitle?, steps: [{ step?, title, desc, icon?, accent? }] }` (up to 6 steps)

## 5. Validate, Inspect Stills, Then Render

Always verify visually before delivering the final MP4:

```bash
# 1. Validate schema & inspect timeline
codepop validate storyboard.json

# 2. Export 4–6 PNG stills across scenes and inspect every image!
codepop render storyboard.json --stills 1.5,6,12,18,24 --out output/stills

# Optional: Launch live Studio (keyboard scrub, beat waveform, live JSON editor, safe zones)
codepop preview storyboard.json --port 4321 --audio

# 3. Render final 9:16 and/or 16:9 MP4 + compact README highlight GIF + .srt subtitles
codepop render storyboard.json --aspect 9:16 --fps 30 \
  --out output/promo-9x16.mp4 \
  --gif output/promo-9x16.gif --gif-fps 10 --gif-width 360 \
  --srt output/promo-9x16.srt

codepop render storyboard.json --aspect 16:9 --fps 30 \
  --out output/promo-16x9.mp4 \
  --gif output/promo-16x9.gif --gif-fps 10 --gif-width 540 \
  --srt output/promo-16x9.srt
```

### Compact Highlight GIF vs Full GIF
- By default, `--gif` creates a **compact highlight reel GIF** (~1.5s sampled from every scene, palette-optimized at 96 colors, typically `< 4 MB` — ideal for GitHub READMEs!).
- Pass `--gif-full` when you want the entire video length exported as GIF.

### Final QA Checklist
- Zero blank frames, zero broken `<img>` tags, zero clipped/overlapping text in `--stills`.
- On `9:16`, captions and pills sit cleanly above the beat spectrum and inside Douyin/Reels safe margins.
- Verify the rendered MP4 has valid H.264 video + AAC audio (`ffprobe output/promo-9x16.mp4`) and `.srt` timestamps match the reflowed duration.
