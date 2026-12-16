# Changelog

All notable changes to CodePop are documented here.
This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.4.3] - 2026-12-16

- Fix Windows CI tests: npm.cmd spawn for pack test, platform-resolved cache path assertion.

## [2.4.2] - 2026-12-16

- Fix Windows CI: validate-examples imports examples via file:// URL (ERR_UNSUPPORTED_ESM_URL_SCHEME on D:\ paths).

## [2.4.1] - 2026-12-16

### Fixed
- **Dual import names**: `'codepop'` and `'@waitaoxiao985/codepop'` (incl. `/sdk`) resolve to the bundled SDK in Node, the browser stage importmap, and provenance fingerprinting; external films need no `node_modules`.
- **First-frame golden check**: reference styleframe no longer draws the safe-zone guide overlay (layout zone unchanged), avoiding false mismatches on portrait films.
- **Doc commands**: install/npx instructions use the scoped npm name everywhere, guarded by `scripts/check-doc-commands.mjs` in CI.

### Added
- **Bootstrap hardening**: packument `dist.tarball` + SHA-512 integrity verification, 15s fetch timeouts, registry resolution (`CODEPOP_NPM_REGISTRY` → `npm_config_registry` → `~/.npmrc`), tar path-traversal/symlink rejection, executable bin chmod.
- **Read-only install safety**: runtime writes stay in tmpdir/home/cwd/`--out`; regression test runs doctor/init/install-skill from a read-only package copy.
- **Real-machine bench** (`scripts/bench-real-machine.mjs`) and OIDC trusted-publishing workflow (tag-triggered, provenance, auto GitHub Release).

## [2.4.0] - 2026-12-16

### Added
- **First-frame golden check**: `audit --film` captures an independent styleframe(t=0) and pixel-compares it with MP4 frame 0 (MAE/PSNR/4x4-block MAE, tolerances by render quality from the sidecar; `--no-first-frame-check` to skip). Wrong-first-frame now fails the gate instead of shipping.
- **Three new examples** (`examples/v2/manifest.json`): douyin-data-panel (safe zone + cuesSrc), desktop-sim (DOM window/typing/cursor), cover-card (single-frame cover). `validate:examples` now checks example contracts, determinism, and docs/manifest drift.
- **npm publish readiness**: `publishConfig`, `prepublishOnly` gate (tests + examples + `verify:pack`), pack whitelist verified (zero deps, no media, skill version sync). Skill bootstrap now fetches the npm tarball first (pure-JS ustar extract, no git/tar needed; `CODEPOP_NPM_REGISTRY` mirror, `CODEPOP_BOOTSTRAP_SOURCE=git` to force clone) with git clone fallback.

### Notes
- HeadlessExperimental.beginFrame evaluated and rejected: unsupported in system Chrome `--headless=new`, conflicts with the multi-worker CDP pool; settle + first-frame gate covers the risk.

## [2.3.0] - 2026-12-16

### Added
- **CLI `--json` envelope (all commands)**: stdout carries exactly one `{schemaVersion, command, ok, version, durationMs, data, warnings, errors}` document; human logs go to stderr. Unknown command exits 2 with a JSON error. `pipeline.mjs` now parses envelopes instead of scraping logs.
- **Provenance sidecars (anti-stale delivery)**: render stamps `<out>.mp4.codepop.json` (film input-graph hash covering submodules/audio/cuesSrc, render params, artifact SHA-256). `audit --film` verifies it (`STALE_ARTIFACT` / `ARTIFACT_MODIFIED` errors, `SIDECAR_MISSING` warning, `--strict-provenance` / `--no-provenance`). Segmented resume validates a fingerprint stamp and clears stale segments instead of splicing old frames.
- **External subtitles `cuesSrc`**: `audio.cuesSrc` or per-track `cuesSrc` loads SRT/VTT/JSON (incl. Whisper segments) in Node, offsets by track start, wins over TTS cues; dirty-format tolerant, `CUE_BEYOND_DURATION` warning.

### Changed
- **WebCodecs fallback contract**: only `--engine auto` falls back to CDP (reported as `engineFallback`); explicit `--engine webcodecs` now hard-fails with `WEBCODECS_DISQUALIFIED` instead of silently switching engines.

## [2.2.0] - 2026-12-16

