---
name: codepop
description: CodePop v2 — zero-dependency, offline, 100%-deterministic Code-First video engine for AI agents. Use when the user wants to make a video with code (做视频/生成视频/动画/宣传片/抖音视频/数据面板视频/桌面模拟视频/讲解视频), render an MP4 from HTML/CSS/SVG/Canvas/WebGL, or check/audit a code-rendered film. Interview like a creative director (or quick mode for fast turnaround), sign off on styleframes, then write free native DOM/SVG + Canvas2D + WebGL films (mount/render contract). Not for editing real footage, AI text-to-video generation, or live streaming. Self-bootstrapping via scripts/codepop.mjs — no PATH install required.
---

# CodePop v2 — 自由创作视频导演宪法

CodePop 把**任意代码作品**渲染成确定性视频。你不是在"填 JSON 场景槽位"，而是在**写一部作品**：原生 HTML/CSS/SVG + Canvas 2D + WebGL 全平权，引擎只负责逐帧确定性捕获与合成。

> 核心信念：**品味来自原则与看图返工，不来自死规则。** 本 Skill 给的是创作宪法与判例，不是必须凑齐的清单。不要为了"合规"而公式化。

## 0. 范式：Code-First 舞台
- 一部作品 = 一个 ESM 模块 `film.mjs`（可拆 `scenes/`），导出 `mount(root, ctx)` 与 `render(timeSec, ctx, state)`，可选 `export const meta`。
- `render` 必须是 `timeSec` 的**纯函数**：同一 `t` 永远画出同一帧。严禁 `Date.now()` / `Math.random()` / CSS `@keyframes` / 累积状态。
- 按需 `import { ... } from 'codepop'` 取**中性原子**（见 §3）。SDK 不带任何固定世界 / HUD / 调色板偏见——风格由你决定。
- 详见 `references/stage-contract.md`。

## 0.5 自举（先做这一步）
本 Skill 可独立安装，不假设 `codepop` 在 PATH。所有命令走包装器，它会自动定位引擎（`CODEPOP_HOME` → 仓库内 → PATH → 缓存克隆固定版本）：
```bash
node scripts/bootstrap.mjs --doctor --json   # 定位/克隆引擎 + 环境自检
node scripts/codepop.mjs check film.mjs --det
node scripts/pipeline.mjs film.mjs --out output/film.mp4   # check→render→audit 一键 JSON 摘要
```
下文 `codepop ...` 均可替换为 `node scripts/codepop.mjs ...`。

## 0.6 机器可读输出与防交错（v2.3+）

- 所有命令支持 `--json`：stdout 只有一个信封 `{ok, command, data, warnings, errors}`，日志走 stderr。Agent 解析信封，不要刮日志。
- render 自动写 `<out>.mp4.codepop.json` 来源清单；交付前跑 `audit <mp4> --film <film.mjs>`，报 `STALE_ARTIFACT` 说明源码改过没重渲，**禁止交付旧片**。
- 外部配音字幕：`audio = { cuesSrc: './vo.srt', tracks: [...] }` 或轨道级 `cuesSrc`（SRT/VTT/JSON/Whisper），不用把 cues 写死进 film.mjs。

