# ChronoDance M2.5 实现

## 正式插件和宿主文件

| 文件 | 变更 |
|---|---|
| examples/chronodance-pixbuddy/motion.js | 轨迹边界、极值上界、48 路轨迹、字形和已有六组编舞 |
| examples/chronodance-pixbuddy/timeline.js | 调度、回拨去重、暂停时间和宿主时钟校准 |
| examples/chronodance-pixbuddy/chronodance.js | Canvas 渲染、共享协议接入和渲染性能采样 |
| examples/chronodance-pixbuddy/index.html、manifest.json | 正式 WebView 入口与版本 1.1.0 |
| examples/chronodance-pixbuddy/verify.cjs | 正式 JavaScript 的数学与调度回归 |
| src/MiraBox.App/ChronoDanceHostTimeline.cs | 宿主单调时钟、频道事件及校准代次 |
| src/MiraBox.App/WoodlandRuntime.cs | ChronoDance 专用共享协议、运行状态及性能数据 |
| src/MiraBox.App/StudioWindow.Plugins.cs、StudioWindow.cs、StudioWindow.Recovery.cs | 同频道预览、播放一次、暂停、恢复、设备重建和系统唤醒 |
| src/MiraBox.Core/CraftPluginStore.cs、src/MiraBox.App/StudioWindow.OnlineTemplates.cs | 原目录内升级、完整性校验与故障恢复 |

## 用户数据与帧率

本阶段从分支 codex/pixbuddy-components-20261127 开始，保留既有未提交改动。开发前核对了正式 JavaScript 与安装副本的 SHA-256，二者一致。

插件仍读取原来的 motionMode、danceEveryMinutes、choreography、framesPerSecond、playOnStart，ActionGeometry 仍由宿主提供。原生格式的 ChronoDance 可以在同一安装目录从旧版本升级。更新验证插件 ID、操作 ID、版本顺序和内容哈希，保留原设置文件。正在播放或预览时保护当前安装，其他插件保持原有覆盖规则。方案使用专用临时目录和旧包副本，索引提交前失败时回退。

保存现有 5 和 10 FPS 提交设置，也保留了宿主已有的 30 FPS 自适应链路。请求帧率用于现有提交节奏，运动曲线仅使用共享时间轴。宿主日志分开记录浏览器 JPEG、宿主解码和再编码、USB 写入和不同画面帧率。
