# Vibe Knowledge Film — Unified Director Playbook (抖音「#Vibe知识大赏 / Opus 5.5」电影级导演手册)

> 本手册融合 `vibe-zhishi`（VZ）的 DOU+ 实测留存法则、四道硬关口与 Look/Motion/Sound 三道打磨，以及 `vibe-knowledge-film`（VKF）的讲解设计哲学，帮助任意 AI Agent 依托 CodePop 零依赖引擎稳定产出电影级知识短片。
>
> **配套必读：**
> - 讲解设计与六种画法 → [`visualization-craft.md`](./visualization-craft.md)
> - 8 套电影世界、双画幅规格与 `ctx.look` / `ctx.sim` API → [`cinema-worlds.md`](./cinema-worlds.md)

---

## 1. 双画幅 × 双声画模式定位（Mode B Routing）

动手前先锁定两个正交决策：**画幅** 与 **声画流派**。

### 1.1 原生双画幅自适应
- **`16:9`（`1920×1080`, 30fps）— 横屏精选 / B站 / YouTube / X**：宽银幕电影纵深、复杂坐标系与左右并排对比首选；注意它在抖音竖屏流里以约 1/3 屏高横条播放，**首帧主体必须够大够亮**。
- **`9:16`（`1080×2060`, 30fps）— 抖音/快手/小红书竖屏主战场**：纵向递进或中心辐射构图；**严格视觉居中 `cx = W * 0.50`（`540px`）**，靠左右对称 `12%–13%` 安全留白避让右侧 `14%` 互动按钮（绝不把主体整体偏左导致视觉歪斜）；自动避让顶部 `12%` 与底部 `22%`（电影字幕落在 `y ≈ 72%–79%`），单行字幕严控 `≤ 14` 字。

### 1.2 双声画流派
| 维度 | ① 无旁白强卡点 MV 流 *(Voiceless MV)* | ② 磁性旁白解说流 *(Narrated Explainer)* |
| :--- | :--- | :--- |
| **最佳题材** | 高级美学科普、概念推演、思想史、艺术 MV 质感短片 | 硬核长逻辑拆解、技术架构、新闻/商业深度解读 |
| **音频配置** | **默认 `meta.bgm: "none"` 纯音效 + `bpm: 112.5` 静音视觉节拍时钟**（仅输出干净物理拟音与转场音效，发抖音直接套官方热曲；可选外挂 `meta.bgmFile` 授权曲目或 `--no-bgm` 剥离音乐） | `edge-tts`（`zh-CN-YunxiNeural` 等）+ 物理拟音（默认 `bgm: "none"` 无自制音乐；外挂 `meta.bgmFile` 时自动 `-10dB` 呼吸 Ducking） |
| **文字与字幕** | 底部电影字幕（推荐 `captionStyle: "cinema-glass"` 自适应毛玻璃框 + `hudStyle: "cinema-monitor"` 精密监视器壳子，或无框字幕，`snapSubtitlesToBeat: true`），留 **26–42%** 无字幕呼吸时间 | 旁白讲完整逻辑；**屏幕大字关键词 ≤ 8 汉字/组、同屏 ≤ 2 组** + 底部精简字幕 |
| **节奏法则** | 画面事件、字幕进场与拟音严丝合缝卡在 `ctx.beatGrid` 拍点上 | 旁白触发时间轴自动重排，画面每 `≤ 3s` 必有结构推进 |

---

## 2. DOU+ 实测：前 3 秒黄金钩子六铁律（0–8.6s 留存生死线）

抖音的 2 秒、5 秒划走率直接决定全片推流天花板。经 DOU+ 实测诊断，慢黑淡入、空洞铺垫与晦涩宏观全景会在前 4 秒流失 90% 观众。必须无条件执行以下**六铁律**：

