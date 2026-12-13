import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import bcrypt from 'bcryptjs';

const router = Router();
router.use(authMiddleware);

function verifyAdminPassword(password: string): boolean {
  if (!password) return false;
  const admin = db.prepare("SELECT * FROM users WHERE username = 'admin' LIMIT 1").get() as any;
  if (!admin) return false;
  return bcrypt.compareSync(String(password), admin.password_hash);
}

// Get all machines
router.get('/', (req: AuthRequest, res: Response) => {
  const machines = db.prepare(`
    SELECT m.*,
      COALESCE((SELECT SUM(r.amount) FROM machine_replenishments r WHERE r.machine_id = m.id), 0) as total_replenishments
    FROM machines m
    ORDER BY m.id
  `).all();
  res.json(machines);
});

// Create new machine
router.post('/', (req: AuthRequest, res: Response) => {
  const { name, opening_balance = 0 } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'اسم الماكينة مطلوب' });
  }

  const result = db.prepare(
    'INSERT INTO machines (name, opening_balance, current_balance) VALUES (?, ?, ?)'
  ).run(name, opening_balance, opening_balance);

  const newMachine = db.prepare('SELECT * FROM machines WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(newMachine);
});

// Get single machine with details
router.get('/:id', (req: AuthRequest, res: Response) => {
  const machine = db.prepare(`
    SELECT m.*,
      COALESCE((SELECT SUM(r.amount) FROM machine_replenishments r WHERE r.machine_id = m.id), 0) as total_replenishments
    FROM machines m WHERE m.id = ?
  `).get(req.params.id);
  if (!machine) return res.status(404).json({ error: 'الماكينة غير موجودة' });
  
  const replenishments = db.prepare(
    'SELECT * FROM machine_replenishments WHERE machine_id = ? ORDER BY created_at DESC'
  ).all(req.params.id);
  
  const recentTransactions = db.prepare(
    'SELECT * FROM transactions WHERE machine_id = ? AND status = ? ORDER BY transaction_date DESC LIMIT 20'
  ).all(req.params.id, 'active');
  
  res.json({ machine, replenishments, recentTransactions });
});

// Update machine name and opening balance
router.put('/:id', (req: AuthRequest, res: Response) => {
  const { name, opening_balance } = req.body;
  const machine = db.prepare('SELECT * FROM machines WHERE id = ?').get(req.params.id) as any;
  if (!machine) return res.status(404).json({ error: 'الماكينة غير موجودة' });

  const updateTx = db.transaction(() => {
    if (name && name !== machine.name) {
      db.prepare('INSERT INTO machine_audit (machine_id, field_changed, old_value, new_value, changed_by) VALUES (?, ?, ?, ?, ?)'
      ).run(machine.id, 'name', machine.name, name, req.user!.id);
    }
    if (opening_balance !== undefined && opening_balance !== machine.opening_balance) {
      db.prepare('INSERT INTO machine_audit (machine_id, field_changed, old_value, new_value, changed_by) VALUES (?, ?, ?, ?, ?)'
      ).run(machine.id, 'opening_balance', String(machine.opening_balance), String(opening_balance), req.user!.id);
    }
    
    // Recalculate current balance
    const totalReplenishments = (db.prepare('SELECT COALESCE(SUM(amount),0) as total FROM machine_replenishments WHERE machine_id = ?').get(machine.id) as any).total;
    const totalWithdrawn = machine.total_withdrawn;
    const ob = opening_balance !== undefined ? opening_balance : machine.opening_balance;
    const newBalance = ob + totalReplenishments - totalWithdrawn;
    
    db.prepare(`UPDATE machines SET name = COALESCE(?, name), opening_balance = COALESCE(?, opening_balance), current_balance = ?, updated_at = datetime('now', '+2 hours') WHERE id = ?`
    ).run(name || null, opening_balance !== undefined ? opening_balance : null, newBalance, machine.id);
  });
  updateTx();
  
  const updated = db.prepare('SELECT * FROM machines WHERE id = ?').get(req.params.id);
  res.json(updated);
});

// Add replenishment
router.post('/:id/replenish', (req: AuthRequest, res: Response) => {
  const { amount, notes, source = 'cash', admin_password } = req.body;
  
  if (!verifyAdminPassword(admin_password)) {
    return res.status(403).json({ error: 'كلمة مرور المدير غير صحيحة. عملية شحن الماكينة مخصصة للمدير فقط.' });
  }

  const numAmount = Number(amount);
  if (!numAmount || numAmount <= 0) return res.status(400).json({ error: 'مبلغ الشحن غير صحيح' });
  
  const machine = db.prepare('SELECT * FROM machines WHERE id = ?').get(req.params.id) as any;
  if (!machine) return res.status(404).json({ error: 'الماكينة غير موجودة' });

  const replenishTx = db.transaction(() => {
    db.prepare(
      'INSERT INTO machine_replenishments (machine_id, amount, source, notes, created_by) VALUES (?, ?, ?, ?, ?)'
    ).run(machine.id, numAmount, source, notes || null, req.user!.id);
    
    const newBalance = machine.current_balance + numAmount;
    db.prepare(`UPDATE machines SET current_balance = ?, updated_at = datetime('now', '+2 hours') WHERE id = ?`
    ).run(newBalance, machine.id);
    
    // Audit log
    db.prepare(
      'INSERT INTO machine_audit (machine_id, field_changed, old_value, new_value, changed_by) VALUES (?, ?, ?, ?, ?)'
    ).run(machine.id, 'replenishment', String(machine.current_balance), String(newBalance), req.user!.id);

    // If source is physical cashbox, record outflow from cash drawer
    if (source === 'cash') {
      db.prepare(
        `INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, entry_date, created_by) VALUES ('out', 'machine_replenishment', ?, ?, ?, 'machine_replenishment', datetime('now', '+2 hours'), ?)`
      ).run(numAmount, `شحن ${machine.name}: ${notes || 'شحن رصيد'}`, machine.id, req.user!.id);
    }
  });
  replenishTx();
  
  res.json({ success: true, machine: db.prepare('SELECT * FROM machines WHERE id = ?').get(req.params.id) });
});

// Get machine audit log
router.get('/:id/audit', (req: AuthRequest, res: Response) => {
  const audit = db.prepare(
    'SELECT a.*, u.full_name as changed_by_name FROM machine_audit a LEFT JOIN users u ON a.changed_by = u.id WHERE a.machine_id = ? ORDER BY a.changed_at DESC'
  ).all(req.params.id);
  res.json(audit);
});

export default router;
