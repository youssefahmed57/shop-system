import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { autoAccrueAllDailyFees } from './loans';

const router = Router();
router.use(authMiddleware);

// Get all customers with balances and loans summary
router.get('/', (req: AuthRequest, res: Response) => {
  try { autoAccrueAllDailyFees(); } catch {}

  const { search } = req.query;
  let query = `
    SELECT c.*,
      COALESCE((SELECT SUM(l.remaining_principal + l.accrued_fees) FROM loans l WHERE l.customer_id = c.id AND l.status = 'active'), 0) as total_outstanding,
      COALESCE((SELECT SUM(l.remaining_principal) FROM loans l WHERE l.customer_id = c.id AND l.status = 'active'), 0) as total_principal,
      COALESCE((SELECT SUM(l.accrued_fees) FROM loans l WHERE l.customer_id = c.id AND l.status = 'active'), 0) as total_fees,
      COALESCE((SELECT MAX(p.payment_date) FROM loan_payments p WHERE p.customer_id = c.id), NULL) as last_payment_date,
      (SELECT COUNT(*) FROM loans l WHERE l.customer_id = c.id AND l.status = 'active') as active_loans
    FROM customers c
  `;
  const params: any[] = [];
  if (search) {
    query += ' WHERE c.name LIKE ? OR c.phone LIKE ?';
    params.push(`%${search}%`, `%${search}%`);
  }
  query += ' ORDER BY total_outstanding DESC, c.name ASC';
  res.json(db.prepare(query).all(...params));
});

// Get single customer with loans and payments history
router.get('/:id', (req: AuthRequest, res: Response) => {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!customer) return res.status(404).json({ error: 'العميل غير موجود' });
  
  const loans = db.prepare('SELECT * FROM loans WHERE customer_id = ? ORDER BY created_at DESC').all(req.params.id);
  const payments = db.prepare('SELECT * FROM loan_payments WHERE customer_id = ? ORDER BY payment_date DESC').all(req.params.id);
  
  res.json({ customer, loans, payments });
});

// Create customer
router.post('/', (req: AuthRequest, res: Response) => {
  const { name, phone, notes } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'اسم العميل مطلوب' });
  
  const result = db.prepare('INSERT INTO customers (name, phone, notes) VALUES (?, ?, ?)').run(
    name.trim(),
    phone ? phone.trim() : null,
    notes ? notes.trim() : null
  );
  res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ?').get(result.lastInsertRowid));
});

// Update customer
router.put('/:id', (req: AuthRequest, res: Response) => {
  const { name, phone, notes } = req.body;
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'العميل غير موجود' });

  db.prepare('UPDATE customers SET name = COALESCE(?, name), phone = COALESCE(?, phone), notes = COALESCE(?, notes) WHERE id = ?'
  ).run(name ? name.trim() : null, phone ? phone.trim() : null, notes !== undefined ? notes : null, req.params.id);

  res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id));
});

// Delete customer if has no active loans
router.delete('/:id', (req: AuthRequest, res: Response) => {
  const activeLoans = db.prepare("SELECT COUNT(*) as count FROM loans WHERE customer_id = ? AND status = 'active'").get(req.params.id) as any;
  if (activeLoans && activeLoans.count > 0) {
    return res.status(400).json({ error: 'لا يمكن حذف عميل لديه سلف نشطة غير مسددة' });
  }

  const deleteTx = db.transaction(() => {
    db.prepare('DELETE FROM fee_accruals WHERE loan_id IN (SELECT id FROM loans WHERE customer_id = ?)').run(req.params.id);
    db.prepare('DELETE FROM loan_payments WHERE customer_id = ?').run(req.params.id);
    db.prepare('DELETE FROM loans WHERE customer_id = ?').run(req.params.id);
    db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
  });
  deleteTx();

  res.json({ success: true, message: 'تم حذف العميل بنجاح' });
});

export default router;
