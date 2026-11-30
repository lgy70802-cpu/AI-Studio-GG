import { ResourceImage } from '../components/ResourceImage';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { adminApi, formatBytes, formatDateTime } from '../api/client';
import type { CategoryItem, EntitlementTier, ResourceDetail, ResourceSummary } from '../shared/types';

interface ResourcesViewProps {
  mode: 'all' | 'template';
}

const STATUS_LABEL: Record<string, string> = {
  published: '已发布',
  pending_review: '待审核',
  draft: '草稿',
  unpublished: '已下架',
  archived: '已归档',
};

const KIND_LABEL: Record<string, string> = {
  template: '主题模板',
  image: '图片壁纸',
  video: '动态视频',
  gif: 'GIF 动图',
  vector: '矢量素材',
  font: '字体包',
  widget_preset: '组件预设',
  plugin_capability: '插件能力',
};

export const ResourcesView: React.FC<ResourcesViewProps> = ({ mode }) => {
  const [viewMode, setViewMode] = useState<'card' | 'list'>('card');
  const [items, setItems] = useState<ResourceSummary[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<string>(mode === 'template' ? 'template' : 'all');
  const [status, setStatus] = useState<string>('all');
  const [deviceModel, setDeviceModel] = useState<string>('all');
  const [orientation, setOrientation] = useState<string>('all');
  const [sort, setSort] = useState<string>('updated');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchCategory, setBatchCategory] = useState('');
  const [batchTags, setBatchTags] = useState('');
  const [batchEntitlement, setBatchEntitlement] = useState<EntitlementTier>('free');
  const [notice, setNotice] = useState<string | null>(null);

  const [detail, setDetail] = useState<ResourceDetail | null>(null);
  const [newWallpaperFile, setNewWallpaperFile] = useState<File>();
  const [newWallpaperVersion, setNewWallpaperVersion] = useState('');
  const [newVerNote, setNewVerNote] = useState('');
  const [newVerMinClient, setNewVerMinClient] = useState('2.0.0');
  const [showCreateTpl, setShowCreateTpl] = useState(false);

  // Create template form state
  const [tplName, setTplName] = useState('极光时钟 V2（热发布示例）');
  const [tplDesc, setTplDesc] = useState('支持 D92 1920×462 与 D69 1280×480 多规格自适应编辑');
  const [tplEntitlement, setTplEntitlement] = useState<EntitlementTier>('free');
  const [tplClockColor, setTplClockColor] = useState('#F8FAFC');
  const [tplBg1, setTplBg1] = useState('#0F172A');
  const [tplBg2, setTplBg2] = useState('#1D4ED8');
  const [tplPublishNow, setTplPublishNow] = useState(true);

  useEffect(() => {
    setKind(mode === 'template' ? 'template' : 'all');
    setPage(1);
    setSelectedIds(new Set());
  }, [mode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, catRes] = await Promise.all([
        adminApi.resources({
          kind: mode === 'template' ? 'template' : kind,
          status,
          deviceModel,
          orientation,
          search,
          sort,
          page,
          limit: 24,
        }),
        adminApi.categories(),
      ]);
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setCategories(catRes.categories);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '加载资源失败');
    } finally {
      setLoading(false);
    }
  }, [mode, kind, status, deviceModel, orientation, search, sort, page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const runBatch = async (
    action: 'set_category' | 'add_tags' | 'set_entitlement' | 'publish' | 'unpublish' | 'submit_review'
  ) => {
    if (selectedIds.size === 0) return;
    try {
      const res = await adminApi.batchResources({
        resourceIds: Array.from(selectedIds),
        action,
        categoryId: batchCategory || undefined,
        tags: batchTags ? batchTags.split(',').map((t) => t.trim()).filter(Boolean) : undefined,
        entitlement: batchEntitlement,
      });
      setNotice(`批量操作已完成，影响 ${res.affected} 个资源。`);
      setSelectedIds(new Set());
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '批量操作失败');
    }
  };

  const openDetail = async (id: string) => {
    try {
      const d = await adminApi.resourceDetail(id);
      setDetail(d);
      setNewWallpaperFile(undefined);
      setNewWallpaperVersion('');
      setNewVerMinClient(d.minClientVersion || '2.0.0');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '读取资源详情失败');
    }
  };

  const handleCreateNewVersion = async (publishImmediately: boolean) => {
    if (!detail) return;
    try {
      const updated = await adminApi.createVersion(detail.id, {
        version: newWallpaperVersion.trim() || undefined,
        changelog: newVerNote || undefined,
        minClientVersion: newVerMinClient,
        publishImmediately,
      }, newWallpaperFile);
      setNewWallpaperFile(undefined);
      setNewWallpaperVersion('');
      setDetail(updated);
      setNewVerNote('');
      setNotice(publishImmediately ? '新版本已创建并发布上线。' : '新草稿版本已保存。');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '创建版本失败');
    }
  };

  const handlePublishVersion = async (vid: string) => {
    if (!detail) return;
    const updated = await adminApi.publishVersion(detail.id, vid);
    setDetail(updated);
    setNotice('版本已审核发布，并冻结为不可变快照。');
    await loadData();
  };

  const handleUnpublish = async () => {
    if (!detail) return;
    const updated = await adminApi.unpublish(detail.id);
    setDetail(updated);
    setNotice('资源已下架，已下载的客户端本地作品不受影响。');
    await loadData();
  };

  const handleRollback = async (targetVersionId: string) => {
    if (!detail) return;
    const updated = await adminApi.rollback(detail.id, targetVersionId);
    setDetail(updated);
    setNotice('已回滚至所选不可变历史版本，并记录操作审计日志。');
    await loadData();
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createTemplate({
        categoryId: 'cat-clock',
        tags: ['D92', 'D69', '热发布'],
        publishImmediately: tplPublishNow,
        manifest: {
          format: 'D92Studio.ThemePackage',
          schema_version: '2.0.0',
          name: tplName,
          description: tplDesc,
          version: '1.0.0',
          min_client_version: '2.0.0',
          required_capabilities: [],
          entitlement: tplEntitlement,
          supported_devices: ['D92', 'D69'],
          supported_resolutions: ['1920x462', '462x1920', '1280x480', '480x1280'],
          bg: { kind: 'gradient', g1: tplBg1, g2: tplBg2, angle: 135, dim: 10, blur: 0, fit: 'cover' },
          master: [
            { id: 'el-clock', kind: 'clock', x: 8, y: 24, sz: 18, color: tplClockColor, alpha: 1, weight: 700, font: 'tech', fmt: '24h' },
            { id: 'el-date', kind: 'date', x: 8, y: 66, sz: 5, color: '#CBD5E1', alpha: 0.9, weight: 500, font: 'hei', fmt: 'ymd-w' },
            { id: 'el-title', kind: 'text', x: 56, y: 32, sz: 6, color: '#FFFFFF', alpha: 0.95, weight: 600, font: 'hei', text: tplName },
          ],
          layouts: [
            { deviceModel: 'D92', orientation: 'landscape', size: [1920, 462], label: 'D92 横屏', follow: false },
            { deviceModel: 'D92', orientation: 'portrait', size: [462, 1920], label: 'D92 竖屏', follow: true },
            { deviceModel: 'D69', orientation: 'landscape', size: [1280, 480], label: 'D69 横屏', follow: true },
            { deviceModel: 'D69', orientation: 'portrait', size: [480, 1280], label: 'D69 竖屏', follow: true },
          ],
        },
      });
      setShowCreateTpl(false);
      setNotice('可编辑主题模板已生成并入库。');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '创建模板失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {mode === 'template' ? '可编辑主题模板管理' : '全部在线资源管理'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
            共 {total} 项资源 · 支持卡片/列表视图、多维筛选、批量编辑与不可变版本回滚
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md flex items-center gap-1 whitespace-nowrap ${
                viewMode === 'card' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> 卡片
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md flex items-center gap-1 whitespace-nowrap ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" /> 列表
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateTpl(true)}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> 新建主题模板
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-xs text-blue-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-blue-600 hover:text-blue-800">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="搜索名称、Slug 或标签..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>

        {mode === 'all' && (
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">全部类型</option>
            <option value="template">主题模板</option>
            <option value="image">图片壁纸</option>
            <option value="video">动态视频</option>
            <option value="gif">GIF 动图</option>
            <option value="vector">矢量素材</option>
            <option value="font">字体包</option>
          </select>
        )}

        <select
          value={deviceModel}
          onChange={(e) => {
            setDeviceModel(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">全部设备</option>
          <option value="D92">D92 (1920×462)</option>
          <option value="D69">D69 (1280×480)</option>
        </select>

        <select
          value={orientation}
          onChange={(e) => {
            setOrientation(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">横竖屏不限</option>
          <option value="landscape">横屏</option>
          <option value="portrait">竖屏</option>
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">全部状态</option>
          <option value="published">已发布</option>
          <option value="pending_review">待审核</option>
          <option value="draft">草稿</option>
          <option value="unpublished">已下架</option>
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="updated">按最近更新</option>
          <option value="popular">按下载热门</option>
          <option value="newest">按创建时间</option>
          <option value="name">按名称排序</option>
        </select>
      </div>

      {/* Batch Action Bar */}
      {selectedIds.size > 0 && (
        <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium tabular-nums">已选中 {selectedIds.size} 项资源</div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={batchCategory}
              onChange={(e) => setBatchCategory(e.target.value)}
              className="px-2.5 py-1 text-xs bg-slate-800 border border-slate-700 rounded text-white"
            >
              <option value="">选择分类...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => runBatch('set_category')}
              disabled={!batchCategory}
              className="px-2.5 py-1 text-xs bg-slate-700 hover:bg-slate-600 disabled:opacity-40 rounded whitespace-nowrap"
            >
              应用分类
            </button>

            <input
              type="text"
              value={batchTags}
              onChange={(e) => setBatchTags(e.target.value)}
              placeholder="批量标签 (逗号分隔)"
              className="px-2.5 py-1 text-xs bg-slate-800 border border-slate-700 rounded text-white w-36"
            />
            <button
              type="button"
              onClick={() => runBatch('add_tags')}
              disabled={!batchTags.trim()}
              className="px-2.5 py-1 text-xs bg-slate-700 hover:bg-slate-600 disabled:opacity-40 rounded whitespace-nowrap"
            >
              追加标签
            </button>

            <select
              value={batchEntitlement}
              onChange={(e) => setBatchEntitlement(e.target.value as EntitlementTier)}
              className="px-2.5 py-1 text-xs bg-slate-800 border border-slate-700 rounded text-white"
            >
              <option value="free">免费 Free</option>
              <option value="pro">专业 Pro</option>
              <option value="vip">尊享 VIP</option>
            </select>
            <button
              type="button"
              onClick={() => runBatch('set_entitlement')}
              className="px-2.5 py-1 text-xs bg-slate-700 hover:bg-slate-600 rounded whitespace-nowrap"
            >
              设权益
            </button>

            <button
              type="button"
              onClick={() => runBatch('publish')}
              className="px-3 py-1 text-xs font-medium bg-blue-600 hover:bg-blue-500 rounded whitespace-nowrap"
            >
              批量发布
            </button>
            <button
              type="button"
              onClick={() => runBatch('unpublish')}
              className="px-3 py-1 text-xs font-medium bg-red-600 hover:bg-red-500 rounded whitespace-nowrap"
            >
              批量下架
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          正在加载资源目录...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-sm font-medium text-slate-900">暂无匹配的资源</div>
          <p className="text-xs text-slate-500 mt-1">尝试调整筛选条件或新建主题模板。</p>
        </div>
      ) : viewMode === 'card' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => {
            const checked = selectedIds.has(item.id);
            return (
              <div
                key={item.id}
                className={`bg-white border rounded-xl overflow-hidden transition-colors ${
                  checked ? 'border-blue-600 ring-1 ring-blue-600/20' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="relative aspect-[16/7] bg-slate-900 overflow-hidden">
                  {item.thumbUrl ? (
                    <ResourceImage
                      src={item.thumbUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                      无预览图
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.id)}
                    aria-label={`选择 ${item.name}`}
                    className="absolute top-2.5 left-2.5 w-7 h-7 rounded bg-white/90 border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-white"
                  >
                    {checked ? <CheckSquare className="w-4 h-4 text-blue-600" /> : <Square className="w-4 h-4" />}
                  </button>
                </div>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openDetail(item.id)}
                      className="text-left text-sm font-semibold text-slate-900 hover:text-blue-600 line-clamp-1"
                    >
                      {item.name}
                    </button>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        item.status === 'published'
                          ? 'text-emerald-700'
                          : item.status === 'pending_review'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {STATUS_LABEL[item.status] || item.status}
                    </span>
                  </div>

                  {/* Zero-pill unboxed metadata line */}
                  <div className="mt-1.5 text-xs text-slate-500 flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                    <span>{KIND_LABEL[item.kind] || item.kind}</span>
                    <span aria-hidden="true">·</span>
                    <span>v{item.publishedVersion || item.latestVersion}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.supportedDevices.join('/')}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.entitlement.toUpperCase()}</span>
                  </div>

                  <p className="mt-2 text-xs text-slate-600 line-clamp-2 min-h-[2rem]">{item.description}</p>

                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      下载 {item.downloads} · {formatBytes(item.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openDetail(item.id)}
                      className="text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap"
                    >
                      版本与详情
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 w-10">
                    <button type="button" onClick={toggleSelectAll} className="text-slate-600">
                      {selectedIds.size === items.length && items.length > 0 ? (
                        <CheckSquare className="w-4 h-4 text-blue-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 font-medium">资源名称</th>
                  <th className="py-2.5 px-3 font-medium">类型 / 分类</th>
                  <th className="py-2.5 px-3 font-medium">适配设备与规格</th>
                  <th className="py-2.5 px-3 font-medium">线上版本</th>
                  <th className="py-2.5 px-3 font-medium">状态</th>
                  <th className="py-2.5 px-3 font-medium text-right">下载量</th>
                  <th className="py-2.5 px-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const checked = selectedIds.has(item.id);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <button type="button" onClick={() => toggleSelect(item.id)} className="text-slate-600">
                          {checked ? <CheckSquare className="w-4 h-4 text-blue-600" /> : <Square className="w-4 h-4" />}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-slate-400 font-mono">{item.id}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {KIND_LABEL[item.kind] || item.kind} · {item.categoryName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 font-mono tabular-nums">
                        {item.supportedDevices.join(', ')} · {item.width && item.height ? `${item.width}×${item.height}` : item.orientations.join('/')}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                        v{item.publishedVersion || item.latestVersion} · {item.entitlement.toUpperCase()}
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        <span className={item.status === 'published' ? 'text-emerald-700' : item.status === 'pending_review' ? 'text-amber-700' : 'text-slate-500'}>
                          {STATUS_LABEL[item.status] || item.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{item.downloads}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => openDetail(item.id)}
                          className="text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap"
                        >
                          详情 / 回滚
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <div className="font-mono tabular-nums">
          第 {page} / {totalPages} 页 · 共 {total} 条
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> 上一页
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1"
          >
            下一页 <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Resource Detail & Version Rollback Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-slate-200 p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{detail.name}</h2>
                <div className="text-xs text-slate-500 font-mono mt-1">
                  ID: {detail.id} · {KIND_LABEL[detail.kind]} · {STATUS_LABEL[detail.status]}
                </div>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-1.5 text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>

            {detail.thumbUrl && (
              <div className="rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                <ResourceImage src={detail.thumbUrl} alt={detail.name} referrerPolicy="no-referrer" className="w-full max-h-56 object-contain" />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div><span className="text-slate-400">线上生效版本：</span><span className="font-mono font-semibold text-slate-900">{detail.publishedVersion || '未发布'}</span></div>
              <div><span className="text-slate-400">最低客户端要求：</span><span className="font-mono text-slate-900">v{detail.minClientVersion}</span></div>
              <div><span className="text-slate-400">适配设备：</span><span className="font-mono text-slate-900">{detail.supportedDevices.join(', ')}</span></div>
              <div><span className="text-slate-400">分辨率规格：</span><span className="font-mono text-slate-900">{detail.supportedResolutions.join(', ')}</span></div>
              <div className="col-span-2"><span className="text-slate-400">SHA-256 校验：</span><span className="font-mono text-slate-700 break-all">{detail.checksum}</span></div>
              {detail.requiredCapabilities.length > 0 && (
                <div className="col-span-2"><span className="text-slate-400">声明插件能力：</span><span className="font-mono text-amber-700">{detail.requiredCapabilities.join(', ')}</span></div>
              )}
            </div>

            {/* Publish new version or unpublish */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">发布新版 / 下架控制</h3>
                {detail.status === 'published' && (
                  <button
                    type="button"
                    onClick={handleUnpublish}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap"
                  >
                    下架资源
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(detail.kind === 'image' || detail.kind === 'video') && (
                  <>
                    <label className="block text-sm">版本号
                      <input value={newWallpaperVersion} onChange={event => setNewWallpaperVersion(event.target.value)}
                        placeholder="例如 1.0.1" className="ml-2 rounded border px-2 py-1" />
                    </label>
                    <label className="block text-sm">替换资源文件
                      <input key={detail.id + detail.latestVersion} type="file" accept={detail.kind === 'video' ? '.mp4,.m4v,.mov,.webm' : '.png,.jpg,.jpeg,.bmp,.gif'}
                        onChange={event => setNewWallpaperFile(event.target.files?.[0])} className="ml-2" />
                    </label>
                  </>
                )}
                <input
                  type="text"
                  value={newVerNote}
                  onChange={(e) => setNewVerNote(e.target.value)}
                  placeholder="新版本变更说明..."
                  className="sm:col-span-2 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={newVerMinClient}
                  onChange={(e) => setNewVerMinClient(e.target.value)}
                  placeholder="最低客户端如 2.0.0"
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCreateNewVersion(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  生成草稿新版本
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateNewVersion(true)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap"
                >
                  生成并立即发布新版
                </button>
              </div>
            </div>

            {/* Immutable Version Timeline & Rollback */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">版本历史与回滚（已发布版本不可变）</h3>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {detail.versions.map((ver) => {
                  const isCurrentLive = detail.publishedVersionId === ver.id && detail.status === 'published';
                  return (
                    <div key={ver.id} className="p-3.5 bg-white flex items-start justify-between gap-4 text-xs">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 font-mono">
                          <span className="font-semibold text-slate-900">v{ver.version}</span>
                          <span className={isCurrentLive ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                            {isCurrentLive ? '当前线上生效' : STATUS_LABEL[ver.status] || ver.status}
                          </span>
                          {ver.immutable && <span className="text-slate-400">· 不可变冻结</span>}
                        </div>
                        <div className="text-slate-600">{ver.changelog}</div>
                        <div className="text-slate-400 font-mono tabular-nums">
                          {formatDateTime(ver.createdAt)} · {ver.createdBy} · {formatBytes(ver.sizeBytes)}
                        </div>
                        {ver.layouts && ver.layouts.length > 0 && (
                          <div className="text-slate-500 font-mono">
                            布局规格：{ver.layouts.map((l) => `${l.deviceModel} ${l.width}×${l.height}`).join(' / ')}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 flex items-center gap-2">
                        {!isCurrentLive && !ver.immutable && (
                          <button
                            type="button"
                            onClick={() => handlePublishVersion(ver.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap"
                          >
                            审核发布
                          </button>
                        )}
                        {!isCurrentLive && ver.immutable && (
                          <button
                            type="button"
                            onClick={() => handleRollback(ver.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 flex items-center gap-1 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> 回滚至此版
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Editable Template Modal */}
      {showCreateTpl && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTemplate}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">新建 D92 / D69 多规格可编辑模板</h2>
              <button type="button" onClick={() => setShowCreateTpl(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">模板名称</label>
              <input
                type="text"
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">描述</label>
              <textarea
                rows={2}
                value={tplDesc}
                onChange={(e) => setTplDesc(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">权益等级</label>
                <select
                  value={tplEntitlement}
                  onChange={(e) => setTplEntitlement(e.target.value as EntitlementTier)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="free">免费 Free</option>
                  <option value="pro">专业 Pro</option>
                  <option value="vip">尊享 VIP</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">背景主色 1</label>
                <input type="color" value={tplBg1} onChange={(e) => setTplBg1(e.target.value)} className="w-full h-9 rounded border border-slate-200" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">时钟文字色</label>
                <input type="color" value={tplClockColor} onChange={(e) => setTplClockColor(e.target.value)} className="w-full h-9 rounded border border-slate-200" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">背景渐变色 2</label>
                <input type="color" value={tplBg2} onChange={(e) => setTplBg2(e.target.value)} className="w-full h-9 rounded border border-slate-200" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pt-5">
                <input type="checkbox" checked={tplPublishNow} onChange={(e) => setTplPublishNow(e.target.checked)} />
                创建后立即发布到客户端目录
              </label>
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateTpl(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                生成模板包
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
