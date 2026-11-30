import {
  BarChart3,
  BookOpen,
  Cpu,
  FolderTree,
  GitPullRequest,
  Layers,
  LayoutDashboard,
  Megaphone,
  MonitorSmartphone,
  Package,
  Puzzle,
  Settings,
  UploadCloud,
  Users,
} from 'lucide-react';
import React from 'react';

export type NavSectionId =
  | 'projects' | 'workshop'
  | 'dashboard'
  | 'resources'
  | 'templates'
  | 'taxonomy'
  | 'uploads'
  | 'releases'
  | 'operations'
  | 'widgets'
  | 'plugins'
  | 'users'
  | 'analytics'
  | 'system'
  | 'client-sandbox'
  | 'docs';

interface SidebarProps {
  active: NavSectionId;
  onSelect: (id: NavSectionId) => void;
  pendingReviewCount?: number;
}

const GROUPS: Array<{
  title: string;
  items: Array<{ id: NavSectionId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: '资源与发布',
    items: [
      { id: 'dashboard', label: '工作台', icon: LayoutDashboard },
      { id: 'projects', label: '项目中心', icon: FolderTree },
      { id: 'workshop', label: '创作工坊', icon: Layers },
      { id: 'resources', label: '资源管理', icon: Package },
      { id: 'templates', label: '模板管理', icon: Layers },
      { id: 'taxonomy', label: '分类与标签', icon: FolderTree },
      { id: 'uploads', label: '素材库', icon: UploadCloud },
      { id: 'releases', label: '发布中心', icon: GitPullRequest },
      { id: 'operations', label: '内容运营', icon: Megaphone },
    ],
  },
  {
    title: '能力与系统',
    items: [
      { id: 'widgets', label: '组件资源', icon: Cpu },
      { id: 'plugins', label: '插件配置', icon: Puzzle },
      { id: 'users', label: '用户与权益', icon: Users },
      { id: 'analytics', label: '数据分析', icon: BarChart3 },
      { id: 'system', label: '系统管理', icon: Settings },
    ],
  },
  {
    title: '客户端与规范',
    items: [
      { id: 'client-sandbox', label: '客户端联调台', icon: MonitorSmartphone },
      { id: 'docs', label: '架构与协议文档', icon: BookOpen },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect, pendingReviewCount = 0 }) => {
  return (
    <aside className="w-60 shrink-0 bg-white border-r border-slate-200 flex flex-col h-screen sticky top-0">
      <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
        <span className="font-display font-bold text-slate-900 tracking-tight text-[15px] whitespace-nowrap">
          PixBuddy Creator Studio
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {GROUPS.map((group) => (
          <div key={group.title}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400 tracking-wide">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'releases' && pendingReviewCount > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                        {pendingReviewCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
};
