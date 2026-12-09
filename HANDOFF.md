1. 进度：字幕 `pill` 样式改为整条高亮块（主题色底 + 深色字），不再逐字递进；`npm test` 23/23。
2. 改动：`player.html` 的 `pill` 渲染器去掉逐词背景与弹跳，整条字幕一次性铺满 `captionHighlightBg`。
3. 下一步：如需，用新字幕重渲染 v1.1.0 两条展示片并重传资产；`editorial`/`sticker` 仍保留逐词高亮。
4. 卡点与失败法：整条高亮在长字幕换行时仍生效；对比度由 `captionHighlightText` 保证。
5. 已知 Bug：无。
