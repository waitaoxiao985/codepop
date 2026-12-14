1. CodePop v2.1 全 4 波次升级已完工、全绿验收并 commit/push 至 `origin/main`（53/53 语法、`npm test` 171/171、`validate:examples` 8/8、`check:examples` 3/3、`npm pack` 524 KB、Studio v2 16:9/9:16 实机全通过）。
2. 核心改动：隔离 `productions/`、外部 `import 'codepop'`、双引擎（WebCodecs/CDP `image2pipe`/续渲）、Audio-First 声明式母带/TTS 缓存、Studio v2 监看台、中性 SDK、CLI/Skill/文档、统一 `check`/`audit`、`CHANGELOG.md` 与三端 CI。
3. 下一步：检查 GitHub Actions 三端 CI，按需 `npm run release -- 2.1.0`；另 `productions/after-lights-out-ep1/` 待审片。
4. 阻塞：无。
5. 个人成片全在 `.gitignore` 的 `productions/`，工作区已洁净。



