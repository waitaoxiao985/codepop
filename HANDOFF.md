1. 进度：v2.0 Stage 2 完成：Audio-First 多轨（voiceover/file/sfx）+edge-tts 词级 cues+30Hz audioLevel 注入+MP4 混音 AAC；duration:'auto'；取消固定 BPM/bgm 偏见；修复 one-line 字幕叠字。test 95/95、examples 8/8、零依赖。
2. 改动：新增 src/v2/audio-timeline.mjs、tests/v2-audio.test.mjs；voiceover 增 synthesizeVoiceoverTrack(--write-subtitles)；rhythm 增 activeCue/wordProgress；render/stage 注入 cues/audioLevel；CLI --no-audio；修 film.mjs 字幕；stage-contract 补音频契约。
3. 下一步：Stage 3（check --json 技术门禁、Audit --profile、Studio v2、WebCodecs 加速）。
4. 卡点：无。
5. Bug：无（edge-tts 缺失降级静音+估算 cues；hardware GPU 非确定，默认 software）。
