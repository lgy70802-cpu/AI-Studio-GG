import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { db, runTransaction } from '../db/database.js';
import { hashPassword, requireAuth, requireRole, verifyPassword, writeAuditLog } from '../services/auth.js';
import { agreementUrls, authLimit, bearer, consumeTicket, day, digest, normalizeAccount, purposeOf,
  randomToken, sendVerification, verifyCode } from '../services/pixbuddyAuth.js';

import { redeemPixBuddyUsage, startPixBuddyTrial, usageStatus } from '../services/pixbuddyEntitlements.js';

export const pixbuddyAccountRouter = Router();
export const pixbuddyAdminUsersRouter = Router();
const accessLifetime = 20 * 60_000;
type UserRow = { id: string; email: string; display_name: string; status: string; password_hash: string; password_salt: string };
type Session = { id: string; user_id: string; refresh_until: number };
const validPassword = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 10 && value.length <= 128;
const ownerFor = (req: Request) => identifyPixBuddyUser(req);

function lookup(account: string) {
  return db.prepare(`SELECT u.* FROM pixbuddy_users u LEFT JOIN pixbuddy_identities i ON i.user_id=u.id
    WHERE i.account=? OR u.email=? LIMIT 1`).get(account,account) as UserRow | undefined;
}
function accountProfile(id: string) {
  const profile = db.prepare(`SELECT u.id, u.display_name AS displayName,
    CASE WHEN u.email NOT LIKE '%@phone.invalid' THEN u.email ELSE NULL END AS email,
    (SELECT account FROM pixbuddy_identities WHERE user_id=u.id AND kind='phone') AS phone,
    EXISTS(SELECT 1 FROM pixbuddy_identities WHERE user_id=u.id AND kind='email') AS emailVerified
    FROM pixbuddy_users u WHERE u.id=?`).get(id) as { id: string; displayName: string; email: string | null; phone: string | null; emailVerified: number } | undefined;
  return profile && { ...profile, ...usageStatus(id) };
}
export function identifyPixBuddyUser(req: Request) {
  const token = bearer(req);
  if (!token) return undefined;
  return db.prepare(`SELECT u.id, s.id AS sessionId FROM pixbuddy_login_sessions s
    JOIN pixbuddy_users u ON u.id=s.user_id WHERE s.access_hash=? AND s.access_until>? AND s.refresh_until>? AND u.status='active'`)
    .get(digest(token),Date.now(),Date.now()) as {id:string; sessionId:string} | undefined;
}
export function revokePixBuddySessions(id: string) {
  db.prepare('DELETE FROM pixbuddy_login_sessions WHERE user_id=?').run(id);
  db.prepare('DELETE FROM pixbuddy_sessions WHERE user_id=?').run(id);
}
function issueSession(id: string, device: unknown, previous?: Session) {
  const access = randomToken(), refresh = randomToken();
  const now = Date.now();
  startPixBuddyTrial(id, now);
  const refreshUntil = previous?.refresh_until ?? now + 30 * day;
  const expiresAt = Math.min(now + accessLifetime, refreshUntil);
  if (previous) {
    db.prepare(`UPDATE pixbuddy_login_sessions SET access_hash=?,refresh_hash=?,access_until=?,last_used_at=? WHERE id=?`)
      .run(digest(access),digest(refresh),expiresAt,now,previous.id);
  } else {
    db.prepare('DELETE FROM pixbuddy_login_sessions WHERE refresh_until<=?').run(now);
    const label = typeof device === 'string' ? device.trim().slice(0,80) : '';
    db.prepare('INSERT INTO pixbuddy_login_sessions VALUES (?,?,?,?,?,?,?,?,?)')
      .run(crypto.randomUUID(),id,digest(access),digest(refresh),expiresAt,refreshUntil,label || 'PixBuddy Windows',now,now);
    db.prepare('UPDATE pixbuddy_users SET last_login_at=? WHERE id=?').run(now,id);
  }
  return { token: access, refreshToken: refresh, expiresAt, user: accountProfile(id) };
}

