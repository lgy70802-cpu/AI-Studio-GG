import { useEffect, useState } from 'react';
import { formatDateTime, getAuthToken } from '../api/client';

type User = { id: string; email: string; displayName: string; status: 'active' | 'disabled'; usageExpiresAt: number | null };
type Download = { resourceId: string; name: string; version: string; status: string; createdAt: number };

async function request<T>(path = '', init?: RequestInit): Promise<T> {
  const r = await fetch('/api/admin/pixbuddy-users' + path, {
    ...init, headers: { Authorization: 'Bearer ' + getAuthToken(), 'Content-Type': 'application/json' },
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || '请求失败。');
  return data;
}

export function PixBuddyUsers({ canEdit }: { canEdit: boolean }) {
  const [users, setUsers] = useState<User[]>([]);
  const [selected, setSelected] = useState<User | null>(null);
  const [usage, setUsage] = useState<{source: string; claimedAt: number; grantedUntil: number}[]>([]);
  const [downloads, setDownloads] = useState<Download[]>([]);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(query = '') {
    setUsers((await request<{ users: User[] }>('?search=' + encodeURIComponent(query))).users);
  }
  async function run(operation: () => Promise<void>) {
    setNotice('');
    setBusy(true);
    try { await operation(); }
    catch (error) { setNotice(error instanceof Error ? error.message : '请求失败。'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void run(() => load()); }, []);

  return (
    <section className="space-y-3 rounded-xl border bg-white p-4">
      <h2 className="font-semibold">PixBuddy 用户</h2>
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void run(() => load(search)); }}>
        <input aria-label="按邮箱或昵称搜索" placeholder="邮箱或昵称" value={search}
          onChange={event => setSearch(event.target.value)} className="rounded border px-2 py-1" />
        <button disabled={busy} className="rounded border px-3">查询</button>
      </form>
      {canEdit && <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const input = Object.fromEntries(new FormData(form));
        void run(async () => {
          await request('', { method: 'POST', body: JSON.stringify(input) });
          form.reset();
          await load(search);
        });
      }}>
        <input aria-label="新用户邮箱" name="email" required type="email" placeholder="邮箱" className="rounded border px-2 py-1" />
        <input aria-label="新用户昵称" name="displayName" required maxLength={80} placeholder="昵称" className="rounded border px-2 py-1" />
        <input aria-label="初始密码" name="password" required type="password" minLength={10} maxLength={128}
          autoComplete="new-password" placeholder="初始密码" className="rounded border px-2 py-1" />
        <button disabled={busy} className="rounded bg-indigo-600 px-3 text-white">创建账号</button>
      </form>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      <ul className="divide-y">
        {users.map(user => <li key={user.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
          <span>{user.displayName} · {user.email} · {user.status === 'active' ? '启用' : '停用'}</span>
          <span>{user.usageExpiresAt ? (user.usageExpiresAt > Date.now() ? '使用期有效 · ' : '已到期 · ') + formatDateTime(user.usageExpiresAt) : '待领取试用'}</span>
          <button disabled={busy} className="text-indigo-700" onClick={() => void run(async () => {
            const [result, history] = await Promise.all([
              request<{ downloads: Download[] }>('/' + user.id + '/downloads'),
              request<{ rows: typeof usage }>('/' + user.id + '/usage'),
            ]);
            setUsage(history.rows);
            setSelected(user);
            setDownloads(result.downloads);
          })}>下载记录</button>
          {canEdit && <button disabled={busy} className="text-indigo-700" onClick={() => void run(async () => {
            await request('/' + user.id, { method: 'PATCH', body: JSON.stringify({ status: user.status === 'active' ? 'disabled' : 'active' }) });
            await load(search);
          })}>{user.status === 'active' ? '停用账号' : '启用账号'}</button>}
        </li>)}
      </ul>
      {selected && <div className="space-y-1 text-sm">
        <h3 className="font-semibold">{selected.displayName}的兑换记录</h3>
        {usage.length ? <ul>{usage.map(row => <li key={row.claimedAt + row.grantedUntil}>
          {row.source} · {formatDateTime(row.claimedAt)} · 延长至 {formatDateTime(row.grantedUntil)}
        </li>)}</ul> : <p>暂无兑换记录</p>}
        <h3 className="font-semibold">下载记录</h3>
        {downloads.length === 0 ? <p>暂无记录</p> : <ul>{downloads.map((row, index) =>
          <li key={row.resourceId + index}>{row.name} {row.version} · {row.status} · {formatDateTime(row.createdAt)}</li>)}</ul>}
      </div>}
    </section>
  );
}
