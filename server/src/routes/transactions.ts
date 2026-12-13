import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authMiddleware);

export const SERVICE_TYPES = [
  'mobile_recharge',
  'vodafone_cash',
  'instapay',
  'visa',
  'electricity',
  'water',
  'gas',
  'other'
];

export const PAYMENT_METHODS = [
  'cash',
  'vodafone_cash',
  'instapay',
  'visa',
  'other'
];

// Get transactions summary / stats
router.get('/stats', (req: AuthRequest, res: Response) => {
  const { date_from, date_to, machine_id } = req.query;
  let query = `
    SELECT
      COUNT(*) as count,
      COALESCE(SUM(customer_amount), 0) as total_customer_amount,
      COALESCE(SUM(machine_amount), 0) as total_machine_amount,
      COALESCE(SUM(net_profit), 0) as total_profit
    FROM transactions WHERE status = 'active'
  `;
  const params: any[] = [];
  if (date_from) {
    query += ' AND date(transaction_date) >= date(?)';
    params.push(date_from);
  }
  if (date_to) {
    query += ' AND date(transaction_date) <= date(?)';
    params.push(date_to);
  }
  if (machine_id) {
    query += ' AND machine_id = ?';
    params.push(machine_id);
  }

  const stats = db.prepare(query).get(...params);
  res.json(stats);
});

// Get transactions with filters and pagination
router.get('/', (req: AuthRequest, res: Response) => {
  const { machine_id, service_type, payment_method, wallet_id, is_collected, date_from, date_to, status, page = '1', limit = '50', search } = req.query;
  
  let query = `
    SELECT t.*, m.name as machine_name, u.full_name as created_by_name, w.name as wallet_name, w.phone_or_handle as wallet_phone
    FROM transactions t
    JOIN machines m ON t.machine_id = m.id
    LEFT JOIN users u ON t.created_by = u.id
    LEFT JOIN wallets w ON t.wallet_id = w.id
    WHERE 1=1
  `;
  const params: any[] = [];
  
  if (machine_id) { query += ' AND t.machine_id = ?'; params.push(machine_id); }
  if (service_type) { query += ' AND t.service_type = ?'; params.push(service_type); }
  if (payment_method) { query += ' AND t.payment_method = ?'; params.push(payment_method); }
  if (wallet_id) { query += ' AND t.wallet_id = ?'; params.push(wallet_id); }
  if (is_collected !== undefined && is_collected !== '') {
    query += ' AND t.is_collected = ?';
    params.push(Number(is_collected));
  }
  if (date_from) { query += ' AND date(t.transaction_date) >= date(?)'; params.push(date_from); }
  if (date_to) { query += ' AND date(t.transaction_date) <= date(?)'; params.push(date_to); }
  if (status) {
    if (status !== 'all') {
      query += ' AND t.status = ?';
      params.push(status);
    }
  } else {
    query += " AND t.status != 'cancelled'";
  }
  if (search) {
    query += ' AND (t.notes LIKE ? OR t.service_type LIKE ? OR m.name LIKE ? OR t.debtor_name LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  
  const countQuery = `SELECT COUNT(*) as total FROM transactions t JOIN machines m ON t.machine_id = m.id WHERE 1=1` +
    (machine_id ? ' AND t.machine_id = ?' : '') +
    (service_type ? ' AND t.service_type = ?' : '') +
    (payment_method ? ' AND t.payment_method = ?' : '') +
    (wallet_id ? ' AND t.wallet_id = ?' : '') +
    (is_collected !== undefined && is_collected !== '' ? ' AND t.is_collected = ?' : '') +
    (date_from ? ' AND date(t.transaction_date) >= date(?)' : '') +
    (date_to ? ' AND date(t.transaction_date) <= date(?)' : '') +
    (status && status !== 'all' ? ' AND t.status = ?' : (!status ? " AND t.status != 'cancelled'" : '')) +
    (search ? ' AND (t.notes LIKE ? OR t.service_type LIKE ? OR m.name LIKE ? OR t.debtor_name LIKE ?)' : '');

  const total = (db.prepare(countQuery).get(...params) as any).total;
  
  query += ' ORDER BY t.transaction_date DESC';
  const pageNum = Math.max(1, parseInt(page as string) || 1);
  const limitNum = Math.max(1, parseInt(limit as string) || 50);
  query += ` LIMIT ${limitNum} OFFSET ${(pageNum - 1) * limitNum}`;
  
  const transactions = db.prepare(query).all(...params);
  res.json({ transactions, total, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) });
});

