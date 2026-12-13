import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import dayjs from 'dayjs';
import bcrypt from 'bcryptjs';

const router = Router();
router.use(authMiddleware);

function verifyAdminPassword(password: string): boolean {
  if (!password) return false;
  const admin = db.prepare("SELECT * FROM users WHERE username = 'admin' LIMIT 1").get() as any;
  if (!admin) return false;
  return bcrypt.compareSync(String(password), admin.password_hash);
}

// Calculate daily fee for a loan
export function calculateDailyFee(loan: any): number {
  const basis = loan.fee_basis === 'remaining' ? Number(loan.remaining_principal) : Number(loan.original_amount);
  if (loan.daily_fee_type === 'percentage') {
    return (basis * Number(loan.daily_fee_value)) / 100;
  }
  return Number(loan.daily_fee_value);
}

/**
 * Automatically accrues daily fees for all active loans.
 * Checks every elapsed day between fee_start_date and today.
 * Prevents duplicates via fee_accruals UNIQUE(loan_id, accrual_date).
 * This runs automatically on server start, scheduled intervals, and queries.
 */
export function autoAccrueAllDailyFees(): { totalAccruedCount: number; affectedLoans: number } {
  const today = dayjs().format('YYYY-MM-DD');
  const activeLoans = db.prepare(`
    SELECT * FROM loans
    WHERE status = 'active' AND daily_fee_value > 0 AND fee_start_date <= ?
  `).all(today) as any[];

  let totalAccruedCount = 0;
  let affectedLoans = 0;

  const runAccrual = db.transaction(() => {
    for (const loan of activeLoans) {
      let currentDate = dayjs(loan.fee_start_date);
      const endDate = dayjs(today);
      let loanDaysAccrued = 0;
      let addedFeeTotal = 0;

      // Safety limit: max 730 days to avoid infinite loops on invalid dates
      let safetyCount = 0;
      while ((currentDate.isBefore(endDate) || currentDate.isSame(endDate, 'day')) && safetyCount < 730) {
        const dateStr = currentDate.format('YYYY-MM-DD');
        
        // Check if already accrued for this loan on this date
        const existing = db.prepare('SELECT id FROM fee_accruals WHERE loan_id = ? AND accrual_date = ?').get(loan.id, dateStr);
        if (!existing) {
          const dailyFee = calculateDailyFee(loan);
          if (dailyFee > 0) {
            const basis = loan.fee_basis === 'remaining' ? loan.remaining_principal : loan.original_amount;
            db.prepare('INSERT INTO fee_accruals (loan_id, accrual_date, fee_amount, basis_amount) VALUES (?, ?, ?, ?)')
              .run(loan.id, dateStr, dailyFee, basis);
            addedFeeTotal += dailyFee;
            loanDaysAccrued++;
            totalAccruedCount++;
          }
        }

        currentDate = currentDate.add(1, 'day');
        safetyCount++;
      }

      if (loanDaysAccrued > 0 && addedFeeTotal > 0) {
        db.prepare(`UPDATE loans SET accrued_fees = accrued_fees + ?, updated_at = datetime('now', '+2 hours') WHERE id = ?`)
          .run(addedFeeTotal, loan.id);
        affectedLoans++;
      }
    }
  });

  runAccrual();
  return { totalAccruedCount, affectedLoans };
}

