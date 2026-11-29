# 原有 Windows 客户端功能兼容方案

## 1. 不破坏现有客户端能力的集成原则

根据对 `src/MiraBox.App` 与 `d-studio` 的审计，原有本地资源库（`StudioLibraryStore`）、主题编辑器（`ThemeEditorV2.tsx`）、轮播列表（`PlaylistManagerView.tsx`）、原生定时（`ScheduleManagerView.tsx`）和 `.mirabox` 备份恢复（`StudioPackageStore.cs`）均已稳定运行。

接入本后台系统时遵循以下**零侵入原则**：
1. **统一接口替换**：`d-studio` 已将所有云端访问收口在 `d-studio/src/services/cloudResourceAdapter.ts` 的 `ICloudResourceAdapter` 接口。只需将默认导出从 `MockCloudAdapter` 替换为配套交付的 `HttpCloudResourceAdapter`（见 `docs/client-adapters/HttpCloudResourceAdapter.ts`），编辑器 UI、图层渲染器与设备桥接无需重构。
2. **用户工程与云端模板完全隔离**：下载云端模板时，客户端生成全新的本地 `template_id`（如 `user-copy-<cloudId>-<timestamp>`）并设置 `sourceOrigin: 'cloud'`、`cloudTemplateId`、`cloudVersion`。用户保存编辑后写入本地 `StudioLibraryStore`；云端后续更新或回滚仅触发更新徽标提示，绝不覆写用户工程。
3. **旧版工程向下兼容**：对于旧版 `schema_version: "1.0.0"` 或 `.mirabox` 导出包，加载器自动补全缺失的 `layouts`（D92/D69 四规格）和 `required_capabilities` 字段，既有主题 100% 正常渲染。
4. **离线优先缓存**：客户端将已校验通过的模板清单与素材摘要缓存在本地磁盘 / `localStorage`（`d92-cloud-pkg-cache-v2`），网络不可用或处于离线状态时自动降级读取本地缓存并继续使用内置模板。
5. **C# 宿主 `OnlineResourceSource.cs` 演进**：桌面端壁纸/视频直连模式可将 `MIRABOX_RESOURCE_CATALOG_URL` 指向本服务的 `/api/client/v1/catalog`（或新增 V2 分页适配），原有安全策略（HTTPS/Loopback 校验、大小上限、流式下载）完整保留。
