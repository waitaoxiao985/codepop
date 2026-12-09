1. 进度：`montage` 场景（19 种）与 `meta.chapterTag` 章节条已落地，`npm test` 23/23。
2. 改动：`scenes.mjs` 新增 `renderMontage`（poster/neon/film 三种卡）；`player.html` 左下章节标签 + 右下 STYLE 计数；`schema.mjs` 加 montage 校验与 chapterTag 透传。
3. 下一步：`montage` 改满幅背景（现为安全框内卡片）；或做"同构承接"转场。
4. 卡点与失败法：满幅改造需重排三种卡片内边距，风险大于收益，暂缓。
5. 已知 Bug：无。