// Create transaction
router.post('/', (req: AuthRequest, res: Response) => {
  const {
    service_type,
    machine_id,
    customer_amount,
    machine_amount,
    payment_method = 'cash',
    notes,
    transaction_date,
    is_collected = 1,
    debtor_name,
    wallet_id
  } = req.body;
  
  const cAmount = Number(customer_amount);
  const mAmount = Number(machine_amount);
  const mId = Number(machine_id);
  const payMethod = PAYMENT_METHODS.includes(payment_method) ? payment_method : 'cash';
  const collectedStatus = Number(is_collected) === 0 ? 0 : 1;

  if (!service_type || !mId || isNaN(cAmount) || isNaN(mAmount)) {
    return res.status(400).json({ error: 'بيانات ناقصة أو غير صحيحة' });
  }
  if (!SERVICE_TYPES.includes(service_type)) {
    return res.status(400).json({ error: 'نوع خدمة غير صحيح' });
  }

  // Duplicate submission protection (prevent double-clicks within 3 seconds)
  const recentDuplicate = db.prepare(`
    SELECT id FROM transactions
    WHERE machine_id = ? AND service_type = ? AND customer_amount = ? AND machine_amount = ?
      AND created_by = ? AND status = 'active'
      AND datetime(created_at) >= datetime('now', '-3 seconds', '+2 hours')
  `).get(mId, service_type, cAmount, mAmount, req.user!.id);

  if (recentDuplicate) {
    return res.status(409).json({ error: 'تم إرسال نفس المعاملة منذ لحظات. تم منع التكرار.' });
  }
  
  const machine = db.prepare('SELECT * FROM machines WHERE id = ?').get(mId) as any;
  if (!machine) return res.status(404).json({ error: 'الماكينة غير موجودة' });
  
  const netProfit = cAmount - mAmount;
  const txDate = transaction_date || new Date(new Date().getTime() + 2 * 60 * 60 * 1000).toISOString().replace('T', ' ').substring(0, 19);
  
  const createTx = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, payment_method, notes, transaction_date, created_by, is_collected, debtor_name, wallet_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(service_type, mId, cAmount, mAmount, netProfit, payMethod, notes || null, txDate, req.user!.id, collectedStatus, debtor_name || null, wallet_id ? Number(wallet_id) : null);
    
    const newTxId = result.lastInsertRowid;

    // Update machine balance and stats (machine deducted immediately)
    db.prepare(`
      UPDATE machines SET
        current_balance = current_balance - ?,
        total_withdrawn = total_withdrawn + ?,
        total_profit = total_profit + ?,
        total_transactions = total_transactions + 1,
        updated_at = datetime('now', '+2 hours')
      WHERE id = ?
    `).run(mAmount, mAmount, netProfit, mId);

    // Only record inflow if already collected!
    if (collectedStatus === 1) {
      if (payMethod === 'cash') {
        db.prepare(`
          INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, entry_date, created_by)
          VALUES ('in', 'transaction_cash', ?, ?, ?, 'transaction', ?, ?)
        `).run(cAmount, `تحصيل نقدي: ${service_type} (معاملة #${newTxId})`, newTxId, txDate, req.user!.id);
      } else if (wallet_id) {
        db.prepare('UPDATE wallets SET balance = balance + ? WHERE id = ?').run(cAmount, Number(wallet_id));
      }
    }
    
    return newTxId;
  });
  
  const id = createTx();
  const transaction = db.prepare('SELECT t.*, m.name as machine_name, w.name as wallet_name FROM transactions t JOIN machines m ON t.machine_id = m.id LEFT JOIN wallets w ON t.wallet_id = w.id WHERE t.id = ?').get(id);
  res.status(201).json(transaction);
});

// Collect a deferred/uncollected transaction
router.post('/:id/collect', (req: AuthRequest, res: Response) => {
  const { payment_method = 'cash', wallet_id, notes } = req.body;
  const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(req.params.id) as any;
  if (!tx) return res.status(404).json({ error: 'المعاملة غير موجودة' });
  if (tx.status === 'cancelled') return res.status(400).json({ error: 'لا يمكن تحصيل معاملة ملغية' });
  if (tx.is_collected === 1) return res.status(400).json({ error: 'المعاملة محصّلة بالفعل' });

  const payMethod = PAYMENT_METHODS.includes(payment_method) ? payment_method : 'cash';
  const now = new Date(new Date().getTime() + 2 * 60 * 60 * 1000).toISOString().replace('T', ' ').substring(0, 19);

  const collectTx = db.transaction(() => {
    db.prepare(`
      UPDATE transactions SET
        is_collected = 1,
        collected_at = ?,
        payment_method = ?,
        wallet_id = ?,
        notes = ?
      WHERE id = ?
    `).run(
      now,
      payMethod,
      wallet_id ? Number(wallet_id) : null,
      notes ? (tx.notes ? `${tx.notes} | تحصيل: ${notes}` : `تحصيل: ${notes}`) : tx.notes,
      tx.id
    );

    if (payMethod === 'cash') {
      db.prepare(`
        INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, entry_date, created_by)
        VALUES ('in', 'transaction_cash', ?, ?, ?, 'transaction', ?, ?)
      `).run(tx.customer_amount, `تحصيل شحن آجل: ${tx.service_type} (${tx.debtor_name || 'بدون اسم'})`, tx.id, now, req.user!.id);
    } else if (wallet_id) {
      db.prepare('UPDATE wallets SET balance = balance + ? WHERE id = ?').run(tx.customer_amount, Number(wallet_id));
    }
  });

  collectTx();
  const updated = db.prepare('SELECT t.*, m.name as machine_name, w.name as wallet_name FROM transactions t JOIN machines m ON t.machine_id = m.id LEFT JOIN wallets w ON t.wallet_id = w.id WHERE t.id = ?').get(tx.id);
  res.json(updated);
});

