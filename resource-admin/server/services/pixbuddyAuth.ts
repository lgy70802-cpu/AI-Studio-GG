import crypto from 'node:crypto';
import type { Request } from 'express';
import nodemailer from 'nodemailer';
import { db, runTransaction } from '../db/database.js';

export type Purpose = 'register' | 'reset' | 'bind';
export const purposeOf = (value: unknown): Purpose | null =>
  value === 'register' || value === 'reset' || value === 'bind' ? value : null;
export const digest = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
export const randomToken = () => crypto.randomBytes(32).toString('base64url');
export const day = 24 * 60 * 60 * 1000;

export function normalizeAccount(input: unknown) {
  if (typeof input !== 'string') return null;
  const text = input.trim().toLowerCase();
  if (text.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) && !text.endsWith('@phone.invalid'))
    return { kind: 'email', value: text } as const;
  const phone = text.replace(/[ ()-]/g, '');
  if (/^1[3-9]\d{9}$/.test(phone)) return { kind: 'phone', value: '+86' + phone } as const;
  if (/^\+[1-9]\d{7,14}$/.test(phone)) return { kind: 'phone', value: phone } as const;
  return null;
}
type Account = NonNullable<ReturnType<typeof normalizeAccount>>;

export function migratePixBuddyAuth() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pixbuddy_identities (
      account TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('phone','email')),
      user_id TEXT NOT NULL REFERENCES pixbuddy_users(id) ON DELETE CASCADE,
      verified_at INTEGER NOT NULL, UNIQUE(user_id,kind)
    );
    CREATE TABLE IF NOT EXISTS pixbuddy_login_sessions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES pixbuddy_users(id) ON DELETE CASCADE,
      access_hash TEXT NOT NULL UNIQUE, refresh_hash TEXT NOT NULL UNIQUE,
      access_until INTEGER NOT NULL, refresh_until INTEGER NOT NULL,
      label TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS pixbuddy_login_sessions_user ON pixbuddy_login_sessions(user_id);
    CREATE TABLE IF NOT EXISTS pixbuddy_verification (
      account TEXT NOT NULL, purpose TEXT NOT NULL, owner TEXT NOT NULL, nonce TEXT NOT NULL,
      code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL,
      sent_at INTEGER NOT NULL, ticket_hash TEXT, PRIMARY KEY(account,purpose)
    );
    CREATE TABLE IF NOT EXISTS pixbuddy_auth_limits (
      key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pixbuddy_consent (
      user_id TEXT PRIMARY KEY REFERENCES pixbuddy_users(id) ON DELETE CASCADE,
      terms_url TEXT NOT NULL, privacy_url TEXT NOT NULL, accepted_at INTEGER NOT NULL
    );
  `);
}

export function authLimit(scope: string, subject: string, max: number, windowMs: number) {
  const now = Date.now();
  return runTransaction(() => {
    db.prepare('DELETE FROM pixbuddy_auth_limits WHERE expires_at <= ?').run(now);
    const key = digest(scope + ':' + subject);
    const result = db.prepare(`INSERT INTO pixbuddy_auth_limits VALUES (?,1,?)
      ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count < ?`).run(key, now + windowMs, max);
    return result.changes !== 0;
  });
}

export function agreementUrls() {
  function https(value?: string) {
    try { const url = new URL(value ?? ''); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; }
    catch { return null; }
  }
  return { terms: https(process.env.PIXBUDDY_TERMS_URL), privacy: https(process.env.PIXBUDDY_PRIVACY_URL) };
}

function codeHash(nonce: string, code: string) {
  const secret = process.env.PIXBUDDY_VERIFICATION_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error('验证码服务尚未配置。');
  return crypto.createHmac('sha256', secret).update(nonce + ':' + code).digest('hex');
}

function verificationDelivery(account: Account, purpose: Purpose) {
  const provider = process.env[account.kind === 'email' ? 'PIXBUDDY_EMAIL_OTP_URL' : 'PIXBUDDY_SMS_OTP_URL'];
  const credential = process.env[account.kind === 'email' ? 'PIXBUDDY_EMAIL_OTP_TOKEN' : 'PIXBUDDY_SMS_OTP_TOKEN'];
  if (account.kind === 'email' && !provider && process.env.PIXBUDDY_SMTP_HOST) {
    const { PIXBUDDY_SMTP_HOST: host, PIXBUDDY_SMTP_USER: user, PIXBUDDY_SMTP_PASSWORD: pass } = process.env;
    const from = process.env.PIXBUDDY_SMTP_FROM?.trim() || user;
    const port = Number(process.env.PIXBUDDY_SMTP_PORT || '465');
    const mode = process.env.PIXBUDDY_SMTP_TLS || (port === 465 ? 'implicit' : 'starttls');
    if (!user || !pass || !from || normalizeAccount(from)?.kind !== 'email' ||
        !Number.isInteger(port) || port < 1 || port > 65535 || !['implicit', 'starttls'].includes(mode))
      throw new Error('邮箱验证码服务配置不完整。');
    const transport = nodemailer.createTransport({
      host, port, secure: mode === 'implicit', requireTLS: mode === 'starttls',
      auth: { user, pass }, connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
      tls: { minVersion: 'TLSv1.2' },
    });
    const action = purpose === 'register' ? '注册' : purpose === 'reset' ? '找回密码' : '绑定邮箱';
    return async (code: string) => {
      const result = await transport.sendMail({
        from: { name: 'PixBuddy', address: from }, to: account.value, subject: 'PixBuddy ' + action + '验证码',
        text: '你的 PixBuddy ' + action + '验证码为 ' + code + '，10 分钟内有效。请勿将验证码转发给他人。',
      });
      if (!result.accepted.length) throw new Error('邮件服务器未接受验证码邮件。');
    };
  }
  const url = new URL(provider ?? 'https://not-configured.invalid');
  const localTest = process.env.NODE_ENV === 'test' && process.env.PIXBUDDY_TEST_OTP_TRANSPORT === '1' &&
    url.protocol === 'http:' && url.hostname === '127.0.0.1';
  if (!provider || !credential || (url.protocol !== 'https:' && !localTest) || url.username || url.password)
    throw new Error('该验证渠道暂不可用。');
  return async (code: string) => {
    const response = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + credential },
      body: JSON.stringify({ channel: account.kind, recipient: account.value, purpose, code, expiresInSeconds: 600 }) });
    await response.body?.cancel();
    if (!response.ok) throw new Error('验证码网关拒绝了邮件或短信。');
  };
}

export async function sendVerification(account: Account, purpose: Purpose, owner: string) {
  const deliver = verificationDelivery(account, purpose);
  const code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
  const nonce = randomToken();
  const now = Date.now();
  const hash = codeHash(nonce, code);
  const changed = runTransaction(() => {
    db.prepare('DELETE FROM pixbuddy_verification WHERE expires_at <= ?').run(now);
    return db.prepare(`INSERT INTO pixbuddy_verification(account,purpose,owner,nonce,code_hash,expires_at,sent_at)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(account,purpose) DO UPDATE SET owner=excluded.owner, nonce=excluded.nonce,
      code_hash=excluded.code_hash,expires_at=excluded.expires_at,sent_at=excluded.sent_at, attempts=0,ticket_hash=NULL
      WHERE sent_at <= ?`).run(account.value,purpose,owner,nonce,hash,now+600_000,now,now-60_000).changes;
  });
  if (!changed) return;
  try {
    await deliver(code);
  } catch {
    db.prepare('DELETE FROM pixbuddy_verification WHERE account=? AND purpose=? AND nonce=?').run(account.value,purpose,nonce);
    throw new Error('验证码发送失败，请稍后重试。');
  }
}

export function verifyCode(account: string, purpose: Purpose, owner: string, code: string) {
  if (!/^\d{6}$/.test(code)) return null;
  return runTransaction(() => {
    const row = db.prepare(`SELECT nonce,code_hash FROM pixbuddy_verification WHERE account=? AND purpose=?
      AND owner=? AND expires_at>? AND attempts<5 AND ticket_hash IS NULL`).get(account,purpose,owner,Date.now());
    if (!row) return null;
    db.prepare('UPDATE pixbuddy_verification SET attempts=attempts+1 WHERE account=? AND purpose=?').run(account,purpose);
    if (!crypto.timingSafeEqual(Buffer.from(String(row.code_hash),'hex'),Buffer.from(codeHash(String(row.nonce),code),'hex')))
      return null;
    const ticket = randomToken();
    db.prepare('UPDATE pixbuddy_verification SET ticket_hash=?,expires_at=? WHERE account=? AND purpose=?')
      .run(digest(ticket),Date.now()+600_000,account,purpose);
    return ticket;
  });
}

export function consumeTicket(account: string, purpose: Purpose, owner: string, ticket: unknown) {
  return typeof ticket === 'string' && /^[A-Za-z0-9_-]{43}$/.test(ticket) &&
    db.prepare(`DELETE FROM pixbuddy_verification WHERE account=? AND purpose=? AND owner=? AND ticket_hash=? AND expires_at>?`)
      .run(account,purpose,owner,digest(ticket),Date.now()).changes !== 0;
}

export function bearer(req: Request) {
  return /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
}
