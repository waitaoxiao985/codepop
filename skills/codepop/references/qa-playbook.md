# QA 故障恢复手册（闪帧 / 安全区 / 交错文件）

症状 → 原因 → 处理。先查这里，再改片子。

## 闪帧三类

| 症状 | 常见原因 | 处理 |
| --- | --- | --- |
| 场景串入（别的场景闪一帧） | 截图时合成器还停在上一帧；probe 页被复用 | 默认已防：抓帧 settle（双 rAF+图片/字体）、probe 不复用、worker 预热。仍出现先确认没加 `--no-settle`，再跑 `audit` 定位时间点 |
| 整帧变暗一帧 | 同上，或转场淡出点被抽到 | `audit` 结构检测会报 `SINGLE_FRAME_POPS`；有意闪切在 `meta.cuts: [秒]` 声明 |
| 首帧是中段画面 | 探针 seek 后复用页面抓首帧 | 默认已防（新开 worker + 预热丢弃）；`audit` 会报 `first-frame` 类 pop |

- 定位：`codepop audit out.mp4 --film film.mjs` 看 pop 时间；`codepop styleframe film.mjs --times <t-0.04>,<t>,<t+0.04>` 三帧对照。
- 只重渲受影响段：长片用 `--resume-dir` 分段，删掉坏段文件再跑（其余段复用）。
- 不要为消警报改节奏：有意闪白/闪切声明 `meta.cuts` 或 `--allow-ranges 1.0-1.2`。
- 作者侧两个高频元凶：① 场景边界写成双闭区间，边界帧两场景同画；一律左闭右开 `[start, end)`，时间用 `t = frame / fps` 不累加。② 双场景同时淡入淡出叠在黑底上，中点透光率只有 75%，看起来暗一帧；交叉淡化时底层保持不透明、只淡顶层。

## 安全区

- 默认开启，`ctx.safeZone` 恒有矩形。文字被平台 UI 挡住 = 没按 `ctx.safeZone` 布局，先改布局再谈关安全区。
- `check` 报 `TEXT_OUTSIDE_SAFEZONE`：DOM、SVG、Canvas 文字都查。Canvas 文字包围盒按 `textAlign/textBaseline/transform` 估算，贴边 2px 内不报。
- 全屏铺满裁左右（抖音等）：重要文字留在安全区内，背景可以出血。装饰性文字可加 `data-safe-ignore` 豁免检查。
- 封面与成片分别排版：`styleframe --width/--height` 改的是布局不是裁切，竖 3:4、横 4:3 各出一张。

## 交错文件（v2.3 起有机器校验）

- `audit <mp4> --film <film.mjs>` 自动校来源清单：`STALE_ARTIFACT`=源码改了没重渲；`ARTIFACT_MODIFIED`=MP4 被换过；`SIDECAR_MISSING`=旧引擎产物，`--strict-provenance` 时算错误。 / 旧成片

- 每次改 `film.mjs`/`scenes/` 后重新 render，核对输出文件修改时间晚于源码。
- 交付前 `audit` 的正是要交付的那个文件路径，不要凭记忆。
- 接触表 `--sheet` 与 MP4 同一次 render 双产，保证看的是同一版。

## 渲染慢 / 卡住

- 先 `doctor`：缺 Chrome/ffmpeg 会直接报。`--concurrency auto` 已按 CPU/内存选 worker。
- 纯 Canvas/WebGL 走 WebCodecs；含 DOM 自动回退 CDP 并明示，不会静默丢帧。
- 长片加 `--resume-dir <dir> --segment-sec 30`，中断后同命令续跑。
- `--no-settle` 只为赶速度预览，交付禁用（闪帧风险）。
