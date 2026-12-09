1. 进度：版本号自动显示 + 一键发版脚本 + Release workflow 已完成，`npm test` 23/23。
2. 改动：`studio.html` 用 `v__VERSION__` 占位符，`studio.mjs` 注入 `package.json` 版本；README 徽章改 shields `github/v/release`；新增 `scripts/release.mjs` 与 `.github/workflows/release.yml`。
3. 下一步：提交推送本批改动；用 `gh release create v1.1.0` 补建首个 Release。
4. 卡点与失败法：workflow 只对 push tag 生效，v1.1.0 旧 tag 需手工补建；CHANGELOG 标题必须严格 `## [X.Y.Z]`。
5. 已知 Bug：无。