1. **Frame 0 单一巨大 Money Shot（眼睛落点）：** 第 0 帧屏幕正中就是全片最具视觉冲击、外行一眼认得的单一具象主体（占有效舞台 **≥ 1/3 面积**、全屏最亮焦点），如一只充盈画面的眼睛、血管红细胞、亮屏手机、发光骰子或一盏暗室孤灯。**严禁**黑屏开场、片名卡开场、密密麻麻小图标全景、抽象细线或局部零件。
2. **`0.5s` 首句可读：** 第 1 句字幕在 `0.09–0.2s` 起帧、`fade <= 0.3s`，确保 `0.5s` 前清晰可读；严禁长达 1–1.5s 的慢黑淡入或慢模糊入场。
3. **`0–3s` 肉眼可见的因果变化：** 必须在前 3 秒内兑现首句承诺（如信息计数从 `9.95 → 0.27 → 0 bit` 暴跌、镜头钻入瞳孔/红细胞、灯一盏盏熄灭、裂纹蔓延、红细胞弯成镰刀）。**纯星尘飘动或微弱呼吸不算变化**，会被 `codepop audit` 报 `HOOK` 扣分。
4. **音画绝对同义：** 静音状态下，第 0–3 秒的画面就是第 1 句文案字面说的东西。第 1 句说“手机”或“你”，画面必须先落观众当下的现实世界，绝不提前甩出 15 世纪古籍——历史溯源放到 Bar 1/2 作为答案切入。
5. **`8.6s` 核心概念大字 + 母题 Money Shot 落地：** 在约 `8.6s`（Bar 2）打出大号核心概念词并呈现母题最高光形态，让观众在划走前确切知道主题；完整电影片名卡延后至 `6–20s` 音乐起势重拍（如 Bar 4 / `17.1s`）顺势绽放。
6. **反常识 / 先猜后讲零废话开场：** 前 4 秒严禁出现*“今天我们来聊 / 大家好 / 两千多年前 / 众所周知”*、学术定义、人名或年份。

### 2.1 八套经实测验证的黄金钩子句式（每次写 3 版择最快一版）
| 钩子模型 | 句式骨架 | 银幕配合示例 |
| :--- | :--- | :--- |
| **1. 认知反差** *(最强推流)* | 「你以为，〈常识〉。」→「但它从来不是。」→「它是〈真相〉。」 | 暗地图上一条笔直亮线 → 骤然折射绽开成庞大路网 |
| **2. 先猜后讲 / 亲自试** | 屏上先留空位停 2–3s 让观众自己填 → 字幕揭穿大脑反应 | 「床前明月＿」惊奇尺停 `0 bit` → 换句滚字瞬间冲顶 |
| **3. 亲历瞬间 → 恭喜你** | 「〈熟悉场景〉，你是否〈感受〉？」→「如果是，你撞上了〈概念〉。」 | 千米跑第二圈喉咙发腥 / 聚会散场后的空虚感 |
| **4. 为什么我们的第一反应…** | 「为什么〈处境〉时，我们的第一反应是〈反应〉？」→「这就是〈概念〉。」 | 一秒触发观众脑内自动作答 |
| **5. 反常识时间/事实** | 「在〈更早的常识〉之前，我们就已经〈某事〉了。」 | 具象时间线倒翻 |
| **6. 日常事物 + 惊人数字** | 「这句〈话/物〉，你已经〈N〉遍。」→「它现在带来的〈量〉，几乎是零。」 | 实时数字瀑布归零 |
| **7. 三连日常衰败落到“你”** | 「〈物 A〉不管就会〈坏〉。」×2 →「一段关系不管，就会——」 | 从杯子/房间衰败切到人 |
| **8. 屏幕焦虑瞬间** | 「他三个小时没回消息。」→「你的脑子，已经编出了一百种解释。」 | 手机气泡瞬间裂变出百条分支树 |

