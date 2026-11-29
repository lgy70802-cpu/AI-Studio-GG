# D92 Studio WEB 在线资源管理系统 V1.0 正式 PRD

## 1. 背景与现状审计结论

通过对现有 `AI-Studio-GG`（分支 `codex/mirabox-studio-next-20261125`，提交 `ef40aa2`）的完整代码审计，当前系统存在以下特征与缺口：

1. **客户端架构**：Windows 桌面宿主采用 `.NET 8 / WPF / WebView2`（`src/MiraBox.App` + `src/MiraBox.Core`），前端界面由 `d-studio/`（React + TypeScript + Vite）构建并内嵌运行。
2. **已有基础能力**：
   - 本地媒体库、多规格（D92 `1920×462` / `462×1920`、D69 `1280×480` / `480×1280`）主题编辑器（`ThemeEditorV2.tsx`）、`.mirabox` 工程打包（`StudioPackageStore.cs`，含 SHA-256 校验与路径穿越防护）、轮播列表与原生定时调度均已落地。
   - `d-studio/src/services/cloudResourceAdapter.ts` 已抽象出四层云端资源接口 `ICloudResourceAdapter`，但当前实现为 `MockCloudAdapter`（内存数组 + `localStorage` 模拟），无法实现多端持续上新与服务端持久存储。
   - `OnlineResourceSource.cs` 仅支持读取静态 `MIRABOX_RESOURCE_CATALOG_URL` JSON（最多 3000 条壁纸/视频），尚无后台上传、版本冻结、模板包解析与权益控制。

## 2. 产品目标

建设一套与 D92 Studio 深度整合的 **WEB 在线资源管理后台与资源分发服务平台 V1.0**：
- **运营持续上新**：支持管理员通过 WEB 后台上传数百至数千个图片、视频、GIF、可编辑主题包、安全矢量素材、字体包、组件预设及插件能力配置，客户端自动同步目录，无需升级客户端程序。
- **可编辑且不覆盖用户作品**：云端发布的主题模板严格版本化、不可变；客户端下载后派生为独立用户工程，云端更新或回滚永不覆盖用户已有自定义作品。
- **安全与高可靠**：严格魔数校验、SVG XSS 剥离、Zip-Slip 拦截、禁止上传执行脚本或任意代码、RBAC 权限隔离与全量操作审计。

## 3. 核心角色与权限矩阵

| 角色 | 职责 | 允许操作 |
|---|---|---|
| `super_admin`（超级管理员） | 系统总控 | 全部 12 个模块、用户与角色管理、系统白名单/设备能力表配置、发布与回滚 |
| `operator`（内容运营） | 资源上架与编排 | 上传资源、编辑分类/标签/元数据、创建草稿版本、提交审核、配置合集与推荐位 |
| `reviewer`（审核发布员） | 质量与版本把关 | 审核待发布版本、执行发布、下架、版本回滚、查看审计日志 |
| `viewer`（只读观察员） | 数据查阅 | 查看工作台、资源列表、数据分析与下载记录 |

## 4. 技术选型与部署成本评估

1. **WEB 管理后台**：React 19 + TypeScript + Tailwind CSS v4 + Vite（与现有 `d-studio` 100% 同构，零额外前端技术栈学习成本）。
2. **服务端 API**：Node.js 22 + Express + TypeScript（与仓库现有 Node/TS 工具链一致；负责鉴权、分片合并、魔数与分辨率解析、模板协议校验）。
3. **数据库**：
   - **当前开发/单机轻量部署**：Node 22 内置 `node:sqlite`（WAL 模式 + 事务），零外部依赖、单文件持久化、毫秒级分页查询（1000+ 资源无压力）。
   - **生产高并发扩展**：提供完整 PostgreSQL 迁移 DDL（`docs/migrations/001_init_postgres.sql`），可无缝切换至 PostgreSQL / Cloud SQL。
4. **对象存储与缓存**：
   - 采用 `StorageDriver` 抽象接口，默认本地内容寻址存储（`storage/objects/<sha256_prefix>/<sha256>.<ext>`），支持通过环境变量切换至 S3/R2/OSS 兼容存储与 CDN 域名分发（静态资源携带 `Cache-Control: immutable`）。
5. **成本影响**：轻量阶段单台 2C4G 容器即可承载管理后台 + API + SQLite + 本地/S3 挂载存储；随资源库扩充至万级以上，仅需将文件分发切至对象存储 + CDN，客户端请求回源率可下降 90% 以上。
