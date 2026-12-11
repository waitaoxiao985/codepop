# CodePop Cinema Worlds, Dual-Aspect & `ctx.look` / `ctx.sim` API Spec (8 大电影世界与全量引擎接口)

> 本手册是 CodePop 电影级创作（Mode B 知识电影 & 高质感 Mode A `custom` 场景）的权威技术与美术规格。全部能力严格遵守**零 npm 依赖、100% 确定性纯函数渲染、离线优先**，并在 **WebCodecs（100–145+ fps）**、**CDP 播放器** 与 **Studio 实时预览** 三端保持一致。

---

## 1. 原生双画幅契约与安全区（`16:9` & `9:16`）

CodePop 电影管线原生支持双画幅，同一套 `ctx.look` 工具与 `scene.subtitles` 字幕系统自动响应式适配：

| 画幅 | 精确分辨率 | 主战场 | 主舞台安全区 | 电影字幕带 | 角标 / HUD 与避让规则 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`16:9`** *(横屏精选)* | `1920×1080` (`30fps`) | 抖音横屏精选、B站、YouTube、X | `y: 12%–78%` (`130–842px`)，留白 ≥30% | `y: 80%–95%` (`864–1026px`)，单行 ≤20 字 | 左右留白 `96px`；左上章节标/年份滚轮，右上出处+朱印 |
| **`9:16`** *(抖音竖屏)* | `1080×2060` (`30fps`) | 抖音/快手/视频号/小红书信息流 | `y: 14%–69%`，**视觉严格居中 `cx = W * 0.50`（`540px`）** + 左右对称 `12%–13%` 安全留白 | `y: 72%–79%`（自动避开底部 22% 交互栏，严格居中），单行 ≤14 字 | **强制避让**：顶部 12%（搜索/状态栏）、底部 22%（文案/进度条）、右侧 14%（点赞/评论/转发键，靠对称边距避让而不把主体偏左） |

> **手机观看铁律：** 16:9 在抖音竖屏流里以约 1/3 屏高的窄横条播放；9:16 右侧与底部存在重度 UI 遮挡。双画幅下，首帧主体均需占有效舞台 **≥ 1/3 面积**，主体宽度 **≥ 60%**，最小识别单元 **≥ 20px**。

---

## 2. 完整电影分镜 Schema（含全部最新能力）

```json
{
  "meta": {
    "title": "信息论 · 惊奇之学",
    "aspect": "16:9",
    "fps": 30,
    "cinema": {
      "world": "vibe-nocturne",
      "seriesTag": "VIBE 知识大赏",
      "monitorHud": true,
      "halation": 0.55,
      "grain": 0.045,
      "vignette": 0.52,
      "warm": 0.15
    },
    "hudStyle": "cinema-monitor",
    "captionStyle": "cinema-glass",
    "bgm": "none",
    "bpm": 112.5,
    "beatOffset": 0,
    "musicKey": "Fm",
    "snapSubtitlesToBeat": true,
    "motionBlur": { "enabled": true, "samples": 5, "shutterAngle": 180, "transitionsOnly": true },
    "showCaptions": false,
    "showProgress": false,
    "showWaveform": false
  },
  "scenes": [
    {
      "id": "hook",
      "type": "custom",
      "duration": 17.067,
      "transition": "vector-whip",
      "transitionOptions": { "durationSec": 0.48, "axis": "x", "direction": "left", "cutMidMotion": true },
      "videoPlate": { "src": "./assets/ocean-aerial.mp4", "startSec": 0.5, "opacity": 0.30, "blurPx": 2, "brightness": 0.85, "contrast": 1.08, "fit": "cover", "vignette": 0.35 },
      "sfx": [
        { "atBar": 0, "type": "sub-drop", "gain": 0.72 },
        { "atBeat": 4, "type": "bell", "note": "C5", "gain": 0.52 },
        { "atBeat": 6, "type": "gear", "rotate": true, "gain": 0.42 },
        { "atBeat": 8, "type": "pluck", "key": "Fm", "note": "Ab4", "gain": 0.48 }
      ],
      "hush": { "timeSec": 11.4, "durationSec": 2.4 },
      "subtitles": [
        { "start": 0.1, "end": 3.8, "text": "你以为，信息就是屏幕上的{文字}。", "en": "You assume information is the text on screen." },
        { "start": 4.3, "end": 8.2, "text": "但它从来{!不是}。", "en": "It never was." },
        { "start": 8.6, "end": 12.2, "text": "它是被消除的{不确定性}。", "big": true }
      ],
      "props": { "module": "./scenes/hook.mjs", "fullBleed": true, "hideBg": true }
    },
    {
      "id": "everyday-analogy",
      "type": "custom",
      "world": "vibe-fable",
      "duration": 10.667,
      "transition": "dissolve",
      "transitionOptions": { "durationSec": 0.6 },
      "subtitles": [
        { "start": 0.2, "end": 4.0, "text": "倒进热咖啡的一勺牛奶，从不自己退回杯沿。" }
      ],
      "props": { "module": "./scenes/coffee.mjs", "fullBleed": true, "hideBg": true }
    }
  ]
}
```

