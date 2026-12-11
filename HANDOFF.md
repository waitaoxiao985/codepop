1. 进度：v2.0 Stage 4 完成并推送（`079fa48`）。v1 预设/世界/玩具/from-repo 归档 `src/legacy/`（旧路径薄 re-export、`/legacy/` 路由、v2 零依赖）；`swiss-editorial`（1080×2060 Canvas）与 `product-craft`（1920×1080 DOM/SVG + 弹簧光标 + 对数推拉 + 电平）两条样片全出，check 0 错、det 通过；中英 README/CONTEXT/CHANGELOG 2.0.0 同步；test 110/110、examples 8/8、零依赖。
2. 改动：新增 `tests/v2-stage4.test.mjs`；`check.mjs` 的 `--det` 纯 Canvas 严格字节、DOM 小噪点预算；`README.md` 改为中文默认，首屏放两条样片 GIF 预览 + 完整 MP4/接触表/源码，英文迁至 `README.en.md`，`README.zh-CN.md` 保留跳转；`assets/` 增预览 GIF 与成片 MP4；package 描述/关键词、CONTRIBUTING、CHANGELOG、CONTEXT 同步。
3. 产物：`output/v2-swiss-editorial.mp4` + sheet、`output/v2-product-craft.mp4` + sheet；`assets/v2-*.mp4` 与 `assets/v2-*-preview.gif` 已入库；`examples/v2/*/styleframes` 本地（gitignore）。
4. 下一步：等用户验收样片后执行 `npm run release -- 2.0.0`（bump/盖章/tag/push）；本轮未打 tag、未 release。
5. 卡点/Bug：无；`examples/vibe-gps-relativity-sample.json` 保留未删。
