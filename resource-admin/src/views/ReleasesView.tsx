import { CheckCircle2, Eye, RotateCcw, Send, XCircle } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { adminApi, formatDateTime, getAuthToken } from '../api/client';
import type { ResourceDetail, ResourceSummary } from '../shared/types';

export const ReleasesView: React.FC = () => {
  const [filterStatus, setFilterStatus] = useState<'pending_review' | 'draft' | 'published' | 'unpublished'>('pending_review');
  const [items, setItems] = useState<ResourceSummary[]>([]);
  const [selected, setSelected] = useState<ResourceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const [appVersion, setAppVersion] = useState('');
  const [builtinSelections, setBuiltinSelections] = useState<Record<string, { versionId: string; label: string }>>({});
  const [exporting, setExporting] = useState(false);

  const exportBuiltin = async () => {
    setExporting(true);
    try {
      const response = await fetch('/api/admin/builtin-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getAuthToken() },
        body: JSON.stringify({ appVersion, selections: Object.entries(builtinSelections).map(([resourceId, item]) => ({
          resourceId, versionId: item.versionId,
        })) }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'pixbuddy-builtin-' + appVersion + '.zip';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('已导出安装包内置资源。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '导出失败。');
    } finally {
      setExporting(false);
    }
  };

  const [cos, setCos] = useState<Awaited<ReturnType<typeof adminApi.cosStatus>>>();
  const [cosBusy, setCosBusy] = useState(false);
  const [coverPreview, setCoverPreview] = useState<Record<string, string>>({});
  const refreshCos = useCallback(() => adminApi.cosStatus().then(setCos).catch(() => {}), []);
  useEffect(() => {
    void refreshCos();
    const timer = window.setInterval(() => void refreshCos(), 3000);
    return () => window.clearInterval(timer);
  }, [refreshCos]);

  async function cosAction(action: () => Promise<unknown>) {
    setCosBusy(true);
    try { await action(); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'COS 发布操作失败。'); }
    finally { setCosBusy(false); await refreshCos(); }
  }

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.resources({ status: filterStatus, limit: 50, sort: 'updated' });
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  }, [filterStatus]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const inspect = async (id: string) => {
    const d = await adminApi.resourceDetail(id);
    setSelected(d);
  };

  const handlePublish = async (rid: string, vid: string) => {
    const d = await adminApi.publishVersion(rid, vid);
    setSelected(d);
    setNotice(`资源 ${d.name} 已发布并冻结不可变版本。`);
    await loadList();
  };

  const handleSubmitReview = async (rid: string, vid: string) => {
    const d = await adminApi.submitReview(rid, vid);
    setSelected(d);
    setNotice(`资源 ${d.name} 已提交审核队列。`);
    await loadList();
  };

  const handleUnpublish = async (rid: string) => {
    const d = await adminApi.unpublish(rid);
    setSelected(d);
    setNotice(`资源 ${d.name} 已从线上目录撤下。`);
    await loadList();
  };

  const handleRollback = async (rid: string, targetVid: string) => {
    const d = await adminApi.rollback(rid, targetVid);
    setSelected(d);
    setNotice(`资源 ${d.name} 已回滚至历史版本 v${d.publishedVersion}。`);
    await loadList();
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
        <div>
          <h2 className="font-semibold">PixBuddy COS 发布</h2>
          <p role="status" className="text-sm text-slate-600">{cos?.enabled
            ? cos.target + ' · ' + (cos.state === 'syncing' ? '同步中' : cos.state === 'success' ? '同步成功' : cos.error || '等待发布')
            : '尚未启用 COS 发布'}</p>
        </div>
        {cos?.enabled && <button type="button" disabled={cosBusy || cos.state === 'syncing'}
          onClick={() => void cosAction(() => adminApi.retryCos())}
          className="rounded border px-3 py-2 text-sm">重试同步</button>}
      </section>
      <section className="space-y-3 rounded-xl border bg-white p-4">
        <h2 className="font-semibold">安装包内置资源</h2>
        <div className="flex flex-wrap items-center gap-3">
          <label>安装包版本 <input value={appVersion} onChange={event => setAppVersion(event.target.value)}
            placeholder="0.2.17" className="rounded border px-2 py-1" /></label>
          {selected && <label>选择 {selected.name} 的版本 <select
            value={builtinSelections[selected.id]?.versionId ?? ''}
            onChange={event => {
              const version = selected.versions.find(item => item.id === event.target.value);
              if (version) setBuiltinSelections(previous => ({
                ...previous, [selected.id]: { versionId: version.id, label: selected.name + ' ' + version.version },
              }));
            }} className="rounded border px-2 py-1">
            <option value="">选择已发布版本</option>
            {selected.versions.filter(item => item.immutable).map(item =>
              <option key={item.id} value={item.id}>{item.version}</option>)}
          </select></label>}
          <button disabled={exporting || !appVersion || !Object.keys(builtinSelections).length}
            onClick={() => void exportBuiltin()} className="rounded bg-indigo-600 px-3 py-2 text-white disabled:opacity-50">导出内置资源</button>
        </div>
        <ul className="flex flex-wrap gap-2">
          {Object.entries(builtinSelections).map(([id, item]) => <li key={id}>
            <button className="rounded bg-slate-100 px-2 py-1" onClick={() => setBuiltinSelections(previous => {
              const next = { ...previous };
              delete next[id];
              return next;
            })}>移除 {item.label}</button>
          </li>)}
        </ul>
      </section>

      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">发布审核与版本回滚管理</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          所有发布版本均强制不可变冻结（Immutable），支持事务化版本切换与一键回滚
        </p>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            ['pending_review', '待审核队列'],
            ['draft', '草稿箱'],
            ['published', '已发布上线'],
            ['unpublished', '已下架'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setFilterStatus(k);
              setSelected(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterStatus === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700">
            资源列表 ({items.length})
          </div>
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">正在加载...</div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">当前状态暂无记录</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={`p-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 ${
                    selected?.id === item.id ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{item.name}</div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {item.kind} · v{item.publishedVersion || item.latestVersion} · {item.supportedDevices.join('/')} · {formatDateTime(item.updatedAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => inspect(item.id)}
                    className="px-3 py-1.5 text-xs font-medium text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50 flex items-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" /> 审阅版本
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          {!selected ? (
            <div className="py-16 text-center text-xs text-slate-400">
              在左侧选择一条资源，即可执行审核发布、下架或历史版本回滚。
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h2 className="text-base font-bold text-slate-900">{selected.name}</h2>
                <div className="text-xs text-slate-500 font-mono mt-1">
                  当前线上版本：{selected.publishedVersion ? `v${selected.publishedVersion}` : '未上线'}
                </div>
              </div>

              <div className="space-y-3">
                {selected.versions.map((ver) => {
                  const isLive = selected.publishedVersionId === ver.id && selected.status === 'published';
                  return (
                    <div key={ver.id} className="border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-semibold text-slate-900">v{ver.version}</span>
                        <span className={isLive ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                          {isLive ? '线上生效' : ver.status}
                        </span>
                      </div>
                      <div className="text-slate-600">{ver.changelog}</div>
                      <div className="text-slate-400 font-mono text-[11px] truncate">SHA256: {ver.checksum}</div>
                      {['image', 'video'].includes(selected.kind) && <div>
                        <label className="inline-flex items-center gap-2">COS 封面
                          <input type="file" accept=".png,.jpg,.jpeg" disabled={cosBusy}
                            onChange={event => {
                              const file = event.target.files?.[0];
                              if (file) void cosAction(async () => {
                                const cover = await adminApi.uploadCosCover(selected.id, ver.id, file);
                                setCoverPreview(previous => ({ ...previous, [ver.id]: cover.previewUrl }));
                              });
                            }} />
                        </label>
                        {coverPreview[ver.id] && <img src={coverPreview[ver.id]} alt="COS 封面预览" className="mt-2 max-h-24 rounded" />}
                      </div>}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {ver.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => handleSubmitReview(selected.id, ver.id)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200 flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" /> 提交审核
                          </button>
                        )}
                        {!isLive && !ver.immutable && (
                          <button
                            type="button"
                            onClick={() => void cosAction(() => handlePublish(selected.id, ver.id))}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" /> 审核并发布
                          </button>
                        )}
                        {!isLive && ver.immutable && (
                          <button
                            type="button"
                            onClick={() => void cosAction(() => handleRollback(selected.id, ver.id))}
                            className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100 flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" /> 回滚至此版本
                          </button>
                        )}
                        {isLive && (
                          <button
                            type="button"
                            onClick={() => void cosAction(() => handleUnpublish(selected.id))}
                            className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 flex items-center gap-1"
                          >
                            <XCircle className="w-3 h-3" /> 下架
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