### 2.2 强卡点长片节拍蓝图（以经典 ~56.5 BPM / `4.25s` 每小节为例）
- **Bar 0 (`0.09–4.3s`)**：首句 `0.5s` 可读 + Frame 0 单一巨大主体 + `0–3s` 因果变化启动。
- **Bar 1 (`4.3–8.6s`)**：反差转折或核心追问 + 首次推镜/变焦落拍。
- **Bar 2 (`8.6–12.8s`)**：核心概念大字砸出 + 母题 Money Shot 最高光帧（同作封面底图）。
- **Bar 3 (`12.8–17.1s`)**：切身承诺或历史坐标引出，世界展开。
- **Bar 4 (`17.1s` 起势拍)**：电影片名卡从钩子光感中自然绽放。
- **中段低谷 (`~45%–58%`)**：全片最暗、最安静的悬念呼吸段（适合 `scene.hush`）。
- **情绪反转抬升 (`~58%`)**：带一手出处的「原来如此」最大视觉爆点。
- **终章回场 (`~92%–100%`)**：回到第 0 帧世界只改一处 + 呼应片名的截屏金句 + 简洁互动尾问 + 一手文献卡。

---

## 3. 四道硬关口制片流程（Four Production Gates）

> **不跳关是最高效的提速。** 在 17–30 秒样片阶段发现抽象画面或弱钩子，比推倒 3 分钟全片省 10 倍返工。若用户明说“直接端到端做完”，仍须在内部逐关自检通过后再进入下一关。

### Gate 1 — 选题、事实表与具象形象关
1. **一句话论点**（一口气说完）+ **3–12 张大白话概念卡**（要观众明白什么 / 外行卡在哪）。
2. **事实表（`Fact Table`）**：列出每个年份、人名、原话、数据、公式及一手出处；明确标注 `Fact` / `示意` / `一种假说`；列出**绝不可说的伪事实清单**，禁止未经核实的“人类史上最早”等绝对词。
3. **定三锚 + 三钩子**：按 [`visualization-craft.md`](./visualization-craft.md) 锁定**母题形象**、**常驻尺子**、**颜色语义表**，并产出 3 个不同句式的钩子方向（推荐 1 个）。
- **过关标准**：每个概念都有日常名词形象；≥50% 锚定日常生活；无任何万能抽象配图；说得出最让人“哦——”的那一镜。

### Gate 2 — 分镜表过「遮字幕三问」关
1. **文案与 7 列分镜表同步定稿**（严禁无分镜表直接写场景代码）。
2. 逐句过**遮字幕三问**（这是什么 / 在干什么 / 明白了什么）与**五分之一不画原则**（15–25% 为提问/命名/结论/引文停顿句），预留 **26–42%** 无字幕呼吸时间。
3. 预检字幕可读性规范（与 `codepop validate` 内置 Linter 对齐）：
   - 单行有效字数：`16:9` **≤ 20 字**，`9:16` **≤ 14 字**（严禁折行）；
   - 阅读速度：目标 `4–5 字/秒`，**上限 ≤ 5.5 字/秒**；
   - 同场景相邻字幕间隔：**≥ 0.2s**；
   - 全片破折号 `——`：**≤ 3 次**；每行最多 1 处 `{gold}` 或 `{!red}` 染色，且至少 2/3 行不染色。
- **过关标准**：遮住字幕列只看画面列仍能读懂故事；字幕里的每个名词屏上必有；无超过 3 秒的静止空镜规划。

### Gate 3 — 17–30s 开头样片 + 接触表 / 转场条带关
1. **先做最难单镜**（纯 Canvas `.mjs`，`drawUnder` 实体 + `draw` 发光），截 `--stills` 跑遮字幕三问，按手机尺寸核验大小与清晰度。
2. **搭建前 17–30s 样片**（完整钩子 + 首次转场 + 片名卡），绝不把全片道理硬塞进前 30 秒，让开头一个现象从头到尾演透。
3. 跑接触表与运动条带验证：
   ```bash
   codepop render film.json --sheet 0.3,1.0,2.8,4.5,8.6,17.2 --out output/hook-sheet.png
   codepop render film.json --motion 0,8.6 --out output/hook-motion.png
   ```
