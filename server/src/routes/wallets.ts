import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authMiddleware);

// Get all wallets
router.get('/', (req: AuthRequest, res: Response) => {
  const wallets = db.prepare(`
    SELECT w.*,
      COALESCE((SELECT COUNT(*) FROM transactions t WHERE t.wallet_id = w.id AND t.status = 'active'), 0) as total_transactions,
      COALESCE((SELECT SUM(t.customer_amount) FROM transactions t WHERE t.wallet_id = w.id AND t.status = 'active'), 0) as total_volume
    FROM wallets w
    ORDER BY w.type, w.id
  `).all();
  res.json(wallets);
});

// Create wallet
router.post('/', (req: AuthRequest, res: Response) => {
  const { type, name, phone_or_handle, balance = 0, notes } = req.body;
  if (!type || !name || !phone_or_handle) {
    return res.status(400).json({ error: 'النوع والاسم ورقم الهاتف أو المعرف مطلوب' });
  }
  if (!['vodafone_cash', 'instapay'].includes(type)) {
    return res.status(400).json({ error: 'نوع المحفظة غير صحيح' });
  }

  const result = db.prepare(`
    INSERT INTO wallets (type, name, phone_or_handle, balance, notes)
    VALUES (?, ?, ?, ?, ?)
  `).run(type, name, phone_or_handle, Number(balance) || 0, notes || null);

  const newWallet = db.prepare('SELECT * FROM wallets WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(newWallet);
});

// Update wallet
router.put('/:id', (req: AuthRequest, res: Response) => {
  const { name, phone_or_handle, notes } = req.body;
  const existing = db.prepare('SELECT * FROM wallets WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'المحفظة / الحساب غير موجود' });

  db.prepare(`
    UPDATE wallets SET
      name = COALESCE(?, name),
      phone_or_handle = COALESCE(?, phone_or_handle),
      notes = COALESCE(?, notes)
    WHERE id = ?
  `).run(name || null, phone_or_handle || null, notes || null, req.params.id);

  const updated = db.prepare('SELECT * FROM wallets WHERE id = ?').get(req.params.id);
  res.json(updated);
});

// Adjust balance
router.post('/:id/adjust', (req: AuthRequest, res: Response) => {
  const { amount, type = 'add', notes } = req.body;
  const numAmount = Number(amount);
  if (!numAmount || numAmount <= 0) return res.status(400).json({ error: 'المبلغ غير صحيح' });

  const existing = db.prepare('SELECT * FROM wallets WHERE id = ?').get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'المحفظة / الحساب غير موجود' });

  const newBalance = type === 'add' ? existing.balance + numAmount : existing.balance - numAmount;
  db.prepare('UPDATE wallets SET balance = ? WHERE id = ?').run(newBalance, req.params.id);

  const updated = db.prepare('SELECT * FROM wallets WHERE id = ?').get(req.params.id);
  res.json(updated);
});

