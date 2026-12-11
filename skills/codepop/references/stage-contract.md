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
`{ width, height, fps, duration, timeSec, title, root, safeZone, createCanvas(w,h) }`
- `root`：挂载容器（`#codepop-stage`，作用域 CSS，样式不泄漏）。
- `createCanvas()`：返回已设好尺寸的 2D canvas（可忽略，自由建 DOM/SVG/WebGL）。
- `safeZone`：开启 `--safe-zone` 时为可用矩形 `{x,y,w,h,top,right,bottom,left}`，否则 null。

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

## 与 v1 的关系
v2 不读 JSON 场景槽位。旧 `.json` 走 v1 兼容路径，互不干扰。
