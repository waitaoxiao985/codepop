1. 进度：P0 性能全部落地（GPU 浏览器 / 质量三档 / 硬件编码 / 多浏览器并发 / `bench`），`npm test` 42/42，工作区待提交。
2. 改动：`browser.mjs` 加 `browserGpu` 与 software 回退；`renderer.mjs` 加 `QUALITY_PRESETS`、`pickHardwareEncoder`、`resolveConcurrency('auto')`，并把截帧改成「每个 worker 独占一个浏览器进程」；新增 `src/bench.mjs` 与 `bench` 子命令。
3. 下一步：研究 Opus 级转场/蒙太奇语汇并落到场景库；评估 worker_threads 进一步提速。
4. 卡点与失败法：单浏览器多页面会被 CDP 截图串行化，必须多进程；`auto` = 核心数/4 夹 2–4。
5. 已知 Bug：无。
