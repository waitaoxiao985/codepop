# 舞台契约（Code-First Stage Contract）

## 作品模块
一个 ESM 模块（`film.mjs`，可拆 `scenes/*.mjs` 用相对 import）：
```js
export const meta = { width: 1920, height: 1080, fps: 30, duration: 8, title: 'my-film' };
export function mount(root, ctx) { /* 一次性建 DOM/Canvas，可挂到 ctx（如 ctx.g） */ }
export function render(timeSec, ctx, state) { /* 纯函数 of timeSec，可为 async */ }
export function unmount(root, state) { /* 可选：热重载或销毁舞台前清理资源 */ }
```
- `mount`/`render` 必须导出为函数（`render` 支持同步或 `async`）；`unmount?.(root, state)` 可选，在热重载重建舞台前调用（舞台也会自动释放 WebGL 上下文）。
- `meta` 可选（缺省 1920×1080@30；`duration` 渲染视频/接触表时必填，可设 `'auto'` 由音轨推导，或用 `--duration` 覆盖）。
- `state` 跨帧持久（可缓存 DOM 引用与静态布局），但**不得**引入随机或墙钟；画面状态一律由 `timeSec` 推导。

## ctx 字段
`{ width, height, fps, duration, timeSec, title, root, safeZone, cues, audioLevel, audioLevelAt(t), createCanvas(w, h) }`
- `root`：挂载容器（`#codepop-stage`，作用域 CSS，样式不泄漏）。
- `createCanvas(w, h)`：返回已设好尺寸的 `<canvas>` 元素（可调用 `canvas.getContext('2d')` 或 `'webgl2'`；也可忽略，自由建 DOM/SVG/WebGL）。
- `safeZone`：**默认开启**的可用矩形 `{ x, y, w, h, top, right, bottom, left, platform }`。优先级：CLI `--safe-zone` > `meta.safeZone`（`false` 关闭 / 字符串预设 / 自定义矩形）> `meta.platform` > 按画幅推导（竖屏 `douyin-9x16`、横屏 `youtube-16x9`、方形 `generic`）。引导框只画在 styleframe/接触表/Studio，永不进 MP4。
- `cues` / `audioLevel`：Audio-First 注入；`audioLevelAt(t)` 在相邻 30Hz 电平仓之间线性插值；无音频时为空数组 / 零电平。

## Import Map 与中性原子 SDK
浏览器侧 `import ... from 'codepop'` 经 import map 解析到中性 SDK；Node 侧经 loader / package `exports` 自引用解析到同一源码（`src/v2/sdk/index.mjs`），仓库内外路径均可直接 `import ... from 'codepop'`。**零固定世界 / HUD / 主题偏见**。

| 模块 | 导出原子 | 说明 |
| --- | --- | --- |
| `motion` | `clamp`, `lerp`, `remap`, `smoothstep`, `progress`, `envelope`, `easeOutCubic`, `easeInOutCubic`, `easeOutBack`, `spring`, `stepFps`, `stepJitter`, `wave`, `noise1D`, `createTimeline`, `createWaypointTrack` | 纯时间数学：`smoothstep(e0,e1,x)`、`progress(t,start,end)`、`envelope(t,inS,inE,outS,outE,easeFn?)`、`createTimeline(segments)` 分段查询、`createWaypointTrack(waypoints, opts)` 关键点插值 |
| `random` | `seededRandom`, `createRng` | 确定性 PRNG，替代 `Math.random()` |
| `camera` | `createLogCamera`, `createCameraTrack`, `applyCamera`, `toCssTransform` | `createLogCamera` 对数缩放 + 1/s 焦点权重；`createCameraTrack(specs)` 多段对数相机轨道；`applyCamera` 应用到 Canvas 2D；`toCssTransform(cam, width, height)` 生成与 Canvas 对齐的 CSS `transform`（配合 `transform-origin: 0 0`） |
| `layout` | `opticalCenter`, `safeArea`, `safeZone`, `SAFE_ZONE_PLATFORMS`, `typeScale`, `measureText`, `fitFontSize`, `wrapText`, `measureTrackedText`, `fillTrackedText` | `wrapText` 支持 `\n`、英文按词、CJK 逐字换行及基础避头尾标点；`measureTrackedText` / `fillTrackedText` 支持字距（tracking）与左/中/右对齐；`safeArea`/`safeZone` 预设含 `generic`、`douyin-9x16`、`reels-9x16`、`shorts-9x16`、`youtube-16x9`、`action-safe-90`（5% 边距）、`title-safe-80`（10% 边距） |
| `optics` | `parseColor`, `mixColor`, `withAlpha`, `applyHalation`, `applyFilmGrainAndVignette`, `drawPaperTexture`, `drawChalkStroke` | `parseColor` 解析 `#rgb/#rgba/#rrggbb/#rrggbbaa/rgb()/rgba()/[r,g,b,a?]`；`mixColor(c1,c2,t)` 与 `withAlpha(color,a)` 做确定性色彩混合；其余为胶片/纸张/粉笔质感原子 |
| `rhythm` | `createBeatGrid`, `beatProgress`, `beatPulse`, `phraseProgress`, `quantizeToBeatGrid`, `activeCue`, `activeWord`, `wordProgress` | 任意 BPM 节拍网格与音频词级字幕同步 |