pixbuddyAccountRouter.use((_req,res,next) => { res.set('Cache-Control','no-store'); next(); });
pixbuddyAccountRouter.get('/config', (_req,res) => { res.json(agreementUrls()); });
pixbuddyAccountRouter.post('/login', (req,res) => {
  const account = normalizeAccount(req.body?.account ?? req.body?.email);
  const { password, device } = req.body ?? {};
  if (!account || typeof password !== 'string' || !password.length || password.length > 128)
    return res.status(400).json({error:'请输入有效账号和密码。'});
  if (!authLimit('login-ip',req.ip || '',30,60_000) || !authLimit('login-account',account.value,10,60_000))
    return res.status(429).json({error:'登录尝试过多，请稍后再试。'});
  const row = lookup(account.value);
  const valid = verifyPassword(password,row?.password_hash ?? '0'.repeat(128),row?.password_salt ?? '0'.repeat(32));
  if (!row || row.status !== 'active' || !valid) return res.status(401).json({error:'账号或密码错误，或账号已停用。'});
  return res.json(runTransaction(() => issueSession(row.id,device)));
});
pixbuddyAccountRouter.post('/refresh', (req,res) => {
  const token = req.body?.refreshToken;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
    return res.status(401).json({error:'登录已失效。'});
  const session = runTransaction(() => {
    const current = db.prepare(`SELECT s.id,s.user_id,s.refresh_until FROM pixbuddy_login_sessions s
      JOIN pixbuddy_users u ON u.id=s.user_id WHERE s.refresh_hash=? AND s.refresh_until>? AND u.status='active'`)
      .get(digest(token),Date.now()) as Session | undefined;
    return current && issueSession(current.user_id,undefined,current);
  });
  return session ? res.json(session) : res.status(401).json({error:'登录已失效。'});
});
pixbuddyAccountRouter.get('/me', (req,res) => {
  const user = ownerFor(req);
  return user ? res.json(accountProfile(user.id)) : res.status(401).json({error:'登录已失效。'});
});
pixbuddyAccountRouter.post('/redeem', (req,res) => {
  const user = ownerFor(req);
  if (!user) return res.status(401).json({error:'请先登录。'});
  if (!authLimit('redeem-user',user.id,8,15*60_000) || !authLimit('redeem-ip',req.ip || '',30,15*60_000))
    return res.status(429).json({error:'兑换尝试过多，请稍后再试。'});
  const value = typeof req.body?.value === 'string' ? req.body.value.trim() : '';
  const result = redeemPixBuddyUsage(user.id,value);
  return result.error ? res.status(400).json({error:result.error}) :
    res.json({...result, user: accountProfile(user.id)});
});
pixbuddyAccountRouter.post('/logout', (req,res) => {
  const user = ownerFor(req);
  const token = req.body?.refreshToken;
  if (user) db.prepare('DELETE FROM pixbuddy_login_sessions WHERE id=?').run(user.sessionId);
  else if (typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token))
    db.prepare('DELETE FROM pixbuddy_login_sessions WHERE refresh_hash=?').run(digest(token));
  res.status(204).end();
});
pixbuddyAccountRouter.post('/verification/send', async (req,res) => {
  const account = normalizeAccount(req.body?.account);
  const purpose = purposeOf(req.body?.purpose);
  if (!account || !purpose) return res.status(400).json({error:'账号或验证用途无效。'});
  const user = purpose === 'bind' ? ownerFor(req) : undefined;
  if (purpose === 'bind' && !user) return res.status(401).json({error:'请先登录。'});
  if (!authLimit('send-ip',req.ip || '',20,60*60_000) || !authLimit('send-account',account.value,5,60*60_000))
    return res.status(429).json({error:'请求过多，请稍后再试。'});
  const row = lookup(account.value);
  if ((purpose === 'reset' && row?.status !== 'active') || (purpose === 'register' && row) ||
      (purpose === 'bind' && row && row.id !== user?.id))
    return res.json({sent:true});
  try { await sendVerification(account,purpose,user?.id ?? ''); }
  catch { return res.status(503).json({error:'验证码暂时无法发送，请稍后重试。'}); }
  return res.json({sent:true});
});
pixbuddyAccountRouter.post('/verification/verify', (req,res) => {
  const account = normalizeAccount(req.body?.account);
  const purpose = purposeOf(req.body?.purpose);
  const code = req.body?.code;
  if (!account || !purpose || typeof code !== 'string') return res.status(400).json({error:'验证码无效。'});
  const user = purpose === 'bind' ? ownerFor(req) : undefined;
  if (purpose === 'bind' && !user) return res.status(401).json({error:'请先登录。'});
  if (!authLimit('verify-ip',req.ip || '',60,60_000)) return res.status(429).json({error:'请求过多，请稍后再试。'});
  const ticket = verifyCode(account.value,purpose,user?.id ?? '',code);
  return ticket ? res.json({ticket}) : res.status(400).json({error:'验证码错误、已失效或尝试次数已用完。'});
});
pixbuddyAccountRouter.post('/register', (req,res) => {
  const account = normalizeAccount(req.body?.account);
  const { password, ticket, accepted, device } = req.body ?? {};
  const { terms, privacy } = agreementUrls();
  if (!terms || !privacy) return res.status(503).json({error:'注册暂不可用，协议地址尚未配置。'});
  if (!account || !validPassword(password) || accepted !== true)
    return res.status(400).json({error:'请设置 10 至 128 位密码并同意协议。'});
  const result = runTransaction(() => {
    if (lookup(account.value) || !consumeTicket(account.value,'register','',ticket)) return null;
    const id = crypto.randomUUID();
    const { hash, salt } = hashPassword(password);
    const now = Date.now();
    const email = account.kind === 'email' ? account.value : id + '@phone.invalid';
    db.prepare('INSERT INTO pixbuddy_users(id,email,display_name,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?)')
      .run(id,email,'PixBuddy 用户',hash,salt,now);
    db.prepare('INSERT INTO pixbuddy_identities VALUES (?,?,?,?)').run(account.value,account.kind,id,now);
    db.prepare('INSERT INTO pixbuddy_consent VALUES (?,?,?,?)').run(id,terms,privacy,now);
    return issueSession(id,device);
  });
  return result ? res.status(201).json(result) : res.status(409).json({error:'验证已失效或账号已存在。'});
});
pixbuddyAccountRouter.post('/password/reset', (req,res) => {
  const account = normalizeAccount(req.body?.account);
  const { password, ticket } = req.body ?? {};
  if (!account || !validPassword(password)) return res.status(400).json({error:'请设置 10 至 128 位密码。'});
  const changed = runTransaction(() => {
    const row = lookup(account.value);
    if (row?.status !== 'active' || !consumeTicket(account.value,'reset','',ticket)) return false;
    const { hash, salt } = hashPassword(password);
    db.prepare('UPDATE pixbuddy_users SET password_hash=?, password_salt=? WHERE id=?').run(hash,salt,row.id);
    db.prepare('INSERT OR IGNORE INTO pixbuddy_identities VALUES (?,?,?,?)').run(account.value,account.kind,row.id,Date.now());
    revokePixBuddySessions(row.id);
    return true;
  });
  return changed ? res.json({updated:true}) : res.status(400).json({error:'验证已失效。'});
});

