# 渲染提速调研（2026-12-09）

范围：1080×1920 / 1.25× 超采样 / JPEG q90 / Edge headless new / RTX 4060 Laptop / 16 核。
基线：4 worker 吞吐 20.9 fps，37 s 成片端到端约 46 s（沿用团队已有数据）。下文「实测」为本轮本机新增复现，「推测」为未验证判断。

## TL;DR

1. **CDP 截图有 ~50 ms/帧的硬地板**，与 JPEG 质量、PNG/JPEG、GPU 开关、vsync 都无关（实测 1080p 50 ms、1350×2400 61 ms）。这是全管线同步等待，不是编码慢。
2. **真正的耗时在「页面绘制」而不在 ffmpeg**：单 worker 132 ms/帧，其中截图地板 ~61 ms，剩余 ~71 ms 是 seek 后的样式/布局/光栅；ffmpeg 解码+NVENC 合计仅 ~13 ms/帧（7%）。
3. **唯一能突破 2× 的路径是 WebCodecs 页内编码**：实测 1350×2400 H.264 达 103 fps/页，Annex-B 直接 `ffmpeg -c copy` 封装成功。但前提是画面能进 canvas —— CodePop 现在是 DOM/CSS，这是最大的架构代价。
4. **`startScreencast` / `startScreenRecording` 对 CodePop 不可用**：它们是实时采集，页面必须跑得比实时快；而实测 p95 单帧 392 ms（2.5 fps），会大面积丢帧。
5. **Virtual Time 无收益**：CodePop 已是同步 seek 纯函数，虚拟时间只影响定时器，不会减少每帧截图。

## 0. 本机实测基线（新增数据）

| 项目 | 结果 |
| :-- | --: |
| 空页 `captureScreenshot` 1080×1920 JPEG q90 | 50 ms/帧（20 fps） |
| 空页 1350×2400 同上 | 61 ms/帧（16.4 fps） |
| 空页 1350×2400 q70 / PNG | 52 / 54 ms（与格式、质量无关） |
| `fromSurface:false` | 217 ms（更慢，必须保持 true） |
| `--disable-gpu` | 51 ms（地板不变） |
| `--disable-frame-rate-limit --disable-gpu-vsync` | 54 ms（地板不变） |
| 真实分镜 `bench` 1 worker | 132 ms/帧（7.6 fps），p95 392 ms |
| 4 worker（已知） | 20.9 fps ≈ 192 ms/帧/worker（争用放大约 1.45×） |
| ffmpeg mjpeg 解码 1350×2400 | 5.4 ms/帧（CPU）/ 4.4 ms（`-hwaccel cuda`） |
| NVENC p4 cq19 编码同尺寸 | 7.6 ms/帧 / 5.4 ms（`-hwaccel cuda`） |
| WebCodecs H.264 1080×1920 | 112–162 fps/页 |
| WebCodecs H.264 1350×2400（level 5.1） | 103 fps/页 |
| 1 个浏览器进程树（1 页） | ~727 MB；4 个 ≈ 2.9 GB |

结论：**瓶颈是「seek → 绘制 → 合成 → 回读 → IPC」这条串行链，不是编码器。**

## 1. `Page.startScreencast` vs `Page.captureScreenshot`

| 维度 | `captureScreenshot` | `startScreencast` |
| :-- | :-- | :-- |
| 触发方式 | 调用即取一帧（请求驱动） | 合成器产帧后推送（生产驱动） |
| 能否精确 seek 任意 t | **能**，seek 后截图即得该 t | **不能**，只能拿到「最近一次绘制」 |
| 帧确定性 | 高（每帧一次全管线同步） | 低：`maxFramesInFlight` 满时**直接丢帧** |
| 吞吐 | 空页 16–20 fps/页；真实页面 7.6 fps | 基准 ~25 fps（上限 60），见下 |
| 质量 | JPEG/PNG，q 可调 | JPEG，q 可调，但会缩放 |

