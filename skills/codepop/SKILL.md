---
name: codepop
description: CodePop v2 — zero-dependency, offline, 100%-deterministic Code-First video engine for AI agents. Interview the user like a creative director, sign off on static styleframes, then write free native HTML/CSS/SVG + Canvas2D + WebGL films (mount/render contract) with a neutral atomic SDK. No fixed scene slots, no fixed worlds, no formulaic templates. Produces non-formulaic "Opus-grade" vibe films.
---

# CodePop v2 — 自由创作视频导演宪法

CodePop 把**任意代码作品**渲染成确定性视频。你不是在"填 JSON 场景槽位"，而是在**写一部作品**：原生 HTML/CSS/SVG + Canvas 2D + WebGL 全平权，引擎只负责逐帧确定性捕获与合成。

> 核心信念：**品味来自原则与看图返工，不来自死规则。** 本 Skill 给的是创作宪法与判例，不是必须凑齐的清单。不要为了"合规"而公式化。

## 0. 范式：Code-First 舞台
- 一部作品 = 一个 ESM 模块 `film.mjs`（可拆 `scenes/`），导出 `mount(root, ctx)` 与 `render(timeSec, ctx, state)`，可选 `export const meta`。
- `render` 必须是 `timeSec` 的**纯函数**：同一 `t` 永远画出同一帧。严禁 `Date.now()` / `Math.random()` / CSS `@keyframes` / 累积状态。
- 按需 `import { ... } from 'codepop'` 取**中性原子**（见 §3）。SDK 不带任何固定世界 / HUD / 调色板偏见——风格由你决定。
- 详见 `references/stage-contract.md`。

## 1. 工作流闭环（顺序不可跳，但每步深度自适应）
1. **静默读素材**：先读用户给的代码 / 文案 / 数据 / 参考，不问能自己查到的废话。
2. **分轮访谈定调**：像创意总监一样分 2–4 轮深挖（立意与受众 → 视觉隐喻与调性 → 节奏/画幅/声画 → 真实素材与红线）。每题附**具体高品味提案**，并允许用户"按推荐快进"。详见 `references/director-interview.md`。
3. **锁定 `brief.md`**：把共识写成自包含简报（立意/隐喻/调性/画幅/节奏/红线/事实出处）。
4. **静态 Styleframe 签收**：先写最小视觉骨架，`codepop styleframe film.mjs --count 3` 出 2–3 张静帧给用户**一眼确认质感**。点头后再写完整动效。这是最省 token 的返工点。
5. **写完整作品**：自由编写动效；先做最难的一镜，截图自检，再铺其余。
6. **看图返工**：`codepop render film.mjs --sheet 12` 出带时间戳接触表，**亲自看图**找问题（重叠/裁切/静止/塑料感），逐轮修。判例见 `references/vibe-craft.md`。
7. **渲染 + 技术门禁**：先 `codepop check film.mjs` —— 只报客观技术故障（JS 报错 / `console.error` / NaN·Infinity、黑屏空帧、文字裁切溢出、非法 CSS 动画、可选 `--det` 非确定性），**不干涉审美**；通过后 `codepop render film.mjs --out output/film.mp4`。

## 2. 舞台契约速览
```js
import { spring, easeInOutCubic, createLogCamera, applyHalation } from 'codepop';
export const meta = { width: 1920, height: 1080, fps: 30, duration: 8, title: 'my-film' };
export function mount(root, ctx) { /* 建一次 DOM/Canvas；ctx.createCanvas() 可用 */ }
export function render(t, ctx, state) { /* 仅为 t 的纯函数；state 跨帧持久但不得引入随机 */ }
```
- `ctx`：`{ width, height, fps, duration, timeSec, root, safeZone, cues, audioLevel, audioLevelAt(t), createCanvas() }`。
- 任意 `width/height`（9:16 预设仍为 `1080×2060`）；安全区叠加可选（`generic / douyin-9x16 / reels-9x16 / shorts-9x16 / youtube-16x9`）。