- **钩子四问过关标准（全部为 Yes 才可铺全片）**：
  1. `0.3s` 能否用一个日常词说出主角是什么？
  2. `1.0s` 能否看清首句，且画面与文案字面完全一致？
  3. `1.0s–3.0s` 之间是否发生了令人想看结局的因果变化？
  4. `8.6s` 前是否亮出了核心概念大字？

### Gate 4 — 全片组装 → 三道专项打磨 → 自动化终检关
铺完所有场景后，依次完成 **Look / Motion / Sound 三道打磨**（第 4 节），并执行**至少两轮看图返工**与完整自动化门禁（第 7 节）：
1. 静音遮字幕通看一遍：每段因果一眼明白？
2. 只读字幕通看一遍：行云流水、无孤儿名词？
3. 运行 `validate` + `--det` + `--sheet 16` + 每个转场的 `--motion` + `codepop audit <mp4> --script <json>`，全项过关后交付（并附诚实的 10 分制自评与残余注意点）。

---

## 4. 三道电影级打磨（Look / Motion / Sound Passes）

初版能讲清故事，但决定“普通代码动画”与“Opus 5.5 电影级爆款”分水岭的，是以下三道专项打磨：

### 4.1 Look Pass — “物理与大尺度剧场 + 90/10 混合底板 + 8 世界跨世界反差”（反黑底静态摆件）
浮在纯黑背景上的静态图标与细线叫**图表**；在精密监视器视框内实时演物理因果、叠入克制写实底板、并随论证节奏切换深浅/材质世界的，才叫**顶级知识电影**。
- **物理与大尺度小剧场（`ctx.sim` 9 组原语）**：优先调用 `ctx.sim`（`physics-kit.mjs`）——`createShatterGlass`/`drawShatterGlass`、`createParticleBox`/`drawParticleBox`、`drawSwirlDiffusion`、`createBlockTower`/`drawBlockTower`、`drawHelixStream`、`drawFormulaHero`/`drawOdometerCounter`/`drawGaussianScan`、`drawCosmosTimeline`，以及大尺度王炸原语 **`drawGlobeArc`**（纯离线 3D 球面地球大圆航线飞越 + 真实公里与光速/光纤耗时遥测，如“0.07 秒跨越太平洋”）与 **`drawScaleWarp`**（从 `10^-9 m` 纳米到 `10^7 m` 地球轨道的高速对数跃迁），让定律与尺度当场“自己演出来”。
- **90% 纯代码 + 1–3 个 `scene.videoPlate` 写实底板混合分层**：避免 100% 纯矢量 CG 带来的“电子味”，在钩子、现实锚点或终章升华 1–3 幕叠加低不透明度（`0.22–0.38`）确定性 `scene.videoPlate`（实拍航拍/微距/文献底片，经 `ffmpeg` 预抽 JPEG 序列，100% 通过 `--det`），前景依然由 90% 高锐度代码图形与字幕主导。
- **高对比语义三色铁律**：全片仅用**冰蓝 `#64E3F6`（秩序/低熵/基准）· 琥珀金 `#F8C967`（规律/公式/焦点）· 珊瑚红 `#FC593F`/`#E84B75`（混乱/高熵/废热/警示）**承载信息对比；严控暗底高亮强调色占比 **0.1%–3.4%**（超过 6% 触发 `FLOOD`）。
- **8 世界跨世界反差切换（`scene.world`）& “按二拍”12fps 手绘感**：长片（`≥ 40s`）若主世界是暗夜 `vibe-nocturne` / `vibe-blueprint`，强烈建议在日常举例/博物/直觉推导幕切入 **`scene.world: "vibe-fable"`** / **`"vibe-botanical"`**（浅底反差）或 **`"vibe-chalk"`**（墨绿黑板 + `ctx.kit.stepFps(t, 12)` / `ctx.kit.stepJitter` / `ctx.look.drawChalkStroke` 打造 12fps 手绘沸腾主体 + 30fps 丝滑运镜的“纵横宇宙”混合帧率）；搭配 **`hudStyle: "cinema-monitor"`** + **`captionStyle: "cinema-glass"`** + `meta.cinema.seriesTag` 保持统一节目壳子。
- **离线房间 Plate + 物理材质 + 分层泛光**：用 `ctx.look.createRoomPlate` / `drawRoomPlate` 建视差景深；用 `drawBrassRing` / `drawHotCurve` / `drawCutaway` / `drawLoupe` / `drawSilhouetteFigure` / `drawPaperTexture` / `drawChalkStroke` 取代纯色块；在 `draw` 层叠 `drawLightShafts` 与 `drawBokeh`，一切实体放 `drawUnder` 防 Halation 冲白。

