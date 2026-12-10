---
name: codepop
description: Inspect any software repository and direct bespoke, beat-synced 9:16 (Douyin/Reels/Shorts), 16:9 (YouTube/Bilibili/GitHub), and 1:1 motion-graphics videos, compact highlight GIFs, and .srt subtitles using the zero-dependency CodePop v1.1 engine (5 orthogonal styles, 5 themes, 5 narrative templates, 19 scenes). Use when creating project promo videos, launch reels, architecture explainers, release notes, or benchmark battles from a codebase.
---

# CodePop — Opus-Grade Repo-to-Video Skill (v1.1)

Turn any code repository into a tailored, spring-animated, beat-synced motion-graphics video using **CodePop** — zero npm dependencies, pure Node.js ESM + native Chrome/Edge CDP + 5 procedural copyright-free BGM tracks + 9 SFX + optional `edge-tts` neural voiceover.

## 1. Environment Preflight

Verify the local toolchain before generating or rendering:

```bash
codepop doctor
# Or directly from a cloned CodePop repo:
node /path/to/codepop/bin/codepop.mjs doctor
```

Required: **Node.js >= 22** (minimum `>= 20`), **Chrome or Edge** (`CODEPOP_BROWSER` overrides path), and **ffmpeg**. Optional: **`edge-tts`** (`pip install edge-tts`) for neural voiceover (falls back cleanly to BGM + SFX, or pass `--no-vo`).

## 2. CLI & Narrative Workflows (v1.1)

Never force every repository into a single cookie-cutter structure. Choose the right CLI entry and narrative template for the story you are telling.

### 2.1 Bootstrap from Any Repository (`from-repo`)

```bash
codepop from-repo [dir] \
  --template <auto|launch-reel|deep-dive|release-notes|benchmark-battle|quick-tip> \
  --style <kinetic-neon|swiss-editorial|neo-brutal|retro-crt|keynote-aurora> \
  --aspect <9:16|16:9|1:1> \
  --theme <candy-pop|cyber-neon|chalk-3b1b|studio-light|sunset-arcade> \
  --bgm <pop-128|cyber-120|lofi-88|arcade-136|none> \
  --lang <auto|en|zh> \
  [--out storyboard.json] [--render output/promo.mp4] [--force]
```

**Narrative Templates (`--template`):**
- `auto`: infers the strongest narrative template and style/theme pairing from repo signals.
- `launch-reel`: high-momentum product reveal (`hook-burst` → demo/UI → key capabilities → CTA).
- `deep-dive`: engineering & architecture walkthrough (`file-tree-tour`, `vector-flow`, `code-spotlight`).
- `release-notes`: version upgrade spotlight (`before-after`, `code-diff`, shipped highlights).
- `benchmark-battle`: opinionated comparison & speed proof (`comparison-table`, `leaderboard-race`, `counter-surge`).
- `quick-tip`: tight single-trick or CLI workflow reel (`terminal-pop`, `code-spotlight`, crisp CTA).

### 2.2 Scaffold, Render & Live Preview

```bash
# Scaffold a starter storyboard with an explicit template + style
codepop init promo.json --template launch-reel --style keynote-aurora --theme studio-light --aspect 16:9

# Launch live Studio (hot reload + live Theme, Style & Aspect switching + beat waveform + safe zones)
codepop preview storyboard.json --port 4321 --audio

# Render with runtime style/theme/aspect overrides
codepop render storyboard.json --style swiss-editorial --theme chalk-3b1b --aspect 16:9 --out output/promo.mp4

# Fast draft while iterating; full quality for the final cut
codepop render storyboard.json --quality draft --concurrency auto --out output/draft.mp4
codepop render storyboard.json --quality delivery --gpu --out output/promo.mp4

# Measure per-frame capture time before raising concurrency
codepop bench storyboard.json --frames 30 --concurrency 1,2,4,6
```

### Performance Flags (`render`)

| Flag | Values | Notes |
| :--- | :--- | :--- |
| `--quality` | `draft` \| `standard` \| `delivery` | `draft` = `ultrafast`/CRF 28, `standard` (default) = `medium`/CRF 16, `delivery` = `slow`/CRF 14. |
| `--gpu` | flag | NVENC / QSV / AMF / VideoToolbox hardware encoding; falls back to `libx264` when unavailable. |
| `--browser-gpu` | `auto` \| `hardware` \| `software` | `auto` (default): hardware on Windows/macOS, software on Linux/CI; failed `hardware` launch falls back to `software`. |
| `--engine` | `auto` \| `cdp` \| `webcodecs` | `auto` (default): automatically uses in-page WebCodecs H.264 Canvas engine (`100+ fps`, 1 browser, zero video re-encode) when every scene is Canvas/WebGL eligible (`hook-burst`, `montage`, or `custom` without DOM `render()`/`props.html`), falling back to `cdp` otherwise. |
| `--concurrency` | `auto` \| `1`–`24` | `auto` (default) = about a quarter of the CPU cores, clamped to 2–4; each worker gets its own browser process. |

