# 工作模式分档（Profiles）

同一引擎，四种打法。先选档，再走流程；不要所有片子都走全套访谈。

## quick — 快产

适用：热点解读、数据播报、单话题讲透，时效优先。

1. 一句话定题 + 一张 styleframe 确认版式（不等访谈）。
2. 写 film → `check --det` → `render --audit`（或 `scripts/pipeline.mjs` 一键）。
3. 安全区默认开，竖屏 3:4/9:16，封面竖横各一张分别排版。

## director — 精品

适用：品牌片、创意短片、要签收质感的作品。

1. 分轮访谈定调（`director-interview.md`）→ 锁定 `brief.md`。
2. styleframe 签收 → 最难一镜先行 → 接触表看图返工（`vibe-craft.md`）。
3. `check --det` + `render --quality delivery --audit`，响度母带核验。

## douyin — 平台竖屏

适用：抖音/快手/Reels/Shorts 知识与资讯片。

- `meta.platform: 'douyin-9x16'`（或竖屏默认推导），文字全进安全区。
- `render --audit --audit-profile douyin-knowledge` 查钩子/静态/过曝。
- 开场第一句上钩子，不报幕；标题 ≤30 字，标签 5 个以内。

## desktop — 桌面/UI 模拟长片

适用：桌面悬疑、软件界面叙事、聊天记录体。

- 界面按真机做（窗口、任务栏、光标、打字候选框），不许简陋白卡。
- 先给分镜图逐格确认，再渲染；每 20–30 秒须有新信息/反转，禁止等长停留凑时长。
- 鼠标移动自然、点击后才触发，配点击/打字声；转场用窗口升起/缩放动画，不闪现。
- 长片 `--resume-dir` 分段渲染，逐段核对时间/人名/界面状态/字幕同步。

## 通用底线

- `render(t)` 纯函数；随机用 `seededRandom`；全离线无外链。
- 交付前 audit 的文件 = 交付的文件；核对时间戳防旧片。
- 故障先查 `qa-playbook.md`。
