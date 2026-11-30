import { Lock, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { authApi, setAuthToken, type AuthUser } from '../api/client';

interface AuthGateProps {
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [status, setStatus] = useState<{ envPasscodeConfigured: boolean; hasClaimedAdmin: boolean } | null>(null);
  const [email, setEmail] = useState('admin@d92.studio');
  const [displayName, setDisplayName] = useState('D92 首席管理员');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    authApi
      .status()
      .then(setStatus)
      .catch((err) => setError(err instanceof Error ? err.message : '无法连接认证服务'));
  }, []);

  const isSetupMode = status && !status.envPasscodeConfigured && !status.hasClaimedAdmin;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = isSetupMode
        ? await authApi.setup({ email, displayName, password })
        : await authApi.login({ email, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '认证失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
            {isSetupMode ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">PixBuddy Creator Studio</h1>
            <p className="text-xs text-slate-500">
              {isSetupMode ? '首次运行：初始化超级管理员账户' : '在线资源管理与服务端发布控制台'}
            </p>
          </div>
        </div>

        {!status ? (
          <div className="py-10 text-center text-sm text-slate-500">正在检查服务端认证状态...</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {isSetupMode && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 leading-relaxed">
                当前未配置环境变量管理口令，请认领首位超级管理员账号。认领完成后，该引导入口将自动锁定。
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">管理员邮箱</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@d92.studio"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {isSetupMode && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">显示名称</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {status.envPasscodeConfigured ? '管理口令或账号密码' : '管理员密码（至少 6 位）'}
              </label>
              <input
                type="password"
                required
                minLength={isSetupMode ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetupMode ? '设置超级管理员密码' : '输入登录密码'}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting ? '正在验证...' : isSetupMode ? '认领并进入后台' : '登录管理后台'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