### 2.3 Repo Inspection Discipline (Before Authoring)

Never invent features, CLI flags, metrics, or screenshots:
1. Read `README.md`, manifests (`package.json` / `pyproject.toml` / `Cargo.toml` / `go.mod`), changelog/releases, and core source files.
2. Locate real screenshots or diagrams in `assets/` or `docs/` if available.
3. Extract concrete evidence: real file paths, exact commands, observed stdout, real code diffs, benchmark numbers, and version diffs.

## 3. Orthogonal Aesthetic System (`meta`)

CodePop separates **color palette (`theme`)** from **visual grammar (`style`)**. Any of the 5 themes composes cleanly with any of the 5 styles, with optional fine-grained overrides.

| Axis | Allowed Values | Controls |
| :--- | :--- | :--- |
| `meta.theme` | `candy-pop` \| `cyber-neon` \| `chalk-3b1b` \| `studio-light` \| `sunset-arcade` | Color palette, surface polarity (light/dark), accent & confetti hues |
| `meta.style` | `kinetic-neon` \| `swiss-editorial` \| `neo-brutal` \| `retro-crt` \| `keynote-aurora` | Card chrome, border/shadow weight, radius, typography & motion vibe |
| `meta.bgPattern` *(optional)* | `grid` \| `dots` \| `aurora` \| `scanlines` \| `blueprint` \| `clean` | Background canvas texture override |
| `meta.captionStyle` *(optional)* | `pill` \| `subtitle-bar` \| `editorial` \| `sticker` \| `terminal` | Karaoke/subtitle bar chrome override |
| `meta.hudStyle` *(optional)* | `pill` \| `minimal` \| `editorial` \| `terminal` | Top brand/chapter HUD & waveform chrome override |

### Smart Pairing Matrix

| Project / Vibe | `theme` | `style` | `bgm` | Recommended `--template` |
| :--- | :--- | :--- | :--- | :--- |
| **Linear / Apple SaaS launch** | `studio-light` | `keynote-aurora` | `lofi-88` or `pop-128` | `launch-reel` |
| **Deep architecture / math / internals** | `chalk-3b1b` | `swiss-editorial` *(+ `blueprint`)* | `lofi-88` | `deep-dive` |
| **Hot take / comparison battle / benchmarks** | `sunset-arcade` | `neo-brutal` | `arcade-136` | `benchmark-battle` |
| **Hacker CLI tour / devtools** | `cyber-neon` | `retro-crt` | `cyber-120` | `quick-tip` or `deep-dive` |
| **Indie social pop / release hype** | `candy-pop` | `kinetic-neon` | `pop-128` | `launch-reel` or `release-notes` |

## 4. Anti-Slop & Opus-Grade Director Rules

Follow these rules strictly when authoring or refining storyboards:

1. **Never repeat one narrative skeleton**: pick intentionally among `launch-reel`, `deep-dive`, `release-notes`, `benchmark-battle`, `quick-tip`, or craft custom beats fitted to the repo.
2. **Never stack 4+ dense card scenes in a row**: insert a `chapter-cover` (`1.5–2.2s`) or `kinetic-quote` breather to reset visual pacing.
3. **Vary `scene.layout` across adjacent scenes**: alternate `"center"`, `"split-left"`, `"split-right"`, and `"editorial"` (especially in `16:9` and `1:1`) so two consecutive scenes never share the same silhouette.
4. **Ban generic AI filler copy**: strictly forbid empty slogans like `"Clean modular pipeline"`, `"Ready out of the box"`, or `"开启全新体验"`. Every headline, card, diff, and caption must cite real filenames, commands, numbers, benchmarks, or concrete diffs observed in the repo.
5. **Vary `transition` intentionally**: use all 13 transitions purposefully (`pop-zoom`, `glitch`, `flash-drop`, `flash`, `flash-burst`, `wipe-slide`, `whip-pan`, `mask-wipe`, `zoom-blur`, `iris-circle`, `curtain-split`, `blur-morph`, `none`) to match editorial cuts instead of spamming one effect everywhere. `whip-pan` (0.2s lateral blur) and `zoom-blur` read as real edits; `mask-wipe` reveals the next scene behind a hard edge.
6. **Pacing, Voiceover & Safe Zones**:
   - Target **30–50s** across **6–10 scenes** (including visual breathers).
   - Keep `voiceover` crisp (~10–22 EN words or ~14–32 ZH chars, ~3–4.5s). CodePop trims `edge-tts` speech, expands scene durations in `0.25s` steps so speech never clips, and ducks BGM to ~`0.30`.
   - Keep `caption` tight (`<= 22` CJK chars or `<= 58` Latin chars) for `9:16` Douyin/Reels safe zones. Keep code lines concise (`<= 42` chars on `9:16`, `<= 62` on `16:9`).
   - Reference local images relative to the storyboard JSON file (e.g. `assets/hero.png`); never embed personal paths or secrets.