依据：`page_handler.cc` 中 `StartScreencast` 调用 `video_consumer_->StartCapture()`，帧来自合成器回调 `OnFrameFromVideoConsumer`，且 `EnoughScreencastFramesInFlight()` 为真时直接 `return`（丢帧）——它不是「按需取帧」。
来源：https://source.chromium.org/chromium/chromium/src/+/main:content/browser/devtools/protocol/page_handler.cc
协议：https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-startScreencast

真实基准（M4 Max，1280×800，同一段 6.4 s UI 回放）：`startScreencast`+ffmpeg 25 fps、WebSocket 10.5 MB、收尾 3.8 s；新 `startScreenRecording` 60 fps、450 KB、收尾 17 ms、PSNR 32→34 dB。
来源：https://github.com/paulirish/chrome-capture

**对 CodePop 的判断**：两者都要求页面按实时节奏持续产帧。CodePop 单帧 132 ms（p95 392 ms），实时采集必然丢帧、时间轴漂移。**不适用（实测+代码依据）。**

## 2. `Emulation.setVirtualTimePolicy` 批量推进

- 语义：暂停/快进调度器时间，把延迟任务「立即按序执行」，预算耗尽发 `virtualTimeBudgetExpired`。它服务的是「让页面尽快 settle，再采一次 DOM」，不是「一次导出 N 帧」。
  来源：https://chromedevtools.github.io/devtools-protocol/tot/Emulation/#method-setVirtualTimePolicy
  设计文档：https://docs.google.com/document/d/1y9KDT_ZEzT7pBeY6uzVt1dgKlwc1OB_vY4NZO1zBQmo
- **它不驱动合成器**。headless 下帧仍由 BeginFrame 产生，截图仍需逐帧 `captureScreenshot`；官方 BeginFrame 文档明确「headless 通常不必周期性产帧，只在请求截图时渲染；依赖动画的页面才需要额外发帧」。
  来源：https://docs.google.com/document/d/1LVMYDkfjrrX9PNkrD8pJH5-Np_XUTQHIuJ8IEOirQH4
- 同类第三方方案（timeweb/timecut）也是改写 `Date.now`/`rAF`/定时器，且**只能向前**、CSS 动画易失真。
  来源：https://github.com/tungs/timeweb 、https://github.com/tungs/timecut

**结论**：CodePop 已经是 `timeSec` 纯函数同步 seek，虚拟时间带不来任何吞吐收益。**跳过。**

## 3. 其他捕获路径

| 路径 | 确定性 | 画质 | 速度 | 版本/依赖 | 适配 CodePop |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `canvas.toBlob`/`toDataURL` | 高（显式 t 驱动） | JPEG/PNG 可控 | 省掉 CDP base64，但仍在主线程编码 | 全版本 | 仅 canvas 场景 |
| `captureStream()`+MediaRecorder | **低**（按墙钟时间戳，VFR） | VP8/VP9/H264，码率不可控 | 实时，慢于实时会丢帧 | Chrome 47+ | 不适用 |
| WebCodecs `VideoEncoder` | **高**（每帧显式 timestamp） | H.264 码率/关键帧可调 | **实测 103–162 fps/页** | Chrome 94+ | 需 canvas 源 |
| `Page.startScreenRecording` | 低（实时） | AV1，无码率旋钮 | 实时（37 s 片≈37 s） | Chrome 153+ | 不适用（见 §1） |

**WebCodecs 关键实测**：`avc1.640028`（Level 4.0）在 1350×2400 下 `configure` 成功但编码器立即关闭——Level 4.0 的每帧宏块上限 8192 装不下 1350×2400；换 `avc1.640033`（Level 5.1）后 103 fps。**码流级别必须按分辨率选，这是个容易踩的坑。**
Annex-B 输出（`avc: { format: 'annexb' }`）可直接落盘，再用 `ffmpeg -framerate 30 -f h264 -i x.h264 -c copy` 封装，**无需重编码**（本机已验证：60 帧 / 2.0 s / 1080×1920 / 30 fps）。
来源：https://developer.chrome.com/docs/web-platform/best-practices/webcodecs 、https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder

**最大障碍**：`VideoFrame` 只接受 CanvasImageSource，DOM 不能直接进编码器。DOM→canvas 只能走 SVG `foreignObject` 光栅化，字体/图片/滤镜都要内联，成本高且大概率比截图更慢（**推测**）。因此 WebCodecs 是「新 canvas 渲染器」的配套，不是现有 DOM 管线的补丁。
`MediaRecorder` 的时间戳来自墙钟，天然不确定：https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream

