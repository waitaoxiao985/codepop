1. 进度：版本号自动显示 + 一键发版已完成并推送（`8fa1d00`），v1.1.0 Release 已补建，徽章实时显示 `v1.1.0`。
2. 改动：Studio 注入 `package.json` 版本；README 用 shields `github/v/release` 徽章；`npm run release` 脚本 + tag 触发 Release workflow。
3. 下一步：下次发版直接 `npm run release -- patch|minor|major`；示例扩充仍待确认范围。
4. 卡点与失败法：workflow 只对 push tag 生效，旧 tag 需 `gh release create` 补建；CHANGELOG 标题必须严格 `## [X.Y.Z]`。
5. 已知 Bug：无。
