# CreativeDocument 2.0.0 初步实现
保留基础元数据、封面、preset 与 accent。新增 canvas、defaultLayoutId、layouts 和 compatibility。每个布局拥有独立图层数组，数组从底层到顶层。x、y、宽高按母版像素保存，旋转以中心为准。
布局最多 16 个，每个布局最多 256 个图层，画布最长边 16384 像素。素材列表使用 assetId 与 fileId 对应，图层引用 assetId。规范化后供现有事务生成 SHA-256 和历史快照。
1.0 工程在画布接入时获得固定主布局和确定性素材映射；现有快照不改写。已升级的项目恢复 1.0 历史时生成新的 2.0.0 快照。插件 manifest 和图层类型专属字段仍待补齐。
