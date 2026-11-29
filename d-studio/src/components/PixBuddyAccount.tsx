import { useEffect, useState } from 'react';
import { loginPixBuddyAccount, logoutPixBuddyAccount, type PixBuddyAccountUser } from '../services/desktopBridge';

let currentUser: PixBuddyAccountUser | null = null;
window.addEventListener('pixbuddy-account-expired', () => { currentUser = null; });

export function PixBuddyAccount() {
  const [user, setUser] = useState(currentUser);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const clear = () => setUser(null);
    window.addEventListener('pixbuddy-account-expired', clear);
    return () => window.removeEventListener('pixbuddy-account-expired', clear);
  }, []);

  async function login() {
    setBusy(true);
    setStatus('');
    try {
      currentUser = await loginPixBuddyAccount(email, password);
      setUser(currentUser);
      if (!currentUser) setStatus('当前客户端未配置账号服务。');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '登录失败。');
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setStatus('');
    try {
      await logoutPixBuddyAccount();
    } catch {
      setStatus('服务端未确认注销，请稍后重试。');
    } finally {
      currentUser = null;
      setUser(null);
      setBusy(false);
    }
  }

  return (
    <section className="max-w-lg rounded-2xl bg-white p-6">
      <h2 className="mb-4 text-lg font-semibold">PixBuddy 账号</h2>
      {user
        ? <div className="space-y-3">
            <p>{user.displayName} <span className="text-sm text-slate-500">{user.email}</span></p>
            <button type="button" disabled={busy} onClick={() => void logout()} className="rounded-lg border px-4 py-2">退出登录</button>
          </div>
        : <form className="space-y-3" onSubmit={event => { event.preventDefault(); void login(); }}>
            <label className="block text-sm">邮箱
              <input type="email" autoComplete="username" required maxLength={254} value={email}
                onChange={event => setEmail(event.target.value)} className="mt-1 block w-full rounded-lg border px-3 py-2" />
            </label>
            <label className="block text-sm">密码
              <input type="password" autoComplete="current-password" required maxLength={128} value={password}
                onChange={event => setPassword(event.target.value)} className="mt-1 block w-full rounded-lg border px-3 py-2" />
            </label>
            <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-50">登录</button>
          </form>}
      {status && <p role="status" className="mt-3 text-sm">{status}</p>}
    </section>
  );
}
