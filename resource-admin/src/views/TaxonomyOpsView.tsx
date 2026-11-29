import { Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { adminApi } from '../api/client';
import type { CategoryItem, CollectionItem, OperationSlotItem, TagItem } from '../shared/types';

interface TaxonomyOpsViewProps {
  tab: 'taxonomy' | 'operations';
}

export const TaxonomyOpsView: React.FC<TaxonomyOpsViewProps> = ({ tab }) => {
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [slots, setSlots] = useState<OperationSlotItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const [newCatName, setNewCatName] = useState('');
  const [newCatKind, setNewCatKind] = useState('template');
  const [newTagName, setNewTagName] = useState('');
  const [newColTitle, setNewColTitle] = useState('');
  const [newColSub, setNewColSub] = useState('');

  const loadAll = async () => {
    const [catRes, tagRes, colRes] = await Promise.all([
      adminApi.categories(),
      adminApi.tags(),
      adminApi.collections(),
    ]);
    setCategories(catRes.categories);
    setTags(tagRes.tags);
    setCollections(colRes.collections);
    setSlots(colRes.slots);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  if (tab === 'taxonomy') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">分类与标签管理</h1>
          <p className="text-sm text-slate-500 mt-0.5">配置客户端资源分类树与标签字典，客户端实时同步</p>
        </div>

        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-xs text-emerald-800">{notice}</div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">资源分类树</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCatName.trim()) return;
                await adminApi.createCategory({ name: newCatName, kind: newCatKind });
                setNewCatName('');
                setNotice('分类已创建并同步客户端目录。');
                await loadAll();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="新增分类名称..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <select
                value={newCatKind}
                onChange={(e) => setNewCatKind(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="template">主题模板</option>
                <option value="image">图片壁纸</option>
                <option value="video">动态视频</option>
                <option value="vector">矢量素材</option>
                <option value="font">字体包</option>
              </select>
              <button type="submit" className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1 whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" /> 添加
              </button>
            </form>

            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 font-medium">分类名称</th>
                  <th className="py-2 px-3 font-medium">适用类型</th>
                  <th className="py-2 px-3 font-medium text-right">资源数</th>
                  <th className="py-2 px-3 font-medium text-right">状态 / 操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {c.parentId ? `└ ${c.name}` : c.name}
                      <span className="ml-2 font-mono text-slate-400">{c.slug}</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{c.kind}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{c.resourceCount ?? 0}</td>
                    <td className="py-2.5 px-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminApi.updateCategory(c.id, { enabled: !c.enabled });
                          await loadAll();
                        }}
                        className={`font-medium ${c.enabled ? 'text-emerald-700' : 'text-slate-400'}`}
                      >
                        {c.enabled ? '启用中' : '已禁用'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminApi.deleteCategory(c.id);
                          await loadAll();
                        }}
                        className="text-red-500 hover:text-red-700 inline-flex align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">标签字典</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newTagName.trim()) return;
                await adminApi.createTag(newTagName);
                setNewTagName('');
                await loadAll();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="新增标签..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <button type="submit" className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap">
                新增标签
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {tags.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-slate-900">{t.name}</span>
                    <span className="ml-2 font-mono text-slate-400">#{t.slug}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums text-slate-500">引用 {t.usageCount}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminApi.deleteTag(t.id);
                        await loadAll();
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">内容运营与客户端推荐位</h1>
        <p className="text-sm text-slate-500 mt-0.5">管理专题合集与 Windows 客户端首页运营推荐位，配置即时下发</p>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-xs text-emerald-800">{notice}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">专题合集 (Collections)</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newColTitle.trim()) return;
              await adminApi.createCollection({ title: newColTitle, subtitle: newColSub, placement: 'featured_row' });
              setNewColTitle('');
              setNewColSub('');
              setNotice('专题合集已保存。');
              await loadAll();
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2"
          >
            <input
              type="text"
              value={newColTitle}
              onChange={(e) => setNewColTitle(e.target.value)}
              placeholder="合集标题"
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={newColSub}
              onChange={(e) => setNewColSub(e.target.value)}
              placeholder="副标题说明"
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <button type="submit" className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
              新建合集
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {collections.map((col) => (
              <div key={col.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{col.title}</div>
                  <div className="text-slate-500 mt-0.5">{col.subtitle} · 包含 {col.resourceIds.length} 个资源</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminApi.updateCollection(col.id, { enabled: !col.enabled });
                    await loadAll();
                  }}
                  className={`px-2.5 py-1 rounded border text-xs font-medium whitespace-nowrap ${
                    col.enabled ? 'text-emerald-700 border-emerald-200 bg-emerald-50' : 'text-slate-500 border-slate-200 bg-slate-50'
                  }`}
                >
                  {col.enabled ? '展示中' : '已停用'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">客户端推荐位 (Operation Slots)</h2>
          <div className="divide-y divide-slate-100">
            {slots.map((slot) => (
              <div key={slot.id} className="py-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{slot.title}</div>
                    <div className="text-slate-500 mt-0.5">{slot.subtitle}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminApi.updateSlot(slot.id, { enabled: !slot.enabled });
                      setNotice('推荐位配置已同步至客户端接口。');
                      await loadAll();
                    }}
                    className={`px-2.5 py-1 rounded border font-medium whitespace-nowrap ${
                      slot.enabled ? 'text-emerald-700 border-emerald-200 bg-emerald-50' : 'text-slate-500 border-slate-200 bg-slate-50'
                    }`}
                  >
                    {slot.enabled ? '在线生效' : '已关闭'}
                  </button>
                </div>
                <div className="font-mono text-slate-400">
                  Slot: {slot.slotKey} · 定向设备: {slot.deviceFilter} · 目标: {slot.targetType}/{slot.targetId}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
