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