## 4. Node 侧

- **多浏览器实例**：实测每个进程树 ~727 MB（含独立 GPU 进程），4 个 ≈ 2.9 GB；`MAX_BROWSER_INSTANCES` 已是 6。6 worker 约 4.3 GB，16 核可承受，但 GPU 进程会重复。
- **worker_threads vs 子进程**：截图串行化发生在**浏览器进程**内，不在 Node。换 worker_threads 不会解除串行化；收益只在于把 `JSON.parse`/base64 挪出主线程。
- **base64 解码**：`Buffer.from(b64,'base64')` 约 GB/s 级，178 KB/帧 ≈ 0.2 ms；相对 132 ms/帧可忽略（**推算**）。真正该做的是**取消 base64**（二进制 HTTP POST 到本地静态服务），而不是换线程。
来源：https://nodejs.org/api/worker_threads.html

## 5. ffmpeg 侧

- 现状参数合理：`-rc vbr -cq 19 -b:v 0 -preset p4 -tune hq` 是官方推荐写法；`-cq` 即 VBR 下的目标质量（0–51）。
  来源：https://ffmpeg.org/ffmpeg-codecs.html#h264_005fnvenc
- `-hwaccel cuda` 对 mjpeg 管道有效（本机有 `mjpeg_cuvid`），但只把 7.6→5.4 ms/帧，**整片收益 ~1%**。
- **rawvideo 直通不成立**：`captureScreenshot` 只吐 JPEG/PNG/WebP，拿不到 RGBA。即便走页内 `readPixels`，1350×2400×4 = 12.96 MB/帧，30 fps ≈ 389 MB/s/worker，4 worker ≈ 1.5 GB/s，纯属用带宽换掉 5 ms 解码。
  来源：https://ffmpeg.org/ffmpeg-formats.html#rawvideo 、https://trac.ffmpeg.org/wiki/HWAccelIntro

## 6. 性价比排序

| 方案 | 预计提速 | 成本 | 风险 | 新依赖 |
| :-- | --: | :-- | :-- | :-- |
| ① worker 4→6 + `bench 4,6,8` 找拐点 | 1.25–1.35× | 小 | 内存 4.3 GB、GPU 争用 | 否 |
| ② 场景绘制瘦身（blur/filter/大面积渐变） | 1.15–1.3× | 中 | 视觉改动需验收 | 否 |
| ③ canvas 场景 + WebCodecs 页内编码 | 5–10× | 大 | 等于第二套渲染器；DOM 资产需重做 | 否 |
| ④ 二进制帧上传（去 base64/CDP） | 1.05–1.15× | 中 | 需本地 HTTP 通道与背压 | 否 |
| ⑤ 降超采样 1.25→1.0 | 1.05–1.1× | 小 | 画质下降，省得不多 | 否 |
| ⑥ `-hwaccel cuda` 解 mjpeg | 1.01× | 小 | 显存 +400 MB | 否 |
| ⑦ `startScreenRecording` 实时录制 | 1.1–1.2× | 中 | **丢帧、非确定、无码率旋钮** | 否（需 Chrome 153） |
| ⑧ `startScreencast` | ≤1× | 中 | 25 fps 上限 + 丢帧 | 否 |
| ⑨ Virtual Time 批推进 | 1.0× | 小 | 无收益 | 否 |
| ⑩ base64 解码挪线程 | ~1.0× | 小 | 无收益 | 否 |

## 7. 下一步最该做的 1–2 件事

1. **今天就能做**：跑 `codepop bench <分镜> --concurrency 4,6`，同时用任务管理器看内存；若 6 worker 仍线性，直接把默认并发上限提到 6。预期 20.9→26–28 fps，零架构风险。
2. **一周内验证**：用 1 个现有场景在 canvas 里重画，跑 WebCodecs 端到端（103 fps 已实测），对比画质与工时。这是唯一能到 5× 以上的路；验证失败就止损，别再在 ffmpeg/线程上投入。
