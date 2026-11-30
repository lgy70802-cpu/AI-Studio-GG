<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/4f0dfbbe-e921-4f5c-ae3f-a13b2c95816e

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## PixBuddy COS 发布

本机后台可直接更新 COS。用户端继续读取现有的生产目录，后台可在本机运行。

1.　在本目录的本地 .env 文件中设置以下变量。先使用测试模式。

       PIXBUDDY_COS_MODE=test
       PIXBUDDY_COS_SECRET_ID=
       PIXBUDDY_COS_SECRET_KEY=

2.　为专用 CAM 子账号授权 PutObject 到 `admin-preview/*`。桶为 `pixbuddy-1403070637`，地域为 `ap-guangzhou`。保持现有桶的访问设置，并允许测试目录及测试素材匿名读取。程序会验证匿名 GET 后再写目录。无需授予删除对象或列出存储桶的权限。
3.　后台先上传草稿，在「发布管理」审阅版本并选择 PNG/JPEG 封面，再发布。检查同步结果，失败时可用「重试同步」，无需重新上传。测试目录为 `https://pixbuddy-1403070637.cos.ap-guangzhou.myqcloud.com/admin-preview/catalog.json`。
4.　另一台电脑可用现有的 PixBuddy 0.2.100，在启动该测试进程前设置 `MIRABOX_RESOURCE_CATALOG_URL` 为测试目录地址。用手机热点测试刷新、封面、下载和下架。
5.　测试通过后，备份生产 `catalog.json`。生产运行时将模式设为 `production`，给子账号授权写入根目录 `catalog.json` 和 `admin-media/*`。测试和生产分别记录发布的资源，需要在生产模式重新发布确认要上线的素材。运行期间由一个后台实例维护同一目录，避免同时手动覆盖 COS 上的清单。

生产目录的既有手工条目会保留。下架只移除后台发布的目录条目，已经下载的副本与 COS 文件仍可使用。