### 4.2 Motion Pass — Vector Law、运动中段切镜、子帧运动模糊与严禁 Idle Wobble
- **「One Native Move」代码原生大招铁律**：每部作品至少设计 **1 个只有代码引擎能做到、传统剪辑模板绝无可能复刻的连续变形大招**（例：分子碰撞箱微观态 `W` 实时塌缩成 `drawFormulaHero` 公式；12fps `vibe-chalk` 黑板草图平滑变形为 30fps `vibe-blueprint` 精密剖面；`drawGlobeArc` 跨太平洋光束落地瞬间切 `drawScaleWarp` 穿入芯片晶体管）。
- **Vector Law 矢量连续律 + Cut Mid-Motion 运动中段切镜**：
  - 确立全片主气流方向（The Film's Current，如默认 `'left'` 或 `'in'`），快速切镜用 **`transition: "vector-whip"`**（`transitionOptions: { axis: "x", direction: "left", cutMidMotion: true }`，在速度峰值 `p = 0.5` 切镜且入镜严格沿同一方向减速落位）与 **`transition: "zoom-match"`**（Z 轴同号缩放动量继承，`direction: "in"` 或 `"out"`）；
  - 严禁相邻切点反向打架（`left` 紧接 `right` 触发 `SEAM_AXIS_FLIP`；`in` 紧接 `out` 触发 `SEAM_Z_REVERSAL`）或连续 3 次生硬切镜（`SEAM_MONOTONY`），交由 **Seam Gate**（`codepop validate` `[seam]` / `audit --script` `Seam:`）把关。
- **确定性子帧平均运动模糊（`motionBlur` / `--motion-blur`）**：在 `meta.motionBlur: { enabled: true, samples: 5, shutterAngle: 180, transitionsOnly: true }`（或局部 `scene.motionBlur`、CLI `--motion-blur`）开启 180° 电影快门子帧累加，让高速 `vector-whip` / `zoom-match` / `drawScaleWarp` 丝滑如真实摄影机，且静止帧零开销、100% 通过 `--det`。
- **严禁 Idle Wobble（拒绝无意义原地抖动）→ 5 条持续表演路径**：画面静止绝不超过 3 秒（防 `STATIC_OVER_3S`），但也**严禁给静态物体套无意义 `Math.sin` 上下漂浮/原地抖动充数**！所有帧间生命力必须来自以下 **5 条持续表演路径**：
  1. **分段揭示（Staged Reveal）**：按论点顺序逐笔生长、逐项点亮或分阶段冷却（`drawHotCurve` / `drawChalkStroke`）；
  2. **意图运镜（Intentional Camera）**：有叙事指向的对数推拉与视差推进（`createLogCamera` / `drawRoomPlate`）；
  3. **序列 UI 生命（Sequential UI Life）**：真实遥测计数、滚轮读数、监视器频谱与拍点推进（`drawOdometerCounter` / `drawCinemaMonitorHud`）；
  4. **物理编排（Physical Choreography）**：真物理轨迹持续演化（`ctx.sim` 碰撞/涡流/碎裂/螺旋/地球航线）；
  5. **光标引导（Cursor Guidance）**：明确引导观众视线的放大镜、光头扫描或虚拟光标（`drawLoupe` / `drawGaussianScan` / `cursor` + `cameraKeyframes`）。
