# ChronoDance M2.5 验收

## 本轮交付

- ChronoDance 1.1.0 [正式格式插件包](artifacts/chronodance-m25/ChronoDance-1.1.0-M25.pixbuddyplugin)及[SHA-256](artifacts/chronodance-m25/ChronoDance-1.1.0-M25.pixbuddyplugin.sha256)。
- PixBuddy 0.2.113 [配套验收宿主](artifacts/chronodance-m25/app/MiraBox.App.exe)，用于安装升级、共享时间轴及真实设备输出。
- [架构与时间轴](CHRONODANCE_M25_ARCHITECTURE.md)、[文件清单及实现](CHRONODANCE_M25_IMPLEMENTATION.md)、[完整测试报告](CHRONODANCE_M25_TEST_REPORT.md)。

## 验收状态

| 项目 | 结论 |
|---|---|
| 正式 JavaScript 运动引擎和 C² 中断用例 | 通过 |
| 4,320 次调度过渡和时钟边界 | 通过 |
| 正式插件原目录升级、配置保留、异常恢复 | 通过 |
| D92 实际预览和输出 WebView 同步比较 | 通过 |
| D69 与 D92 实体输出及耗时采样 | 通过 |
| Windows 实际整机睡眠唤醒、物理 USB 拔插 | 待现场复验 |
| Active 最终视觉速度与加速度定版 | 待评审，目前候选上限为 280°/s 与 400°/s² |

按配套宿主和正式包评审。0.2.113 宿主与 1.1.0 插件均作为本地验收交付，未发布到在线目录。进入下一阶段前等待评审结论。
