# CodePop 项目上下文（CONTEXT）

## 1. 项目定位
**CodePop v2.0（release candidate，MIT）** 是零 npm 依赖的 **Code-First** 视频引擎：每条片子是一个 `film.mjs`（`meta` + `mount(root, ctx)` + `render(t, ctx, state)` + 可选 `audio`），原生 DOM / SVG / Canvas 2D / WebGL 平权，由 AI Agent 完成「访谈 → 静帧 → 写码 → 看图 → 门禁 → 渲染」闭环。v1 的 JSON 分镜、20 个预设、8 个固定世界与 `from-repo` 保留为 Legacy，CLI 路径不变。

## 2. 技术栈与运行环境
- **运行时**：Node.js `>=22.0.0`（原生 WebSocket 与 ESM hooks；本机实测 `v24.14.0`），原生 ESM，`"dependencies": {}`。
- **系统工具**：Chrome 或 Edge（CDP 截图；`CODEPOP_BROWSER` 可覆盖）、`ffmpeg`（MP4/GIF/拼图）、可选 `edge-tts`（词级 cues；缺失优雅降级）。
- **测试**：Node.js 内置 `node:test`；真实 CDP / WebCodecs 端到端用例包含在 `npm test`。

## 3. 核心架构与目录
- `bin/codepop.mjs`：v2-first CLI。v2：`init`（默认 v2）/ `styleframe` / `check` / `render`（支持 `--det`/`--srt`/`--audit`/`--supersample`/`--gpu`/`--resume-dir`）/ `preview` / `audit --film`；v1 Legacy：`validate` / `from-repo` / `bench`（`.mjs` 自动路由 v2）；公共：`doctor` / `install-skill`。
- `src/v2/node-loader.mjs` + `src/v2/film-loader.mjs`：Node 22 ESM resolve hook（仓库外 `import 'codepop'` 与嵌套相对模块 `?v=nonce` 热重载缓存穿透）、导出校验与 `meta` 合并。
- `src/v2/stage.html`：舞台契约、import map、Studio v2 专业轻量监看台（自适应 Fit 缩放、画幅感知安全区与标签、循环/倍速/波形/Cue/Live Probe 抽屉、`unmount()` 钩子）、客观探针与 1 MiB 批传 WebCodecs 编码。
- `src/v2/sdk/`：`motion`（含 `smoothstep`/`progress`/`envelope`/`createTimeline`/`createWaypointTrack`）/ `random` / `camera`（含 `createCameraTrack`/`toCssTransform`）/ `layout`（含 CJK `wrapText`、字距、`youtube-16x9`/`action-safe-90`/`title-safe-80`）/ `optics`（含 `parseColor`/`mixColor`/`withAlpha`）/ `rhythm` / `index`。严格中性原子能力，无固定世界、HUD 或模板偏见。
- `src/v2/render.mjs`：v2 静态服务器（安全 loopback 校验、413 限流、Range 206、`/audio-meta.json`、单飞热重载队列、词法安全 import 改写）、CDP `image2pipe` 流式 + 多浏览器池 + BT.709 + 长片 worker 自愈/分段续渲、WebCodecs 动态超时与防僵尸页回退。
- `src/v2/check.mjs`：无头技术门禁；多通道 PNG 对比；逆序 `--det`；6 项纯 JS 音频门禁与舞台新探针（`--safe-zone`/叠字/断图/断字体/WebGL/WAAPI）。
- `src/v2/audio-timeline.mjs` + `src/audio/voiceover.mjs` + `src/audio/synth.mjs`：多轨混音、声明式 `audio.master`（`gainDb`/BS.1770 `targetLufs`/`truePeakDb` + 母带后 `silenceWindows` 绝对零）、TTS SHA-256 磁盘缓存/3×重试/3 并发、O(N) ducking、64 KB 流式 WAV、`formatSrt`。
- `src/audit.mjs`：与 `check` 统一的 `{ok: errors===0, profile, issues, summary}` 契约；`technical`（跳过 RGB24 Pass 3、`score: null`、ffmpeg 音频质检、`--film`/`--allow-ranges`）与 `douyin-knowledge` 两档。
- `src/renderer.mjs` / `src/studio.mjs` / `src/browser.mjs`：v1 CDP 渲染与 Studio；Windows `taskkill /T /F` 进程树清理、`closeAllBrowsers()`/`registerShutdownHooks()`、软件模式 SwiftShader WebGL。
- `src/legacy/`：v1 `web/*`、`from-repo`、`seam-gate` 的实现；旧路径保留薄 `export *`。
- `examples/v2/`：开源精简样片（`one-line`、`swiss-editorial`、`product-craft`）；个人商业/抖音成片与剧本物理隔离在 `.gitignore` 的 `productions/`。
- `skills/codepop/`：导演 Skill（`SKILL.md` + 含完整交付闭环与 23 SFX/`audio.master`/SDK 契约的 3 份参考）。
- `README.md`：中文默认主页；`README.en.md` 英文版；`README.zh-CN.md` 旧链接跳转；`CONTRIBUTING.md` v2-first。
- `output/` / `productions/` / `.codepop-cache/`：本地渲染产物、个人制片区与 TTS 缓存（均已 gitignore）。

