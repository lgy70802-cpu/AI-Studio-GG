# M1 工程模型
本期 CreativeDocument 的 schemaVersion 为 1.0，含 kind、name、description、coverAssetId、assets 和 settings。名称限 120 字符，描述限 4000 字符，素材最多 100 项。素材按现有 resource_files.id 引用，封面还需通过图片 MIME 检查。每次保存验证引用并使用外键保留历史依赖。
四类 settings 共用 accent 色值，preset 根据类型限制为画面适配、背景样式、时间格式或插件类别。未来增加图层时升级 schemaVersion 并迁移旧文档。该工程独立于桌面 EditorThemeProject、在线发布包及工作区备份。
creative_projects 保存项目身份、状态、时间和当前 revision。creative_document_versions 保存规范化 JSON 的 UTF-8 序列化、SHA-256、时间和操作，主键为项目 ID 与 revision。数据库触发器拒绝快照更新和删除。creative_documents 是当前快照视图，可避免双份文档内容不一致。
creative_version_assets 记录每个快照到文件的关系；creative_requests 保存项目内请求标识、指纹和成功响应。项目、版本、素材关联、请求回执及审计写入同一事务。
初始版本为 1，修改、归档、恢复归档和恢复快照均递增。历史恢复只复制内容，原快照继续保留。复制建立新 UUID 和独立版本 1，共享不可变素材引用。数据库迁移只新增对象，可在已有 SQLite WAL 数据库重复执行。