pixbuddyAccountRouter.post('/bind', (req,res) => {
  const user = ownerFor(req);
  if (!user) return res.status(401).json({error:'请先登录。'});
  const account = normalizeAccount(req.body?.account);
  if (!account) return res.status(400).json({error:'账号无效。'});
  const updated = runTransaction(() => {
    const profile = accountProfile(user.id);
    const existing = lookup(account.value);
    if (!profile || (account.kind === 'email' ? profile.emailVerified : profile.phone) ||
        (existing && existing.id !== user.id) ||
        (account.kind === 'email' && profile.email && profile.email !== account.value) ||
        !consumeTicket(account.value,'bind',user.id,req.body?.ticket)) return null;
    db.prepare('INSERT INTO pixbuddy_identities VALUES (?,?,?,?)').run(account.value,account.kind,user.id,Date.now());
    if (account.kind === 'email') db.prepare('UPDATE pixbuddy_users SET email=? WHERE id=?').run(account.value,user.id);
    return accountProfile(user.id);
  });
  return updated ? res.json(updated) : res.status(409).json({error:'该身份已被绑定，或验证已失效。'});
});
pixbuddyAccountRouter.post('/password/change', (req,res) => {
  const user = ownerFor(req);
  if (!user) return res.status(401).json({error:'请先登录。'});
  const { currentPassword, password } = req.body ?? {};
  if (typeof currentPassword !== 'string' || currentPassword.length > 128 || !validPassword(password))
    return res.status(400).json({error:'请填写原密码和 10 至 128 位新密码。'});
  if (!authLimit('change-password',user.id,10,60_000)) return res.status(429).json({error:'请求过多。'});
  const row = db.prepare('SELECT * FROM pixbuddy_users WHERE id=?').get(user.id) as UserRow;
  if (!verifyPassword(currentPassword,row.password_hash,row.password_salt))
    return res.status(400).json({error:'原密码错误。'});
  runTransaction(() => {
    const { hash,salt } = hashPassword(password);
    db.prepare('UPDATE pixbuddy_users SET password_hash=?,password_salt=? WHERE id=?').run(hash,salt,user.id);
    revokePixBuddySessions(user.id);
  });
  return res.json({updated:true});
});
pixbuddyAccountRouter.get('/devices', (req,res) => {
  const user = ownerFor(req);
  if (!user) return res.status(401).json({error:'请先登录。'});
  const devices = db.prepare(`SELECT id,label,last_used_at AS lastUsedAt,id=? AS current
    FROM pixbuddy_login_sessions WHERE user_id=? AND refresh_until>? ORDER BY last_used_at DESC`)
    .all(user.sessionId,user.id,Date.now());
  return res.json(devices);
});
pixbuddyAccountRouter.post('/devices/revoke', (req,res) => {
  const user = ownerFor(req);
  if (!user) return res.status(401).json({error:'请先登录。'});
  const id = req.body?.sessionId;
  if (typeof id !== 'string' || id.length !== 36 || id === user.sessionId)
    return res.status(400).json({error:'请选择其他登录设备。'});
  db.prepare('DELETE FROM pixbuddy_login_sessions WHERE id=? AND user_id=?').run(id,user.id);
  return res.json({revoked:true});
});

