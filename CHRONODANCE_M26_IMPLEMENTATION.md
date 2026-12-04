# ChronoDance M2.6 实现

正式插件版本为 1.2.0，保留 `com.pixbuddy.chronodance`、`com.pixbuddy.chronodance.display`、安装目录和 PixBuddy API 1。验收宿主版本为 0.2.114。

## 核心文件

| 文件 | 本轮用途 |
|---|---|
| `examples/chronodance-pixbuddy/choreography.js` | 授权压缩包内原文件，SHA-256 为 `1A2FD0EAB6426F07D15C7942CFF5D157200B61720575EC756EAF21EA4C7C1F3B` |
| `examples/chronodance-pixbuddy/glyphs.js` | 授权压缩包内原文件，SHA-256 为 `428B3CF1AD86078BCEBE8855F99FD20D7F04754D1A0199A828F294A21653FAF7` |
| `examples/chronodance-pixbuddy/motion.js` | 将原始手针位置和阶段接入 M2.5。依据每针有向位移动态计算时长下界，阶段运动时长取全部手针下界的最大值。保留每针延迟、运动状态和有界中断制动 |
| `examples/chronodance-pixbuddy/timeline.js` | 接入原始编舞顺序和两种活动曲目池，保留宿主同步、暂停恢复和分钟调度 |
| `examples/chronodance-pixbuddy/chronodance.js` | 在现有调试采样中补充曲目 ID，便于实际预览与设备 WebView 对照 |
| `examples/chronodance-pixbuddy/index.html`、`manifest.json`、`README.md` | 加载原始谱面与字形，更新插件版本和使用说明 |
| `examples/chronodance-pixbuddy/verify.cjs`、`verify-source-parity.cjs` | 保留数学和调度回归，新增与压缩包原始引擎逐阶段、逐针、逐样本的对照 |
| `d-studio/src/components/PluginCenterView.tsx` | 在 ChronoDance 1.2 以上显示原始中文曲目，按运动模式提供有效选项，识别旧值 |

## 轨迹与配置

Active 的每次编舞按原始三阶段执行，并由运动引擎追加「回到时间」。Medium 采用原始首段，以及该模式专属的 2200 ms 最低时长和 200 ms 停留。Quiet 仅执行原始时间过渡。中断时先用当前展开角度、角速度和角加速度接续制动。预览与设备分别按同一宿主时间轴采样。

已有配置中的 `Elegant` 继续表示中等模式。已有曲目值运行时按以下对应关系解析，原始配置文件可原样保留。

| 旧设置 | 1.2.0 解析为 |
|---|---|
| Reassembly | scatter |
| TravelingWave | wave |
| Symmetry | symmetry |
| OrbitalDance | orbit |
| Counterflow | counterflow |
| MatrixPulse | checker |

中等模式遇到曲目池之外的历史选择时自动轮播，切回活跃模式仍可读取原选项。旧版插件使用它自己的界面选项。验收时用正式存储导入器将 1.1.0 原地升级到 1.2.0，验证了目录、ID 和已有设置文件的字节一致性。
