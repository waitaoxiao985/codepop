1. 进度：浏览器新增 GPU 启动模式与软件回退（分支 `perf/browser-gpu`），`npm test` 33/33。
2. 改动：`src/browser.mjs` 导出 `BROWSER_GPU_MODES`、`resolveBrowserGpuMode`、`buildBrowserArgs`；`CdpBrowser.launch` 支持 `browserGpu`，hardware 失败自动清理并用 software 重试一次。
3. 下一步：合并后可给 `codepop render` / Studio 加 `--gpu` 参数透传；用真实视频对比 hardware/software 渲染耗时。
4. 卡点与失败法：本机（Win + RTX 4060）hardware 实测启动成功，WebGL 渲染器为 `ANGLE D3D11`；software 为 `SwiftShader`。
5. 已知 Bug：无。
