1. 进度：从参考片提炼的 `flash` / `flash-burst` 转场与 `drawOn` 描边已进引擎，`npm test` 22/22。
2. 改动：`player.html` 新增白闪 + 48 根放射线（0.3s 生长 / 0.25s 淡出、alpha 0.3）；`scene-kit` 新增 `renderDrawOnPath/renderHandCircle/renderHandUnderline`，接入 `hook-burst`、`cta-finale`。
3. 下一步：把章节标签 / 元数据条也做成引擎能力；或按参考片做 `montage` 场景类型。
4. 卡点与失败法：射线画在 fx canvas 上层会盖内容，已靠缩短时长 + 降 alpha 缓解；要彻底解决需下移到背景层。
5. 已知 Bug：无。