// Get all wallet operations
router.get('/operations/list', (req: AuthRequest, res: Response) => {
  const { op_type, date_from, date_to, search, page = '1', limit = '30' } = req.query;
  let whereClauses: string[] = ['1=1'];
  const params: any[] = [];

  if (op_type && op_type !== 'all') {
    whereClauses.push('wo.op_type = ?');
    params.push(op_type);
  }
  if (date_from) {
    whereClauses.push('date(wo.operation_date) >= date(?)');
    params.push(date_from);
  }
  if (date_to) {
    whereClauses.push('date(wo.operation_date) <= date(?)');
    params.push(date_to);
  }
  if (search) {
    whereClauses.push('(wo.notes LIKE ? OR wo.client_name LIKE ? OR wo.client_phone LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereSql = whereClauses.join(' AND ');
  const total = (db.prepare(`SELECT COUNT(*) as total FROM wallet_operations wo WHERE ${whereSql}`).get(...params) as any).total;
  const totalFees = (db.prepare(`SELECT COALESCE(SUM(fee), 0) as s FROM wallet_operations wo WHERE ${whereSql}`).get(...params) as any).s;

  const pageNum = Math.max(1, parseInt(page as string) || 1);
  const limitNum = Math.max(1, parseInt(limit as string) || 30);
  const offset = (pageNum - 1) * limitNum;

  const operations = db.prepare(`
    SELECT wo.*,
      fw.name as from_wallet_name, fw.phone_or_handle as from_wallet_phone, fw.type as from_wallet_type,
      tw.name as to_wallet_name, tw.phone_or_handle as to_wallet_phone, tw.type as to_wallet_type,
      u.full_name as created_by_name
    FROM wallet_operations wo
    LEFT JOIN wallets fw ON wo.from_wallet_id = fw.id
    LEFT JOIN wallets tw ON wo.to_wallet_id = tw.id
    LEFT JOIN users u ON wo.created_by = u.id
    WHERE ${whereSql}
    ORDER BY wo.operation_date DESC
    LIMIT ${limitNum} OFFSET ${offset}
  `).all(...params);

  res.json({ operations, total, totalFees, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) });
});

// Execute wallet operation (cash out, cash in, wallet to wallet, drawer transfer)
router.post('/operations', (req: AuthRequest, res: Response) => {
  const {
    op_type,
    from_wallet_id,
    to_wallet_id,
    amount,
    fee = 0,
    client_name,
    client_phone,
    notes,
    operation_date
  } = req.body;

  const numAmount = Number(amount);
  const numFee = Number(fee) || 0;

  if (!op_type || isNaN(numAmount) || numAmount <= 0) {
    return res.status(400).json({ error: 'نوع العملية أو المبلغ غير صحيح' });
  }

  const validTypes = ['cash_out', 'cash_in', 'wallet_to_wallet', 'drawer_transfer', 'machine_cash_out'];
  if (!validTypes.includes(op_type)) {
    return res.status(400).json({ error: 'نوع عملية غير صالح' });
  }

  const now = operation_date || new Date(new Date().getTime() + 2 * 60 * 60 * 1000).toISOString().replace('T', ' ').substring(0, 19);

  const executeOp = db.transaction(() => {
    let netAmount = numAmount;

    if (op_type === 'cash_out') {
      // الزبون حول للمحل على محفظة معينة ومحتاج يستلم كاش من الدرج ناقص العمولة
      if (!to_wallet_id) throw new Error('يرجى اختيار المحفظة المستلم عليها');
      const toWallet = db.prepare('SELECT * FROM wallets WHERE id = ?').get(to_wallet_id) as any;
      if (!toWallet) throw new Error('المحفظة غير موجودة');

      netAmount = numAmount - numFee; // المبلغ المسلم للزبون كاش من الدرج

      // 1. زيادة رصيد محفظة المحل بمبلغ التحويل الكامل
      db.prepare('UPDATE wallets SET balance = balance + ? WHERE id = ?').run(numAmount, to_wallet_id);

      // 2. خصم صافي المبلغ المسلم للزبون كاش من الدرج
      const desc = `سحب كاش للزبون: ${client_name || client_phone || ''} (تحويل ${numAmount} ج.م على ${toWallet.name} - عمولة ${numFee} ج.م)`;
      db.prepare(`
        INSERT INTO cashbox (type, category, amount, description, entry_date, created_by)
        VALUES ('out', 'wallet_cash_out', ?, ?, ?, ?)
      `).run(netAmount, desc, now, req.user!.id);

    } else if (op_type === 'cash_in') {
      // الزبون دفع كاش في الدرج والمحل حول له من المحفظة
      if (!from_wallet_id) throw new Error('يرجى اختيار المحفظة المحول منها');
      const fromWallet = db.prepare('SELECT * FROM wallets WHERE id = ?').get(from_wallet_id) as any;
      if (!fromWallet) throw new Error('المحفظة غير موجودة');

      netAmount = numAmount + numFee; // المبلغ المستلم من الزبون كاش في الدرج

      // 1. خصم المبلغ المحول من محفظة المحل
      db.prepare('UPDATE wallets SET balance = balance - ? WHERE id = ?').run(numAmount, from_wallet_id);

      // 2. إضافة المبلغ المستلم كاش + العمولة في الدرج
      const desc = `تحويل كاش من ${fromWallet.name} للزبون ${client_phone || ''} ${client_name || ''} (مبلغ ${numAmount} ج.م + عمولة ${numFee} ج.م)`;
      db.prepare(`
        INSERT INTO cashbox (type, category, amount, description, entry_date, created_by)
        VALUES ('in', 'wallet_cash_in', ?, ?, ?, ?)
      `).run(netAmount, desc, now, req.user!.id);

    } else if (op_type === 'wallet_to_wallet') {
      // تبديل: الزبون دفع من محفظة واستلم على محفظة ثانية
      if (!to_wallet_id || !from_wallet_id) throw new Error('يرجى تحديد المحفظة المستلم عليها والمحفظة المحول منها');
      if (Number(to_wallet_id) === Number(from_wallet_id)) throw new Error('لا يمكن اختيار نفس المحفظة للتبديل');

      const toW = db.prepare('SELECT * FROM wallets WHERE id = ?').get(to_wallet_id) as any;
      const fromW = db.prepare('SELECT * FROM wallets WHERE id = ?').get(from_wallet_id) as any;
      if (!toW || !fromW) throw new Error('إحدى المحافظ غير موجودة');

      netAmount = numAmount - numFee; // المبلغ المحول للزبون من المحفظة الثانية

      // المحفظة المستلم عليها تزيد
      db.prepare('UPDATE wallets SET balance = balance + ? WHERE id = ?').run(numAmount, to_wallet_id);
      // المحفظة المحول منها تنقص
      db.prepare('UPDATE wallets SET balance = balance - ? WHERE id = ?').run(netAmount, from_wallet_id);

    } else if (op_type === 'drawer_transfer') {
      // تسوية وتغذية داخلية بين الدرج والمحفظة بدون عمولة
      const { direction, wallet_id } = req.body;
      const targetW = db.prepare('SELECT * FROM wallets WHERE id = ?').get(wallet_id) as any;
      if (!targetW) throw new Error('المحفظة المحددة غير موجودة');

      if (direction === 'to_drawer') {
        // سحب كاش من المحفظة ووضعه في الدرج
        db.prepare('UPDATE wallets SET balance = balance - ? WHERE id = ?').run(numAmount, wallet_id);
        db.prepare(`
          INSERT INTO cashbox (type, category, amount, description, entry_date, created_by)
          VALUES ('in', 'drawer_transfer', ?, ?, ?, ?)
        `).run(numAmount, `توريد كاش للدرج من محفظة: ${targetW.name}`, now, req.user!.id);
      } else {
        // أخذ كاش من الدرج وتغذية المحفظة
        db.prepare('UPDATE wallets SET balance = balance + ? WHERE id = ?').run(numAmount, wallet_id);
        db.prepare(`
          INSERT INTO cashbox (type, category, amount, description, entry_date, created_by)
          VALUES ('out', 'drawer_transfer', ?, ?, ?, ?)
        `).run(numAmount, `تغذية محفظة: ${targetW.name} من درج الكاش`, now, req.user!.id);
      }
    } else if (op_type === 'machine_cash_out') {
      // الزبون حول على الماكينة واستلم كاش من الدرج
      const { machine_id } = req.body;
      if (!machine_id) throw new Error('يرجى اختيار الماكينة المستلم عليها');
      const machine = db.prepare('SELECT * FROM machines WHERE id = ?').get(machine_id) as any;
      if (!machine) throw new Error('الماكينة غير موجودة');

      netAmount = numAmount - numFee; // الكاش المسلم للزبون من الدرج

      // 1. زيادة رصيد الماكينة (الزبون حول عليها)
      db.prepare(`UPDATE machines SET current_balance = current_balance + ?, updated_at = datetime('now', '+2 hours') WHERE id = ?`).run(numAmount, machine_id);

      // 2. خصم الكاش المسلم للزبون من الدرج (المبلغ ناقص العمولة)
      const desc = `سحب كاش للزبون مقابل تحويل على ${machine.name}: ${client_name || client_phone || ''} - عمولة ${numFee} ج.م`;
      db.prepare(`
        INSERT INTO cashbox (type, category, amount, description, entry_date, created_by)
        VALUES ('out', 'machine_cash_out', ?, ?, ?, ?)
      `).run(netAmount, desc, now, req.user!.id);
    }

    // Record the operation
    const result = db.prepare(`
      INSERT INTO wallet_operations (
        op_type, from_wallet_id, to_wallet_id, amount, fee, net_amount,
        client_name, client_phone, notes, operation_date, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      op_type,
      from_wallet_id ? Number(from_wallet_id) : null,
      to_wallet_id ? Number(to_wallet_id) : null,
      numAmount,
      numFee,
      netAmount,
      client_name || null,
      client_phone || null,
      notes || null,
      now,
      req.user!.id
    );

    return result.lastInsertRowid;
  });

  try {
    const opId = executeOp();
    const op = db.prepare('SELECT * FROM wallet_operations WHERE id = ?').get(opId);
    res.status(201).json(op);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'فشلت معالجة عملية المحفظة' });
  }
});

// Delete wallet
router.delete('/:id', (req: AuthRequest, res: Response) => {
  const hasTransactions = db.prepare('SELECT COUNT(*) as cnt FROM transactions WHERE wallet_id = ?').get(req.params.id) as any;
  if (hasTransactions && hasTransactions.cnt > 0) {
    return res.status(400).json({ error: 'لا يمكن حذف المحفظة لوجود معاملات مسجلة عليها' });
  }

  db.prepare('DELETE FROM wallets WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

export default router;
