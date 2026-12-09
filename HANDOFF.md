1. 进度：v1.2.0 已发布；新增 `whip-pan` / `mask-wipe` / `zoom-blur` 三种转场与 `examples/transition-lab.json`，`npm test` 42/42。
2. 改动：`schema.mjs` 转场增至 13 种，`player.html` 的 `TRANSITION_RENDERERS` 用 `timeSec` 纯函数实现三者；调研产出 `docs/research/opus-grade-motion.md` 与 `render-speed.md`。
3. 下一步：按 opus-grade-motion 的排序做「节奏导演器」（bpm/beats/montage 密度）与 `textMotion`。
4. 卡点与失败法：CDP 截图 ~50ms/帧硬地板，多页面不并行；5× 路径是 canvas+WebCodecs，但需重做 DOM 场景。
5. 已知 Bug：无。
