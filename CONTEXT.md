# CodePop 项目上下文（CONTEXT）

## 1. 项目定位
**CodePop v2.0（release candidate，MIT）** 是零 npm 依赖的 **Code-First** 视频引擎：每条片子是一个 `film.mjs`（`meta` + `mount(root, ctx)` + `render(t, ctx, state)` + 可选 `audio`），原生 DOM / SVG / Canvas 2D / WebGL 平权，由 AI Agent 完成「访谈 → 静帧 → 写码 → 看图 → 门禁 → 渲染」闭环。v1 的 JSON 分镜、20 个预设、8 个固定世界与 `from-repo` 保留为 Legacy，CLI 路径不变。

## 2. 技术栈与运行环境
- **运行时**：Node.js `>=20`（推荐 `>=22`；本机实测 `v24.14.0`），原生 ESM，`"dependencies": {}`。
- **系统工具**：Chrome 或 Edge（CDP 截图；`CODEPOP_BROWSER` 可覆盖）、`ffmpeg`（MP4/GIF/拼图）、可选 `edge-tts`（词级 cues；缺失优雅降级）。
- **测试**：Node.js 内置 `node:test`；真实 CDP / WebCodecs 端到端用例包含在 `npm test`。

## 3. 核心架构与目录
- `bin/codepop.mjs`：CLI。v2：`styleframe` / `check` / `render` / `preview`；v1 Legacy：`validate` / `from-repo` / `bench`；公共：`audit` / `doctor` / `install-skill`。
- `src/v2/film-loader.mjs`：加载 `film.mjs`、校验导出、合并 `meta`、nonce 缓存穿透。
- `src/v2/stage.html`：舞台契约、import map（`codepop` → `/__codepop__/sdk/index.mjs`）、console/NaN/CSS/裁切探针、Studio v2 UI、WebCodecs 页内编码。
- `src/v2/sdk/`：`motion` / `random` / `camera` / `layout` / `optics` / `rhythm` / `index`。中性原子能力，无固定世界、HUD 或类型偏见。
- `src/v2/render.mjs`：v2 静态服务器（模块改写、SSE、styleframe、WC chunk）、`initV2Page`、静帧/接触表/MP4、Studio v2 热重载、WebCodecs ↔ CDP 决策。
- `src/v2/check.mjs`：无头技术门禁；零依赖 PNG 解码；`--det` 纯 Canvas 逐字节、DOM 允许极小合成器噪点预算。
- `src/v2/audio-timeline.mjs` + `src/audio/voiceover.mjs`：多轨混音、`edge-tts` 词级 cues、30Hz `audioLevel`。
- `src/audit.mjs`：`technical`（暗场/冻结/闪帧）与 `douyin-knowledge`（FLOOD/HOOK/STATIC/SEAM/字幕 lint）两档。
- `src/renderer.mjs` / `src/studio.mjs`：v1 CDP 渲染与 Studio，另提供 `/legacy/` 静态路由。
- `src/legacy/`：v1 `web/*`、`from-repo`、`seam-gate` 的实现；旧路径保留薄 `export *`。
- `examples/v2/`：`one-line`、`swiss-editorial`（1080×2060 Canvas）、`product-craft`（1920×1080 原生 DOM/SVG）。
- `skills/codepop/`：导演 Skill（`SKILL.md` + 访谈/判例/舞台契约 3 份参考）。
- `README.md`：中文默认主页（含两条样片的动图预览与完整 MP4 链接）；`README.en.md` 英文版；`README.zh-CN.md` 仅保留旧链接跳转。
- `output/`：本地渲染产物（已 gitignore）；`assets/v2-*-sheet.png` 为 README 展示图。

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
- **发版流程**：`npm run release -- X.Y.Z` 负责跑全量测试、bump `package.json`、把 Unreleased 下的内容盖上 `## [X.Y.Z] - 日期`、提交并打 tag 推送；`v2.0.0` 已于 2026-12-11 发布。

## 5. 当前真实状态（2026-12-11）
- **Stage 1–4 全部完成**：Code-First 舞台 + 中性 SDK；Audio-First；技术门禁 / Audit 分档 / Studio v2 / WebCodecs；Legacy 归档 + 两条旗舰样片 + 文档。
- **样片**：`swiss-editorial` 与 `product-craft` 均有 `brief.md`、`film.mjs`、`styleframes/`、`output/v2-*-sheet.png`、`output/v2-*-mp4`；`codepop check --json` 0 错；`--det` 通过（swiss strict / product visual）。
- **验证健康度**：`npm test` **110/110**；`npm run validate:examples` **8/8**；`node --check bin/codepop.mjs` 通过；`"dependencies": {}`。
- **版本**：`package.json` 为 `2.0.0`；`CHANGELOG.md` 已盖章 `## [2.0.0] - 2026-12-11`；tag `v2.0.0` 已创建并推送（发版提交 `ace1cb1`）。
- **未跟踪文件**：`examples/vibe-gps-relativity-sample.json` 保留，未删除。

## 6. 下一阶段
1. 确认 tag `v2.0.0` 触发的 GitHub Release workflow 产物（Release notes/附件）。
2. 按需扩大 WebCodecs 覆盖、补充更多 v2 样片；Legacy 保持冻结。
3. 决定 `examples/vibe-gps-relativity-sample.json` 去留。
