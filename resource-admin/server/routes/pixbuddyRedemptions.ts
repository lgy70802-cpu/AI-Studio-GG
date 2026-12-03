import { Router } from 'express';
import { db, runTransaction } from '../db/database.js';
import { requireAuth, requireRole, writeAuditLog } from '../services/auth.js';
import { createRedemption, findOrder, orderPattern } from '../services/pixbuddyEntitlements.js';

export const pixbuddyRedemptionsRouter = Router();
pixbuddyRedemptionsRouter.use(requireAuth, requireRole(['super_admin']));
pixbuddyRedemptionsRouter.use((_req,res,next) => { res.set('Cache-Control','no-store'); next(); });

const deadline = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > Date.now()
  && value <= 8.64e15;

pixbuddyRedemptionsRouter.get('/', (req, res) => {
  const orders = req.query.kind === 'orders' ? 1 : 0;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0,40) : '';
  res.json({ rows: db.prepare(`
    SELECT r.*, u.display_name AS claimed_name,
      COALESCE((SELECT account FROM pixbuddy_identities WHERE user_id=u.id ORDER BY kind LIMIT 1),u.email) AS claimed_account
      FROM pixbuddy_redemptions r LEFT JOIN pixbuddy_users u ON u.id=r.claimed_by
      WHERE (r.order_number IS NOT NULL)=? AND (instr(r.code,?) OR instr(COALESCE(r.order_number,''),?))
      ORDER BY r.created_at DESC LIMIT 200
  `).all(orders,search,search) });
});

pixbuddyRedemptionsRouter.post('/orders', (req, res) => {
  const { rows, preview, orderUntil, codeUntil } = req.body ?? {};
  if (!Array.isArray(rows) || !rows.length || rows.length > 500 ||
    (orderUntil != null && !deadline(orderUntil)) || !deadline(codeUntil))
    return res.status(400).json({error:'每次可提交 1–500 笔订单，请设置未来的短码截止时间。'});
  const result = runTransaction(() => {
    const seen = new Set<string>();
    return rows.map((row, index) => {
      const order = typeof row?.order === 'string' ? row.order.trim() : '';
      const model = row?.model;
      const base = { line: index + 1, order };
      if (!orderPattern.test(order) || (model !== 'D69' && model !== 'D92'))
        return { ...base, status: 'invalid' };
      const existing = findOrder(order);
      if (existing || seen.has(order)) return { ...base, status: 'duplicate', code: existing?.code };
      seen.add(order);
      return preview === true ? { ...base, status: 'new' } :
        { ...base, status: 'created', ...createRedemption({order, model, codeUntil, orderUntil, days: 365}) };
    });
  });
  if (preview !== true) writeAuditLog(req.authUser!, 'PIXBUDDY_ORDER_IMPORT', 'pixbuddy_redemption', 'orders',
    { ids: result.flatMap(row => 'id' in row ? [row.id] : []) }, req.ip || '');
  return res.json({ rows: result });
});

pixbuddyRedemptionsRouter.post('/codes', (req, res) => {
  const { count, codeUntil, days, fixedUntil } = req.body ?? {};
  const validDays = Number.isInteger(days) && days > 0 && days <= 3650;
  if (!Number.isInteger(count) || count < 1 || count > 500 || !deadline(codeUntil) ||
    (validDays ? fixedUntil != null : days != null || !deadline(fixedUntil)))
    return res.status(400).json({error:'请设置生成数量、领取截止时间，以及增加天数或统一使用截止时间。'});
  const rows = runTransaction(() => Array.from({length: count}, () =>
    createRedemption({ codeUntil, days: validDays ? days : null, fixedUntil })));
  writeAuditLog(req.authUser!, 'PIXBUDDY_CODE_CREATE', 'pixbuddy_redemption', 'codes',
    { ids: rows.map(row => row.id) }, req.ip || '');
  return res.status(201).json({rows});
});

pixbuddyRedemptionsRouter.post('/:id/disable', (req, res) => {
  const result = db.prepare(`
    UPDATE pixbuddy_redemptions SET disabled_at=? WHERE id=? AND disabled_at IS NULL AND claimed_by IS NULL
  `).run(Date.now(), req.params.id);
  if (result.changes) writeAuditLog(req.authUser!, 'PIXBUDDY_CODE_DISABLE', 'pixbuddy_redemption', req.params.id, {}, req.ip || '');
  return result.changes ? res.json({disabled:true}) :
    res.status(409).json({error:'只能作废尚未领取且有效的记录。'});
});
