1. v2.2.0 已发布（main 55ec159，Release/tag 已建）；P1 分支 feat/p1-json-provenance-cues 待合并发 v2.3.0。
2. P1 内容：CLI --json 信封、provenance sidecar 防交错+续渲守卫、cuesSrc 外部字幕、WebCodecs 显式硬失败。
3. 设计来自 AI Studio（Gemini 4 Neon）审查；涛涛定 codepop 活先给 AI Studio、助手落地。
4. 阻塞：本机无 Chrome，浏览器 E2E 跳过，settle 真机待验。
5. 验证：npm test 168 pass / 0 fail / 11 skip。
