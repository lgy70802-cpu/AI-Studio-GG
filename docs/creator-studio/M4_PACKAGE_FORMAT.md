# M4 基础样包
超级管理员使用 GET /api/admin/projects/:id/versions/:revision/package?layout=main&device=<device_specs.id> 预检。追加 download=1 获取样包及 X-Package-SHA256。输入来自指定不可变快照，核对原始 JSON 的 SHA-256。
初版支持目标尺寸一致的主题布局、纯色或渐变背景和矩形形状。其他可见图层、外部依赖和附加能力阻断。theme.json 使用当前模板包验收器；manifest.json 记录项目、revision、原始 SHA-256、设备及 theme.json 的大小和 SHA-256。
样包可重复构建，供验证坐标及格式。正式发布版本登记、封面打包、时钟、壁纸和包含依赖的包仍待实现。
