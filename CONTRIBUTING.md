# Contributing to CodePop

Thanks for helping make **CodePop** faster, cleaner, and more reliable for developers and AI agents!

## Core Invariants (Non-Negotiable)

1. **Zero npm dependencies**: `"dependencies"` in `package.json` must remain `{}`. Rely strictly on **Node.js ≥ 22** built-ins (ESM + native `WebSocket` / `node:test`) and system tools (`Chrome/Edge`, `ffmpeg`, optional `edge-tts`).
2. **100% deterministic rendering**: every frame in `src/v2/` and every film `render(timeSec, ctx, state)` must be a pure function of `timeSec` — never `Date.now()`, `Math.random()`, `performance.now()` on capture paths, or CSS `@keyframes` / `transition` / Web Animations API.
3. **Offline-first**: never introduce external CDN URLs, remote fonts, or network calls in `src/v2/stage.html`, `src/v2/sdk/*`, or bundled examples.
4. **Zero-legacy-import boundary**: `src/v2/` **must never import** anything from `src/legacy/`. Shared infrastructure (`src/browser.mjs`, `src/utils.mjs`, `src/audio/*`, `src/audit.mjs`, `src/webcodecs.mjs`) lives directly under `src/`.
5. **Neutral SDK discipline**: `src/v2/sdk/*` contains only style-agnostic atomic primitives (`motion`, `random`, `camera`, `layout`, `optics`, `rhythm`). Never add themes, fixed worlds, HUD widgets, or template bias to the SDK.
6. **Multi-aspect & safe zones**: `9:16` stays `1080×2060`, `16:9` is `1920×1080`, `1:1` is `1080×1080`. Respect platform safe zones (`douyin-9x16`, `reels-9x16`, `shorts-9x16`, `youtube-16x9`, `action-safe-90`, `title-safe-80`).

---

## v2 Code-First Architecture

All new development happens in `src/v2/` and the CLI/skill surface:

- `src/v2/film-loader.mjs` + `src/v2/node-loader.mjs` — ESM module loader & `codepop` specifier resolution (works both inside and outside the repo).
- `src/v2/stage.html` — isolated browser stage (`#codepop-stage`), objective DOM/SVG/canvas probes (`__CODEPOP_V2_PROBE__`), WebCodecs encoder bridge, and Studio v2 monitor (`?studio=1`).
- `src/v2/render.mjs` — styleframes, timestamped contact sheets, ordered `image2pipe` CDP video rendering, multi-browser pool, WebCodecs fast path, segmented resume, and Studio v2 hot-reload server.
- `src/v2/audio-timeline.mjs` — Audio-First multi-track mixing (`voiceover`, `file`, `sfx`), deterministic BS.1770 LUFS mastering (`audio.master`), post-master `silenceWindows`, and SRT export.
- `src/v2/check.mjs` — headless objective technical gate (`codepop check <film.mjs>`). Never add taste/aesthetic scoring here.
- `src/v2/sdk/*` — neutral atomic primitives re-exported from `src/v2/sdk/index.mjs`.
- `skills/codepop/` — bundled Director Skill and reference cards.

### Adding a Neutral SDK Helper

1. Place it in the matching module under `src/v2/sdk/` (`motion`, `random`, `camera`, `layout`, `optics`, `rhythm`) and re-export from `src/v2/sdk/index.mjs`.
2. Keep it pure, deterministic, zero-dependency, and style-agnostic.
3. Add unit tests in `tests/v2-sdk.test.mjs` and document it in `skills/codepop/references/stage-contract.md`.

### Adding a Built-in SFX

1. Add the name to `SFX_TYPES` and its deterministic synthesizer in `src/audio/synth.mjs`.
2. Add a test in `tests/v2-audio.test.mjs` and list it in `skills/codepop/references/stage-contract.md`.

---

## Legacy v1 Freeze Policy

The v1 JSON storyboard engine (`src/legacy/`, 20 preset scenes, 8 fixed worlds, `from-repo`, `examples/*.json`) is **frozen for backward compatibility**:

- Do **not** add new v1 scene types, themes, worlds, or JSON templates.
- Keep existing CLI paths (`validate`, `from-repo`, `.json` `render`/`preview`/`audit`) and thin re-exports working without regression.
- Only critical bug fixes or security/compatibility patches belong in `src/legacy/`.

---

## Performance & Encoding Defaults

- `--quality draft|standard|delivery` — `standard` is the default (`medium` / CRF 16); `draft` (`ultrafast` / CRF 28) is for iteration; `delivery` (`slow` / CRF 14) is for final exports. Use `--jpeg-quality <1-100>` for CDP capture JPEG quality.
- `--gpu` — hardware H.264 encoder (NVENC / QSV / AMF / VideoToolbox) with automatic `libx264` fallback.
- `--browser-gpu software|hardware|auto` — v2 capture defaults to `software` (SwiftShader) for byte-level determinism; `hardware` trades determinism for speed.
- `--concurrency auto|1-6` — multi-browser CDP worker pool; `auto` scales safely from CPU cores and frame count.
- `--engine auto|cdp|webcodecs` — `auto` picks in-page WebCodecs for pure Canvas/WebGL films (at `--supersample 1`) and explicitly falls back to CDP for DOM/SVG films.

---

## Local Verification Before Opening a PR

```bash
# 1. Syntax check CLI
node --check bin/codepop.mjs

# 2. Run objective technical gate on v2 examples
npm run check:examples

# 3. Validate all legacy v1 storyboards (backward-compatibility check)
npm run validate:examples

# 4. Run the full test suite (Node >= 22)
npm test

# 5. Visually inspect contact sheets when touching stage/render/SDK
node bin/codepop.mjs render examples/v2/product-craft/film.mjs --sheet 12 --out output/pr-sheet.png
```

---

## Release Process

Releases are cut from a clean `main` checkout with one command:

```bash
npm run release -- patch    # 2.0.0 -> 2.0.1
npm run release -- minor    # 2.0.0 -> 2.1.0
npm run release -- major    # 2.0.0 -> 3.0.0
npm run release -- 2.1.0    # explicit version, must be greater than current
```

Useful flags:

- `--dry-run` prints the planned version, changelog edit, and git commands without writing anything.
- `--skip-test` skips `npm test` (use only when the suite has just passed).

The script refuses to run on a dirty worktree, runs `npm test` (unless skipped), bumps `package.json`, and moves the `## [Unreleased]` content in `CHANGELOG.md` under a new `## [X.Y.Z] - YYYY-MM-DD` section while leaving a fresh empty `## [Unreleased]`. It then commits `chore(release): vX.Y.Z`, creates an annotated `vX.Y.Z` tag, and pushes `main` with `--follow-tags`.

Tag rule: every release tag is `v` plus the exact `package.json` version (for example `v2.1.0`). Never move or reuse a tag.

Pushing the tag triggers `.github/workflows/release.yml`, which extracts the matching `## [X.Y.Z]` section from `CHANGELOG.md` as the GitHub Release body.