- **零单帧硬开关（根治 `SINGLE_FRAME_POPS`）**：严禁 `if (lt < 5.0)`、`if (p < 1)` 直接开关光晕/笔尖/标签！一切显隐与阈值切换必须包在 `0.3–1.2s` 平滑包络内。

### 4.3 Sound Pass — 拍点网格、调内乐器、轮换拟音与 2–3s 静音槽
- **声音必有画面原因**：每记拟音对应具体画面动作，且峰值落在画面动作当帧或后 1 帧（光先于声）。
- **节拍网格对齐**：用 `sfx[].atBar` / `atBeat` 与 `ctx.beatGrid`（`bar/beat/half/e8/snap`）对齐音乐重拍；开启 `meta.snapSubtitlesToBeat: true` 让无旁白字幕自然落拍。
- **调内乐器点睛 + 物理拟音 + 轮换防重**：物理动作优先配 `shatter`（玻璃碎裂）/ `rewind`（倒带）/ `clatter`（积木倒塌）/ `spark`（粒子闪烁）/ `gear` / `page` / `drop` / `sub-drop`；概念揭晓用 `bell` / `pluck` / `soft-piano`（跟随 `meta.musicKey` 合调），并保持默认 `rotate: true` 消除机械重复塑料感。
- **2–3 秒绝对静音槽（`scene.hush`）**：在核心定理揭晓、灵魂反问或认知反转瞬间放入 `scene.hush: { timeSec, durationSec: 2.2 }`，让 BGM 瞬间真空退场再缓缓抬起，戏剧张力远胜加响鼓点。
- **纯音效优先纪律**：成片**默认 `meta.bgm: "none"`（不要自己设计的合成音乐）**，只输出干净的物理拟音/转场音效 + 可选配音，同时由 `meta.bpm`（默认 `112.5`）驱动静音视觉节拍时钟，方便发抖音直接套官方曲库热曲；任意旧分镜可用 `--no-bgm` 一键剥离音乐。若本地需要带真实配乐的完整版，再外挂 `meta.bgmFile` 授权曲目并配 `--sfx-only` 双成片。

---

## 5. 三大高完播叙事骨架与文案纪律

| 叙事骨架 | 结构节奏 | 适用题材 |
| :--- | :--- | :--- |
| **编年体** *(悬念贯穿)* | `年份·地点·人物` + 悬而未决的旧题 → 逐代推进 → 跨越百年的破局解答（绝不写成流水账年表） | 概率论、信息论、科学史（`vibe-gilded`） |
| **论证链** *(动物/日常→你)* | 具象现象 → 规则卡 → 2 佐证 → 权威命名 → 反转案例 → **40–45% 处切向“你”** → 统一坐标图 → 合体暴击 → 3 步具体行动（≤10% 时长、不爹味）→ 回到开头 | 心理学、行为经济学、认知偏差（`vibe-fable`） |
| **侧面体** *(一字一实验)* | 双重钩子（正常 vs 失灵）→ 片名 → 4–5 个单字章节（如`猜/惊/余/噪/义`），每章=可玩微实验+文献锚+1 句定义 → 图标回顾 → 落回“你” | 抽象数学/CS/系统原理（`vibe-nocturne`/`vibe-editorial`） |

**高段位句法：** 两半反转（*“摸一次全凭运气；摸两万五千次，比例就会逼近真相。”*）、每 4–6 句抛一问并由下一镜动作作答、每位历史人物只给 1 个鲜活细节、用具体数字取代*“很多 / 差不多”*、结尾呼应片名（*《运气的形状》→“但运气，从此有了形状。”*）。

---

## 6. 抖音反 AI 塑料感红线对照表（Forbidden vs Required）

