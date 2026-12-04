# ChronoDance M2.6 验收

- [ChronoDance 1.2.0 正式格式插件包](artifacts/chronodance-m26/ChronoDance-1.2.0-M26.pixbuddyplugin)及 [SHA-256](artifacts/chronodance-m26/ChronoDance-1.2.0-M26.pixbuddyplugin.sha256)。
- [打开 ChronoDance M2.6 验收版](artifacts/chronodance-m26/Open-ChronoDance-M26.cmd)。启动入口将 PixBuddy 0.2.114 指向已装好插件 1.2.0 的独立验收工作区，默认选用活跃模式。双击宿主 EXE 会读取日常工作区中的已安装插件。
- [源码对照](CHRONODANCE_M26_SOURCE_PARITY.md)与[实现、升级说明](CHRONODANCE_M26_IMPLEMENTATION.md)。

## 源码与自动测试

| 项目 | 结果 |
|---|---|
| 原始项目测试 | choreography.test.cjs 与 core.test.cjs 共 33 项通过 |
| 正式插件与上游运动对照 | 共 21 项通过。完整比对 Active 12 组、Medium 5 组、Quiet 的时间过渡。保留初始姿态、阶段运动、停留与最终时钟 |
| 速度与加速度 | 以解析极值验证静止到静止的五次曲线。Active 和 Medium 各为 280°/s、400°/s²。Quiet 按源程序使用 200°/s、450°/s²。中断段以对应的运动包络和 Bézier 导数上界验证 |
| 中断与归位 | 各组验证三个阶段的运动、阶段停留与归位途中，接续瞬间的角度误差在 0.001° 内，角速度跳变在 0.1°/s 内，角加速度跳变在 1°/s² 内。对照用例归位角度误差在 0.0000001° 内 |
| M2.5 回归 | 48 根针、40 个字形位置、72 次连续中断、4,320 次分钟过渡、跨日、校时、暂停恢复与双采样丢帧测试通过 |
| 调度与兼容 | Active 和 Medium 自动轮播、每首允许曲目的手动指定、旧配置解析通过。安装目录和配置文件原地升级通过 |
| 工程包兼容回归 | PackageChecks 共 20 项通过 |
| 构建 | TypeScript 检查、Vite 构建、Windows 宿主发布构建通过。宿主仍有已有的 CS4014、CS8600 和 WFAC010 编译警告 |

## D92 真机与录屏

在连接的 D92 横屏上安装并应用 1.2.0，完成 Active 十二组、Medium 五组和一次 Quiet 自动分钟过渡。每次验证实际输出状态、原始阶段顺序、USB 新帧和 48 根指针最终显示的时间。以同一个宿主时间戳比较真实预览 WebView 与实体输出 WebView，共 749 次，最大指针角度差为 0°。

| 曲目 | Active 阶段顺序 | Medium 阶段顺序 | Active USB 新帧峰值 |
|---|---|---|---:|
| wave | 平行列阵 → 波峰行进 → 回波 → 回到时间 | 平行列阵 → 回到时间 | 9.39 FPS |
| pendulum | 向左摆 → 向右摆 → 回摆 → 回到时间 | 向左摆 → 回到时间 | 9.33 FPS |
| spiral | 同心环阵 → 旋涡 → 螺旋收拢 → 回到时间 | | 9.39 FPS |
| iris | 花苞 → 花瓣展开 → 花瓣闭合 → 回到时间 | | 9.18 FPS |
| cascade | 水平列阵 → 瀑布落下 → 反向涌起 → 回到时间 | 水平列阵 → 回到时间 | 9.33 FPS |
| checker | 棋盘 → 翻面 → 棋盘交换 → 回到时间 | | 9.30 FPS |
| symmetry | 向外展开 → 镜面对转 → 合拢 → 回到时间 | 向外展开 → 回到时间 | 9.27 FPS |
| orbit | 四个轮心 → 风车旋转 → 风车展平 → 回到时间 | | 9.28 FPS |
| counterflow | 双针相迎 → 双向穿行 → 双针交汇 → 回到时间 | | 9.30 FPS |
| weave | 斜纹 → 交织 → 流线回转 → 回到时间 | 斜纹 → 回到时间 | 9.49 FPS |
| stagger | 交错张开 → 剪刀合拢 → 剪刀换向 → 回到时间 | | 9.28 FPS |
| scatter | 散开 → 错速旋转 → 重归秩序 → 回到时间 | | 9.28 FPS |

上述峰值来自每个曲目内宿主约两秒采样窗，插件本轮测试使用已有的 10 FPS 提交设置。Quiet 主要等待分钟边界，只记录了带有静置时间的采样窗。详细数据见 [D92 测试结果](artifacts/chronodance-m26/hardware-results.json)。

[完整十二组编舞录屏](artifacts/chronodance-m26/ChronoDance-M26-D92-preview.mp4) 共 2 分 16 秒，共 12 个章节。画面采集自 PixBuddy 实时预览窗，录制时同一节目同步推送至 D92。实体输出的证据为宿主 USB 新帧日志与实际设备输出 WebView 的采样。视频通过全文件解码验证。

本次实机验收覆盖 D92 横屏。M2.5 遗留的整机睡眠唤醒和物理 USB 拔插仍待现场复验。M2.6 作为本地候选版本等待验收。
