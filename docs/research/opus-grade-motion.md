# CodePop「Opus 级」动效语汇落地规范

> 范围：未直接核验用户举例的抖音 61s 原片（无链接/无法播放），因此不宣称复刻其具体镜头；以下只写已读资料 + CodePop 约束推导。标注「建议/推测」的是设计判断，不是外部事实。

## 0. 结论先行（Top 3）
1. **先做节奏导演器**：`meta.bpm + scene.beats + montage card.weight`，让切点落在节拍上，并把 montage 的等分卡片改成 0.4s/1.2s/2.8s 的疏密分布。成本小，观感提升最大。
2. **再做 whip-pan + zoom-blur**：现有 `wipe-slide` 只是位移，缺少运动模糊和速度感；用 0.18–0.22s 的方向模糊即可获得“剪辑过的视频”质感。
3. **最后做 match-cut/object-pass**：真正的高级感来自前后镜头共享形状/颜色/物体；需要 `prevSceneLayer` + `meta.carry`，成本中高，但这是从“PPT 动效”跨到“电影转场”的关键。

## 1. 高级感拆解
> 1.2–1.5 中未标注来源的具体数值为 CodePop 设计建议（推测）；带 `[n]` 的为来源支持。
### 1.1 转场类型学
| 类型 | 观感机制 | CodePop 落地 | 形式化（可直接进 player） | 成本/收益 |
|---|---|---|---|---|
| 硬切 `none` | 节奏重音、不解释 | 现有 | 瞬时替换；可配 1 帧白闪，避免淡入淡出 | 0/++ |
| Whip pan | 快速横摇 + 运动模糊，藏 cut | 新增 `whip-pan` | `u=lt/0.20`；`x=dir*W*0.18*(1-easeOutCubic(u))`；`blur=18*sin(pi*u)` | 小/+++ [3] |
| Mask wipe | 用形状/方向揭示下一镜 | 现有 `wipe-slide`/`iris-circle`/`curtain-split`；新增 `mask-wipe` | `clipPath: inset(0 ${(1-e)*100}% 0 0)`，`e=easeInOutCubic(u)`；圆形用 `circle(r at cx cy)` | 小/+++ [1][8] |
| Match cut | 形状、动作、颜色连续，产生第三含义 | 新增 `match-cut` | 前后场景共享 `meta.carry`；`p=spring(lt,{stiffness:260,damping:24})` 插值位置/尺寸/颜色 | 中/++++ [2] |
| Object pass | 前景物体遮挡完成换场 | 新增 `object-pass`（由 invisible cut 推导） | 一个 `carry` 矩形从 A 锚点到 B 锚点，`z-index` 高于场景；`p` 过 0.5 时切场景 | 中/++++ [1] |
| Speed ramp | 先慢后快，冲击点加速 | 新增 `scene.timeWarp` | 对 `lt` 分段重映射：`v<0.7?0.5v:0.35+0.65*easeOutCubic((v-0.7)/0.3)` | 小/+++ [4] |
| Flash frame | 1–2 帧白闪，制造重音 | 现有 `flash`/`flash-burst` | `opacity=0.95*(1-easeOutCubic(clamp((lt-0.03)/0.18)))`；60fps 下 1–2 帧=16–33ms | 小/++ |
| Morph / zoom blur | 形状或焦点连续，弱化“换页” | 现有 `blur-morph`；新增 `zoom-blur` | `scale=lerp(1.18,1,e)`，`blur=lerp(14,0,e)`，`e=easeOutCubic(u)` | 小/+++ [1][8] |
| Glitch | 数字故障、情绪断点 | 现有 `glitch` | 位移 2–6px + RGB 分离 2–4px，持续 ≤0.18s；同一片最多 1–2 次 | 小/++ |

> Match cut/object pass 需要保存上一场景最后一帧（`prevSceneLayer`），否则只能做“伪 match cut”。这是全表唯一中高成本项；其余都可在现有 `TRANSITION_RENDERERS` 内完成。