### 关键新增 Schema 字段速查
- **`meta.cinema`**：`true` 或 `{ world, halation, grain, vignette, warm, seriesTag?, monitorHud? }`。开启后默认 `showProgress: false`、`showWaveform: false`，并按世界匹配默认 `captionStyle`。`seriesTag` 默认 `'VIBE 知识大赏'`。
- **单场景跨世界切换 `scene.world`**：可选覆盖当前幕的电影世界（属于 **8 套** `VALID_CINEMA_WORLDS`）。主世界用暗夜（`vibe-nocturne` / `vibe-blueprint` / `vibe-chalk`）时，长片（`≥ 40s`）推荐在日常举例/寓言/博物幕写 `scene.world: "vibe-fable"`（或 `"vibe-editorial"` / `"vibe-botanical"`）切出暖米白/羊皮纸反差；双端播放器在渲染当前幕与跨镜转场前幕（`prevSceneCanvas`）时均各自调用 `resolveSceneCinemaConfig(meta, targetScene)`，保证跨世界丝滑融合。
- **子帧平均运动模糊 `meta.motionBlur` / `scene.motionBlur` & `--motion-blur`**：
  - 允许传 `boolean` 或对象 `{ enabled?: boolean, samples?: 2..12, shutterAngle?: 30..360, transitionsOnly?: boolean }`（默认 `{ enabled: false, samples: 5, shutterAngle: 180, transitionsOnly: true }`，传 `true` 或 CLI `--motion-blur` 自动开启）。
  - 双播放器（WebCodecs 与 CDP）仅在激活帧用离屏累加器 `mbAccumCanvas` 对子时间戳 `tSub = clamp(timeSec + ((k / (N - 1)) - 0.5) * span, 0, totalDuration)` 做精确算术平均（`globalAlpha = 1 / (k + 1)`），静止帧零开销、**100% 通过 `--det` 字节级确定性校验**。
- **确定性写实底板混合分层 `scene.videoPlate`**（90% 纯代码 + 1–3 个写实底板）：
  - 允许字符串路径或对象 `{ src, startSec?: number, opacity?: 0..1, blurPx?: number, brightness?: number, contrast?: number, fit?: 'cover'|'contain', vignette?: 0..1 }`（严格路径防穿越）。
  - 静态图（`.png/.jpg/.jpeg/.webp`）直接挂载；本地视频（`.mp4/.webm/.mov/.mkv`）**严禁使用不稳定的 `<video>.currentTime`**，引擎通过 `prepareVideoPlates` 在渲染前调用 `ffmpeg` 按精确 `fps` 预抽为确定性 JPEG 帧序列（`/__plates__/<sceneId>/f_%05d.jpg`），双播放器在 `drawUnder`/`draw` 之前调用 `drawVideoPlate` 合成，**100% 通过 `--det`**。
- **精密监视器壳子 & 自适应字幕盒（高定爆款推荐组合）**：
  - **`meta.hudStyle: "cinema-monitor"`**（或 `meta.cinema.monitorHud: true`）：自动激活 `drawCinemaMonitorHud`，呈现四角取景框 `┌ ┐ └ ┘`、左上 `● <seriesTag> / <chapterLabel>`、右上 12 柱实时音频频谱 + `WORLD <A..H>` + `BEAT xx/yy`、底部全宽 2px 进度线，自适应暗底/浅底世界与 9:16 顶部 12%/底部 22% 安全区。
  - **`meta.captionStyle: "cinema-glass"`**：自适应毛玻璃圆角字幕盒——暗底世界渲染半透明深蓝黑圆角盒 + 琥珀金句内阅读进度线，切到浅底世界（`isLight: true`）自动变为暖米白圆角盒 + 朱砂红进度线；保留 `{}` 金 / `{!}` 红染色，9:16 严守 `cx = W * 0.50`（`540px`）光学居中。
- **默认纯音效规范（`meta.bgm: "none"`）**：CodePop 全局默认不生成自制合成音乐，只输出干净的物理拟音/转场音效（与可选配音），发抖音时直接叠加官方曲库热曲；同时引擎在 `bgm: "none"` 下自动启用**静音视觉节拍时钟**（默认 `112.5 BPM`），让监视器频谱、`BEAT xx/yy` 与画面呼吸依然精准卡拍。CLI 可用 `--no-bgm` 强制剥离任意分镜的音乐（含 `bgmFile`）。（旧内置 `"vibe-112"` / `"ambient-drone"` 仅作显式兼容保留。）
- **`meta.musicKey`**：默认 `'F'`，支持 `'C'|'D'|'E'|'F'|'G'|'A'|'B'|'Am'|'Dm'|'Em'|'Fm'|'Gm'`，用于 `bell`/`pluck`/`soft-piano` 调内定音。
- **`meta.snapSubtitlesToBeat`**：`boolean`，开启后自动通过 `BeatGrid` 将 `scene.subtitles` 起始时间吸附至半拍网格。
- **17 种转场（含 Vector Law 运动中段切镜）`scene.transition` + `scene.transitionOptions`**：
  - **Vector Law + Cut Mid-Motion 核心转场**：
    - **`'vector-whip'`**：前半段（`p < 0.5`）前镜按 `power4.in` 沿 `direction`（`'left'|'right'|'up'|'down'`，默认 `'left'`）加速甩出，在速度峰值 `p = 0.5` 切镜，后半段（`p >= 0.5`）后镜沿**完全同向**以 `power4.out` 高速滑入制动，死守 The Film's Current 主气流方向。
    - **`'zoom-match'`**：Z 轴同号动量继承——默认 `direction: 'in'` 时前镜 `1 → 1.85` 冲镜淡出、后镜 `0.58 → 1.0` 同向推进落位；`direction: 'out'` 时前镜缩进中心、后镜从外缩小落位，绝不 Z 轴反冲。
  - **真跨镜电影过渡**：**`'dissolve'`**（默认 `0.55s`，跨镜叠化 + 微呼吸缩放）与 **`'zoom-through'`**（默认 `0.55s`，穿屏放大淡出 + 后镜涌现）。
  - `scene.transitionOptions`：`{ durationSec?: number, axis?: 'x'|'y'|'z', direction?: 'left'|'right'|'up'|'down'|'in'|'out', cutMidMotion?: boolean, velocity?: number, blurPx?: number, scale?: number }`。
  - 所有相邻切点均由 **`src/seam-gate.mjs`（Seam Gate）** 自动校验并在 `codepop validate`（`[seam]`）与 `codepop audit --script`（`Seam:`）输出台账与告警（`SEAM_Z_REVERSAL`、`SEAM_AXIS_FLIP`、`SEAM_MONOTONY`、`SEAM_STATIC_HOLD`、`SEAM_CINEMA_ABRUPT`、`SEAM_DENSE_HEADLINE`）。