## 5. Schema & All 19 Scene Types Reference

```json
{
  "meta": {
    "title": "Project Promo",
    "aspect": "16:9",
    "fps": 30,
    "theme": "studio-light",
    "style": "keynote-aurora",
    "bgPattern": "aurora",
    "captionStyle": "subtitle-bar",
    "hudStyle": "minimal",
    "bgm": "lofi-88",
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
      "layout": "center",
      "duration": 3.5,
      "transition": "iris-circle",
      "sfx": ["drop", { "time": 0.45, "type": "pop", "gain": 0.8 }],
      "voiceover": "Spoken narration citing real project facts.",
      "caption": "Short punchy caption",
      "props": {}
    }
  ]
}
```

- **`aspect`**: `"9:16"` (`1080x2060`), `"16:9"` (`1920x1080`), `"1:1"` (`1080x1080`)
- **`bgm`**: `"pop-128"` | `"cyber-120"` | `"lofi-88"` | `"arcade-136"` | `"none"`
- **Rhythm Director (`meta` & `scene`, all optional)**:
  - `meta.bpm` (`20..300`): overrides BGM synth tempo and beat grid (defaults to BGM's tempo, or `120` when `bgm: "none"`).
  - `meta.pace`: `"calm"` (2-beat snap, default 8 beats, `[1.0, 1.4, 2.0]` montage breathing) | `"standard"` (1-beat snap, default 6 beats, `[0.6, 1.0, 1.6]`) | `"rush"` (0.5-beat snap, default 4 beats, `[0.45, 0.7, 1.35]`). Setting `meta.pace` enables beat snapping unless `meta.cutOnBeat: false`.
  - `meta.cutOnBeat` (`boolean`, default `false`): snaps handwritten `scene.duration` to the beat grid; when VO stretches a beat-locked scene, `reflowTimeline` snaps **upward** to the next beat so speech never clips.
  - `meta.beatOffset` (`number >= 0`): shifts the cut grid by an offset in seconds.
  - `scene.beats` (`number > 0`): sets exact scene duration to `beats * 60 / bpm` (takes precedence over `scene.duration`).
- **`transition`** (all 13): `"pop-zoom"` | `"glitch"` | `"flash-drop"` | `"wipe-slide"` | `"whip-pan"` | `"mask-wipe"` | `"zoom-blur"` | `"iris-circle"` | `"curtain-split"` | `"blur-morph"` | `"flash"` | `"flash-burst"` | `"none"`
- **`scene.layout`**: `"center"` | `"split-left"` | `"split-right"` | `"editorial"` *(optional on all existing and layout-aware scenes)*
- **`props.textMotion`** *(optional on `hook-burst`, `kinetic-quote`, `chapter-cover`, `montage` / `cards[]`, and all header-bearing scenes)*: `"word-cascade"` | `"line-mask"` | `{ unit?: "word"|"line"|"char", mask?: boolean, stagger?: number, delay?: number, duration?: number, y?: number, scale?: number, rotate?: number, maxTotal?: number }` *(caps total stagger span at `maxTotal`, default `0.6s`)*
- **`sfx`**: `"pop"`, `"boing"`, `"whoosh"`, `"drop"`, `"click"`, `"sparkle"`, `"ding"`, `"glitch"`, `"alarm"` (string or `{ "time": number, "type": string, "gain"?: number }`)
- **Recommended `edge-tts` voices**: `zh-CN-YunxiNeural` (`+18%`), `zh-CN-XiaoxiaoNeural` (`+14%`), `en-US-AndrewNeural` (`+12%`), `en-US-AvaNeural` (`+10%`)

### Exact `props` for All 20 Scene Types

*(Existing 12 scenes also accept optional `scene.layout`.)*

1. **`hook-burst`** — Opening kinetic headline + shockwave rings + floating stickers:
   `{ mood?: "alarm", badge, headline, subheadline, stickers: string[], image?, crop? }`
2. **`chat-clash`** — Alternating chat bubbles + reaction badges + counter:
   `{ badge, title, chatTitle, messages: [{ side: "left"|"right", sender, text, avatar?, mood?: "confused"|"angry" }], reactions: string[], tags: string[], counter: { label, value, suffix } }`
3. **`terminal-pop`** — Glossy terminal typing command + colored logs + success pill + confetti:
   `{ badge, title, windowTitle, prompt?, command, lines: (string | { text, type?: "success"|"warn" })[], success, confetti?: true }`
4. **`vector-flow`** — Stroke-draw SVG architecture graph with traveling energy beads:
   `{ badge, title, subtitle, nodes: [{ id, label, sub?, icon?, color? }], edges: [{ from, to, label? }] }`
5. **`bento-cards`** — Staggered 3D flipping feature cards + laser scanner + OK badges:
   `{ badge, title, subtitle, cards: [{ title, desc, tag?, icon?, accent? }] }`
6. **`before-after`** — Animated wipe handle comparing Before vs After:
   `{ badge, title, image?, before: { label, items: string[], image?, crop? }, after: { label, items: string[], image?, crop? } }`
7. **`counter-surge`** — Rolling odometer metrics + animated SVG bar/sparkline chart + tags:
   `{ badge, title, subtitle?, metrics: [{ value, suffix?, prefix?, label }], bars: number[], tags: string[] }`
8. **`media-stage`** — Framed screenshot/artwork with Ken Burns motion, optional Screen Studio cursor zoom + callout pins:
   `{ mood?: "alarm", badge, title, image, crop?: "full"|"left"|"right", cursor?: boolean, cameraZoom?: boolean, cameraKeyframes?: [{ time?, x: 0..1, y: 0..1, zoom?, click?, hold?, label? }], callouts: [{ text, x: 0..1, y: 0..1 }], pills: string[] }`
9. **`kinetic-quote`** — High-impact manifesto phrases with highlighter brush sweeps (strong breather scene):
   `{ badge, phrases: string[], author?, icons?: string[] }`
10. **`cta-finale`** — Floating project card + typewriter install command + badges + confetti:
    `{ badge, logo?, title, subtitle, command, badges: string[], repo, cta }`
11. **`code-diff`** — Animated IDE diff: red `beforeLines` strike through while green `afterLines` spring-pop in:
    `{ badge?, title?, subtitle?, filename?, lang?, beforeLines: string[], afterLines: string[], summary? }`
12. **`timeline-steps`** — Glowing SVG roadmap spine lighting up milestone cards & checkmarks (up to 6 steps):
    `{ badge?, title?, subtitle?, steps: [{ step?, title, desc, icon?, accent? }] }`
13. **`comparison-table`** — Multi-column matrix with check/boolean/toned cells & optional winning column highlight:
    `{ badge?, title, subtitle?, layout?, columns: [{ label, accent?, winner? }], rows: [{ feature, values: (string|boolean|{ text, tone? })[] }], footnote? }`
14. **`file-tree-tour`** — Interactive repo directory tree with highlighted path + optional side code preview:
    `{ badge?, title, subtitle?, layout?, rootName?, items: [{ path, kind?: "dir"|"file", depth?, desc?, highlight?, tag? }], activeIndex?, codePreview?: { filename, lines: string[] } }`
15. **`device-mockup`** — Browser/phone/desktop hardware frame with URL bar, image or text lines, callout pins, scroll preview & optional Screen Studio virtual cursor + local camera zoom:
    `{ badge?, title, subtitle?, layout?, device?: "browser"|"phone"|"desktop", url?, image?, crop?, headline?, lines?: string[], cursor?: boolean, cameraZoom?: boolean, cameraKeyframes?: [{ time?, x: 0..1, y: 0..1, zoom?, click?, hold?, label? }], callouts?: [{ label, x, y }], scrollPreview?: boolean }`
16. **`code-spotlight`** — Multi-beat source code walkthrough spotlighting specific `[fromLine, toLine]` ranges:
    `{ badge?, title, subtitle?, layout?, filename?, lang?, lines: string[], spotlights: [{ fromLine, toLine, title, desc }] }`
17. **`leaderboard-race`** — Animated horizontal bar race comparing benchmarks, latency, or scores:
    `{ badge?, title, subtitle?, layout?, unit?, items: [{ label, value, max?, tag?, winner?, color? }], footnote? }`
18. **`chapter-cover`** — Minimalist editorial section divider / visual breather (ideal at `1.5–2.2s` between dense blocks):
    `{ chapter?: string|number, kicker?, title, subtitle?, ruleText? }`
19. **`montage`** — Hard-cut style-card montage (`poster` / `neon` / `film`) with optional per-card beat/weight rhythm:
    `{ cards: [{ title, subtitle?, kind?: "poster"|"neon"|"film", accent?, beats?: number, weight?: number, textMotion? }] }` *(if cards specify `beats` and the scene omits `duration`/`beats`, scene duration auto-sums `cards[].beats`; if VO stretches the scene, card durations scale proportionally to preserve breathing density)*
20. **`custom`** — Open DIY tri-modal escape hatch combining **WebGL GLSL Shader**, **Canvas 2D**, and **DOM (HTML/SVG)** in any combination, while inheriting CodePop's beat grid, BGM/SFX, `edge-tts` VO reflow, 13 transitions, captions, and HUD:
    `{ module?: "./scenes/hero.mjs", html?: string, fragmentShader?: string, fullBleed?: boolean, hideBg?: boolean, hideFx?: boolean, uniforms?: Record<string, number | number[]>, kicker?: string }`
    - **External `.mjs` exports** (all optional, combinable): `export const fragmentShader = '...'` (or `export function shader(ctx)`), `export function uniforms(ctx)`, `export function draw(canvasCtx, ctx)`, `export function render(ctx)` (returns HTML/SVG). Studio watches referenced `.mjs` directories for live hot reload.
    - **Auto-bound WebGL uniforms**: `u_time` (`lt`), `u_globalTime` (`timeSec`), `u_duration`, `u_progress`, `u_beat`, `u_bpm`, `u_resolution` (`vec2`), `u_accent`/`u_accent2`/`u_accent3`/`u_bg` (`vec3`), plus `varying vec2 v_uv`.
    - **Built-in `ctx.kit`**: `{ clamp, lerp, remap, easeOutCubic, easeInOutCubic, spring, popScale, floatWave, wiggle, seededRandom, escapeHtml, alphaColor, resolveAsset, renderIcon, renderSparkleStar, renderStyleTag, renderCardFrame, renderMotionText, renderHandCircle, renderHandUnderline, hexToRgb01 }`.
    - **Determinism rule**: every custom scene MUST be a pure function of `ctx.lt` / `ctx.timeSec` / `ctx.beat` — NEVER use `Date.now()`, `Math.random()`, `requestAnimationFrame`, or CSS `@keyframes`. See `examples/custom-lab.json`.

## 6. Validate, Inspect Stills, Then Render

Always verify visually before delivering the final MP4:

```bash
# 1. Validate schema & inspect timeline
codepop validate storyboard.json

# 2. Export PNG stills across scenes and inspect every frame
codepop render storyboard.json --stills 1.5,6,12,18,24 --out output/stills

# Optional: Launch live Studio to audition Theme + Style + Aspect interactively
codepop preview storyboard.json --port 4321 --audio

# 3. Render final MP4 + compact README highlight GIF + .srt subtitles
codepop render storyboard.json --aspect 9:16 --style kinetic-neon --fps 30 \
  --out output/promo-9x16.mp4 \
  --gif output/promo-9x16.gif --gif-fps 10 --gif-width 360 \
  --srt output/promo-9x16.srt

codepop render storyboard.json --aspect 16:9 --style swiss-editorial --fps 30 \
  --out output/promo-16x9.mp4 \
  --gif output/promo-16x9.gif --gif-fps 10 --gif-width 540 \
  --srt output/promo-16x9.srt
```

### Compact Highlight GIF vs Full GIF
- Default `--gif` builds a **compact highlight reel GIF** (~1.5s sampled from every scene, 96-color palette, typically `< 4 MB` for READMEs).
- Pass `--gif-full` to export the entire video duration as a GIF.

### Final QA Checklist
- Zero blank frames, broken `<img>` tags, `NaN`/`undefined` artifacts, or clipped/overlapping text in `--stills`.
- Adjacent scenes vary in `scene.layout` and never stack 4+ dense card scenes without a `chapter-cover` or `kinetic-quote` breather.
- On `9:16`, captions and pills sit cleanly above the beat spectrum and inside Douyin/Reels safe margins.
- Verify H.264 video + AAC audio (`ffprobe output/promo-9x16.mp4`) and confirm `.srt` timestamps match the reflowed duration.