### Fixed
- **Flash frames (scene bleed / dark flash / wrong first frame)**: CDP capture now waits for compositor settle (double rAF + pending images/fonts, `--no-settle` to opt out), the probe page is never reused as a capture worker, each worker discards one warmup capture, and `delivery` quality disables screenshot `optimizeForSpeed`.
- **Audit pop detection**: replaced mean-luma spikes with 8x8 block structural MAD on aspect-aware thumbnails — catches same-brightness scene bleed, partial darkening, and first/last-frame flashes; intentional flash cuts declared via `meta.cuts` (or `--allow-ranges`) are exempt. `render --audit` gained `--audit-profile` / `--allow-ranges` passthrough.

### Added
- **Self-bootstrapping Skill** (`skills/codepop/scripts/`): `bootstrap.mjs` locates the engine (`CODEPOP_HOME` → in-repo → PATH → cached clone pinned to the skill `VERSION`), `codepop.mjs` wrapper forwards the full CLI without a PATH install, and `pipeline.mjs` runs check → render → audit with one JSON summary. `install-skill` now stamps `.codepop-skill.json`, auto-updates stale installs, and detects Muse's `~/workspace/custom-skills`. Skill description gained Chinese triggers + non-goals, workflow split into quick/director/douyin/desktop profiles, plus a QA playbook (flash frames / safe zone / stale deliverables).

### Changed
- **Safe zone on by default**: `ctx.safeZone` is always populated (CLI `--safe-zone` > `meta.safeZone` > `meta.platform` > frame-shape preset; `--safe-zone none` / `meta.safeZone: false` opts out). Styleframes/contact sheets draw the guide, MP4s never do. `check` probes Canvas-drawn text against the safe zone, accepts `--times`, and auto-samples cue boundaries. `init` gained `--aspect 3:4|4:3` and its starter lays out inside the safe zone.

## [2.1.0] - 2026-12-14

### Added
- **External `import 'codepop'` & Nested Hot Reload** (`src/v2/node-loader.mjs`): zero-dep Node 22 ESM resolve hook so films outside the repo resolve `'codepop'` / `'codepop/sdk'` and reload nested relative sub-modules cleanly.
- **Audio-First Mastering & TTS Reliability** (`src/v2/audio-timeline.mjs`, `src/audio/voiceover.mjs`, `src/audio/synth.mjs`): declarative `audio.master` (`gainDb`, pure-JS ITU-R BS.1770 `targetLufs`, `truePeakDb`) preserving exact digital zero inside `audio.silenceWindows`, SHA-256 TTS disk cache + 3× backoff retry + 3-worker pool, O(N + M log M) ducking, 64 KB streaming WAV, `file` track `offset`/`loop`/`fadeIn`/`fadeOut`, and `formatSrt(cues)` (`--srt`).
- **Studio v2 Pro Lightweight Monitor** (`src/v2/stage.html`): auto-fit viewport scaling (`Fit`/`50%`/`100%`/`Fill`), flex bottom bar, aspect-aware safe-zone presets (`youtube-16x9`, `action-safe-90`, `title-safe-80`, `douyin`, `reels`, `shorts`) with visible `#codepop-label`, Loop (`L`), playback speed, frame counter, `?` shortcut legend, mute/volume + audio waveform strip, clickable cues, collapsible Live Probe drawer, `film.unmount?.()` + `WEBGL_lose_context`, and SSE-first startup syntax-error recovery.
- **Neutral SDK Primitives** (`src/v2/sdk/`): CJK-aware `wrapText` (with kinsoku), `measureTrackedText`/`fillTrackedText`, `smoothstep`/`progress`/`envelope`/`createTimeline`/`createWaypointTrack`, `parseColor`/`mixColor`/`withAlpha`, `createCameraTrack`/`toCssTransform`, and 16:9 safe-zone presets.
- **Unified Quality Gates & Audio QA** (`src/v2/check.mjs`, `src/audit.mjs`): unified `{ ok: errors === 0, profile, issues, summary }` contract and CLI exit codes, pure-JS PCM audio gates in `check`, ffmpeg audio QA + `audit --film <film.mjs>` + `render --audit` + `--allow-ranges`, plus comprehensive negative/E2E test suites (`171/171`).
- **Hardened CI & Release Gates** (`.github/workflows/ci.yml`, `.github/workflows/release.yml`, `scripts/release.mjs`): 3-OS Node 22 matrix, recursive `.mjs` syntax scan, zero-dep + `< 2 MB` `npm pack` assertion, Ubuntu real Chromium/ffmpeg E2E, and v2 mode in `scripts/bench-quality.mjs`.