- **`scene.sfx` 增强事件**：
  - 支持全部 23 种拟音与调内乐器：`'shatter'` | `'rewind'` | `'clatter'` | `'spark'` | `'page'` | `'gear'` | `'drop'` | `'sub-drop'` | `'chime'` | `'swell'` | `'tick'` | `'bell'` | `'pluck'` | `'soft-piano'` | `'hush'`（以及基础 `'pop'|'boing'|'whoosh'|'click'|'sparkle'|'ding'|'glitch'|'alarm'`）。
  - 支持定位与防重：`{ time?: number, atBeat?: number, atBar?: number, type: string, gain?: number, note?: string | number, key?: string, rotate?: boolean /* default true */, durationSec?: number }`。
- **`scene.hush`**：快捷声明 2–3s 绝对静音槽（`{ timeSec, durationSec }` 或数组），在定理/金句落地瞬间对 BGM 做 `0.12s 淡出 → 数字静音 → 0.25s 淡入`。

---

## 3. 八大精品电影世界（`CINEMA_WORLDS`）与跨世界反差切换

每部作品先锁定 **1 套主世界** 作为视觉基准，同时保留固定语义三色（如暗夜科普推荐**冰蓝 `#64E3F6` 秩序/基准 · 琥珀金 `#F8C967` 定律/关键量 · 珊瑚红 `#FC593F`/`#E84B75` 无序/错误/热寂**）。对于 **≥ 40s 的长片**，推荐在论证举例/手绘推导/工程剖面幕通过 **`scene.world`** 切出深浅或材质反差（如 `vibe-nocturne` ↔ `vibe-fable` / `vibe-chalk` / `vibe-blueprint` / `vibe-botanical`），打破全程单一视觉疲劳，再切回主世界收束高潮（以下默认值与 `src/schema.mjs` 及 `src/web/cinema-look.mjs` 单一数据源严格一致）：

| 世界名 | 气质定位 & 最佳题材 | 底盘 / 氛围 / 材质 | `halation` | `grain` | `vignette` | `warm` | 默认字幕样式 |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **`vibe-nocturne`** *(极夜蓝金 · WORLD A)* | 数学、信息论、CS、物理、实时微实验 *(不确定时默认)* | `#010104` 深空 + `#0B1830` 深蓝光池 + 380 星点 + 彗星轨迹；高通透泛光 | `0.55` | `0.045` | `0.52` | `0.15` | `cinema-bilingual` |
| **`vibe-gilded`** *(鎏金典籍 · WORLD B)* | 思想史、科学编年史、人物传记、经典证明 | `#070401`/`#271B10` 暖暗画室切 `#030306` 现代冷暗；悬浮金尘 Bokeh + 滚轮年份 + 朱砂文献印 | `0.42` | `0.04` | `0.62` | `0.35` | `cinema-gilded` |
| **`vibe-fable`** *(暖色寓言 · WORLD C)* | 心理学、行为经济学、生物本能、动物→人类寓言 | `#F5EFE2` 暖米白纸纹浅底（`isLight: true`，另备暗版 `darkBg`）+ 3 层扁平插画视差 + 常驻 0–150 仪表盘 | `0.25` | `0.035` | `0.38` | `0.25` | `cinema-serif` |
| **`vibe-editorial`** *(纸本杂志 · WORLD D)* | 产品拆解、系统工程、博物科普、设计/建筑原理、财经图解 | `#F4EFE6` 暖米白纸纹（`isLight: true`）+ `#1A1D24` 深墨正文 + 蓝图钴蓝/朱砂克制强调 | `0.12` | `0.025` | `0.18` | `0.12` | `cinema-serif` |
| **`vibe-ink`** *(东方水墨宣纸 · WORLD E)* | 历史典故、东方哲学、诗词文学、文化史 | `#EFE9DC` 暖宣纸（`isLight: true`，另配 `#0D1114` 暗墨）+ 宣纸纤维肌理 + `#C83E37` 朱砂印 | `0.15` | `0.03` | `0.22` | `0.18` | `cinema-serif` |
| **`vibe-chalk`** *(12fps 粉笔黑板 · WORLD F)* | 数学推导、物理直觉、纵横宇宙“按二拍”手绘科普 | `#121C18` 深墨绿黑板（`isLight: false`）+ 粉笔擦痕纹理 + `#F2EFE4` 粉笔白 + `drawChalkStroke` 12fps 沸腾感 | `0.10` | `0.055` | `0.42` | `0.10` | `cinema-serif` |
| **`vibe-blueprint`** *(工程蓝图/热成像 · WORLD G)* | 系统架构、航天/通信光缆、芯片硬件拆解、热成像与遥测 | `#0A1D37` 深钴蓝（`isLight: false`）+ 细毫米网格与坐标刻度 + `#E6F1FF` 精密白 + `#38BDF8` 荧光青 / `#FB923C` 警示橙 | `0.26` | `0.03` | `0.36` | `0.05` | `cinema-glass` |
| **`vibe-botanical`** *(复古铜版博物 · WORLD H)* | 生物解剖、生态演化、自然博物、经典图鉴与科学手稿 | `#EFE4CE` 暖羊皮纸（`isLight: true`）+ 双线铜版框与纸纤维纹 + `#241B12` 深褐墨 + `#2D5A43` 铜版绿 / `#B3472A` 赭红 | `0.08` | `0.032` | `0.24` | `0.28` | `cinema-glass` |

