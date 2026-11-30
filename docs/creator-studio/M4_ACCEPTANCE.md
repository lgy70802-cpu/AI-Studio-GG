# M4 当前验收
- 工作区备份 E:/Codex/MLB/m4-backup-20261130-214542，包含 tracked/untracked 文件及 Git 差异。
- 后台 lint/build 通过。m4-package-test.ts 验证确定性 ZIP、来源、哈希、形状几何、设备不匹配和不支持图层阻断，样包通过现有解析器。
- COS 隔离模拟通过。真实 COS、0.2.100 实机、Windows 构建、跨网下载和 D92 本轮未执行。
- 样包路线为 API，后台构建界面、正式资源发布和新版桌面安装尚未接入。