## 3. 中性原子 SDK（`import ... from 'codepop'`）
- **motion**：`clamp/lerp/remap/easeOutCubic/easeInOutCubic/easeOutBack/spring/stepFps/stepJitter/wave/noise1D`
- **random**：`seededRandom/createRng`（确定性 PRNG，替代 Math.random）
- **camera**：`createLogCamera`（对数缩放 + 1/s 焦点权重，跨数量级不漂移）
- **layout**：`opticalCenter/safeArea/typeScale/measureText/fitFontSize/wrapText`
- **optics**：`applyHalation/applyFilmGrainAndVignette/drawPaperTexture/drawChalkStroke`
- **rhythm**：`createBeatGrid/beatProgress/beatPulse/phraseProgress/quantizeToBeatGrid/activeCue/activeWord/wordProgress`（任意 BPM，无默认偏见；cues 来自音频词级时间戳）

## 4. 命令
```bash
codepop styleframe film.mjs [--times 0,2.5,5 | --count 3] [--out dir] [--safe-zone [platform]]   # 毫秒级静帧，无 ffmpeg
codepop check film.mjs [--json] [--samples 12] [--det]                                          # 纯技术门禁，零审美评分
codepop render film.mjs --sheet 12 [--cols 4] [--out sheet.png]                                  # 每格烧录精确时间戳
codepop render film.mjs [--out output/film.mp4] [--concurrency 4] [--width N --height N --fps N --duration S] [--engine auto|cdp|webcodecs]
codepop preview film.mjs [--port 4321]                                                          # Studio v2：递归热重载 + 安全区 + cues 时间轴 + 导出静帧
codepop audit output/film.mp4 [--profile technical|douyin-knowledge]                            # 默认 technical；douyin 档才含 FLOOD/HOOK/STATIC_OVER_3S/Seam
```
- v2 捕获默认 **software 渲染**以保证逐字节确定性；`--browser-gpu hardware` 可提速但放弃确定性保证。
- 纯 Canvas/WebGL 作品在 `--engine auto|webcodecs` 下自动走 WebCodecs 加速；含可见 DOM/SVG 或编码失败会**显式**回退 CDP，不静默丢帧。
- 旧 `.json` 分镜仍走 v1 兼容路径（`render/validate/audit` 不变）。

## 5. 确定性底线（不可违背）
- `render(t)` 纯函数；随机用 `seededRandom/createRng`；时间用传入 `t`。
- 全离线：无外部字体 / CDN / 网络请求。
- 零 npm 依赖：`package.json` 的 `dependencies` 恒为 `{}`。
- 验证：同作品渲染两次应逐字节一致（software 模式）。

## 6. 审美：原则而非红线
- 反 AI 塑料感靠**判例**（症状→可能原因→建议），见 `references/vibe-craft.md`。保留的高价值原则：遮字幕三问、具象隐喻梯、对数相机、光先于声、母题贯穿、颜色即词汇。
- **不要**公式化：不强制钩子句式、不固定 BPM、不固定世界数、不强制"One Native Move"配额。这些是启发，不是合规项。
- 抖音科普向的客观平台物理（安全区、单行字数、阅读速度）可作为**约束**参考，但审美判断交给看图返工。

## 7. 作品目录组织（自包含）
```
my-film/
  brief.md          # 访谈共识简报
  film.mjs          # 作品入口（mount/render/meta）
  scenes/           # 可选拆分
  assets/           # 本地素材
  styleframes/      # styleframe 签收帧
  output/           # 成片 / 接触表
```

## 8. 参考短卡
- `references/director-interview.md` — 分轮深挖访谈指南
- `references/vibe-craft.md` — 反 AI 塑料感判例与高价值原则
- `references/stage-contract.md` — 舞台契约 / ctx / SDK / 确定性禁令

## 9. v1 Legacy
旧 20 预设场景 / 8 固定世界 / `from-repo` 退入兼容层：CLI 仍可跑旧 `.json`，现有单测全绿。主创作路径 100% 面向 v2 Code-First。