## 1. 工作流闭环（先选档，见 references/profiles.md）
- **quick 快产**（热点/数据播报）：跳过访谈，一句话定题 → 一张 styleframe → pipeline 一键出片。
- **director 精品**：走下面全流程。**douyin / desktop** 两档见 profiles。
1. **静默读素材**：先读用户给的代码 / 文案 / 数据 / 参考，不问能自己查到的废话。
2. **分轮访谈定调**：像创意总监一样分 2–4 轮深挖（立意与受众 → 视觉隐喻与调性 → 节奏/画幅/声画 → 真实素材与红线）。每题附**具体高品味提案**，并允许用户"按推荐快进"。详见 `references/director-interview.md`。
3. **锁定 `brief.md`**：把共识写成自包含简报（立意/隐喻/调性/画幅/节奏/红线/事实出处）。
4. **静态 Styleframe 签收**：先写最小视觉骨架，`codepop styleframe film.mjs --count 3` 出 2–3 张静帧给用户**一眼确认质感**。点头后再写完整动效。这是最省 token 的返工点。
5. **写完整作品**：自由编写动效；先做最难的一镜，截图自检，再铺其余。
6. **看图返工**：`codepop render film.mjs --sheet t1,t2,...` 出带时间戳接触表，**亲自看图**找问题（重叠/裁切/静止/塑料感），逐轮修。判例见 `references/vibe-craft.md`。
7. **门禁 + 渲染**：先 `codepop check film.mjs --det` —— 只报客观技术故障（JS 报错 / `console.error` / NaN·Infinity、黑屏空帧、文字裁切溢出、非法 CSS 动画、非确定性），**不干涉审美**；通过后 `codepop render film.mjs --out output/<slug>.mp4 --audit`（可附加 `--srt` 同步出字幕）。
8. **交付闭环（Delivery）**：
   - **终审与响度核验**：确认 `codepop audit output/<slug>.mp4`（`--profile technical`，或 `--audit` 一键随渲染执行）无异常，并用 `audio.master: { targetLufs: -16, truePeakDb: -1.5 }` 或 `ffmpeg ebur128` 确认配音/音乐响度达标、峰值不削波。
   - **多画幅封面**：用 `codepop styleframe film.mjs --times <t> --width W --height H --out cover/<ratio>` 生成 16:9 / 9:16 / 3:4 等静态封面。
   - **交付清单 `publish.md`**：记录终版 MP4 规格、封面路径、字幕 `.srt` 与发布标题/简介/标签。

## 2. 舞台契约速览
```js
import { spring, easeInOutCubic, createLogCamera, applyHalation } from 'codepop';
export const meta = { width: 1920, height: 1080, fps: 30, duration: 8, title: 'my-film' };
export function mount(root, ctx) { /* 建一次 DOM/Canvas；ctx.createCanvas() 可用 */ }
export function render(t, ctx, state) { /* 仅为 t 的纯函数（可 async）；state 跨帧持久但不得引入随机 */ }
export function unmount(root, state) { /* 可选：热重载前清理资源/WebGL 上下文 */ }
```
- `ctx`：`{ width, height, fps, duration, timeSec, root, safeZone, cues, audioLevel, audioLevelAt(t), createCanvas() }`。
- 任意 `width/height`（9:16 预设仍为 `1080×2060`，另有 `3:4`=1080×1440、`4:3`=1440×1080）；**安全区默认开启**：`meta.platform` 声明优先，否则按画幅推导（竖屏 douyin / 横屏 youtube / 方形 generic），`ctx.safeZone` 恒为可用矩形，文字一律布局在内；`meta.safeZone: false` 或 `--safe-zone none` 才关闭。

## 3. 中性原子 SDK（`import ... from 'codepop'`）
- **motion**：`clamp/lerp/remap/smoothstep/progress/envelope/easeOutCubic/easeInOutCubic/easeOutBack/spring/stepFps/stepJitter/wave/noise1D/createTimeline/createWaypointTrack`
- **random**：`seededRandom/createRng`（确定性 PRNG，替代 Math.random）
- **camera**：`createLogCamera/createCameraTrack/toCssTransform`（对数缩放 + 多段轨道 + DOM 相机对齐）
- **layout**：`opticalCenter/safeArea/typeScale/measureText/fitFontSize/wrapText`（支持 CJK 与避头尾）/`measureTrackedText/fillTrackedText`
- **optics**：`parseColor/mixColor/withAlpha/applyHalation/applyFilmGrainAndVignette/drawPaperTexture/drawChalkStroke`
- **rhythm**：`createBeatGrid/beatProgress/beatPulse/phraseProgress/quantizeToBeatGrid/activeCue/activeWord/wordProgress`（任意 BPM，无默认偏见；cues 来自音频词级时间戳）