### 各世界配色语义速查（颜色即词汇）
- **`vibe-nocturne`**：白 `#F8F9F8` 主体 | 金 `#F8D893` 惊奇/真相/规律 | 冰蓝 `#64E3F6` 基准/已知/可证 | 玫红 `#E84B75` 错误/噪声/矛盾。*注意：星点与彗星仅做氛围与片名卡，正文必须画具象实物并放进 `drawUnder`。*
- **`vibe-gilded`**：象牙白 `#E8E3D9` 正文 | 鎏金 `#DDBD74`/`#F4E0B7` 年份/洞见/关键词 | 朱砂 `#D9583C`/`#C94027` 否定/悖论/竖排`文献`印。
- **`vibe-fable`**：暖白 `#FFFAEB` 基准 | 米纸 `#D4CABA` 规则卡（微倾 `-1°`） | 规则金 `#EEC672` 行为规律 | 超常红 `#FC593F` 超常刺激/仪表红区。
- **`vibe-editorial`**：暖纸 `#F4EFE6` 底 + 深墨 `#1A1D24` 线稿与字体 | 蓝图钴蓝 机械/结构基准 | 朱砂红 关键剖面/异常标注。*（浅纸底高饱和 `FLOOD` 阈值更宽松，但强调色仍应克制在 ≤10% 内。）*
- **`vibe-ink`**：宣纸 `#EFE9DC`（或暗墨 `#0D1114`）+ 浓淡墨阶（焦/浓/重/淡/清）| 朱砂 `#C83E37` 落款印章/点睛之笔 | 泥金 典籍/核心词。
- **`vibe-chalk`**：墨绿黑板 `#121C18` + 粉笔白 `#F2EFE4` 主推导 | 粉笔黄 `#F7D774` 关键定律 | 粉笔蓝 `#7CD4FD` 已知量/辅助线 | 粉笔粉 `#F472B6` 悖论/反例。*搭配 `ctx.kit.stepFps(lt, 12)` 与 `ctx.look.drawChalkStroke` 呈现 12fps 手绘主体 + 30fps 丝滑运镜的“按二拍”混合帧率。*
- **`vibe-blueprint`**：深钴蓝 `#0A1D37` + 精密白 `#E6F1FF` 结构图 | 荧光青 `#38BDF8` 信号/数据通路 | 警示橙 `#FB923C` 热点/瓶颈/异常阈值。
- **`vibe-botanical`**：暖羊皮纸 `#EFE4CE` + 深褐墨 `#241B12` 铜版雕线 | 铜版绿 `#2D5A43` 生命/自然标本 | 赭红 `#B3472A` 注释/关键解剖结构。

---

## 4. 双层 Canvas 架构（`drawUnder` + `draw`）与全能模板

CodePop 将自定义模块分为两层，再经单一合成画布执行跨场景转场（零双层叠绘 Bug），**全程不导出 DOM `render()` 即可自动锁定 100–145+ fps WebCodecs**：

1. **`export function drawUnder(g, ctx)`** *(实体底层，不吃 Halation 泛光)*：放房间离线背景 Plate、纸纹/宣纸、剖面墙体、实心细胞/珠子/黄铜/插画角色/剪影——保住锐利边缘与饱和色，彻底防大色块过曝发白。
2. **`export function draw(g, ctx)`** *(发光前景层，仅此层吃双级阈值 Halation)*：放炽热曲线、光源、星野、彗星、丁达尔光束、镜头散景 Bokeh、热笔尖。

### 完整现代电影 Custom 场景模板（兼容 `16:9` 与 `9:16`）

