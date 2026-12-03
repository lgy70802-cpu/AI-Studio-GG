import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { accountCommand, desktopMode, type PixBuddyAccountUser, type PixBuddyDeviceSession } from '../services/desktopBridge';

type Mode = 'login' | 'register' | 'reset' | 'bind' | 'change';
type Channel = 'phone' | 'email';
type Agreement = { terms: string | null; privacy: string | null };
let session: PixBuddyAccountUser | null | undefined = undefined;
let startup: Promise<void> | undefined;
const listeners = new Set<() => void>();
function setSession(user: PixBuddyAccountUser | null) {
  session = user;
  listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function recover() {
  return accountCommand<PixBuddyAccountUser | null>('status').then(setSession).catch(() => setSession(null));
}
window.addEventListener('pixbuddy-account-expired', () => setSession(null));
export function usePixBuddyUser() {
  const user = useSyncExternalStore(subscribe, () => session);
  useEffect(() => { if (desktopMode) startup ??= recover(); }, []);
  return user;
}
export function usePixBuddyUsageActive() {
  const expires = usePixBuddyUser()?.usageExpiresAt ?? 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: number | undefined;
    function update() {
      const current = Date.now();
      setNow(current);
      window.clearTimeout(timer);
      if (expires > current) timer = window.setTimeout(update, Math.min(expires - current, 2_147_483_647));
    }
    update();
    window.addEventListener('focus', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
    };
  }, [expires]);
  return expires > now;
}
export function showPixBuddyUsage() {
  window.dispatchEvent(new Event('pixbuddy-usage-required'));
}
export function PixBuddyUsageDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const open = () => { if (!dialog.current?.open) dialog.current?.showModal(); };
    window.addEventListener('pixbuddy-usage-required', open);
    return () => window.removeEventListener('pixbuddy-usage-required', open);
  }, []);
  return <dialog ref={dialog} aria-label="PixBuddy 使用期限"
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-auto rounded-3xl bg-white shadow-xl backdrop:bg-[#140B36]/45">
    <div className="flex items-center justify-between gap-3 px-6 pt-5">
      <h2 className="font-bold">PixBuddy 使用期限</h2>
      <button type="button" onClick={() => dialog.current?.close()} className="rounded-xl border px-3 py-1 text-sm">关闭</button>
    </div>
    <PixBuddyAccount onAuthenticated={() => dialog.current?.close()} onRedeemed={() => dialog.current?.close()} />
  </dialog>;
}
const inputClass = 'mt-1 block w-full rounded-xl border border-[#E6E4F2] px-3 py-2 text-sm';
const primary = 'rounded-xl bg-[#5E45F8] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'rounded-xl border border-[#E6E4F2] px-3 py-2 text-sm disabled:opacity-50';

export function PixBuddyAccount({ onAuthenticated, onRedeemed }: { onAuthenticated?: () => void; onRedeemed?: () => void } = {}) {
  const user = usePixBuddyUser();
  const [mode,setMode] = useState<Mode>('login');
  const [channel,setChannel] = useState<Channel>('email');
  const [stage,setStage] = useState<'account' | 'code' | 'password'>('account');
  const [account,setAccount] = useState('');
  const [code,setCode] = useState('');
  const [ticket,setTicket] = useState('');
  const [password,setPassword] = useState('');
  const [confirm,setConfirm] = useState('');
  const [currentPassword,setCurrentPassword] = useState('');
  const [showPassword,setShowPassword] = useState(false);
  const [remember,setRemember] = useState(true);
  const [accepted,setAccepted] = useState(false);
  const [agreement,setAgreement] = useState<Agreement>();
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('');
  const [redemption,setRedemption] = useState('');
  const active = usePixBuddyUsageActive();
  const [devices,setDevices] = useState<PixBuddyDeviceSession[]>();
  const verification = mode === 'register' || mode === 'reset' || mode === 'bind';

  function switchMode(next: Mode, nextChannel: Channel = channel) {
    setMode(next); setChannel(nextChannel); setStage('account'); setAccount('');
    setCode(''); setTicket(''); setPassword(''); setConfirm(''); setCurrentPassword('');
    setShowPassword(false); setAccepted(false); setStatus('');
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setStatus('');
    try { await action(); }
    catch (error) { setStatus(error instanceof Error ? error.message : '账号操作失败，请稍后重试。'); }
    finally { setBusy(false); }
  }
  function sendCode() {
    return run(async () => {
      await accountCommand('send-code', { account, purpose: mode });
      setStage('code');
      setStatus('如该账号可以接收验证码，请查收短信或邮件。');
    });
  }
  async function submit() {
    if (verification && stage === 'account') return sendCode();
    return run(async () => {
      if (verification && stage === 'code') {
        const result = await accountCommand<{ ticket: string }>('verify-code', { account, purpose: mode, code });
        if (mode === 'bind') {
          setSession(await accountCommand<PixBuddyAccountUser>('bind', { account, ticket: result.ticket }));
          switchMode('login');
          setStatus('已绑定登录账号。');
          return;
        }
        setTicket(result.ticket); setCode(''); setStage('password');
        if (mode === 'register') setAgreement(await accountCommand<Agreement>('config'));
        return;
      }
      if (mode !== 'login' && password !== confirm) throw new Error('两次输入的密码不一致。');
      if (mode === 'login' || mode === 'register') {
        setSession(await accountCommand<PixBuddyAccountUser>(mode, { account, password, ticket, accepted, remember }));
        switchMode('login');
        onAuthenticated?.();
        return;
      }
      await accountCommand(mode === 'reset' ? 'reset' : 'change-password', { account, ticket, password, currentPassword });
      setSession(null); setDevices(undefined); switchMode('login');
      setStatus('密码已更新，请使用新密码登录。');
    });
  }

  if (user === undefined) return <p role="status">正在恢复登录状态…</p>;
  const heading = mode === 'register' ? '注册 PixBuddy' : mode === 'reset' ? '找回密码' :
    mode === 'bind' ? '绑定' + (channel === 'email' ? '邮箱' : '手机号') : mode === 'change' ? '修改密码' : 'PixBuddy 账号';
  const accountLabel = mode === 'login' || mode === 'reset' ? '手机号或邮箱' : channel === 'email' ? '邮箱' : '手机号';
  return (
    <section className="max-w-xl space-y-4 rounded-2xl bg-white p-6">
      <h2 className="text-lg font-semibold">{heading}</h2>
      {user && mode === 'login' ? <div className="space-y-4">
        <p>{user.displayName}</p>
        <p className="text-sm font-semibold">{active ? '使用期有效' : '使用期已到期'}{user.usageExpiresAt > 0 &&
          <> · 到期时间 {new Date(user.usageExpiresAt).toLocaleString()}</>}</p>
        <form className="space-y-2" onSubmit={event => {
          event.preventDefault();
          void run(async () => {
            const result = await accountCommand<{user: PixBuddyAccountUser; repeated: boolean}>('redeem', {value: redemption});
            setSession(result.user);
            setRedemption('');
            setStatus(result.repeated ? '你已领取过此权益。' : '兑换成功，使用期限已更新。');
            if (result.user.usageExpiresAt > Date.now()) onRedeemed?.();
          });
        }}>
          <label className="block text-sm font-medium">兑换使用时间
            <input required disabled={busy} value={redemption} onChange={event => setRedemption(event.target.value)}
              maxLength={40} pattern="[0-9]{6,40}" inputMode="numeric" className={inputClass}
              placeholder="请输入淘宝订单号或 6 位兑换码" />
          </label>
          <button disabled={busy} className={primary}>立即兑换</button>
        </form>
        <p className="text-sm">手机号 {user.phone || '未绑定'}<br />邮箱 {user.email || '未绑定'}{user.email && !user.emailVerified && '（待验证）'}</p>
        <div className="flex flex-wrap gap-2">
          {!user.phone && <button disabled={busy} className={secondary} onClick={() => switchMode('bind','phone')}>绑定手机号</button>}
          {(!user.email || !user.emailVerified) && <button disabled={busy} className={secondary} onClick={() => {
            switchMode('bind','email');
            if (user.email) setAccount(user.email);
          }}>绑定邮箱</button>}
          <button disabled={busy} className={secondary} onClick={() => switchMode('change')}>修改密码</button>
          <button disabled={busy} className={secondary} onClick={() => void run(async () => setDevices(await accountCommand('devices')))}>登录设备管理</button>
          <button disabled={busy} className={secondary} onClick={() => void run(async () => {
            try { await accountCommand('logout'); } finally { setSession(null); setDevices(undefined); switchMode('login'); }
          })}>退出登录</button>
        </div>
        {devices && <ul className="space-y-2">{devices.map(device => <li key={device.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#F7F5FF] p-3 text-sm">
          <span>{device.label} · {device.current ? '本机' : new Date(device.lastUsedAt).toLocaleString()}</span>
          {!device.current && <button disabled={busy} className={secondary} onClick={() => void run(async () => {
            await accountCommand('revoke',{sessionId:device.id}); setDevices(devices.filter(item => item.id !== device.id));
          })}>撤销会话</button>}
        </li>)}</ul>}
      </div> : <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
        {mode === 'register' && stage === 'account' && <div className="flex gap-2">
          {(['phone','email'] as const).map(item => <button key={item} type="button" disabled={busy} aria-pressed={channel === item}
            className={channel === item ? primary : secondary} onClick={() => switchMode('register',item)}>{item === 'phone' ? '手机号注册' : '邮箱注册'}</button>)}
        </div>}
        {(mode === 'login' || (verification && stage === 'account')) && <label className="block text-sm">{accountLabel}
          <input required disabled={busy} className={inputClass} autoComplete={mode === 'login' ? 'username' : accountLabel === '邮箱' ? 'email' : accountLabel === '手机号' ? 'tel' : 'username'}
            type={accountLabel === '邮箱' ? 'email' : accountLabel === '手机号' ? 'tel' : 'text'} maxLength={254}
            value={account} onChange={event => setAccount(event.target.value)} />
        </label>}
        {verification && stage === 'code' && <>
          <p className="text-sm">{account}</p>
          <label className="block text-sm">验证码<input required disabled={busy} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
            value={code} onChange={event => setCode(event.target.value)} className={inputClass} /></label>
          <button type="button" disabled={busy} className={secondary} onClick={() => void sendCode()}>重新发送</button>
        </>}
        {(mode === 'login' || mode === 'change' || stage === 'password') && <>
          {mode === 'change' && <label className="block text-sm">原密码<input required disabled={busy} maxLength={128} type="password" autoComplete="current-password"
            className={inputClass} value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>}
          <label className="block text-sm">{mode === 'login' ? '密码' : '设置密码'}
            <input required disabled={busy} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password} minLength={mode === 'login' ? undefined : 10} maxLength={128}
              onChange={event => setPassword(event.target.value)} className={inputClass} />
          </label>
          {mode !== 'login' && <label className="block text-sm">确认密码<input required disabled={busy} type={showPassword ? 'text' : 'password'}
            autoComplete="new-password" value={confirm} maxLength={128} onChange={event => setConfirm(event.target.value)} className={inputClass} /></label>}
          <button type="button" className={secondary} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? '隐藏密码' : '显示密码'}</button>
        </>}
        {(mode === 'login' || (mode === 'register' && stage === 'password')) && <label className="block text-sm">
          <input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /> 记住登录状态
          <span className="ml-2 text-xs text-[#6B6880]">公共电脑请取消勾选</span>
        </label>}
        {mode === 'register' && stage === 'password' && (agreement?.terms && agreement.privacy ? <label className="block text-sm">
          <input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} required /> 我已阅读并同意
          <a className="text-[#5E45F8]" href={agreement.terms} target="_blank" rel="noreferrer">用户协议</a>和
          <a className="text-[#5E45F8]" href={agreement.privacy} target="_blank" rel="noreferrer">隐私政策</a>
        </label> : <p className="text-sm">协议暂不可用，请返回后重试。</p>)}
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={busy || (mode === 'register' && stage === 'password' && !accepted)}>
            {mode === 'login' ? '登录' : mode === 'change' ? '更新密码' : stage === 'account' ? '获取验证码' :
              stage === 'code' ? mode === 'bind' ? '验证并绑定' : '验证' : mode === 'register' ? '创建账号' : '更新密码'}
          </button>
          {mode === 'login' ? <>
            <button type="button" className={secondary} disabled={busy} onClick={() => switchMode('register')}>注册</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => switchMode('reset')}>忘记密码</button>
          </> : <button type="button" className={secondary} disabled={busy} onClick={() => switchMode('login')}>返回</button>}
        </div>
      </form>}
      {status && <p role="status" className="text-sm">{status}</p>}
      {!user && <p className="text-xs text-[#6B6880]">可直接浏览在线资源，下载时需要登录。</p>}
    </section>
  );
}
