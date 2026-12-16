<div align="center">

# CodePop

**Code-First 视频引擎。你写电影，不是套模板。**
零 npm 依赖 · 完全离线 · 逐帧确定 · 9:16 1080×2060 与 16:9 1920×1080

[![npm](https://img.shields.io/npm/v/@waitaoxiao985/codepop?label=npm&color=cb3837)](https://www.npmjs.com/package/@waitaoxiao985/codepop)
[![CI](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml/badge.svg)](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml)
![Version](https://img.shields.io/github/v/release/waitaoxiao985/codepop?label=version&color=60a5fa&style=flat)
![License: MIT](https://img.shields.io/badge/License-MIT-ff3b9a.svg)
![Node >= 22](https://img.shields.io/badge/Node-%3E%3D22-2cf6b3.svg)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-ffd23f.svg)

[简体中文](./README.md) · [English](./README.en.md)

</div>

## 安装

```bash
npm i -g @waitaoxiao985/codepop
codepop doctor
# 或免安装：npx @waitaoxiao985/codepop doctor
```

film 里推荐 `import { spring } from 'codepop'`（简短虚拟模块名，Node 与浏览器舞台都解析到内置 SDK），也完全兼容真实包名 `import { spring } from '@waitaoxiao985/codepop'`（含 `/sdk` 后缀）。

---

## 两条旗舰样片，零共享模板

<p align="center">
  <a href="./assets/v2-swiss-editorial.mp4"><img src="./assets/v2-swiss-editorial-preview.gif" alt="秩序 / ORDER 动图预览" width="340" /></a><br />
  <strong>秩序 / ORDER</strong> · 1080×2060 · 12s · Canvas 2D<br />
  <a href="./assets/v2-swiss-editorial.mp4">观看完整 MP4</a> · <a href="./assets/v2-swiss-editorial-sheet.png">接触表</a> · <a href="./examples/v2/swiss-editorial/film.mjs">源码</a>
</p>

暖白纸张、墨黑、一点朱红。四张印刷页自上而下揭开：刊头、三栏网格、几何图示、版权页。

<p align="center">
  <a href="./assets/v2-product-craft.mp4"><img src="./assets/v2-product-craft-preview.gif" alt="FOCUS / 一次勾选 动图预览" width="760" /></a><br />
  <strong>FOCUS / 一次勾选</strong> · 1920×1080 · 12s · 原生 DOM/SVG<br />
  <a href="./assets/v2-product-craft.mp4">观看完整 MP4</a> · <a href="./assets/v2-product-craft-sheet.png">接触表</a> · <a href="./examples/v2/product-craft/film.mjs">源码</a>
</p>

一个安静的任务应用、一枚物理弹簧光标、一次对数相机推近、一个命令面板，以及随音频跳动的电平条。两条片子共用同一引擎与同一套中性 SDK，但不共享任何场景库、版式或视觉风格。每一帧都是 `t` 的纯函数。

## v2 创作闭环：访谈 → 静帧 → 写码 → 看图

1. **访谈。** 内置导演 Skill（`skills/codepop/`）把模糊 Brief 拆成具体决策——立意、受众、视觉隐喻、节奏、声音、红线——并给出可执行的参考，而不是形容词。
2. **静帧。** 动画之前先出图：
   ```bash
   codepop styleframe examples/v2/swiss-editorial/film.mjs --times 1.5,5.2,8.6,11.5
   ```
   亲眼看。构图问题要在最便宜的时候改。
3. **写片。** 一个 `film.mjs`（可选 `scenes/` 与 `assets/`）。原生 DOM、SVG、Canvas 2D、WebGL 完全平权。弹簧、对数相机、纸张/胶片光学、版式助手都来自 SDK。
4. **看接触表。** 每几秒抽一帧并烧录时间戳：
   ```bash
   codepop render film.mjs --sheet 8 --out output/sheet.png
   ```
   再跑客观门禁：
   ```bash
   codepop check film.mjs --json
   ```
   只报可测缺陷：JS/console 错误、NaN/Infinity 样式、CSS keyframes/transition、文字裁切/溢出、黑帧/纯色帧，以及可选 `--det` 非确定性。
5. **渲染。** `codepop render film.mjs --out output/film.mp4` 输出 H.264 + AAC。纯 Canvas/WebGL 自动走页内 WebCodecs 快路径；DOM/SVG 自动回退 CDP，并打印原因。

## 快速开始

环境：**Node.js ≥ 22**、**Chrome 或 Edge**、**ffmpeg**；配音可选 **`edge-tts`**。

```bash
git clone https://github.com/waitaoxiao985/codepop.git
cd codepop
node bin/codepop.mjs doctor

# 0. 创建新作品（默认生成 v2 film.mjs + brief.md）或安装内置导演 Skill
node bin/codepop.mjs init my-film
node bin/codepop.mjs install-skill

# 1. 先出静帧
node bin/codepop.mjs styleframe examples/v2/product-craft/film.mjs --times 1.6,5.2,8.6,10.2

# 2. 客观门禁
node bin/codepop.mjs check examples/v2/product-craft/film.mjs --json

# 3. 接触表 + MP4（支持 --det / --srt / --audit / --quality / --supersample / --gpu）
node bin/codepop.mjs render examples/v2/product-craft/film.mjs --sheet 12 --out output/sheet.png
node bin/codepop.mjs render examples/v2/product-craft/film.mjs --out output/film.mp4 --audit

# 4. 热重载 Studio v2（改 film.mjs 或 scenes/，预览自动刷新）
node bin/codepop.mjs preview examples/v2/product-craft/film.mjs
```

无需 `npm install`。Stage 4 的两条成片在本地生成：
`output/v2-swiss-editorial.mp4` / `output/v2-swiss-editorial-sheet.png` 与
`output/v2-product-craft.mp4` / `output/v2-product-craft-sheet.png`（`output/` 已被 gitignore；仓库内 `assets/v2-*.mp4` 为同一条成片）。

## 命令

| 命令 | 作用 |
| --- | --- |
| `codepop init [dir\|film.mjs] [--aspect 16:9\|9:16\|1:1\|3:4\|4:3]` | 创建 v2 起步 `film.mjs` + `brief.md`（传 `.json` 或 `--legacy` 创建 v1 分镜）；模板默认按 `ctx.safeZone` 布局。 |
| `codepop styleframe <film.mjs> [--times …] [--out dir] [--safe-zone [platform\|none]]` | 静态 PNG 静帧，毫秒级，不跑 ffmpeg；安全区默认开启并画出引导框。 |
| `codepop check <film.mjs> [--json] [--samples N] [--times t1,t2] [--det] [--safe-zone [platform\|none]]` | 无头技术门禁（自动加采字幕边界帧，含 Canvas 文字安全区检查）；有 error 时退出码 1。 |
| `codepop render <film.mjs> [--out film.mp4] [--sheet N\|times] [--quality draft\|standard\|delivery] [--supersample 1..2] [--gpu] [--engine auto\|cdp\|webcodecs] [--det] [--srt out.srt] [--audit [--audit-profile …] [--allow-ranges …]] [--safe-zone [platform\|none]]` | 渲染 MP4、接触表或两者；抓帧默认等合成稳定防闪帧，支持确定性校验、字幕导出与一键成片审计。 |
| `codepop preview <film.mjs>` | Studio v2：热重载、逐帧拖拽、安全区、cues、静帧导出。 |
| `codepop audit <mp4> [--profile technical\|douyin-knowledge] [--film film.mjs] [--allow-ranges …]` | 成片审计。`technical` 查暗场/冻结/结构闪帧（含首尾帧、同亮度串场）；`meta.cuts` 声明有意闪切可豁免；`douyin-knowledge` 追加钩子/静态/过曝/接缝规则。 |
| `codepop install-skill [--target dir] [--dry-run] [--force]` | 将内置导演 Skill 安装到本地 AI Agent 目录（含 Muse `~/workspace/custom-skills`）；带版本戳，过期自动更新。Skill 可独立自举引擎（`scripts/codepop.mjs` 包装器 + `scripts/pipeline.mjs` 一键流水线），不依赖 PATH。 |
| `codepop doctor` | 环境自检（Node ≥ 22、浏览器、ffmpeg、edge-tts）。 |
| `codepop validate <storyboard.json>` | v1 旧分镜校验（传入 `.mjs` 自动转交 `check`）。 |
| `codepop from-repo [dir]` | v1 旧仓库转分镜生成器。 |

## 影片契约

```js
export const meta = { width: 1080, height: 2060, fps: 30, duration: 12 };

export function mount(root, ctx) {
  // 只构建一次舞台：追加 DOM、canvas 或 WebGL canvas。
}

export function render(t, ctx, state) {
  // 画第 t 帧。必须是 t 的纯函数：禁止 Date.now()、Math.random()、CSS keyframes。
}
```

`import { spring, createLogCamera, … } from 'codepop'` 在浏览器舞台与 Node 中都解析到 `src/v2/sdk/index.mjs`。可选 `export const audio = { tracks: [...] }` 加入配音、音乐与音效；`ctx.cues` 提供词级时间戳，`ctx.audioLevelAt(t)` 提供确定性的 30Hz 电平。完整契约见 [`skills/codepop/references/stage-contract.md`](./skills/codepop/references/stage-contract.md)。

## v2 新增能力

- **自由舞台** — DOM、SVG、Canvas 2D、WebGL 平权；任意宽高；一条片子一个自包含 `film.mjs`。
- **音频优先** — 配音/文件/音效多轨，`edge-tts` 词级 cues，音频电平驱动画面，确定性混音，MP4 内嵌 AAC。
- **客观门禁** — `codepop check` 在无头浏览器中抽帧，只报结构化 `{code, severity, t, message, fix}` 缺陷，不打审美分。
- **Studio v2** — 递归热重载（`film.mjs` + `scenes/`）、逐帧拖拽、安全区（douyin / reels / shorts）、cues 时间轴、静帧 PNG 导出、实时音频。
- **双渲染引擎** — 纯 Canvas/WebGL 走页内 WebCodecs（优先软件编码）；DOM/SVG 走 CDP；选择与回退原因都会打印。
- **确定性** — 默认软件 GPU 捕获、种子 PRNG、时间纯函数。`--det` 双重捕获：纯 Canvas 必须逐字节一致；DOM 允许极小的合成器噪点预算。

## v1 已归档为 Legacy

v1 JSON 分镜引擎——20 个预设、8 个固定世界、`from-repo`——仍然可用，所有 CLI 路径不变。实现已移入 [`src/legacy/`](./src/legacy/)，旧路径保留薄 re-export，现有分镜与 import 不受影响。新项目请从 `film.mjs` 开始；v1 只用于复现既有分镜。详见 [`CHANGELOG.md`](./CHANGELOG.md)。

## 开发

```bash
node --check bin/codepop.mjs
npm run validate:examples   # 8/8 v1 分镜
npm test                    # v1 回归 + v2 各阶段
```

硬规则：`dependencies` 保持 `{}`；Node.js ≥ 22；禁止 CDN 或外部字体 URL；影片中禁止 `Date.now()` / `Math.random()` / CSS keyframes；9:16 固定 1080×2060。发版流程见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。

## 文档

- [`skills/codepop/SKILL.md`](./skills/codepop/SKILL.md) — 导演工作流
- [`skills/codepop/references/director-interview.md`](./skills/codepop/references/director-interview.md) — 分轮访谈
- [`skills/codepop/references/vibe-craft.md`](./skills/codepop/references/vibe-craft.md) — 反塑料感判例
- [`skills/codepop/references/stage-contract.md`](./skills/codepop/references/stage-contract.md) — 舞台契约与 SDK
- [`CONTEXT.md`](./CONTEXT.md) — 架构决策
- [`CHANGELOG.md`](./CHANGELOG.md) — 版本说明

## License

MIT