## 确定性禁令（硬）
- 禁 `Date.now()` / `Math.random()` / `performance.now()`（捕获路径）/ CSS `@keyframes` / `animation` / `transition` / Web Animations API / `requestAnimationFrame` 驱动动画。
- 随机用 `seededRandom(seed)` / `createRng(seed)`；时间用传入 `timeSec`。
- 全离线：无外部字体 / CDN / 网络请求。字体使用本地文件或系统字体栈。
- 捕获默认 **software 渲染**（`--browser-gpu software`）保证逐字节一致；`hardware` 仅用于预览或提速，放弃确定性保证。

## 渲染管线
`mount` 一次 → 每帧 `render(t)` → 有序 `image2pipe` 流式送入 ffmpeg（无临时帧落盘，支持多浏览器并发 `--concurrency auto|N`、超采样 `--supersample 1..2`、BT.709 色彩标签与 48kHz AAC；长片支持 `--resume-dir` + `--segment-sec` 分段断点续传）。接触表每格由浏览器烧录 `t=XX.XXXs`（完全离线），同时传入 `--sheet` 与 `.mp4` `--out` 可一次产出成片 + 接触表。

## 目录组织
`brief.md + film.mjs + scenes/ + assets/ + styleframes/ + cover/ + output/ + publish.md`（自包含作品目录）。

## Audio-First 多轨音频
作品可导出 `export const audio = { tracks: [...], master?, silenceWindows?, musicKey? }`，在任意时间点放置多轨音频：
```js
export const audio = {
  tracks: [
    // edge-tts 合成（SHA-256 磁盘缓存 + 3x 重试 + 3 并发池）自动产出词/句 cues；
    // 也可传 src 直接使用本地真人配音文件；edge-tts 不可用时降级静音 + 估算 cues + 告警
    { type: 'voiceover', text: '…', start: 0, voice?, rate?, pitch?, gain?, src?, wordsInCue?, noCache? },
    // 本地音频（.wav/.mp3/.m4a/.flac）：支持裁剪、偏移、循环、淡入淡出与配音自动闪避
    { type: 'file', src: './music.mp3', start: 0, end?, duration?, offset?, loop?, fadeIn?, fadeOut?, gain: 0.6, duckOnVoDb: -10 },
    // 内置程序化合成音效，或 src 本地音效文件（duration 下限 0.3s，默认 1s）
    { type: 'sfx', sfx: 'tick', start: 1.2, gain: 0.8, duration?, note?, key?, rotate? },
  ],
  // 可选声明式母带（省略时为纯净线性混音，仅 |x| > 0.98 透明软削波保护）
  master: { gainDb: 0, targetLufs: -16, truePeakDb: -1.5 },
  // 可选硬静音窗：在母带处理之后精确数字置零 (0.0)，同时清零对应 audioLevel 仓
  silenceWindows: [[0, 0.4]],
};
export const meta = { duration: 'auto' };  // 从音轨推导总时长
```
- **内置 23 种合成 SFX**（`SFX_TYPES` in `src/audio/synth.mjs`，`duration` 下限 **`0.3s`**）：
  `pop`, `boing`, `whoosh`, `drop`, `click`, `sparkle`, `ding`, `glitch`, `alarm`, `chime`, `swell`, `tick`, `bell`, `pluck`, `soft-piano`, `hush`, `page`, `gear`, `sub-drop`, `shatter`, `rewind`, `clatter`, `spark`。