pixbuddyAdminUsersRouter.use(requireAuth, requireRole(['super_admin', 'operator']));
pixbuddyAdminUsersRouter.get('/', (req, res) => {
  const query = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 254) : '';
  const users = db.prepare(`
    SELECT id, CASE WHEN email LIKE '%@phone.invalid' THEN (SELECT account FROM pixbuddy_identities WHERE user_id=pixbuddy_users.id AND kind='phone') ELSE email END AS email, display_name AS displayName, status, created_at AS createdAt, last_login_at AS lastLoginAt,
      (SELECT expires_at FROM pixbuddy_usage WHERE user_id=pixbuddy_users.id) AS usageExpiresAt
    FROM pixbuddy_users WHERE instr(email, lower(?)) OR instr(display_name, ?) OR EXISTS(SELECT 1 FROM pixbuddy_identities WHERE user_id=pixbuddy_users.id AND instr(account,lower(?))) ORDER BY created_at DESC LIMIT 100
  `).all(query, query, query);
  res.json({ users });
});

pixbuddyAdminUsersRouter.post('/', requireRole(['super_admin']), (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const password = req.body?.password;
  if (normalizeAccount(email)?.kind !== 'email' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName || displayName.length > 80 ||
      typeof password !== 'string' || password.length < 10 || password.length > 128) {
    res.status(400).json({ error: '请填写有效邮箱、昵称和 10 至 128 位初始密码。' });
    return;
  }
  const id = crypto.randomUUID();
  const { hash, salt } = hashPassword(password);
  const result = db.prepare(`
    INSERT INTO pixbuddy_users (id, email, display_name, password_hash, password_salt, created_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING
  `).run(id, email, displayName, hash, salt, Date.now());
  if (!result.changes) { res.status(409).json({ error: '账号已存在。' }); return; }
  writeAuditLog(req.authUser!, 'PIXBUDDY_USER_CREATE', 'pixbuddy_user', id, {}, req.ip || '');
  res.status(201).json({ id });
});

pixbuddyAdminUsersRouter.patch('/:id', requireRole(['super_admin']), (req, res) => {
  const status = req.body?.status;
  if (status !== 'active' && status !== 'disabled') { res.status(400).json({ error: '账号状态无效。' }); return; }
  const changed = runTransaction(() => {
    const result = db.prepare('UPDATE pixbuddy_users SET status = ? WHERE id = ?').run(status, req.params.id);
    if (status === 'disabled') revokePixBuddySessions(req.params.id);
    return result.changes;
  });
  if (!changed) { res.status(404).json({ error: '账号不存在。' }); return; }
  writeAuditLog(req.authUser!, 'PIXBUDDY_USER_STATUS', 'pixbuddy_user', req.params.id, { status }, req.ip || '');
  res.json({ status });
});

pixbuddyAdminUsersRouter.get('/:id/usage', (req,res) => {
  res.json({ rows: db.prepare("SELECT CASE WHEN order_number IS NULL THEN '普通兑换码' ELSE '淘宝订单' END AS source, claimed_at AS claimedAt, granted_until AS grantedUntil FROM pixbuddy_redemptions WHERE claimed_by=? ORDER BY claimed_at DESC").all(req.params.id) });
});
pixbuddyAdminUsersRouter.get('/:id/downloads', (req, res) => {
  const downloads = db.prepare(`
    SELECT d.resource_id AS resourceId, r.name, d.version, d.status, d.created_at AS createdAt
    FROM download_records d JOIN resources r ON d.resource_id = r.id
    WHERE d.pixbuddy_user_id = ? ORDER BY d.created_at DESC LIMIT 100
  `).all(req.params.id);
  res.json({ downloads });
});
