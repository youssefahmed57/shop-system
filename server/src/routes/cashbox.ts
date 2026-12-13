import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authMiddleware);

// Get cashbox entries and overall drawer balance
router.get('/', (req: AuthRequest, res: Response) => {
  const { date_from, date_to, category, type, search, page = '1', limit = '50' } = req.query;
  let whereClauses: string[] = ['1=1'];
  const params: any[] = [];
  
  if (date_from) {
    whereClauses.push('date(entry_date) >= date(?)');
    params.push(date_from);
  }
  if (date_to) {
    whereClauses.push('date(entry_date) <= date(?)');
    params.push(date_to);
  }
  if (category && category !== 'all') {
    whereClauses.push('category = ?');
    params.push(category);
  }
  if (type && type !== 'all') {
    whereClauses.push('type = ?');
    params.push(type);
  }
  if (search) {
    whereClauses.push('description LIKE ?');
    params.push(`%${search}%`);
  }
  
  const whereSql = whereClauses.join(' AND ');

  // Total matching records
  const total = (db.prepare(`SELECT COUNT(*) as total FROM cashbox WHERE ${whereSql}`).get(...params) as any).total;
  
  // Total in and out for current filter
  const filterIn = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE ${whereSql} AND type = 'in'`).get(...params) as any).s;
  const filterOut = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE ${whereSql} AND type = 'out'`).get(...params) as any).s;

  // Lifetime drawer balance (all-time in minus out)
  const lifetimeIn = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'in'`).get() as any).s;
  const lifetimeOut = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'out'`).get() as any).s;
  const currentDrawerBalance = lifetimeIn - lifetimeOut;
  
  const pageNum = Math.max(1, parseInt(page as string) || 1);
  const limitNum = Math.max(1, parseInt(limit as string) || 50);
  const offset = (pageNum - 1) * limitNum;

  const entriesQuery = `
    SELECT c.*, u.full_name as created_by_name
    FROM cashbox c
    LEFT JOIN users u ON c.created_by = u.id
    WHERE ${whereSql}
    ORDER BY c.entry_date DESC
    LIMIT ${limitNum} OFFSET ${offset}
  `;
  const entries = db.prepare(entriesQuery).all(...params);
  
  res.json({
    entries,
    total,
    totalIn: filterIn,
    totalOut: filterOut,
    balance: filterIn - filterOut,
    drawerBalance: currentDrawerBalance,
    page: pageNum,
    limit: limitNum,
    pages: Math.ceil(total / limitNum)
  });
});

// Add manual cashbox entry
router.post('/', (req: AuthRequest, res: Response) => {
  const { type, category, amount, description, entry_date } = req.body;
  const numAmount = Number(amount);

  if (!type || !category || isNaN(numAmount) || numAmount <= 0 || !description) {
    return res.status(400).json({ error: 'بيانات الحركة النقدية ناقصة أو غير صحيحة' });
  }

  if (type !== 'in' && type !== 'out') {
    return res.status(400).json({ error: 'نوع الحركة يجب أن يكون إيداع (in) أو سحب (out)' });
  }
  
  const result = db.prepare(`
    INSERT INTO cashbox (type, category, amount, description, entry_date, created_by)
    VALUES (?, ?, ?, ?, COALESCE(?, datetime('now', '+2 hours')), ?)
  `).run(type, category, numAmount, description.trim(), entry_date || null, req.user!.id);
  
  res.status(201).json(db.prepare('SELECT * FROM cashbox WHERE id = ?').get(result.lastInsertRowid));
});

// Cashbox reconciliation (جرد ومطابقة الخزينة)
router.post('/reconcile', (req: AuthRequest, res: Response) => {
  const { actual_amount, notes } = req.body;
  const numActual = Number(actual_amount);

  if (isNaN(numActual) || numActual < 0) {
    return res.status(400).json({ error: 'يرجى إدخال الرصيد الفعلي بعد الجرد بشكل صحيح' });
  }

  // Lifetime drawer balance (all-time in minus out)
  const lifetimeIn = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'in'`).get() as any).s;
  const lifetimeOut = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'out'`).get() as any).s;
  const systemBalance = lifetimeIn - lifetimeOut;
  const difference = numActual - systemBalance;

  let entryId: number | null = null;
  if (difference !== 0) {
    const isSurplus = difference > 0;
    const type = isSurplus ? 'in' : 'out';
    const amount = Math.abs(difference);
    const desc = isSurplus
      ? `تسوية جرد الخزينة (فائض نقدي: +${amount} ج.م)${notes ? ' - ' + notes : ''}`
      : `تسوية جرد الخزينة (عجز نقدي: -${amount} ج.م)${notes ? ' - ' + notes : ''}`;

    const result = db.prepare(`
      INSERT INTO cashbox (type, category, amount, description, entry_date, created_by)
      VALUES (?, 'reconciliation', ?, ?, datetime('now', '+2 hours'), ?)
    `).run(type, amount, desc, req.user!.id);
    entryId = result.lastInsertRowid;
  }

  res.json({
    success: true,
    system_balance: systemBalance,
    actual_amount: numActual,
    difference,
    status: difference === 0 ? 'matching' : difference > 0 ? 'surplus' : 'deficit',
    message: difference === 0 ? 'الرصيد الفعلي مطابق تماماً للرصيد المسجل' : `تمت تسوية الفارق بنجاح (${difference > 0 ? 'فائض' : 'عجز'} ${Math.abs(difference)} ج.م)`,
    entry_id: entryId
  });
});

export default router;