```js
// 100% 确定性纯函数：仅依赖 ctx.lt / ctx.timeSec / ctx.beatEnergy / ctx.beatGrid
// 严禁 Date.now() / Math.random() / requestAnimationFrame / 外网 URL

let cachedPlate = null;
let plateKey = '';

export function drawUnder(g, ctx) {
  const { width: W, height: H, lt, kit, look, meta, beatGrid } = ctx;
  const world = look.getWorld(meta?.cinema?.world || 'vibe-gilded');
  const isPortrait = H > W;

  // 1. 房间化离线预绘背景 Plate（一次绘制+烘焙模糊，每帧零开销视差）
  const key = `${W}x${H}:${world.name}`;
  if (!cachedPlate || plateKey !== key) {
    cachedPlate = look.createRoomPlate(W, H, (pg, pw, ph) => {
      pg.fillStyle = world.bg;
      pg.fillRect(0, 0, pw, ph);
      // 边缘绘制暗色书架/拱窗剪影，留空画面中央
      pg.fillStyle = '#120B07';
      pg.fillRect(0, 0, pw * 0.14, ph);
      pg.fillRect(pw * 0.86, 0, pw * 0.14, ph);
    }, { blurPx: 6, seed: 7 });
    plateKey = key;
  }

  // 2. 跨数量级对数缩放相机（丝滑推拉无漂移）
  const k = kit.easeInOutCubic(kit.clamp((lt - 0.5) / 4.0, 0, 1));
  const cam = look.createLogCamera({
    s0: 1.0, s1: 3.2, x0: 0, y0: 0, x1: 0, y1: -40, width: W, height: H,
  });
  const st = cam.eval(k);

  look.drawRoomPlate(g, cachedPlate, W, H, {
    parallaxX: -st.x * 0.45, parallaxY: -st.y * 0.45, zoom: 1 + (st.s - 1) * 0.35, alpha: 1,
  });

  // 3. 实体材质：黄铜刻度环 + 物理剖面 + 双色边缘光无脸剪影（竖屏仍严守 cx = W * 0.50 视觉居中，靠左右对称 12-13% 留白避让抖音右侧图标）
  const cx = W * 0.5;
  const cy = isPortrait ? H * 0.42 : H * 0.46;
  const r = Math.min(W, H) * 0.22;

  look.drawBrassRing(g, cx, cy, r, {
    thickness: 14, ticks: 48, angle: lt * 0.18, highlightAngle: -0.7, alpha: 0.95,
  });

  // 节拍对齐微动（基于 BeatGrid 与真实 30Hz beatEnergy）
  const pulse = 1 + (ctx.beatEnergy || 0) * 0.04;
  const loupeX = isPortrait ? W * 0.72 : W * 0.76;
  const loupeY = isPortrait ? H * 0.56 : H * 0.44;
  look.drawLoupe(g, loupeX, loupeY, Math.min(W, H) * 0.11, (lg) => {
    look.drawBrassRing(lg, 0, 0, r * 0.45 * pulse, { thickness: 6, ticks: 24, angle: lt * 0.18 });
  }, { zoom: 4.5, rimColor: '#DDBD74', handleAngle: 0.8 });

  // 如属纸本/水墨世界可叠加确定性纤维纸纹
  if (world.name === 'vibe-editorial' || world.name === 'vibe-ink') {
    look.drawPaperTexture(g, W, H, { tone: world.bg, fiberAlpha: 0.18, deckle: true, seed: 11 });
  }
}

export function draw(g, ctx) {
  const { width: W, height: H, lt, duration, kit, look } = ctx;
  const isPortrait = H > W;

  // 4. 发光层：丁达尔光束 + 镜头散景 + 炽热冷却曲线（仅此层吃 Halation）
  look.drawLightShafts(g, lt, { x: W * 0.16, y: 0, angle: 0.35, len: H * 1.1, a: 0.05 });
  look.drawBokeh(g, W, H, lt, { seed: 19, n: 14, a: 0.045 });

  const pts = [];
  const cx = W * 0.5;
  const cy = isPortrait ? H * 0.42 : H * 0.46;
  for (let i = 0; i <= 60; i++) {
    const u = i / 60;
    pts.push([cx - 220 + u * 440, cy + Math.sin(u * Math.PI * 3) * 70]);
  }
  const drawProg = kit.easeOutCubic(kit.clamp((lt - 0.3) / 3.2, 0, 1));
  const coolHeat = kit.clamp(1 - (lt - 3.5) / 1.2, 0.15, 1); // 平滑冷却，严禁单帧硬开关
  look.drawHotCurve(g, pts, { progress: drawProg, heat: coolHeat, width: 3.5, coolColor: '#64E3F6' });

  // 5. 低调章节标（双画幅自动避让安全区）
  const hudA = kit.clamp(lt / 0.6, 0, 1) * kit.clamp((duration - lt) / 0.6, 0, 1);
  look.drawChapterTagCinema(g, { num: '01', zh: '惊', en: 'SURPRISE', alpha: hudA, width: W, height: H });
}
```

---

## 5. `ctx` 注入对象与 `ctx.look` 全量 API 参考

所有 `type: "custom"` 场景在 WebCodecs 与 CDP 双端均获得统一 `ctx`：
- 基础时钟与画布：`ctx.lt`（场景局部秒）、`ctx.timeSec`（全片秒）、`ctx.duration`、`ctx.width`、`ctx.height`、`ctx.fps`、`ctx.props`
- **新增运行时上下文**：
  - `ctx.meta`：完整归一化分镜 `meta`（含 `meta.cinema`、`meta.musicKey`、`meta.aspect` 等）
  - `ctx.beatEnergy`：当前帧真实音频/合成 `0..1` 能量标量（保留 `ctx.beat` 兼容）
  - `ctx.beatGrid`：由 `createBeatGrid(meta.bpm, meta.beatOffset)` 生成的确定性节拍时钟：
    - `{ bpm, offset, beatSec, barSec, bar(n), beat(n), half(n), e8(n), snap(sec, div = 0.5), phase(sec) }`（1 bar = 4 beats）
