# PixBuddy 账号认证 V1.1

桌面客户端使用资源管理后台的 HTTPS 地址，目录路径为 `/api/client/v1/pixbuddy/catalog`。发行时通过 `package-release.ps1 -OnlineCatalogUrl <完整 HTTPS 地址>` 写入配置。没有配置后台时可正常使用本地功能。已有后台创建的邮箱账号保留 UID 和密码，可以登录后用验证码验证原邮箱，或绑定手机号。

## 后台配置

- `PIXBUDDY_VERIFICATION_SECRET` 使用独立的随机服务端密钥，至少 32 字符，禁止提交到仓库。
- `PIXBUDDY_TERMS_URL`、`PIXBUDDY_PRIVACY_URL` 配置正式 HTTPS 文档。两项都可用才开放注册。
- `PIXBUDDY_EMAIL_OTP_URL`、`PIXBUDDY_SMS_OTP_URL` 指向各自的 HTTPS 投递网关，`*_OTP_TOKEN` 为网关专用凭据。

投递网关接收带 `Authorization: Bearer …` 的 JSON POST。请求包含 `channel`（`email` 或 `phone`）、`recipient`、`purpose`、`code` 和 `expiresInSeconds`。网关成功接收后返回 2xx，由网关连接实际邮件和短信提供商。生产模式拒绝 HTTP 网关，不在接口响应或日志中返回验证码。

## 登录与资源

- Access Token 有效期 20 分钟。Refresh Token 轮换，单次登录的会话最长 30 天。登出、后台停用账号和密码重置可撤销服务端会话。
- 客户端仅在勾选记住登录时写入 Windows 当前用户的 DPAPI 密文。密码与 Access Token 不保存到磁盘。
- 正式资源使用后台提供的公开目录和独立封面接口。下载、打开模板副本及读取原始媒体均需要登录。旧版 0.2.100 已配置的公开 COS 测试目录仍是公开的，切换正式服务前应停止在该公开桶发布正式素材，并在确认退役后撤销历史公开对象的访问权限。配置验证码密钥后，后台停用旧版公开 COS 同步入口。
- 正式部署需要确认后台位于正确配置的 HTTPS 反代后，直接监听端口仅供受信任代理访问。

## 验收

`node resource-admin/scripts/pixbuddy-auth-test.mjs` 启动隔离的真实 HTTP 后台，使用独立 SQLite 和存储目录。仅外部验证码投递使用明确标记的本地测试网关。可通过 `PIXBUDDY_TEST_DESKTOP_EXE` 指向附带新版 Web 文件的本机程序，额外验证实体 Windows 会话恢复。上线前还须接入真实手机和邮箱网关，分别验证短信与邮件送达，以及公网 HTTPS 访问。
