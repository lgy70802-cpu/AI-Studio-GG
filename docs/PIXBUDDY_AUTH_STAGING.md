# PixBuddy HTTPS 内测

新版 Windows 安装包读取 `https://<内测域名>/api/client/v1/pixbuddy/catalog`。现有 0.2.100 的 COS 地址继续用于原测试包。

## 部署

1. 准备有公网 HTTPS 入口的主机和测试域名。下列模板适用于 Linux、Node.js 22 或更新版本，以及同主机的 Caddy。
2. 把当前项目部署至 `/opt/pixbuddy`，保留 `resource-admin` 和同级 `shared`。在 `resource-admin` 运行 `bun install --frozen-lockfile` 和 `npm run build`。运行依赖需包含 `tsx`。
3. 创建专用系统用户和组 `pixbuddy`。将 [服务模板](../resource-admin/deploy/pixbuddy-staging.service) 安装为 systemd 服务。按 `resource-admin/.env.example` 准备 `/etc/pixbuddy/staging.env`，由 root 保护该文件。设置两个不同的随机密钥 `SESSION_SECRET` 和 `PIXBUDDY_VERIFICATION_SECRET`，填入正式 HTTPS 协议与隐私政策链接，禁用公开 COS 同步。
4. 配置发信邮箱的 `PIXBUDDY_SMTP_HOST`、`PIXBUDDY_SMTP_USER` 和 `PIXBUDDY_SMTP_PASSWORD`。授权码保存在服务器的环境文件中。465 使用 `implicit`，587 使用 `starttls`。发送地址默认取 SMTP 用户名，也可配置 `PIXBUDDY_SMTP_FROM`。仅在继续使用邮件网关时填 `PIXBUDDY_EMAIL_OTP_URL`。
5. 启动 systemd 服务。在 Caddy 的服务环境中设置 `PIXBUDDY_STAGING_DOMAIN`，加载 [Caddy 模板](../resource-admin/deploy/staging.Caddyfile)。确认该域名的 DNS 和 HTTPS 已生效。公网入口只代理桌面需要的 API。后台管理页面通过 SSH 本地转发访问服务器的 3201 端口，可从 `http://127.0.0.1:3201/` 完成管理员初始化和素材发布。

## 验收与打包

个人版网易 `@163.com` 邮箱可先在 Windows 做真实投递验收，无需公网后台。在 163 网页邮箱的「设置 → POP3/SMTP/IMAP」新增专用授权码，然后在项目根目录运行 `pwsh -File resource-admin/scripts/test-163-mail.ps1`。脚本通过正式发信逻辑向发信邮箱自身发送验证码，输入邮箱收到的六位数字即可验证。授权码只在测试进程中使用。正式配置的 SMTP 主机为 `smtp.163.com`，端口 `465`，TLS 模式为 `implicit`。

- 从另一台电脑检查 `/api/health` 返回成功。匿名可读取 `/api/client/v1/pixbuddy/catalog` 和封面，直接读原始素材或请求下载时返回 401。后台管理页不通过公网开放。
- 用内测收件邮箱完成真实注册和找回密码，确认 10 分钟内收到验证码。登录后访问目录、下载一项素材，重启确认会话恢复，退出后确认已下载内容仍可使用。
- 上述检查通过后，使用 `package-release.ps1 -OnlineCatalogUrl https://<内测域名>/api/client/v1/pixbuddy/catalog` 构建测试安装包。手机号入口继续使用现有短信网关配置，短信未开通前先验收邮箱。

## 试用与淘宝订单兑换

- 用真实账号完成注册，核对 48 小时到期时间。游客和到期账号都应能浏览在线目录和封面。原文件下载、保存主题、向设备应用新内容和插件操作需要有效使用期。
- 以超级管理员登录网页后台，在「用户与权益」打开「淘宝订单兑换」。可手工录入，或导入含「订单号」「设备型号」的 Excel 表。请将长订单号保存为文本，并在导入预览中核对重复和格式错误行。
- 用两笔合格订单分别验证订单号和 6 位码。每笔订单发放 365 天，按同一份权益核销。有效期内兑换从原到期时间往后增加。发生退款时可作废尚未领取的订单。
- 在「普通兑换码」分别验证按天延长和统一到期两种规则。账号到期后从客户端个人中心兑换，确认无需重启即可继续使用。
- 记住登录的 Windows 客户端可在断网重启后读取 DPAPI 保护的使用期限快照。离线额度最多 24 小时，并受实际使用到期时间限制。在线下载及兑换仍需访问后台。
