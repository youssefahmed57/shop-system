import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authMiddleware);

// Get expenses with filters and pagination
router.get('/', (req: AuthRequest, res: Response) => {
  const { date_from, date_to, category, search, page = '1', limit = '50' } = req.query;
  let whereClauses: string[] = ['1=1'];
  const params: any[] = [];
  
  if (date_from) {
    whereClauses.push('date(expense_date) >= date(?)');
    params.push(date_from);
  }
  if (date_to) {
    whereClauses.push('date(expense_date) <= date(?)');
    params.push(date_to);
  }
  if (category && category !== 'all') {
    whereClauses.push('category = ?');
    params.push(category);
  }
  if (search) {
    whereClauses.push('description LIKE ?');
    params.push(`%${search}%`);
  }
  
  const whereSql = whereClauses.join(' AND ');
  const total = (db.prepare(`SELECT COUNT(*) as total FROM expenses WHERE ${whereSql}`).get(...params) as any).total;
  const totalAmount = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM expenses WHERE ${whereSql}`).get(...params) as any).s;
  
  const pageNum = Math.max(1, parseInt(page as string) || 1);
  const limitNum = Math.max(1, parseInt(limit as string) || 50);
  const offset = (pageNum - 1) * limitNum;

  const expenses = db.prepare(`
    SELECT e.*, u.full_name as created_by_name
    FROM expenses e
    LEFT JOIN users u ON e.created_by = u.id
    WHERE ${whereSql}
    ORDER BY e.expense_date DESC
    LIMIT ${limitNum} OFFSET ${offset}
  `).all(...params);
  
  res.json({ expenses, total, totalAmount, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) });
});

// Add expense
router.post('/', (req: AuthRequest, res: Response) => {
  const { description, amount, category, expense_date } = req.body;
  const numAmount = Number(amount);

  if (!description || !description.trim() || isNaN(numAmount) || numAmount <= 0) {
    return res.status(400).json({ error: 'يرجى إدخال وصف المصروف ومبلغ صحيح' });
  }

  const createExpenseTx = db.transaction(() => {
    const result = db.prepare(
      `INSERT INTO expenses (description, amount, category, expense_date, created_by)
       VALUES (?, ?, ?, COALESCE(?, datetime('now', '+2 hours')), ?)`
    ).run(description.trim(), numAmount, category || 'general', expense_date || null, req.user!.id);
    
    // Also record in cashbox
    db.prepare(
      `INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, entry_date, created_by)
       VALUES ('out', 'expense', ?, ?, ?, 'expense', COALESCE(?, datetime('now', '+2 hours')), ?)`
    ).run(numAmount, description.trim(), result.lastInsertRowid, expense_date || null, req.user!.id);

    return result.lastInsertRowid;
  });
  
  const id = createExpenseTx();
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(id));
});

// Delete expense
router.delete('/:id', (req: AuthRequest, res: Response) => {
  const expense = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!expense) return res.status(404).json({ error: 'المصروف غير موجود' });

  const deleteTx = db.transaction(() => {
    // Delete corresponding cashbox entry if present
    db.prepare(`DELETE FROM cashbox WHERE reference_type = 'expense' AND reference_id = ?`).run(req.params.id);
    db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
  });
  deleteTx();

  res.json({ success: true, message: 'تم حذف المصروف بنجاح' });
});

export default router;
