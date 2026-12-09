# CodePop 项目上下文（CONTEXT）

## 1. 项目定位
**CodePop**（`v1.0.0`，MIT）是一个**零 npm 依赖**的 Node.js ESM 动态图形视频引擎，可将任意代码仓库或 JSON/MJS 分镜脚本转换为 9:16、16:9 或 1:1 的节拍同步视频，并支持伴奏/音效合成、`edge-tts` 配音时间轴自动重排、实时浏览器 Studio 预览与无头浏览器渲染导出。

## 2. 技术栈与运行环境
- **运行时**：Node.js `>=20`（推荐 `>=22`，原生 ESM + 内置 `WebSocket`；本机实测 `v24.14.0`），`package.json` 中 `"dependencies": {}`。
- **外部依赖（系统工具）**：
  - Chrome 或 Microsoft Edge（原生 WebSocket CDP 逐帧截图；环境变量 `CODEPOP_BROWSER` 可覆盖；本机已检测到 `msedge.exe`）。
  - `ffmpeg`（合成 H.264 MP4 与两遍调色板高亮 GIF）。
  - `edge-tts`（可选；提供神经网络配音及闪避混音，缺失时自动降级）。
- **测试框架**：Node.js 内置 `node:test`（`tests/motion-cdp.test.mjs`、`tests/schema-audio.test.mjs`）。

## 3. 核心架构与目录
- `bin/codepop.mjs`：CLI 入口，支持 `from-repo`、`preview`、`render`、`validate`、`init`、`install-skill`、`doctor`。
- `src/schema.mjs`：分镜校验、默认值标准化与基于配音时长的 0.25s 步长轴重排（12 种场景、5 套主题、5 套 BGM、9 种 SFX、5 种转场）。
- `src/from-repo.mjs`：零依赖分析任意仓库生成 6 场景分镜。
- `src/browser.mjs` & `src/renderer.mjs`：多窗口隔离 CDP 帧捕获并管线导出 MP4 / 紧凑高亮 GIF / `.srt` 字幕 / PNG 关键帧。
- `src/studio.mjs` & `src/web/studio.html`：本地 HTTP + SSE 热重载预览工作台（节拍波形轴、在线 JSON 编辑器、安全区开关、截图）。
- `src/audio/synth.mjs` & `src/audio/voiceover.mjs`：纯 JS 立体声 BGM/SFX 合成、30Hz `beatEnergy` 包络与配音混音。
- `src/web/`：`themes.mjs`（5 主题）、`spring.mjs`（确定性阻尼弹簧与种子 PRNG）、`scenes.mjs`（12 种动效场景）、`player.html`（CDP 播放器）。
- `examples/`：`codepop-showcase.json`（16:9）、`agent-continue-douyin.json`（9:16）、`code-explainer-3b1b.json`（16:9）及 `examples/assets/`。
- `skills/codepop/SKILL.md`：配套通用 AI Agent Skill。

## 4. 已拍板决策（不可推翻，禁止重复询问）
- **坚持零 npm 依赖**：不引入 Remotion/React/Webpack/Puppeteer 等第三方包，保持 `"dependencies": {}`。
- **确定性纯函数渲染**：`src/web/*` 仅由 `timeSec` 与确定性种子驱动，不用 `Date.now()` / `Math.random()` / CSS `@keyframes`，从而避免并发 CDP 截图产生时序抖动。
- **离线可用**：`player.html` 与 `studio.html` 禁止依赖外网字体或 CDN。
- **跨画幅与抖音安全区优先**：同一分镜需同时兼容 `9:16`、`16:9`、`1:1` 布局，规避顶部/底部/右侧安全遮挡区。
- **v1.1 旗舰质感升级架构（已拍板）**：
  - **正交双轴视觉体系**：保留兼容现有 5 套 `theme`，新增 `meta.style`（`kinetic-neon` / `swiss-editorial` / `neo-brutal` / `retro-crt` / `keynote-aurora`）与可单配 `bgPattern` / `captionStyle` / `hudStyle`。
  - **18 种场景 + 版式与转场扩充**：在原有 12 种场景基础上新增 `comparison-table`、`file-tree-tour`、`device-mockup`、`code-spotlight`、`leaderboard-race`、`chapter-cover`（共 18 种）；支持 `scene.layout`（`center` / `split-left` / `split-right` / `editorial`）及 3 种新转场（`iris-circle` / `curtain-split` / `blur-morph`）。
  - **5 套叙事剧本模板 + 导演手册**：`from-repo`（`--template auto|launch-reel|deep-dive|release-notes|benchmark-battle|quick-tip` + `--style`）、`studio.html` 实时 `style` 切换、CLI `render --style`，以及重写 `skills/codepop/SKILL.md` 反同质化编导规范。
  - **交付节奏**：先完成全栈引擎改造、更新单测并渲染 1 条对比演示 Demo（MP4 + `--stills` PNG）供视觉验收，确认效果后再补全多示例与 README 文档。

## 5. 当前真实状态（2026-12-09）
- **Git 基线**：`main...origin/main`，最新提交为 `46b5ded`（`feat(v1.1): add orthogonal styles, 6 new scenes, layouts, 5 repo templates, and Studio/CLI style controls`）；本地有未提交改动：Phase 1 代码减半（18,341→8,437 行，-54%）+ Phase 2 虚拟光标局部推拉（`cameraKeyframes`）。
- **验证健康度**：
  - `node bin/codepop.mjs doctor`：Node `v24.14.0`、Edge、`ffmpeg`、`edge-tts` 均 `[OK]`。
  - `npm test`：20/20 用例全部通过（含真实 CDP 渲染 MP4/SRT/GIF 端到端测试）。
  - `npm run validate:examples`：3 个示例分镜全部校验通过。
- **本地忽略产物**：`output/`（已写入 `.gitignore`）含预生成的 Showcase MP4/SRT 文件。
- **下一阶段目标**：已完成 `processing-gemini #2` 代码减半重构（`bin/+src/` 减半超 53%）与功能 ② `device-mockup`/`media-stage` 虚拟光标局部推拉（`cameraKeyframes`）；待用户验收后决定推送及后续示例/文档更新。
