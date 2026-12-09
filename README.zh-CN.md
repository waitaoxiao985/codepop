<div align="center">

# CodePop

**零 npm 依赖的动态图形视频引擎 —— 用一条命令或一份 JSON 分镜，把任何代码仓库变成节奏感拉满的 9:16 竖屏 & 16:9 横屏宣传片。**

[![CI](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml/badge.svg)](https://github.com/waitaoxiao985/codepop/actions/workflows/ci.yml)
![Version: 1.0.0](https://img.shields.io/badge/Version-1.0.0-60a5fa.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-ff3b9a.svg)
![Node >= 20](https://img.shields.io/badge/Node-%3E%3D20-2cf6b3.svg)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-ffd23f.svg)

[English](./README.md) · [简体中文](./README.zh-CN.md)

</div>

---

## 效果直击

<table>
  <tr>
    <td align="center" width="66%">
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/codepop-showcase-16x9.mp4">
        <img src="./assets/codepop-16x9-preview.gif" alt="CodePop 16:9 Candy Pop 宣传片预览 GIF" width="100%" />
      </a>
      <br />
      <strong>16:9 横屏宣传片（<code>candy-pop</code> + <code>pop-128</code>）</strong>
      <br />
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/codepop-showcase-16x9.mp4">下载 1080p 完整带配音原片 MP4</a>
    </td>
    <td align="center" width="34%">
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/agent-continue-codepop-9x16.mp4">
        <img src="./assets/agent-continue-9x16-preview.gif" alt="CodePop 9:16 抖音赛博霓虹宣传片预览 GIF" width="230" />
      </a>
      <br />
      <strong>9:16 抖音竖屏（<code>cyber-neon</code>）</strong>
      <br />
      <a href="https://github.com/waitaoxiao985/codepop/releases/download/v1.0.0/agent-continue-codepop-9x16.mp4">下载 1080x1920 完整中文配音原片</a>
    </td>
  </tr>
</table>

<div align="center">
  <img src="./assets/studio-preview.png" alt="CodePop 实时浏览器 Studio 界面：带节拍能量波形轨、抖音安全区参考线、主题切换和实时 JSON 编辑器" width="900" />
  <br />
  <em>交互式 <strong>CodePop Studio</strong>（<code>codepop preview</code>）—— 实时节拍能量波形轨、5 套主题一键切换、抖音安全区辅助线、内置 JSON 编辑器 <code>Ctrl+S</code> 热重载与一键截帧。</em>
</div>

---

## 为什么选择 CodePop？

市面上的代码生视频方案往往非此即彼：要么为了渲染 30 秒宣传片先装 400 MB 的 React + Webpack + Puppeteer 全家桶，要么画面呆板像静态 PPT、完全没有音乐节拍与配音同步。

**CodePop** 将 **Manim**、**Motion Canvas** 与 **HyperFrames** 的精华融进一个**零依赖 Node.js ESM 工具箱**：

| 核心能力 | **CodePop** | Remotion | Motion Canvas | Manim | HyperFrames |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **零 npm / 运行时臃肿** | **0 npm 依赖** | React + Webpack 全家桶 | Vite + TS 栈 | Python + LaTeX + Cairo | Node + Chromium 栈 |
| **一行命令分析仓库自动出分镜（`from-repo`）** | **内置** | 手写代码 | 手写代码 | 手写代码 | 手写代码 |
| **动态 SVG 架构图 + 代码 Diff 动效** | **12 种高活力模板** | 自行封装 | Canvas API | Python 数学脚本 | 手写 HTML/CSS |
| **实时浏览器 Studio + 在线 JSON 编辑** | **内置（SSE 热更）** | Remotion Studio | Motion Canvas UI | 外部预览 | CLI 预览 |
| **纯代码无版权节拍 BGM + 音效** | **5 套 BGM + 9 种 SFX** | 自行准备 | 自行准备 | 自行准备 | 自行准备 |
| **配音优先自动撑开时间轴** | **内置（`edge-tts`）** | 手动对齐 | 手动对齐 | 手动对齐 | 手动对齐 |
| **抖音 / Reels 9:16 安全区辅助线** | **内置** | 手动计算 | 手动计算 | 手动计算 | 手动计算 |
| **轻量精华预览 GIF + 自动 `.srt` 字幕** | **各一个参数搞定** | 需额外脚本 | 需额外脚本 | 需额外脚本 | 需额外脚本 |
| **通用 AI 编程助手 Skill** | **开箱内置** | 无 | 无 | 无 | 部分支持 |

---

## 一行命令：从代码仓库直出视频

克隆即用，**无需 `npm install`**：

```bash
git clone https://github.com/waitaoxiao985/codepop.git
cd codepop

# 1. 检查 Node.js、Chrome/Edge、ffmpeg 与可选 edge-tts
node bin/codepop.mjs doctor

# 2. 自动分析任意代码仓库，生成 9:16 或 16:9 活力分镜
node bin/codepop.mjs from-repo /path/to/your-repo --aspect 9:16 --lang auto --out promo.json

# 3. 启动实时 Studio 预览并微调（带节拍波形、安全区、JSON 热重载）
node bin/codepop.mjs preview promo.json --port 4321 --audio

# 4. 渲染 1080p MP4 + 轻量精华预览 GIF + 精准时间轴 .srt 字幕！
node bin/codepop.mjs render promo.json \
  --out output/promo.mp4 \
  --gif output/promo-preview.gif \
  --srt output/promo.srt
```

想一步到位直接出片？加 `--render` 即可：

```bash
node bin/codepop.mjs from-repo . --aspect 16:9 --theme sunset-arcade --render output/demo.mp4 --gif output/demo.gif --srt output/demo.srt
```

---

## 环境要求

CodePop 严格保持 `"dependencies": {}`，仅调用本机常见工具：

| 工具 | 是否必需 | 用途 |
| :--- | :---: | :--- |
| **Node.js `>= 22`**（最低 `>= 20`） | 必需 | 原生 ESM 与内置 `WebSocket` 直连浏览器 CDP |
| **Chrome 或 Microsoft Edge** | 必需 | 独立多窗口无头确定性渲染（可用 `CODEPOP_BROWSER` 指定路径） |
| **ffmpeg** | 必需 | 管道合成高清 H.264 MP4、两遍调色板精华 GIF 与语音滤波裁剪 |
| **edge-tts**（`pip install edge-tts`） | 可选 | 神经语音配音 + 自动高通压缩降噪 + BGM 平滑压低（未装时自动降级为纯 BGM+SFX） |

---

## CLI 命令一览

| 命令 | 说明 |
| :--- | :--- |
| `codepop from-repo [dir] [options]` | 零依赖扫描任意仓库（`package.json` / `pyproject.toml` / `Cargo.toml` / `go.mod` / `README*`）生成分镜（支持 `--out`、`--aspect`、`--theme`、`--bgm`、`--lang en\|zh\|auto`、`--render out.mp4`、`--force`）。 |
| `codepop preview <storyboard> [--port 4321] [--audio]` | 启动交互式浏览器 Studio（含节拍波形轨、在线 JSON 编辑器保存回写、安全区辅助线与 SSE 热重载）。 |
| `codepop render <storyboard> [options]` | 确定性渲染 MP4、轻量精华 GIF、`.srt` 字幕或指定秒数 PNG 关键帧。 |
| `codepop validate <storyboard>` | 校验 JSON/MJS 分镜结构（兼容 Windows UTF-8 BOM），无效时退出码为 `1`。 |
| `codepop init [target.json] [--theme candy-pop] [--aspect 9:16] [--force]` | 生成可直接预览与渲染的示例分镜。 |
| `codepop install-skill [--target dir] [--dry-run] [--force]` | 安全无损地把内置 `skills/codepop/SKILL.md` 安装到本机检测到的 AI 编程助手技能目录。 |
| `codepop doctor [--strict]` | 一键检查 Node.js、Chrome/Edge、`ffmpeg` 与 `edge-tts` 环境状态。 |

### `render` 核心参数

- `--out <path>` — 输出 `.mp4` 路径（配合 `--stills` 时为输出目录）
- `--aspect <9:16|16:9|1:1>` — 覆盖画幅比例（`1080x1920` / `1920x1080` / `1080x1080`）
- `--fps <30|60>` — 覆盖帧率
- `--theme <name>` — `candy-pop` | `cyber-neon` | `chalk-3b1b` | `studio-light` | `sunset-arcade`
- `--bgm <style>` — `pop-128` | `cyber-120` | `lofi-88` | `arcade-136` | `none`
- `--no-vo` — 跳过 `edge-tts` 配音，仅使用程序化 BGM 与音效
- `--concurrency <n>` — 独立并行 CDP 浏览器窗口数（默认 `4`）
- `--srt <path.srt>` — 按自动重排后的真实配音时间轴导出精准 `.srt` 字幕
- `--gif <path.gif>` — 自动生成**轻量精华集锦 GIF**（每镜抽取 ~1.5s，96 色调色板，通常 `< 4 MB`，直接贴 README！）
- `--gif-fps <n>` / `--gif-width <n>` / `--gif-full` — 自定义 GIF 帧率（默认 `10`）、宽度（竖屏 `360` / 横屏 `540`）或导出全片 GIF
- `--stills <t1,t2,...>` — 仅导出指定秒数 PNG 关键帧，秒级审片

---

## 交互式 Studio 与快捷键

运行 `codepop preview <storyboard> --audio` 并打开 `http://127.0.0.1:4321`：

- **真实节拍能量波形轨**：把 30 Hz `beatEnergy` 直接画在彩色分镜块下方，鼓点卡点一目了然。
- **在线 JSON 分镜编辑器**：点击 `Edit JSON` 实时校验语法，`Ctrl+S` 直接写回磁盘并通过 SSE 毫秒级热重载。
- **一键 `Snapshot PNG`**：随时保存当前精准帧为高清 PNG。
- **常用快捷键**：

| 快捷键 | 功能 |
| :--- | :--- |
| `Space` | 播放 / 暂停（同步 `/api/audio.wav`） |
| `←` / `→` | 单帧步进 `-1` / `+1` 帧 |
| `Shift + ←` / `Shift + →` | 快退 / 快进 `1 秒` |
| `Home` / `End` | 跳到片头 / 片尾 |
| `S` | 开关抖音 / Reels 9:16 安全区辅助线 |
| `T` | 实时循环切换全部 5 套视觉主题 |
| `1` / `2` / `3` | 实时切换 `9:16` / `16:9` / `1:1` 画幅 |
| `Ctrl + S` | 保存 JSON 编辑器内容并触发热重载 |

---

## 12 种高活力分镜模板

所有场景均由确定性阻尼弹簧驱动，自带柔和视差漂浮几何背景、节拍联动频谱与粒子层、以及安全区逐词高亮卡拉 OK 字幕。

| 场景类型 | 适用桥段 | 核心动效亮点 |
| :--- | :--- | :--- |
| `hook-burst` | 前 3 秒黄金钩子 | 逐词弹簧爆裂标题、抖动警示胶囊、扩散冲击波圆环、四角漂浮贴纸 |
| `code-diff` | 代码重构与新旧对比 | 3D 倾斜 IDE Diff 窗口、旧代码红线划除动画、新代码绿条弹簧弹出 + 闪烁光标 + 总结胶囊 |
| `timeline-steps` | 工作流与版本路线图 | 发光 SVG 进度脊柱（竖屏垂直 / 横屏展开）、脉动节点圆环与逐个弹出的里程碑打钩卡片 |
| `vector-flow` | 架构原理与数据流 | Manim 风格 SVG 节点弹入、曲线描边生长、发光能量珠沿路径持续穿梭 |
| `terminal-pop` | CLI 安装与命令演示 | 3D 毛玻璃终端、逐字打字机 + 光标、彩色日志流、成功胶囊 + 漫天彩带 |
| `bento-cards` | 核心卖点与文件清单 | 交错 3D 翻转卡片、发光激光扫描条横扫、逐张弹出 `OK` 徽章 |
| `chat-clash` | 痛点吐槽 / 对话冲突 | 左右 Q 弹聊天气泡、打字中动画点、反应角标与抖动计数徽章 |
| `before-after` | 使用前后强烈对比 | 发光分割手柄丝滑扫过，一键揭晓前后反差与星光点缀 |
| `counter-surge` | 性能指标与核心数据 | 极速滚动里程表大数字 + 动态攀升 SVG 柱状/折线图 + 跳动标签 |
| `media-stage` | 展示插画 / 项目截图 | 羽化画框支持 `crop: "left"\|"right"\|"full"`、肯·伯恩斯推进、浮动标注胶囊 |
| `kinetic-quote` | 金句强调与观点宣言 | 高张力动态排版 + 荧光笔划扫高亮 + 跳动矢量图标 |
| `cta-finale` | 开源收尾与行动号召 | 3D 悬浮项目卡片、流光描边安装命令框、跳动徽章与持续彩带 |

**转场特效：** `pop-zoom` · `glitch` · `flash-drop` · `wipe-slide` · `none`

---

## 5 套主题 & 5 种无版权程序化配乐

### 视觉主题
| 主题名 | 色彩风格 |
| :--- | :--- |
| `candy-pop` | 深靛蓝底（`#120C28`）+ 糖果品红（`#FF3B9A`）+ 活力柠黄（`#FFD23F`）+ 薄荷青（`#2CF6B3`） |
| `cyber-neon` | 暗夜黑（`#090B0F`）+ 赛博琥珀（`#F5B041`）+ 全息青（`#4FD1C5`）+ 警示红（`#F56565`）+ 霓虹紫 |
| `chalk-3b1b` | 3Blue1Brown 黑板灰蓝（`#0B131E`）+ 发光天蓝（`#58C4DD`）+ 金黄（`#F4D03F`）+ 翡翠绿 |
| `studio-light` | 苹果发布会风格浅白（`#F6F7FB`）+ 深墨黑（`#111827`）+ 钴蓝（`#2563EB`）+ 珊瑚橙 |
| `sunset-arcade` | 深梅紫（`#140B24`）+ 电光珊瑚（`#FF5E7E`）+ 街机金黄（`#FFD166`）+ 青薄荷（`#2CEAA3`） |

### 纯代码无版权音频引擎
- **5 种 BGM 风格**：`pop-128`（128 BPM 电音流行）、`cyber-120`（120 BPM 赛博暗黑脉冲）、`lofi-88`（88 BPM 温暖 Lo-Fi）、`arcade-136`（136 BPM 复古街机电音）、`none`。
- **9 种内置音效 + 精准打点**：`pop`、`boing`、`whoosh`、`drop`、`click`、`sparkle`、`ding`、`glitch`、`alarm`，既支持字符串列表，也支持精确到秒的对象打点（如 `{ "time": 1.8, "type": "sparkle", "gain": 0.85 }`），并内置场景感知微音效补全。

---

## 内置精选示例

1. **[`examples/codepop-showcase.json`](./examples/codepop-showcase.json)** — `16:9` 英文官方宣传片（`candy-pop` / `pop-128`），完整展示 `hook-burst`、`code-diff`、`vector-flow`、`timeline-steps`、`bento-cards`、`terminal-pop` 与 `cta-finale`。
2. **[`examples/agent-continue-douyin.json`](./examples/agent-continue-douyin.json)** — `9:16` 抖音中文竖屏宣传片（`cyber-neon` / `cyber-120`），9 个高能分镜配合像素风插画讲述 [`agent-continue`](https://github.com/waitaoxiao985/agent-continue) 的跨 AI 接力故事。
3. **[`examples/code-explainer-3b1b.json`](./examples/code-explainer-3b1b.json)** — `16:9` 3B1B 黑板风格技术科普片（`chalk-3b1b` / `lofi-88`），用动画讲透确定性帧渲染如何彻底消灭掉帧与抖动。

---

## 配合 AI 编程助手自动出片（Universal Agent Skill）

一键安装内置通用 Agent Skill（[`skills/codepop/SKILL.md`](./skills/codepop/SKILL.md)），兼容 **Claude Code**、**Codex**、**Antigravity** 和 **Cursor**：

```bash
# 方式 A：零依赖内置安装器（可先 --dry-run 预览目标路径）
node bin/codepop.mjs install-skill --dry-run
node bin/codepop.mjs install-skill

# 方式 B：skills CLI
npx skills add waitaoxiao985/codepop
```

安装后在任意仓库中直接吩咐你的 AI 助手：

> 「用 codepop 给当前仓库做一条 9:16 抖音宣传片：先生成分镜并导几张 PNG 关键帧审排版，没问题后输出 1080p MP4、轻量预览 GIF 和 .srt 字幕。」

---

## 项目结构与参与贡献

```text
codepop/
├── bin/codepop.mjs             # 零依赖 CLI（from-repo / preview / render / validate / init / install-skill / doctor）
├── src/
│   ├── schema.mjs              # 12 场景 / 5 主题 / 5 BGM 校验、规范化与配音优先时间轴重排
│   ├── from-repo.mjs           # 零依赖仓库分析器 -> 自动生成 6 镜活力分镜
│   ├── browser.mjs             # 原生 WebSocket 独立多窗口 Chrome/Edge CDP 驱动
│   ├── renderer.mjs            # 并行确定性抓帧 -> ffmpeg MP4、轻量精华 GIF 与 .srt 导出
│   ├── studio.mjs              # 实时 Studio HTTP + SSE 热重载 + POST /api/storyboard 服务
│   ├── audio/
│   │   ├── synth.mjs           # 纯 JS 立体声 5 BGM + 9 SFX 合成 + 30Hz 节拍能量包络
│   │   └── voiceover.mjs       # edge-tts 配音、高通压缩人声润色、自动微音效与 BGM 压低
│   └── web/
│       ├── themes.mjs          # 5 套高对比度活力配色主题
│       ├── spring.mjs          # 确定性弹簧物理与有种子随机数
│       ├── scenes.mjs          # 全部 12 种高活力动态场景渲染器
│       ├── player.html         # 确定性 CDP 播放器 + 视差背景、粒子频谱与卡拉 OK 字幕
│       └── studio.html         # 交互式工作台（节拍波形、快捷键、JSON 编辑器与一键截帧）
├── examples/                   # 3 份开箱即用的 9:16 & 16:9 示例分镜及插画资源
├── skills/codepop/SKILL.md     # 通用 AI Agent 技能文件
├── assets/                     # README 展示预览 GIF 与 Studio 截图
└── tests/                      # 基于 node:test 的单元测试与集成测试
```

运行测试与分镜校验：

```bash
npm test
npm run validate:examples
```

欢迎提交新分镜模板、配色主题或程序化鼓点！详见 **[`CONTRIBUTING.md`](./CONTRIBUTING.md)**。

---

## 开源协议

[MIT](./LICENSE) © 2026 waitaoxiao985
