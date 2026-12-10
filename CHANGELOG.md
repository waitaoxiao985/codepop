# Changelog

All notable changes to CodePop are documented here.
This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.6.0] - 2026-12-10

### Added
- **Cinema worlds & look** (`src/web/cinema-look.mjs`): 5 worlds (`vibe-nocturne` / `vibe-gilded` / `vibe-fable` / `vibe-editorial` / `vibe-ink`) enabled with `meta.cinema: true` or tuned via `meta.cinema.world` + halation / grain / vignette / warm. Ships a cached room `plate`, a physical material kit (brass ring, paper texture, loupe, cutaway, silhouette, comet, bokeh, light shafts, starfield), a log-scale camera (`createLogCamera`) and 3 cinema caption styles (`cinema-serif` / `cinema-gilded` / `cinema-bilingual`).
- **Cross-scene transitions**: `dissolve` and `zoom-through` render the outgoing and incoming scenes together during the overlap (15 transitions total), kept in sync across the CDP player, WebCodecs player and Studio.
- **Beat-grid audio**: shared `createBeatGrid`; `meta.musicKey` (30 major/minor keys, default `F`) keeps instruments in key; `sfx[].rotate` cycles foley variants; `scene.hush` (`{ timeSec, durationSec? }` or an array) inserts digital-silence slots; 19 SFX types.
- **Anti-Slop QA**: `codepop audit <mp4> [--script <storyboard>] [--json] [--strict]` scores a render 0–100 and reports dark segments, freezes, single-frame pops, accent saturation `FLOOD`, 0–3 s `HOOK` quality and subtitle lint. `validate --strict` runs the subtitle linter on its own.
- **`render --det`**: renders 6–8 timestamps twice in shuffled order and fails unless every frame is byte-identical.
- Dual-aspect flagship sample `examples/vibe-paper-fold.json` (16:9 & 9:16) with `examples/scenes/vibe-paper-fold.mjs`, plus `tests/cinema-fusion.test.mjs`.

### Changed
- Voiceover ducking is now a strict **-10 dB** envelope under speech (0.08 s attack, 0.35 s release) with a +3 dB breath rebound in short pauses; external BGM follows the same envelope while `hush` windows stay digitally silent.
- Rewrote `skills/codepop/SKILL.md` as a director manual with 3 reference specs under `skills/codepop/references/`.

## [1.5.0] - 2026-12-10

### Added
- In-page **Canvas + WebCodecs H.264 render engine** (`--engine auto|cdp|webcodecs`, `src/webcodecs.mjs`, `src/web/canvas-scenes.mjs`, `src/web/webcodecs-player.html`): renders eligible scenes (`hook-burst`, `montage`, and pure Canvas/WebGL `custom` scenes) directly into a 2D/WebGL canvas compositor, encodes H.264 Annex-B in-page with automatic AVC Level selection (`avc1.640028` / `avc1.640033`), streams raw binary chunks (zero base64), and muxes into MP4 via `ffmpeg -c:v copy` (measured **145.2 fps** at `1080×2060`, cutting a 12 s render from `19.88 s` across 4 browsers to `5.42 s` on 1 browser). Automatically falls back to CDP under `--engine auto` when DOM scenes are present. Added `examples/webcodecs-speed-lab.json`.

## [1.4.1] - 2026-12-10

### Changed
- Locked the portrait (`9:16`) preset across schema, renderer, Studio, Player, and scene fallbacks to **`1080×2060`** (with proportional Douyin safe-zone scaling; `16:9` `1920×1080` and `1:1` `1080×1080` remain unchanged).

## [1.4.0] - 2026-12-10

### Added
- `type: "custom"` open DIY scene runtime (`src/web/custom-runtime.mjs`) supporting **WebGL GLSL fragment shaders** (auto-bound `u_time`, `u_globalTime`, `u_duration`, `u_progress`, `u_beat`, `u_bpm`, `u_resolution`, `u_accent`/`u_accent2`/`u_accent3`/`u_bg`, plus custom `uniforms`), **Canvas 2D** (`draw(g, ctx)`), and **DOM/SVG** (`render(ctx)` or inline `props.html`) in any combination, with `fullBleed`/`hideBg`/`hideFx`, built-in `ctx.kit`, safe relative `.mjs` validation, and Studio directory hot-reload. Added `examples/custom-lab.json` and `examples/custom-scenes/*.mjs`.

## [1.3.0] - 2026-12-10

### Added
- Beat-locked Rhythm Director: optional `meta.bpm` (20–300, drives both the beat grid and procedural BGM synth tempo), `meta.pace` (`calm` / `standard` / `rush`), `meta.cutOnBeat` (defaults to `false`; snaps handwritten durations to beat steps and rounds VO-stretched scenes upward to the next beat so narration never clips), `meta.beatOffset`, `scene.beats`, and weighted `montage` cards (`cards[].beats` / `cards[].weight` with proportional VO scaling). Added `examples/rhythm-lab.json`.
- `props.textMotion` deterministic typography animations (`"word-cascade"`, `"line-mask"`, or `{ unit, mask, stagger, delay, duration, y, scale, rotate, maxTotal }`) across `hook-burst`, `kinetic-quote`, `chapter-cover`, `montage` cards (reset per card), and all header-bearing scenes.
- `whip-pan`, `mask-wipe` and `zoom-blur` transitions, all driven by `timeSec` alone: a 0.2 s lateral pan with a sine-shaped motion blur, a hard-edged `clip-path` reveal, and a push-in that settles out of a 14 px defocus. `examples/transition-lab.json` demos all three in a 14.6 s 9:16 clip.