## 4. 命令
```bash
codepop init [dir] [--aspect 16:9|9:16|1:1|3:4|4:3]                                                # 创建 v2 film.mjs + brief.md 骨架
codepop styleframe film.mjs [--times 0,2.5,5 | --count 3] [--out dir] [--safe-zone [platform|none]] # 静帧（安全区引导框默认画）
codepop check film.mjs [--json] [--samples 12] [--times 0,2.5,5] [--det] [--safe-zone [platform|none]] # 技术门禁（自动加采字幕边界）
codepop render film.mjs --sheet 12 [--cols 4] [--out sheet.png]                                   # 每格烧录精确时间戳（同传 --out *.mp4 可双产）
codepop render film.mjs [--out output/name.mp4] [--quality draft|standard|delivery] [--concurrency auto|N] [--supersample 1..2] [--gpu] [--engine auto|cdp|webcodecs] [--det] [--srt out.srt] [--audit [--audit-profile technical|douyin-knowledge] [--allow-ranges s-e]]
codepop preview film.mjs [--port 4321] [--no-audio]                                               # Studio v2：递归热重载 + 安全区 + cues 时间轴 + 导出静帧
codepop audit output/name.mp4 [--profile technical|douyin-knowledge]                              # 默认 technical；douyin 档才含 FLOOD/HOOK/STATIC_OVER_3S/Seam
```
- v2 捕获默认 **software 渲染**以保证逐字节确定性；`--browser-gpu hardware` 可提速但放弃确定性保证。
- 纯 Canvas/WebGL 作品在 `--engine auto|webcodecs` 下自动走 WebCodecs 加速；含可见 DOM/SVG 或编码失败会**显式**回退 CDP，不静默丢帧。
- 长片 CDP 渲染支持 `--resume-dir <dir> --segment-sec <sec>` 分段断点续传。
- 旧 `.json` 分镜仍走 v1 兼容路径（`render/validate/audit` 不变）。

## 5. 确定性底线与实战避坑
- **确定性硬线**：`render(t)` 纯函数；随机用 `seededRandom/createRng`；时间用传入 `t`；全离线无外链字体/CDN；`dependencies` 恒为 `{}`。
- **接触表显式挑时间点**：优先用 `--sheet t1,t2,...` 主动避开幕间黑场/转场淡出点（dip-to-black），别让等距抽帧恰好落黑屏而误判。
- **区分有意停顿与卡死**：刻意留白或标题定格超过 1.5s 可能触发 `freezedetect` 提示；核对是有意节奏呼吸还是动画失效，切忌为消警报乱加无意义抖动。
- **DOM 缩放与裁切边界**：对 DOM 舞台做推镜缩放优先使用 `toCssTransform(cam, W, H)`（配 `transform-origin: 0 0`），并留意父容器 `overflow: hidden` 遮挡与 `check` 的文字裁切/溢出告警。
- **确认成片与最新源码同步**：每次修改 `film.mjs` / `scenes/` 后务必重新 `render` 并核对输出文件时间戳与接触表，防止误交旧版 MP4。
- **闪帧**：抓帧默认等合成稳定（双 rAF + 图片/字体）并丢弃每页首张预热帧；`audit` 用结构差异抓 1–2 帧闪/串场/首尾帧错误。有意闪切在 `meta.cuts: [秒]` 声明或用 `--allow-ranges` 豁免，不要为消警报改节奏。`--no-settle` 只为赶速度，交付禁用。

## 6. 审美：原则而非红线
- 反 AI 塑料感靠**判例**（症状→可能原因→建议），见 `references/vibe-craft.md`。保留的高价值原则：遮字幕三问、具象隐喻梯、对数相机、光先于声、母题贯穿、颜色即词汇。
- **不要**公式化：不强制钩子句式、不固定 BPM、不固定世界数、不强制"One Native Move"配额。这些是启发，不是合规项。
- 抖音科普向的客观平台物理（安全区、单行字数、阅读速度）可作为**约束**参考，但审美判断交给看图返工。

## 7. 作品目录组织（自包含）
```
my-film/
  brief.md          # 访谈共识简报
  film.mjs          # 作品入口（mount/render/meta/audio）
  scenes/           # 可选拆分
  assets/           # 本地素材
  styleframes/      # styleframe 签收帧
  cover/            # 多画幅发布封面（16:9 / 9:16 / 3:4）
  output/           # 成片 MP4 / 接触表 / .srt 字幕
  publish.md        # 交付规格与发布文案
```

## 8. 参考短卡
- `references/profiles.md` — quick/director/douyin/desktop 四档打法
- `references/qa-playbook.md` — 闪帧/安全区/交错文件故障恢复
- `references/director-interview.md` — 分轮深挖访谈指南
- `references/vibe-craft.md` — 反 AI 塑料感判例与高价值原则
- `references/stage-contract.md` — 舞台契约 / ctx / SDK / 确定性禁令

## 9. v1 Legacy
旧 20 预设场景 / 8 固定世界 / `from-repo` 退入兼容层：CLI 仍可跑旧 `.json`，现有单测全绿。主创作路径 100% 面向 v2 Code-First。