## 4. 已拍板决策（不可推翻）
- **零 npm 依赖**：不引入 Remotion/React/Puppeteer 等；`dependencies` 永远 `{}`。
- **100% 确定性**：影片是 `timeSec` 的纯函数；禁 `Date.now()` / `Math.random()` / CSS `@keyframes`；种子 PRNG；默认软件 GPU；`--det` 双重捕获（纯 Canvas 严格逐字节，DOM 仅容忍不可见的合成器噪点）。
- **离线优先**：舞台、播放器与 Studio 禁止 CDN 或外部字体 URL。
- **9:16 固定 1080×2060**；同时支持 16:9 1920×1080 与任意宽高。
- **Code-First 契约**：`mount` 只构建一次，`render` 每帧重绘；DOM/SVG/Canvas/WebGL 平权；无模板库。
- **音频优先**：多轨、词级 cues、音频电平驱动画面；MP4 内嵌 AAC。
- **技术门禁只报客观缺陷**：结构化 `{code, severity, t, times, message, fix}`，不做审美评分。
- **Audit 分档**：默认 `technical`；`douyin-knowledge` 保留旧强规则；带 `--script` 且未指定 profile 时平滑沿用旧行为。
- **Legacy 冻结**：v1 只修兼容性，不再加预设；`src/v2/` 对 `src/legacy/` 零依赖。
- **发版流程**：每次工程升级/修复提交推送后均同步打版——运行 `npm run release -- X.Y.Z` 自动执行全量语法/零依赖/`validate:examples`/`npm pack <2MB`/`npm test` 门禁、bump `package.json`、把 `CHANGELOG.md` `[Unreleased]` 盖章 `## [X.Y.Z] - 日期`、提交并打 tag 推送触发 GitHub Release。

## 5. 当前真实状态（2026-12-14）
- **CodePop v2.1 全 4 波次升级全部完成、通过验收并已提交推送至 `origin/main`**（变更已写入 `CHANGELOG.md` `[Unreleased]`，待按需发版 `2.1.0`）：
  - Wave 1：外部目录 `import 'codepop'` Node loader hook、个人制作片无损迁入 `productions/`、`npm pack` 从 278 MB 压至 **0.50 MB**（88 文件）、`engines >=22`、HTTP `Range/206` & `realpathSync`、Windows `taskkill /T /F` 与 SwiftShader WebGL。
  - Wave 2：Audio-First 声明式 `audio.master`（BS.1770 LUFS + `silenceWindows` 绝对零）、TTS 磁盘缓存/并发重试、O(N) ducking、64 KB 流式 WAV；WebCodecs 动态超时/防僵尸页/1 MiB 批传；CDP `image2pipe` + 多浏览器池 + BT.709 + 长片自愈续渲 + 本地 HTTP 403/413 与单飞热重载。
  - Wave 3：Studio v2 专业轻量监看台（Browser 实机 `:4321` & `:4322` 全绿）、严格中性 SDK 补强、CLI v2-first 统一与导演 Skill/中英文档同步。
  - Wave 4：`check`/`audit` 统一契约与音频质检、`audit --film` 与 `render --audit`、负向/E2E 单测补全、三端 Node 22 CI（53 文件递归语法 + `<2MB` 门禁 + Ubuntu 真 E2E）与 `release.yml` 门禁。
- **验证健康度**：`npm test` **171/171**（0 fail / 0 skip）；递归 `.mjs` 语法 **53/53**；`npm run validate:examples` **8/8**；`npm run check:examples` **3/3**；`npm pack` **524 KB**；`"dependencies": {}`；`src/v2/` 零 legacy 引用。
- **版本**：`package.json` 为 `2.1.0`；`CHANGELOG.md` 已盖章 `## [2.1.0] - 2026-12-14`；tag `v2.1.0` 已创建并推送。

## 6. 下一阶段
1. 确认 tag `v2.1.0` 触发的 GitHub Actions 三端 CI 与 Release workflow 线上跑绿。
2. 继续 `productions/` 中的在制片子审片与发布。