### 1.2 蒙太奇节奏
- **61s 建议结构（推测/设计建议）**：0–3s hook 3–4 切；3–42s 主体 6–9 个观点，每观点 2.5–4.5s；42–55s 高潮 0.6–1.2s 快切；55–61s CTA 4–6s 长 hold。高级感来自“快—停—更快—骤停”，不是全程快。
- **镜头时长分布（建议）**：60% 落在 2.5–4.5s，30% 落在 0.8–1.8s，10% 落在 0.35–0.7s。连续 3 个短切后必须给 1.5–2s 的 hold，否则观众疲劳。
- **beat 对齐**：`bpm=120` 时 1 beat=0.5s；主切点落在 4/8 beat，插入镜头落在 1/2 beat。不要连续 8s 每拍一切；用 `beatEnergy>0.75` 只触发强调，不触发切点。
- **密度曲线**：`density(t)` 用三段阶跃而非正弦；`0–0.15T` 低、`0.15–0.7T` 中、`0.7–0.9T` 高、`0.9–1T` 骤停。高潮前留 2–4 帧黑场/静帧，比再加一个特效更贵气。
- **J/L cut**：音效/whoosh 提前 80–120ms 进入，画面后切；字幕可晚 1–2 帧退出。现有 `sfx.time` 已能表达，不需要新字段。[1]
- **蒙太奇不是换页**：镜头 A+B 要产生 A/B 之外的第三含义（冲突、因果、对比）；否则只是幻灯片。[13]

### 1.3 动效曲线
| 用途 | 参数 | 说明 |
|---|---|---|
| 入场 | `cubic-bezier(0,0,0.2,1)`，180–280ms | Material 进入约 225ms；视频可略慢到 0.25–0.3s [5] |
| 退场 | `cubic-bezier(0.4,0,1,1)`，150–200ms | 离开约 195ms；不要拖到 400ms 以上 [5] |
| 标准位移 | `cubic-bezier(0.4,0,0.2,1)`，240–320ms | 屏幕内移动；非对称加减速更自然 [5] |
| 高级弹性 | `spring(stiffness 240–280, damping 22–26, mass 1)` | 阻尼比约 0.7–0.8，overshoot 2–6%；Apple `duration .5/bounce .3` 可作校准 [6] |
| 活泼弹性 | `spring(320–360, 14–18, 1)` | overshoot 18–26%；只用于贴纸/emoji，不用于正文 [7] |
| Stagger | 词 50–70ms；字 18–30ms；行 80–120ms；总时长 ≤600ms | 最后一个元素应在 0.8s 内到位；70ms/总长≤1s 的实践可参考 [11] |
| Overshoot | scale 1.02–1.06；y 2–4px；rotate 1–3° | 透明度不 overshoot；位移过冲后必须回弹到位 |
| Anticipation/Follow | 预缩 0.96 持续 60–100ms；次级元素滞后 60–120ms | 12 原则里的 anticipation / follow-through [9] |
| Camera | 每 keyframe `easeInOutCubic`，移动 0.18–0.35s，hold 0.3–0.8s | 现有 `evalCameraRig` 已按此实现；新增 `ease` 字段即可 |
| Speed ramp | 50% → 125% 围绕冲击点 | Film Editing Pro 的实际案例参数；CodePop 用 `timeWarp` 复刻 [4] |

### 1.4 排版运动（4 种可复用模式）
1. **Word cascade**：`delay=i*0.06`；`y=lerp(24,0,spring)`、`scale=lerp(.94,1,spring)`、`rotate=±2°*(1-p)`；适合 hook/CTA。
2. **Line mask wipe**：每行 `clip-path: inset(0 100% 0 0)` → `inset(0 0 0 0)`，`p=easeOutCubic(clamp((lt-delay)/0.32))`；行间 stagger 90ms；适合 swiss-editorial。
3. **Scale-through**：`scale 1.22→1`、`blur 8→0`、`opacity .2→1`，0.3s；一次只推一个短语，适合章节封面。
4. **Marker/underline draw**：`stroke-dashoffset=L*(1-easeOutCubic(clamp((lt-delay)/0.5)))`；文字落位后 80ms 再画；复用现有 `drawOn`，只暴露参数。

