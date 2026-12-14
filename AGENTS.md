## 0. 跨 Agent 交接与沟通铁律
1. **开场必读**：每次新会话先读 `CONTEXT.md`、`TASKS.md`、`HANDOFF.md`（根目录无则读 `docs/`）。
2. **阶段与收尾必更**：每完成一个独立功能/修复或结束本轮改动前，主动原地更新 `HANDOFF.md`（严格 ≤ 300 字，只写 5 项）与 `TASKS.md`。
3. **沟通铁律**：全程跟随用户语言沟通；不要重复询问 `CONTEXT.md` 已拍板定好的事。
4. **防分叉编辑**：原地修改三份记忆文件，避免删旧重建断开与 `docs/` 的链接。

## 1. 项目工程约束（摘自 CONTRIBUTING.md）
1. **零 npm 依赖**：`package.json` 的 `"dependencies"` 必须保持 `{}`，仅使用 Node.js 内置能力与系统工具（Chrome/Edge、`ffmpeg`、可选 `edge-tts`）。
2. **100% 确定性渲染**：`src/web/*` 中的动画必须是 `timeSec` 的纯函数，严禁 `Date.now()`、`Math.random()` 或 CSS `@keyframes`。
3. **离线优先**：`player.html` 与 `studio.html` 禁止引入外部字体或 CDN URL。
4. **多画幅与安全区适配**：所有场景需在 `9:16`（1080×2060，竖屏固定分辨率）、`16:9`（1920×1080）、`1:1`（1080×1080）下保持清晰，且不遮挡节拍条与字幕区（含抖音安全区）。
5. **改动自检**：修改代码后至少运行 `node --check bin/codepop.mjs`、`npm run validate:examples` 与 `npm test`。
6. **每次提交推送同步打版**：每次向 `main` 提交并推送工程升级/修复时，按语义化版本同步执行 `npm run release -- X.Y.Z`（跑全量门禁、bump `package.json`、盖章 `CHANGELOG.md`、打 `vX.Y.Z` tag 并推送触发 GitHub Release）。
