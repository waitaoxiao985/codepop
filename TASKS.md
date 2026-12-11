## doing
- [ ] 无进行中任务；v2.0.0 已发布，等待确认 GitHub Release workflow 产物

## todo
- [ ] 确认 tag `v2.0.0` 触发的 GitHub Release workflow（Release notes/附件）正常
- [ ] 发版后评估：扩展 WebCodecs Canvas 覆盖或补更多 v2 样片；Legacy 保持冻结
- [ ] 确认 `examples/vibe-gps-relativity-sample.json`（Act1+Act2 两幕小样，未跟踪）去留

## done
- [x] **发布 v2.0.0**：`npm run release -- 2.0.0` 全量 `npm test` 110/110 通过 → `package.json` 2.0.0、CHANGELOG 盖章 `## [2.0.0] - 2026-12-11`、tag `v2.0.0` 已推送（`ace1cb1`）；发布前清理 CHANGELOG 临时说明（`fa046a3`）
- [x] **README 展示层（中文默认 + 样片视频）**：`README.md` 改为中文默认主页，英文迁至 `README.en.md`，`README.zh-CN.md` 保留旧链接跳转；首屏由接触表换成两条样片的 GIF 动图预览，并链接完整 MP4、接触表与源码；`assets/` 新增两条成片 MP4 与预览 GIF；`package.json` 描述/关键词、`CONTRIBUTING.md`、`CHANGELOG.md`、`CONTEXT.md` 同步
- [x] **CodePop v2.0 Stage 4（Legacy 归档 / 旗舰样片 / 发版准备）**：v1 预设、固定世界、物理玩具与 `from-repo` 迁入 `src/legacy/`，旧路径薄 re-export，v1 静态服务器增 `/legacy/` 路由，`src/v2/` 零 legacy 依赖；新增 `examples/v2/swiss-editorial/`（1080×2060 Canvas 印刷：暖纸/墨黑/朱红、四页揭纸、网格/图示/版权页、内置翻页音效）与 `examples/v2/product-craft/`（1920×1080 原生 DOM/SVG：任务应用、弹簧光标、对数相机推拉、命令面板、详情页、音频电平条），各出 `brief.md`、`film.mjs`、`styleframes/`、`output/v2-*-sheet.png`、`output/v2-*-mp4`；两条样片 `codepop check --json` 0 错、`--det` 通过；中英 README 重写为 v2-first（访谈→静帧→写码→看图→门禁→渲染，v1 标注 Legacy），`CONTEXT.md` 更新，`CHANGELOG.md` 增 v2.0.0 小节（暂存 Unreleased，未打 tag/未 release）；`tests/v2-stage4.test.mjs` 7/7；`npm test` 110/110、`validate:examples` 8/8、零依赖
- [x] **CodePop v2.0 Stage 3（技术门禁 / Audit 分档 / Studio v2 / WebCodecs）**：`src/v2/check.mjs` + `codepop check <film.mjs> [--json] [--samples N] [--det]` 无头抽帧仅报客观故障（JS/console.error、NaN·Infinity、CSS @keyframes/transition、黑帧/空帧/纯色帧、文字裁切/溢出、可选非确定性），结构化 `{code,severity,t,times,message,fix}`；`audit` 默认 `--profile technical`（暗场/冻结/闪帧），`--profile douyin-knowledge`（别名 douyin）保留 FLOOD/HOOK/STATIC_OVER_3S/Seam，带 `--script` 且未指定 profile 时平滑沿用旧行为；Studio v2（`preview film.mjs`）递归监听 film/scenes/assets、SSE + 相对 import nonce 穿透 ESM 缓存、逐帧拖拽/空格播放/方向键、安全区 none/douyin/reels/shorts、cues 时间轴刻度、一键导出 `styleframes/studio-*.png`、实时混音；纯 Canvas/WebGL 在 `--engine auto|webcodecs` 走页内 H.264（prefer-software，两次渲染逐字节一致）+ ffmpeg 无损封装（DOM/SVG 或编码失败显式回退 CDP）；Studio v2 UI 实测安全区/导出/热重载无残留；`tests/v2-stage3.test.mjs` 8/8；`npm test` 103/103、`validate:examples` 8/8、零依赖
- [x] **CodePop v2.0 Stage 2（Audio-First 多轨音频与词级时间戳）**：`src/v2/audio-timeline.mjs`（voiceover/file/sfx 三轨、任意起止/增益/`duckOnVoDb` 闪避、`duration:'auto'`、浮点无损混音）；`voiceover.mjs` 增 `synthesizeVoiceoverTrack`（`edge-tts --write-subtitles` 词/句级 cues，缺失优雅降级静音+估算）；`rhythm.mjs` 增 `activeCue/activeWord/wordProgress`；`render.mjs`/`stage.html` 注入 `ctx.cues`+30Hz `ctx.audioLevel`/`audioLevelAt`，MP4 混入 AAC；CLI `--no-audio`；修复 `one-line` 字幕叠字（淡出-空白-淡入，`--sheet` 验真）；`tests/v2-audio.test.mjs` 9/9；`npm test` 95/95、`validate:examples` 8/8、零依赖
- [x] **CodePop v2.0 Stage 1（MVP 最小闭环）**：Code-First 舞台（`src/v2/film-loader.mjs`+`stage.html`，import map `codepop`、持久 mount/render、作用域 CSS、任意宽高、可选安全区）+中性原子 SDK（`src/v2/sdk/` motion/random/camera/layout/optics/rhythm，零固定世界/HUD）+`codepop styleframe`（毫秒级无 ffmpeg）与时间戳 `--sheet`+重写 `skills/codepop/`（~200 行宪法+3 短卡，删旧 3 手册）+`tests/v2-stage.test.mjs`；样片《一条线，三次升级》静帧/接触表/MP4 全通，software 渲染逐字节确定；`npm test` 86/86、`validate:examples` 8/8、零依赖
- [x] `#Vibe知识大赏` GPS 相对论短片《没有爱因斯坦，你的导航每天会飘走 11 公里》五幕全片交付：`examples/vibe-gps-relativity.json` + `examples/scenes/vibe-gps-relativity.mjs`（Act1 钩子 / Act2 尺度跃迁 / Act3 12fps 黑板拔河 / Act4 蓝图 One Native Move + 2.2s hush / Act5 百年时间轴 + 金句）；`output/vibe-gps-relativity/gps-9x16.mp4`（50.13s、1080×2060@30、63.6MB、纯音效无 BGM）；`validate --strict` 0 报错 0 字幕告警、`--det` 8/8、`audit` 100/100（flood 0 / Hook 0 / Seam 100 / 无冻结段）、16:9 响应式抽检通过

