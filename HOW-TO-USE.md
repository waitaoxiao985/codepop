# 跨 Agent 交接使用说明（CodePop）

本仓库已启用跨 Agent 无缝交接协议（支持 Antigravity、Claude Code、Codex、Cursor、DeepSeek 等）。

## 1. 新会话开场
- 直接在新 Agent 中输入 `/continue`（或提示其先读 `AGENTS.md`、`CONTEXT.md`、`TASKS.md`、`HANDOFF.md`），即可在 2 分钟内恢复上下文与进度。
- 若已有明确任务，可直接发送 `/continue <任务重点>`，例如：`/continue 给 v2 film.mjs 补齐字幕同步与多画幅封面`。

## 2. 阶段保存与切换 Agent（交接）
- 每次完成独立功能、修复或切换模型/工具前，输入 `/continue handoff` 或 `/continue 交接`。
- Agent 会**原地更新** `HANDOFF.md`（严格控制在 300 字以内，只保留 5 项核心状态）与 `TASKS.md`，避免上下文丢失或重复提问。

## 3. 日常维护约定
- **原地编辑**：修改 `CONTEXT.md`、`TASKS.md`、`HANDOFF.md` 时请直接编辑原文件，不要删除重建。
- **锁定规则**：技术选型与约束已沉淀在 `CONTEXT.md` 与 `AGENTS.md`（Node ≥ 22、零 npm 依赖、离线优先、v2 不导入 `src/legacy/`、v1 仅冻结兼容）。
- **常用自检命令**：
  - `node bin/codepop.mjs doctor`（检查 Node ≥ 22 / Chrome or Edge / ffmpeg / edge-tts）
  - `node --check bin/codepop.mjs`（校验 CLI 语法）
  - `npm run check:examples`（对 v2 示例执行无头技术门禁 `codepop check`）
  - `npm run validate:examples`（校验 legacy v1 兼容分镜）
  - `npm test`（运行完整 `node:test` 测试集，覆盖 v2 引擎/音频/SDK/舞台与 v1 回归测试）