// Update transaction
router.post('/:id', (req: AuthRequest, res: Response) => {
  res.status(405).json({ error: 'Use PUT to update transaction' });
});

router.put('/:id', (req: AuthRequest, res: Response) => {
  const { service_type, machine_id, customer_amount, machine_amount, payment_method, notes, transaction_date } = req.body;
  
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ?').get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'المعاملة غير موجودة' });
  if (existing.status === 'cancelled') return res.status(400).json({ error: 'لا يمكن تعديل معاملة ملغية' });
  
  const updateTx = db.transaction(() => {
    // Reverse old machine effect
    db.prepare(`
      UPDATE machines SET
        current_balance = current_balance + ?,
        total_withdrawn = total_withdrawn - ?,
        total_profit = total_profit - ?,
        total_transactions = total_transactions - 1,
        updated_at = datetime('now', '+2 hours')
      WHERE id = ?
    `).run(existing.machine_amount, existing.machine_amount, existing.net_profit, existing.machine_id);

    // Reverse old physical cashbox entry if present
    db.prepare("DELETE FROM cashbox WHERE reference_type = 'transaction' AND reference_id = ?").run(existing.id);
    
    const newMachineId = machine_id !== undefined ? Number(machine_id) : existing.machine_id;
    const newCustomerAmount = customer_amount !== undefined ? Number(customer_amount) : existing.customer_amount;
    const newMachineAmount = machine_amount !== undefined ? Number(machine_amount) : existing.machine_amount;
    const newNetProfit = newCustomerAmount - newMachineAmount;
    const newPayMethod = payment_method !== undefined
      ? (PAYMENT_METHODS.includes(payment_method) ? payment_method : 'cash')
      : (existing.payment_method || 'cash');
    const newTxDate = transaction_date || existing.transaction_date;
    const newServiceType = service_type || existing.service_type;
    
    db.prepare(`
      UPDATE transactions SET
        service_type = ?,
        machine_id = ?,
        customer_amount = ?,
        machine_amount = ?,
        net_profit = ?,
        payment_method = ?,
        notes = COALESCE(?, notes),
        transaction_date = ?
      WHERE id = ?
    `).run(newServiceType, newMachineId, newCustomerAmount, newMachineAmount, newNetProfit, newPayMethod, notes || null, newTxDate, existing.id);
    
    // Apply new machine effect
    db.prepare(`
      UPDATE machines SET
        current_balance = current_balance - ?,
        total_withdrawn = total_withdrawn + ?,
        total_profit = total_profit + ?,
        total_transactions = total_transactions + 1,
        updated_at = datetime('now', '+2 hours')
      WHERE id = ?
    `).run(newMachineAmount, newMachineAmount, newNetProfit, newMachineId);

    // If new payment method is physical cash, insert updated cashbox entry
    if (newPayMethod === 'cash') {
      db.prepare(`
        INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, entry_date, created_by)
        VALUES ('in', 'transaction_cash', ?, ?, ?, 'transaction', ?, ?)
      `).run(newCustomerAmount, `تحصيل نقدي: ${newServiceType} (معاملة #${existing.id})`, existing.id, newTxDate, req.user!.id);
    }
  });
  updateTx();
  
  res.json(db.prepare('SELECT t.*, m.name as machine_name FROM transactions t JOIN machines m ON t.machine_id = m.id WHERE t.id = ?').get(req.params.id));
});

// Cancel transaction
router.post('/:id/cancel', (req: AuthRequest, res: Response) => {
  const { reason } = req.body;
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ?').get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'المعاملة غير موجودة' });
  if (existing.status === 'cancelled') return res.status(400).json({ error: 'المعاملة ملغية بالفعل' });
  
  const cancelTx = db.transaction(() => {
    db.prepare(`UPDATE transactions SET status = 'cancelled', cancel_reason = ?, cancelled_at = datetime('now', '+2 hours'), cancelled_by = ? WHERE id = ?`
    ).run(reason || null, req.user!.id, existing.id);
    
    // Reverse machine effect
    db.prepare(`
      UPDATE machines SET
        current_balance = current_balance + ?,
        total_withdrawn = total_withdrawn - ?,
        total_profit = total_profit - ?,
        total_transactions = total_transactions - 1,
        updated_at = datetime('now', '+2 hours')
      WHERE id = ?
    `).run(existing.machine_amount, existing.machine_amount, existing.net_profit, existing.machine_id);

    // Reverse physical cashbox entry if present
    db.prepare("DELETE FROM cashbox WHERE reference_type = 'transaction' AND reference_id = ?").run(existing.id);
  });
  cancelTx();
  
  res.json({ success: true, message: 'تم إلغاء المعاملة واسترجاع الرصيد بنجاح' });
});

export default router;
