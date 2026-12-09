## doing
- [ ] 根据 Demo 定稿结果，决定是否继续新增多流派 `examples/` 并更新 `README.md` / `README.zh-CN.md`

## todo
- [ ] 新增覆盖 `swiss-editorial` / `neo-brutal` / `retro-crt` / `keynote-aurora` 的示例分镜并同步文档与 `package.json` 版本号

## done
- [x] 完成 CodePop v1.0.0 初始发布（提交 `317eef8`）
- [x] 验证运行环境与测试健康度：`codepop doctor`、`npm test`（18/18）、`npm run validate:examples`（3/3）均通过
- [x] 初始化跨 Agent 记忆文件（`AGENTS.md`、`CLAUDE.md`、`CONTEXT.md`、`TASKS.md`、`HANDOFF.md`、`HOW-TO-USE.md`）
- [x] 落地 v1.1 全栈旗舰质感升级：正交视觉体系（`styles.mjs` / `scene-kit.mjs` / `player.html`）、6 新场景（`scenes-data.mjs` / `scenes-dev.mjs`）+ 4 布局 + 3 新转场、5 套 `from-repo` 剧本模板、CLI/Studio `--style`/`--template` 联调与 `SKILL.md` 编导手册
- [x] 通过 `npm run validate:examples`（3/3）与全量 `npm test`（19/19），并渲染完成体验 Demo（`output/opus-demo/codepop-opus-demo-16x9.mp4` + 多流派/竖屏关键帧截图）
