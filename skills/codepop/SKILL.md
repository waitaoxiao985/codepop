---
name: codepop
description: Unified Opus 5.5 / Douyin #Vibe知识大赏 cinema-grade video director powered by the zero-dependency CodePop engine (pure Node.js ESM + native Chrome/Edge CDP & 100–145+ fps WebCodecs Canvas + 5 Cinema Worlds + dual-aspect 16:9 & 9:16 + beat-grid procedural/external BGM, in-key instruments, foley rotation, hush slots, edge-tts -10dB smart ducking, and Anti-Slop audit). Mode A — Repo Promo / Launch Reels / Architecture Explainers (9:16, 16:9, 1:1). Mode B — Dual-Aspect Vibe Knowledge Films (16:9 horizontal feature & 9:16 Douyin feed, Voiceless Beat-Locked MV or Narrated Cinema Explainer).
---

# CodePop — Unified Opus-Grade Video Director Skill

Direct deterministic, cinema-grade motion-graphics videos and **抖音「#Vibe知识大赏 / Opus 5.5」** knowledge films using **CodePop** — **zero npm dependencies**, pure Node.js ESM, native **100–145+ fps WebCodecs Canvas** with full **CDP & Studio parity**, **5 Cinema Worlds**, native **`16:9` & `9:16` (1080×2060)** safe-zone responsiveness, beat-grid audio synthesis (`musicKey` in-key notes, `rotate` foley, `hush` silence slots, `-10dB` smart VO ducking, `--sfx-only` dual export), and automated Anti-Slop QA (`validate` linter, `--det`, `--sheet`, `--motion`, `audit --script`).

---

## 0. Choose Mode, Aspect & Audio Flow First (路由决策)

