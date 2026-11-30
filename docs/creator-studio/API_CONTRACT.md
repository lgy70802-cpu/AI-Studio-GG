# M1 管理 API
基础路径为 /api/admin/projects。需要超级管理员 Bearer 凭证。工程请求体限 128 KiB。返回 Project 包含 id、status、revision、updated_at、checksum 和 document。
|方法|路径|参数与响应|
|---|---|---|
|GET|/|q、kind、status、offset、limit，返回摘要数组；limit 默认 50，最多 100|
|POST|/|传 document，原子创建并返回 201 和版本 1|
|GET|/assets|获取可引用文件的 id、file_name、mime_type|
|GET|/:id|读取当前工程|
|PATCH|/:id|传 status 为 active 或 archived；单独提交 name、description、coverAssetId 可更新基础属性|
|PUT|/:id/document|传完整结构化 document，项目类型固定|
|GET|/:id/versions|按 revision 倒序返回快照摘要列表|
|POST|/:id/restore/:versionId|versionId 为本工程历史 revision，新版本接续当前序号|
|POST|/:id/duplicate|复制当前文档，返回新项目|
除创建外，写入均须传当前 revision（整数）及 requestId（建议 UUID）。网络重试应复用相同请求 ID 和原请求体。服务器先查询事务回执，再校验 revision；同一标识被用于另一请求或旧版本覆盖均返回 409。参数无效 400，未认证 401，角色不符 403，未找到 404，超限 413。已归档工程先恢复归档方可编辑。物理删除无接口。