- **`ctx.cues`**：词/句时间数组 `[{ start, end, text, words: [{ start, end, text }] }]`；用 `activeCue(cues, t)` / `wordProgress(cues, t)` 驱动字幕；渲染时传 `--srt [path.srt]` 可导出标准 SRT。
- **`ctx.audioLevel` / `ctx.audioLevelAt(t)`**：30Hz 确定性电平数组与线性插值查询（驱动脉冲/波形）。
- **混音与封装**：内部浮点无损混音，MP4 封装统一 48kHz AAC；无固定 BPM / `bgm:none` 偏见。`--no-audio` 可跳过音频。

## 技术门禁 `codepop check`
无头抽帧（默认 12 个时间点）只报客观故障，零审美评分：
- `JS_ERROR` / `CONSOLE_ERROR`：`mount`/`render` 抛错，或作品调用 `console.error`。
- `NAN_STYLE`：属性 / 内联样式里出现 `NaN` / `Infinity`。
- `CSS_ANIMATION`：`@keyframes` / `animation` / `transition` / Web Animations API（违反确定性禁令）。
- `TEXT_CLIPPED` / `TEXT_OVERFLOW` / `TEXT_OVERLAP` / `TEXT_OUTSIDE_SAFEZONE`：可见文字（含 SVG `<text>` 与 Canvas `fillText`/`strokeText`）裁切、越界、重叠或越出安全区（默认开启）。
- `BLANK_FRAME` / `BLANK_FILM` / `FLAT_FILM`：全黑、全空或纯色异常帧。
- `NONDETERMINISM`（`--det`）：同一 `t` 两次捕获不一致。
- `--json` 输出 `{ ok, profile: 'technical', film, meta, samples, issues: [{ code, severity, t, times, message, fix }], summary }`；有 error 时退出码 1。

## Studio v2 预览
`codepop preview film.mjs` 启动热重载导演台：
- **递归热重载与语法错误恢复**：监听 `film.mjs`、`scenes/` 与 `assets/`；启动时若有语法错误不崩服，修复保存后通过 SSE 自动恢复；重载前调用 `unmount?.()` 并释放 WebGL 上下文。
- **视口缩放与逐帧控制**：默认 `Fit` 自动适配屏幕（支持 `50% / 100% / Fill`），空格播放/暂停，方向键 ±1 帧（Shift ±1 秒），倍速（`0.5×–2×`）与循环切换（`L`）；时间轴带音频波形与可点击 `ctx.cues` 刻度。
- **画幅自适应安全区**：横屏提供 `YouTube / Action 90% / Title 80%`，竖屏提供 `抖音 / Reels / Shorts`，纯预览叠加并显示安全区尺寸，不改作品代码。
- **实时探针与导出静帧**：可展开实时探针抽屉查看帧耗时与当前帧告警；导出静帧由独立无头页捕获写入 `<filmDir>/styleframes/`，控制台 UI 不入画。

## 渲染引擎
- `--engine auto`（默认）：舞台仅含 Canvas（无可见 DOM/SVG、无 stage `backgroundImage`、canvas 无 CSS filter/opacity/transform）且 `--supersample 1` 时走页内 WebCodecs H.264；否则 CDP。
- `--engine webcodecs`：强制尝试；不合格或编码失败会安全中止页内编码、重建页面并**打印原因回退 CDP**，不静默丢帧。
- `--engine cdp`：强制逐帧截图（DOM/SVG 混合与超采样作品路径）。
- WebCodecs 输出 Annex-B H.264，ffmpeg 无损封装（`-c:v copy`）+ 48kHz AAC；编码器优先 `prefer-software`，可复现。
- WebGL 作品建议以 `preserveDrawingBuffer: true` 创建上下文，保证帧合成稳定。

## 与 v1 的关系
v2 不读 JSON 场景槽位，且 `src/v2/` 严禁导入 `src/legacy/`。旧 `.json` 走 v1 兼容路径，互不干扰。
`codepop audit` 默认 `--profile technical`（仅暗场/冻结/闪帧）；`--profile douyin-knowledge`（别名 `douyin`）才启用 FLOOD / HOOK / STATIC_OVER_3S / Seam Gate。带 `--script` 且未显式指定 profile 时，保持旧的 douyin-knowledge 行为。