### 0.1 Content Mode Router
| Mode | Best For | Aspect & Engine | Playbook |
| :--- | :--- | :--- | :--- |
| **Mode A — Repo Promo & Dev Reels** *(代码仓宣传片 / 发布短片 / 架构拆解)* | GitHub launch reels, README promos, CLI demos, release notes, architecture tours, benchmark battles | `9:16` (`1080×2060`) / `16:9` (`1920×1080`) / `1:1` (`1080×1080`) | Sections **1–5** below |
| **Mode B — Vibe Knowledge Film** *(抖音 #Vibe知识大赏 / Opus 5.5 知识电影 / 深度视觉科普)* | Concept explainers, math/CS/physics/history/psychology/philosophy films where physical visuals enact every line | **Native `16:9` (`1920×1080`)** *(横屏精选/B站/YT)* **OR `9:16` (`1080×2060`)** *(抖音竖屏流，自动避让顶部 12%/底部 22%/右侧 14%)* | Section **6** below + **MUST read** [`visualization-craft.md`](references/visualization-craft.md), [`vibe-film-director.md`](references/vibe-film-director.md) & [`cinema-worlds.md`](references/cinema-worlds.md) |

### 0.2 Dual Audio-Visual Flow (双声画模式 — 两者皆支持 `16:9` & `9:16`)
1. **无旁白纯音效卡点 MV 流 (Voiceless SFX-Only Flow — 抖音默认首选)**：无配音、**严禁默认加自制合成音乐，默认 `bgm: "none"` + `bpm: 112.5`**（导出音轨只保留干净的物理拟音与交互音效，发抖音直接套平台官方热曲享活动流量、零版权风险；引擎内置**静音视觉节拍时钟**，无音乐时仍按 `112.5 BPM` 驱动监视器频谱、`BEAT xx/yy` 与画面卡点）+ `meta.snapSubtitlesToBeat: true` 电影字幕（留 **26–42%** 无字幕呼吸时间）；如本地需合成完整版可显式传入 `meta.bgmFile` 外挂授权热曲或使用 `--no-bgm` 强制剥离任意分镜音乐。
2. **磁性旁白解说流 (Narrated Cinema Explainer Flow)**：`edge-tts`（推荐 `zh-CN-YunxiNeural` / `zh-CN-XiaoxiaoNeural` / `en-US-AndrewNeural`）+ 引擎自动 **-10 dB 智能呼吸 Ducking**（快压慢放、停顿回弹 2–4 dB）+ **屏幕大字关键词 ≤ 8 汉字/组（同屏 ≤ 2 组）** + 精简字幕。

---

## 1. Environment Preflight

```bash
codepop doctor
# Or directly from a cloned repo:
node /path/to/codepop/bin/codepop.mjs doctor
```

Required: **Node.js >= 22** (min `>= 20`), **Chrome or Edge** (`CODEPOP_BROWSER` overrides path), and **ffmpeg**. Optional: **`edge-tts`** (`pip install edge-tts`) for neural voiceover (falls back cleanly to BGM + SFX, or pass `--no-vo`).

---

## 2. Mode A — Repo Promo & Dev Reels CLI Workflows

### 2.1 Bootstrap from Any Repository (`from-repo`)
```bash
codepop from-repo [dir] \
  --template <auto|launch-reel|deep-dive|release-notes|benchmark-battle|quick-tip> \
  --style <kinetic-neon|swiss-editorial|neo-brutal|retro-crt|keynote-aurora> \
  --aspect <9:16|16:9|1:1> \
  --theme <candy-pop|cyber-neon|chalk-3b1b|studio-light|sunset-arcade> \
  --bgm <none|pop-128|cyber-120|lofi-88|arcade-136|ambient-drone|vibe-112>  --no-bgm \
  --lang <auto|en|zh> \
  [--out storyboard.json] [--render output/promo.mp4] [--force]
```

**Narrative Templates:** `auto` (inferred from repo signals) | `launch-reel` (product reveal) | `deep-dive` (architecture/code tour) | `release-notes` (before/after + diff) | `benchmark-battle` (tables + leaderboard race) | `quick-tip` (tight CLI trick).

**Repo Inspection Discipline:** Never invent features, CLI flags, benchmarks, or screenshots. Read `README.md`, manifests, changelogs, real source files, and local `assets/` before authoring.

### 2.2 Scaffold, Studio Preview, Render & Bench
```bash
codepop init promo.json --template launch-reel --style keynote-aurora --theme studio-light --aspect 16:9
codepop preview storyboard.json --port 4321 --audio   # Live hot reload + Style/Theme/Cinema World/Aspect switcher
codepop render storyboard.json --quality draft --out output/draft.mp4
codepop render storyboard.json --quality delivery --gpu --det --out output/promo.mp4
codepop bench storyboard.json --frames 30 --concurrency 1,2,4,6
```

**Performance Flags (`render`):**
- `--quality`: `draft` (`ultrafast`/CRF 28) | `standard` (default, `medium`/CRF 16) | `delivery` (`slow`/CRF 14)
- `--gpu`: NVENC / QSV / AMF / VideoToolbox hardware encode (auto-fallback to `libx264`)
- `--browser-gpu`: `auto` | `hardware` | `software`
- `--engine`: `auto` (default: 100–145+ fps WebCodecs Canvas when every scene is Canvas/WebGL eligible, else CDP) | `cdp` | `webcodecs`
- `--concurrency`: `auto` (default, 2–4 workers) | `1`–`24`
- `--det`: randomized multi-order frame hash check proving 100% deterministic rendering

---

## 3. Orthogonal Aesthetic System & 5 Cinema Worlds

### 3.1 Mode A Orthogonal Matrix (`theme` × `style`)
- **`meta.theme`**: `candy-pop` | `cyber-neon` | `chalk-3b1b` | `studio-light` | `sunset-arcade`
- **`meta.style`**: `kinetic-neon` | `swiss-editorial` | `neo-brutal` | `retro-crt` | `keynote-aurora`
- **Overrides**: `bgPattern` (`grid|dots|aurora|scanlines|blueprint|clean`), `captionStyle` (`pill|subtitle-bar|editorial|sticker|terminal|cinema-serif|cinema-gilded|cinema-bilingual|cinema-glass`), `hudStyle` (`pill|minimal|editorial|terminal|cinema-monitor`).
- **Smart Pairings:** Linear/SaaS → `studio-light` + `keynote-aurora` (`lofi-88`); Deep math/arch → `chalk-3b1b` + `swiss-editorial` (`blueprint`); Benchmarks → `sunset-arcade` + `neo-brutal` (`arcade-136`); Hacker CLI → `cyber-neon` + `retro-crt` (`cyber-120`); Indie hype → `candy-pop` + `kinetic-neon` (`pop-128`).

### 3.2 Five Cinema Worlds (`meta.cinema.world`) — Mode B & Cinema `custom`
Full palettes, lighting & defaults in [`references/cinema-worlds.md`](references/cinema-worlds.md):

| World | Vibe & Best For | Ground & Key Trait | Defaults (`halation`/`grain`/`vignette`/`warm`) |
| :--- | :--- | :--- | :--- |
| **`vibe-nocturne`** *(极夜蓝金)* | Math, CS, physics, info theory, live experiments *(default)* | `#010104` void + `#0B1830` blue pool + starfield + comet (`cinema-bilingual`) | `0.55` / `0.045` / `0.52` / `0.15` |
| **`vibe-gilded`** *(鎏金典籍)* | Intellectual history, chronicles, classic proofs | Warm dark atelier → cool slate + bokeh + year odometer + `文献` seal (`cinema-gilded`) | `0.42` / `0.04` / `0.62` / `0.35` |
| **`vibe-fable`** *(暖色寓言)* | Psychology, behavior, biology, animal→human fables | 3-layer flat parallax world + persistent 0–150 gauge HUD (`cinema-serif`) | `0.25` / `0.035` / `0.38` / `0.25` |
| **`vibe-editorial`** *(纸本杂志/蓝图)* | Product teardown, engineering, design, natural history | `#F4EFE6` warm paper + `#1A1D24` ink + blueprint cobalt/vermilion accent (`cinema-serif`) | `0.12` / `0.025` / `0.18` / `0.12` |
| **`vibe-ink`** *(东方水墨宣纸)* | History, Eastern philosophy, poetry, cultural classics | `#EFE9DC` xuan paper (or `#0D1114` dark ink) + ink wash + `#C83E37` seal (`cinema-serif`) | `0.15` / `0.03` / `0.22` / `0.18` |

> **跨世界反差切换（`scene.world`）& 高定外壳推荐配置：**
> - **暗夜⇄浅底强反差**：长片（`≥ 40s`）主世界选暗夜（如 `vibe-nocturne`）时，强烈推荐在**论证举例 / 日常类比幕**显式声明 `scene.world: "vibe-fable"`（或 `"vibe-editorial"`）切出暖米白手绘反差，打破全程暗黑疲劳，并配 `dissolve` / `zoom-through` 丝滑过渡。
> - **精密监视器壳子 + 自适应毛玻璃字幕盒**：推荐组合 `meta.hudStyle: "cinema-monitor"`（四角取景框 `┌ ┐ └ ┘`、`seriesTag / chapterLabel`、12 柱实时频谱、`WORLD`、`BEAT xx/yy`）+ `meta.captionStyle: "cinema-glass"`（暗底深蓝黑毛玻璃 + 琥珀金句内进度线，切到浅底世界自动变为暖白框 + 朱砂进度线）+ `meta.cinema.seriesTag: "VIBE 知识大赏"`。

---

## 4. Schema & All 20 Scene Types Quick Reference

### 4.1 Key `meta` & `scene` Capabilities
- **Aspects**: `"9:16"` (`1080×2060`), `"16:9"` (`1920×1080`), `"1:1"` (`1080×1080`)
- **Cinema**: `meta.cinema`: `true` | `{ world, halation?, grain?, vignette?, warm?, seriesTag?, monitorHud? }`, plus per-scene **`scene.world`** override (works in **both `16:9` and `9:16`**, WebCodecs, CDP, and Studio)
- **Audio & Rhythm**:
  - `meta.bgm`: **全局默认 `"none"`（纯音效 + 静音视觉节拍时钟 `bpm: 112.5`，严禁默认加自制合成音乐）**；如需本地试听可外挂 `meta.bgmFile` 真实曲目或显式选 `"vibe-112"|"ambient-drone"|"pop-128"|"cyber-120"|"lofi-88"|"arcade-136"`；CLI 支持 `--no-bgm` 强制剥离任意分镜音乐只留音效。
  - `meta.bgmFile` (safe relative `.mp3/.m4a/.wav/.ogg/.flac`), `meta.bgmOffset`, `meta.bgmGain` (recommend `0.62` for loud masters)
  - `meta.bpm` (`20..300`), `meta.beatOffset`, `meta.pace` (`"calm"|"standard"|"rush"`), `meta.cutOnBeat`, `scene.beats`
  - **`meta.musicKey`** (default `"F"`, supports `"C".."B"`, `"Am","Dm","Em","Fm","Gm"`) for in-key `bell` / `pluck` / `soft-piano` notes
  - **`meta.snapSubtitlesToBeat`** (`boolean`) snaps `scene.subtitles` start times to the half-beat grid
  - **`scene.sfx`** (23 types): `"shatter"|"rewind"|"clatter"|"spark"|"page"|"gear"|"drop"|"sub-drop"|"chime"|"swell"|"tick"|"bell"|"pluck"|"soft-piano"|"hush"` + `"pop"|"boing"|"whoosh"|"click"|"sparkle"|"ding"|"glitch"|"alarm"`. Event object supports `{ time?, atBeat?, atBar?, type, gain?, note?, key?, rotate?: true, durationSec? }`.
  - **`scene.hush`**: `{ timeSec, durationSec }` (or array) carves a 2–3s digital silence slot out of BGM for theorem/climax drops.
- **15 Transitions (`scene.transition` + `scene.transitionOptions`)**:
  - **True cross-scene cinema transitions**: **`"dissolve"`** (0.5–0.7s crossfade + subtle breath scale) and **`"zoom-through"`** (outgoing zoom-out fade + incoming center emergence), configurable via `scene.transitionOptions: { durationSec?, direction?, blurPx?, scale? }`.
  - Plus 13 editorial cuts: `"pop-zoom"|"glitch"|"flash-drop"|"wipe-slide"|"whip-pan"|"mask-wipe"|"zoom-blur"|"iris-circle"|"curtain-split"|"blur-morph"|"flash"|"flash-burst"|"none"`.
- **Layout & Text Motion**: `scene.layout` (`"center"|"split-left"|"split-right"|"editorial"`); `props.textMotion` (`"word-cascade"|"line-mask"|{ unit, mask, stagger, ... }`).

### 4.2 All 20 Scene Types (`props`)
1. **`hook-burst`**: `{ mood?: "alarm", badge, headline, subheadline, stickers: string[], image?, crop? }`
2. **`chat-clash`**: `{ badge, title, chatTitle, messages: [{ side, sender, text, avatar?, mood? }], reactions, tags, counter: { label, value, suffix } }`
3. **`terminal-pop`**: `{ badge, title, windowTitle, prompt?, command, lines: (string|{ text, type? })[], success, confetti?: true }`
4. **`vector-flow`**: `{ badge, title, subtitle, nodes: [{ id, label, sub?, icon?, color? }], edges: [{ from, to, label? }] }`
5. **`bento-cards`**: `{ badge, title, subtitle, cards: [{ title, desc, tag?, icon?, accent? }] }`
6. **`before-after`**: `{ badge, title, image?, before: { label, items, image?, crop? }, after: { label, items, image?, crop? } }`
7. **`counter-surge`**: `{ badge, title, subtitle?, metrics: [{ value, suffix?, prefix?, label }], bars: number[], tags }`
8. **`media-stage`**: `{ mood?, badge, title, image, crop?, cursor?, cameraZoom?, cameraKeyframes?: [{ time?, x, y, zoom?, click?, hold?, label? }], callouts, pills }`
9. **`kinetic-quote`**: `{ badge, phrases: string[], author?, icons? }` *(strong breather)*
10. **`cta-finale`**: `{ badge, logo?, title, subtitle, command, badges, repo, cta }`
11. **`code-diff`**: `{ badge?, title?, subtitle?, filename?, lang?, beforeLines, afterLines, summary? }`
12. **`timeline-steps`**: `{ badge?, title?, subtitle?, steps: [{ step?, title, desc, icon?, accent? }] }`
13. **`comparison-table`**: `{ badge?, title, subtitle?, layout?, columns: [{ label, accent?, winner? }], rows: [{ feature, values }], footnote? }`
14. **`file-tree-tour`**: `{ badge?, title, subtitle?, layout?, rootName?, items: [{ path, kind?, depth?, desc?, highlight?, tag? }], activeIndex?, codePreview? }`
15. **`device-mockup`**: `{ badge?, title, subtitle?, layout?, device?: "browser"|"phone"|"desktop", url?, image?, crop?, headline?, lines?, cursor?, cameraZoom?, cameraKeyframes?, callouts?, scrollPreview? }`
16. **`code-spotlight`**: `{ badge?, title, subtitle?, layout?, filename?, lang?, lines, spotlights: [{ fromLine, toLine, title, desc }] }`
17. **`leaderboard-race`**: `{ badge?, title, subtitle?, layout?, unit?, items: [{ label, value, max?, tag?, winner?, color? }], footnote? }`
18. **`chapter-cover`**: `{ chapter?, kicker?, title, subtitle?, ruleText? }` *(1.5–2.2s visual breather)*
19. **`montage`**: `{ cards: [{ title, subtitle?, kind?: "poster"|"neon"|"film", accent?, beats?, weight?, textMotion? }] }`
20. **`custom`** — Tri-modal DIY escape hatch (**WebGL GLSL** + **Canvas 2D `drawUnder` & `draw`** + optional **DOM `render()`**):
    `{ module?: "./scenes/hero.mjs", html?: string, fragmentShader?: string, fullBleed?: boolean, hideBg?: boolean, hideFx?: boolean, uniforms?: Record<string, number|number[]> }`
    - **Stay DOM-free** (omit `render()`/`props.html`) to unlock **100–145+ fps WebCodecs Canvas**.
    - **Injected `ctx`**: `lt`, `timeSec`, `duration`, `width`, `height`, `fps`, `props`, **`meta`**, **`beatEnergy`** (`0..1`), **`beatGrid`** (`bar/beat/half/e8/snap/phase`), `cinema`, `kit`, **`look`**, and **`sim`** (`physics-kit.mjs`).
    - **`ctx.look` Toolkit**: `worlds`, `getWorld`, `resolveSceneCinemaConfig`, `parseCinemaMarkup`, `applyHalation`, `applyFilmGrainAndVignette`, `drawStarfield`, `drawComet`, `drawLightShafts`, `drawBokeh`, `drawCinemaSubtitles`, `drawCinemaMonitorHud`, `drawYearOdometerHud`, `drawChapterTagCinema`, `drawTitleCard`, plus **Room & Physical Craft APIs**: **`createRoomPlate`**, **`drawRoomPlate`**, **`drawBrassRing`**, **`drawHotCurve`**, **`drawLoupe`**, **`drawCutaway`**, **`drawSilhouetteFigure`**, **`drawPaperTexture`**, **`createLogCamera`**.
    - **`ctx.sim` Physics & Science Theater Toolkit (`physics-kit.mjs`)**: 固定步长 `dt=1/60` 预计算、乱序时间戳 100% 确定性一致，覆盖 7 组高频科学演出原语：`createShatterGlass`/`drawShatterGlass`（落杯破碎与倒带失败）、`createParticleBox`/`drawParticleBox`（分子弹性碰撞扩散腔 + `W` 微观态计数）、`drawSwirlDiffusion`（咖啡牛奶阿基米德涡流扩散）、`createBlockTower`/`drawBlockTower`（刚体积木塔倒塌 + 比例胶囊）、`drawHelixStream`（3D 旋转 DNA 负熵流）、`drawFormulaHero`/`drawOdometerCounter`/`drawGaussianScan`（超大公式爆发 / 滚轮计数 / 高斯扫描）、`drawCosmosTimeline`（宇宙/历史时间轴 + 三概念卡片）。详表见 [`references/cinema-worlds.md`](references/cinema-worlds.md)。
    - **Determinism Rule**: Pure functions of `ctx.lt`/`ctx.timeSec`/`ctx.beatEnergy` only — NEVER `Date.now()`, `Math.random()`, `requestAnimationFrame`, or CSS `@keyframes`.

---

## 5. Mode A Director Guardrails (Anti-Slop for Dev Reels)

1. Vary narrative skeletons (`launch-reel` / `deep-dive` / `release-notes` / `benchmark-battle` / `quick-tip`) and never stack 4+ dense card scenes without a `chapter-cover` (`1.5–2.2s`) or `kinetic-quote` breather.
2. Alternate `scene.layout` (`center` / `split-left` / `split-right` / `editorial`) across adjacent scenes.
3. Ban generic AI filler copy (`"Clean modular pipeline"`, `"开启全新体验"`); cite real files, commands, numbers, and diffs.
4. Target 30–50s across 6–10 scenes; keep `voiceover` crisp (~14–32 ZH chars / ~10–22 EN words) and screen headlines/keywords `<= 8` CJK chars when narrated; code lines `<= 42` chars on `9:16`, `<= 62` on `16:9`.

---

## 6. Mode B — Vibe Knowledge Film Quickstart (抖音「#Vibe知识大赏 / Opus 5.5」)

> **Mandatory before directing any Mode B film:** Read all three bundled references:
> - [`references/visualization-craft.md`](references/visualization-craft.md) — VKF 讲解设计灵魂：具象日常形象、六种画法、遮字幕三问、五分之一不画原则、颜色即词汇、看图改图 14 条病历表。
> - [`references/vibe-film-director.md`](references/vibe-film-director.md) — VZ + 抖音导演手册：前 3 秒黄金钩子六铁律、四道硬关口、Look/Motion/Sound 三道打磨、抖音反 AI 塑料感红线表、10 分自评。
> - [`references/cinema-worlds.md`](references/cinema-worlds.md) — 5 套电影世界精确配色/默认参数、双画幅安全区、`drawUnder`+`draw` 模板、`ctx.look` / `ctx.beatGrid` 全量 API、音频与 `--sfx-only` 交付。

### 6.1 The 8 Ironclad Director Rules (融合八条铁律)
1. **先找具象日常形象，再写文案：** 每个概念先用 6 步阶梯找外行一眼认得的实物或实验，画不出来的句子改句子；严禁抽象光点、发光圆环贴标签充数。
2. **六种画法 + 遮字幕三问：** 每句归入「亲自试 / 照着句子画 / 当场做一遍 / 并排比 / 统一坐标图 / 只上字」（加回场、合体）；任一帧遮住字幕都能答出*这是什么 / 在干什么 / 明白了什么*。
3. **前 3 秒黄金钩子六铁律：** Frame 0 单一巨大 Money Shot（≥1/3 屏）+ `0.5s` 首句可读 + `0–3s` 可见因果变化 + 音画同义 + `8.6s` 核心概念大字 + 反常识/先猜后讲零废话开场。
4. **五分之一不画 + 26–42% 无字幕呼吸感：** 提问、命名、刚演完的结论、引文不硬配新图（约 1/5 句）；全片留 26–42% 无字幕纯视觉呼吸，同时主画面静止绝不超过 3 秒。
5. **物理小剧场优于静态摆件 + 房间化打光 & 高对比语义三色：** 优先用 **`ctx.sim`（`physics-kit.mjs`）** 演真物理过程（碎裂倒带失败、分子碰撞扩散、涡流、积木倒塌、3D 螺旋负熵流）取代静态图标摆件；用 `createRoomPlate`+`drawRoomPlate` 建视差打光空间、实体画 `drawUnder`、发光画 `draw`；锁定**高对比语义三色（冰蓝 `#64E3F6` 秩序/基准 · 琥珀金 `#F8C967` 核心定律/能量 · 珊瑚红 `#FC593F`/`#E84B75` 混乱/废热/警示）**，严控暗底强调色 0.1–3.4%（防 `FLOOD` >6%）。
6. **跨世界反差切换 & 一母题一尺子：** 确立主世界后，长片（`≥ 40s`）推荐在日常举例/论证幕用 **`scene.world: "vibe-fable"`**（或 `vibe-editorial`）切出暖米白反差打破暗黑疲劳；搭配 `hudStyle: "cinema-monitor"` + `captionStyle: "cinema-glass"` 实现深浅底自动适配；一个母题世界+一把常驻尺子贯穿全片，结尾回到第 0 帧只改一处。
7. **事实表与零单帧跳变：** 所有数字/年份/引文核对一手出处，`示意`明确标注，零水印；所有显隐用 `0.3–1.2s` 包络（严禁 `if (lt < X)` 制造 `SINGLE_FRAME_POPS`），大幅推拉用 `createLogCamera`。
8. **四道关口 + 三道打磨 + 至少两轮看图返工：** 选题与形象关 → 分镜过三问关 → 17–30s 样片+接触表/转场条带关 → 全片 Look/Motion/Sound 打磨与自动化终检关。

### 6.2 Minimal Cinema Storyboard Snippet (`16:9` or `9:16`)
```json
{
  "meta": {
    "title": "运气的形状",
    "aspect": "9:16",
    "fps": 30,
    "cinema": { "world": "vibe-nocturne", "seriesTag": "VIBE 知识大赏", "halation": 0.55, "grain": 0.045, "vignette": 0.52, "warm": 0.15 },
    "hudStyle": "cinema-monitor",
    "captionStyle": "cinema-glass",
    "bgm": "none",
    "musicKey": "Fm",
    "snapSubtitlesToBeat": true
  },
  "scenes": [
    {
      "id": "hook",
      "type": "custom",
      "duration": 10.2,
      "transition": "dissolve",
      "transitionOptions": { "durationSec": 0.6 },
      "sfx": [
        { "atBar": 0, "type": "sub-drop", "gain": 0.7 },
        { "atBeat": 4, "type": "gear", "rotate": true, "gain": 0.45 },
        { "atBeat": 8, "type": "bell", "note": "C5", "gain": 0.55 }
      ],
      "hush": { "timeSec": 6.2, "durationSec": 2.2 },
      "subtitles": [
        { "start": 0.1, "end": 3.2, "text": "骰子落下前，谁都不知道答案。" },
        { "start": 3.6, "end": 6.2, "text": "运气，能被{计算}吗？", "big": true }
      ],
      "props": { "module": "./scenes/hook.mjs", "fullBleed": true, "hideBg": true }
    }
  ]
}
```

---

## 7. Anti-Slop Red-Line Quick Check (反 AI 塑料感红线速查)

| ❌ 严禁出现 (Forbidden) | ✅ 必须做到 (Required) |
| :--- | :--- |
| 黑底飘孤立细线、通用光点/圆环贴标签、3 圆角卡片述职 PPT | `createRoomPlate` 房间打光视差 + 具象实物过遮字幕三问 + 留白 ≥30% |
| 霓虹蓝紫渐变、高亮强调色占屏 >6%（`FLOOD`）、大色块吃辉光发白 | 5 套电影世界锁色、强调色 0.1–3.4%、实体 `drawUnder` + 发光 `draw` |
| 慢黑淡入 >0.3s、“今天我们来聊”、前 3s 静帧只飘星尘 | Frame 0 单一巨大 Money Shot + `0.5s` 首句可读 + `0–3s` 因果变化 + `8.6s` 大字 |
| `if (lt < X)` 单帧硬开关、线性缩放推拉、画面静止 >3s、硬切转场 | `0.3–1.2s` 平滑包络 + `createLogCamera` + `dissolve`/`zoom-through` + 环境生命力 |
| 字幕折行、语速 >5.5 字/秒、破折号 >3、满铺无停顿、机械重复 tick | 单行限长（`16:9 ≤20` / `9:16 ≤14`）、1/5 不画、26–42% 呼吸、`rotate` 拟音、`scene.hush` |

---

## 8. Unified Validation, Visual QA & Publishing Commands

Never deliver a first render without visual + automated verification:

```bash
# 1. Schema validation + built-in subtitle linter (line length, <=5.5 chars/s, >=0.2s gap, <=3 em-dashes)
codepop validate storyboard.json --strict

# 2. Contact sheet, 12-frame motion strip (hook & every transition seam), and full-res stills
codepop render storyboard.json --sheet 16 --out output/sheet.png
codepop render storyboard.json --motion 0,8.6 --out output/motion-hook.png
codepop render storyboard.json --stills 0.5,3.0,8.6,17.2 --out output/stills

# 3. Render with determinism check (--det) + full mix + optional Douyin --sfx-only + README highlight GIF + .srt
codepop render storyboard.json --aspect 16:9 --fps 30 --engine auto --det \
  --out output/film-full.mp4 \
  --sfx-only output/film-sfx.mp4 \
  --gif output/film-highlight.gif \
  --srt output/film.srt

# 4. Automated frame + motion + Anti-Slop audit (DARK, FROZEN, SINGLE_FRAME_POPS, FLOOD >6%, 0-3s HOOK + subtitle lint)
codepop audit output/film-full.mp4 --script storyboard.json
```

### Bundled Reference Manuals
- [`references/visualization-craft.md`](references/visualization-craft.md) — **Explanation Design (VKF Soul):** concrete everyday metaphors, 6 visual methods + callback/fusion, muted-viewer 3-question test, 1-in-5 "don't draw" principle & 26–42% breathing rhythm, color-as-vocabulary, 14-item visual diagnosis table.
- [`references/vibe-film-director.md`](references/vibe-film-director.md) — **Director & Retention Playbook (VZ + Douyin Opus 5.5):** dual-aspect & dual audio-visual routing, DOU+ first-3s six iron rules & 8 hook formulas, 4 production gates, Look/Motion/Sound 3 polish passes, Douyin Anti-AI-Slop red-line table, QA triage & 10-point rubric.
- [`references/cinema-worlds.md`](references/cinema-worlds.md) — **Technical & Art Spec:** 5 Cinema Worlds (`vibe-nocturne` / `vibe-gilded` / `vibe-fable` / `vibe-editorial` / `vibe-ink`), `16:9` & `9:16` safe zones, dual-layer `drawUnder`+`draw` template, complete `ctx.look` & `ctx.beatGrid` API, `musicKey`/in-key notes/`rotate`/`hush`/`-10dB` ducking/`--sfx-only` publishing.