### Changed
- **v2 Dual Rendering Engines** (`src/v2/render.mjs`, `src/webcodecs.mjs`, `src/browser.mjs`, `src/utils.mjs`): WebCodecs dynamic timeout + zombie-page teardown + 1 MiB chunk batching + multi-timestamp eligibility probe; CDP `image2pipe` streaming + multi-browser pool + post-`-i` bitexact + BT.709 + unified 48kHz AAC + worker crash respawn + segmented `--resume-dir` checkpointing; HTTP `Range/206` & `realpathSync` symlink guard + loopback 403/413 POST bounds; Windows `taskkill /T /F` child-tree cleanup & SwiftShader software WebGL flags.
- **v2-First CLI & Packaging** (`bin/codepop.mjs`, `package.json`, `.npmignore`, `skills/codepop/`, docs): `engines.node >= 22.0.0`, `npm pack` shrunk from ~278 MB to ~0.50 MB, `codepop init` defaults to v2 `film.mjs` + `brief.md` (`--legacy`/`.json` preserved), unified `--quality` + `--jpeg-quality` + `--concurrency auto` + `--det`/`--srt`/`--audit`, Director Skill delivery loop & 23-SFX catalog.

## [2.0.0] - 2026-12-11

### Code-First

#### Added
- **Code-First film contract**: a film is an ESM `film.mjs` exporting `meta`, `mount(root, ctx)`, `render(t, ctx, state)` and optional `audio`. Native DOM, SVG, Canvas 2D and WebGL share one stage; any width/height; 9:16 stays 1080×2060.
- **Neutral SDK** (`src/v2/sdk/`): motion (springs/easing/waves/noise), seeded random, log-zoom camera, layout/safe-zone helpers, paper/film optics, rhythm math. No fixed worlds, HUDs or genre presets.
- **Audio-first timeline** (`src/v2/audio-timeline.mjs`): voiceover/file/SFX tracks, word-level `ctx.cues` from `edge-tts`, deterministic 30 Hz `ctx.audioLevelAt(t)`, ducking, lossless float mix, AAC in the MP4.
- **Technical gate** (`codepop check <film.mjs> [--json] [--samples N] [--det]`): headless sampling with structured `{code, severity, t, times, message, fix}` issues — JS/console errors, NaN/Infinity styles, CSS keyframes/transitions, clipped/overflowing text, blank/flat frames, optional determinism.
- **Audit profiles**: `codepop audit` defaults to `--profile technical` (dark/frozen/pops); `--profile douyin-knowledge` (alias `douyin`) preserves FLOOD / HOOK / STATIC_OVER_3S / SEAM / subtitle lint. A supplied `--script` without an explicit profile keeps the old behavior.
- **Studio v2**: `codepop preview <film.mjs>` with recursive hot reload (`film.mjs` + `scenes/`), ESM cache-busting, per-frame scrub, cue timeline, live audio, safe zones (none/douyin/reels/shorts) and styleframe PNG export.
- **WebCodecs v2**: pure Canvas/WebGL films encode H.264 in-page (software-preferred) and mux with AAC; DOM/SVG films or failed encodes fall back to CDP with an explicit reason.
- **Two flagship samples**: `examples/v2/swiss-editorial/` (1080×2060 Canvas editorial) and `examples/v2/product-craft/` (1920×1080 native DOM/SVG product demo), each with `brief.md`, `film.mjs`, styleframes, contact sheet and MP4.
- **Docs**: v2-first `README.md` (Chinese, primary) / `README.en.md`, refreshed `CONTEXT.md`, `tests/v2-stage4.test.mjs`.

#### Changed
- `codepop render` and `codepop preview` accept `.mjs` films; `.json` storyboards keep the v1 path.
- `--det` is strict byte equality for pure-canvas films; DOM films use a tight compositor-noise budget (≤8 channel levels, ≤0.02% of pixels) because Chrome's dirty-tile repaint is not byte-stable across seek histories.
- CLI adds `check`, `styleframe`, `--profile`, `--engine`, `--safe-zone`.

#### Legacy
- v1 presets, fixed worlds, physics toys and `from-repo` moved to `src/legacy/`; old paths are thin re-exports and the v1 static servers serve `/legacy/`. `src/v2/` has zero dependency on `src/legacy/`.
- All v1 CLI paths, 8/8 `validate:examples` storyboards and the existing test suite remain green.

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