| 维度 | ❌ 红线禁止（AI 味 / PPT 味 / 塑料感） | ✅ 电影级必达标准（Opus 5.5 质感） |
| :--- | :--- | :--- |
| **构图与空间** | 满屏默认居中大字 + 3 个圆角卡片并排 + 纯黑底飘孤立线条 + 全程死黑单一色调无反差 + 9:16 主体偏左歪斜 | **物理/大尺度剧场（`ctx.sim` 9 组原语）+ 90% 代码 / 1–3 个 `videoPlate` 混层 + 房间打光（`createRoomPlate`）+ `scene.world` 跨世界反差 + 9:16 严守 `cx = W * 0.50` 居中** |
| **讲解与形象** | 通用星点折线、发光圆环贴标签、静态图标摆件、无「One Native Move」的模板 PPT 拼接 | **先找具象日常形象**、每镜过**遮字幕三问**、动词当场发生、**全片至少 1 个「One Native Move」代码原生大招**（如 `drawGlobeArc`→`drawScaleWarp` / 12fps 粉笔变蓝图） |
| **色彩与材质** | 默认赛博蓝紫霓虹渐变、高饱和荧光色满屏（`FLOOD` >6%）、实心色块吃辉光发白、满屏廉价 Drop Shadow | 锁死 **8 套电影世界**（含 `vibe-chalk` / `vibe-blueprint` / `vibe-botanical`）+ **高对比语义三色**；暗底强调色仅占 **0.1–3.4%**；实体放 `drawUnder`、发光放 `draw`；`cinema-glass` 深浅自适应字幕盒 |
| **前 3 秒钩子** | 慢黑淡入 >0.3s、“大家好今天聊…”、“两千多年前”、前 3s 只有背景星尘微动、首句与首帧脱节 | Frame 0 **单一巨大 Money Shot**、**`0.5s` 首句可读**、**`0–3s` 可见因果变化**、音画同义、**`8.6s` 核心概念大字** |
| **运动与镜头** | 线性匀速、无意义原地 Idle Wobble、`if (lt < X)` 单帧硬开关、静止 >3s（`STATIC_OVER_3S`）、Z 轴反冲/主气流打架硬切 | **5 条持续表演路径** + **`createLogCamera`** + **12fps 按二拍 `stepFps`/`stepJitter`** + **Vector Law `vector-whip`/`zoom-match`** + **`motionBlur` 子帧运动模糊** + 通过 **Seam Gate** |
| **字幕与节奏** | 无休止每句强塞新图（0% 不画）、文字墙超过安全区、长破折号泛滥（>3 次）、阅读超速（>5.5 字/秒）、无字幕呼吸 <15% | **五分之一不画原则** + **26–42% 无字幕呼吸感**；单行不折行（`16:9 ≤20` / `9:16 ≤14`）；旁白流屏幕关键词 ≤8 字；双画幅严守安全区 |
| **声音设计** | 默认加廉价自制合成 BGM、干瘪新闻联播腔、一成不变重复机械 tick、BGM 压过人声、全程满铺无停顿 | **全局默认 `bgm: "none"` 纯音效 + 112.5 BPM 静音节拍时钟** + 拍点网格 `atBeat`/`atBar` + **`rotate: true`** + 调内乐器 + **`scene.hush` 2–3s 静音槽** + 旁白 `-10dB` 闪避 + `--sfx-only` |
| **事实与质检** | 编造数字/无出处“史上最早”、带水印署名、只看代码不看图就交片、忽略 Seam Gate 告警 | 完整事实表与一手文献上屏、`示意`明确标注、零水印；**至少两轮看图返工** + `validate` `[lint]`/`[seam]` + `--det` + `--sheet`/`--motion` + `audit --script` 全过 |

---

## 7. CodePop 自动化门禁、审计排障与 10 分自评

