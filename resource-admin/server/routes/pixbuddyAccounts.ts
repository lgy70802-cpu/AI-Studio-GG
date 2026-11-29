import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { db, runTransaction } from '../db/database.js';
import { hashPassword, requireAuth, requireRole, verifyPassword, writeAuditLog } from '../services/auth.js';

export const pixbuddyAccountRouter = Router();
export const pixbuddyAdminUsersRouter = Router();
const sessionLifetimeMs = 12 * 60 * 60 * 1000;
const attempts = new Map<string, { count: number; expires: number }>();
const digest = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

function tokenFrom(req: Request) {
  return /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
}

export function identifyPixBuddyUser(req: Request) {
  const token = tokenFrom(req);
  if (!token) return undefined;
  return db.prepare(`
    SELECT u.id, u.email, u.display_name AS displayName FROM pixbuddy_sessions s
    JOIN pixbuddy_users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'
  `).get(digest(token), Date.now()) as { id: string; email: string; displayName: string } | undefined;
}

pixbuddyAccountRouter.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

pixbuddyAccountRouter.post('/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = req.body?.password;
  if (!email || email.length > 254 || typeof password !== 'string' || password.length > 128) {
    res.status(400).json({ error: '请输入有效的邮箱和密码。' });
    return;
  }

  const now = Date.now();
  const key = req.ip || 'unknown';
  const attempt = attempts.get(key);
  if (attempt && attempt.expires > now && attempt.count >= 10) {
    res.status(429).json({ error: '登录尝试过多，请稍后再试。' });
    return;
  }
  if (attempts.size >= 10000) {
    for (const [ip, entry] of attempts) if (entry.expires <= now) attempts.delete(ip);
    if (!attempts.has(key) && attempts.size >= 10000) {
      res.status(429).json({ error: '登录繁忙，请稍后再试。' });
      return;
    }
  }
  attempts.set(key, attempt && attempt.expires > now
    ? { ...attempt, count: attempt.count + 1 }
    : { count: 1, expires: now + 60_000 });
  const row = db.prepare('SELECT * FROM pixbuddy_users WHERE email = ?').get(email) as
    { id: string; display_name: string; status: string; password_hash: string; password_salt: string } | undefined;
  const valid = verifyPassword(password, row?.password_hash ?? '0'.repeat(128), row?.password_salt ?? '0'.repeat(32));
  if (!row || row.status !== 'active' || !valid) {
    res.status(401).json({ error: '邮箱或密码错误，或账号已停用。' });
    return;
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = now + sessionLifetimeMs;
  runTransaction(() => {
    db.prepare('DELETE FROM pixbuddy_sessions WHERE expires_at <= ?').run(now);
    db.prepare('INSERT INTO pixbuddy_sessions VALUES (?, ?, ?)').run(digest(token), row.id, expiresAt);
    db.prepare('UPDATE pixbuddy_users SET last_login_at = ? WHERE id = ?').run(now, row.id);
  });
  res.json({ token, expiresAt, user: { id: row.id, email, displayName: row.display_name } });
});

pixbuddyAccountRouter.get('/me', (req, res) => {
  const user = identifyPixBuddyUser(req);
  if (!user) { res.status(401).json({ error: '登录已失效。' }); return; }
  res.json(user);
});

pixbuddyAccountRouter.post('/logout', (req, res) => {
  const token = tokenFrom(req);
  if (token) db.prepare('DELETE FROM pixbuddy_sessions WHERE token_hash = ?').run(digest(token));
  res.status(204).end();
});

pixbuddyAdminUsersRouter.use(requireAuth, requireRole(['super_admin', 'operator']));
pixbuddyAdminUsersRouter.get('/', (req, res) => {
  const query = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 254) : '';
  const users = db.prepare(`
    SELECT id, email, display_name AS displayName, status, created_at AS createdAt, last_login_at AS lastLoginAt
    FROM pixbuddy_users WHERE instr(email, lower(?)) OR instr(display_name, ?) ORDER BY created_at DESC LIMIT 100
  `).all(query, query);
  res.json({ users });
});

pixbuddyAdminUsersRouter.post('/', requireRole(['super_admin']), (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const password = req.body?.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName || displayName.length > 80 ||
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
    if (status === 'disabled') db.prepare('DELETE FROM pixbuddy_sessions WHERE user_id = ?').run(req.params.id);
    return result.changes;
  });
  if (!changed) { res.status(404).json({ error: '账号不存在。' }); return; }
  writeAuditLog(req.authUser!, 'PIXBUDDY_USER_STATUS', 'pixbuddy_user', req.params.id, { status }, req.ip || '');
  res.json({ status });
});

pixbuddyAdminUsersRouter.get('/:id/downloads', (req, res) => {
  const downloads = db.prepare(`
    SELECT d.resource_id AS resourceId, r.name, d.version, d.status, d.created_at AS createdAt
    FROM download_records d JOIN resources r ON d.resource_id = r.id
    WHERE d.pixbuddy_user_id = ? ORDER BY d.created_at DESC LIMIT 100
  `).all(req.params.id);
  res.json({ downloads });
});