- [x] 5 项顶级电影技法全栈融合升级 + 导演 Skill 升级 + 全量 QA：8 套电影世界（新增 `vibe-chalk`/`vibe-blueprint`/`vibe-botanical`）与 12fps “按二拍”原语（`stepFps`/`stepJitter`/`drawChalkStroke`）；Vector Law 运动中段切镜（`vector-whip`/`zoom-match`，共 17 种转场）+ `src/seam-gate.mjs` 接缝门禁（`validate` `[seam]` / `audit --script` `Seam:`）+ `STATIC_OVER_3S`；`physics-kit.mjs` 离线 3D `drawGlobeArc` 与 `drawScaleWarp`；双播放器确定性子帧平均 `motionBlur`（`--motion-blur`）与 `prepareVideoPlates` `ffmpeg` 预抽帧 `videoPlate`；同步 `skills/codepop/` 4 份手册，全量单测 `75/75`、`validate:examples` `8/8`、零 npm 依赖
- [x] 全局默认纯音效（无自制合成音乐）：`schema`/`from-repo`/`init`/`SKILL`/`vibe-paper-fold.json` 全线默认 `bgm: "none"`；修复 `bgm: "none"` 自动转场/交互拟音；新增 4 种物理拟音（`shatter`/`rewind`/`clatter`/`spark`，共 23 种）；新增 `112.5 BPM` 静音视觉节拍时钟与 CLI `--no-bgm` 一键剥离音乐开关
- [x] 电影级物理演出与跨世界引擎升级（4 大积木 + Skill + 全量 QA）：新增 `src/web/physics-kit.mjs` 7 组确定性原语并注入 `ctx.sim`、`scene.world` 单场景跨世界切换（`vibe-fable` 暖米白浅底）、`cinema-monitor` 监视器 HUD、`cinema-glass` 深浅自适应字幕盒、`vibe-112` 112.5 BPM BGM；同步 `skills/codepop/` 3 份导演手册，全量单测 `69/69`、`validate:examples` `8/8`、零 npm 依赖
- [x] 发布 `v1.6.0`（`b3e865e` + tag `v1.6.0`，已推送至 `origin/main`；发版脚本内 `npm test` 65/65 通过）
- [x] v1.6 提交与发版准备：用户审片通过后提交功能改动（`ab0e340`）；同步中英 README 至 v1.6、CHANGELOG 写入 1.6.0 条目、`validate:examples` 纳入 `vibe-paper-fold.json --strict`（8/8）、更新 CONTEXT 状态
- [x] v1.6 电影级融合升级全栈落地：5 套电影世界（`vibe-nocturne`/`vibe-gilded`/`vibe-fable`/`vibe-editorial`/`vibe-ink`）、房间化 `plate` 与物理材质套件、`createLogCamera` 对数缩放相机、15 种转场（新增真跨镜 `dissolve`/`zoom-through`）及 CDP/WebCodecs/Studio 同步
- [x] v1.6 节拍音频与 Anti-Slop 质检：`createBeatGrid`、`musicKey` 调内乐器、`rotate` 拟音轮换、`scene.hush` 数字静音、旁白 `-10dB` 呼吸 Ducking、`lintScriptSubtitles`、`audit --script`（`FLOOD`/`HOOK`）与 `render --det` 乱序确定性验真
- [x] 重构 `skills/codepop/` 导演手册与 3 份参考规范，创作并双画幅实渲旗舰样片 `examples/vibe-paper-fold.json`（16:9 & 9:16 审计均 100/100，`--det` 8/8 通过），新增 `tests/cinema-fusion.test.mjs`（全量单测 65/65 通过）
- [x] WebCodecs 第二渲染器 MVP：`--engine auto|cdp|webcodecs`、Canvas 2D 合成器（背景/字幕/HUD/13 转场 + `hook-burst` / `montage` + 纯 Canvas/WebGL `custom`）、页内 H.264 Annex-B 编码（实测 145.2 fps，12s 1080×2060 从 19.88s 压至 5.42s）与 `-c:v copy` 无损封装
- [x] 竖屏画幅（`9:16`）统一定死为 `1080×2060`（引擎预设、Studio/Player、安全区等比适配、单测、规则与文档同步，并实渲验证 1.25× 超采样输出）
- [x] DIY 代码画布逃生舱 `type: "custom"`（DOM + Canvas 2D + WebGL GLSL 三模态、`ctx.kit`、`fullBleed`/`hideBg`/`hideFx`、Studio 模块热重载）与旗舰演示 `examples/custom-lab.json` 实渲验收
- [x] `props.textMotion` 词级 stagger 与行级遮罩揭示（`word-cascade` / `line-mask` / 自定义对象，覆盖 `hook-burst`、`kinetic-quote`、`chapter-cover`、`montage` 及全部页眉场景）
- [x] 节奏导演器：`meta.bpm`（同步 BGM 合成速度）/ `meta.pace` / `meta.cutOnBeat` / `meta.beatOffset` / `scene.beats` / montage `cards[].beats|weight` 与 `examples/rhythm-lab.json` 实渲验收
- [x] 新增 `whip-pan` / `mask-wipe` / `zoom-blur` 转场与 `examples/transition-lab.json` 演示片
- [x] 产出 `docs/research/opus-grade-motion.md`（动效语汇）与 `docs/research/render-speed.md`（提速路径）
- [x] 渲染提速调研：产出 `docs/research/render-speed.md`（CDP 截图地板 / WebCodecs / ffmpeg / 并发实测与性价比排序）
- [x] P0 渲染提速：GPU 浏览器 + software 回退、`draft/standard/delivery` 三档、硬件 H.264 自动检测、每 worker 独立浏览器进程、`codepop bench`（实测 37s 竖屏成片 46s 出片）
- [x] CLI 暴露 `--quality` / `--gpu` / `--browser-gpu` / `--concurrency auto` 并同步 README/SKILL/CONTRIBUTING
- [x] 浏览器 GPU 启动模式 + 软件回退：`resolveBrowserGpuMode` / `buildBrowserArgs` / `CdpBrowser.launch({ browserGpu })`，新增 `tests/browser-gpu.test.mjs`（perf/browser-gpu）
- [x] 字幕 `pill` 样式改为整条高亮块包裹，移除逐字递进
- [x] 重渲染 v1.1 展示视频（1.25x 超采样）并上传 v1.1.0 Release，README 下载链接切到 v1.1.0
- [x] 刷新中英 README 对齐 v1.1：校准场景/转场/BGM 表述，补超采样、`flash` 转场、`drawOn`、`montage`、`chapterTag`、发版流程（分支 `docs/readme-refresh`）
- [x] 补建 v1.1.0 GitHub Release，验证 shields 徽章实时显示 `v1.1.0`
- [x] 版本号自动显示与发版自动化：Studio 注入 `package.json` 版本、README shields 徽章、`npm run release` 脚本、tag 触发 Release workflow
- [x] 新增 `montage` 硬切卡片场景（poster/neon/film）与 `meta.chapterTag` 章节标签/计数条
- [x] 新增 1.5x 超采样渲染（`--supersample`），修复 3 秒以下短片的音频编码失败
- [x] 渲染质量优化：JPEG q100 + optimizeForSpeed、crf16/tune animation/bt709 VUI、两遍 loudnorm -14 LUFS + AAC 256k/48kHz（提交 `682fb77`）
- [x] 精简中英 README（162→130 行）：保留视觉展示、竞品对比、JSON 示例与目录树，验证示例与本地链接均通过
- [x] 完成 CodePop v1.0.0 初始发布（提交 `317eef8`）
- [x] 验证运行环境与测试健康度：`codepop doctor`、`npm test`（18/18）、`npm run validate:examples`（3/3）均通过
- [x] 初始化跨 Agent 记忆文件（`AGENTS.md`、`CLAUDE.md`、`CONTEXT.md`、`TASKS.md`、`HANDOFF.md`、`HOW-TO-USE.md`）
- [x] 落地 v1.1 全栈旗舰质感升级：正交视觉体系、6 新场景、5 套 `from-repo` 模板、CLI/Studio `--style` 与 `SKILL.md`（提交 `46b5ded`）
- [x] Phase 1（`processing-gemini #2`）：源码由 18,341 行精简至 8,344 行（-54.5%），含测试总行数由 19,761 行降至 9,764 行（-50.6%），全量 19 项单测零破坏通过
- [x] Phase 2（功能 ②）：为 `device-mockup` 与 `media-stage` 接入确定性虚拟光标与局部镜头推拉（`cameraKeyframes` / `cursor` / `cameraZoom`），并更新 Demo 与单测
- [x] 提交并推送 Phase 1+2 至 `origin/main`（提交 `85003a4`）
- [x] 发布 v1.1.0：版本号统一、新增 `CHANGELOG.md`、打 tag `v1.1.0` 并推送（提交 `89a001d`）
