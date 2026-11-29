import { ArrowRight, RefreshCw, UploadCloud } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { adminApi, formatBytes, formatDateTime, type DashboardData } from '../api/client';
import type { NavSectionId } from '../components/Sidebar';

interface DashboardViewProps {
  onNavigate: (tab: NavSectionId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.dashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载工作台失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading && !data) {
    return <div className="p-8 text-sm text-slate-500">正在加载工作台统计数据...</div>;
  }

  if (error && !data) {
    return (
      <div className="p-8">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">{error}</div>
      </div>
    );
  }

  const counts = data!.counts;

  const kpis = [
    { label: '资源库总量', value: counts.totalResources, note: `含主题模板 ${counts.templateCount}` },
    { label: '已发布上线', value: counts.publishedCount, note: '版本已冻结不可变' },
    { label: '待审核队列', value: counts.pendingReviewCount, note: `草稿 ${counts.draftCount}` },
    { label: '客户端累计下载', value: counts.totalDownloads, note: `存储 ${formatBytes(data!.storage.totalBytes)}` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">工作台总览</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            D92 / D69 桌面副屏在线资源库、版本审核与客户端同步实时状态
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={load}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            刷新数据
          </button>
          <button
            type="button"
            onClick={() => onNavigate('uploads')}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            上传新资源
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">{k.label}</div>
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">{k.value}</div>
            <div className="text-xs text-slate-400 mt-1.5">{k.note}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Client Downloads */}
        <div className="bg-white border border-slate-200 rounded-xl">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">近期客户端下载与校验记录</h2>
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1 whitespace-nowrap"
            >
              查看全部 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data!.recentDownloads.length === 0 ? (
              <div className="p-6 text-xs text-slate-400 text-center">暂无客户端下载记录</div>
            ) : (
              data!.recentDownloads.map((dl) => (
                <div key={dl.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{dl.resourceName || dl.resourceId}</div>
                    <div className="text-slate-500 mt-0.5 font-mono tabular-nums">
                      {dl.deviceModel} · v{dl.version} · 客户端 {dl.clientVersion}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-medium ${
                        dl.status === 'success' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {dl.status === 'success' ? '校验通过' : dl.status}
                    </span>
                    <div className="text-slate-400 font-mono tabular-nums mt-0.5">{formatDateTime(dl.createdAt)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Audit Logs */}
        <div className="bg-white border border-slate-200 rounded-xl">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">最近管理操作审计</h2>
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1 whitespace-nowrap"
            >
              审计全集 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data!.recentAudits.map((aud) => (
              <div key={aud.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 font-mono truncate">{aud.action}</div>
                  <div className="text-slate-500 mt-0.5 truncate">
                    {aud.actorEmail} · {aud.targetType} / {aud.targetId}
                  </div>
                </div>
                <div className="text-slate-400 font-mono tabular-nums shrink-0">{formatDateTime(aud.createdAt)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Uploads */}
      <div className="bg-white border border-slate-200 rounded-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">最近上传任务</h2>
          <button
            type="button"
            onClick={() => onNavigate('uploads')}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1 whitespace-nowrap"
          >
            前往上传中心 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        {data!.recentUploads.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 flex items-center justify-between">
            <span>尚无手动上传任务记录，可通过上传中心批量导入图片、视频、字体或主题包。</span>
            <button
              type="button"
              onClick={() => onNavigate('uploads')}
              className="px-3 py-1.5 text-xs font-medium text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50 whitespace-nowrap"
            >
              立即上传
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">文件名</th>
                  <th className="py-2.5 px-4 font-medium">自动识别类型</th>
                  <th className="py-2.5 px-4 font-medium">分辨率 / 方向</th>
                  <th className="py-2.5 px-4 font-medium">大小</th>
                  <th className="py-2.5 px-4 font-medium">状态</th>
                  <th className="py-2.5 px-4 font-medium text-right">更新时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data!.recentUploads.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{u.fileName}</td>
                    <td className="py-2.5 px-4 text-slate-600 font-mono">{u.detectedKind || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-600 font-mono tabular-nums">
                      {u.detectedWidth && u.detectedHeight ? `${u.detectedWidth}×${u.detectedHeight} · ${u.detectedOrientation}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 font-mono tabular-nums">{formatBytes(u.totalSize)}</td>
                    <td className="py-2.5 px-4 font-medium">
                      <span className={u.status === 'completed' ? 'text-emerald-700' : u.status === 'failed' ? 'text-red-600' : 'text-blue-600'}>
                        {u.status === 'completed' ? '已完成' : u.status === 'failed' ? '失败' : u.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-400 font-mono tabular-nums">{formatDateTime(u.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