// Get all loans with customer info
router.get('/', (req: AuthRequest, res: Response) => {
  // Always auto-accrue before returning loans
  try { autoAccrueAllDailyFees(); } catch {}

  const { status, customer_id, search } = req.query;
  let query = `
    SELECT l.*, c.name as customer_name, c.phone as customer_phone
    FROM loans l JOIN customers c ON l.customer_id = c.id
    WHERE 1=1
  `;
  const params: any[] = [];
  if (status && status !== 'all') { query += ' AND l.status = ?'; params.push(status); }
  if (customer_id) { query += ' AND l.customer_id = ?'; params.push(customer_id); }
  if (search) {
    query += ' AND (c.name LIKE ? OR c.phone LIKE ? OR l.notes LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  query += ' ORDER BY l.created_at DESC';
  res.json(db.prepare(query).all(...params));
});

// Summary totals for loans
router.get('/summary', (req: AuthRequest, res: Response) => {
  try { autoAccrueAllDailyFees(); } catch {}

  const summary = db.prepare(`
    SELECT
      COUNT(CASE WHEN status = 'active' THEN 1 END) as active_count,
      COUNT(CASE WHEN status = 'paid' THEN 1 END) as paid_count,
      COALESCE(SUM(CASE WHEN status = 'active' THEN remaining_principal END), 0) as total_active_principal,
      COALESCE(SUM(CASE WHEN status = 'active' THEN accrued_fees END), 0) as total_active_fees,
      COALESCE(SUM(CASE WHEN status = 'active' THEN remaining_principal + accrued_fees END), 0) as total_outstanding,
      COALESCE(SUM(total_paid), 0) as total_collected
    FROM loans
  `).get();
  res.json(summary);
});

// Get single loan
router.get('/:id', (req: AuthRequest, res: Response) => {
  const loan = db.prepare(`
    SELECT l.*, c.name as customer_name, c.phone as customer_phone
    FROM loans l JOIN customers c ON l.customer_id = c.id
    WHERE l.id = ?
  `).get(req.params.id);
  if (!loan) return res.status(404).json({ error: 'السلفة غير موجودة' });
  
  const payments = db.prepare('SELECT * FROM loan_payments WHERE loan_id = ? ORDER BY payment_date DESC').all(req.params.id);
  const accruals = db.prepare('SELECT * FROM fee_accruals WHERE loan_id = ? ORDER BY accrual_date DESC').all(req.params.id);
  
  res.json({ loan, payments, accruals });
});

// Create loan
router.post('/', (req: AuthRequest, res: Response) => {
  const {
    customer_id,
    original_amount,
    daily_fee_type,
    daily_fee_value,
    fee_basis,
    fee_start_date,
    loan_start_date,
    notes,
    admin_password
  } = req.body;
  
  if (!verifyAdminPassword(admin_password)) {
    return res.status(403).json({ error: 'كلمة مرور المدير غير صحيحة. عملية صرف السلفة مخصصة للمدير فقط.' });
  }

  const custId = Number(customer_id);
  const origAmount = Number(original_amount);
  const feeVal = Number(daily_fee_value) || 0;

  if (!custId || isNaN(origAmount) || origAmount <= 0) {
    return res.status(400).json({ error: 'بيانات السلفة ناقصة أو غير صحيحة' });
  }

  const customer = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(custId) as any;
  if (!customer) return res.status(404).json({ error: 'العميل غير موجود' });
  
  const today = dayjs().format('YYYY-MM-DD');
  
  const createTx = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO loans (
        customer_id, original_amount, remaining_principal,
        daily_fee_type, daily_fee_value, fee_basis,
        fee_start_date, loan_start_date, notes
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      custId,
      origAmount,
      origAmount,
      daily_fee_type || 'fixed',
      feeVal,
      fee_basis || 'original',
      fee_start_date || today,
      loan_start_date || today,
      notes || null
    );
    
    // Record cashbox outflow
    db.prepare(
      `INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, entry_date, created_by)
       VALUES ('out', 'loan_disbursement', ?, ?, ?, 'loan', datetime('now', '+2 hours'), ?)`
    ).run(origAmount, `صرف سلفة للعميل: ${customer.name}`, result.lastInsertRowid, req.user!.id);

    return result.lastInsertRowid;
  });

  const loanId = createTx();
  const newLoan = db.prepare(`
    SELECT l.*, c.name as customer_name, c.phone as customer_phone
    FROM loans l JOIN customers c ON l.customer_id = c.id
    WHERE l.id = ?
  `).get(loanId);

  res.status(201).json(newLoan);
});