- 确定性工具箱：`ctx.kit`（`clamp, lerp, remap, easeOutCubic, easeInOutCubic, spring, popScale, floatWave, wiggle, seededRandom, alphaColor, resolveAsset, renderMotionText, stepFps, stepJitter, ...`）
  - **“按二拍”12fps 混合帧率原语**：
    - `ctx.kit.stepFps(t, fps = 12)`：将连续时间 `t` 量化至 12fps 步进，让手绘/粉笔/定格主体呈手工质感，同时相机（`createLogCamera`）与光束继续 30/60fps 丝滑推进；
    - `ctx.kit.stepJitter(t, fps = 12, seed = 1, amp = 1)`：按 12fps 步进帧索引返回确定性 `{ dx, dy, rot }`（稳定落在 `[-amp, amp]`），制造《蜘蛛侠：纵横宇宙》式线条沸腾感（boil）。
- 电影美学工具箱：**`ctx.look`**（完整导出表如下）
- 物理与大尺度演出原语库：**`ctx.sim`**（来自 `src/web/physics-kit.mjs`，共 9 组，详见第 5.2 节）

### 5.1 `ctx.look` 电影美学与外壳 API

| 类别 | 函数 / 符号 | 签名 | 用途与关键要点 |
| :--- | :--- | :--- | :--- |
| **世界配置** | `worlds` / `getWorld` / `resolveSceneCinemaConfig` | `resolveSceneCinemaConfig(meta, scene)` | 解析 **8 套**电影世界与单场景 `scene.world` 跨世界覆盖（含 `isLight`/`bg`/`halation`/`grain`/`vignette`/`warm`） |
| **房间景深** | `createRoomPlate` | `createRoomPlate(w, h, drawFn, { blurPx=6, seed=1 })` | 离线预绘房间/建筑背景并烘焙景深模糊，返回可复用 Canvas（放模块外缓存，避免每帧重绘） |
| **房间景深** | `drawRoomPlate` | `drawRoomPlate(g, plate, w, h, { parallaxX, parallaxY, zoom, alpha })` | 零开销视差绘制房间 Plate（典型视差 `0.4–0.5×` 相机位移） |
| **对数相机** | `createLogCamera` | `createLogCamera({ s0, s1, x0, y0, x1, y1, width, height })` | 返回 `{ eval(k), project(lx, ly, state), screenScale(state) }`，严格 `exp(lerp(ln s0, ln s1, k))` + `1/s` 焦点加权 |
| **物理材质** | `drawBrassRing` | `drawBrassRing(g, cx, cy, r, { thickness, ticks, angle, highlightAngle, alpha })` | 斜切高光黄铜刻度环（旋转时高光方位锁定光源，刻度随动） |
| **物理材质** | `drawHotCurve` | `drawHotCurve(g, pts, { progress, heat, width, coolColor })` | 前端白热炽铁笔尖 + 尾部平滑冷却余烬/冷色曲线（放 `draw` 吃 Halation） |
| **物理材质** | `drawLoupe` | `drawLoupe(g, cx, cy, r, drawInsideFn, { zoom, rimColor, handleAngle })` | 光学黄铜放大镜（圆形裁切 + 金属框高光，内部按 `zoom` 重绘同一套微几何） |
| **物理材质** | `drawCutaway` | `drawCutaway(g, x, y, w, h, { wallColor, coreColor, pores, seed })` | 物理纵剖面/多孔材质槽（血管、耳蜗、管道、器壁内部世界） |
| **人物剪影** | `drawSilhouetteFigure` | `drawSilhouetteFigure(g, cx, cy, height, { rimLeft, rimRight, pose, alpha })` | 双色边缘光无脸人文剪影（冷月背光 + 暖烛手光，严禁卡通脸） |
| **纸本宣纸** | `drawPaperTexture` | `drawPaperTexture(g, w, h, { tone, fiberAlpha, deckle, seed })` | 确定性纤维纸纹与毛边（`vibe-editorial` / `vibe-ink` / `vibe-botanical` 与文献手稿页） |
| **12fps 粉笔** *(新增)* | `drawChalkStroke` | `drawChalkStroke(g, pts, { progress, color, width, t, fps=12, seed=1 })` | 基于 `stepFps`/`stepJitter` 按 12fps 绘制带粉笔颗粒与线条沸腾感（boil）的手绘曲线/折线（`vibe-chalk` 核心笔刷） |
| **光学氛围** | `drawStarfield` / `drawComet` | `drawStarfield(g,w,h,lt,opts)` / `drawComet(g,x,y,vx,vy,opts)` | 夜曲 380 闪烁星野与白热核心彗星 |
| **光学氛围** | `drawLightShafts` / `drawBokeh` | `drawLightShafts(g,lt,opts)` / `drawBokeh(g,w,h,lt,opts)` | 窗口/台灯丁达尔光束（`a ~0.045–0.06`）+ 前景镜头散景光斑 |
| **光学后处理** | `applyHalation` / `applyFilmGrainAndVignette` | 引擎自动调用（也可手动中间层调用） | 双级 `1/4+1/8` 阈值泛光（绝不跑慢速全屏 blur）+ 确定性胶片颗粒与冷暖暗角 |
| **字幕与 HUD** | `parseCinemaMarkup` / `drawCinemaSubtitles` | 自动由 `scene.subtitles` 触发 | 双画幅响应式无框字幕 + **`cinema-glass`** 深浅自适应毛玻璃圆角字幕盒（含句内进度条），解析 `{gold}` / `{!red}` 内联染色 |
| **字幕与 HUD** | `drawCinemaMonitorHud` | `drawCinemaMonitorHud(g, { width, height, timeSec, totalDuration, world, seriesTag, chapterLabel, beatEnergy, beatGrid, alpha })` | 精密监视器外壳：四角取景框、`seriesTag / chapterLabel`、12 柱确定性实时频谱、`WORLD A..H`、`BEAT xx/yy` 与底部 2px 进度线 |
| **字幕与 HUD** | `drawYearOdometerHud` / `drawChapterTagCinema` / `drawTitleCard` | 传入 `{ width, height, ... }` 自动双画幅避让 | 滚轮鎏金年份+`文献`朱印 / 30% 低调章节标 / 8 世界专属片名卡 |

