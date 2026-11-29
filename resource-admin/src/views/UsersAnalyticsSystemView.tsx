import { PixBuddyUsers } from './PixBuddyUsers';
import { Database, Plus, Shield, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { adminApi, formatBytes, formatDateTime, type AuthUser } from '../api/client';
import type { AdminRole, AuditLogItem, DeviceCapabilitySpec, DownloadRecordItem } from '../shared/types';

interface Props {
  tab: 'users' | 'analytics' | 'system';
  currentUser: AuthUser;
}

export const UsersAnalyticsSystemView: React.FC<Props> = ({ tab, currentUser }) => {
  const [usersData, setUsersData] = useState<{
    users: Array<{ id: string; email: string; displayName: string; role: AdminRole; status: string; lastLoginAt: number | null; createdAt: number }>;
    downloads: DownloadRecordItem[];
  } | null>(null);
  const [analyticsData, setAnalyticsData] = useState<{
    byKind: Array<{ kind: string; count: number; downloads: number }>;
    byStatus: Array<{ status: string; count: number }>;
    byEntitlement: Array<{ entitlement: string; count: number; downloads: number }>;
    byDevice: Array<{ deviceModel: string; status: string; count: number }>;
    topResources: Array<{ id: string; name: string; kind: string; entitlement: string; downloads: number; status: string }>;
  } | null>(null);
  const [systemData, setSystemData] = useState<{
    settings: Record<string, unknown>;
    deviceSpecs: DeviceCapabilitySpec[];
    auditLogs: AuditLogItem[];
  } | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add user form
  const [uEmail, setUEmail] = useState('');
  const [uName, setUName] = useState('');
  const [uRole, setURole] = useState<AdminRole>('operator');
  const [uPass, setUPass] = useState('');

  // Add device spec form
  const [dModel, setDModel] = useState('');
  const [dOri, setDOri] = useState<'landscape' | 'portrait'>('landscape');
  const [dLabel, setDLabel] = useState('');
  const [dWidth, setDWidth] = useState(1920);
  const [dHeight, setDHeight] = useState(462);

  const [busyScale, setBusyScale] = useState(false);

  const load = async () => {
    setError(null);
    try {
      if (tab === 'users') {
        setUsersData(await adminApi.users());
      } else if (tab === 'analytics') {
        setAnalyticsData(await adminApi.analytics());
      } else {
        setSystemData(await adminApi.system());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    }
  };

  useEffect(() => {
    void load();
  }, [tab]);

  if (tab === 'users') {
    return (
      <div className="space-y-6">
        {(currentUser.role === 'super_admin' || currentUser.role === 'operator') && <PixBuddyUsers canEdit={currentUser.role === 'super_admin'} />}
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">用户权限与下载权益审计</h1>
          <p className="text-sm text-slate-500 mt-0.5">管理后台操作员 RBAC 角色与客户端 Free / Pro / VIP 下载鉴权流水</p>
        </div>

        {notice && <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-xs text-emerald-800">{notice}</div>}
        {error && <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2 text-xs text-red-700">{error}</div>}

        {currentUser.role === 'super_admin' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await adminApi.createUser({ email: uEmail, displayName: uName, role: uRole, password: uPass });
                setUEmail('');
                setUName('');
                setUPass('');
                setNotice('团队成员账号已创建。');
                await load();
              } catch (err) {
                setError(err instanceof Error ? err.message : '创建用户失败');
              }
            }}
            className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">成员邮箱</label>
              <input type="email" required value={uEmail} onChange={(e) => setUEmail(e.target.value)} placeholder="ops@d92.studio" className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">显示名称</label>
              <input type="text" required value={uName} onChange={(e) => setUName(e.target.value)} placeholder="资源运营" className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">RBAC 角色</label>
              <select value={uRole} onChange={(e) => setURole(e.target.value as AdminRole)} className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
                <option value="operator">operator（运营上传）</option>
                <option value="reviewer">reviewer（审核回滚）</option>
                <option value="viewer">viewer（只读查看）</option>
                <option value="super_admin">super_admin（超管）</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">初始密码</label>
              <input type="password" required minLength={6} value={uPass} onChange={(e) => setUPass(e.target.value)} placeholder="至少 6 位" className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg" />
            </div>
            <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center justify-center gap-1 whitespace-nowrap">
              <Plus className="w-3.5 h-3.5" /> 添加成员
            </button>
          </form>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">管理端账户列表</div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">邮箱 / 名称</th>
                <th className="py-2.5 px-4 font-medium">角色</th>
                <th className="py-2.5 px-4 font-medium">状态</th>
                <th className="py-2.5 px-4 font-medium text-right">最近登录</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usersData?.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">{u.displayName}</div>
                    <div className="text-slate-400 font-mono">{u.email}</div>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700">{u.role}</td>
                  <td className="py-2.5 px-4">
                    <span className={u.status === 'active' ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                      {u.status === 'active' ? '正常' : '已停用'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">客户端下载与权益拦截记录</div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">资源</th>
                <th className="py-2.5 px-4 font-medium">客户端设备</th>
                <th className="py-2.5 px-4 font-medium">账号权益</th>
                <th className="py-2.5 px-4 font-medium">校验结果</th>
                <th className="py-2.5 px-4 font-medium text-right">时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usersData?.downloads.map((d) => (
                <tr key={d.id}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{d.resourceName || d.resourceId} · v{d.version}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{d.deviceModel} · {d.clientId} (v{d.clientVersion})</td>
                  <td className="py-2.5 px-4 font-mono uppercase text-slate-700">{d.userTier}</td>
                  <td className="py-2.5 px-4 font-medium">
                    <span className={d.status === 'success' ? 'text-emerald-700' : 'text-red-600'}>{d.status}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">{formatDateTime(d.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'analytics') {
    const maxKindCount = Math.max(1, ...(analyticsData?.byKind.map((k) => k.count) || [1]));
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">资源与分发数据分析</h1>
          <p className="text-sm text-slate-500 mt-0.5">基于数据库真实聚合的资源类型分布、设备下载与热门排行</p>
        </div>

        {!analyticsData ? (
          <div className="text-sm text-slate-500">正在统计分析数据...</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">各类型资源分布与总下载</h2>
              <div className="space-y-3">
                {analyticsData.byKind.map((row) => (
                  <div key={row.kind} className="space-y-1 text-xs">
                    <div className="flex justify-between font-mono tabular-nums">
                      <span className="font-medium text-slate-800">{row.kind}</span>
                      <span className="text-slate-500">{row.count} 项 · 下载 {row.downloads}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.round((row.count / maxKindCount) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">设备下载校验与权益分布</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {analyticsData.byEntitlement.map((e) => (
                  <div key={e.entitlement} className="border border-slate-200 rounded-lg p-3">
                    <div className="font-mono uppercase text-slate-500">{e.entitlement}</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">{e.count}</div>
                    <div className="text-slate-400 font-mono tabular-nums">下载 {e.downloads}</div>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                {analyticsData.byDevice.map((d, idx) => (
                  <div key={idx} className="flex justify-between font-mono tabular-nums">
                    <span className="text-slate-700">{d.deviceModel} · {d.status}</span>
                    <span className="font-semibold text-slate-900">{d.count} 次</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">热门下载资源 Top 10</div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">资源名称</th>
                    <th className="py-2.5 px-4 font-medium">类型</th>
                    <th className="py-2.5 px-4 font-medium">权益</th>
                    <th className="py-2.5 px-4 font-medium">状态</th>
                    <th className="py-2.5 px-4 font-medium text-right">累计下载</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analyticsData.topResources.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{r.name}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{r.kind}</td>
                      <td className="py-2.5 px-4 font-mono uppercase text-slate-600">{r.entitlement}</td>
                      <td className="py-2.5 px-4 text-slate-600">{r.status}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">{r.downloads}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">系统管理、设备能力表与安全审计</h1>
        <p className="text-sm text-slate-500 mt-0.5">权威设备规格配置（D92/D69）、安全白名单、全量审计日志与千级规模压测</p>
      </div>

      {notice && <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2 text-xs text-red-700">{error}</div>}

      {/* Scale Acceptance Tool */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600" /> 千级资源库规模与分页验收工具
          </div>
          <p className="text-xs text-slate-500 mt-1">
            一键写入 1,000 条已发布多规格记录以验证 SQLite 索引分页、检索与客户端目录同步性能（可随时一键清理）
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={busyScale}
            onClick={async () => {
              setBusyScale(true);
              try {
                const res = await adminApi.seedScale(1000);
                setNotice(`已注入 ${res.inserted} 条测试资源，请前往「资源管理」或「客户端联调台」验证千级分页与检索。`);
                await load();
              } finally {
                setBusyScale(false);
              }
            }}
            className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            {busyScale ? '执行中...' : '生成 1,000 条压测资源'}
          </button>
          <button
            type="button"
            disabled={busyScale}
            onClick={async () => {
              setBusyScale(true);
              try {
                const res = await adminApi.cleanupScale();
                setNotice(`已清理 ${res.deleted} 条压测资源。`);
                await load();
              } finally {
                setBusyScale(false);
              }
            }}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" /> 清理压测数据
          </button>
        </div>
      </div>

      {/* Device Capability Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">设备能力规格表 (DeviceCapabilitySpec)</h2>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 font-medium">设备型号</th>
              <th className="py-2.5 px-3 font-medium">方向</th>
              <th className="py-2.5 px-3 font-medium">显示名称</th>
              <th className="py-2.5 px-3 font-medium">原生分辨率</th>
              <th className="py-2.5 px-3 font-medium">视频上限</th>
              <th className="py-2.5 px-3 font-medium">支持格式</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {systemData?.deviceSpecs.map((s) => (
              <tr key={s.id}>
                <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{s.model}</td>
                <td className="py-2.5 px-3 font-mono text-slate-600">{s.orientation}</td>
                <td className="py-2.5 px-3 text-slate-800">{s.label}</td>
                <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900">{s.width}×{s.height}</td>
                <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">{formatBytes(s.maxVideoBytes)} · {s.maxFps}fps</td>
                <td className="py-2.5 px-3 font-mono text-slate-500">{s.supportedFormats.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {currentUser.role === 'super_admin' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adminApi.addDeviceSpec({ model: dModel, orientation: dOri, label: dLabel, width: Number(dWidth), height: Number(dHeight) });
              setDModel('');
              setDLabel('');
              setNotice('新设备规格已加入能力表。');
              await load();
            }}
            className="pt-3 border-t border-slate-100 grid grid-cols-2 md:grid-cols-6 gap-2 items-end"
          >
            <input type="text" required value={dModel} onChange={(e) => setDModel(e.target.value)} placeholder="型号如 D95" className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg" />
            <select value={dOri} onChange={(e) => setDOri(e.target.value as 'landscape' | 'portrait')} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="landscape">横屏 landscape</option>
              <option value="portrait">竖屏 portrait</option>
            </select>
            <input type="text" required value={dLabel} onChange={(e) => setDLabel(e.target.value)} placeholder="规格说明" className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg" />
            <input type="number" required value={dWidth} onChange={(e) => setDWidth(Number(e.target.value))} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono" />
            <input type="number" required value={dHeight} onChange={(e) => setDHeight(Number(e.target.value))} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono" />
            <button type="submit" className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap">
              新增规格
            </button>
          </form>
        )}
      </div>

      {/* Security Policies Summary */}
      {systemData?.settings && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600" /> 安全策略与白名单配置
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 font-mono text-slate-600">
            <div>脚本代码执行：<span className="text-emerald-700 font-semibold">强制禁止 (false)</span></div>
            <div>SVG XSS 剥离：<span className="text-emerald-700 font-semibold">强制开启</span></div>
            <div>存储驱动：<span className="text-slate-900">{String(systemData.settings.storageDriver || 'local')}</span></div>
          </div>
          <div className="text-slate-500 font-mono break-all pt-1">
            白名单扩展名：{Array.isArray(systemData.settings.uploadWhitelist) ? (systemData.settings.uploadWhitelist as string[]).join(', ') : ''}
          </div>
        </div>
      )}

      {/* Full Audit Log */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">安全操作审计日志 (AuditLog)</div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2.5 px-4 font-medium">操作者</th>
                <th className="py-2.5 px-4 font-medium">动作</th>
                <th className="py-2.5 px-4 font-medium">目标对象</th>
                <th className="py-2.5 px-4 font-medium">详情摘要</th>
                <th className="py-2.5 px-4 font-medium text-right">时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {systemData?.auditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 px-4 text-slate-700">{a.actorEmail} · {a.actorRole}</td>
                  <td className="py-2 px-4 font-mono font-medium text-slate-900">{a.action}</td>
                  <td className="py-2 px-4 font-mono text-slate-600">{a.targetType}/{a.targetId}</td>
                  <td className="py-2 px-4 font-mono text-slate-500 max-w-md truncate">{JSON.stringify(a.detailJson)}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-400">{formatDateTime(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