// Record payment
router.post('/:id/pay', (req: AuthRequest, res: Response) => {
  const { total_payment, principal_portion, fee_portion, payment_method = 'cash', payment_date, notes, admin_password } = req.body;
  
  if (!verifyAdminPassword(admin_password)) {
    return res.status(403).json({ error: 'كلمة مرور المدير غير صحيحة. عملية سداد السلفة مخصصة للمدير فقط.' });
  }

  const payTotal = Number(total_payment);
  const payMethod = ['cash', 'vodafone_cash', 'instapay', 'visa', 'other'].includes(payment_method) ? payment_method : 'cash';
  
  if (isNaN(payTotal) || payTotal <= 0) {
    return res.status(400).json({ error: 'مبلغ السداد غير صحيح' });
  }
  
  const loan = db.prepare(`
    SELECT l.*, c.name as customer_name
    FROM loans l JOIN customers c ON l.customer_id = c.id
    WHERE l.id = ?
  `).get(req.params.id) as any;

  if (!loan) return res.status(404).json({ error: 'السلفة غير موجودة' });
  if (loan.status === 'paid') return res.status(400).json({ error: 'السلفة مسددة بالكامل بالفعل' });
  
  const payTx = db.transaction(() => {
    const pDate = payment_date || dayjs().format('YYYY-MM-DD HH:mm:ss');
    let pPrincipal = Number(principal_portion);
    let pFee = Number(fee_portion);

    // If portions not explicitly specified, auto-distribute: first fees, then principal
    if (isNaN(pPrincipal) && isNaN(pFee)) {
      if (loan.accrued_fees > 0) {
        pFee = Math.min(payTotal, loan.accrued_fees);
        pPrincipal = payTotal - pFee;
      } else {
        pFee = 0;
        pPrincipal = payTotal;
      }
    } else {
      pPrincipal = isNaN(pPrincipal) ? 0 : pPrincipal;
      pFee = isNaN(pFee) ? 0 : pFee;
    }
    
    db.prepare(`
      INSERT INTO loan_payments (loan_id, customer_id, total_payment, principal_portion, fee_portion, payment_method, payment_date, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(loan.id, loan.customer_id, payTotal, pPrincipal, pFee, payMethod, pDate, notes || null, req.user!.id);
    
    const newPrincipal = Math.max(0, loan.remaining_principal - pPrincipal);
    const newFees = Math.max(0, loan.accrued_fees - pFee);
    const newTotalPaid = loan.total_paid + payTotal;
    
    let newStatus = loan.status;
    if (newPrincipal === 0 && newFees <= 0) {
      newStatus = 'paid';
    }
    
    db.prepare(`
      UPDATE loans SET remaining_principal = ?, accrued_fees = ?, total_paid = ?, status = ?, updated_at = datetime('now', '+2 hours') WHERE id = ?
    `).run(newPrincipal, newFees, newTotalPaid, newStatus, loan.id);
    
    // Physical Cashbox inflow ONLY if payment was made in cash
    if (payMethod === 'cash') {
      db.prepare(
        `INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, entry_date, created_by)
         VALUES ('in', 'loan_payment', ?, ?, ?, 'loan_payment', datetime('now', '+2 hours'), ?)`
      ).run(payTotal, `سداد سلفة: ${loan.customer_name} (أصل: ${pPrincipal}، فوائد: ${pFee})`, loan.id, req.user!.id);
    }
  });
  payTx();
  
  const updated = db.prepare(`
    SELECT l.*, c.name as customer_name, c.phone as customer_phone
    FROM loans l JOIN customers c ON l.customer_id = c.id
    WHERE l.id = ?
  `).get(req.params.id);
  res.json(updated);
});

// Accrue daily fees (manual or forced trigger)
router.post('/accrue-fees', (req: AuthRequest, res: Response) => {
  const result = autoAccrueAllDailyFees();
  const today = dayjs().format('YYYY-MM-DD');

  res.json({
    success: true,
    accrued_count: result.totalAccruedCount,
    affected_loans: result.affectedLoans,
    date: today,
    message: result.totalAccruedCount > 0
      ? `تم احتساب ${result.totalAccruedCount} حركة فائدة يومية عبر ${result.affectedLoans} سلفة بنجاح`
      : 'جميع الفوائد اليومية محسوبة بالفعل ومحدثة حتى تاريخ اليوم'
  });
});

// Update loan
router.put('/:id', (req: AuthRequest, res: Response) => {
  const { daily_fee_type, daily_fee_value, fee_basis, fee_start_date, status, notes } = req.body;
  const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(req.params.id) as any;
  if (!loan) return res.status(404).json({ error: 'السلفة غير موجودة' });
  
  db.prepare(`
    UPDATE loans SET
      daily_fee_type = COALESCE(?, daily_fee_type),
      daily_fee_value = COALESCE(?, daily_fee_value),
      fee_basis = COALESCE(?, fee_basis),
      fee_start_date = COALESCE(?, fee_start_date),
      status = COALESCE(?, status),
      notes = COALESCE(?, notes),
      updated_at = datetime('now', '+2 hours')
    WHERE id = ?
  `).run(
    daily_fee_type || null,
    daily_fee_value !== undefined ? Number(daily_fee_value) : null,
    fee_basis || null,
    fee_start_date || null,
    status || null,
    notes !== undefined ? notes : null,
    loan.id
  );
  
  res.json(db.prepare(`
    SELECT l.*, c.name as customer_name, c.phone as customer_phone
    FROM loans l JOIN customers c ON l.customer_id = c.id
    WHERE l.id = ?
  `).get(req.params.id));
});

export default router;
