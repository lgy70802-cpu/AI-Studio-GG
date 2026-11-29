import {
  CheckCircle2,
  CloudOff,
  Download,
  Edit3,
  Monitor,
  RefreshCw,
  Save,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { clientSimApi } from '../api/client';
import type {
  CategoryItem,
  CollectionItem,
  D92ThemePackageV2,
  DeviceCapabilitySpec,
  EntitlementTier,
  OperationSlotItem,
  ResourceSummary,
  TemplateLayerElement,
} from '../shared/types';

interface SavedUserTheme {
  localId: string;
  name: string;
  cloudTemplateId: string;
  cloudVersion: string;
  appliedDevice?: string;
  savedAt: number;
  project: D92ThemePackageV2;
}

const CACHE_KEY = 'd92-sandbox-pkg-cache-v1';
const USER_THEMES_KEY = 'd92-sandbox-user-themes-v1';

const BUILTIN_FALLBACK_THEME: D92ThemePackageV2 = {
  format: 'D92Studio.ThemePackage',
  schema_version: '2.0.0',
  template_id: 'builtin-studio-default',
  name: '内置极简时钟（离线兜底）',
  description: '客户端内置基础时钟主题，无网络时仍可正常使用与编辑。',
  version: '1.0.0',
  min_client_version: '2.0.0',
  required_capabilities: [],
  author: 'D92 Built-in',
  entitlement: 'free',
  supported_devices: ['D92', 'D69'],
  supported_resolutions: ['1920x462', '462x1920', '1280x480', '480x1280'],
  preview_variants: {},
  bg: { kind: 'gradient', g1: '#0F172A', g2: '#1E293B', angle: 135, dim: 0, blur: 0, fit: 'cover' },
  master: [
    { id: 'builtin-clock', kind: 'clock', x: 10, y: 26, sz: 18, color: '#F8FAFC', alpha: 1, weight: 700, font: 'tech', fmt: '24h' },
    { id: 'builtin-text', kind: 'text', x: 10, y: 68, sz: 5, color: '#94A3B8', alpha: 1, weight: 500, font: 'hei', text: '离线内置主题 · 可直接编辑保存' },
  ],
  layouts: [
    { deviceModel: 'D92', orientation: 'landscape', size: [1920, 462], label: 'D92 横屏', follow: false },
    { deviceModel: 'D92', orientation: 'portrait', size: [462, 1920], label: 'D92 竖屏', follow: true },
    { deviceModel: 'D69', orientation: 'landscape', size: [1280, 480], label: 'D69 横屏', follow: true },
    { deviceModel: 'D69', orientation: 'portrait', size: [480, 1280], label: 'D69 竖屏', follow: true },
  ],
  locks: {},
  names: {},
  dependencies: [],
  integrity: { algorithm: 'sha256', manifest_sha256: 'builtin', total_bytes: 0 },
};

export const ClientSandboxView: React.FC = () => {
  const [deviceModel, setDeviceModel] = useState<'D92' | 'D69' | 'all'>('D92');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait' | 'all'>('landscape');
  const [clientVersion, setClientVersion] = useState('2.3.0');
  const [userTier, setUserTier] = useState<EntitlementTier>('pro');
  const [offlineMode, setOfflineMode] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [sort, setSort] = useState<'popular' | 'newest' | 'featured'>('newest');
  const [page, setPage] = useState(1);

  const [catalog, setCatalog] = useState<ResourceSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [slots, setSlots] = useState<OperationSlotItem[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [deviceSpecs, setDeviceSpecs] = useState<DeviceCapabilitySpec[]>([]);

  const [cacheMap, setCacheMap] = useState<Record<string, { version: string; checksum: string; project: D92ThemePackageV2 }>>(() => {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [myThemes, setMyThemes] = useState<SavedUserTheme[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(USER_THEMES_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const [editingProject, setEditingProject] = useState<D92ThemePackageV2 | null>(null);
  const [editingMeta, setEditingMeta] = useState<{ cloudTemplateId: string; cloudVersion: string } | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [previewSpec, setPreviewSpec] = useState<'1920x462' | '462x1920' | '1280x480' | '480x1280'>('1920x462');

  const [updateAlerts, setUpdateAlerts] = useState<Array<{ cloudTemplateId: string; name: string; currentVersion: string; latestVersion: string; changelog: string }>>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const syncCatalog = useCallback(async () => {
    if (offlineMode) {
      const cachedItems: ResourceSummary[] = Object.entries(cacheMap).map(([id, c]) => ({
        id,
        slug: id,
        kind: 'template',
        name: `${c.project.name}（本地缓存）`,
        description: c.project.description,
        categoryId: null,
        subCategoryId: null,
        tags: ['离线缓存'],
        author: c.project.author,
        entitlement: c.project.entitlement,
        status: 'published',
        featured: false,
        supportedDevices: c.project.supported_devices,
        supportedResolutions: c.project.supported_resolutions,
        orientations: ['landscape', 'portrait'],
        publishedVersionId: id,
        publishedVersion: c.version,
        latestVersion: c.version,
        minClientVersion: c.project.min_client_version,
        requiredCapabilities: c.project.required_capabilities,
        downloads: 0,
        rating: 5,
        accentHex: '#2563EB',
        thumbUrl: null,
        previewUrl: null,
        width: 1920,
        height: 462,
        sizeBytes: c.project.integrity.total_bytes,
        checksum: c.checksum,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }));
      setCatalog(cachedItems);
      setTotal(cachedItems.length);
      setTotalPages(1);
      return;
    }

    try {
      const [catRes, colRes, taxRes, capRes] = await Promise.all([
        clientSimApi.catalog({
          deviceModel,
          orientation,
          categoryId,
          search,
          sort,
          page,
          limit: 12,
        }),
        clientSimApi.collections(deviceModel === 'all' ? undefined : deviceModel),
        clientSimApi.categories(),
        clientSimApi.capabilities(),
      ]);
      setCatalog(catRes.items);
      setTotal(catRes.total);
      setTotalPages(catRes.totalPages);
      setCollections(colRes.collections);
      setSlots(colRes.slots);
      setCategories(taxRes.categories);
      setDeviceSpecs(capRes.devices);
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : '同步客户端目录失败' });
    }
  }, [offlineMode, cacheMap, deviceModel, orientation, categoryId, search, sort, page]);

  useEffect(() => {
    void syncCatalog();
  }, [syncCatalog]);

  const handleDownloadAndOpen = async (item: ResourceSummary) => {
    setStatusMsg(null);
    if (offlineMode) {
      const cached = cacheMap[item.id];
      if (!cached) {
        setStatusMsg({ type: 'err', text: `离线拦截：${item.name} 尚未缓存到本地，无法下载。` });
        return;
      }
      setEditingProject(structuredClone(cached.project));
      setEditingMeta({ cloudTemplateId: item.id, cloudVersion: cached.version });
      setSelectedLayerId(cached.project.master[0]?.id || null);
      setStatusMsg({ type: 'ok', text: `已从本地离线缓存加载模板「${item.name} v${cached.version}」。` });
      return;
    }

    try {
      const res = await clientSimApi.download(item.id, {
        clientId: 'win-sandbox-d92-01',
        deviceModel: deviceModel === 'all' ? 'D92' : deviceModel,
        clientVersion,
        userTier,
        supportedCapabilities: ['music-info', 'pomodoro', 'system-monitor', 'quick-notes', 'lyrics-sync', 'photo-album'],
      });

      const project: D92ThemePackageV2 = res.manifest
        ? structuredClone(res.manifest)
        : {
            ...BUILTIN_FALLBACK_THEME,
            template_id: `tpl-${item.id}`,
            name: item.name,
            description: item.description,
            version: res.version,
            bg: item.previewUrl
              ? { kind: 'image', url: item.previewUrl, dim: 10, blur: 0, fit: 'cover' }
              : BUILTIN_FALLBACK_THEME.bg,
          };

      const nextCache = {
        ...cacheMap,
        [item.id]: { version: res.version, checksum: res.checksum, project },
      };
      setCacheMap(nextCache);
      localStorage.setItem(CACHE_KEY, JSON.stringify(nextCache));

      setEditingProject(structuredClone(project));
      setEditingMeta({ cloudTemplateId: item.id, cloudVersion: res.version });
      setSelectedLayerId(project.master[0]?.id || null);
      setStatusMsg({
        type: 'ok',
        text: `已通过校验下载「${item.name} v${res.version}」(SHA-256: ${res.checksum.slice(0, 12)}…) 并进入可编辑画布。`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : '下载校验被拦截' });
    }
  };

  const updateSelectedLayer = (patch: Partial<TemplateLayerElement>) => {
    if (!editingProject || !selectedLayerId) return;
    setEditingProject({
      ...editingProject,
      master: editingProject.master.map((el) => (el.id === selectedLayerId ? { ...el, ...patch } : el)),
    });
  };

  const handleSaveAsUserTheme = () => {
    if (!editingProject) return;
    const saved: SavedUserTheme = {
      localId: `user-copy-${Date.now().toString(36)}`,
      name: `${editingProject.name} (我的版本)`,
      cloudTemplateId: editingMeta?.cloudTemplateId || editingProject.template_id,
      cloudVersion: editingMeta?.cloudVersion || editingProject.version,
      savedAt: Date.now(),
      project: structuredClone(editingProject),
    };
    const next = [saved, ...myThemes];
    setMyThemes(next);
    localStorage.setItem(USER_THEMES_KEY, JSON.stringify(next));
    setStatusMsg({
      type: 'ok',
      text: `已保存为独立个人主题「${saved.name}」（云端后续更新或回滚均不会覆盖此作品）。`,
    });
  };

  const handleApplyToDevice = (localId: string, targetDevice: 'D92' | 'D69') => {
    const next = myThemes.map((t) => (t.localId === localId ? { ...t, appliedDevice: targetDevice } : t));
    setMyThemes(next);
    localStorage.setItem(USER_THEMES_KEY, JSON.stringify(next));
    setStatusMsg({ type: 'ok', text: `已将用户主题应用至设备 ${targetDevice}。` });
  };

  const handleCheckUpdates = async () => {
    if (offlineMode) {
      setStatusMsg({ type: 'err', text: '离线模式下无法检测云端更新，请先恢复联网。' });
      return;
    }
    const refs = myThemes.map((t) => ({ cloudTemplateId: t.cloudTemplateId, cloudVersion: t.cloudVersion }));
    const res = await clientSimApi.checkUpdates(refs);
    setUpdateAlerts(res.updates);
    setStatusMsg({
      type: 'ok',
      text: res.updates.length > 0
        ? `检测到 ${res.updates.length} 个云端模板有版本变更，您的本地独立作品完好无损。`
        : '所有已保存模板均为最新或本地独立版本。',
    });
  };

  const selectedLayer = editingProject?.master.find((el) => el.id === selectedLayerId) || null;
  const [canvasW, canvasH] = previewSpec.split('x').map(Number);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Windows 客户端适配与编辑器联调台</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            模拟 D92 Studio 桌面端通过 /api/client/v1/* 同步在线目录、校验下载、进入主题编辑器并验证版本更新隔离
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOfflineMode((o) => !o)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 whitespace-nowrap ${
              offlineMode
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {offlineMode ? <CloudOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5 text-emerald-600" />}
            {offlineMode ? '离线模式（仅缓存/内置）' : '在线直连服务端'}
          </button>
          <button
            type="button"
            onClick={syncCatalog}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 同步客户端目录
          </button>
        </div>
      </div>

      {/* Simulated Windows Client Parameters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">当前设备筛选</label>
          <select value={deviceModel} onChange={(e) => { setDeviceModel(e.target.value as any); setPage(1); }} className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
            <option value="D92">D92 (1920×462)</option>
            <option value="D69">D69 (1280×480)</option>
            <option value="all">双设备全部</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">屏幕方向</label>
          <select value={orientation} onChange={(e) => { setOrientation(e.target.value as any); setPage(1); }} className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
            <option value="landscape">横屏</option>
            <option value="portrait">竖屏</option>
            <option value="all">全部方向</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">客户端版本</label>
          <select value={clientVersion} onChange={(e) => setClientVersion(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white font-mono">
            <option value="2.3.0">v2.3.0（标准新版）</option>
            <option value="1.9.0">v1.9.0（旧版拦截测试）</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">账号权益等级</label>
          <select value={userTier} onChange={(e) => setUserTier(e.target.value as EntitlementTier)} className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white font-mono">
            <option value="free">FREE</option>
            <option value="pro">PRO</option>
            <option value="vip">VIP</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">分类过滤</label>
          <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
            <option value="all">全部分类</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">关键词搜索</label>
          <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="搜索云端资源..." className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg" />
        </div>
      </div>

      {/* Synced Slots & Capability Info */}
      {!offlineMode && slots.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-900">服务端下发推荐位：</span>
            {slots.map((s) => (
              <span key={s.id} className="text-slate-600">
                {s.title} <span className="text-slate-400 font-mono">({s.deviceFilter})</span>
              </span>
            ))}
          </div>
          <div className="text-slate-500 font-mono tabular-nums">
            合集 {collections.length} · 设备能力规格 {deviceSpecs.length}
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs border flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Synced Online Catalog */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">客户端同步目录 ({total})</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as any)} className="text-xs border border-slate-200 rounded px-2 py-1 bg-white">
              <option value="newest">最新上架</option>
              <option value="popular">热门下载</option>
              <option value="featured">精选推荐</option>
            </select>
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {catalog.map((item) => {
              const cached = cacheMap[item.id];
              return (
                <div key={item.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{item.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {item.kind} · v{item.publishedVersion || item.latestVersion} · {item.entitlement.toUpperCase()} · {item.supportedDevices.join('/')}
                    </div>
                    {cached && (
                      <div className="text-[11px] text-emerald-700 font-mono mt-0.5">已缓存 v{cached.version}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadAndOpen(item)}
                    className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    <Download className="w-3 h-3" /> {cached ? '打开编辑' : '下载并编辑'}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
            <span>第 {page}/{totalPages} 页</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2 py-1 border border-slate-200 rounded disabled:opacity-40">上一页</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-2 py-1 border border-slate-200 rounded disabled:opacity-40">下一页</button>
            </div>
          </div>
        </div>

        {/* Right: Interactive Theme Editor & Independent Local Library */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  主题编辑器联调画布 {editingProject ? `· ${editingProject.name}` : ''}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={previewSpec}
                  onChange={(e) => setPreviewSpec(e.target.value as any)}
                  className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                >
                  <option value="1920x462">D92 横屏 1920×462</option>
                  <option value="462x1920">D92 竖屏 462×1920</option>
                  <option value="1280x480">D69 横屏 1280×480</option>
                  <option value="480x1280">D69 竖屏 480×1280</option>
                </select>
                {!editingProject && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProject(structuredClone(BUILTIN_FALLBACK_THEME));
                      setEditingMeta(null);
                      setSelectedLayerId(BUILTIN_FALLBACK_THEME.master[0].id);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    载入离线内置模板
                  </button>
                )}
              </div>
            </div>

            {!editingProject ? (
              <div className="py-14 text-center text-xs text-slate-400">
                点击左侧任意资源「下载并编辑」，或点击「载入离线内置模板」即可测试图层编辑与独立保存。
              </div>
            ) : (
              <div className="space-y-4">
                {/* Scaled Canvas Preview */}
                <div className="bg-slate-100 border border-slate-200 rounded-lg p-4 flex items-center justify-center overflow-hidden">
                  <div
                    className="relative overflow-hidden rounded-lg shadow-inner border border-slate-800/40"
                    style={{
                      width: canvasW > canvasH ? '100%' : '150px',
                      maxWidth: canvasW > canvasH ? '560px' : '150px',
                      aspectRatio: `${canvasW} / ${canvasH}`,
                      background: editingProject.bg.kind === 'image' && editingProject.bg.url
                        ? `url(${editingProject.bg.url}) center/cover no-repeat`
                        : `linear-gradient(${editingProject.bg.angle || 135}deg, ${editingProject.bg.g1 || '#0F172A'}, ${editingProject.bg.g2 || '#1E293B'})`,
                    }}
                  >
                    {editingProject.master.map((el) => {
                      const isSel = el.id === selectedLayerId;
                      return (
                        <button
                          key={el.id}
                          type="button"
                          onClick={() => setSelectedLayerId(el.id)}
                          style={{
                            left: `${el.x}%`,
                            top: `${el.y}%`,
                            color: el.color || '#FFFFFF',
                            opacity: el.alpha ?? 1,
                          }}
                          className={`absolute text-left px-1 rounded transition-shadow ${
                            isSel ? 'ring-2 ring-blue-400 bg-white/10' : 'hover:ring-1 hover:ring-white/40'
                          }`}
                        >
                          {el.kind === 'clock' && <span className="font-mono font-bold text-lg sm:text-2xl">10:42</span>}
                          {el.kind === 'date' && <span className="text-[11px] font-medium">2026-11-26 星期四</span>}
                          {el.kind === 'text' && <span className="text-xs sm:text-sm font-semibold">{el.text || '文本图层'}</span>}
                          {el.kind === 'shape' && (
                            <span
                              className="block rounded"
                              style={{ width: '72px', height: '14px', backgroundColor: el.color || '#2563EB', opacity: 0.6 }}
                            />
                          )}
                          {el.kind === 'plugin' && (
                            <span className="text-[10px] font-mono bg-black/45 px-1.5 py-0.5 rounded border border-white/20">
                              [{el.capabilityKey}]
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Layer Inspector */}
                {selectedLayer && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="block text-[11px] text-slate-500 mb-1">选中图层 ({selectedLayer.kind})</span>
                      <select
                        value={selectedLayer.id}
                        onChange={(e) => setSelectedLayerId(e.target.value)}
                        className="w-full px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                      >
                        {editingProject.master.map((m) => (
                          <option key={m.id} value={m.id}>{m.id} ({m.kind})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500 mb-1">水平 X (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        value={selectedLayer.x}
                        onChange={(e) => updateSelectedLayer({ x: Number(e.target.value) })}
                        className="w-full px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500 mb-1">垂直 Y (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        value={selectedLayer.y}
                        onChange={(e) => updateSelectedLayer({ y: Number(e.target.value) })}
                        className="w-full px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500 mb-1">颜色</span>
                      <input
                        type="color"
                        value={selectedLayer.color || '#FFFFFF'}
                        onChange={(e) => updateSelectedLayer({ color: e.target.value })}
                        className="w-full h-7 border border-slate-200 rounded bg-white"
                      />
                    </div>
                    {selectedLayer.kind === 'text' && (
                      <div className="col-span-2 sm:col-span-4">
                        <span className="block text-[11px] text-slate-500 mb-1">文本内容（编辑后保存为个人作品）</span>
                        <input
                          type="text"
                          value={selectedLayer.text || ''}
                          onChange={(e) => updateSelectedLayer({ text: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 font-mono">
                    {editingMeta ? `派生自云端: ${editingMeta.cloudTemplateId} v${editingMeta.cloudVersion}` : '内置模板副本'}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveAsUserTheme}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" /> 保存为我的独立主题
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* User's Independent Themes Library */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">我的本地主题作品 ({myThemes.length})</h3>
              <button
                type="button"
                onClick={handleCheckUpdates}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                检测云端模板更新（不覆盖作品）
              </button>
            </div>

            {updateAlerts.length > 0 && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-1 text-xs text-blue-800">
                {updateAlerts.map((u) => (
                  <div key={u.cloudTemplateId}>
                    <strong>{u.name}</strong>：本地基线 v{u.currentVersion} → 服务端当前 v{u.latestVersion} · {u.changelog}
                  </div>
                ))}
              </div>
            )}

            {myThemes.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                尚未保存个人主题。下载并编辑云端模板后点击「保存为我的独立主题」即可在此管理并应用到设备。
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {myThemes.map((t) => (
                  <div key={t.localId} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{t.name}</div>
                      <div className="text-slate-500 font-mono mt-0.5">
                        独立ID: {t.localId} · 溯源 {t.cloudTemplateId} v{t.cloudVersion}
                        {t.appliedDevice && ` · 已应用至 ${t.appliedDevice}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProject(structuredClone(t.project));
                          setEditingMeta({ cloudTemplateId: t.cloudTemplateId, cloudVersion: t.cloudVersion });
                          setSelectedLayerId(t.project.master[0]?.id || null);
                        }}
                        className="px-2.5 py-1 border border-slate-200 rounded text-slate-700 hover:bg-slate-50"
                      >
                        继续编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyToDevice(t.localId, 'D92')}
                        className="px-2.5 py-1 bg-slate-900 text-white rounded hover:bg-slate-800 flex items-center gap-1"
                      >
                        <Monitor className="w-3 h-3" /> 应用 D92
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyToDevice(t.localId, 'D69')}
                        className="px-2.5 py-1 bg-slate-700 text-white rounded hover:bg-slate-600"
                      >
                        应用 D69
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
