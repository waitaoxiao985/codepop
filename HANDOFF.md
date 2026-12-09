1. 进度：超采样已默认开启（视频 1.25x），`npm test` 21/21 通过，改动待提交。
2. 改动：`renderVideo`/CLI 默认 `supersample=1.25`，`--stills` 强制 1x 保持原生分辨率；返回值新增 `captureWidth/captureHeight`。
3. 下一步：提交并推送；之后考虑扩充 `examples/` 或做静态帧复用省时间。
4. 卡点与失败法：沙箱内跑 CDP 渲染会 GPU 崩溃，测试需完整权限；1.25x 使渲染耗时约 2.1 倍，低配机器可用 `--supersample 1` 关闭。
5. 已知 Bug：无。