### 7.1 标准质检流水线
```bash
# 1. Schema 校验 + 字幕静态 Linter ([lint]) + Seam Gate 矢量接缝门禁 ([seam])
codepop validate film.json --strict

# 2. 接触表与转场 12 帧运动条带
codepop render film.json --sheet 16 --out output/sheet.png
codepop render film.json --motion 0,8.6 --out output/motion-hook.png
codepop render film.json --motion 16.5,18.0 --out output/motion-seam1.png

# 3. 乱序确定性验真（--det）+ 可选子帧运动模糊（--motion-blur）+ 完整/纯拟音双成片
codepop render film.json --aspect 16:9 --fps 30 --engine auto --motion-blur --det \
  --out output/film-full.mp4 \
  --sfx-only output/film-sfx.mp4

# 4. 综合视频 + 分镜联合审计（暗帧/静帧/STATIC_OVER_3S/单帧跳变/FLOOD>6%/前3s HOOK/Seam:/[lint]）
codepop audit output/film-full.mp4 --script film.json
```

### 7.2 审计告警速修对照表
| 审计项 / 标志 | 含义 | 精确修复动作 |
| :--- | :--- | :--- |
| **`HOOK`** | 前 `0.5s` 过暗/空帧，或 `0–3s` 画面结构极稀/几乎无运动 | 放大 Frame 0 主体至 ≥1/3 屏；砍掉慢淡入；把首句因果动作提前到 `0.2–2.8s` |
| **`FLOOD`** | 暗底高饱和强调色占帧 > **6%**（浅纸底 >10%） | 实心大面积移至 `drawUnder` 或降低饱和度，只保留 0.1–3.4% 焦点发光 |
| **`SINGLE_FRAME_POPS`** | 1–2 帧亮度突变（静帧看不出、播放极刺眼） | 全局排查 `if (lt < X)` / `if (p < 1)`，全部改为 `0.3–1.2s` 平滑渐变包络 |
| **`STATIC_OVER_3S` / `FROZEN_SEGMENTS`** | 连续 >3 秒画面实质静止（踩死 `vibe-knowledge` 红线） | 按 **5 条持续表演路径**（分段揭示/意图运镜/序列 UI 生命/物理编排/光标引导）注入真实推进，绝不用 Idle Wobble 敷衍 |
| **`[seam]` / `Seam:` 告警** | `SEAM_Z_REVERSAL` / `SEAM_AXIS_FLIP` / `SEAM_MONOTONY` / `SEAM_STATIC_HOLD` / `SEAM_CINEMA_ABRUPT` / `SEAM_DENSE_HEADLINE` | 统一相邻 `vector-whip` 方向（保持主气流）与 `zoom-match` Z 轴同号；电影模式改用 `dissolve`/`zoom-through`/`vector-whip`/`zoom-match`；大字压至 ≤8 字 |
| **`DARK_SEGMENTS`** | 异常黑屏或空场过长 | 检查场景时长与背景 Plate/光池绘制时机 |
| **`[lint]` 字幕告警** | 单行超字、语速 >5.5 字/秒、间隔 <0.2s、破折号 >3 | 拆分为两句各配一处变化、拉宽字幕时长或减字、精简破折号 |
| **`[det]` 失败** | 乱序渲染同一时间点像素 SHA-256 不一致 | 排查隐藏状态累加（`x += v`）、`Math.random()`、`Date.now()`、未重置全局缓存，或确认视频底板走 `scene.videoPlate`（而非手写 `<video>`） |

### 7.3 交片前 10 分制五维自评（先给自己打分并列 2–3 条改进点）
- **惊艳（Stunning）**：7=母题好但部分像暗底图表；8=多数为实景空间；9=每幕都是打好光有材质的物理房间，第 0 帧即可当封面。
- **直观（Intuitive）**：7=静音多半认得出；8=每幕认得出但多为静态状态；9=每个机制都在演因果变化，任一帧暂停因果同框。
- **可信（Trustworthy）**：7=有出处；8=年份/人名/引文全在事实表；9=提前回应常见质疑，所有示意清晰标注。
- **节奏（Pacing）**：7=大致合拍；8=过钩子四问；9=3s 兑现承诺、8.6s 落概念词、`HOOK`/`FLOOD`/`POP` 全清零、转场皆有因果。
- **声音（Sound）**：7=纯 BGM；8=有拟音与量化电平；9=调内乐器+轮换拟音+`hush` 静音槽协同（或 `-10dB` 丝滑旁白闪避）。
