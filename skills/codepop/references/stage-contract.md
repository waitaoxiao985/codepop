# 舞台契约（Code-First Stage Contract）

## 作品模块
一个 ESM 模块（`film.mjs`，可拆 `scenes/*.mjs` 用相对 import）：
```js
export const meta = { width: 1920, height: 1080, fps: 30, duration: 8, title: 'my-film' };
export function mount(root, ctx) { /* 一次性建 DOM/Canvas */ }
export function render(timeSec, ctx, state) { /* 纯函数 of timeSec */ }
```
- `mount`/`render` 必须导出为函数；`meta` 可选（缺省 1920×1080@30；`duration` 渲染视频/接触表时必填，可用 `--duration` 覆盖）。
- `state` 跨帧持久（可缓存布局），但**不得**引入随机或墙钟；动画状态一律由 `timeSec` 推导。

## ctx 字段
`{ width, height, fps, duration, timeSec, title, root, safeZone, cues, audioLevel, audioLevelAt(t), createCanvas(w,h) }`
- `root`：挂载容器（`#codepop-stage`，作用域 CSS，样式不泄漏）。
- `createCanvas()`：返回已设好尺寸的 2D canvas（可忽略，自由建 DOM/SVG/WebGL）。
- `safeZone`：开启 `--safe-zone` 时为可用矩形 `{x,y,w,h,top,right,bottom,left}`，否则 null。
- `cues` / `audioLevel`：Audio-First 注入（见下节）；无音频时为空数组 / 零电平。

## Import Map 与 SDK
浏览器侧 `import ... from 'codepop'` 经 import map 解析到中性 SDK；Node 侧经 package `exports` 自引用解析到同一源码。两侧一致。
SDK 模块：`motion / random / camera / layout / optics / rhythm`（见 SKILL §3）。**零固定世界/HUD/特化玩具**。

## 确定性禁令（硬）
- 禁 `Date.now()` / `Math.random()` / `performance.now()`（捕获路径）/ CSS `@keyframes` / `requestAnimationFrame` 驱动动画。
- 随机用 `seededRandom(seed)` / `createRng(seed)`；时间用传入 `timeSec`。
- 全离线：无外部字体 / CDN / 网络。字体用系统栈。
- 捕获默认 **software 渲染**（`--browser-gpu software`）保证逐字节一致；hardware 仅预览/提速，放弃确定性。

## 渲染管线
`mount` 一次 → 每帧 `render(t)` → CDP 截图 → ffmpeg 合成。接触表每格由浏览器烧录 `t=XX.XXXs`（离线、无字体文件依赖）。

## 目录组织
`brief.md + film.mjs + scenes/ + assets/ + styleframes/ + output/`（自包含作品目录）。

## Audio-First 多轨音频（Stage 2）
作品可导出 `export const audio = { tracks: [...] }`，任意时间点放置：
```js
export const audio = { tracks: [
  { type: 'voiceover', text: '…', start: 0, voice?, rate?, gain? },   // edge-tts 自动词/句级 cues；不可用→静音+估算 cues
  { type: 'file', src: './music.mp3', start: 0, gain: 0.6, duckOnVoDb: -10 }, // .mp3/.wav/.m4a/.flac，自动闪避
  { type: 'sfx', sfx: 'tick', start: 1.2, gain: 0.8 },               // 内置合成音；或 src 本地文件
] };
export const meta = { duration: 'auto' };  // 从音轨推导总时长
```
- `ctx.cues`：词/句时间数组 `[{start,end,text,words:[{start,end,text}]}]`；用 `activeCue(cues,t)` / `wordProgress(cues,t)`（`import ... from 'codepop'`）驱动字幕/口型。
- `ctx.audioLevel`：30Hz 确定性电平数组；`ctx.audioLevelAt(t)` 取当前值（驱动脉冲/波形）。
- 混音为浮点无损；MP4 封装时编码 AAC。无固定 BPM / 强制 `bgm:none` 偏见。
- `--no-audio` 可跳过音频（静帧/快速预览）。

## 技术门禁 `codepop check`（Stage 3）
无头抽帧（默认 12 个时间点）只报客观故障，零审美评分：
- `JS_ERROR` / `CONSOLE_ERROR`：`mount`/`render` 抛错，或作品调用 `console.error`。
- `NAN_STYLE`：属性 / 内联样式里出现 `NaN` / `Infinity`。
- `CSS_ANIMATION`：`@keyframes` / `animation` / `transition`（违反确定性禁令）。
- `TEXT_CLIPPED` / `TEXT_OVERFLOW`：文字被自身盒子裁切，或越出舞台（非文字出血允许）。
- `BLANK_FRAME` / `BLANK_FILM` / `FLAT_FILM`：全黑、全空或纯色异常帧。
- `NONDETERMINISM`（`--det`）：同一 `t` 两次捕获字节不一致。
- `--json` 输出 `{ ok, profile: 'technical', film, meta, samples, issues: [{ code, severity, t, times, message, fix }], summary }`；有 error 时退出码 1。

## Studio v2 预览（Stage 3）
`codepop preview film.mjs` 启动热重载导演台：
- **递归热重载**：监听 `film.mjs`、`scenes/` 与 assets；保存后浏览器秒刷新。相对 ESM import 由服务端自动附加 nonce，穿透浏览器模块缓存。
- **逐帧拖拽**：空格播放/暂停，方向键 ±1 帧（Shift ±1 秒）；`ctx.cues` 在时间轴上以刻度标记。
- **安全区叠加**：无 / 抖音 / Reels / Shorts，纯预览层，不改作品代码。
- **导出静帧**：写入 `<filmDir>/styleframes/studio-<t.toFixed(3)>s.png`；由独立无头页捕获，控制台 UI 不入画。
- **实时音频**：`audio` 混音随播放同步；`--no-audio` 可关闭。

## 渲染引擎（Stage 3）
- `--engine auto`（默认）：舞台只含 Canvas（无可见 DOM/SVG，且 canvas 无 CSS filter/opacity/transform）时走页内 WebCodecs H.264；否则 CDP。
- `--engine webcodecs`：强制尝试；不合格或编码失败会**打印原因并回退 CDP**，不静默丢帧。
- `--engine cdp`：强制逐帧截图（DOM/SVG 混合作品的唯一正确路径）。
- WebCodecs 输出 Annex-B H.264，ffmpeg 无损封装（`-c:v copy`），音频编码 AAC；编码器优先 `prefer-software`，同一输入逐字节可复现。
- WebGL 作品建议以 `preserveDrawingBuffer: true` 创建上下文，保证帧合成稳定；不合格时引擎显式回退 CDP。

## 与 v1 的关系
v2 不读 JSON 场景槽位。旧 `.json` 走 v1 兼容路径，互不干扰。
`codepop audit` 默认 `--profile technical`（仅暗场/冻结/闪帧）；`--profile douyin-knowledge`（别名 `douyin`）才启用 FLOOD / HOOK / STATIC_OVER_3S / Seam Gate。带 `--script` 且未显式指定 profile 时，按脚本特征保持旧的 douyin-knowledge 行为。
