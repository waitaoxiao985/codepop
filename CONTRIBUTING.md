# Contributing to CodePop

Thanks for helping make **CodePop** faster, livelier, and easier for developers and AI agents to use!

## Core Principles

1. **Zero npm dependencies**: `"dependencies"` in `package.json` must remain `{}`. Use Node.js built-ins and system tools (`Chrome/Edge`, `ffmpeg`, optional `edge-tts`).
2. **100% deterministic rendering**: every visual animation in `src/web/*` must be a pure function of `timeSec` (never `Date.now()`, `Math.random()`, or CSS `@keyframes`).
3. **Offline-first**: never add external font/CDN URLs in `player.html` or `studio.html`.
4. **Cross-aspect & Douyin-safe**: all scenes must look crisp in `9:16` (`1080x1920`), `16:9` (`1920x1080`), and `1:1` (`1080x1080`) without overlapping the beat visualizer or captions.

---

## How to Add a New Scene Type

1. **Register the type** in `src/schema.mjs` (`VALID_SCENE_TYPES`).
2. **Implement the renderer** in `src/web/scenes.mjs`:
   - Add the type name to `SCENE_TYPES`.
   - Write a pure `renderMyScene(ctx)` function using `spring.mjs` helpers (`spring`, `popScale`, `floatWave`, `wiggle`) and `getSafeFrame(width, height)`.
   - Wire it into `renderScene(ctx)`.
3. **Optional canvas FX**: hook celebratory sparkles/confetti into `src/web/player.html` if appropriate.
4. **Document & test**:
   - Add a scene coverage assertion in `tests/motion-cdp.test.mjs`.
   - Document its `props` in `skills/codepop/SKILL.md`, `README.md`, and `README.zh-CN.md`.

## How to Add a New Theme

1. Add the palette object to `THEMES` in `src/web/themes.mjs` (matching all keys: `bg`, `bgAlt`, `surface`, `surfaceStrong`, `text`, `muted`, `accent`, `accent2`, `accent3`, `danger`, `success`, `grid`, `glow`, `glow2`, `border`, `codeBg`, `shadow`, `confetti`).
2. Register the theme name in `src/schema.mjs` (`VALID_THEMES`) and `bin/codepop.mjs` (`VALID_THEMES`).
3. Verify contrast and visual polish in `codepop preview` across dark and light elements.

## How to Add a New Procedural BGM Style

1. Add the style key to `BGM_STYLES` and implement its deterministic synthesis pattern in `src/audio/synth.mjs`.
2. Register the style name in `src/schema.mjs` (`VALID_BGMS`) and `bin/codepop.mjs` (`VALID_BGMS`).
3. Verify stereo levels, 30 Hz `beatEnergy` envelope, and synthesis speed in `tests/schema-audio.test.mjs`.

---

## Local Verification Before Opening a PR

```bash
# 1. Syntax check CLI
node --check bin/codepop.mjs

# 2. Validate all bundled storyboards
npm run validate:examples

# 3. Run the full test suite
npm test

# 4. Spot-check keyframes visually when touching scenes or themes
node bin/codepop.mjs render examples/codepop-showcase.json --stills 1,6,12,18 --out output/pr-stills
```

---

## Release Process

Releases are cut from a clean `main` checkout with one command:

```bash
npm run release -- patch    # 1.1.0 -> 1.1.1
npm run release -- minor    # 1.1.0 -> 1.2.0
npm run release -- major    # 1.1.0 -> 2.0.0
npm run release -- 1.2.3    # explicit version, must be greater than the current one
```

Useful flags:

- `--dry-run` prints the planned version, changelog edit, and git commands without writing anything.
- `--skip-test` skips `npm test` (use only when the suite has just passed).

The script refuses to run on a dirty worktree, runs `npm test` (unless skipped), bumps `package.json`, and moves the `## [Unreleased]` content in `CHANGELOG.md` under a new `## [X.Y.Z] - YYYY-MM-DD` section while leaving a fresh empty `## [Unreleased]`. It then commits `chore(release): vX.Y.Z`, creates an annotated `vX.Y.Z` tag, and pushes `main` with `--follow-tags`.

Tag rule: every release tag is `v` plus the exact `package.json` version (for example `v1.2.3`). Never move or reuse a tag.

Pushing the tag triggers `.github/workflows/release.yml`. CI extracts the matching `## [X.Y.Z]` section from `CHANGELOG.md` as the release body (falling back to `See CHANGELOG.md` when no section is found) and creates the GitHub Release named after the tag.