## [1.2.0] - 2026-12-09

### Added
- `codepop bench <storyboard> [--frames N] [--concurrency 1,2,4]`: samples frames across worker counts and reports median/p95 latency plus total capture throughput, so concurrency is tuned with data instead of guesswork.
- `--quality draft|standard|delivery` (and `renderVideo({ qualityPreset })`): three encode tiers for iteration, default output, and final delivery.
- `--gpu` to encode with a detected hardware H.264 encoder (`h264_nvenc` → `h264_qsv` → `h264_amf` on Windows, `h264_videotoolbox` on macOS, `h264_nvenc` → `h264_qsv` → `h264_vaapi` on Linux), falling back to `libx264` when none is available.
- `--browser-gpu auto|hardware|software` and `renderVideo({ browserGpu })`: hardware Chromium rendering with a one-shot software retry when a GPU launch fails. `auto` picks hardware on Windows/macOS and software on Linux/CI.
- One-command releases via `npm run release -- patch|minor|major|X.Y.Z`: the script bumps `package.json`, moves the changelog section, commits, tags, and pushes; `.github/workflows/release.yml` then publishes a GitHub Release from the matching changelog section.
- `scripts/bench-quality.mjs` to compare capture and encode variants (format, JPEG quality, concurrency) with per-frame timings and output sizes.
- `--supersample <1-2>` CLI flag (and `renderVideo({ supersample })`): renders pages at a higher device pixel ratio and downsamples with lanczos, so text and thin strokes stay crisp. Video renders default to `1.25`; stills always stay at the output resolution. Measured at 1080p/30fps: 1.25x costs ~2.1x render time, 1.5x costs ~2.7x. Pass `--supersample 1` to opt out.
- `flash` / `flash-burst` transitions for punchier scene cuts.
- `drawOn` stroke-growth primitive, used by the `hook-burst` and `cta-finale` scenes.
- `montage` scene type (requires a non-empty `props.cards` array) for multi-card rapid-cut sequences.
- `meta.chapterTag` HUD switch (default `false`) to overlay a chapter label without changing existing renders.

### Changed
- Frame capture now launches one browser process per capture worker instead of many pages inside a single browser. A single Chromium serializes CDP screenshots, so parallel pages used to make renders *slower*; measured on a 16-core RTX 4060 laptop, throughput went from 7.5 fps at one worker to 20.9 fps at four.
- Capture JPEG quality defaults to 90 instead of 100: 167 → 128 ms per 1350×2400 frame with no visible difference after H.264 encoding.
- `--concurrency auto` now resolves to a quarter of the CPU cores clamped to 2–4 workers (one browser each), replacing the previous fixed default of 4 pages in a single browser.
- End-to-end reference point: a 37 s 1080×1920 storyboard renders in about 46 s with `--gpu` on the machine above, down from several minutes.
- Caption `pill` style now highlights the full line at once instead of advancing word by word.
- Re-rendered the README showcase videos with v1.1 copy at 1.25x supersampling and pointed the download links at the `v1.1.0` release assets.
- Frame capture uses JPEG with the CDP `optimizeForSpeed` hint, producing ~15% smaller MP4s at the same CRF. PNG capture measured ~5x slower, so it stays opt-in.
- H.264 output uses CRF 16, `-tune animation`, and explicit bt709 VUI tags (`colorprim` / `transfer` / `colormatrix`) for cleaner gradients and correct color on players.
- Audio is normalized to -14 LUFS with a two-pass `loudnorm` (dynamic mode, falls back to single-pass on measurement failure) and encoded as 256 kbps AAC at 48 kHz.

### Fixed
- Clips shorter than 3 seconds no longer fail during audio encoding (loudnorm is skipped and no empty `-af` is emitted).

## [1.1.0] - 2026-12-09

### Added
- Five orthogonal visual styles, selectable via CLI/Studio `--style`: `kinetic-neon`, `swiss-editorial`, `neo-brutal`, `retro-crt`, `keynote-aurora`.
- Six new scenes plus scene-level layouts (`center`, `split-left`, `split-right`, `editorial`), bringing the scene library to 18.
- Five `from-repo` narrative templates (`launch-reel`, `deep-dive`, `release-notes`, `benchmark-battle`, `quick-tip`) on top of `auto`.
- Deterministic virtual cursor with per-keyframe camera push-in (`cursor` / `cameraZoom` / `cameraKeyframes`) for `device-mockup` and `media-stage`.
- `skills/codepop/SKILL.md` agent skill for repo-to-video workflows.

### Changed
- Source slimmed from 18,341 to 8,437 lines (-54%) with shared helpers extracted into `src/utils.mjs`; no public API changes.
- Studio header version chip and README badges now report `1.1.0`.

### Notes
- Backward compatible: storyboards authored for `1.0.0` render unchanged; new fields are optional.

## [1.0.0] - 2026-11-28

### Added
- Initial public release: zero-dependency Node.js kinetic video engine with 9:16 / 16:9 / 1:1 output, procedural beats, `edge-tts` voiceover auto-timing, browser Studio, and headless CDP rendering to MP4 / GIF / SRT.
