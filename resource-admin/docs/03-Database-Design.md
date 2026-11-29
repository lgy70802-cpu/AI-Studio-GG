# 数据库设计文档（V1.0）

## 1. 核心设计原则

1. **资源 ID 稳定**：`resources.id` 作为云端资源的永久主键，跨版本、跨发布周期保持唯一且不变。
2. **发布版本不可变**：`resource_versions` 在 `status = 'published'` 后标记 `immutable = 1`，禁止直接修改其文件清单、校验和或布局数据；任何更新必须生成新版本记录。
3. **版本切换事务化**：`resources.published_version_id` 指向当前对外生效的发布版本；发布新版或回滚旧版均在数据库事务中原子切换，并同步写入 `audit_logs`。
4. **用户作品与云端模板隔离**：客户端下载模板后生成独立的本地 `template_id` 工程副本，仅保留 `cloudTemplateId` 与 `cloudVersion` 溯源字段用于更新检测，永不被云端覆盖。

## 2. 核心实体关系模型（ERD 概览）

- `Category` (1) ──< `Resource` (N)
- `Resource` (1) ──< `ResourceVersion` (N)
- `Resource` (M) >──< `Tag` (N) via `resource_tags`
- `ResourceVersion` (1) ──< `ResourceFile` (N)
- `ResourceVersion` (1) ──< `ResourceLayout` (N)
- `ResourceVersion` (1) ──< `ResourceDependency` (N)
- `Collection` (M) >──< `Resource` (N) via `collection_items`
- `Resource` (1) ──< `DownloadRecord` (N)
- `AdminUser` (1) ──< `AuditLog` (N)

## 3. 核心表结构说明

| 表名 | 职责 | 关键约束与索引 |
|---|---|---|
| `resources` | 资源主表，稳定 ID 与发布指针 | `slug UNIQUE`, `idx_resources_kind_status`, `idx_resources_downloads` |
| `resource_versions` | 版本快照表 | `UNIQUE(resource_id, version)`, `immutable` 保护已发布版本 |
| `resource_files` | 物理文件与缩略图元数据 | 记录 `sha256`, `width`, `height`, `orientation`, `storage_key`, `license_info` |
| `resource_layouts` | 模板多设备尺寸布局 | 记录 `device_model`, `orientation`, `width`, `height`, `follow_master` |
| `resource_dependencies` | 字体、素材、组件与插件依赖 | 记录 `dep_type`, `dep_key`, `sha256`, `license_name` |
| `categories` | 多级资源分类树 | `parent_id` 自关联外键 |
| `tags` | 标签字典 | `name UNIQUE`, `slug UNIQUE` |
| `collections` | 运营专题合集 | 关联 `collection_items` |
| `download_records` | 客户端下载与拦截记录 | 记录 `client_id`, `device_model`, `client_version`, `status` |
| `audit_logs` | 安全与发布审计流水 | 按 `created_at DESC` 索引 |
| `device_specs` | 权威设备能力规格表 | 含 D92 (`1920x462` / `462x1920`) 与 D69 (`1280x480` / `480x1280`) |
| `upload_sessions` | 大文件分片上传状态表 | 支持断点记录与失败重试 |

完整 PostgreSQL 生产建表脚本见 `docs/migrations/001_init_postgres.sql`；SQLite 实时运行时脚本见 `server/db/database.ts`。
