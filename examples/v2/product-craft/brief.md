# Brief — FOCUS / 一次勾选

- **Format**: 1920×1080 (16:9), 30fps, 12s, AAC UI foley.
- **Premise**: A precise product demo of a calm task app. One cursor, two completions, one command palette — craft shown through restraint, not spectacle.
- **Audience**: Product designers and developers who judge UI by spacing, weight and timing.
- **Visual language**: Warm greige ground with a fine dot grid, off-white app surface, ink typography, a single deep-green accent. Native HTML/CSS/SVG, no images, no external fonts. No purple/blue gradients, no glassmorphism.
- **Motion**: A physically sprung cursor (SDK `spring`), 78px task rows, a log-zoom camera push toward the command palette, a click ring, a progress bar that advances 1 → 2 → 3 of 5.
- **Sound**: UI foley only — ticks, clicks, a palette pop, a camera whoosh, a completion ding. An equalizer in the title bar is driven by `ctx.audioLevel`.
- **Red lines**: No overlapping text, no clipped labels, no CSS transitions/keyframes, no fake loading spinners. Every state change is a pure function of `t`.
- **Sign-off**: Contact sheet must show a clean UI at every sampled time, including the palette-open and detail-panel states.