### 1.5 色彩与光
- **70/20/10**：背景 70%、文字/中性色 20%、强调色 10%；每场只允许一个主 accent。冲突用互补色，平静用同类色，能量用三角色。[12]
- **颜色连续**：match cut 时保持同一 accent 或同一亮度；背景亮度跨切点突变会破坏“同一世界”的错觉。
- **Flash**：白闪 1–2 帧、opacity .8–.95；每 10s 不超过 2 次。黑场 2–4 帧比白闪更“电影”，适合章节间。
- **Bloom/Glow**：只给运动中的主体，`box-shadow` 半径 18–36px、透明度 .25–.45；不要给整屏文字都加辉光。
- **Vignette/Grain**：暗角 .15–.25；颗粒 2–4%；两者固定不动，避免每帧噪点变化造成编码抖动。
- **Chromatic aberration**：仅 glitch/冲击帧，RGB 偏移 2–4px、持续 ≤0.12s；常驻会显得廉价。

## 2. Schema 与 player 实现
### 2.1 建议新增字段（全部可选，保持向后兼容）
```js
meta.pace = 'standard'                 // calm|standard|rush；默认 standard
meta.bpm = 120                         // 可由 bgm 名推导；默认 120
meta.cutOnBeat = true                  // 默认 true；false 时保留手写 duration
meta.beatOffset = 0                    // 秒；默认 0，用于整体前后挪切点
meta.carry = { color: 'theme.accent', shape: 'block', fromScene: 'a', toScene: 'b' }
scene.beats = null                     // 有值时 duration = beats * 60 / bpm
scene.transitionOptions = { duration: 0.22, direction: 'left', blur: 18, ease: 'out' }
scene.timeWarp = { points: [[0,0],[0.7,0.35],[1,1]], ease: 'cubic' }
props.textMotion = { unit: 'word', stagger: 0.06, y: 24, scale: 0.94, rotate: 2, mask: false }
props.cameraKeyframes[].ease = 'smooth' // smooth|snap|ramp；默认 smooth
props.carryAnchor = { x: 0.5, y: 0.5, w: 0.2, h: 0.1 }
```

### 2.2 player 纯函数伪代码
```js
// 1) beat snap：所有 duration 在 schema 归一化时对齐到 beat 网格
const beat = 60 / (meta.bpm || 120);
const snap = (d) => Math.max(beat, Math.round((d - (meta.beatOffset||0)) / beat) * beat + (meta.beatOffset||0));

// 2) whip-pan：现有 applySceneTransition 内新增分支
const u = clamp(lt / (scene.transitionOptions?.duration ?? 0.22), 0, 1);
const e = easeOutCubic(u);
const dir = scene.transitionOptions?.direction === 'right' ? 1 : -1;
sceneLayer.style.transform = `translate3d(${dir * width * 0.18 * (1 - e)}px,0,0)`;
sceneLayer.style.filter = `blur(${(18 * Math.sin(Math.PI * u)).toFixed(1)}px)`;

// 3) speed ramp：只改传给场景的 lt，不改全局时间
const warp = (v, pts=[[0,0],[0.7,0.35],[1,1]]) => { /* 分段 lerp + easeOutCubic */ };
const ltScene = duration * warp(clamp(lt / duration, 0, 1), scene.timeWarp?.points);

// 4) match-cut carry：p 从 0→1，位置/尺寸/颜色同时插值
// from = prev.props.carryAnchor; to = scene.props.carryAnchor
const p = spring(lt, { stiffness: 260, damping: 24, mass: 1 });
carryEl.style.left = `${lerp(from.x, to.x, p) * 100}%`;
carryEl.style.top = `${lerp(from.y, to.y, p) * 100}%`;
carryEl.style.width = `${lerp(from.w, to.w, p) * 100}%`;
carryEl.style.opacity = `${clamp(p * 1.6, 0, 1)}`;

// 5) line mask：排版揭示
const m = easeOutCubic(clamp((lt - delay) / 0.32, 0, 1));
line.style.clipPath = `inset(0 ${((1 - m) * 100).toFixed(2)}% 0 0)`;
```

