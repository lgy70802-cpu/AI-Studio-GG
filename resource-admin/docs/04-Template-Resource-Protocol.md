# 主题模板与资源文件协议（V2.0）

## 1. 设计目标

建立统一、可校验、声明式且向后兼容的 `D92Studio.ThemePackage` 协议，支撑 D92（`1920×462` 横屏 / `462×1920` 竖屏）与 D69（`1280×480` 横屏 / `480×1280` 竖屏）多设备规格适配，同时以服务端 `device_specs` 设备能力表为权威数据源。

## 2. 模板包目录结构（`.d92pkg` / `.mirabox` ZIP 封装）

```text
template-package.d92pkg
├── manifest.json          # 包文件清单与 SHA-256 校验表
├── theme.json             # 核心可编辑主题协议（D92ThemePackageV2）
├── assets/                # 背景图片、视频、安全 SVG 矢量素材
├── fonts/                 # 随包分发的 OFL 字体文件
└── thumbs/                # 横竖屏预览缩略图
```

亦支持单文件 `.d92theme.json`（直接对应 `D92ThemePackageV2` JSON 对象）及旧版 `.mirabox`（含 `workspace.json` 的 `themes[0]` 自动迁移）。

## 3. `D92ThemePackageV2` 核心字段规范

| 字段 | 类型 | 说明 |
|---|---|---|
| `format` | `"D92Studio.ThemePackage"` | 协议标识 |
| `schema_version` | `"2.0.0"` | 协议版本号（兼容读取 `"1.0.0"` 并自动补全默认四规格布局） |
| `template_id` | `string` | 模板稳定 ID（客户端导入时派生新的用户 `template_id`，仅保留 `cloudTemplateId`） |
| `version` | `SemVer` | 发布版本，如 `"1.1.0"` |
| `min_client_version` | `SemVer` | 最低客户端版本，如 `"2.0.0"`；低于该版本的客户端将被拦截提示升级 |
| `required_capabilities` | `string[]` | 声明式插件能力列表（如 `["music-info", "pomodoro"]`），禁止执行外部脚本 |
| `supported_devices` | `string[]` | 适配设备型号（如 `["D92", "D69"]`） |
| `supported_resolutions` | `string[]` | 适配分辨率（如 `["1920x462","462x1920","1280x480","480x1280"]`） |
| `bg` | `TemplateBgConfig` | 背景配置（`style`/`color`/`gradient`/`image`/`video`） |
| `master` | `TemplateLayerElement[]` | 主画布可编辑图层列表（`clock`/`date`/`text`/`image`/`video`/`shape`/`motion`/`widget`/`plugin`） |
| `layouts` | `TemplateLayoutSpec[]` | 四规格独立/跟随布局定义（`follow: true` 自动按比例适配，`follow: false` 使用独立坐标） |
| `dependencies` | `TemplateDependencySpec[]` | 字体与素材依赖及许可证声明（`sha256`、`sizeBytes`、`license`） |
| `integrity` | `{ algorithm: "sha256", manifest_sha256, total_bytes }` | 完整性校验摘要 |

## 4. 安全与旧版兼容规则

1. **禁止任意脚本执行**：校验器拒绝任何图层或字段中的 `script`、`eval`、`code`、`<script>` 标签以及 `javascript:` / `data:text/html` URI。
2. **SVG 净化**：所有矢量资源在入库阶段自动剥离 `<script>`、`<foreignObject>`、`on*=` 事件属性与危险外链。
3. **Zip-Slip 防护**：压缩包解压前校验路径规范化，禁止 `..` 与绝对路径，限制单包条目数 `<= 200`、解压总量 `<= 200MB`。
4. **旧版兼容（1.0.0 / `.mirabox`）**：对于旧版 `schema_version: "1.0.0"` 或 `workspace.json` 工程，服务端与客户端适配层自动补全缺失的 D92/D69 竖横屏 `layouts`、`integrity` 校验与 `dependencies` 清单，旧用户主题不会因升级被破坏。
