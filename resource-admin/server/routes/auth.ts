import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db/database.js';
import {
  hasClaimedAdmin,
  hashPassword,
  isEnvPasscodeConfigured,
  requireAuth,
  signSessionToken,
  verifyEnvPasscode,
  verifyPassword,
  writeAuditLog,
} from '../services/auth.js';

export const authRouter = Router();

authRouter.get('/status', (_req, res) => {
  res.json({
    envPasscodeConfigured: isEnvPasscodeConfigured(),
    hasClaimedAdmin: hasClaimedAdmin(),
  });
});

authRouter.post('/setup', (req, res) => {
  if (isEnvPasscodeConfigured() || hasClaimedAdmin()) {
    res.status(409).json({ error: '超级管理员已完成初始化认领，请直接登录。' });
    return;
  }

  const { email, displayName, password } = req.body as {
    email?: string;
    displayName?: string;
    password?: string;
  };

  if (!email || !email.includes('@')) {
    res.status(400).json({ error: '请输入有效的管理员邮箱。' });
    return;
  }
  if (!password || password.length < 6) {
    res.status(400).json({ error: '管理员密码长度至少为 6 位。' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanName = (displayName || 'D92 首席管理员').trim();
  const { hash, salt } = hashPassword(password);
  const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
  const now = Date.now();

  db.prepare(`
    INSERT INTO admin_users (id, email, display_name, role, password_hash, password_salt, status, last_login_at, created_at)
    VALUES (?, ?, ?, 'super_admin', ?, ?, 'active', ?, ?)
  `).run(id, cleanEmail, cleanName, hash, salt, now, now);

  const user = { id, email: cleanEmail, displayName: cleanName, role: 'super_admin' as const };
  const token = signSessionToken(user);
  writeAuditLog(user, 'ADMIN_INITIAL_CLAIM', 'admin_user', id, { email: cleanEmail }, req.ip || '');

  res.json({ token, user });
});

authRouter.post('/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!password) {
    res.status(400).json({ error: '请输入登录密码或管理口令。' });
    return;
  }

  // Env ADMIN_PASSCODE always works as super_admin override when configured
  if (isEnvPasscodeConfigured() && verifyEnvPasscode(password)) {
    const user = {
      id: 'env-super-admin',
      email: email?.trim() || 'superadmin@d92.studio',
      displayName: '环境变量超级管理员',
      role: 'super_admin' as const,
    };
    const token = signSessionToken(user);
    writeAuditLog(user, 'ADMIN_LOGIN_PASSCODE', 'session', user.id, {}, req.ip || '');
    res.json({ token, user });
    return;
  }

  if (!email || !email.includes('@')) {
    res.status(400).json({ error: '请输入管理员邮箱。' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM admin_users WHERE email = ?').get(cleanEmail) as
    | {
        id: string;
        email: string;
        display_name: string;
        role: 'super_admin' | 'operator' | 'reviewer' | 'viewer';
        password_hash: string;
        password_salt: string;
        status: string;
      }
    | undefined;

  if (!row || row.status !== 'active' || !verifyPassword(password, row.password_hash, row.password_salt)) {
    res.status(401).json({ error: '邮箱或密码无效，或账号已停用。' });
    return;
  }

  db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').run(Date.now(), row.id);
  const user = {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
  };
  const token = signSessionToken(user);
  writeAuditLog(user, 'ADMIN_LOGIN', 'admin_user', row.id, { role: row.role }, req.ip || '');

  res.json({ token, user });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.authUser });
});

authRouter.post('/logout', requireAuth, (req, res) => {
  if (req.authUser) {
    writeAuditLog(req.authUser, 'ADMIN_LOGOUT', 'session', req.authUser.id, {}, req.ip || '');
  }
  res.json({ ok: true });
});
