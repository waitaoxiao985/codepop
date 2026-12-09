# Changelog

All notable changes to CodePop are documented here.
This project follows [Semantic Versioning](https://semver.org/).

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
