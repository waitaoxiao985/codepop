<div align="center">

# CodePop

**用一条命令或一份 JSON 分镜，把任意代码仓库变成节拍同步的 9:16 / 16:9 动态图形视频 —— 零 npm 依赖。**

[![CI](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml/badge.svg)](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml)
![Version](https://img.shields.io/github/v/release/waitaoxiao985/codepop?label=version&color=60a5fa&style=flat)
![License: MIT](https://img.shields.io/badge/License-MIT-ff3b9a.svg)
![Node >= 20](https://img.shields.io/badge/Node-%3E%3D20-2cf6b3.svg)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-ffd23f.svg)

[English](./README.md) · [简体中文](./README.zh-CN.md)

</div>

---

## 效果直击

<table>
  <tr>
    <td align="center" width="66%"><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/codepop-showcase-16x9.mp4"><img src="./assets/codepop-16x9-preview.gif" alt="CodePop 16:9 横屏宣传片" width="100%" /></a><br /><strong>16:9 横屏</strong> · <code>candy-pop</code> + <code>pop-128</code><br /><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/codepop-showcase-16x9.mp4">下载 1080p MP4</a></td>
    <td align="center" width="34%"><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/agent-continue-codepop-9x16.mp4"><img src="./assets/agent-continue-9x16-preview.gif" alt="CodePop 9:16 抖音竖屏宣传片" width="230" /></a><br /><strong>9:16 抖音 / Reels</strong> · <code>cyber-neon</code><br /><a href="https://github.com/waitaoxiao985/codepop/releases/latest/download/agent-continue-codepop-9x16.mp4">下载 1080×1920 MP4</a></td>
  </tr>
</table>

<div align="center">
  <img src="./assets/studio-preview.png" alt="CodePop Studio 界面" width="900" /><br />
  <em><strong>CodePop Studio</strong> —— 节拍波形时间轴、在线 JSON 编辑器、安全区辅助线、主题切换与一键 PNG 截帧。</em>
</div>

## 为什么选择 CodePop？

多数代码生视频方案为了渲染 30 秒短片，要先装 400 MB 的 React/Webpack/Puppeteer 全家桶。CodePop 只有一个零依赖的 Node.js ESM 引擎：内置仓库分析、程序化音乐与确定性逐帧渲染。

| | **CodePop** | Remotion | Motion Canvas | Manim |
| :--- | :---: | :---: | :---: | :---: |
| 零 npm 依赖 | **0** | React + Webpack | Vite + TS | Python + LaTeX |
| 一条命令让仓库出片 | **内置** | 手写代码 | 手写代码 | 手写代码 |
| SVG 动效、代码 Diff、设备演示 | **20 种预设** | 自行封装 | Canvas API | Python 脚本 |
| 实时 Studio + JSON 编辑器 | **内置** | Remotion Studio | Motion Canvas UI | 外部预览 |
| 无版权 BGM + 音效 | **5 + 19** | 自行准备 | 自行准备 | 自行准备 |
| 配音自动撑开时间轴 | **内置** | 手动对齐 | 手动对齐 | 手动对齐 |
| 抖音 / Reels 9:16 安全区 | **内置** | 手动计算 | 手动计算 | 手动计算 |
| 内置 AI Agent Skill | **支持** | — | — | — |

## 快速开始

环境要求：**Node.js ≥ 20**（推荐 22+）、**Chrome 或 Edge**、**ffmpeg**；配音可选 **`edge-tts`**。

```bash
git clone https://github.com/waitaoxiao985/codepop.git
cd codepop
node bin/codepop.mjs doctor

# 分析任意仓库，一次导出 MP4 + 预览 GIF + 字幕
node bin/codepop.mjs from-repo /path/to/repo --aspect 9:16 \
  --template launch-reel --render output/promo.mp4 --gif output/promo.gif --srt output/promo.srt

# 或在 http://127.0.0.1:4321 实时预览与调整
node bin/codepop.mjs preview promo.json --audio
```

无需 `npm install`。更多可直接渲染的分镜见 [`examples/`](./examples)。

## v1.6 新特性

- **电影世界**：`meta.cinema: true`（或 `meta.cinema.world`）开启 5 套质感 —— `vibe-nocturne`、`vibe-gilded`、`vibe-fable`、`vibe-editorial`、`vibe-ink`，含光晕、胶片颗粒、暗角、冷暖、对数缩放相机、房间底板缓存与物理材质套件。双画幅（16:9 & 9:16）样片见 `examples/vibe-paper-fold.json`。
- **跨镜转场**：`dissolve` 与 `zoom-through` 在叠化期间同时渲染前后两镜；转场共 15 种。
- **节拍网格音频**：`meta.musicKey` 让所有乐器落在调内，`sfx[].rotate` 轮换拟音变体，`scene.hush` 插入静音槽，旁白期间 BGM 严格压低 10 dB。
- **Anti-Slop 质检**：`codepop audit <mp4> --script storyboard.json` 给成片打 0–100 分（黑帧、卡帧、单帧跳变、强调色泛滥、前 3 秒钩子、字幕 lint）；`validate --strict` 与 `render --det` 分别校验字幕与逐字节确定性。
- **此前版本**：渲染提速（`--quality`、`--gpu`、`--browser-gpu`、`bench`）、节奏导演器（`meta.bpm`）、`custom` 自定义场景与 WebCodecs 引擎（`--engine`）。完整历史见 [`CHANGELOG.md`](./CHANGELOG.md)。

## 分镜 JSON

```json
{
  "meta": { "title": "Launch Video", "aspect": "9:16", "fps": 30, "theme": "cyber-neon", "bgm": "pop-128" },
  "scenes": [
    { "type": "hook-burst", "duration": 3, "caption": "Ship videos like code.",
      "props": { "badge": "NEW", "headline": "CODE → VIDEO", "subheadline": "One command. Zero deps." } },
    { "type": "terminal-pop", "duration": 4, "transition": "pop-zoom", "caption": "Render in seconds.",
      "props": { "title": "RENDER", "command": "codepop render storyboard.json --out promo.mp4" } },
    { "type": "cta-finale", "duration": 3, "transition": "flash-drop",
      "props": { "title": "Built with CodePop", "cta": "Star on GitHub" } }
  ]
}
```

内置 20 种场景（含 `montage` 与 `custom` 自定义画布）、5 套主题、5 套视觉风格、5 套电影世界、6 种 BGM 选项（5 套程序化风格 + `none`）、19 种音效与 15 种转场（画幅预设：`9:16` = `1080×2060`、`16:9` = `1920×1080`、`1:1` = `1080×1080`）—— 运行 `codepop --help` 或浏览 [`examples/`](./examples)。

## 命令行

| 命令 | 作用 |
| :--- | :--- |
| `from-repo [dir]` | 分析仓库并生成可直接渲染的分镜（`--aspect`、`--theme`、`--style`、`--lang`、`--template`、`--out`、`--render`）。 |
| `preview <storyboard>` | 启动带 SSE 热重载的 Studio（`--port`、`--audio`）。 |
| `render <storyboard>` | 导出 MP4、紧凑 GIF、`.srt` 字幕或 PNG 关键帧（`--out`、`--gif`、`--srt`、`--stills`、`--sheet`、`--motion`、`--sfx-only`、`--no-vo`、`--quality`、`--gpu`、`--browser-gpu`、`--engine`、`--concurrency`、`--supersample`、`--det`；视频默认 1.25x 超采样）。 |
| `bench <storyboard>` | 在多档并发下测每帧截图耗时（`--frames`、`--concurrency`），用于调 `render` 的并发。 |
| `audit <mp4>` | 给成片打 0–100 分并列出画面/Anti-Slop 问题（`--script`、`--json`、`--strict`）。 |
| `validate <storyboard>` | 校验分镜格式、打印时间轴并 lint 字幕（`--strict`）。 |
| `init [file.json]` | 生成入门分镜模板。 |
| `install-skill` | 安装内置的 AI Agent Skill。 |
| `doctor` | 检查 Node、浏览器、ffmpeg 与 `edge-tts`。 |

## 性能

| 开关 | 取值 | 行为 |
| :--- | :--- | :--- |
| `--quality` | `draft` \| `standard` \| `delivery` | 编码 preset 与 CRF：`draft` = `ultrafast`/28（快速迭代），`standard`（默认）= `medium`/16（保持现有画质），`delivery` = `slow`/14（成片交付）。 |
| `--gpu` | 开关 | 用 NVENC / QSV / AMF / VideoToolbox 硬件编码；不可用时自动回退 `libx264`。 |
| `--browser-gpu` | `auto` \| `hardware` \| `software` | 浏览器 GPU 模式（默认 `auto`：Windows/macOS 用硬件，Linux/CI 用软件；`hardware` 启动失败自动回退 `software`）。 |
| `--engine` | `auto` \| `cdp` \| `webcodecs` | 渲染引擎。`webcodecs` 在画布上绘制可用场景并页内编码 H.264（`1080×2060` 实测 145 fps）；`auto`（默认）仅在所有场景都可用时启用，否则回退 CDP。 |
| `--concurrency` | `auto` \| `1`–`24` | 并发截帧数，每个 worker 独占一个浏览器进程（默认 `auto`：约四分之一 CPU 核心，夹在 2–4）。 |
| `bench <storyboard>` | `--frames`、`--concurrency 1,2,4,6` | 逐档测每帧截图耗时，帮你选最快的并发值。 |

迭代期快速出草稿：

```bash
codepop render promo.json --quality draft --concurrency auto
```

## AI Agent Skill

```bash
node bin/codepop.mjs install-skill   # Claude Code、Codex、Antigravity、Cursor
```

然后对 Agent 说：*“用 codepop 把这份仓库拍成 9:16 的 MP4。”*

## 项目结构

```text
codepop/
├── bin/codepop.mjs          # CLI 入口
├── src/
│   ├── schema.mjs           # 分镜校验、标准化、配音时间轴重排
│   ├── from-repo.mjs        # 仓库分析 → 分镜
│   ├── browser.mjs          # Chrome/Edge CDP 逐帧捕获
│   ├── renderer.mjs         # ffmpeg MP4 / GIF / SRT 导出、--det 确定性校验
│   ├── webcodecs.mjs        # Canvas + WebCodecs H.264 引擎
│   ├── audit.mjs            # 画面质检与 Anti-Slop 审计
│   ├── studio.mjs           # Studio 服务（HTTP + SSE）
│   ├── audio/               # BGM/SFX 合成 + edge-tts 配音
│   └── web/                 # 主题、弹簧物理、20 种场景渲染器、电影质感、播放器与 Studio UI
├── examples/                # 可直接渲染的示例分镜
├── skills/codepop/          # 通用 AI Agent Skill
└── tests/                   # node:test 测试
```

## 参与贡献

```bash
npm test
npm run validate:examples
```

架构约束与发版流程见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。[MIT](./LICENSE) © 2026 waitaoxiao985