### 5.2 `ctx.sim` 物理与大尺度演出原语速查表（`src/web/physics-kit.mjs`，共 9 组）

所有 `ctx.sim` 物理与空间模拟均以固定步长 `dt = 1/60` 或纯解析数学确定性计算（**严禁 `Math.random()` / `Date.now()` / 外网地图瓦片**），保证乱序任意时间戳 `t` 逐像素 100% 一致，并原生适配 `16:9` / `9:16`（`cx = W * 0.50` 视觉居中）及暗夜/浅底世界。推荐在模块顶层（或按配置 key 缓存）创建一次模拟实例，渲染帧直接传入局部时间 `lt`：

| 演出原语 | 工厂 / 绘制签名 | 核心视觉与物理行为 | 典型用途 |
| :--- | :--- | :--- | :--- |
| **1. 落杯破碎与倒带失败** | `createShatterGlass(opts)` + `drawShatterGlass(g, sim, t, opts)` | 玻璃杯下落（`dropDuration`）撞击透视桌面碎裂成 36–48 块确定性刚体碎片（重力+旋转+地面弹跳）；支持 `rewindStart` / `rewindFailAt` 展示 `[<< ATTEMPTING REWIND // t → -t]` 回溯虚线短暂回聚后物理失稳二次崩塌 | 不可逆过程、时间之箭、破镜难圆钩子 |
| **2. 分子碰撞扩散腔室** | `createParticleBox(opts)` + `drawParticleBox(g, sim, t, opts)` | 48 颗冰蓝/琥珀金分子在左半腔做真实 2D 弹性碰壁与粒子间碰撞；`dividerOpenAt` 抽掉隔板自然扩散全腔；自动统计左右分子数、计算微观态数 `W = C(N, k)` 并渲染 `MICROSTATES (W)` 读数面板 | 统计力学、热力学第二定律、扩散与概率 |
| **3. 咖啡牛奶涡流扩散** | `drawSwirlDiffusion(g, cx, cy, r, t, opts)` | 精细俯视陶瓷杯（杯耳+柔阴影）+ 深棕浓缩液面 + 确定性阿基米德螺旋奶泡随 `progress ∈ [0,1]` 旋转、拉伸、羽化并趋于均匀（暗夜与暖米白 `vibe-fable` 均高质感） | 日常生活类比幕（切 `scene.world: "vibe-fable"`） |
| **4. 刚体积木塔倒塌** | `createBlockTower(opts)` + `drawBlockTower(g, sim, t, opts)` | 7–9 层阶梯彩色积木竖立 → `collapseAt` 受微扰动后按重力+角动量+地面碰撞确定性倾倒散落并静置；支持比例胶囊（如 `1 : 32,247,603,683,100`） | 有序态 vs 无序态数量级悬殊、系统崩塌 |
| **5. 3D 旋转 DNA 负熵流** | `drawHelixStream(g, cx, cy, r, t, opts)` | 左侧有序冰蓝能量射线射入中央虚线能量环 + 中央 3D 深度排序旋转双螺旋（金/冰蓝碱基对）+ 右侧珊瑚红无序高熵废热粒子喷散 + 底部双对比公式胶囊（如 `ΔS_生命 < 0` vs `ΔS_宇宙 > 0`） | 生命以负熵为食、耗散结构、系统开放性 |
| **6. 公式爆发 / 滚轮 / 高斯扫描** | `drawFormulaHero(g, x, y, t, opts)` / `drawOdometerCounter(g, x, y, value, opts)` / `drawGaussianScan(g, x, y, w, h, t, opts)` | 屏高 20%+ 超大核心字与科学公式爆发（支持 `_` 下标、`^` 上标、语义分色与胶囊副注）；等宽不抖动滚轮计数（千分位/科学计数法）；发光扫描光头高斯钟形分布曲线 | `8.6s` 核心概念大字、定理降临、天文级数字飙升、正态分布 |
| **7. 宇宙/历史时间轴与三卡片** | `drawCosmosTimeline(g, x, y, w, t, opts)` | 左低熵冰蓝 → 中当前琥珀金点 → 右热寂珊瑚红渐变时间轴 + 节点标 + 下方 1–3 张发光极简概念卡片逐拍显现 | 终章升华、宇宙尺度收束、三要点总结回顾 |
| **8. 3D 离线地球大圆弧线飞越** *(新增王炸)* | `drawGlobeArc(g, cx, cy, r, t, opts)` | 纯数学 3D 正交球面投影 + 离线五大洲轮廓 + 菲涅尔大气辉光 + 经纬网；自动跟踪自转将镜头从 `from`（默认上海 `31.2, 121.5`）飞至 `to`（默认旧金山 `37.8, -122.4`）；球面跃起大圆光弧（`arcHeight`）+ 真实 Haversine 公里距离（如 `9,890 km`）与光速/光纤耗时遥测（如 `0.07 s`） | 跨洋通信（“0.07 秒跨越太平洋”）、全球航线、光速/延迟科普、历史大航海 |
| **9. 跨数量级空间跃迁** *(新增王炸)* | `drawScaleWarp(g, cx, cy, w, h, t, opts)` | 对数数量级 `exp10` 连续插值（默认 `fromExp = -9` 纳米 → `toExp = 7` 地球直径，支持自定义 `stops: [{ exp, label, icon }]`）+ 同心高速透视尺度环 + 确定性放射速度线 + 滚动 `10^-9 m → 10^7 m` 标尺与锚点名 | 从芯片晶体管/原子一镜穿到地球轨道、「One Native Move」大尺度变形转场 |

