import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AdminRole } from '../../src/shared/types.js';
import { db } from '../db/database.js';

if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET?.trim()) throw new Error('生产环境需要配置持久 SESSION_SECRET。');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  role: AdminRole;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const bufA = Buffer.from(hash, 'hex');
  const bufB = Buffer.from(expectedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(user: AuthenticatedUser): string {
  const payload = {
    sub: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): AuthenticatedUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub: string;
      email: string;
      displayName: string;
      role: AdminRole;
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    if (parsed.sub === 'env-super-admin') {
      return { id: parsed.sub, email: parsed.email, displayName: parsed.displayName, role: parsed.role };
    }
    const row = db.prepare('SELECT id, email, display_name, role, status FROM admin_users WHERE id = ?').get(parsed.sub) as
      | { id: string; email: string; display_name: string; role: AdminRole; status: string }
      | undefined;
    if (!row || row.status !== 'active') return null;
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
    };
  } catch {
    return null;
  }
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}

export function verifyEnvPasscode(candidate: string): boolean {
  const configured = process.env.ADMIN_PASSCODE?.trim();
  if (!configured) return false;
  const bufA = Buffer.from(candidate);
  const bufB = Buffer.from(configured);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hasClaimedAdmin(): boolean {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM admin_users WHERE role = 'super_admin' AND status = 'active'").get() as { cnt: number };
  return row.cnt > 0;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: '未登录或会话已过期，请先认证。' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: '无效或已过期的管理凭证。' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireRole(allowedRoles: AdminRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: '未认证的访问请求。' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: `当前角色 (${req.authUser.role}) 无权限执行此操作。` });
      return;
    }
    next();
  };
}

export function writeAuditLog(
  actor: AuthenticatedUser | { id: string; email: string; role: string },
  action: string,
  targetType: string,
  targetId: string,
  detail: Record<string, unknown>,
  ipAddress: string = ''
): void {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, detail_json, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `aud-${crypto.randomUUID()}`,
    actor.id,
    actor.email,
    actor.role,
    action,
    targetType,
    targetId,
    JSON.stringify(detail),
    ipAddress,
    Date.now()
  );
}
