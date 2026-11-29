# 管理端与客户端 API 文档（V1.0）

## 一、认证接口（`/api/auth`）

- `GET /api/auth/status`：查询是否已配置环境变量口令或已完成首次超级管理员认领。
- `POST /api/auth/setup`：首次初始化超级管理员账号（`scrypt` 加盐哈希存储）。
- `POST /api/auth/login`：登录获取 HMAC-SHA256 Bearer Token。
- `GET /api/auth/me`：校验当前会话与角色权限。

## 二、管理端接口（`/api/admin/*`，需 `Authorization: Bearer <token>` + RBAC）

### 工作台与资源
- `GET /api/admin/dashboard`：资源总数、发布/待审统计、存储占用、近期上传与审计流。
- `GET /api/admin/resources`：分页检索资源（支持 `kind`, `status`, `categoryId`, `tag`, `deviceModel`, `orientation`, `search`, `sort`, `page`, `limit`）。
- `GET /api/admin/resources/:id`：获取资源完整版本历史、文件、多尺寸布局与依赖。
- `PATCH /api/admin/resources/:id`：编辑名称、描述、分类、标签、权益等级、适配设备。
- `POST /api/admin/resources/batch`：批量设置分类、标签、权益、提交审核、发布或下架。

### 上传与模板解析
- `POST /api/admin/uploads/direct`：单文件 / 多文件批量上传（支持 100+ 文件），自动魔数校验、分辨率/横竖屏识别、缩略图生成及 `.d92theme.json`/`.mirabox` 解析。
- `POST /api/admin/uploads/chunk/init`：初始化大文件分片上传任务（返回 `uploadId`、`chunkSize`、`totalChunks`）。
- `POST /api/admin/uploads/chunk/:id/part?index=N`：上传指定分片二进制流（支持断点与失败重试）。
- `POST /api/admin/uploads/chunk/:id/complete`：合并分片并执行格式校验、缩略图生成与入库。
- `POST /api/admin/uploads/chunk/:id/retry`：重置失败任务状态以便续传。
- `POST /api/admin/templates/create`：直接提交结构化 `D92ThemePackageV2` 创建可编辑模板。

### 版本发布、审核与回滚
- `POST /api/admin/resources/:id/versions`：基于当前版本创建新版本（支持直接发布或保存草稿）。
- `POST /api/admin/resources/:id/versions/:vid/submit-review`：提交审核。
- `POST /api/admin/resources/:id/versions/:vid/publish`：审核发布并冻结版本为不可变（`immutable = 1`）。
- `POST /api/admin/resources/:id/unpublish`：下架线上资源（不影响已下载的本地副本）。
- `POST /api/admin/resources/:id/rollback`：事务切换 `published_version_id` 回滚至指定历史不可变版本并写审计日志。

### 运营、组件、插件、用户与系统
- `GET/POST/PATCH/DELETE /api/admin/categories`、`GET/POST/DELETE /api/admin/tags`
- `GET/POST/PATCH /api/admin/collections`、`PATCH /api/admin/slots/:id`
- `GET/PATCH /api/admin/widgets`、`GET/PATCH /api/admin/plugins`
- `GET/POST/PATCH /api/admin/users`（超级管理员管理团队角色）
- `GET /api/admin/analytics`、`GET /api/admin/system`、`PATCH /api/admin/system/settings`、`POST /api/admin/system/device-specs`
- `POST /api/admin/acceptance/seed-1000` & `POST /api/admin/acceptance/cleanup-scale`：千级分页与检索压测工具。

## 三、Windows 客户端接口（`/api/client/v1/*`，无需管理端登录）

- `GET /api/client/v1/catalog`：按设备型号（D92/D69）、横竖屏、分辨率、分类、标签、关键词查询已发布目录，支持分页与热门/最新/精选排序。
- `GET /api/client/v1/categories`：同步启用中的分类树与标签字典。
- `GET /api/client/v1/collections`：同步首页推荐位与精选专题合集。
- `GET /api/client/v1/resources/:id` & `GET /api/client/v1/resources/:id/manifest`：拉取资源详情与模板布局清单。
- `POST /api/client/v1/resources/:id/download`：校验 `clientVersion`、`supportedCapabilities`、`userTier`（free/pro/vip），返回完整包清单与文件 SHA-256，并记录 `DownloadRecord`。不满足条件时返回 `426`（版本过低）、`422`（插件能力不支持）或 `403`（权益不足）。
- `POST /api/client/v1/updates/check`：提交本地 `[{ cloudTemplateId, cloudVersion }]`，返回服务端更新/回滚提示，绝不覆盖用户本地作品。
- `GET /api/client/v1/devices/capabilities`：同步权威设备规格能力表。
- `GET /api/client/v1/plugins` & `GET /api/client/v1/widgets`：同步声明式插件与组件能力配置。
