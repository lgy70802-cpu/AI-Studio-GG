import { ShieldAlert, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { adminApi } from '../api/client';
import type { PluginConfigRecord, WidgetPresetRecord } from '../shared/types';

interface CapabilitiesViewProps {
  tab: 'widgets' | 'plugins';
}

export const CapabilitiesView: React.FC<CapabilitiesViewProps> = ({ tab }) => {
  const [widgets, setWidgets] = useState<WidgetPresetRecord[]>([]);
  const [plugins, setPlugins] = useState<PluginConfigRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const [wRes, pRes] = await Promise.all([adminApi.widgets(), adminApi.plugins()]);
    setWidgets(wRes.widgets);
    setPlugins(pRes.plugins);
  };

  useEffect(() => {
    void load();
  }, []);

  if (tab === 'widgets') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">组件资源预设管理</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            管理客户端内置可配置组件的声明式预设，客户端通过 /api/client/v1/widgets 同步
          </p>
        </div>

        {notice && <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-xs text-emerald-800">{notice}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {widgets.map((w) => (
            <div key={w.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">{w.name}</h2>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    {w.widgetType} · v{w.version} · 数据源 {w.dataSource} · 性能开销 {w.performanceCost}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminApi.updateWidget(w.id, { enabled: !w.enabled });
                    setNotice(`组件预设 ${w.name} 状态已更新。`);
                    await load();
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded-lg border whitespace-nowrap ${
                    w.enabled ? 'text-emerald-700 border-emerald-200 bg-emerald-50' : 'text-slate-500 border-slate-200 bg-slate-50'
                  }`}
                >
                  {w.enabled ? '已启用' : '已停用'}
                </button>
              </div>
              <p className="text-xs text-slate-600">{w.description}</p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-mono">
                <span>支持设备：{w.supportedDevices.join(', ')}</span>
                <span>默认尺寸：{w.defaultW}% × {w.defaultH}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">声明式插件能力配置</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          严禁云端资源直接执行系统脚本；所有插件仅作为声明式能力协议注册与客户端版本拦截依据
        </p>
      </div>

      {notice && <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-xs text-emerald-800">{notice}</div>}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-3 px-4 font-medium">插件能力标识</th>
              <th className="py-3 px-4 font-medium">最低客户端</th>
              <th className="py-3 px-4 font-medium">声明权限</th>
              <th className="py-3 px-4 font-medium">运行时支持策略</th>
              <th className="py-3 px-4 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {plugins.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/70">
                <td className="py-3 px-4">
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  <div className="text-slate-500 font-mono mt-0.5">{p.pluginKey} · v{p.version} · {p.category}</div>
                  <div className="text-slate-500 mt-1 max-w-md">{p.declarativeOnlyNote}</div>
                </td>
                <td className="py-3 px-4 font-mono tabular-nums text-slate-700">v{p.minClientVersion}</td>
                <td className="py-3 px-4 font-mono text-slate-600">{p.requiredPermissions.join(', ')}</td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-1.5 font-medium">
                    {p.supportedInRuntime ? (
                      <span className="text-emerald-700 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> 运行时允许
                      </span>
                    ) : (
                      <span className="text-red-600 flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" /> 拦截不支持能力
                      </span>
                    )}
                  </div>
                  {p.unsupportedReason && <div className="text-red-600 mt-1 max-w-xs">{p.unsupportedReason}</div>}
                </td>
                <td className="py-3 px-4 text-right space-y-1.5">
                  <div>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminApi.updatePlugin(p.id, { supportedInRuntime: !p.supportedInRuntime });
                        setNotice(`插件 ${p.name} 运行时策略已切换。`);
                        await load();
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200 whitespace-nowrap"
                    >
                      切换运行时拦截
                    </button>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminApi.updatePlugin(p.id, { enabled: !p.enabled });
                        await load();
                      }}
                      className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                    >
                      {p.enabled ? '停用配置' : '启用配置'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
