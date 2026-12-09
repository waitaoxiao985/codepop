# Changelog

All notable changes to CodePop are documented here.
This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- One-command releases via `npm run release -- patch|minor|major|X.Y.Z`: the script bumps `package.json`, moves the changelog section, commits, tags, and pushes; `.github/workflows/release.yml` then publishes a GitHub Release from the matching changelog section.
- `scripts/bench-quality.mjs` to compare capture and encode variants (format, JPEG quality, concurrency) with per-frame timings and output sizes.
- `--supersample <1-2>` CLI flag (and `renderVideo({ supersample })`): renders pages at a higher device pixel ratio and downsamples with lanczos, so text and thin strokes stay crisp. Video renders default to `1.25`; stills always stay at the output resolution. Measured at 1080p/30fps: 1.25x costs ~2.1x render time, 1.5x costs ~2.7x. Pass `--supersample 1` to opt out.
- `flash` / `flash-burst` transitions for punchier scene cuts.
- `drawOn` stroke-growth primitive, used by the `hook-burst` and `cta-finale` scenes.
- `montage` scene type (requires a non-empty `props.cards` array) for multi-card rapid-cut sequences.
- `meta.chapterTag` HUD switch (default `false`) to overlay a chapter label without changing existing renders.

### Changed
- Caption `pill` style now highlights the full line at once instead of advancing word by word.
- Re-rendered the README showcase videos with v1.1 copy at 1.25x supersampling and pointed the download links at the `v1.1.0` release assets.
- Frame capture now defaults to JPEG quality 100 and enables the CDP `optimizeForSpeed` hint: measured 157 → 171 ms/frame at 1080p while producing ~15% smaller MP4s at the same CRF. PNG capture measured ~5x slower, so it stays opt-in.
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
