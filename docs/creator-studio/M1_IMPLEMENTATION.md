# M1 实施计划
基线 ee2f977。编码前已将 Git 的 HEAD 差异、暂存差异、所有改动文件和未跟踪文件复制至仓库外，逐文件 SHA-256 校验。保留现有 COS 代码及工作区，禁止 hard reset、clean 或覆盖式迁移。
1. 在 resource-admin 增量实现管理员工作台、项目中心和创作工坊入口，复用登录、素材上传、资源管理、发布和设备联调。
2. wallpaper、theme、clock、plugin 共用版本化 CreativeDocument 外壳。四类项目以可视化表单编辑结构化属性，JSON 仅供高级只读诊断。
3. 使用 SQLite 增量建表、项目 ID、可追踪素材文件 ID、revision 和 SHA-256。项目支持复制、归档和恢复归档。复制生成独立 ID。历史快照不可变，恢复生成新的 revision。
4. 工程保存采用事务、乐观锁和请求幂等键。收到服务端成功响应后显示已保存。
5. 保留桌面、资源协议及现有 COS 发布实现。COS 测试限独立环境，禁止触及生产目录、catalog.json 和线上资源。
6. 专业创作器、插件 IDE 与多人协作不在本期范围。实施顺序为迁移、API、表单与导航、隔离验收。

## 实施落点
- resource-admin/src/App.tsx、components/Sidebar.tsx、AuthGate.tsx 和 views/ProjectsView.tsx 提供品牌、项目搜索、工作台最近工程、工坊入口、详情、版本与归档。UsersAnalyticsSystemView 保留消费者与下载记录，移除内部成员操作。
- src/shared/creative.ts 定义四类结构化工程；server/db/creative.ts 承载增量迁移；server/routes/projects.ts 提供管理接口。server.ts 挂载路由、迁移与草稿读取权限；ResourceImage 支持鉴权缩略图。
- src/api/client.ts 复用既有内存会话。server/services/auth.ts 和 .env.example 明确正式环境的 SESSION_SECRET 设置。现有 COS 发布服务及管理员发布路由保持原工作区内容。
- scripts/m1-test.ts、m1-browser.mjs、run-cos-isolated.mjs 和既有 acceptance-test.ts 提供模型、HTTP、浏览器和发布回归；根 build.yml 纳入后台构建与隔离测试。详见同目录模型、API 与验收文档。
