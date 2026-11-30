import { LogOut, MonitorSmartphone, UploadCloud } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { adminApi, authApi, setAuthToken, type AuthUser } from './api/client';
import { AuthGate } from './components/AuthGate';
import { Sidebar, type NavSectionId } from './components/Sidebar';
import { CapabilitiesView } from './views/CapabilitiesView';
import { ClientSandboxView } from './views/ClientSandboxView';
import { DashboardView } from './views/DashboardView';
import { DocsView } from './views/DocsView';
import { ReleasesView } from './views/ReleasesView';
import { ResourcesView } from './views/ResourcesView';
import { TaxonomyOpsView } from './views/TaxonomyOpsView';
import { UploadsView } from './views/UploadsView';
import { UsersAnalyticsSystemView } from './views/UsersAnalyticsSystemView';

import { ProjectsView } from './views/ProjectsView';

const SECTION_TITLE: Record<NavSectionId, string> = {
  dashboard: '工作台', projects: '项目中心', workshop: '创作工坊',
  resources: '资源管理',
  templates: '模板管理',
  taxonomy: '分类与标签',
  uploads: '素材库',
  releases: '发布中心',
  operations: '内容运营',
  widgets: '组件资源',
  plugins: '插件配置',
  users: '用户与权益',
  analytics: '数据分析',
  system: '系统管理',
  'client-sandbox': '客户端联调台',
  docs: '架构与协议文档',
};

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');
  const [projectQuery, setProjectQuery] = useState('');
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    adminApi
      .dashboard()
      .then((d) => setPendingCount(d.counts.pendingReviewCount || 0))
      .catch(() => {});
  }, [user, activeNav]);

  if (!user) {
    return <AuthGate onAuthenticated={setUser} />;
  }

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } finally {
      setAuthToken(null);
      setUser(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      <Sidebar active={activeNav} onSelect={setActiveNav} pendingReviewCount={pendingCount} />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, concise primary actions & user info on right */}
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap truncate">
            <span>PixBuddy Creator Studio</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900">{SECTION_TITLE[activeNav]}</span>
          </div>

          <input aria-label="全局项目搜索" placeholder="搜索项目…" className="hidden lg:block rounded-lg border border-slate-200 px-3 py-1.5 text-sm" value={projectQuery} onChange={e=>{setProjectQuery(e.target.value);setActiveNav('projects')}} />
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveNav('client-sandbox')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MonitorSmartphone className="w-3.5 h-3.5 text-slate-500" />
              客户端联调
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('uploads')}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              上传资源
            </button>
            <div className="h-4 w-px bg-slate-200 mx-1" />
            <div className="text-xs text-slate-600 hidden sm:block whitespace-nowrap">
              {user.displayName} <span className="font-mono text-slate-400">({user.role})</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="退出登录"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {(['dashboard','projects','workshop'].includes(activeNav)) && <ProjectsView key={activeNav} mode={activeNav} search={projectQuery} />}
          {activeNav === 'dashboard' && <DashboardView onNavigate={setActiveNav} />}
          {activeNav === 'resources' && <ResourcesView mode="all" />}
          {activeNav === 'templates' && <ResourcesView mode="template" />}
          {activeNav === 'taxonomy' && <TaxonomyOpsView tab="taxonomy" />}
          {activeNav === 'operations' && <TaxonomyOpsView tab="operations" />}
          {activeNav === 'uploads' && <UploadsView />}
          {activeNav === 'releases' && <ReleasesView />}
          {activeNav === 'widgets' && <CapabilitiesView tab="widgets" />}
          {activeNav === 'plugins' && <CapabilitiesView tab="plugins" />}
          {activeNav === 'users' && <UsersAnalyticsSystemView tab="users" currentUser={user} />}
          {activeNav === 'analytics' && <UsersAnalyticsSystemView tab="analytics" currentUser={user} />}
          {activeNav === 'system' && <UsersAnalyticsSystemView tab="system" currentUser={user} />}
          {activeNav === 'client-sandbox' && <ClientSandboxView />}
          {activeNav === 'docs' && <DocsView />}
        </main>
      </div>
    </div>
  );
}