### 2.3 场景映射（最小改动优先）
| 场景 | 首选升级 | 关键参数 |
|---|---|---|
| `montage` | 卡片权重 + 每卡独立转场 | `weight` 0.6/1/1.6；`cardDur=duration*weight/totalWeight`；硬切为主，每 3 卡插 1 次 whip |
| `hook-burst` | `textMotion` + 1 帧 flash | 首词 0.08s 入场；flash 0.12s；标题总 stagger ≤0.6s |
| `media-stage` | `cameraKeyframes[].ease` + object pass | 细节 `snap`，横移 `smooth`；object pass 用图片局部做 carry |
| `code-diff` | 行 mask + speed ramp | 删除行 0.12s stagger，新增行 0.08s；冲击行前 0.7 处开始加速 |
| `chat-clash` | J-cut + whip-pan | SFX 提前 0.1s；whip 0.2s；气泡错峰 0.06s |
| `cta-finale` | 长 hold + bloom + underline draw | 4–6s hold；draw 0.5s；最后 0.8s 只保留呼吸 |
| `chapter-cover` | match cut 进入下一场 | carry 用 accent 色块；下一场首元素同色/同位置 |

## 3. 性价比排序
| 排序 | 改动 | 成本 | 观感收益 | 备注 |
|---|---|---|---|---|
| 1 | beat 网格 + montage 权重 | 小 | ++++ | 只改 schema 归一化 + montage 取卡逻辑，先做 |
| 2 | `whip-pan` + `zoom-blur` | 小 | +++ | 现有 `TRANSITION_RENDERERS` 内 20–30 行 |
| 3 | SFX J-cut 提前 80–120ms | 小 | ++ | 不改代码，只改示例/生成器默认值 |
| 4 | `textMotion` mask + stagger 参数化 | 小 | ++ | 复用现有 spring，替换硬编码 delay |
| 5 | `timeWarp` speed ramp | 小–中 | +++ | 只改传给场景的 `lt`，风险低 |
| 6 | `cameraKeyframes[].ease` | 小 | ++ | 改 `evalCameraRig` 一行插值函数 |
| 7 | 色彩/光纪律（flash/bloom/vignette） | 小 | ++ | 不改 schema，先统一 token |
| 8 | match-cut / object-pass + `prevSceneLayer` | 中 | ++++ | 唯一需要双场景层；先做 1 个 demo |
| 9 | morph 形状插值（SVG path） | 中 | +++ | 需要同拓扑 path；否则用 mask 替代 |

## 4. 来源（均为本次实际打开阅读）
- [1] StudioBinder, Types of Editing Transitions: https://www.studiobinder.com/blog/types-of-editing-transitions-in-film/
- [2] StudioBinder, Match Cuts: https://www.studiobinder.com/blog/match-cut/
- [3] StudioBinder, Whip Pan: https://www.studiobinder.com/blog/whip-pan/
- [4] Film Editing Pro, Speed Ramping Guide: https://www.filmeditingpro.com/speed-ramping/
- [5] Material Design 1, Duration & Easing: https://m1.material.io/motion/duration-easing.html
- [6] Apple Developer, Spring: https://developer.apple.com/documentation/swiftui/spring
- [7] Motion, spring(): https://motion.dev/docs/spring
- [8] Remotion, Transitions Presentations: https://www.remotion.dev/docs/transitions/presentations
- [9] CSS Animation Rocks, 12 Principles for the Web: https://cssanimation.rocks/principles/
- [10] Wikipedia, Kinetic Typography: https://en.wikipedia.org/wiki/Kinetic_typography
- [11] TideWave, Kinetic Typography: https://tidewave.net/blog/kinetic-typography-animating-text-without-hurting-usability
- [12] StudioBinder, Color in Film: https://www.studiobinder.com/blog/how-to-use-color-in-film-50-examples-of-movie-color-palettes/
- [13] Wikipedia, Soviet Montage Theory: https://en.wikipedia.org/wiki/Soviet_montage_theory
- [14] Remotion, springTiming(): https://www.remotion.dev/docs/transitions/timings/springtiming
- [15] Motion for React, Transitions: https://www.framer.com/motion/transition/
- [16] GitHub, Remotion transitions package: https://github.com/remotion-dev/remotion/tree/main/packages/transitions
