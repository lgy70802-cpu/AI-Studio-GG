import { randomInt, randomUUID } from 'node:crypto';
import { db, runTransaction } from '../db/database.js';
import { day } from './pixbuddyAuth.js';

export function migratePixBuddyEntitlements() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pixbuddy_usage (
      user_id TEXT PRIMARY KEY REFERENCES pixbuddy_users(id),
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pixbuddy_redemptions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      order_number TEXT UNIQUE,
      model TEXT CHECK(model IN ('D69','D92')),
      code_until INTEGER,
      order_until INTEGER,
      days INTEGER,
      fixed_until INTEGER,
      created_at INTEGER NOT NULL,
      disabled_at INTEGER,
      claimed_by TEXT REFERENCES pixbuddy_users(id),
      claimed_at INTEGER,
      granted_until INTEGER
    );
    CREATE INDEX IF NOT EXISTS pixbuddy_redemptions_user ON pixbuddy_redemptions(claimed_by);
  `);
}

export function startPixBuddyTrial(userId: string, now: number) {
  db.prepare('INSERT OR IGNORE INTO pixbuddy_usage VALUES (?,?)').run(userId, now + 2 * day);
}

export function usageUntil(userId: string) {
  const row = db.prepare('SELECT expires_at FROM pixbuddy_usage WHERE user_id=?').get(userId) as { expires_at: number } | undefined;
  return row?.expires_at ?? 0;
}

export function usageStatus(userId: string) {
  const serverTime = Date.now();
  const usageExpiresAt = usageUntil(userId);
  return { usageExpiresAt, serverTime, offlineUntil: Math.min(usageExpiresAt, serverTime + day) };
}

type Redemption = {
  id: string;
  code: string;
  order_number: string | null;
  model: 'D69' | 'D92' | null;
  code_until: number | null;
  order_until: number | null;
  days: number | null;
  fixed_until: number | null;
  created_at: number;
  disabled_at: number | null;
  claimed_by: string | null;
  claimed_at: number | null;
  granted_until: number | null;
};

export const orderPattern = /^[0-9]{7,40}$/;
const codePattern = /^[0-9]{6}$/;

export function redeemPixBuddyUsage(userId: string, value: string) {
  const byCode = codePattern.test(value);
  if (!byCode && !orderPattern.test(value)) return { error: '请输入淘宝订单号或 6 位数字兑换码。' };
  return runTransaction(() => {
    const now = Date.now();
    const item = db.prepare(byCode
      ? 'SELECT * FROM pixbuddy_redemptions WHERE code=?'
      : 'SELECT * FROM pixbuddy_redemptions WHERE order_number=?').get(value) as Redemption | undefined;
    if (item?.claimed_by === userId) return { repeated: true, grantedUntil: item.granted_until };
    if (item?.claimed_by) return { error: '该权益已被领取。如需帮助，请联系 PixBuddy 客服。' };
    const deadline = byCode ? item?.code_until : item?.order_until;
    if (!item || item.disabled_at || (deadline != null && deadline <= now))
      return { error: '订单或兑换码无效、已过期或已停用。' };

    const current = usageUntil(userId);
    const until = item.days != null ? Math.max(now, current) + item.days * day : Math.max(current, item.fixed_until!);
    if (until <= now) return { error: '该兑换码的使用期限已到期。' };
    db.prepare('UPDATE pixbuddy_redemptions SET claimed_by=?,claimed_at=?,granted_until=? WHERE id=?')
      .run(userId, now, until, item.id);
    db.prepare('INSERT INTO pixbuddy_usage VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET expires_at=excluded.expires_at')
      .run(userId, until);
    return { repeated: false, grantedUntil: until };
  });
}

export function findOrder(number: string) {
  return db.prepare('SELECT * FROM pixbuddy_redemptions WHERE order_number=?').get(number) as Redemption | undefined;
}

export function createRedemption(options: {
  order?: string; model?: 'D69' | 'D92'; codeUntil: number | null; orderUntil?: number | null;
  days: number | null; fixedUntil?: number | null;
}) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const id = randomUUID();
    const result = db.prepare(`
      INSERT INTO pixbuddy_redemptions(id,code,order_number,model,code_until,order_until,days,fixed_until,created_at)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO NOTHING
    `).run(id, code, options.order ?? null, options.model ?? null, options.codeUntil,
      options.orderUntil ?? null, options.days, options.fixedUntil ?? null, Date.now());
    if (result.changes) return { id, code };
  }
  throw new Error('兑换码暂时无法分配。');
}
