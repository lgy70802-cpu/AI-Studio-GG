# ChronoDance · 时光之舞

PixBuddy API 1 原生插件，版本 1.2.0。插件 ID 为 com.pixbuddy.chronodance，操作 ID 为 com.pixbuddy.chronodance.display。

24 个钟面上的 48 根指针共享节目时间轴。活跃模式使用 ClockClock24 原始十二组编舞，中等模式使用原始五组编舞，静谧模式直接过渡到当前时间。配套的 PixBuddy 0.2.114 宿主提供完整的选曲界面及双 WebView 同步。

| 设置 | 默认 | 可选值 |
|---|---|---|
| motionMode | Elegant | Quiet（静谧）、Elegant（中等）、Active（活跃） |
| danceEveryMinutes | 1 | 0、1、5、10、30。0 时分钟更新使用 Quiet |
| choreography | Auto | Auto、wave、pendulum、spiral、iris、cascade、checker、symmetry、orbit、counterflow、weave、stagger、scatter。中等模式可指定 wave、pendulum、cascade、symmetry 或 weave |
| framesPerSecond | 5 | 5、10 |
| playOnStart | false | 在新节目频道初始化时播放一次 |

发布包是根目录含 manifest.json、index.html、glyphs.js、choreography.js、motion.js、timeline.js 和 chronodance.js 的 ZIP，扩展名为 .pixbuddyplugin。使用配套宿主可以在原目录内升级已有的 ChronoDance。升级前给设备切换另一项内容并关闭实时预览。原有设置继续读取。

运行 `node examples/chronodance-pixbuddy/verify.cjs` 验证正式 JavaScript 的数学与调度回归。运行 `node examples/chronodance-pixbuddy/verify-source-parity.cjs <ClockClock24-main解压目录>` 与原始运动引擎对照。实体屏和双 WebView 实测见项目根目录的 M2.6 验收报告。
