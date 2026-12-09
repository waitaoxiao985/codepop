1. 进度：v1.2.0 已发布并推送（`7cae6fe`），工作区干净；`npm test` 42/42，`validate:examples` 4/4。
2. 改动：新增 `whip-pan` / `mask-wipe` / `zoom-blur` 转场与 `examples/transition-lab.json`（成片 `output/transition-lab.mp4`）；调研文档在 `docs/research/`。
3. 下一步：做「节奏导演器」——`meta.bpm` / `meta.pace` / `meta.cutOnBeat` / `scene.beats` / montage `cards[].beats|weight`，切点对齐节拍、montage 由等分改疏密分布。
4. 卡点与失败法：待用户拍板「节拍量化默认开启还是仅显式设置时生效」；montage 现为 `cardDur = sceneDur / count` 等分（`src/web/scenes.mjs`），且 `reflowTimeline` 会按配音拉长时长，量化必须让位于配音。
5. 已知 Bug：无。