> **爆款铁律：** 能用 `ctx.sim` 演真物理过程或大尺度跃迁，绝不画静态箭头配圆角卡片；语义三色保持**冰蓝（秩序/输入）· 琥珀金（规律/焦点）· 珊瑚红（混乱/废热/警示）**，一镜内同时呈现“变化前”与“变化中”的因果张力。

---

## 6. 音频工程：调内乐器、物理拟音、静音槽、`-10dB` 闪避与双成片

### 6.1 声音事件表（全部确定性零依赖合成，默认 `rotate: true` 轮换防重）
| 类别 | `type` | 用途与听感 | 推荐参数 |
| :--- | :--- | :--- | :--- |
| **调内乐器** | `bell` / `pluck` / `soft-piano` | 概念揭晓、公式落地、章节起拍、金句定音，按 `meta.musicKey` 精确合调 | `{ atBar: 2, type: "bell", note: "C5", gain: 0.5 }` |
| **物理拟音** | `shatter` / `rewind` / `clatter` / `spark` / `page` / `gear` / `drop` / `sub-drop` | 玻璃碎裂、倒带回卷、木块/积木倒塌、粒子闪烁、翻页/手稿、齿轮、水滴、电影低频下潜重拍（90→32Hz） | `{ atBeat: 4, type: "shatter", rotate: true, gain: 0.72 }` |
| **经典电影音** | `chime` / `swell` / `tick` / `sparkle` | 轻钟提示、推镜气流、计数器脉冲、星尘闪现 | `{ atBeat: 1, type: "swell", gain: 0.55 }` |
| **绝对静音槽** | `hush` 或 `scene.hush` | 定理落地、灵魂反问前的 2–3s 真空静音呼吸（0.12s 淡出 → 静音 → 0.25s 淡入） | `scene.hush: { timeSec: 11.4, durationSec: 2.4 }` |

### 6.2 双声画模式混音与交付
1. **无旁白纯音效流（抖音默认）**：
   - **默认 `meta.bgm: "none"` + `bpm: 112.5`**（零自制音乐，仅保留物理拟音、调内点睛与自动转场音效，音轨干净、画布按 112.5 BPM 静音节拍时钟律动，上传抖音直接选官方曲库）；如需本地生成带真实授权配乐的完整版再配 `meta.bgmFile: "./assets/bgm.m4a"`（`bgmGain: 0.62`）+ `--sfx-only` 双成片。
   - 一条命令同时产出完整混音版与纯拟音无 BGM 复封装版（`-c:v copy` 零重编码）：
     ```bash
     codepop render film.json --aspect 16:9 --fps 30 --engine auto --det \
       --out output/film-full.mp4 \
       --sfx-only output/film-sfx.mp4
     ```
   - **发布分工**：`film-full.mp4` 投 B站 / YouTube / 小红书 / X；`film-sfx.mp4` 投**抖音 / 快手 / 视频号**（开启**原声**保留全部拟音与调内乐器，再在平台曲库从 `0s` 选同款 BGM 叠音）。
2. **磁性旁白解说流（`edge-tts` + 严格 `-10dB` 呼吸 Ducking）**：
   - 推荐声线：`zh-CN-YunxiNeural`（磁性沉稳男声，`voiceRate: "+10%"`–`"+16%"`）、`zh-CN-XiaoxiaoNeural`（清冷理性女声）、`en-US-AndrewNeural`。
   - 引擎自动执行 **-10 dB（~0.316 增益）快起慢放呼吸闪避**（0.08s 压低、0.35s 抬升，停顿处自然回弹 2–4 dB），与 `meta.bgmFile` 及 `scene.hush` 协同无冲突。
   - 屏幕大字严守 **≤ 8 汉字/组、同屏 ≤ 2 组**，完整长句交给旁白与底部字幕。
